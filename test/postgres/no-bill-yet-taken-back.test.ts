// postgres-suite: postgres-867 (estimate 110 s)
/**
 * ACCRUE-1 on PostgreSQL: what stands in the books at the end of a month. The
 * ledger dates the void of a paper, and the way back of an entry by hand, on a
 * later day: until then it stood, and after it the thing is owed again. And what
 * a person made of a draft: another day back, a job on its line.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openedRecordKey } from '../../packages/runtime/src/opened-record-run.js';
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
  note,
  RULES,
  worksWorld,
} from '../helpers/no-bill-yet-works.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import { firstOf, today } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const journal = (local: string) =>
  `northstar.app:field.bookkeeping_draft_${local}`;

test(
  'a month carries what stood in the books at its end, whatever was taken back later',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-taken-back',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const { open, work, paper, stated } = worksWorld(w, x);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const drop = async (recordId: string, day = dayIn(-1)) => {
          // As if the press had been on that day.
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            const { rowCount } = await client.query(
              "UPDATE platform.ledger_entries SET accounting_date=$2::date WHERE record_id=$1 AND reason_code='openItem.void'",
              [recordId, day],
            );
            assert.equal(rowCount, 1);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };

        await t.test(
          'a bill of last month that is taken back today: last month holds it, so nothing is drafted or posted beside it',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await x.draft(company);
            const paid = await bill.bill(company, dayIn(-1, '20'), '432');
            await paid.void();
            assert.deepEqual(
              await x.at(company, -1),
              ['Drafted, not needed any more 410.00'],
              'the bill that was taken back later is not seen',
            );
            assert.match(
              await x.post(draft, company),
              /CAD 432\.00 came in this month/u,
            );
            await x.archive(draft);
            assert.deepEqual(await x.at(company, -1), []);
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[key(-1)], cost[key(0)]], [43_200, -43_200]);
            // Taken back in its own month it never stood at the end of it.
            await drop(paid.recordId);
            assert.deepEqual(await x.at(company, -1), ['Not here 410.00']);
          },
        );

        await t.test(
          'the same for finished work: its bill stood at the end of the month',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            const whole = await paper(company, dayIn(-1, '20'), '1140', job);
            await whole.issue('1140');
            await whole.void();
            assert.deepEqual(await x.at(company, -1), []);
            await drop(whole.recordId);
            assert.deepEqual(await x.at(company, -1), ['Not here 1140.00']);
          },
        );

        /** Drafts and posts all that is offered at the last month-end. */
        const postAll = async (company: string) => {
          while (
            (await x.at(company, -1)).some((row) => /^Not here/u.test(row))
          )
            assert.equal(
              await x.post(
                await x.draft(company, 'missing', { cost: '6000' }),
                company,
              ),
              'succeeded',
            );
          await x.turnBack();
          const cost = await x.costIn(company, '6000');
          return [cost[key(-1)], cost[key(0)]];
        };
        const whole = [firstOf(-1), lastDayIn(-1)] as const;

        await t.test(
          'a bill that says its days, taken back today and entered again: what it left in last month is taken off',
          async () => {
            const company = await open();
            const old = await stated(company, dayIn(-1, '20'), '620', ...whole);
            await old.void();
            await stated(company, today(), '650', ...whole);
            assert.deepEqual(
              await x.at(company, -1),
              ['Not here 30.00'],
              'the bill that was taken back since is not seen',
            );
            assert.match(
              await x.noteAt(company, 'missing'),
              /of 20 .*, CAD 620\.00, was in the books on .* and taken back since, so it is taken off/u,
            );
            // 620.00 and 30.00, and then 650.00 less itself.
            assert.deepEqual(await postAll(company), [65_000, 0]);
          },
        );

        await t.test(
          'entered again for as much or less: nothing is left; taken back in its own month: all of it is owed',
          async () => {
            const company = await open();
            const old = await stated(company, dayIn(-1, '20'), '620', ...whole);
            await old.void();
            await stated(company, today(), '600', ...whole);
            assert.deepEqual(await x.at(company, -1), []);
            await drop(old.recordId);
            assert.deepEqual(await x.at(company, -1), ['Not here 600.00']);
          },
        );

        await t.test(
          'over three months, 900.00 taken back and 930.00 entered: only the month-end at which the old one stood changes',
          async () => {
            const company = await open(-3);
            const days = [firstOf(-3), lastDayIn(-1)] as const;
            const old = await stated(company, dayIn(-1, '05'), '900', ...days);
            await old.void();
            await stated(company, today(), '930', ...days);
            const length = (n: number) => Number(lastDayIn(n).slice(8));
            const all = length(-3) + length(-2) + length(-1);
            const part = (n: number) =>
              `Not here ${(Math.floor((93_000 * n) / all) / 100).toFixed(2)}`;
            assert.deepEqual(
              [
                await x.at(company, -3),
                await x.at(company, -2),
                await x.at(company, -1),
              ],
              [
                [part(length(-3))],
                [part(length(-3) + length(-2))],
                ['Not here 30.00'],
              ],
            );
          },
        );

        await t.test(
          'two that were taken back, or days that overlap in part: looked at first, each is named, nothing is drafted',
          async () => {
            const refused = async (company: string) => {
              assert.deepEqual(await x.at(company, -1), ['Look first -']);
              const { rowId } = await x.rowAt(company, 'look');
              const no = await x
                .press(company, rowId, 'draftNoBillYet')
                .read({ account: '2300', cost: '6000' });
              assert.equal(no.kind, 'refused', JSON.stringify(no));
              return x.noteAt(company, 'look');
            };
            const two = await open();
            for (const amount of ['620', '610'])
              await (
                await stated(two, dayIn(-1, '20'), amount, ...whole)
              ).void();
            await stated(two, today(), '650', ...whole);
            assert.match(
              await refused(two),
              /CAD 6[12]0\.00, and “.*CAD 6[12]0\.00, were in the books on .*This one may stand for them/u,
            );
            await x.say(two, 'look', /does not come any more/u);
            assert.deepEqual(await x.at(two, -1), ['Not expected -']);
            const part = await open();
            await (
              await stated(
                part,
                dayIn(-1, '20'),
                '620',
                firstOf(-1),
                dayIn(-1, '20'),
              )
            ).void();
            await stated(part, today(), '650', ...whole);
            assert.match(
              await refused(part),
              /CAD 620\.00, was in the books on .*This one may stand for it/u,
            );
          },
        );

        await t.test(
          'our own entry for the old bill still stands: the new one is looked at first and names it, until the opposite is posted',
          async () => {
            const company = await open();
            const old = await stated(company, today(), '620', ...whole);
            assert.deepEqual(await postAll(company), [62_000, 0]);
            await old.void();
            await stated(company, today(), '650', ...whole);
            assert.deepEqual(
              await x.at(company, -1),
              ['Look first -', 'Twice in this month 620.00'],
              'the new bill is offered beside our entry for the old one',
            );
            assert.match(
              await x.noteAt(company, 'look'),
              /^Our entry \d+ of .*, CAD 620\.00, still stands, and “.*”, for which it was made, was taken back since\./u,
            );
            const { rowId } = await x.rowAt(company, 'look');
            const no = await x
              .press(company, rowId, 'draftNoBillYet')
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            assert.equal(
              await x.post(await x.draft(company, 'both'), company),
              'succeeded',
            );
            assert.deepEqual(await x.at(company, -1), ['Not here 650.00']);
            assert.equal((await postAll(company))[0], 65_000);
          },
        );

        await t.test(
          'a bill on two cost accounts that was booked and taken back on one day: our entry for each account is found, and nothing is offered beside them',
          async () => {
            const company = await open();
            const enter = async () => {
              const one = await w.document(
                'fee_note',
                company,
                today(),
                [{ amount: '620' }, { amount: '100', role: 'other_expense' }],
                undefined,
                undefined,
                {},
                { [note('from_day')]: whole[0], [note('to_day')]: whole[1] },
              );
              await one.issue('720');
              return one;
            };
            const old = await enter();
            await postAll(company);
            await old.void();
            await enter();
            assert.deepEqual(
              await x.at(company, -1),
              [
                'Look first -',
                'Look first -',
                'Twice in this month 100.00',
                'Twice in this month 620.00',
              ],
              'the new bill is offered beside our entry on one of the accounts',
            );
          },
        );

        await t.test(
          'an old bill that said no days is named on the new row, with its day and its amount',
          async () => {
            const company = await open();
            const old = await bill.bill(company, dayIn(-1, '20'), '620');
            await stated(company, today(), '650', ...whole);
            assert.doesNotMatch(
              await x.noteAt(company, 'missing'),
              /620\.00/u,
              'a bill that stands is another one',
            );
            await old.void();
            assert.deepEqual(await x.at(company, -1), ['Not here 650.00']);
            assert.match(
              await x.noteAt(company, 'missing'),
              /“.*” of 20 .*, CAD 620\.00, was in the books on .* and taken back since\. It says no days, so nothing is taken off for it/u,
            );
          },
        );

        await t.test(
          'booked before the months that are read, and taken back since: it stood, and it is no credit in an average',
          async () => {
            const company = await w.company();
            const old = await bill.bill(company, dayIn(-20), '432');
            const days = [firstOf(-20), lastDayIn(3)] as const;
            const long = await stated(company, dayIn(-20), '2400', ...days);
            await bill.six(company);
            await old.void();
            await long.void();
            await stated(company, today(), '2400', ...days);
            // Last, for no posting passes a balance that was moved by hand.
            await drop(old.recordId, dayIn(-2));
            assert.deepEqual(
              await x.at(company, -1),
              ['Not here 410.00'],
              'an old bill is not seen, or counts as a credit of last month',
            );
          },
        );

        await t.test(
          'an entry by hand was it, and is turned back: the next month-end owes it again and shows 0.00',
          async () => {
            const company = await w.company();
            await bill.six(company, 2, '410');
            const byHand = await w.journal(
              company,
              [
                ['6000', 'debit', '410'],
                ['2300', 'credit', '410'],
              ],
              {},
              { date: lastDayIn(-2), reverse_on: firstOf(-1) },
            );
            await byHand.post();
            await x.turnBack();
            assert.deepEqual(await x.at(company, -2), ['Look first 410.00']);
            await x.say(company, 'look', /was it$/u);
            assert.deepEqual(await x.at(company, -2), ['Not expected 410.00']);
            assert.match(
              await x.noteAt(company, 'dismissed'),
              /It is owed again once that entry is turned back/u,
            );
            // Of the month before, and its own.
            assert.deepEqual(await x.at(company, -1), [
              'Not here 410.00',
              'Not here 410.00',
            ]);
            assert.equal(
              await x.post(await x.draft(company), company),
              'succeeded',
            );
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[key(-2)], cost[key(-1)]], [41_000, 0]);
          },
        );

        await t.test(
          'the draft has to turn back on the day after, not a month later',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await x.draft(company);
            const changed = await w.world.invoke('bookkeeping_draft_update', {
              recordId: draft,
              expectedRevision: 1,
              patch: { [journal('reverse_on')]: firstOf(1) },
            });
            assert.equal(changed.outcome, 'succeeded', JSON.stringify(changed));
            assert.match(
              await x.post(draft, company, 2),
              new RegExp(`“Reverse on” has to be ${firstOf(0)}`, 'u'),
            );
          },
        );

        await t.test(
          'a person said that it does not come any more: its draft is not posted',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await x.draft(company);
            await x.say(company, 'drafted', /does not come any more/u);
            assert.match(
              await x.post(draft, company),
              /Somebody said that it does not come\. The draft cannot be posted/u,
            );
            await x.archive(draft);
            assert.deepEqual(await x.at(company, -1), ['Not expected 410.00']);
          },
        );

        await t.test(
          'a job that was added on the draft is on the opposite too',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await x.draft(company);
            const job = await w.job(company, 'Weir');
            await x.relate(
              UNIT_LINK,
              openedRecordKey(draft, 'line 0 record'),
              job,
            );
            assert.equal(await x.post(draft, company), 'succeeded');
            await bill.one(company, dayIn(-1), '432');
            const opposite = await x.draft(company, 'both');
            assert.equal(await x.post(opposite, company), 'succeeded');
            const { rows } = await w.pool.query<{ net: string; n: string }>(
              `SELECT sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net,count(*)::text AS n
                 FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
                WHERE l.company_id=$1 AND s.members @> $2::jsonb`,
              [company, JSON.stringify([{ recordId: job }])],
            );
            assert.deepEqual(rows[0], { net: '0', n: '2' });
          },
        );

        await t.test(
          'the bill of a closed month came in two parts: a person says which month the second one is for',
          async () => {
            const company = await w.company();
            await bill.six(company, 2);
            await setClosedThroughAsOwner(
              w.pool,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [company, lastDayIn(-2)],
            );
            await bill.one(company, dayIn(-1, '08'), '200');
            await bill.one(company, dayIn(-1, '09'), '232');
            assert.deepEqual(await x.at(company, -1), [
              'Came, look for which month 232.00',
            ]);
            await x.say(company, 'came', /of 9 .* is for/u);
            // Both are of the month before, so its own is missing.
            const [own, ...more] = await x.at(company, -1);
            assert.match(own!, /^Not here /u);
            assert.deepEqual(more, []);
          },
        );

        await t.test(
          'a new draft says since which month something is owed still: what came is settled, what did not is offered on',
          async () => {
            const company = await w.company();
            const other = randomUUID();
            const made = await w.world.invoke('custom_account_create', {
              recordId: other,
              values: { 'northstar.app:field.custom_account_name': 'Another' },
              relations: {},
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const its = {
              'northstar.app:relation.custom_fee_note_account': other,
            };
            // Another supplier, whose bill of last month stays away.
            for (let month = -7; month < -1; month += 1)
              await bill.bill(company, dayIn(month), '95', its);
            await bill.six(company, 3, '410');
            const first = await x.draft(company);
            assert.equal(await x.post(first, company), 'succeeded');
            const close = () =>
              setClosedThroughAsOwner(
                w.pool,
                'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
                [company, lastDayIn(-2)],
              );
            const openFrom = async (draft: string) =>
              (
                await w.pool.query<{ day: string }>(
                  "SELECT to_char(open_from,'YYYY-MM-DD') AS day FROM platform.no_bill_yet_takes WHERE record_id=$1",
                  [draft],
                )
              ).rows[0]!.day;
            await x.turnBack();
            await close();
            // Neither its bill of that month nor a later one came.
            const at = await x.at(company, -1);
            assert.ok(at.includes('Not here 95.00'), JSON.stringify(at));
            assert.equal(
              at.filter((row) => row === 'Not here 410.00').length,
              2,
              'what was drafted once is not offered any more',
            );
            const still = await x.draft(company);
            assert.equal(await openFrom(still), firstOf(-3));
            await x.archive(still);
            // The bills of all three months came.
            for (const day of ['05', '06', '07'])
              await bill.bill(company, dayIn(-1, day), '410');
            const came = 'Came, look for which month 410.00';
            assert.deepEqual(await x.at(company, -1), [came, 'Not here 95.00']);
            const later = await x.draft(company);
            assert.equal(await openFrom(later), firstOf(-1));
            assert.deepEqual(await x.at(company, -1), [came, 'Drafted 95.00']);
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
