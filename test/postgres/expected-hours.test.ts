// postgres-suite: postgres-865 (estimate 90 s)
/**
 * ACCRUE-1 on PostgreSQL: hours that people worked and that are not paid yet, by
 * the list of clocked time, at one average a person of the company says. What is
 * paid already never counts again, and the row says how much and never who.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { EXPECTED } from '../../packages/canonical-model/src/expected-source.js';
import {
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import { draftTimeEntries } from '../../packages/customization/src/index.js';
import { applied } from '../helpers/books-ask-design.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { clockWorld, FIRING } from '../helpers/expected-clock.js';
import {
  dayIn,
  expectedWorld,
  lastDayIn,
  withExpected,
} from '../helpers/expected-world.js';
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
  kind: 'declareExpected',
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
  return withExpected(HOURS)(clocked);
};

test(
  'hours that are not paid yet are owed at the end of a month, once, and name nobody',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'expected-hours',
      'bill',
      async (w) => {
        const x = expectedWorld(w);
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
            values[EXPECTED.day],
            values[EXPECTED.amount] ?? null,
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
            assert.equal(found[0]!.values[EXPECTED.amount] ?? null, null);
            assert.match(
              String(found[0]!.values[EXPECTED.note]),
              /what one costs on average, and up to which day it stood in the books on/u,
            );
            const no = await x
              .press(company, found[0]!.rowId, 'draftExpected')
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
          },
        );

        await t.test(
          'paid up to the 15th: only the second half is owed, 1,200.00 and not 2,400.00',
          async () => {
            const { rowId } = (await x.list(company)).rows[0]!;
            const done = await x
              .press(company, rowId, 'sayExpected')
              .done(numbers(dayIn(-1, '15')));
            assert.equal(done.kind, 'done', JSON.stringify(done));
            const [row] = (await x.list(company)).rows;
            assert.deepEqual(await rows(), [[lastDayIn(-1), '1200.00']]);
            assert.match(
              String(row!.values[EXPECTED.why]),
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
                .press(company, rowId, 'draftExpected')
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
              .press(company, rowId, 'draftExpected')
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

        await t.test(
          'the pay record is archived and entered again: last month is not offered 1,200.00 a second time; where nobody can know it, it is looked at first',
          async () => {
            const again = await w.company();
            await w.pool.query(
              `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
               VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
              [...w.scope, again],
            );
            await setClosedThroughAsOwner(
              w.pool,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [again, lastDayIn(-2)],
            );
            const clocked = await clockWorld(w, again);
            for (const day of ['17', '18', '19', '20', '23'])
              await clocked(dayIn(-1, day), 8);
            const pays = async (through: string, booked: string) => {
              const recordId = randomUUID();
              const made = await w.world.invoke('custom_pay_day_create', {
                recordId,
                legalEntityId: again,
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
            const { rowId } = (await x.list(again)).rows[0]!;
            const said = await x
              .press(again, rowId, 'sayExpected')
              .done(numbers(dayIn(-1, '15')));
            assert.equal(said.kind, 'done', JSON.stringify(said));
            assert.deepEqual(await x.at(again, -1), ['Not here 1200.00']);
            const old = await pays(lastDayIn(-1), lastDayIn(-1));
            assert.deepEqual(await x.at(again, -1), []);
            await archive(old);
            // Nobody knows whether it was paid.
            assert.deepEqual(await x.at(again, -1), ['Look first -']);
            assert.match(
              await x.noteAt(again, 'look'),
              /^“All of it” said that it was paid up to .*: CAD 1,200\.00 of this\. It was archived on /u,
            );
            const no = await x
              .press(
                again,
                (await x.rowAt(again, 'look')).rowId,
                'draftExpected',
              )
              .read({ account: '2300', cost: '6000' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            // Up to another day it is not surely the same.
            const other = await pays(dayIn(-1, '18'), firstOf(0));
            assert.deepEqual(await x.at(again, -1), ['Look first -']);
            await archive(other);
            const second = await pays(lastDayIn(-1), firstOf(0));
            assert.deepEqual(
              await x.at(again, -1),
              [],
              'the hours that were paid are offered a second time',
            );
            await archive(second);
            await x.say(again, 'look', /was never paid$/u);
            assert.deepEqual(await x.at(again, -1), ['Not here 1200.00']);
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      design,
    );
  },
);
