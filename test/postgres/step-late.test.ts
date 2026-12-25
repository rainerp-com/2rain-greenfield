// postgres-suite: postgres-488 (estimate 200 s)
/**
 * FIRST-PAGE-1 on PostgreSQL: what is late, by the amounts of the design, by
 * the rights of who looks, and with 10,000 open records.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test, { before } from 'node:test';

import { CLOSED, HELPER } from '../helpers/first-page-fixture.js';
import {
  COMPANY,
  JOB,
  OFFICE,
  ROUND,
  TECHNICIAN,
  firstPageWorld,
  technicianMay,
  told,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { entity, field } from '../helpers/role-reads-fixture.js';

let w: FirstPageWorld;
before(async () => {
  w = await firstPageWorld('step-late');
});
/** Every record of a type is put away, so that the next test starts empty. */
const clear = async (local: string) => {
  const { records } = await w.list(w.ana, local);
  for (const { recordId } of records)
    await w.act(w.ana, local, 'archive', recordId);
};

test('two working days: the design’s table, day by day', async () => {
  await w.round('Began Monday 7', '2026-12-07');
  const at = async (day: string) => {
    await w.today(day);
    const { late, dueToday } = await w.lateList(w.ana);
    return { late: told(late), today: told(dueToday) };
  };
  const nothing = { late: [], today: [] };
  assert.deepEqual(await at('2026-12-08'), nothing);
  assert.deepEqual(await at('2026-12-09'), {
    late: [],
    today: ['Began Monday 7: 2026-12-09, 0'],
  });
  assert.deepEqual(await at('2026-12-10'), {
    late: ['Began Monday 7: 2026-12-09, 1'],
    today: [],
  });
  // A holiday between moves it, as soon as it is entered.
  const holiday = await w.made(CLOSED, { name: 'Fair', from: '2026-12-08' });
  assert.deepEqual(await at('2026-12-10'), {
    late: [],
    today: ['Began Monday 7: 2026-12-10, 0'],
  });
  assert.deepEqual(await at('2026-12-11'), {
    late: ['Began Monday 7: 2026-12-10, 1'],
    today: [],
  });
  // And back, when it is taken away again.
  await w.act(w.ana, CLOSED, 'archive', holiday);
  assert.deepEqual((await at('2026-12-10')).late, [
    'Began Monday 7: 2026-12-09, 1',
  ]);
  await clear(ROUND);
  await w.round('Began Thursday 10', '2026-12-10');
  await w.round('Began Saturday 5', '2026-12-05');
  assert.deepEqual(await at('2026-12-12'), {
    late: ['Began Saturday 5: 2026-12-08, 4'],
    today: [],
  });
  assert.deepEqual(await at('2026-12-15'), {
    late: [
      'Began Saturday 5: 2026-12-08, 7',
      'Began Thursday 10: 2026-12-14, 1',
    ],
    today: [],
  });
  await clear(ROUND);
});

test('leaving the stage ends it, coming back begins it again', async () => {
  await w.today('2026-12-10');
  const id = await w.round('Twice', '2026-12-01');
  assert.deepEqual(told((await w.lateList(w.ana)).late), [
    'Twice: 2026-12-03, 7',
  ]);
  const move = async (verb: string, day: string) => {
    await w.act(w.ana, ROUND, `action_${verb}`, id);
    await w.changedOn(ROUND, id, day, true);
  };
  // On the road it has a day of its own: one calendar day after it left.
  await move('leave', '2026-12-09');
  const road = await w.lateList(w.ana);
  assert.deepEqual(
    [told(road.late), told(road.dueToday)],
    [[], ['Twice: 2026-12-10, 0']],
  );
  assert.equal(road.dueToday[0]?.stage, 'On the road');
  await move('turn_round', '2026-12-07');
  const [row] = (await w.lateList(w.ana)).late;
  assert.deepEqual(
    [row?.began, row?.dueOn, row?.daysLate],
    ['2026-12-07', '2026-12-09', 1],
  );
  // Another change of the record does not begin it again.
  await w.act(w.ana, ROUND, 'update', id, {
    patch: { [field(`${ROUND}_leaves`)]: '2026-12-24' },
  });
  await w.changedOn(ROUND, id, '2026-12-10', true);
  assert.equal((await w.lateList(w.ana)).late[0]?.began, '2026-12-07');
  await clear(ROUND);
});

test('a stage no change tells of is not guessed at', async () => {
  // As a writer leaves it that moves a record without saying so in a change:
  // a stage beside the one a new record starts in.
  const id = await w.round('Moved unsaid', '2026-12-01');
  await w.act(w.ana, ROUND, 'action_leave', id);
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    await client.query(
      `UPDATE platform.trust_business_change_documents
            SET changes = replace(changes::text, 'state_field', 'unsaid_field')::jsonb
        WHERE record_type = $1 AND record_id = $2`,
      [entity(ROUND), id],
    );
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const { late, unknown } = await w.lateList(w.ana);
  assert.deepEqual(told(late), []);
  assert.deepEqual(
    unknown.map(({ title, gap }) => [title, gap]),
    [['Moved unsaid', 'noBegin']],
  );
  await clear(ROUND);
});

test('by a date: the oldest first, today apart, an empty date is said', async () => {
  await w.today('2026-12-10');
  const job = (name: string, promised?: string, technician = w.ben.worker) =>
    w.made(
      JOB,
      { name, value: '1', ...(promised && { promised }) },
      { technician },
    );
  await job('Wednesday', '2026-12-09');
  await job('November', '2026-11-30');
  await job('Today', '2026-12-10');
  await job('Tomorrow', '2026-12-11');
  await job('No date');
  await job('Of Ana', '2026-12-01', w.ana.worker);
  const done = await job('Done', '2026-12-01');
  await w.act(w.ana, JOB, 'action_finish', done);
  const answer = await w.lateList(w.ana);
  assert.deepEqual(told(answer.late), [
    'November: 2026-11-30, 10',
    'Of Ana: 2026-12-01, 9',
    'Wednesday: 2026-12-09, 1',
  ]);
  assert.deepEqual(told(answer.dueToday), ['Today: 2026-12-10, 0']);
  assert.deepEqual(
    answer.unknown.map(({ title, gap, fieldLabel }) => [
      title,
      gap,
      fieldLabel,
    ]),
    [['No date', 'noDate', 'Promised']],
  );
  assert.deepEqual(answer.counts, { late: 3, today: 1, unknown: 1 });
});

test('a technician meets their own late jobs and nothing of anybody else’s', async () => {
  await w.round('Late round', '2026-12-01');
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  const own = await w.lateList(w.ben);
  assert.deepEqual(told(own.late), [
    'November: 2026-11-30, 10',
    'Wednesday: 2026-12-09, 1',
  ]);
  assert.deepEqual(own.counts, { late: 2, today: 1, unknown: 1 });
  assert.equal(
    own.withheld,
    2,
    'the rounds are not named, only that something is left out',
  );
  assert.doesNotMatch(JSON.stringify(own), /Of Ana|Late round|Rounds/u);
});

test('who may not open the closed days is told no day worked out from them', async () => {
  const but = (part: string) => (id: string) =>
    !id.includes(`:permission.${part}`);
  await w.holdsOnly(w.ben, { key: OFFICE, may: but(CLOSED) });
  const answer = await w.lateList(w.ben);
  assert.equal(answer.withheld, 1);
  assert.doesNotMatch(JSON.stringify(answer), /Late round/u);
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  const whole = await w.lateList(w.ben);
  assert.equal(whole.withheld, 0);
  assert.match(JSON.stringify(whole), /Late round/u);
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !/:permission\.custom_/u.test(id),
  });
  assert.equal((await w.late(w.ben)).kind, 'unavailable');
});

test('a date hidden from the role leaves its rule out, and no day is told', async () => {
  await w.holdsOnly(w.ben, { key: HELPER, may: () => true });
  const answer = await w.lateList(w.ben);
  assert.equal(answer.withheld, 1);
  assert.match(JSON.stringify(answer), /Late round/u);
  assert.doesNotMatch(
    JSON.stringify(answer),
    /November|Wednesday|No date|Promised|2026-11-30/u,
  );
});

test('a role held in one company is no role in another', async () => {
  await w.holdsOnly(w.ben, { key: HELPER, may: () => true });
  await w.alsoHolds(w.ben, OFFICE, w.companyB);
  const held = (company: string) =>
    w.run(w.ben.actor, (view) => w.world.runtime.heldRoles.read(view, company));
  assert.deepEqual(await held(w.companyB), [HELPER, OFFICE]);
  assert.deepEqual(await held(COMPANY), [HELPER]);
});

test('another company has its own, and an unknown one nothing', async () => {
  assert.deepEqual((await w.lateList(w.ana, w.companyB)).counts, {
    late: 0,
    today: 0,
    unknown: 0,
  });
  assert.equal((await w.late(w.ana, 'nonsense')).kind, 'unavailable');
  const other = await w.made(
    ROUND,
    { name: 'Of company B' },
    {},
    w.ana,
    w.companyB,
  );
  await w.changedOn(ROUND, other, '2026-12-01');
  const { late } = await w.lateList(w.ana, w.companyB);
  assert.deepEqual(told(late), ['Of company B: 2026-12-03, 7']);
  // A day this company is closed moves nothing in the other one.
  await w.made(CLOSED, {
    name: 'Ours',
    from: '2026-12-02',
    until: '2026-12-04',
  });
  assert.deepEqual(told((await w.lateList(w.ana, w.companyB)).late), [
    'Of company B: 2026-12-03, 7',
  ]);
  assert.match(
    told((await w.lateList(w.ana)).late).join('\n'),
    /Late round: 2026-12-08, 2/u,
  );
  assert.doesNotMatch(JSON.stringify(await w.lateList(w.ana)), /Of company B/u);
});

test('10,000 open records: worked out in time, 200 shown, the rest counted; past the bound it is said', async (t) => {
  await clear(ROUND);
  const round = await w.round('Pattern', '2026-12-01');
  const { rows: tables } = await w.admin.query<{
    name: string;
    id: string;
    columns: string;
  }>(
    `SELECT t.tablename AS name, max(k.attname) AS id,
            (SELECT string_agg(quote_ident(a.attname), ',' ORDER BY a.attnum) FROM pg_attribute a
              WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS columns
       FROM pg_tables t
       JOIN pg_class c ON c.oid = ('north_star_module.' || quote_ident(t.tablename))::regclass
       JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
       JOIN pg_attribute k ON k.attrelid = c.oid AND k.attnum = ANY(i.indkey)
        AND k.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')
      WHERE t.schemaname = 'north_star_module' GROUP BY t.tablename, c.oid HAVING count(*) = 1`,
  );
  const rows: typeof tables = [];
  for (const one of tables) {
    const found = await w.admin
      .query(
        `SELECT FROM north_star_module.${one.name} WHERE ${one.id}::text = $1`,
        [round],
      )
      .catch(() => ({ rowCount: 0 }));
    if (found.rowCount) rows.push(one);
  }
  assert.equal(rows.length, 1, JSON.stringify(rows));
  const copies = async (n: number) => {
    const client = await w.admin.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      const { id } = rows[0]!;
      const columns = rows[0]!.columns.split(',');
      await client.query('DROP TABLE IF EXISTS made_rounds');
      await client.query(
        `CREATE TEMP TABLE made_rounds AS SELECT gen_random_uuid() AS id FROM generate_series(1, ${String(n)})`,
      );
      await client.query(
        `INSERT INTO north_star_module.${rows[0]!.name} (${rows[0]!.columns})
         SELECT ${columns.map((name) => (name === id ? 'm.id' : `r.${name}`)).join(',')}
           FROM made_rounds m CROSS JOIN (SELECT * FROM north_star_module.${rows[0]!.name}
             WHERE ${id} = $1) r`,
        [round],
      );
      const { rows: named } = await client.query<{ columns: string }>(
        `SELECT string_agg(quote_ident(a.attname), ',' ORDER BY a.attnum) AS columns FROM pg_attribute a
          WHERE a.attrelid = 'platform.trust_business_change_documents'::regclass AND a.attnum > 0
            AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity = ''`,
      );
      const other: Record<string, string> = {
        change_document_id: 'gen_random_uuid()',
        invocation_id: 'gen_random_uuid()',
        domain_event_id: 'gen_random_uuid()',
        outbox_id: 'gen_random_uuid()',
        record_id: 'm.id::text',
      };
      await client.query(
        `INSERT INTO platform.trust_business_change_documents (${named[0]!.columns})
         SELECT ${named[0]!.columns
           .split(',')
           .map((name) => other[name] ?? `d.${name}`)
           .join(',')}
           FROM made_rounds m CROSS JOIN (SELECT * FROM platform.trust_business_change_documents
             WHERE record_type = $1 AND record_id = $2 LIMIT 1) d`,
        [entity(ROUND), round],
      );
      await client.query('ANALYZE platform.trust_business_change_documents');
      await client.query(`ANALYZE north_star_module.${rows[0]!.name}`);
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  await copies(9_999);
  const times: number[] = [];
  let answer = await w.lateList(w.ana);
  for (let n = 0; n < 5; n += 1) {
    const start = performance.now();
    answer = await w.lateList(w.ana);
    times.push(performance.now() - start);
  }
  t.diagnostic(
    `10,000 open records: ${times.map((ms) => ms.toFixed(0)).join(', ')} ms`,
  );
  assert.equal(answer.counts.late, 10_000 + 3);
  assert.equal(answer.late.length, 200);
  assert.ok(Math.min(...times) < 2_000, times.join());
  await copies(10_001);
  assert.equal((await w.late(w.ana)).kind, 'narrow');
});
