// postgres-suite: postgres-864 (estimate 110 s)
/**
 * ACCRUE-1 on PostgreSQL: 12 hours of finished outside work without a bill are
 * proposed from the record of the work, less what a bill took; a paper that says
 * its days gives each month its part; and one thing that is known in two ways is
 * asked for once. The work, its supplier and the bill are made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { EXPECTED } from '../../packages/canonical-model/src/expected-source.js';
import { applied } from '../helpers/books-ask-design.js';
import {
  dayIn,
  expectedWorld,
  lastDayIn,
  sixBills,
  withExpected,
} from '../helpers/expected-world.js';
import { DESIGN, note, RULES, worksWorld } from '../helpers/expected-works.js';
import { firstOf, today } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

test(
  'finished work without a bill, and a paper that says its days, are owed at the end of each month, once',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'expected-done',
      'bill',
      async (w) => {
        const x = expectedWorld(w);
        const bill = sixBills(w);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const { open, work, named, stated, drafted } = worksWorld(w, x);
        const rows = async (company: string) =>
          (await x.told(company)).filter(
            (row) => !row.includes(` ${lastDayIn(0)} `),
          );
        await t.test(
          '12 hours at 95.00 without a bill: 1,140.00 on the account a person names once',
          async () => {
            const company = await open();
            const other = await open();
            await work(company, null);
            assert.deepEqual(await rows(company), [], 'it is not finished');
            const job = await work(company, dayIn(-1, '12'));
            const [row, ...more] = (await x.list(company)).rows;
            assert.equal(more.length, 0);
            assert.equal(row!.values[EXPECTED.amount], '1140.00');
            assert.match(
              String(row!.values[EXPECTED.why]),
              /^“Blue tiles” was finished on 12 .*: 12 at CAD 95\.00, before tax\. No paper that names it is in the books on /u,
            );
            const unsaid = await x
              .press(company, row!.rowId, 'draftExpected')
              .read({ account: '2300' });
            assert.match(
              JSON.stringify(unsaid),
              /Choose the account of the cost/u,
            );
            const draft = await drafted(company, { cost: '6000' });
            // The bill of the next month stops nothing.
            await named(company, today(), '1140', job);
            assert.equal(await x.post(draft, company), 'succeeded');
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[key(-1)], cost[key(0)]], [114_000, 0]);
            assert.deepEqual(await rows(other), []);
            // The account is known now; another job asks no more for it.
            await work(company, dayIn(-1, '20'), '2');
            await drafted(company);
          },
        );

        await t.test(
          'work in a stage the company did not choose is not owed, nor is work that is called off',
          async () => {
            const company = await open();
            await work(company, dayIn(-1, '12'), '12', []);
            assert.deepEqual(await rows(company), [], 'it is only planned');
            await work(company, dayIn(-1, '13'), '12', ['finish', 'drop']);
            assert.deepEqual(await rows(company), [], 'it is called off');
            await work(company, dayIn(-1, '14'), '2');
            assert.match((await rows(company)).join(), /Not here \| 190\.00$/u);
          },
        );

        await t.test(
          'a bill took a part of it: what is left is owed; the rest came and it is gone',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            await named(company, dayIn(-1, '20'), '475', job);
            assert.match((await rows(company)).join(), /Not here \| 665\.00$/u);
            await named(company, dayIn(-1, '21'), '665', job);
            assert.deepEqual(await rows(company), []);
          },
        );

        await t.test(
          'a paper of three months dated in the last: the months before it carry their days',
          async () => {
            const company = await open(-2);
            const paper = await w.document(
              'fee_note',
              company,
              today(),
              [{ amount: '900' }],
              undefined,
              undefined,
              {},
              {
                [note('from_day')]: firstOf(-2),
                [note('to_day')]: lastDayIn(0),
              },
            );
            await paper.issue('900');
            const days = (n: number) => Number(lastDayIn(n).slice(8));
            const all = days(-2) + days(-1) + days(0);
            const part = (n: number) => Math.floor((90_000 * n) / all);
            const [first, second] = [part(days(-2)), part(days(-2) + days(-1))];
            const { rows: found } = await x.list(company);
            assert.deepEqual(
              found.map(({ values }) => Number(values[EXPECTED.amount]) * 100),
              [first, second],
            );
            for (let n = 0; n < 2; n += 1)
              assert.equal(
                await x.post(await drafted(company), company),
                'succeeded',
              );
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual(
              [cost[key(-2)], cost[key(-1)], cost[key(0)]],
              [first, second - first, 90_000 - second],
            );
          },
        );

        await t.test(
          'a bill of 620.00 for its days is taken back and entered again as 650.00, asked from 50.00 on: no row, 620.00 and 30.00',
          async () => {
            const company = await open();
            const days = [firstOf(-1), lastDayIn(-1)] as const;
            const old = await stated(company, dayIn(-1, '20'), '620', ...days);
            await old.void();
            await stated(company, today(), '650', ...days);
            // Whoever posts all that is offered does not double the month.
            const offered = await rows(company);
            if (offered.length) {
              const draft = await drafted(company, { cost: '6000' });
              assert.equal(await x.post(draft, company), 'succeeded');
              await x.turnBack();
            }
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[key(-1)], cost[key(0)]], [62_000, 3_000]);
            assert.deepEqual(offered, []);
          },
        );

        await t.test(
          'the same supplier bills every month and finished work too: one row, and one draft',
          async () => {
            const company = await w.company();
            await bill.six(company);
            assert.match((await rows(company)).join(), /410\.00/u);
            await work(company, dayIn(-1, '12'));
            const both = (await x.list(company)).rows.filter(
              ({ values }) => values[EXPECTED.day] === lastDayIn(-1),
            );
            assert.deepEqual(
              both.map(({ values }) => values[EXPECTED.amount]),
              ['1140.00'],
            );
            const draft = await drafted(company, { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            assert.deepEqual(
              (await rows(company)).map((row) => row.split(' | ').slice(3)),
              [['Posted for now', '1140.00']],
            );
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      (authored) =>
        withExpected(
          ...RULES.slice(0, -1),
          // Small differences are not asked for here.
          { ...RULES.at(-1), from: '50' },
        )(applied(authored as never, DESIGN) as never),
    );
  },
);
