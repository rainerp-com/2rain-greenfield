// postgres-suite: postgres-868 (estimate 120 s)
/**
 * ACCRUE-1 on PostgreSQL: what became of the record after its entry was posted.
 * An entry is known by its record alone, so finished work whose day, supplier or
 * stage is corrected never asks for a second one, and an entry that nobody owes
 * any more says so. And what cannot be worked out: a bill in another currency,
 * an entry by hand, two things that may be one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { monthWords } from '../../packages/canonical-model/src/monthly-books.js';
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
  DONE_BY,
  glaze,
  note,
  RULES,
  worksWorld,
} from '../helpers/no-bill-yet-works.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

test(
  'an entry is known by its record, whatever becomes of that, and what cannot be worked out is looked at first',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-corrected',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const { open, work, named, paper } = worksWorld(w, x);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const inDollars = { USD: [[dayIn(-1, '20'), '1.35']] } as const;
        const costs = async (company: string) =>
          (await x.costIn(company, '6000'))[key(-1)] ?? 0;
        /** Twelve hours of last month, drafted and posted. */
        const posted = async () => {
          const company = await open();
          const job = await work(company, dayIn(-1, '12'));
          const draft = await x.draft(company, 'missing', { cost: '6000' });
          assert.equal(await x.post(draft, company), 'succeeded');
          assert.equal(await costs(company), 114_000);
          return { company, job };
        };
        const ok = async (operation: string, input: object) => {
          const done = await w.world.invoke(operation, input as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const corrected = (job: string, patch: object) =>
          ok('custom_glaze_job_update', {
            recordId: job,
            expectedRevision: 2,
            patch,
          });

        const other = randomUUID();
        await ok('custom_account_create', {
          recordId: other,
          values: { 'northstar.app:field.custom_account_name': 'Another' },
          relations: {},
        });
        for (const [what, change] of [
          [
            'to an earlier month',
            (job: string) =>
              corrected(job, { [glaze('finished_on')]: dayIn(-2) }),
          ],
          [
            'to another supplier',
            (job: string) => x.relate(DONE_BY, job, other),
          ],
        ] as const)
          await t.test(
            `corrected ${what}: one row, and no second draft`,
            async () => {
              const { company, job } = await posted();
              await change(job);
              assert.deepEqual(
                await x.at(company, -1),
                ['Posted for now 1140.00'],
                'the same work is asked for a second time',
              );
            },
          );

        for (const [what, words, change] of [
          [
            'moved to a later month',
            /was moved to another month: it is finished on /u,
            (job: string) =>
              corrected(job, { [glaze('finished_on')]: firstOf(0) }),
          ],
          [
            'called off',
            /“Blue tiles” was called off/u,
            (job: string) =>
              ok('custom_glaze_job_action_drop', {
                recordId: job,
                expectedRevision: 2,
              }),
          ],
          [
            'archived',
            /“Blue tiles” was archived/u,
            (job: string) =>
              ok('custom_glaze_job_archive', {
                recordId: job,
                expectedRevision: 2,
              }),
          ],
        ] as const)
          await t.test(
            `${what} after its entry: the row stays, and the opposite brings the month back to 0.00`,
            async () => {
              const { company, job } = await posted();
              await change(job);
              assert.deepEqual(
                await x.at(company, -1),
                ['Twice in this month 1140.00'],
                'the entry lost its row',
              );
              assert.match(await x.noteAt(company, 'both'), words);
              const opposite = await x.draft(company, 'both');
              assert.equal(await x.post(opposite, company), 'succeeded');
              assert.equal(await costs(company), 0);
              assert.deepEqual(await x.at(company, -1), []);
            },
          );

        await t.test(
          'a bill in another currency without a quantity: no amount is worked out, and a person says that it was the whole',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            await useOtherCurrencies(w.pool, company, inDollars);
            const dollars = await paper(company, dayIn(-1, '20'), '832', job, {
              [note('currency')]: 'USD',
            });
            await dollars.issue('832');
            assert.deepEqual(
              await x.at(company, -1),
              ['Look first -'],
              'another currency was taken off as if it were the same',
            );
            assert.match(
              await x.noteAt(company, 'look'),
              /USD 832\.00 names it/u,
            );
            const { rowId } = await x.rowAt(company, 'look');
            const no = await x
              .press(company, rowId, 'draftNoBillYet')
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            await x.say(company, 'look', /does not come any more/u);
            assert.deepEqual(await x.at(company, -1), ['Not expected -']);
          },
        );

        await t.test(
          'with a quantity on both sides the hours that are left count, whatever the currency',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            await useOtherCurrencies(w.pool, company, inDollars);
            const five = await paper(
              company,
              dayIn(-1, '20'),
              '350',
              job,
              { [note('currency')]: 'USD' },
              '5',
            );
            await five.issue('350');
            assert.deepEqual(await x.at(company, -1), ['Not here 665.00']);
          },
        );

        await t.test(
          'an entry by hand on the account that is chosen is looked at before the review, and on a known one before the press',
          async () => {
            const company = await open();
            const byHand = await w.journal(
              company,
              [
                ['6000', 'debit', '1140'],
                ['2300', 'credit', '1140'],
              ],
              {},
              { date: lastDayIn(-1) },
            );
            await byHand.post();
            await work(company, dayIn(-1, '12'));
            const { rowId } = await x.rowAt(company, 'missing');
            const seen = await x
              .press(company, rowId, 'draftNoBillYet')
              .read({ account: '2300', cost: '6000' });
            assert.equal(
              seen.kind,
              'ask',
              `the entry by hand was not looked at: ${JSON.stringify(seen)}`,
            );
            assert.match(
              JSON.stringify(seen),
              /Look first: entry \d+ of .*, CAD 1,140.00, by hand on account 6000/u,
            );
            await x.say(company, 'missing', /was it$/u);
            assert.deepEqual(await x.at(company, -1), ['Not expected 1140.00']);
            // Another job, for which that entry is something else.
            await work(company, dayIn(-1, '13'), '2');
            await x.say(company, 'missing', /is something else$/u);
            const draft = await x.draft(company, 'missing', { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            assert.equal(await costs(company), 114_000 + 19_000);
            // The account is known by now.
            await work(company, dayIn(-1, '14'), '3');
            assert.deepEqual(await x.at(company, -1), [
              'Look first 285.00',
              'Not expected 1140.00',
              'Posted for now 190.00',
            ]);
          },
        );

        await t.test(
          'what may be the same is named in the row, and a person keeps both',
          async () => {
            const company = await w.company();
            await bill.six(company);
            await work(company, dayIn(-1, '12'), '1');
            assert.deepEqual(await x.at(company, -1), ['Not here 95.00']);
            assert.match(
              await x.noteAt(company, 'missing'),
              /it may be the same: “Monthly bills”, CAD 410.00. If both are owed/u,
            );
            assert.match(
              await x.say(
                company,
                'missing',
                /“Monthly bills” is something else/u,
              ),
              /in this company\."[^\]]*one after all, say “It does not come for .*” on the row of one of them/u,
            );
            assert.deepEqual(await x.at(company, -1), [
              'Not here 410.00',
              'Not here 95.00',
            ]);
            // The way back that was said: one row is left to draft.
            await x.say(company, 'missing', /^It does not come for /u);
            assert.deepEqual(
              (await x.at(company, -1)).map((row) =>
                row.replace(/ [\d.]+$/u, ''),
              ),
              ['Not expected', 'Not here'],
            );
          },
        );

        await t.test(
          'a bill for all of it at a lower price: the row says how the rest ends',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            await named(company, dayIn(-1, '20'), '1080', job);
            assert.deepEqual(await x.at(company, -1), ['Not here 60.00']);
            assert.match(
              await x.noteAt(company, 'missing'),
              /was for all of it, say “It does not come any more”/u,
            );
          },
        );
        await t.test(
          'what does not come any more counts from the month-end it was said at: the month before is still offered',
          async () => {
            const company = await open(-2);
            const job = await work(company, dayIn(-2, '12'));
            await named(company, dayIn(-1, '20'), '1080', job);
            const both = async () => [
              await x.at(company, -2),
              await x.at(company, -1),
            ];
            assert.deepEqual(await both(), [
              ['Not here 1140.00'],
              ['Not here 60.00'],
            ]);
            await x.say(
              company,
              'missing',
              /does not come any more/u,
              'It was for all of it',
              1,
            );
            assert.deepEqual(
              await both(),
              [['Not here 1140.00'], ['Not expected 60.00']],
              'more was taken off than the person was shown',
            );
          },
        );

        await t.test(
          'expected again, said on a later row: the review says that what was said earlier is taken back as well',
          async () => {
            const company = await open(-2);
            await work(company, dayIn(-2, '12'));
            await x.say(company, 'missing', /does not come any more/u);
            const both = async () => [
              await x.at(company, -2),
              await x.at(company, -1),
            ];
            assert.deepEqual(await both(), [
              ['Not expected 1140.00'],
              ['Not expected 1140.00'],
            ]);
            const review = async (nth: number) => {
              const { rowId } = await x.rowAt(company, 'dismissed', nth);
              const seen = await x
                .press(company, rowId, 'answerNoBillYet')
                .read({ answer: 'back', reason: 'It comes' });
              assert.equal(seen.kind, 'review', JSON.stringify(seen));
              return JSON.stringify(seen);
            };
            const words = `Somebody said for ${monthWords(firstOf(-2))} that it does not come any more. That is taken back as well`;
            assert.ok(
              (await review(1)).includes(words),
              'the press takes back more than it says',
            );
            assert.ok(!(await review(0)).includes('taken back as well'));
            await x.say(
              company,
              'dismissed',
              /is expected again/u,
              'It comes',
              1,
            );
            assert.deepEqual(await both(), [
              ['Not here 1140.00'],
              ['Not here 1140.00'],
            ]);
          },
        );

        await t.test(
          'an entry made for another rule is no entry by hand, also for a person who may not read that rule',
          async () => {
            const company = await w.company();
            await bill.six(company);
            await work(company, dayIn(-1, '12'), '1');
            const draft = await x.draft(company, 'missing', { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            await withoutRight(w)(
              'northstar.app:permission.custom_glaze_job_read',
              async () => {
                assert.deepEqual(await x.at(company, -1), ['Not here 410.00']);
              },
            );
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      (authored) =>
        withNoBillYet(...RULES)(applied(authored as never, DESIGN) as never),
    );
  },
);
