// postgres-suite: postgres-308 (estimate 120 s)
/**
 * BUDGET-CHARTS-1: a budget beside the income statement, over the served
 * application: exact figures, one company, only for a person who may read
 * it, and nothing at all where there is none.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { withBudgetWorld } from '../helpers/company-budget-world.js';

const APRIL = { from: '2026-04-01', asOf: '2026-04-30' };
type Statement = NonNullable<
  Awaited<
    ReturnType<
      Parameters<Parameters<typeof withBudgetWorld>[0]>[0]['statement']
    >
  >
>;
const cells = (s: Statement | null, at = 0) =>
  s!.tables[at]!.rows.map((r) => r.cells);
const PLAIN = [
  '2026-04-01 to 2026-04-30',
  '2026-03-02 to 2026-03-31',
  'Change',
];

test(
  'a budget beside the income statement',
  { timeout: 900_000 },
  async (t) => {
    await withBudgetWorld(async (w) => {
      await w.post('2026-04-10', [
        ['1000', 'D', 1_000_000],
        ['4000', 'C', 1_000_000],
      ]);
      await w.post('2026-04-20', [
        ['6000', 'D', 90_000],
        ['1000', 'C', 90_000],
      ]);

      await t.test('without a row the statement is as it was', async () => {
        const s = await w.statement(APRIL);
        assert.deepEqual(s!.tables[0]!.columns.slice(4), PLAIN);
        assert.ok(!JSON.stringify(s).includes('udget'));
      });

      const income = await w.budget('4000', '2026-04-01', '12000');
      await w.budget('6000', '2026-04-30', '800');
      await w.budget('6000', '2026-05-01', '5000');
      await t.test(
        '10,000.00 against 12,000.00 and 900.00 against 800.00',
        async () => {
          const s = await w.statement(APRIL);
          assert.deepEqual(
            cells(s).map((r) => [r[2], ...r.slice(4, 7)]),
            [
              [
                '4000',
                '10000.00',
                '12000.00',
                '-2000.00, less income than budgeted',
              ],
              ['6000', '900.00', '800.00', '100.00 over budget'],
            ],
            'the figures beside the statement are wrong',
          );
          assert.deepEqual(cells(s, 1)[2]!.slice(1, 5), [
            'Net result',
            '9100.00',
            '11200.00',
            '-2100.00, worse than budgeted',
          ]);
        },
      );

      await t.test(
        'an account with a budget and no posting has its row',
        async () => {
          const row = await w.budget('4100', '2026-04-15', '25.5');
          const s = await w.statement(APRIL);
          assert.deepEqual(
            cells(s).map((r) => [r[2], r[3], r[4], r[5]]),
            [
              ['4000', 'revenue 4000', '10000.00', '12000.00'],
              ['4100', 'revenue 4100', '0.00', '25.50'],
              ['6000', 'expense 6000', '900.00', '800.00'],
            ],
          );
          await w.archive(row);
          assert.equal(cells(await w.statement(APRIL)).length, 2);
        },
      );

      await t.test(
        'half a month, one record and the balance sheet compare nothing',
        async () => {
          const half = await w.statement({ ...APRIL, asOf: '2026-04-20' });
          assert.equal(half!.tables[0]!.columns.length, 7);
          assert.ok(
            half!.notes.some((n) => n.includes('not made of whole months')),
          );
          const sheet = await w.statement(
            APRIL,
            'manager',
            'bookkeeping_balance_sheet',
          );
          assert.ok(sheet && !JSON.stringify(sheet).includes('udget'));
        },
      );

      await t.test(
        'two rows for one month: no figure, and the reason',
        async () => {
          const twice = await w.budget('4000', '2026-04-02', '12000');
          const s = await w.statement(APRIL);
          assert.deepEqual(
            s!.tables[0]!.columns.slice(4),
            PLAIN,
            'a budget counted twice was shown',
          );
          assert.ok(
            s!.notes.some((n) =>
              n.includes('more than one row for account 4000'),
            ),
          );
          await w.archive(twice);
        },
      );

      await t.test(
        'who may not read the budget sees the statement and no trace',
        async () => {
          const give = await w.rolesFor('buyer');
          await give({
            company: w.f.scope,
            without: ['custom_budget_row_read'],
          });
          await w.readsBooks('buyer');
          const before = await w.denials();
          const s = await w.statement(APRIL, 'buyer');
          assert.ok(s, 'the statement itself was hidden');
          assert.ok(
            !JSON.stringify(s).includes('udget'),
            'a person without the right read the budget',
          );
          assert.equal(
            await w.denials(),
            before,
            'looking was recorded as refused',
          );
          await give({ company: w.f.scope });
          await w.readsBooks('buyer');
          assert.equal(
            (await w.statement(APRIL, 'buyer'))!.tables[0]!.columns[5],
            'Budget',
          );
        },
      );

      await t.test('the last row archived: as before the budget', async () => {
        await w.archive(income);
        const s = await w.statement(APRIL);
        assert.deepEqual(cells(s)[0]!.slice(4, 7), [
          '10000.00',
          'No budget',
          '',
        ]);
      });
    });
  },
);
