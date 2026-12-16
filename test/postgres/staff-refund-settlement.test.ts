// postgres-suite: postgres-106 (estimate 450 s) -- provisional; orchestrator registers
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  activateReviewed,
  publishCustomerCredit,
} from '../helpers/staff-customer-credit.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import { planGrant } from '../helpers/staff-planning-session.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { field } from '../helpers/staff-preview-client.js';

// BUILDER-REFUND-SETTLE-1: a signed-in owner pays a customer back the
// credit they hold, through owner-authored types only. A customer receipt
// (published from the Builder) is issued and posted as the customer's
// credit; a customer refund (published from the Builder, approved by a
// different reviewer) is issued and posted as a cash payout, and the
// credit is applied to it with the release's own application operation.
// Every write is a published operation under the staff session; issues are
// confirmed against their own reviewed postings. Only the assertions read
// the stored headers, applications and ledger directly.
test('a signed-in owner refunds a customer from their receipt credit in cash, once, within the credit', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const ns = 'northstar.app:';
      const { session, paid } = await publishCustomerCredit(f);
      const { visit, builder, handle } = session;

      // ---- publish the refund through Builder review (another approver)
      const names = {
        credit: ns + 'entity.custom_customer_receipt',
        label: 'Customer refund',
        application: 'Refund application',
        prefix: 'RF',
      };
      const base = field((await visit(builder)).html, 'previewBase');
      const form = (extra: Record<string, string> = {}) =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: base,
          previewLabel: names.label,
          previewRefundCredit: names.credit,
          previewRefundPrefix: names.prefix,
          previewRefundApplication: names.application,
          ...extra,
        });
      const previewed = await visit(builder, form());
      assert.equal(previewed.status, 200, 'no refund preview');
      const saved = await visit(
        builder,
        form({ previewSave: field(previewed.html, 'previewSave') }),
      );
      assert.equal(saved.status, 200, 'no saved refund');
      const reviewToken = field(saved.html, 'previewRefundReview');
      const sent = await visit(
        builder,
        form({ previewRefundReview: reviewToken }),
      );
      assert.equal(sent.status, 200, 'no refund submission');
      assert.match(sent.html, /Sent for review/u);
      const model = await activateReviewed(session, reviewToken.split('.')[0]!);
      assert.notEqual(model.release, paid.release);

      // ---- setup only: the owner's grants and the company's books
      const receiptType = 'custom_customer_receipt';
      const refundType = 'custom_customer_refund';
      const application = 'custom_refund_application';
      const grant = planGrant(f, model.permissions);
      for (const id of [
        receiptType + '_create',
        receiptType + '_action_issue',
        refundType + '_read',
        refundType + '_create',
        refundType + '_action_issue',
        refundType + '_action_void',
        application + '_read',
        application + '_create',
        application + '_archive',
      ])
        await grant(ns + 'permission.' + id);
      const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
      await f.pool.query(
        "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
        scope,
      );
      await f.pool.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
        scope,
      );
      for (const [code, role] of [
        ['1000', 'cash'],
        ['1050', 'undeposited_funds'],
        ['1100', 'receivable'],
      ] as const)
        await f.pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
          [...scope, code, 'northstar.ledger:role.' + role],
        );

      const {
        entry,
        operationGateway,
        request,
        invoke,
        table,
        link,
        live,
        ledger,
      } = await staffBillingCommands(f, handle);
      const { create } = await staffStockCommands(f, handle);
      const column = (local: string) =>
        physicalNameFor('column', ns + 'field.' + local);
      const header = async (type: string) => {
        const c = (name: string) => column(type + '_' + name);
        const state = physicalNameFor(
          'column',
          ns + 'derived_state_field.machine.' + type,
        );
        const { rows } = await f.pool.query(
          `SELECT record_id AS id, revision::int, ${link(type + '_customer')} AS customer,
              ${c('number')} AS number, ${c('currency')} AS currency, ${state} AS state,
              trim_scale(${c('total')})::text AS total,
              trim_scale(${c('applied')})::text AS applied,
              trim_scale(${c('balance')})::text AS balance
             FROM ${table(type)} WHERE ${live}`,
          scope,
        );
        assert.equal(rows.length, 1, 'expected exactly one ' + type);
        return rows[0]!;
      };
      const applications = async () =>
        (
          await f.pool.query(
            `SELECT record_id AS id, ${link(application + '_credit')} AS credit,
                ${link(application + '_refund')} AS refund,
                trim_scale(${column(application + '_amount')})::text AS amount
               FROM ${table(application)} WHERE ${live}`,
            scope,
          )
        ).rows;

      const day = (
        await f.pool.query<{ day: string }>(
          'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
          [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
        )
      ).rows[0]!.day;
      const terms = { currency: 'CAD', document_date: day };
      const customer = await create('party', {
        number: 'C-01',
        name: 'Customer A',
      });
      const initial = await ledger();
      assert.deepEqual(initial, [], 'books were not empty');
      const receipt = await create(
        receiptType,
        { name: 'Overpayment', ...terms, amount: '50' },
        { customer },
      );
      const refund = await create(
        refundType,
        { name: 'Refund of overpayment', ...terms, amount: '30' },
        { customer },
      );
      assert.deepEqual(await ledger(), initial, 'drafts posted a journal');

      // ---- issue, confirmed against its own reviewed posting, and replayed
      const role = 'northstar.ledger:role.';
      const issue = async (
        type: string,
        id: string,
        total: string,
        cents: string,
        debit: string,
        credit: string,
        prefix: RegExp,
      ) => {
        // The person reviews roles by name and amounts at the currency's scale.
        const shown = (r: string) => r.replaceAll('_', ' ');
        const money = Number(total).toFixed(2);
        const before = await ledger();
        const operationId = ns + 'operation.' + type + '_action_issue';
        const { review, grant: confirmation } = await entry.run({}, (view) =>
          operationGateway.prepareIssueConfirmation(
            view,
            operationId,
            id,
            f.company,
          ),
        );
        assert.deepEqual(
          review.rows.map((row) => row.slice(1)).sort(),
          [
            [shown(debit), '', money, ''],
            [shown(credit), '', '', money],
          ].sort(),
          type + ' reviewed another posting',
        );
        assert.deepEqual(await ledger(), before, 'a review posted a journal');
        const command = {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: confirmation,
          idempotencyKey: randomUUID(),
        } as const;
        const result = await invoke(command);
        const row = await header(type);
        assert.match(row.number, prefix);
        assert.deepEqual(row, {
          id,
          revision: result.readBack!.revision,
          customer,
          number: row.number,
          currency: 'CAD',
          state: ns + 'state.' + type + '_open',
          total,
          applied: '0',
          balance: total,
        });
        const after = await ledger();
        const legs = after.filter((r) => r.record_id === id);
        const common = {
          entry_id: legs[0]?.entry_id,
          record_id: id,
          reason_code: 'openItem.issue',
          entry_kind: 'posting',
          currency_code: 'CAD',
          amount: cents,
        };
        assert.deepEqual(
          legs,
          [
            { ...common, role_id: role + debit, side: 'D' },
            { ...common, role_id: role + credit, side: 'C' },
          ].sort((a, b) => a.role_id.localeCompare(b.role_id)),
          type + ' posted another journal',
        );
        assert.deepEqual(
          after.filter((r) => r.record_id !== id),
          before,
          type + ' touched other journals',
        );
        // The same confirmed command again: the same outcome, no second journal.
        assert.deepEqual((await invoke(command)).trust, result.trust);
        assert.deepEqual(await ledger(), after, type + ' replay posted again');
        assert.deepEqual(await header(type), row);
        return row;
      };
      const credited = await issue(
        receiptType,
        receipt,
        '50',
        '5000',
        'undeposited_funds',
        'receivable',
        /^RC-0*1$/u,
      );
      const payout = await issue(
        refundType,
        refund,
        '30',
        '3000',
        'receivable',
        'cash',
        /^RF-0*1$/u,
      );
      const posted = await ledger();
      // Both journals use the one receivable control account.
      assert.equal(
        (
          await f.pool.query(
            `SELECT DISTINCT l.account_id FROM platform.ledger_entries x
               JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
                AND x.record_id IN ($4,$5) AND l.role_id=$6`,
            [...scope, receipt, refund, role + 'receivable'],
          )
        ).rowCount,
        1,
        'the credit and the payout used different receivable accounts',
      );

      // ---- apply the credit to the refund: within both balances, once
      const expected: Record<string, string>[] = [];
      const check = async (
        receiptBalance: string,
        receiptState: string,
        refundBalance: string,
        refundState: string,
        changes: number,
      ) => {
        assert.deepEqual(await applications(), expected);
        const applied = (total: string, balance: string) =>
          String(Number(total) - Number(balance));
        assert.deepEqual(await header(receiptType), {
          ...credited,
          revision: credited.revision + changes,
          applied: applied('50', receiptBalance),
          balance: receiptBalance,
          state: ns + 'state.' + receiptType + '_' + receiptState,
        });
        assert.deepEqual(await header(refundType), {
          ...payout,
          revision: payout.revision + changes,
          applied: applied('30', refundBalance),
          balance: refundBalance,
          state: ns + 'state.' + refundType + '_' + refundState,
        });
        assert.deepEqual(await ledger(), posted, 'an application posted');
      };
      const allocate = (id: string, amount: string, revision: number) =>
        request(application + '_create', {
          recordId: receipt,
          expectedRevision: revision,
          arguments: { lines: [{ applicationId: id, target: refund, amount }] },
        });
      await check('50', 'open', '30', 'open', 0);
      // More than the refund is owed is refused, and changes nothing.
      await assert.rejects(
        async () =>
          invoke(await allocate(randomUUID(), '30.01', credited.revision)),
        /openItem\.exceedsBalance/u,
        'an over-refund was applied',
      );
      await check('50', 'open', '30', 'open', 0);
      const applicationId = randomUUID();
      const command = await allocate(applicationId, '30', credited.revision);
      const result = await invoke(command);
      expected.push({
        id: applicationId,
        credit: receipt,
        refund,
        amount: '30',
      });
      await check('20', 'partially_settled', '0', 'settled', 1);
      assert.deepEqual((await invoke(command)).trust, result.trust);
      await check('20', 'partially_settled', '0', 'settled', 1);
      // A settled refund takes no more of the credit.
      await assert.rejects(
        async () =>
          invoke(await allocate(randomUUID(), '0.01', credited.revision + 1)),
        /openItem\./u,
        'a settled refund took more credit',
      );
      await check('20', 'partially_settled', '0', 'settled', 1);

      // ---- reversal as far as the published operations go: unapply
      const unapply = await request(application + '_archive', {
        recordId: receipt,
        expectedRevision: credited.revision + 1,
        arguments: { applicationIds: [applicationId] },
      });
      await invoke(unapply);
      expected.length = 0;
      await check('50', 'open', '30', 'open', 2);
      // ...then void the payout, which mirrors its journal.
      await invoke(
        await request(refundType + '_action_void', {
          recordId: refund,
          expectedRevision: payout.revision + 2,
          arguments: {},
        }),
      );
      const voided = await ledger();
      const issued = posted.filter((r) => r.record_id === refund);
      const mirror = voided.filter(
        (r) => r.record_id === refund && r.reason_code === 'openItem.void',
      );
      assert.deepEqual(
        mirror.map((r) => [r.role_id, r.side, r.amount]),
        issued.map((r) => [r.role_id, r.side === 'D' ? 'C' : 'D', r.amount]),
        'the void did not mirror the payout',
      );
      assert.deepEqual(
        voided.filter((r) => !mirror.includes(r)),
        posted,
        'the void changed other journals',
      );
      assert.equal(
        (await header(refundType)).state,
        ns + 'state.' + refundType + '_void',
      );
      assert.deepEqual(
        (await header(receiptType)).balance,
        '50',
        'the voided payout kept the credit',
      );
      assert.equal(
        (
          await f.pool.query(
            'SELECT FROM platform.inventory_movement_facts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
            scope,
          )
        ).rowCount,
        0,
        'a refund moved stock',
      );
    },
    { drafts: true },
  );
});
