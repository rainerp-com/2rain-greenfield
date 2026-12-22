// postgres-suite: postgres-209 (estimate 300 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  publishCustomerCredit,
  publishThroughReview,
} from '../helpers/staff-customer-credit.js';
import {
  BILL,
  CREDIT,
  CREDIT_LINE,
  heldMoneyBench,
  PAYMENT_LINE,
  RECEIPT,
} from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';

// CREDIT-PART-1: a customer invoice of CAD 35 and CAD 65 is credited in part.
// The credit takes back chosen lines, never more than was billed, on the
// accounts the invoice was booked on, and lowers what the invoice owes in the
// same press. Every refusal below leaves the books as they were.
test('part of an issued invoice is credited once, on its own accounts, never above what was billed', async () => {
  await withStaffBrowser(
    async (f) => {
      const { session } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      const { visit, builder, handle } = session;
      const ns = 'northstar.app:';
      const model = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Bill credit',
          previewReceiptTarget: ns + 'entity.' + BILL,
          previewReceiptPrefix: 'CN',
          previewApplication: 'Use bill credit',
          previewCreditRole: 'northstar.openitem:credit.invoice_lines',
          previewType: 'text',
        }),
        'line credit',
      );
      const b = await heldMoneyBench(f, session, model.permissions);
      const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
      const customer = await b.create('party', { number: 'C-01', name: 'A' });
      const other = await b.create('party', { number: 'C-02', name: 'B' });
      const line = async (
        type: string,
        parent: string,
        amount: string,
        relations: Record<string, string> = {},
        number = 1,
      ) => {
        const recordId = randomUUID();
        await b.invoke(
          await b.request(type + '_lines_create', {
            recordId,
            legalEntityId: f.company,
            values: {
              [ns + 'field.' + type + '_lines_amount']: amount,
              [ns + 'field.' + type + '_lines_line_number']: String(number),
            },
            relations: {
              [ns + 'relation.' + type + '_lines_parent']: parent,
              ...relations,
            },
          }),
        );
        return recordId;
      };
      const bill = async (party: string, ...amounts: string[]) => {
        const id = await b.create(
          BILL,
          { name: 'Goods', ...b.terms },
          { customer: party },
        );
        const lines: string[] = [];
        for (const [at, amount] of amounts.entries())
          lines.push(await line(BILL, id, amount, {}, at + 1));
        await b.issue(BILL, id);
        return { id, lines };
      };
      const credit = async (
        invoice: { id: string },
        taken: readonly (readonly [string, string])[],
        extra: { party?: string; day?: string } = {},
      ) => {
        const id = await b.create(
          CREDIT,
          {
            name: 'Goods back',
            ...b.terms,
            ...(extra.day && { document_date: extra.day }),
          },
          { customer: extra.party ?? customer, invoice: invoice.id },
        );
        for (const [at, [billed, amount]] of taken.entries())
          await line(
            CREDIT,
            id,
            amount,
            { [ns + 'relation.' + CREDIT + '_lines_invoice_line']: billed },
            at + 1,
          );
        return id;
      };
      const review = (id: string) =>
        b.entry.run({}, (view) =>
          b.operationGateway.prepareIssueConfirmation(
            view,
            ns + 'operation.' + CREDIT + '_action_issue',
            id,
            f.company,
          ),
        );
      const refusedAs = async (id: string, words: RegExp, what: string) => {
        const before = await b.ledger();
        await assert.rejects(review(id), words, what);
        assert.deepEqual(await b.ledger(), before, 'a refusal posted');
      };
      /** The accounts of a record's own entry, by code and side. */
      const accounts = async (record: string) =>
        (
          await f.pool.query<{ leg: string }>(
            `SELECT a.account_code || ' ' || l.side || ' ' || l.amount AS leg
               FROM platform.ledger_entries x
               JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a
                 ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
                   =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
              WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
                AND x.reason_code='openItem.issue' ORDER BY 1`,
            [...scope, record],
          )
        ).rows.map((row) => row.leg);

      const invoice = await bill(customer, '35', '65');
      const [goods, work] = invoice.lines as [string, string];
      const theirs = await bill(other, '50');

      // ---- one press: issued, and the invoice owes less
      const first = await credit(invoice, [[goods, '20']]);
      const issued = await b.issue(CREDIT, first, (words) =>
        assert.match(
          words,
          /It lowers what [^ ].*CB-0*1 owes by CAD 20\.00, from CAD 100\.00\./u,
        ),
      );
      assert.equal(issued.balance, '0');
      assert.equal((await b.header(BILL, invoice.id)).balance, '80');
      assert.deepEqual(await accounts(invoice.id), [
        '1100 D 10000',
        '4000 C 10000',
      ]);
      assert.deepEqual(await accounts(first), ['1100 C 2000', '4000 D 2000']);
      const net = { receivable: 13000, revenue: -13000 };
      assert.deepEqual(await b.net(), net);

      // ---- never more than was billed less what was credited
      await refusedAs(
        await credit(invoice, [[goods, '15.01']]),
        /Only CAD 15\.00 of an invoice line is left to credit/u,
        'more was credited than billed',
      );
      await refusedAs(
        await credit(invoice, [
          [goods, '8'],
          [goods, '8'],
        ]),
        /Only CAD 15\.00 of an invoice line is left/u,
        'one line was named twice to credit more',
      );
      await refusedAs(
        await credit(invoice, [[theirs.lines[0]!, '5']]),
        /names a line of another invoice/u,
        "another invoice's line was credited",
      );
      await refusedAs(
        await credit(invoice, [[goods, '5']], { party: other }),
        /belongs to another customer/u,
        "another customer's invoice was credited",
      );
      const [{ day }] = (
        await f.pool.query<{ day: string }>(
          'SELECT ($1::date - 1)::text AS day',
          [b.terms.document_date],
        )
      ).rows as [{ day: string }];
      await refusedAs(
        await credit(invoice, [[goods, '5']], { day }),
        /dated before the invoice/u,
        'a credit was dated before its invoice',
      );
      // Fixture state: the invoice now belongs to another company.
      const table =
        'north_star_module.' + physicalNameFor('table', ns + 'entity.' + BILL);
      const moveTo = async (company: string) => {
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `UPDATE ${table} SET legal_entity_id=$1 WHERE record_id=$2`,
            [company, invoice.id],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const across = await credit(invoice, [[goods, '5']]);
      await moveTo(randomUUID());
      await refusedAs(
        across,
        /not an issued invoice of this company/u,
        "another company's invoice was credited",
      );
      await moveTo(f.company);

      // ---- two people credit the last CAD 15 at the same moment
      const race = await Promise.all(
        [0, 1].map(async () => {
          const id = await credit(invoice, [[goods, '15']]);
          const { review: shown, grant } = await review(id);
          return { id, input: shown.input, grant };
        }),
      );
      const outcomes = await Promise.allSettled(
        race.map(async ({ input, grant }) =>
          b.invoke({
            ...(await b.request(CREDIT + '_lines_archive', {
              recordId: randomUUID(),
              expectedRevision: 1,
            })),
            operationId: ns + 'operation.' + CREDIT + '_action_issue',
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: grant,
          }),
        ),
      );
      assert.deepEqual(
        outcomes.map((one) => one.status).sort(),
        ['fulfilled', 'rejected'],
        'the last part of a line was credited twice',
      );
      const loser = outcomes.find((one) => one.status === 'rejected')!;
      assert.match(
        String(loser.reason),
        /Only CAD 0(?:\.00)? of an invoice line is left/u,
      );
      assert.deepEqual(await b.net(), { receivable: 11500, revenue: -11500 });
      const winner = race[outcomes.findIndex((o) => o.status === 'fulfilled')]!;
      assert.equal((await b.header(CREDIT, winner.id)).balance, '15');

      // ---- a credited invoice is not voided: the credit goes first
      const [used] = await b.applied(CREDIT_LINE);
      await b.invoke(
        await b.request(CREDIT_LINE + '_archive', {
          recordId: first,
          expectedRevision: (await b.header(CREDIT, first)).revision,
          arguments: { applicationIds: [used!.id] },
        }),
      );
      const open = await b.header(BILL, invoice.id);
      assert.equal(open.balance, '100');
      await assert.rejects(
        async () =>
          b.invoke(
            await b.request(BILL + '_action_void', {
              recordId: invoice.id,
              expectedRevision: open.revision,
              arguments: {},
            }),
          ),
        /Void the credit note first/u,
        'a credited invoice was voided',
      );

      // ---- the account map moved since: the credit still goes back to 4000
      const {
        rows: [later],
      } = await f.pool.query<{ id: string }>(
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
         VALUES ($1,$2,$3,gen_random_uuid(),'4100','northstar.ledger:role.revenue','Later sales') RETURNING account_id AS id`,
        scope,
      );
      await f.pool.query(
        `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         VALUES ($1,$2,$3,'northstar.ledger:role.revenue',$4)`,
        [...scope, later!.id],
      );

      // ---- a paid invoice: the credit stays the customer's
      const receipt = await b.receive(customer, '100');
      await b.apply(receipt.id, invoice.id, '100');
      assert.equal((await b.header(BILL, invoice.id)).balance, '0');
      const paid = await credit(invoice, [[work, '65']]);
      const kept = await b.issue(CREDIT, paid, (words) =>
        assert.match(words, /owes nothing now, so the whole credit stays/u),
      );
      assert.equal(kept.balance, '65');
      assert.deepEqual(
        await accounts(paid),
        ['1100 C 6500', '4000 D 6500'],
        'the credit did not go back to the account the invoice was booked on',
      );
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '0');
      assert.equal((await b.applied(PAYMENT_LINE)).length, 1);
    },
    { drafts: true },
  );
});
