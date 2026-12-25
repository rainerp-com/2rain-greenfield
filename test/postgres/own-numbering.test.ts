// postgres-suite: postgres-466 (estimate 330 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: records an owner builds number themselves. The
 * types are set up and numbered by the drafts of Customize, saved, approved
 * and made live. Every number is written out: which record has which, in two
 * companies, with many people at once, the same press twice, records that were
 * there before and get theirs by "Give numbers", and numbering taken off and
 * put back.
 *
 * Jobs and visits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  numbersForm,
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
  VISITS,
} from '../helpers/own-numbering-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import {
  field,
  N,
  withProofWorld,
  words,
  type Json,
} from '../helpers/proof-world.js';

const NUMBER = field(`${JOBS}_job_number`);
const MANAGER = { cookie: 'northstar-demo-actor=manager' };

test('records an owner builds number themselves', { timeout: 900_000 }, (t) =>
  withProofWorld('own-numbering', NUMBER_SETUP, async (w) => {
    const other = randomUUID();
    await w.press('legal_entity_create', {
      recordId: other,
      values: {
        [field('legal_entity_code')]: 'NO-B',
        [field('legal_entity_name')]: 'Company B',
        [field('legal_entity_is_default')]: false,
        [field('legal_entity_status')]: `${N}option.legal_entity_status_active`,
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
    const numberOf = async (id: string) =>
      (await w.world.read(JOBS, id)).values[NUMBER] ?? null;
    /** The table and column that hold a value: their names are digests. */
    const placeOf = async (id: string, holds: string) => {
      const { rows } = await w.pool.query<{ name: string; column: string }>(
        `SELECT c.table_name AS name, c.column_name AS column
             FROM information_schema.columns c
             JOIN information_schema.columns r
               ON r.table_schema = c.table_schema AND r.table_name = c.table_name
              AND r.column_name = 'record_id'
            WHERE c.table_schema = 'north_star_module'
              AND c.data_type IN ('text', 'character varying')`,
      );
      for (const { name, column } of rows)
        if (
          (
            await w.pool.query(
              `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1 AND "${column}" = $2`,
              [id, holds],
            )
          ).rowCount
        )
          return { name, column };
      throw new Error(`no column holds ${holds}`);
    };
    let place: { name: string; column: string };
    /** Every live job of a company by its number, as stored. */
    const numbers = async (company: string = COMPANY) => {
      const { rows } = await w.pool.query<{
        id: string;
        number: string | null;
      }>(
        `SELECT record_id::text AS id, "${place.column}" AS number
             FROM north_star_module."${place.name}"
            WHERE legal_entity_id = $1 AND archived_at IS NULL
            ORDER BY 2 NULLS LAST`,
        [company],
      );
      return rows.map((row) => row.number);
    };
    const upTo = (last: number) =>
      Array.from(
        { length: last - 100 },
        (_, at) => `J-${String(101 + at).padStart(4, '0')}`,
      );
    const listPage = async () => {
      const url = new URL('/', w.app.baseUrl);
      url.searchParams.set('surface', `${N}surface.${JOBS}_list`);
      return (await fetch(url, { headers: MANAGER })).text();
    };
    const giveUrl = (company: string = COMPANY) => {
      const url = new URL('/', w.app.baseUrl);
      url.searchParams.set('numbers', `${N}entity.${JOBS}`);
      url.searchParams.set('company', company);
      return url;
    };
    const offered = async (company?: string) =>
      words(await (await fetch(giveUrl(company), { headers: MANAGER })).text());
    let form: Record<string, string> = {};
    const give = async (key: string = randomUUID(), company?: string) => {
      // A page with nothing to give has no form: then the last one is sent
      // again, as from a second tab.
      const shown = numbersForm(
        await (await fetch(giveUrl(company), { headers: MANAGER })).text(),
      );
      if (shown.numbersRelease) form = shown;
      return words(
        await (
          await fetch(giveUrl(company), {
            method: 'POST',
            headers: {
              ...MANAGER,
              origin: w.app.baseUrl,
              'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              ...form,
              numbersKey: key,
            }).toString(),
          })
        ).text(),
      );
    };
    const blank = (ids: readonly string[]) =>
      w.pool.query(
        `UPDATE north_star_module."${place.name}" SET "${place.column}" = NULL WHERE record_id = ANY($1::uuid[])`,
        [ids],
      );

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
    await w.ship([NUMBERED.jobs]);

    await t.test(
      'a new record is numbered from the first day, each company by itself; the old ones wait for the press',
      async () => {
        const fresh = await job('Shed');
        assert.equal(await numberOf(fresh), 'J-0101');
        place = await placeOf(fresh, 'J-0101');
        await job('Porch', other);
        assert.deepEqual(await numbers(), ['J-0101', null, null, null]);
        assert.deepEqual(await numbers(other), ['J-0101', null]);
        // Until then a record goes by the name it had, also where it is linked.
        assert.match(await w.page(VISITS, visit), /Job Gate/u);
        const list = await listPage();
        assert.match(list, /<a [^>]*>[^<]*Gate/u);
        assert.match(list, /Give numbers to the 3 records without one/u);
      },
    );

    await t.test(
      'the press says how many and which, then gives them, oldest first, each with a line in its history',
      async () => {
        assert.match(
          await offered(),
          /3 records of “Jobs” have no number\. They get J-0102 to J-0104, the oldest record first\./u,
        );
        assert.deepEqual(await numbers(), ['J-0101', null, null, null]);
        const before = await w.revision(JOBS, second);
        const key = randomUUID();
        assert.match(
          await give(key),
          /3 records got their number: J-0102 to J-0104\./u,
        );
        assert.deepEqual(
          [
            await numberOf(first),
            await numberOf(second),
            await numberOf(third),
          ],
          ['J-0102', 'J-0103', 'J-0104'],
        );
        // The other company's record, and an archived one, are left alone.
        assert.deepEqual(await numbers(other), ['J-0101', null]);
        const { rows: archived } = await w.pool.query(
          `SELECT "${place.column}" AS number FROM north_star_module."${place.name}" WHERE record_id = $1`,
          [gone],
        );
        assert.deepEqual(archived, [{ number: null }]);
        // An ordinary save: one revision, one line, by the person.
        assert.equal(await w.revision(JOBS, second), before + 1);
        const { rows } = await w.pool.query<{ changes: string }>(
          `SELECT changes::text AS changes FROM platform.trust_business_change_documents
              WHERE record_id = $1 AND revision = $2`,
          [second, before + 1],
        );
        assert.equal(rows.length, 1);
        assert.match(rows[0]!.changes, /J-0103/u);
        assert.equal(
          (await w.world.read(JOBS, first)).values[field(`${JOBS}_old_number`)],
          '2019/7',
        );
        // The same press again, and another one: nobody gets a second number.
        for (const again of [key, randomUUID()])
          assert.match(await give(again), /No record got a number\./u);
        assert.match(await offered(), /Every record has its number\./u);
        assert.doesNotMatch(await listPage(), /without one<\/a>/u);
        assert.deepEqual(await numbers(), upTo(104));
        assert.match(
          await give(randomUUID(), other),
          /1 record got its number: J-0102\./u,
        );
        assert.equal(await numberOf(second), 'J-0103');
        assert.deepEqual(await numbers(other), upTo(102));
        assert.ok(theirs);
      },
    );

    await t.test('a number is never typed or changed', async () => {
      assert.notEqual(
        await w.tried(
          `${JOBS}_create`,
          input('Typed', COMPANY, { [NUMBER]: 'J-0900' }),
        ),
        'succeeded',
      );
      assert.notEqual(
        await refusal(w.edit(JOBS, third, { job_number: 'J-0900' })),
        'succeeded',
      );
      await w.edit(JOBS, third, { title: 'Wider stairs' });
      assert.equal(await numberOf(third), 'J-0104');
      assert.deepEqual(await numbers(), upTo(104));
    });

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
      assert.deepEqual(await numbers(), upTo(105));
    });

    await t.test(
      'many people at once, two of them giving numbers: no two alike, none left out',
      async () => {
        const old = [await job('Old 1'), await job('Old 2')];
        await blank(old);
        assert.deepEqual(await numbers(), [...upTo(105), null, null]);
        await Promise.all([
          ...Array.from({ length: 16 }, (_, at) =>
            job(`At once ${String(at)}`, at % 4 === 0 ? other : COMPANY),
          ),
          give(),
          give(),
        ]);
        await give();
        assert.deepEqual(await numbers(), upTo(105 + 2 + 12));
        assert.deepEqual(await numbers(other), upTo(102 + 4));
      },
    );

    await t.test('a number is never used again', async () => {
      const last = await job('Cancelled');
      assert.equal(await numberOf(last), 'J-0120');
      await w.press(`${JOBS}_archive`, await w.onRecord(JOBS, last));
      assert.equal(await numberOf(await job('After it')), 'J-0121');
    });

    await t.test(
      'the page, the list and a link call the record by its number',
      async () => {
        assert.match(await w.page(JOBS, second), /J-0103/u);
        const visitPage = await w.page(VISITS, visit);
        assert.match(visitPage, /Job J-0103/u);
        assert.doesNotMatch(visitPage, /Gate/u);
        const list = await listPage();
        assert.match(list, /<a [^>]*>[^<]*J-0103/u);
        assert.match(list, /Gate/u);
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
        assert.equal(await numberOf(bare), null);
        await w.ship([NUMBERED.jobsAgain]);
        assert.equal(await numberOf(await job('On again')), 'J-0201');
        assert.match(await give(), /1 record got its number: J-0202\./u);
        assert.equal(await numberOf(bare), 'J-0202');
        assert.equal(await numberOf(second), 'J-0103');
      },
    );
  }),
);
