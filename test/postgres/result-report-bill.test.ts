// postgres-suite: postgres-510 (estimate 95 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { REVERSE, RUN } from '../helpers/job-months-world.js';
import {
  BILL_DEPARTMENT,
  BILL_SHOP,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { PERIOD, reportOf } from '../helpers/result-report-world.js';

// SHOP-RESULT-1B: the rent of two bills, months, and a second kind.
test(
  'the cost of bills stands with the shop, or the department, they name',
  { timeout: 1_200_000 },
  async (t) => {
    await withResultMarks('result-report-bill', 'bill', async (w) => {
      const r = await reportOf(w);
      const DAY = '2025-01-10';
      const bill = (
        owner: string,
        line: { amount: string; from?: string; months?: number },
        links: Record<string, string>,
      ) =>
        w.document('fee_note', owner, DAY, [line], undefined, undefined, links);

      await t.test(
        'rent of two bills: North 200.00, South 100.00, and nothing after the void of one',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const South = await w.shop(owner, 'South');
          const rents = [
            await bill(owner, { amount: '200' }, { [BILL_SHOP]: North }),
            await bill(owner, { amount: '100' }, { [BILL_SHOP]: South }),
          ];
          await rents[0]!.issue('200');
          await rents[1]!.issue('100');
          assert.deepEqual((await r.byShop(owner)).line('6000'), {
            North: '200.00',
            South: '100.00',
            'Not marked': '0.00',
            'Whole company': '300.00',
          });
          await r.agrees(owner, 'after two bills');
          await rents[1]!.void();
          // The undo is dated today: the period of the bill keeps its cost.
          const ask = { ...PERIOD, asOf: '2099-12-31' };
          const { line, found } = await r.byShop(owner, ask);
          assert.deepEqual(line('6000'), {
            North: '200.00',
            South: '0.00',
            'Not marked': '0.00',
            'Whole company': '200.00',
          });
          await r.agrees(owner, 'after the void', ask);
          assert.equal(await r.opens(owner, found), 2);
        },
      );

      await t.test(
        '1,200.00 for North over 12 months: 300.00 of it by March, and back',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const paid = await bill(
            owner,
            { amount: '1200', from: '2025-01-01', months: 12 },
            { [BILL_SHOP]: North },
          );
          await paid.issue('1200');
          await w.runAll(owner, 3);
          const ask = { ...PERIOD, asOf: '2025-03-31' };
          assert.equal(
            (await r.byShop(owner, ask)).line('6000').North,
            '300.00',
          );
          await r.agrees(owner, 'after three months', ask);
          await w.press(REVERSE, owner);
          const after = await r.agrees(owner, 'after a month taken back', ask);
          assert.ok(
            !after.notes.some((note) => note.startsWith('Not divided yet')),
            'months that name a shop are called undivided',
          );
          await w.press(RUN, owner);
          await r.agrees(owner, 'after the month again', ask);
        },
      );

      await t.test(
        'one kind at a time: the same cost by shop, and by department',
        async () => {
          const owner = await w.company();
          const North = await w.shop(owner, 'North');
          const service = await w.department('Service');
          await (
            await bill(
              owner,
              { amount: '25' },
              { [BILL_SHOP]: North, [BILL_DEPARTMENT]: service },
            )
          ).issue('25');
          await (
            await bill(owner, { amount: '7' }, { [BILL_DEPARTMENT]: service })
          ).issue('7');
          const by = async (kind: string) => {
            const got = (await r.report(owner, { ...PERIOD, by: kind }))!;
            return {
              columns: got.tables[0]!.columns.slice(4),
              cost: got.tables[0]!.rows[1]!.cells.slice(4),
              links: got.links!.map(({ label }) => label),
            };
          };
          assert.deepEqual(await by('shop'), {
            columns: ['North', 'Not marked', 'Whole company'],
            cost: ['25.00', '7.00', '32.00'],
            links: ['Without columns', 'By Department'],
          });
          assert.deepEqual(await by('department'), {
            columns: ['Service', 'Not marked', 'Whole company'],
            cost: ['32.00', '0.00', '32.00'],
            links: ['Without columns', 'By Shop'],
          });
        },
      );
    });
  },
);
