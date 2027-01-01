// postgres-suite: postgres-890 (estimate 250 s)
/**
 * BOOKS-START-1, slice 3: "Take it back" does not begin what it cannot end. A
 * yard started with 5,000.00 in the bank and two open papers, 1,200.00 and
 * 300.00. An invoice of its own, a payment on one of the papers, a closed month
 * or somebody else's list: whatever has to stay is told before the yes, and asked
 * again before the first thing goes, and then nothing goes at all. What is
 * missing of a list that went in part comes back when the rest is put back.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { INVOICE } from '../helpers/move-in-world.js';
import { PAYMENT } from '../helpers/moving-over-world.js';
import { cutJobs, withLists } from '../helpers/ready-set-lists-world.js';

const DAY = '2026-01-15';
const typed = {
  day: DAY,
  money: 'CAD',
  ...Object.fromEntries(
    [
      ['1010', 'Bank', 'cash', '5000.00'],
      ['1050', 'Not banked yet', 'undeposited_funds', ''],
      ['1100', 'Customers', 'receivable', ''],
      ['3900', 'Opening balance equity', 'opening_balance', ''],
      ['4000', 'Sales', 'revenue', ''],
    ].flatMap((row, at) =>
      ['code', 'name', 'kind', 'holds'].map((id, column) => [
        `accounts.${String(at)}.${id}`,
        row[column]!,
      ]),
    ),
  ),
};
const HEAD = ['Customer', 'Number', 'Date', 'Due date', 'Amount left'];
const OWED = [
  HEAD,
  ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00'],
  ['Aspen', 'INV-82', '2026-01-10', '2026-02-10', '300.00'],
];
const OPENED = { '1010': 500000, '1100': 150000, '3900': -650000 };

test(
  'a set with lists goes back whole or not at all',
  { timeout: 900_000 },
  async (t) =>
    withLists('ready-set-lists-back', async (w) => {
      const aspen = await w.party('C-01', 'Aspen');
      const at = w.set();
      const revision = async (local: string, id: string) =>
        (await w.world.read(local, id)).revision;
      /** Issued as a person does it: read, and then the yes to that. */
      const issue = async (local: string, recordId: string) => {
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        const operationId = `northstar.app:operation.${local}_action_issue`;
        const done = await entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const { review, grant } =
              await operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                recordId,
                COMPANY,
              );
            return operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                confirmationGrant: grant,
                idempotencyKey: randomUUID(),
              },
              operationMediation.issueInvocation(view, 'UI'),
            );
          },
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const paper = async (number: string) =>
        (
          await w.pool.query<{ id: string }>(
            'SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number=$1 AND released_at IS NULL',
            [number],
          )
        ).rows.map(({ id }) => id);
      const begin = async () => {
        await w.give(
          at,
          await at.save(await at.open(), typed),
          'papers|Customer inv',
          OWED,
        );
        const review = await at.save(await at.open(), {}, 'review');
        assert.equal(review.status, 200, review.text.slice(0, 2500));
        const done = await w.toEnd(at, await at.yes(review));
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 2500));
        assert.deepEqual(await w.net(), OPENED);
      };
      await begin();

      await t.test('what is missing of a list is put back', async () => {
        // A yes to take it back that was cut off before anything went.
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 200, asked.text.slice(0, 2500));
        const heal = await cutJobs(w.pool);
        await at.yesBack(asked);
        await heal();
        assert.deepEqual(await w.net(), OPENED);
        // One of the two papers went meanwhile.
        const [gone] = await paper('INV-82');
        const voided = await w.world.invoke(`${INVOICE}_action_void`, {
          recordId: gone!,
          expectedRevision: await revision(INVOICE, gone!),
          arguments: {},
        });
        assert.equal(voided.outcome, 'succeeded');
        assert.deepEqual(await w.net(), {
          ...OPENED,
          '1100': 120000,
          '3900': -620000,
        });
        const back = await at.press((await at.open()).form('review'));
        assert.equal(back.status, 200, back.text.slice(0, 2500));
        assert.match(back.text, /what is missing/u, back.text.slice(0, 2500));
        assert.match(back.text, /1,200\.00 CAD of it is in already and stays/u);
        const done = await w.toEnd(at, await at.yes(back));
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 2500));
        assert.deepEqual(await w.net(), OPENED);
        assert.equal((await paper('INV-71')).length, 1);
        assert.equal((await paper('INV-82')).length, 1);
      });

      await t.test('both lists of it go back with it', async () => {
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 200, asked.text.slice(0, 2500));
        const gone = await w.toEnd(at, await at.yesBack(asked));
        assert.match(gone.text, /taken back/iu, gone.text.slice(0, 2500));
        assert.deepEqual(await w.net(), {});
        assert.equal(await w.firstDay(), null);
        await begin();
      });

      await t.test('a closed month: nothing goes, and no yes', async () => {
        const closed = (day: string | null) =>
          setClosedThroughAsOwner(
            w.pool as never,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [COMPANY, day],
          );
        await closed('2026-01-14');
        const asked = await at.press((await at.open()).form('reviewBack'));
        await closed(null);
        assert.equal(asked.status, 422, asked.text.slice(0, 1500));
        assert.match(asked.text, /books are closed through 2026-01-14/u);
        assert.doesNotMatch(asked.text, /Yes, take it back/u);
        assert.deepEqual(await w.net(), OPENED);
      });

      await t.test('a begun statement: nothing goes, and no yes', async () => {
        // Only that one stands there matters, not whose or how much.
        const statement = async (sql: string, values: readonly unknown[]) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            await client.query(sql, [...values]);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        const id = randomUUID();
        await statement(
          `INSERT INTO platform.bank_reconciliations(tenant_id,environment_id,company_id,reconciliation_id,bank_account_id,currency_code,
              period_start,period_end,opening_balance,closing_balance,statement_digest,state)
            SELECT tenant_id,environment_id,company_id,$2,account_id,'CAD','2026-01-15','2026-01-31',500000,500000,repeat('0',64),'open'
              FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1010'`,
          [COMPANY, id],
        );
        const asked = await at.press((await at.open()).form('reviewBack'));
        await statement(
          'DELETE FROM platform.bank_reconciliations WHERE reconciliation_id=$1',
          [id],
        );
        assert.equal(asked.status, 422, asked.text.slice(0, 1500));
        assert.match(asked.text, /a statement of a bank is begun/u);
        assert.doesNotMatch(asked.text, /Yes, take it back/u);
        assert.deepEqual(await w.net(), OPENED);
      });

      await t.test("somebody else's list stays, and all with it", async () => {
        const g = booksGaps({
          ...w,
          tenantId: w.scope[0],
          environmentId: w.scope[1],
        } as never);
        await g.holds('buyer', null);
        const theirs = w.set('buyer');
        const asked = await theirs.press(
          (await theirs.open()).form('reviewBack'),
        );
        assert.equal(asked.status, 422, asked.text.slice(0, 1500));
        assert.match(asked.text, /Only the person who brought this list in/u);
        assert.deepEqual(await w.net(), OPENED);
        assert.equal(await w.firstDay(), DAY);
      });

      await t.test(
        'an own invoice between the yes and the first step',
        async () => {
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 200, asked.text.slice(0, 2500));
          const heal = await cutJobs(w.pool);
          await at.yesBack(asked);
          await heal();
          const { recordId } = await w.world.create(
            INVOICE,
            { name: 'First', currency: 'CAD', document_date: '2026-01-20' },
            { customer: aspen },
          );
          await w.world.create(
            `${INVOICE}_lines`,
            { line_number: '1', item: 'Mooring', amount: '99.99' },
            { parent: recordId },
          );
          await issue(INVOICE, recordId);
          const now = { ...OPENED, '1100': 159999, '4000': -9999 };
          assert.deepEqual(await w.net(), now);
          const stops = await w.toEnd(
            at,
            await at.press((await at.open()).form('goOn')),
          );
          assert.match(
            stops.text,
            /Not all of this can go, so nothing went\. “First day”: In the books stands what does not go with this: journal entry \d+ of 2026-01-20/u,
            stops.text.slice(0, 2500),
          );
          assert.deepEqual(await w.net(), now);
          assert.equal(await w.firstDay(), DAY);
          // Nothing went, so putting it back does nothing and all stands.
          const back = await at.press((await at.open()).form('review'));
          assert.equal(back.status, 200, back.text.slice(0, 2500));
          const done = await w.toEnd(at, await at.yes(back));
          assert.match(done.text, /All of it is done/u);
          assert.deepEqual(await w.net(), now);
        },
      );

      await t.test('an own invoice is told before the yes', async () => {
        const before = await w.net();
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 422, asked.text.slice(0, 2500));
        assert.match(asked.text, /journal entry \d+ of 2026-01-20/u);
        assert.match(asked.text, /“First day” has to stay/u);
        assert.doesNotMatch(asked.text, /Yes, take it back/u);
        assert.deepEqual(await w.net(), before);
      });

      await t.test('a payment on one of two opening bills', async () => {
        const { recordId: payment } = await w.world.create(
          PAYMENT,
          {
            name: 'Paid',
            currency: 'CAD',
            document_date: '2026-01-20',
            amount: '1200',
          },
          { customer: aspen },
        );
        await issue(PAYMENT, payment);
        const [bill] = await paper('INV-71');
        const used = await w.world.invoke(
          'custom_customer_payment_uses_create',
          {
            recordId: payment,
            expectedRevision: await revision(PAYMENT, payment),
            arguments: {
              lines: [
                {
                  applicationId: randomUUID(),
                  target: bill!,
                  amount: '1200.00',
                },
              ],
            },
          },
        );
        assert.equal(used.outcome, 'succeeded', JSON.stringify(used));
        const before = await w.net();
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 422, asked.text.slice(0, 2500));
        assert.match(
          asked.text,
          /INV-71: a payment or credit is applied to it/u,
          asked.text.slice(0, 2500),
        );
        assert.deepEqual(await w.net(), before);
        // The other bill is owed as before.
        assert.equal((await paper('INV-82')).length, 1);
      });
    }),
);
