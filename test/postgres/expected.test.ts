// postgres-suite: postgres-289 (estimate 110 s)
/**
 * ACCRUE-1 on PostgreSQL: a bill that comes every month and did not come. Six of
 * them come to 410.00 on average, so 410.00 is drafted for the month; the real
 * one of 432.00 comes in the next, which carries 22.00. The bills, their
 * supplier and the accounts are types the test makes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { EXPECTED } from '../../packages/canonical-model/src/expected-source.js';
import { monthWords } from '../../packages/canonical-model/src/monthly-books.js';
import {
  BILLS,
  dayIn,
  expectedWorld,
  lastDayIn,
  withExpected,
} from '../helpers/expected-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { firstOf, today } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const SIX = ['380', '440', '400', '420', '415', '405'];

test(
  'what is expected and not here is drafted once, and only the difference falls into the next month',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'expected',
      'bill',
      async (w) => {
        const x = expectedWorld(w);
        const bill = async (company: string, day: string, amount: string) =>
          (await w.document('fee_note', company, day, [{ amount }])).issue(
            amount,
          );
        const six = async (company: string) => {
          await w.pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
            [...w.scope, company],
          );
          for (const [i, amount] of SIX.entries())
            await bill(company, dayIn(i - 7), amount);
          await setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [company, lastDayIn(-2)],
          );
        };
        const company = await w.company();
        const other = await w.company();
        const month = monthWords(firstOf(-1));
        const at = (state: string, amount = '410.00') =>
          `${month} | ${lastDayIn(-1)} | 6000 | ${state} | ${amount}`;
        // Of the month that runs a row can stand too, once its usual day is over.
        const ofLast = async (owner: string) =>
          (await x.told(owner)).filter((row) => row.startsWith(month));

        await t.test('nothing came yet: nothing is expected', async () => {
          assert.deepEqual(await x.told(company), []);
        });
        await six(company);
        let draft = '';

        await t.test(
          'the bill is missing: 410.00 from six months, with every paper behind it',
          async () => {
            assert.deepEqual(await ofLast(company), [at('Not here')]);
            assert.deepEqual(
              await x.told(other),
              [],
              'another company sees it',
            );
            const row = await x.rowAt(company, 'missing');
            assert.match(
              String(row.values[EXPECTED.why]),
              /^It came in 6 of the 6 months before, CAD 410\.00 on average/u,
            );
            assert.deepEqual(
              [row.values[EXPECTED.lowest], row.values[EXPECTED.highest]],
              ['380.00', '440.00'],
            );
            const form = await x
              .press(company, row.rowId, 'draftExpected')
              .read(null);
            assert.equal(form.kind, 'ask', JSON.stringify(form));
            const seen = await x
              .press(company, row.rowId, 'draftExpected')
              .read({ account: '2300' });
            assert.equal(seen.kind, 'review', JSON.stringify(seen));
            const text = JSON.stringify(seen);
            for (const amount of SIX)
              assert.ok(text.includes(`"${amount}.00"`));
          },
        );

        await t.test(
          'two people press at one moment: one draft, dated the last day, that turns back the day after',
          async () => {
            const { rowId } = await x.rowAt(company, 'missing');
            const both = [1, 2].map(() =>
              x.press(company, rowId, 'draftExpected'),
            );
            const seen = await Promise.all(
              both.map((one) => one.read({ account: '2300' })),
            );
            const done = await Promise.all(
              both.map((one, i) =>
                one.yes(seen[i] as never, { account: '2300' }),
              ),
            );
            const said = JSON.stringify(done);
            assert.deepEqual(
              done.map(({ kind }) => kind),
              ['done', 'done'],
              said,
            );
            assert.match(said, /The draft is made: CAD 410\.00/u);
            assert.match(said, /Somebody made this draft before/u);
            const { rows } = await w.pool.query<{ id: string }>(
              'SELECT record_id AS id FROM platform.expected_takes',
            );
            assert.equal(rows.length, 1);
            draft = rows[0]!.id;
            assert.deepEqual(await ofLast(company), [at('Drafted')]);
            assert.deepEqual(await x.costIn(company, '2300'), {});
          },
        );

        await t.test(
          'a bill of a later month stops nothing; the month carries 410.00 and the next 22.00',
          async () => {
            await bill(company, today(), '432');
            assert.equal(await x.post(draft, company), 'succeeded');
            assert.deepEqual(await ofLast(company), [at('Posted for now')]);
            const [turned] = await w.trusted<{ told: unknown }>([
              ['SELECT platform.ledger_post_next_reversal() AS told', []],
            ]);
            assert.ok(turned);
            const cost = await x.costIn(company, '6000');
            assert.equal(cost[firstOf(-1).slice(0, 7)], 41_000);
            assert.equal(cost[firstOf(0).slice(0, 7)], 2_200);
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      withExpected(BILLS),
    );
  },
);
