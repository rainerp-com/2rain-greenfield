// postgres-suite: postgres-517 (estimate 215 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { postedDeliveryPath } from '../../packages/canonical-model/src/posted-delivery.js';
import { recordStoredChargePreview } from '../../packages/postgres-provider/src/stored-charge-preview.js';
import { previewReceiptCharge } from '../helpers/builder-incoming-match.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import {
  storedChargeInitial,
  stockBillInitial,
  storeChargeDraft,
} from '../helpers/staff-stored-charge.js';
import { checkReceiptHistory } from '../helpers/receipt-history.js';
import { storePostedReceipt } from '../helpers/staff-stored-receipt.js';

function storedEvaluation(
  {
    pool,
    tenantId,
    environmentId,
    actor,
  }: Awaited<ReturnType<typeof planningSession>>,
  request: Parameters<typeof recordStoredChargePreview>[1],
) {
  return async (
    change: Partial<Parameters<typeof recordStoredChargePreview>[1]> = {},
    principal: string = actor.principalId,
    environment: string = environmentId,
  ) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        `SELECT set_config('north_star.tenant_id',$1,true),
        set_config('north_star.environment_id',$2,true),
        set_config('north_star.principal_id',$3,true)`,
        [tenantId, environment, principal],
      );
      const result = await recordStoredChargePreview(db, {
        ...request,
        ...change,
      });
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
}

test('a stored draft evaluates all its linked lines against posted receipts', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { handle, active, pool, tenantId, environmentId, actor } = session;
      const ids = await storePostedReceipt(f, handle);
      const path = postedDeliveryPath(
        (await active()).definition,
        'northstar.app:entity.custom_arrivals_lines',
      );
      assert.ok(path);
      const { recordId, lineId, generation, preview, account } =
        await storeChargeDraft(f, handle, path, ids, active);
      const request = {
        companyId: f.company,
        ...generation,
        recordId,
        expectedRevision: 1,
        rule: preview.rule,
        deliveryRelationId: preview.link.sourceRelation,
        measureId: preview.measure.id,
      };
      const evaluate = storedEvaluation(session, request);
      const journal = async () =>
        (
          await pool.query(
            'SELECT entry_id FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 ORDER BY entry_id',
            [tenantId, environmentId],
          )
        ).rows;
      const before = await journal();
      assert.ok(before.length);
      const { create, invoke } = await staffStockCommands(f, handle);
      const line = 'custom_supplier_bill_lines';

      // A second draft refers to the same receipt but a different order.
      // It must neither leak into this draft nor pass a check of its own.
      const otherOrder = await create(
        'custom_source_requests',
        { name: 'Other', currency: 'CAD' },
        { location: f.locationId },
      );
      const otherLine = await create(
        'custom_source_requests_lines',
        {
          description: 'Other order',
          line_number: '1',
          requested: '5',
          unit: 'EA',
          unit_rate: '7',
          amount: '35',
        },
        { parent: otherOrder, product: ids.item },
      );
      const other = await create(
        'custom_supplier_bill',
        { name: 'Other bill', currency: 'CAD' },
        { account },
      );
      await create(
        line,
        {
          line_number: '1',
          item: 'Other batch',
          billed: '5',
          unit: 'EA',
          price: '5',
          amount: '25',
        },
        { parent: other, request: otherLine, delivery: ids.deliveryLine },
      );
      const held = await evaluate();
      assert.ok(
        held.ok && held.outcome === 'held',
        'stored charge missed the price hold: ' +
          JSON.stringify(held.ok ? held.outcome : held),
      );
      assert.equal(held.chargedTotalMinor, 2500n);
      assert.equal(held.expectedTotalMinor, 2000n);
      assert.equal(held.totalVarianceMinor, 500n);
      assert.deepEqual(held.lines[0]!.held, ['pricePercent']);
      const history = async () =>
        (
          await pool.query(
            `SELECT record_id,record_revision,variance_digest,lines,charged_minor,expected_minor,total_variance_minor FROM platform.document_match_evaluations WHERE tenant_id=$1 AND environment_id=$2`,
            [tenantId, environmentId],
          )
        ).rows;
      const saved = await history();
      assert.equal(saved.length, 1);
      assert.deepEqual(saved[0], {
        record_id: recordId,
        record_revision: '1',
        variance_digest: held.varianceDigest,
        charged_minor: '2500',
        expected_minor: '2000',
        total_variance_minor: '500',
        lines: [
          {
            ...held.lines[0],
            lineId,
            orderLineId: ids.orderLine,
            deliveryLineId: ids.deliveryLine,
            chargedMinor: '2500',
            expectedMinor: '2000',
            varianceMinor: '500',
          },
        ],
      });
      await assert.rejects(
        evaluate({ recordId: other }),
        /MATCH_RECEIPT_SOURCE_MISMATCH/,
        'accepted a receipt from a different order',
      );
      await assert.rejects(
        evaluate({ fence: generation.fence + 1 }),
        /MATCH_DEFINITION_UNAVAILABLE/,
        'read a draft at a stale generation',
      );
      await assert.rejects(
        evaluate({ releaseId: randomUUID() }),
        /MATCH_DEFINITION_UNAVAILABLE/,
        'accepted a stale release',
      );
      await assert.rejects(
        evaluate({}, randomUUID()),
        /MATCH_DEFINITION_UNAVAILABLE/,
        'accepted an unknown principal',
      );
      await assert.rejects(
        evaluate({}, actor.principalId, randomUUID()),
        /MATCH_DEFINITION_UNAVAILABLE/,
        'accepted a different environment',
      );
      await assert.rejects(
        evaluate({ companyId: randomUUID() }),
        /MATCH_RECORD_UNAVAILABLE/,
        'accepted a different company',
      );
      await assert.rejects(
        evaluate({ deliveryRelationId: preview.rule.order.relationId }),
        /MATCH_RULE_INVALID/,
        'accepted a different delivery role',
      );
      await assert.rejects(
        evaluate({ recordId: ids.order }),
        /MATCH_RECORD_UNAVAILABLE/,
        'accepted a different subject',
      );
      await assert.rejects(
        evaluate({ expectedRevision: 2 }),
        /MATCH_DRAFT_STALE/,
        'accepted a stale draft',
      );
      await invoke(line + '_update', {
        recordId: lineId,
        expectedRevision: 1,
        patch: {
          [preview.rule.line.unitPriceFieldId]: '4',
          [preview.amountFieldId]: '20',
        },
      });
      const within = await evaluate();
      assert.ok(
        within.ok && within.outcome === 'within',
        'did not reload the edited draft',
      );
      assert.equal(within.chargedTotalMinor, 2000n);
      assert.notEqual(within.varianceDigest, held.varianceDigest);
      await create(
        line,
        {
          line_number: '2',
          item: 'Additional',
          billed: '1',
          unit: 'EA',
          price: '4',
          amount: '4',
        },
        {
          parent: recordId,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
        },
      );
      const excess = await evaluate();
      assert.ok(
        !excess.ok && excess.code === 'MATCH_QUANTITY_OVER_CAP',
        'did not count the complete draft against the receipt',
      );
      assert.equal((await history()).length, 2);
      assert.deepEqual(await journal(), before);
    },
    { drafts: true, initial: storedChargeInitial() },
  );
});

test('a configured payable cannot expense a linked receipt during signed-in issue review', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { handle, pool, active } = session;
      const { create, invoke } = await staffStockCommands(f, handle);
      const account = await create('party', {
        number: 'S-03',
        name: 'Supplier C',
      });
      const ids = await storePostedReceipt(f, handle, account);
      const { entry, operationGateway, ledger, scope, table, link, live } =
        await staffBillingCommands(f, handle);
      const bill = 'custom_supplier_bill';
      const lines = bill + '_lines';
      const ns = 'northstar.app:';
      const operationId = ns + 'operation.' + bill + '_action_issue';
      // Both ordinary posting roles have accounts. The only journal so far is
      // the five-unit receipt, including the credit for the unbilled amount.
      for (const [code, role] of [
        ['2000', 'payable'],
        ['5000', 'expense'],
      ] as const)
        await pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
          [...scope, code, 'northstar.ledger:role.' + role],
        );
      const books = await ledger();
      assert.equal(books.length, 2);
      assert.ok(
        books.some(
          (row) =>
            row.role_id === 'northstar.ledger:role.accrued_liability' &&
            row.side === 'C' &&
            row.amount === '2000',
        ),
      );
      const today = await pool.query<{ day: string }>(
        'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
        [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
      );
      const recordId = await create(
        bill,
        {
          name: 'Receipt charge',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      const lineId = await create(
        lines,
        { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' },
        {
          parent: recordId,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      const column = (name: string) =>
        physicalNameFor('column', ns + 'field.' + bill + '_' + name);
      const stored = async () => ({
        headers: (
          await pool.query(
            `SELECT revision::int, ${column('number')} AS number,${column('total')} AS total FROM ${table(bill)} WHERE ${live} AND record_id=$4`,
            [...scope, recordId],
          )
        ).rows,
        lines: (
          await pool.query(
            `SELECT record_id, ${link(lines + '_product')} AS product, ${link(lines + '_delivery')} AS receipt,
        trim_scale(${column('lines_billed')})::text AS quantity FROM ${table(lines)} WHERE ${live} AND ${link(lines + '_parent')}=$4`,
            [...scope, recordId],
          )
        ).rows,
        movements: (
          await pool.query(
            'SELECT movement_id FROM platform.inventory_movement_facts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
            scope,
          )
        ).rows,
      });
      const before = await stored();
      assert.deepEqual(before.headers, [
        { revision: 1, number: null, total: null },
      ]);
      assert.deepEqual(before.lines, [
        {
          record_id: lineId,
          product: ids.item,
          receipt: ids.deliveryLine,
          quantity: '5',
        },
      ]);
      assert.equal(before.movements.length, 1);
      const review = (id: string) =>
        entry.run({}, (view) =>
          operationGateway.prepareIssueConfirmation(
            view,
            operationId,
            id,
            f.company,
          ),
        );
      // An explicitly partial linked bill (four of the five received units)
      // is not an exact claim on the receipt, so it still cannot be reviewed
      // as an ordinary expense.
      const ineligible = await create(
        bill,
        {
          name: 'Partial receipt charge',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      await create(
        lines,
        { line_number: '1', billed: '4', unit: 'EA', price: '4', amount: '16' },
        {
          parent: ineligible,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      await assert.rejects(
        review(ineligible),
        /openItemPost\.stockLineExpense: northstar\.ledger:role\.expense/u,
        'the configured receipt could be reviewed as an ordinary expense',
      );
      assert.deepEqual(
        await stored(),
        before,
        'refusal changed the bill or stock',
      );
      assert.deepEqual(await ledger(), books, 'the receipt was expensed twice');

      // The full exact CAD 20 bill for the same receipt is reviewed as a
      // claim on it: the receipt's own clearing credit is debited and the
      // payable credited, with no expense. The review stores nothing.
      const clearing = (
        await pool.query<{ code: string; label: string }>(
          `SELECT a.account_code AS code,a.label
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a
             ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
                (x.tenant_id,x.environment_id,x.company_id,l.account_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
             AND l.role_id='northstar.ledger:role.accrued_liability' AND l.side='C'`,
          scope,
        )
      ).rows;
      assert.equal(clearing.length, 1, 'the receipt has one clearing credit');
      const claims = async () =>
        (
          await pool.query(
            `SELECT (SELECT count(*) FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3)::int AS claims,
              (SELECT count(*) FROM platform.bill_clearing_settlements WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3)::int AS settlements`,
            scope,
          )
        ).rows;
      assert.deepEqual(await claims(), [{ claims: 0, settlements: 0 }]);
      const exact = await review(recordId);
      assert.deepEqual(
        exact.review.rows,
        [
          [
            clearing[0]!.code + ' ' + clearing[0]!.label,
            'accrued liability',
            '',
            '20.00',
            '',
          ],
          ['2000 2000', 'payable', '', '', '20.00'],
        ],
        'the exact bill was not reviewed as clearing its receipt against payable',
      );
      assert.match(
        exact.review.summary,
        /^Total CAD 20\.00\. Account map \d+\.$/u,
      );
      assert.equal(exact.review.input.recordId, recordId);
      assert.equal(exact.review.input.expectedRevision, 1);
      const reviewed = exact.review.input.arguments as {
        total: string;
        postingDigest: string;
      };
      assert.equal(reviewed.total, '20.00');
      assert.match(reviewed.postingDigest, /^[0-9a-f]{64}$/u);
      assert.deepEqual(
        await stored(),
        before,
        'the exact review changed the bill or stock',
      );
      assert.deepEqual(
        await claims(),
        [{ claims: 0, settlements: 0 }],
        'the exact review stored a claim on the receipt',
      );
      assert.deepEqual(await ledger(), books, 'the exact review posted');

      // Exercise matching only after the independent expense refusal.
      // Dropping the posting binding must still fail at issue review.
      const { definition, generation } = await active();
      const path = postedDeliveryPath(
        definition,
        ns + 'entity.custom_arrivals_lines',
      );
      assert.ok(path);
      const orderAccountRelationId =
        ns + 'relation.custom_source_requests_supplier';
      const preview = previewReceiptCharge(
        definition,
        path,
        orderAccountRelationId,
      );
      const target = {
        companyId: f.company,
        ...generation,
        recordId,
        expectedRevision: 1,
        rule: preview.rule,
        deliveryRelationId: preview.link.sourceRelation,
        measureId: preview.measure.id,
        orderAccountRelationId,
      };
      const evaluate = storedEvaluation(session, target);
      const checked = await evaluate();
      assert.ok(
        checked.ok && checked.outcome === 'within',
        'the linked product did not match its receipt',
      );
      assert.equal(checked.expectedTotalMinor, 2000n);
      const anotherItem = randomUUID();
      await invoke('item_create', {
        recordId: anotherItem,
        values: {
          [ns + 'field.item_sku']: 'PART-AX20',
          [ns + 'field.item_name']: 'Second kit',
          [ns + 'field.item_base_unit']: 'EA',
          [ns + 'field.item_inventory_policy']:
            ns + 'option.item_inventory_policy_stocked',
        },
        relations: {},
      });
      const other = await create(
        bill,
        {
          name: 'Wrong product',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      await create(
        lines,
        { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' },
        {
          parent: other,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: anotherItem,
        },
      );
      await assert.rejects(
        evaluate({ recordId: other }),
        /MATCH_PRODUCT_MISMATCH/u,
        'accepted a different product on the configured payable',
      );
      const wrongSupplier = await create('party', {
        number: 'S-04',
        name: 'Supplier D',
      });
      const wrongBill = await create(
        bill,
        {
          name: 'Different account',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: wrongSupplier },
      );
      await create(
        lines,
        { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' },
        {
          parent: wrongBill,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      await assert.rejects(
        evaluate({ recordId: wrongBill }),
        /MATCH_ACCOUNT_MISMATCH/u,
        'accepted a different supplier on a configured stock bill',
      );
      // Exercise the same operation that accepted the exact CAD 20 bill
      // above. Matching privately does not protect the approval route.
      const refuseLinkedMismatch = async (id: string, reason: string) => {
        await assert.rejects(
          review(id),
          /openItemPost\.stockLineExpense: northstar\.ledger:role\.expense/u,
          reason,
        );
        assert.deepEqual(await claims(), [{ claims: 0, settlements: 0 }]);
        assert.deepEqual(await ledger(), books, 'a mismatched review posted');
      };
      await refuseLinkedMismatch(
        wrongBill,
        'issue review accepted another supplier for this receipt',
      );
      const wrongUnit = await create(
        bill,
        {
          name: 'Different unit',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      await create(
        lines,
        {
          line_number: '1',
          billed: '5',
          unit: 'BOX',
          price: '4',
          amount: '20',
        },
        {
          parent: wrongUnit,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      await refuseLinkedMismatch(
        wrongUnit,
        'issue review accepted another unit for this receipt',
      );
      const partial = await create(
        bill,
        {
          name: 'Partial bill',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      await create(
        lines,
        {
          line_number: '1',
          billed: '3.998',
          unit: 'EA',
          price: '4',
          amount: '15.99',
        },
        {
          parent: partial,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      const split = await create(
        bill,
        {
          name: 'Two lines against one receipt',
          currency: 'CAD',
          document_date: today.rows[0]!.day,
        },
        { supplier: account },
      );
      const splitLines: string[] = [];
      for (const [line_number, billed, price, amount] of [
        ['1', '2.5', '4', '10'],
        ['2', '1.498', '5', '7.49'],
      ] as const) {
        splitLines.push(
          await create(
            lines,
            { line_number, billed, unit: 'EA', price, amount },
            {
              parent: split,
              request: ids.orderLine,
              delivery: ids.deliveryLine,
              product: ids.item,
            },
          ),
        );
      }
      await checkReceiptHistory(
        session,
        target,
        before.movements[0]!.movement_id,
        partial,
        { split, splitLines, other, wrongBill },
      );
      const decisions = await pool.query(
        'SELECT record_id FROM platform.document_match_evaluations WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
        scope,
      );
      assert.deepEqual(
        decisions.rows,
        [{ record_id: recordId }],
        'a rejected payable left a price decision',
      );
      assert.deepEqual(
        await stored(),
        before,
        'price checks changed the first bill or stock',
      );
      assert.deepEqual(
        await ledger(),
        books,
        'price checks changed the journal',
      );
    },
    { drafts: true, initial: stockBillInitial() },
  );
});
