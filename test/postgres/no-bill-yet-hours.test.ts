// postgres-suite: postgres-865 (estimate 90 s)
/**
 * ACCRUE-1 on PostgreSQL: hours that people worked and that are not paid yet, by
 * the list of clocked time, at one average a person of the company says. What is
 * paid already never counts again, and the row says how much and never who.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import {
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import { repeatDayWords } from '../../packages/canonical-model/src/monthly-books.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { applied } from '../helpers/books-ask-design.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { clockWorld, FIRING } from '../helpers/no-bill-yet-clock.js';
import {
  dayIn,
  noBillYetWorld,
  lastDayIn,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const pay = (local: string) => `${NS}:field.custom_pay_day_${local}`;
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Firing',
    companyOwnership: 'entityOwned',
    fields: [{ type: 'text', label: 'Name' }],
  },
  {
    kind: 'addRecordType',
    label: 'Pay day',
    companyOwnership: 'entityOwned',
    fields: [
      { type: 'text', label: 'Name' },
      { type: 'date', label: 'Paid through' },
      { type: 'date', label: 'Booked on' },
    ],
  },
];
const HOURS = {
  kind: 'declareNoBillYet',
  label: 'Hours not paid yet',
  list: TIME_SOURCES.days,
  listDay: TIME.day,
  listMuch: TIME.hours,
  paidDay: pay('paid_through'),
  paidOn: pay('booked_on'),
};
type Json = Record<string, unknown>;
const design = (authored: Json): Json => {
  const typed = applied(authored as never, DESIGN) as Json;
  const clocked = applied(
    typed as never,
    draftTimeEntries(typed as never, { entityId: FIRING }, []) as never,
  ) as Json;
  return withNoBillYet(HOURS)(clocked);
};

test(
  'hours that are not paid yet are owed at the end of a month, once, and name nobody',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-hours',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const company = await w.company();
        await w.pool.query(
          `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
           VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
          [...w.scope, company],
        );
        await setClosedThroughAsOwner(
          w.pool,
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [company, lastDayIn(-2)],
        );
        const worked = await clockWorld(w, company);
        // Forty hours in the first half, forty in the second.
        for (const day of ['03', '04', '05', '06', '09'])
          await worked(dayIn(-1, day), 8);
        for (const day of ['17', '18', '19', '20', '23'])
          await worked(dayIn(-1, day), 8);
        const rows = async () =>
          (await x.list(company)).rows.map(({ values }) => [
            values[NO_BILL_YET.day],
            values[NO_BILL_YET.amount] ?? null,
          ]);
        const numbers = (through: string) => ({
          rate: '30',
          currency: 'CAD',
          through,
        });

        await t.test(
          'nobody said what an hour costs: it is asked, and nothing can be drafted',
          async () => {
            const { rows: found } = await x.list(company);
            assert.equal(found.length, 1, JSON.stringify(found));
            assert.equal(found[0]!.values[NO_BILL_YET.amount] ?? null, null);
            assert.match(
              String(found[0]!.values[NO_BILL_YET.note]),
              /what one costs on average, and up to which day it stood in the books on/u,
            );
            const no = await x
              .press(company, found[0]!.rowId, 'draftNoBillYet')
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
          },
        );

        await t.test(
          'paid up to the 15th: only the second half is owed, 1,200.00 and not 2,400.00',
          async () => {
            const { rowId } = (await x.list(company)).rows[0]!;
            const done = await x
              .press(company, rowId, 'sayNoBillYet')
              .done(numbers(dayIn(-1, '15')));
            assert.equal(done.kind, 'done', JSON.stringify(done));
            const [row] = (await x.list(company)).rows;
            assert.deepEqual(await rows(), [[lastDayIn(-1), '1200.00']]);
            assert.match(
              String(row!.values[NO_BILL_YET.why]),
              /^40 h after 15 .* up to .*, at CAD 30\.00$/u,
            );
            const { rows: people } = await w.pool.query<{ id: string }>(
              'SELECT DISTINCT principal_id::text AS id FROM platform.time_entry_heads',
            );
            assert.ok(
              !JSON.stringify(row).includes(people[0]!.id),
              'the row tells who',
            );
          },
        );

        await t.test(
          'who may not see the time is shown nothing, and cannot draft',
          async () => {
            const { rowId } = (await x.list(company)).rows[0]!;
            const permission = (
              await w.pool.query<{ id: string }>(
                "SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants WHERE permission_id LIKE '%firing%time%'",
              )
            ).rows[0]!.id;
            await withoutRight(w)(permission, async () => {
              await assert.rejects(rows());
              const no = await x
                .press(company, rowId, 'draftNoBillYet')
                .read({ account: '2300', cost: '6000' });
              assert.equal(no.kind, 'refused', JSON.stringify(no));
            });
          },
        );

        await t.test(
          'it is drafted once; pay that is booked in the next month changes nothing, pay booked in this one does',
          async () => {
            const { rowId } = (await x.list(company)).rows[0]!;
            const done = await x
              .press(company, rowId, 'draftNoBillYet')
              .done({ account: '2300', cost: '6000' });
            assert.equal(done.kind, 'done', JSON.stringify(done));
            const draft = (done as { made: readonly { recordId: string }[] })
              .made[0]!.recordId;
            assert.equal(await x.post(draft, company), 'succeeded');
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual(
              [cost[key(-1)], cost[key(0)]],
              [120_000, -120_000],
            );
            const other = await w.company();
            assert.deepEqual((await x.list(other)).rows, []);
            const paid = async (booked: string) => {
              const made = await w.world.invoke('custom_pay_day_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [pay('name')]: 'All of it',
                  [pay('paid_through')]: lastDayIn(-1),
                  [pay('booked_on')]: booked,
                },
                relations: {},
              });
              assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            };
            // Paid in the next month: the entry was right, and stands.
            await paid(firstOf(0));
            assert.match(
              (await x.told(company)).join(),
              /Posted for now \| 1200\.00/u,
            );
            await paid(lastDayIn(-1));
            assert.match(
              (await x.told(company)).join(),
              /Twice in this month \| 1200\.00/u,
            );
          },
        );

        /** Forty hours of last month, 30.00 an hour, paid up to the 15th; the
         * books are open since the month before the last so many. */
        const fresh = async (since = -1) => {
          const company = await w.company();
          await w.pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
            [...w.scope, company],
          );
          await setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [company, lastDayIn(since - 1)],
          );
          const clocked = await clockWorld(w, company);
          for (const day of ['17', '18', '19', '20', '23'])
            await clocked(dayIn(since, day), 8);
          const pays = async (through: string, booked: string) => {
            const recordId = randomUUID();
            const made = await w.world.invoke('custom_pay_day_create', {
              recordId,
              legalEntityId: company,
              values: {
                [pay('name')]: 'All of it',
                [pay('paid_through')]: through,
                [pay('booked_on')]: booked,
              },
              relations: {},
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
          };
          const archive = async (recordId: string) => {
            const done = await w.world.invoke('custom_pay_day_archive', {
              recordId,
              expectedRevision: 1,
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          /** “Paid up to”, said on the row of a month-end. */
          const paidUpTo = async (end: string, through: string) => {
            const row = (await x.list(company)).rows.find(
              ({ values }) => values[NO_BILL_YET.day] === end,
            );
            assert.ok(row, `no row at ${end}`);
            const said = await x
              .press(company, row.rowId, 'sayNoBillYet')
              .done(numbers(through));
            assert.equal(said.kind, 'done', JSON.stringify(said));
          };
          for (let n = since; n < 0; n += 1)
            await paidUpTo(lastDayIn(n), dayIn(since, '15'));
          return { company, pays, archive, paidUpTo };
        };
        const words = (day: string) => repeatDayWords(day);

        await t.test(
          'the pay record is archived and entered again on a later day: last month is neither offered 1,200.00 a second time nor taken away, a person says which it is',
          async () => {
            const { company, pays, archive, paidUpTo } = await fresh();
            assert.deepEqual(await x.at(company, -1), ['Not here 1200.00']);
            const old = await pays(lastDayIn(-1), lastDayIn(-1));
            assert.deepEqual(await x.at(company, -1), []);
            await archive(old);
            assert.deepEqual(await x.at(company, -1), ['Look first -']);
            const no = await x
              .press(
                company,
                (await x.rowAt(company, 'look')).rowId,
                'draftNoBillYet',
              )
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            await pays(lastDayIn(-1), firstOf(0));
            // Paid twice, or a wrong day set right: both look like this.
            assert.deepEqual(
              await x.at(company, -1),
              ['Look first -'],
              'it is taken for known what nobody can know',
            );
            const note = await x.noteAt(company, 'look');
            for (const part of [
              `“All of it” said that it was paid up to ${words(lastDayIn(-1))}, in the books since ${words(lastDayIn(-1))}: CAD 1,200.00 of this. It was archived on `,
              `“All of it” says that same day now, in the books since ${words(firstOf(0))}.`,
              `If that was not in the books on ${words(lastDayIn(-1))}, say so`,
            ])
              assert.ok(note.includes(part), `${part} is not in: ${note}`);
            await x.say(company, 'look', /was not in the books on /u);
            assert.deepEqual(await x.at(company, -1), ['Not here 1200.00']);
            // The other way out: it was there.
            await paidUpTo(lastDayIn(-1), lastDayIn(-1));
            assert.deepEqual(await x.at(company, -1), []);
          },
        );

        await t.test(
          'our own entry of 1,200.00 is posted and right, then the wrong day of the pay is set right: the entry stands and the row asks',
          async () => {
            const { company, pays, archive, paidUpTo } = await fresh();
            const draft = await x.draft(company, 'missing', { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            await archive(await pays(lastDayIn(-1), lastDayIn(-1)));
            await pays(lastDayIn(-1), firstOf(0));
            const asked = ['Posted, and something is asked 1200.00'];
            assert.deepEqual(await x.at(company, -1), asked);
            const toLookAt = async () =>
              (await x.told(company, 'To look at')).map((row) =>
                row.split(' | ').slice(3).join(' '),
              );
            assert.deepEqual(
              await toLookAt(),
              asked,
              'a row that asks is not under “To look at”',
            );
            const note = await x.noteAt(company, 'asks');
            assert.match(note, /say so with “Say what it is”/u);
            assert.match(note, /“Paid up to”/u);
            assert.doesNotMatch(note, /Draft the opposite/u);
            assert.match(
              await x.say(company, 'asks', /was not in the books on /u),
              /in this company\."[^\]]*after all, give its last day as “Paid up to”/u,
            );
            assert.deepEqual(await toLookAt(), []);
            assert.deepEqual(await x.at(company, -1), [
              'Posted for now 1200.00',
            ]);
            assert.doesNotMatch(await x.noteAt(company, 'stands'), /archived/u);
            assert.equal((await x.costIn(company, '6000'))[key(-1)], 120_000);
            // Had it been there, the entry would be one too many.
            await paidUpTo(lastDayIn(-1), lastDayIn(-1));
            assert.deepEqual(await x.at(company, -1), [
              'Twice in this month 1200.00',
            ]);
          },
        );

        await t.test(
          'that it was not in the books at one month-end says nothing of a later one',
          async () => {
            const { company, pays, archive } = await fresh(-2);
            await archive(await pays(lastDayIn(-2), lastDayIn(-2)));
            const look = ['Look first -'];
            assert.deepEqual(await x.at(company, -2), look);
            assert.deepEqual(await x.at(company, -1), look);
            await x.say(company, 'look', /was not in the books on /u);
            assert.deepEqual(await x.at(company, -2), ['Not here 1200.00']);
            assert.deepEqual(await x.at(company, -1), look);
            await x.say(company, 'look', /was not in the books on /u);
            assert.deepEqual(await x.at(company, -1), ['Not here 1200.00']);
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      design,
    );
  },
);
