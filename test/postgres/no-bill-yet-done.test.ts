// postgres-suite: postgres-864 (estimate 110 s)
/**
 * ACCRUE-1 on PostgreSQL: 12 hours of finished outside work without a bill are
 * proposed from the record of the work, less what a bill took; a paper that says
 * its days gives each month its part; and one thing that is known in two ways is
 * asked for once. The work, its supplier and the bill are made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { applied } from '../helpers/books-ask-design.js';
import {
  dayIn,
  noBillYetWorld,
  lastDayIn,
  sixBills,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import {
  DESIGN,
  glaze,
  note,
  RULES,
  WORK,
  worksWorld,
} from '../helpers/no-bill-yet-works.js';
import { firstOf, today } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

test(
  'finished work without a bill, and a paper that says its days, are owed at the end of each month, once',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-done',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const { open, work, named, paper, stated, drafted } = worksWorld(w, x);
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
            assert.equal(row!.values[NO_BILL_YET.amount], '1140.00');
            assert.match(
              String(row!.values[NO_BILL_YET.why]),
              /^“Blue tiles” was finished on 12 .*: 12 at CAD 95\.00, before tax\. No paper that names it is in the books on /u,
            );
            const unsaid = await x
              .press(company, row!.rowId, 'draftNoBillYet')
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
              found.map(({ values }) =>
                Math.round(Number(values[NO_BILL_YET.amount]) * 100),
              ),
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

        const off = (job: string) => x.putAway(WORK, job);
        const calledOff = async (job: string) => {
          const done = await w.world.invoke('custom_glaze_job_action_drop', {
            recordId: job,
            expectedRevision: 2,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** What last month holds once all that is offered is posted. */
        const withAllOffered = async (company: string) => {
          while ((await rows(company)).some((row) => row.includes('Not here')))
            assert.equal(
              await x.post(await drafted(company, { cost: '6000' }), company),
              'succeeded',
            );
          return (await x.costIn(company, '6000'))[key(-1)];
        };
        const nothingLeft = ['Not expected 0.00'];
        const lookedAt = async (company: string, names: RegExp) => {
          assert.deepEqual(await x.at(company, -1), ['Look first -']);
          assert.match(await x.noteAt(company, 'look'), names);
          const { rowId } = await x.rowAt(company, 'look');
          const no = await x
            .press(company, rowId, 'draftNoBillYet')
            .read({ account: '2300', cost: '6000' });
          assert.equal(no.kind, 'refused', JSON.stringify(no));
        };

        await t.test(
          'the record of the work is archived and made anew, its bill of 1,140.00 names the old one: last month holds 1,140.00 and not 2,280.00',
          async () => {
            const company = await open();
            const old = await work(company, dayIn(-1, '12'));
            await named(company, dayIn(-1, '20'), '1140', old);
            await off(old);
            assert.deepEqual(await rows(company), []);
            const again = await work(company, dayIn(-1, '12'));
            assert.equal(await withAllOffered(company), 114_000);
            // Nothing is asked for, and “Everything” says why.
            assert.deepEqual(await x.at(company, -1), nothingLeft);
            assert.deepEqual(await x.told(company, 'To look at'), []);
            // With a bill of its own, of this month, last month stays as it is.
            await named(company, today(), '1140', again);
            assert.deepEqual(await x.at(company, -1), nothingLeft);
            // Entered again with an hour more: only that hour is left.
            const more = await open();
            const first = await work(more, dayIn(-1, '12'));
            await named(more, dayIn(-1, '20'), '1140', first);
            await calledOff(first);
            await work(more, dayIn(-1, '12'), '13');
            assert.deepEqual(await x.at(more, -1), ['Not here 95.00']);
            assert.match(
              await x.noteAt(more, 'missing'),
              /“Blue tiles” was called off, and “.*” of 20 .*, CAD 1,140\.00, that names it stood in the books on .*, so it is taken off/u,
            );
          },
        );

        await t.test(
          'the first bill never named the work, was taken back and entered again with it: last month holds 1,140.00 and not 2,280.00',
          async () => {
            const company = await open();
            const old = await bill.bill(company, dayIn(-1, '20'), '1140');
            const job = await work(company, dayIn(-1, '12'));
            // It stands and names nothing: nobody can know it.
            await lookedAt(
              company,
              /of 20 .*, CAD 1,140\.00, names no work and stood in the books on /u,
            );
            await old.void();
            await lookedAt(company, /CAD 1,140\.00, .* taken back since/u);
            await named(company, today(), '1140', job);
            assert.equal(await withAllOffered(company), 114_000);
            assert.deepEqual(await x.at(company, -1), nothingLeft);
          },
        );

        await t.test(
          'two real jobs of one day and one name, the billed one is called off: the other one is shown with the reason, and is owed once a person says that it is something else',
          async () => {
            const company = await open();
            const billed = await work(company, dayIn(-1, '12'));
            await named(company, dayIn(-1, '20'), '1140', billed);
            await work(company, dayIn(-1, '12'));
            assert.deepEqual(await x.at(company, -1), ['Not here 1140.00']);
            await calledOff(billed);
            assert.deepEqual(
              await x.at(company, -1),
              nothingLeft,
              'what was taken off whole leaves no trace',
            );
            assert.match(
              await x.noteAt(company, 'dismissed'),
              /“Blue tiles” was called off, .*CAD 1,140\.00, .* so it is taken off\. If it is something else, say so/u,
            );
            const { rowId } = await x.rowAt(company, 'dismissed');
            const no = await x
              .press(company, rowId, 'draftNoBillYet')
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            await x.say(company, 'dismissed', /is something else: both are/u);
            assert.deepEqual(await x.at(company, -1), ['Not here 1140.00']);
            assert.equal(await withAllOffered(company), 228_000);
          },
        );

        await t.test(
          'one small bill that names no work and was taken back: entries that are posted stand, and one answer about it counts for all work of the supplier',
          async () => {
            const company = await open();
            const small = await bill.bill(company, dayIn(-1, '20'), '62');
            for (const day of ['12', '13', '14'])
              await work(company, dayIn(-1, day));
            await drafted(company, { cost: '6000' });
            const [draft] = (await x.list(company)).rows.flatMap(
              ({ values }) => values[NO_BILL_YET.draftRecord] ?? [],
            );
            assert.equal(
              await x.post(String(draft).split(' ')[1]!, company),
              'succeeded',
            );
            await small.void();
            assert.deepEqual(await x.at(company, -1), [
              'Look first -',
              'Look first -',
              'Posted, and something is asked 1140.00',
            ]);
            assert.match(
              await x.noteAt(company, 'asks'),
              /CAD 62\.00, names no work .*say there that it does not come for .*: then the opposite of our entry can be drafted/u,
            );
            assert.match(
              await x.say(
                company,
                'asks',
                /is for no work of .* in this list/u,
              ),
              /in this company\."[^\]]*one of them after all, say “It does not come any more”/u,
            );
            assert.deepEqual(await x.at(company, -1), [
              'Not here 1140.00',
              'Not here 1140.00',
              'Posted for now 1140.00',
            ]);
            assert.doesNotMatch(await x.noteAt(company, 'stands'), /62\.00/u);
            // The way back that was said: one of them it was, the others stay.
            await x.say(company, 'missing', /^It does not come any more/u);
            assert.deepEqual(await x.at(company, -1), [
              'Not expected 1140.00',
              'Not here 1140.00',
              'Posted for now 1140.00',
            ]);
          },
        );

        await t.test(
          'the entry is posted and the old bill was for the same work: said so, the opposite is offered',
          async () => {
            const company = await open();
            const small = await bill.bill(company, dayIn(-1, '20'), '62');
            await work(company, dayIn(-1, '12'));
            assert.equal(await withAllOffered(company), 6_200 + 114_000);
            await small.void();
            assert.match(
              await x.say(company, 'asks', /^It does not come for /u),
              /until somebody says it another way.*the list offers its opposite/u,
            );
            assert.deepEqual(await x.at(company, -1), [
              'Twice in this month 1140.00',
            ]);
            assert.equal(
              await x.post(await x.draft(company, 'both'), company),
              'succeeded',
            );
            assert.equal((await x.costIn(company, '6000'))[key(-1)], 6_200);
          },
        );

        await t.test(
          'an old record of another day, two that could be meant, or a bill of another amount: looked at first, each is named, and a person says that it is something else',
          async () => {
            const day = await open();
            const old = await work(day, dayIn(-1, '12'));
            await named(day, dayIn(-1, '20'), '1140', old);
            await off(old);
            await work(day, dayIn(-1, '14'));
            await lookedAt(day, /“Blue tiles” was archived, .*CAD 1,140\.00/u);
            assert.match(
              await x.say(day, 'look', /of 12 .* is something else: both are/u),
              /in this company\."[^\]]*the same after all, say “It does not come any more”/u,
            );
            assert.deepEqual(await x.at(day, -1), ['Not here 1140.00']);
            await x.say(day, 'missing', /^It does not come any more/u);
            assert.deepEqual(await x.at(day, -1), ['Not expected 1140.00']);

            const two = await open();
            for (const [on, amount] of [
              ['20', '1140'],
              ['21', '950'],
            ] as const) {
              const one = await work(two, dayIn(-1, '12'));
              await named(two, dayIn(-1, on), amount, one);
              await off(one);
            }
            await work(two, dayIn(-1, '12'));
            await lookedAt(
              two,
              /CAD 1,140\.00.*CAD 950\.00|CAD 950\.00.*CAD 1,140\.00/u,
            );

            const amount = await open();
            const less = await bill.bill(amount, dayIn(-1, '20'), '620');
            await less.void();
            const job = await work(amount, dayIn(-1, '12'));
            await named(amount, today(), '1140', job);
            await lookedAt(amount, /CAD 620\.00, names no work/u);
            // Of two new ones nobody knows which stands for the old one.
            const both = await open();
            const only = await work(both, dayIn(-1, '12'));
            await named(both, dayIn(-1, '20'), '1140', only);
            await off(only);
            await work(both, dayIn(-1, '12'));
            await work(both, dayIn(-1, '12'));
            assert.deepEqual(await x.at(both, -1), [
              'Look first -',
              'Look first -',
            ]);
          },
        );

        await t.test(
          'our own entry for the old record still stands: the new one is looked at first, until the opposite is posted',
          async () => {
            const company = await open();
            const old = await work(company, dayIn(-1, '12'));
            assert.equal(await withAllOffered(company), 114_000);
            await off(old);
            await work(company, dayIn(-1, '12'));
            assert.deepEqual(await x.at(company, -1), [
              'Look first -',
              'Twice in this month 1140.00',
            ]);
            assert.match(
              await x.noteAt(company, 'look'),
              /our entry \d+ of .*, CAD 1,140\.00, made for it stood/u,
            );
            assert.equal(
              await x.post(await x.draft(company, 'both'), company),
              'succeeded',
            );
            assert.deepEqual(await x.at(company, -1), ['Not here 1140.00']);
            assert.equal(await withAllOffered(company), 114_000);
          },
        );

        await t.test(
          'other work of the same supplier is asked for as before: another day, name and amount, or archived before it was finished',
          async () => {
            const company = await open();
            const old = await work(company, dayIn(-1, '12'), '10');
            await named(company, dayIn(-1, '20'), '950', old);
            const renamed = await w.world.invoke('custom_glaze_job_update', {
              recordId: old,
              expectedRevision: 2,
              patch: { [glaze('name')]: 'Red tiles' },
            });
            assert.equal(renamed.outcome, 'succeeded');
            await off(old);
            const job = await work(company, dayIn(-1, '14'));
            assert.deepEqual(await x.at(company, -1), ['Not here 1140.00']);
            // A bill of another work of that supplier is no question here.
            const other = await work(company, dayIn(-1, '15'), '3');
            await named(company, dayIn(-1, '22'), '285', other);
            await paper(company, dayIn(-1, '23'), '1140', job);
            assert.deepEqual(await x.at(company, -1), [
              'Here, not posted 1140.00',
            ]);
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
              ({ values }) => values[NO_BILL_YET.day] === lastDayIn(-1),
            );
            assert.deepEqual(
              both.map(({ values }) => values[NO_BILL_YET.amount]),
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
        withNoBillYet(
          ...RULES.slice(0, -1),
          // Small differences are not asked for here.
          { ...RULES.at(-1), from: '50' },
        )(applied(authored as never, DESIGN) as never),
    );
  },
);
