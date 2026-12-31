// postgres-suite: postgres-527 (estimate 56 s)
/**
 * ACCRUE-1 on PostgreSQL: two lists that are counted are two things, each with
 * an entry of its own; what one costs is what was said for that month-end or
 * before it, in the currency that was said; and hours that were clocked after
 * the entry are named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import {
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { applied } from '../helpers/books-ask-design.js';
import { clockWorld, FIRING } from '../helpers/no-bill-yet-clock.js';
import {
  dayIn,
  noBillYetWorld,
  lastDayIn,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import { DESIGN, RULES, worksWorld } from '../helpers/no-bill-yet-works.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

type Json = Record<string, unknown>;
const counted = (label: string, list: string) => ({
  kind: 'declareNoBillYet',
  label,
  list,
  listDay: TIME.day,
  listMuch: TIME.hours,
});
const design = (authored: Json): Json => {
  const typed = applied(authored as never, [
    ...DESIGN,
    {
      kind: 'addRecordType',
      label: 'Firing',
      companyOwnership: 'entityOwned',
      fields: [{ type: 'text', label: 'Name' }],
    },
  ]) as Json;
  const clocked = applied(
    typed as never,
    draftTimeEntries(typed as never, { entityId: FIRING }, []) as never,
  ) as Json;
  return withNoBillYet(
    RULES[1] as Json,
    counted('Hours not paid yet', TIME_SOURCES.days),
    counted('Extra for hours', TIME_SOURCES.entries),
  )(clocked);
};

test(
  'two lists that are counted, each at its own average of the time',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-lists',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const { open } = worksWorld(w, x);
        const key = (n: number) => firstOf(n).slice(0, 7);
        /** What one costs, said on the row of a list at a month-end. */
        const said = async (
          company: string,
          months: number,
          what: string,
          rate: string,
          currency = 'CAD',
        ) => {
          const row = (await x.list(company)).rows.find(
            ({ values }) =>
              values[NO_BILL_YET.day] === lastDayIn(months) &&
              String(values[NO_BILL_YET.rule]).includes(what),
          );
          assert.ok(row, JSON.stringify(await x.told(company)));
          const done = await x.press(company, row.rowId, 'sayNoBillYet').done({
            rate,
            currency,
            through: lastDayIn(months - 1),
          });
          assert.equal(done.kind, 'done', JSON.stringify(done));
        };
        const forty = async (company: string, month: number) => {
          const worked = await clockWorld(w, company);
          for (const day of ['03', '04', '05', '06', '09'])
            await worked(dayIn(month, day), 8);
          return worked;
        };

        await t.test(
          'two lists, 1,200.00 and 900.00: two drafts, and the month holds 2,100.00',
          async () => {
            const company = await open();
            await forty(company, -1);
            await said(company, -1, 'hours_not_paid_yet', '30');
            await said(company, -1, 'extra_for_hours', '22.5');
            assert.deepEqual(await x.at(company, -1), [
              'Not here 1200.00',
              'Not here 900.00',
            ]);
            const made = [
              await x.draft(company, 'missing', { cost: '6000' }),
              await x.draft(company, 'missing', { cost: '6000' }),
            ];
            assert.notEqual(
              made[0],
              made[1],
              'the second list was given the draft of the first',
            );
            for (const one of made)
              assert.equal(await x.post(one, company), 'succeeded');
            assert.equal((await x.costIn(company, '6000'))[key(-1)], 210_000);
          },
        );

        await t.test(
          'another average later changes no month before it; more hours are named; another currency makes no second draft',
          async () => {
            const company = await open(-2);
            const worked = await forty(company, -2);
            await said(company, -2, 'hours_not_paid_yet', '30');
            const draft = await x.draft(company, 'missing', { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            const first = async () =>
              (await x.at(company, -2)).filter((row) => row !== 'Look first -');
            await said(company, -1, 'hours_not_paid_yet', '28');
            assert.deepEqual(await first(), ['Posted for now 1200.00']);
            await worked(dayIn(-2, '10'), 3);
            assert.deepEqual(await first(), ['Posted for now 1200.00']);
            assert.match(
              await x.noteAt(company, 'stands'),
              /CAD 1,290\.00 is owed now: CAD 90\.00 more than the entry says/u,
            );
            await said(company, -2, 'hours_not_paid_yet', '25', 'USD');
            const [row, ...more] = await first();
            assert.deepEqual(
              [row, more],
              ['Twice in this month 1200.00', []],
              'the same hours are asked for a second time',
            );
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      design,
    );
  },
);
