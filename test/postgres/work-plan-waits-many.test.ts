// postgres-suite: postgres-896 (estimate 90 s)
/**
 * SHOP-PLAN-3 with many records, within the page's time: 1,000 jobs with five
 * links each, 200 pieces of work with a place to stand after them, and ten
 * thousand old done ones that must not slow the plan. `OLD_DONE=100000` asks
 * for more of the last.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { WorkPlanPage } from '../../packages/canonical-model/src/index.js';
import type { TimeWorld } from '../helpers/time-clock-world.js';
import { BAKED, PAINTED } from '../helpers/waiting-shop.js';
import {
  baked,
  day,
  plan,
  stored,
  thing,
  work,
  world,
} from '../helpers/waiting-world.js';
import { stateOf, type Shop } from '../helpers/work-plan-shop.js';

const OLD = Number(process.env.OLD_DONE ?? 10_000);
const named = 'work-plan-waits-many';

/** Copies of one record made by hand, with some columns worked out by number. */
async function copies(
  w: TimeWorld,
  table: string,
  model: string,
  ids: readonly string[],
  values: Readonly<Record<string, string>>,
  more: readonly unknown[] = [],
) {
  const { rows } = await w.admin.query<{ c: string }>(
    `SELECT column_name AS c FROM information_schema.columns
      WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' ORDER BY ordinal_position`,
    [table],
  );
  const columns = rows.map((r) => r.c);
  await w.admin.query(
    `INSERT INTO north_star_module."${table}" (${columns.map((c) => `"${c}"`).join(',')})
     SELECT ${columns.map((c) => (c === 'record_id' ? 'x.id' : (values[c] ?? `m."${c}"`))).join(',')}
       FROM north_star_module."${table}" m,
            (SELECT id, (ord - 1)::integer AS n FROM unnest($2::uuid[]) WITH ORDINALITY AS u(id, ord)) x
      WHERE m.record_id = $1`,
    [model, ids, ...more],
  );
}
async function timed(w: TimeWorld, shop: Shop, what: string, most = 2000) {
  await plan(w, shop);
  const times: number[] = [];
  let page!: WorkPlanPage;
  for (let n = 0; n < 5; n += 1) {
    const began = performance.now();
    page = await plan(w, shop);
    times.push(performance.now() - began);
  }
  times.sort((a, b) => a - b);
  console.log(
    `# ${what}: median ${String(Math.round(times[2]!))} ms, slowest ${String(Math.round(times[4]!))} ms`,
  );
  assert.ok(times[2]! < most, `median ${String(Math.round(times[2]!))} ms`);
  return page;
}
const many = (n: number) => Array.from({ length: n }, () => randomUUID());

test('1,000 jobs that wait for five others each', async () => {
  const w = await world(named);
  const { shop } = PAINTED;
  const on: string[] = [];
  for (let n = 0; n < 40; n += 1)
    on.push(await thing(w, 'station', `Row ${String(n)}`));
  const first = await work(w, shop, 'First', { on: on[0]! });
  const model = await work(w, shop, 'Model', {
    on: on[0]!,
    hours: '4',
    pieces: [first],
  });
  const jobs = await stored(w, 'job');
  const ids = many(1000);
  await copies(
    w,
    jobs.table,
    model,
    ids,
    {
      [jobs.field('name')]: `'Load ' || lpad(x.n::text, 4, '0')`,
      [jobs.link('station')]: '($3::uuid[])[1 + x.n % 40]',
    },
    [on],
  );
  // The five links of each name jobs well before it: chains of some 25.
  const lines = await stored(w, 'job_lines');
  const { rows } = await w.admin.query<{ id: string }>(
    `SELECT record_id::text AS id FROM north_star_module."${lines.table}" WHERE "${lines.link('parent')}"=$1`,
    [model],
  );
  const pairs = ids.flatMap((_, n) =>
    n < 40
      ? []
      : [40, 47, 53, 61, 79].map((back) => [
          ids[n]!,
          ids[Math.max(0, n - back)]!,
        ]),
  );
  await copies(
    w,
    lines.table,
    rows[0]!.id,
    many(pairs.length),
    {
      [lines.link('parent')]: '($3::uuid[])[1 + x.n]',
      [lines.link('piece')]: '($4::uuid[])[1 + x.n]',
      [lines.field('line_number')]: '1 + x.n % 5',
    },
    [pairs.map(([a]) => a), pairs.map(([, b]) => b)],
  );
  const page = await timed(
    w,
    shop,
    `1,000 jobs, ${String(pairs.length)} links, 40 stations`,
  );
  const mine = new Map(page.lines.map((l) => [l.recordId, l]));
  assert.equal(ids.filter((x) => mine.get(x)?.start).length, 1000);
  for (const [after, before] of pairs)
    assert.ok(mine.get(after!)!.start! >= mine.get(before!)!.end!);
  assert.deepEqual(mine.get(ids[999]!)!.waits, { count: 5, other: false });
});

test('200 pieces of work with a place after them, beside many old done ones', async () => {
  const w = await world(named);
  const { shop } = BAKED;
  const ovens: string[] = [];
  for (let n = 0; n < 10; n += 1)
    ovens.push(await thing(w, 'oven', `Oven ${String(n)}`));
  const trolleys: string[] = [];
  for (let n = 0; n < 5; n += 1)
    trolleys.push(
      await thing(w, 'trolley', `Trolley ${String(n)}`, {
        places: '4',
        clean: true,
      }),
    );
  const model = await work(w, shop, 'Model', {
    on: ovens[0]!,
    hours: '2',
    more: { hours_it_stands: '24' },
  });
  const kept = await stored(w, 'batch');
  const ids = many(199);
  // Half of them name their place, for the others the plan chooses one.
  const batch = {
    [kept.link('oven')]: '($3::uuid[])[1 + x.n % 10]',
    [kept.link('trolley')]:
      'CASE WHEN x.n % 2 = 0 THEN ($4::uuid[])[1 + x.n % 5] END',
  };
  await copies(w, kept.table, model, ids, batch, [ovens, trolleys]);
  const page = await timed(
    w,
    shop,
    '200 with a place after them, 5 places of 4',
  );
  const planned = page.lines.filter((l) => l.start !== null);
  assert.equal(planned.length, 200);
  // Twenty places for a day each: some 20 a day, so the last begin late.
  const last = planned
    .map((l) => l.start!)
    .sort()
    .at(-1)!;
  assert.ok(last >= day(10), last);

  // One is done now and still stands; the others were done long ago.
  const now = await baked(
    w,
    'Just done',
    { on: ovens[0]!, links: { trolley: trolleys[0]! } },
    day(0) + 'T12:00:00',
  );
  const before = await plan(w, shop);
  assert.ok(before.standing!.some((s) => s.recordId === now));
  const old = many(OLD);
  await copies(w, kept.table, now, old, {
    [kept.field('name')]: `'Old ' || x.n`,
  });
  // Each has the history of the one it is a copy of, a year or more back.
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      `INSERT INTO platform.trust_business_change_documents OVERRIDING SYSTEM VALUE
       SELECT copy.* FROM platform.trust_business_change_documents d, unnest($2::uuid[]) WITH ORDINALITY AS u(id, n),
         LATERAL jsonb_populate_record(NULL::platform.trust_business_change_documents, to_jsonb(d) - 'stored_order' || jsonb_build_object(
           'record_id', u.id, 'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(), 'request_id', gen_random_uuid(),
           'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(), 'stored_order', 1000000000 + u.n * 10 + d.revision,
           'recorded_at', d.recorded_at - interval '400 days' - u.n * interval '1 minute')) copy
        WHERE d.record_id = $1::text AND d.revision > 2`,
      [now, old],
    );
  } finally {
    await client.query('SET session_replication_role = origin');
    client.release();
  }
  await w.admin.query('ANALYZE platform.trust_business_change_documents');
  await w.admin.query(`ANALYZE north_star_module."${kept.table}"`);
  const { rows } = await w.admin.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM north_star_module."${kept.table}" WHERE "${kept.state}"=$1`,
    [stateOf(shop, 'Baked')],
  );
  assert.equal(Number(rows[0]!.n), OLD + 1);
  const after = await timed(
    w,
    shop,
    `the same beside ${OLD.toLocaleString('en')} old done ones`,
  );
  assert.deepEqual(after.standing, before.standing);
  assert.deepEqual(
    after.lines.map((l) => [l.recordId, l.start, l.places?.startsAt]),
    before.lines.map((l) => [l.recordId, l.start, l.places?.startsAt]),
  );
});
