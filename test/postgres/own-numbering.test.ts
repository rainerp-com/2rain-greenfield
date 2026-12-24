// postgres-suite: postgres-314 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: records an owner builds number themselves. The
 * types are set up and numbered by the drafts of Customize, saved, approved
 * and made live. Every number below is written out: which record has which, in
 * two companies, with two people at once, the same press twice, records that
 * were there before, numbering taken off and put back, and a rollback.
 *
 * Jobs, visits and agreements are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  AGREEMENTS,
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
  VISITS,
  ZONES,
} from '../helpers/own-numbering-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { field, N, withProofWorld, type Json } from '../helpers/proof-world.js';

const NUMBER = field(`${JOBS}_job_number`);

test(
  'records an owner builds number themselves',
  {
    timeout: 900_000,
  },
  (t) =>
    withProofWorld('own-numbering', NUMBER_SETUP, async (w) => {
      const other = randomUUID();
      await w.press('legal_entity_create', {
        recordId: other,
        values: {
          [field('legal_entity_code')]: 'NO-B',
          [field('legal_entity_name')]: 'Company B',
          [field('legal_entity_is_default')]: false,
          [field('legal_entity_status')]:
            `${N}option.legal_entity_status_active`,
        },
      });
      const input = (
        title: string,
        company: string = COMPANY,
        more: Json = {},
      ) => ({
        recordId: randomUUID(),
        legalEntityId: company,
        values: { [field(`${JOBS}_title`)]: title, ...more },
        relations: {},
      });
      const job = async (
        title: string,
        company: string = COMPANY,
        more: Json = {},
      ) => {
        const given = input(title, company, more);
        await w.press(`${JOBS}_create`, given);
        return given.recordId;
      };
      /** The table and column of a field: their names are digests. */
      const placeOf = async (type: string, id: string, holds: string) => {
        const { rows } = await w.pool.query<{ name: string; column: string }>(
          `SELECT c.table_name AS name, c.column_name AS column
           FROM information_schema.columns c
          WHERE c.table_schema = 'north_star_module' AND c.data_type LIKE 'character%'
             OR c.table_schema = 'north_star_module' AND c.data_type = 'text'`,
        );
        for (const { name, column } of rows) {
          const found = await w.pool
            .query(
              `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1 AND "${column}" = $2`,
              [id, holds],
            )
            .catch(() => ({ rowCount: 0 }));
          if (found.rowCount) return { name, column };
        }
        throw new Error(`no column of ${type} holds ${holds}`);
      };

      // Before: two companies, one job with a number somebody typed.
      const first = await job('Fence', COMPANY, {
        [field(`${JOBS}_old_number`)]: '2019/7',
      });
      const second = await job('Gate');
      const gone = await job('Never happened');
      await w.press(`${JOBS}_archive`, await w.onRecord(JOBS, gone));
      const third = await job('Stairs');
      const theirs = await job('Roof', other);
      const visit = await w.create(VISITS, { name: 'Monday' }, { job: second });
      const revisionBefore = await w.revision(JOBS, second);

      await w.ship([NUMBERED.jobs]);
      let place: { name: string; column: string };
      /** Every live job of a company by its number, as stored. */
      const numbers = async (company: string = COMPANY) => {
        const { rows } = await w.pool.query<{ id: string; number: string }>(
          `SELECT record_id::text AS id, "${place.column}" AS number
           FROM north_star_module."${place.name}"
          WHERE legal_entity_id = $1 AND archived_at IS NULL`,
          [company],
        );
        return new Map(rows.map((row) => [row.id, row.number]));
      };
      const numberOf = async (id: string) =>
        (await w.world.read(JOBS, id)).values[NUMBER];

      await t.test(
        'records that were there get one in the order they were made, each company its own',
        async () => {
          assert.equal(await numberOf(first), 'J-0101');
          assert.equal(await numberOf(second), 'J-0102');
          assert.equal(await numberOf(third), 'J-0103');
          place = await placeOf(JOBS, first, 'J-0101');
          assert.deepEqual([...(await numbers(other))], [[theirs, 'J-0101']]);
          // What people typed is as it was, and nobody has to load a page again.
          assert.equal(
            (await w.world.read(JOBS, first)).values[
              field(`${JOBS}_old_number`)
            ],
            '2019/7',
          );
          assert.equal(await w.revision(JOBS, second), revisionBefore);
          // An archived one gets none.
          const { rows } = await w.pool.query<{ number: string | null }>(
            `SELECT "${place.column}" AS number FROM north_star_module."${place.name}" WHERE record_id = $1`,
            [gone],
          );
          assert.equal(rows[0]!.number, null);
        },
      );

      await t.test(
        'the next one follows, and a number is never typed or changed',
        async () => {
          const next = await job('Shed');
          assert.equal(await numberOf(next), 'J-0104');
          await job('Porch', other);
          assert.deepEqual([...(await numbers(other)).values()].sort(), [
            'J-0101',
            'J-0102',
          ]);
          assert.match(
            await w.tried(
              `${JOBS}_create`,
              input('Typed', COMPANY, { [NUMBER]: 'J-0900' }),
            ),
            /MODULE_FIELD|not an operation input|OPERATION_INPUT/u,
          );
          assert.notEqual(
            await refusal(w.edit(JOBS, next, { job_number: 'J-0900' })),
            'succeeded',
          );
          assert.equal(await numberOf(next), 'J-0104');
          // Editing something else keeps the number.
          await w.edit(JOBS, next, { title: 'Bigger shed' });
          assert.equal(await numberOf(next), 'J-0104');
        },
      );

      await t.test('the same press twice makes one record', async () => {
        const given = input('Pressed twice') as never;
        const key = randomUUID();
        for (let press = 0; press < 2; press += 1)
          assert.equal(
            (
              await w.world.invoke(`${JOBS}_create`, given, {
                idempotencyKey: key,
              })
            ).outcome,
            'succeeded',
          );
        const all = [...(await numbers()).values()].sort();
        assert.deepEqual(all, [
          'J-0101',
          'J-0102',
          'J-0103',
          'J-0104',
          'J-0105',
        ]);
      });

      await t.test(
        'many people at once: no two alike, none left out, in both companies',
        async () => {
          const made = await Promise.all(
            Array.from({ length: 16 }, (_, at) =>
              job(`At once ${String(at)}`, at % 4 === 0 ? other : COMPANY),
            ),
          );
          assert.equal(new Set(made).size, 16);
          const expected = (count: number) =>
            Array.from(
              { length: count },
              (_, at) => `J-${String(101 + at).padStart(4, '0')}`,
            );
          assert.deepEqual(
            [...(await numbers()).values()].sort(),
            expected(5 + 12),
          );
          assert.deepEqual(
            [...(await numbers(other)).values()].sort(),
            expected(2 + 4),
          );
        },
      );

      await t.test('a number is never used again', async () => {
        const last = await job('Cancelled');
        assert.equal(await numberOf(last), 'J-0118');
        await w.press(`${JOBS}_archive`, await w.onRecord(JOBS, last));
        assert.equal(await numberOf(await job('After it')), 'J-0119');
      });

      await t.test(
        'one being saved at that moment is passed over, and gets its number next time',
        async () => {
          const slow = await job('Slow');
          const quick = await job('Quick');
          await w.pool.query(
            `UPDATE north_star_module."${place.name}" SET "${place.column}" = NULL WHERE record_id = ANY($1::uuid[])`,
            [[slow, quick]],
          );
          const person = await w.pool.connect();
          try {
            await person.query('BEGIN');
            await person.query(
              `SELECT 1 FROM north_star_module."${place.name}" WHERE record_id = $1 FOR UPDATE`,
              [slow],
            );
            const now = await job('Meanwhile');
            assert.equal(await numberOf(quick), 'J-0120');
            assert.equal(await numberOf(now), 'J-0121');
            assert.equal((await numbers()).get(slow), null);
          } finally {
            await person.query('ROLLBACK');
            person.release();
          }
          const then = await job('Then');
          assert.equal(await numberOf(slow), 'J-0122');
          assert.equal(await numberOf(then), 'J-0123');
        },
      );

      await t.test(
        'the page, the list and a link call the record by its number',
        async () => {
          assert.match(await w.page(JOBS, second), /J-0102/u);
          const visitPage = await w.page(VISITS, visit);
          assert.match(visitPage, /Job J-0102/u);
          assert.doesNotMatch(visitPage, /Gate/u);
          const url = new URL('/', w.app.baseUrl);
          url.searchParams.set('surface', `${N}surface.${JOBS}_list`);
          const html = await (
            await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();
          assert.match(html, /<a [^>]*>[^<]*J-0102/u);
          assert.match(html, /Gate/u);
        },
      );

      await t.test(
        'taken off, every number stays and is typed again; put back, it goes on',
        async () => {
          const kept = await numbers();
          await w.ship([NUMBERED.jobsStop]);
          assert.deepEqual(await numbers(), kept);
          const typed = await job('Typed by hand', COMPANY, {
            [NUMBER]: 'J-0200',
          });
          const bare = await job('Without one');
          assert.equal(await numberOf(typed), 'J-0200');
          assert.equal((await numbers()).get(bare), null);
          await w.ship([NUMBERED.jobsAgain]);
          assert.equal(await numberOf(bare), 'J-0201');
          assert.equal(await numberOf(await job('On again')), 'J-0202');
          assert.equal(await numberOf(second), 'J-0102');
        },
      );

      await t.test(
        'typed numbers stay as they are, and the next follows the highest',
        async () => {
          const agreement = (number: string) =>
            w.create(AGREEMENTS, { agreement_number: number });
          const read = async (id: string) =>
            (await w.world.read(AGREEMENTS, id)).values[
              field(`${AGREEMENTS}_agreement_number`)
            ];
          const old = [
            await agreement('A-0150'),
            await agreement('Smith 7'),
            await agreement('Smith 7'),
            await agreement('a-0149'),
          ];
          await w.ship([NUMBERED.agreements]);
          assert.deepEqual(await Promise.all(old.map(read)), [
            'A-0150',
            'Smith 7',
            'Smith 7',
            'a-0149',
          ]);
          const made = await Promise.all(
            ['Yard', 'Shop', 'Site'].map((place) =>
              w.create(AGREEMENTS, { place }),
            ),
          );
          assert.deepEqual((await Promise.all(made.map(read))).sort(), [
            'A-0151',
            'A-0152',
            'A-0153',
          ]);
        },
      );

      await t.test('a type every company shares has one series', async () => {
        const zone = (name: string) => {
          const recordId = randomUUID();
          return w
            .press(`${ZONES}_create`, {
              recordId,
              values: { [field(`${ZONES}_name`)]: name },
              relations: {},
            })
            .then(() => recordId);
        };
        const north = await zone('North');
        const south = await zone('South');
        await w.ship([NUMBERED.zones]);
        const read = async (id: string) =>
          (await w.world.read(ZONES, id)).values[field(`${ZONES}_zone_number`)];
        assert.deepEqual(
          [
            await read(north),
            await read(south),
            await read(await zone('East')),
          ],
          ['Z-1', 'Z-2', 'Z-3'],
        );
        // Back to the release before: nobody loses a number, work goes on.
        await w.service.rollback();
        const west = await zone('West');
        await w.edit(ZONES, west, { name: 'Far west' });
        assert.equal(await numberOf(second), 'J-0102');
        assert.equal(await numberOf(await job('Still numbered')), 'J-0203');
      });
    }),
);
