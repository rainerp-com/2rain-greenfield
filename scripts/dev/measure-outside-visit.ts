/**
 * OUTSIDE-1: how long one visit takes, and six at once, with a design of 30
 * views that all show lines, linked records, amounts and a picture. Of every
 * visit the reader asks before and after which parts go out. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-outside-visit.ts [views]
 */
import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import type { Json } from '../../test/helpers/outside-door-world.js';
import {
  makeLineTables,
  OF_JOB,
  USED,
} from '../../test/helpers/outside-lines-world.js';
import {
  ALL_OF_IT,
  ALL_VIEW,
  partShop,
  partsWorld,
  RESULT,
} from '../../test/helpers/outside-parts-world.js';
import { photo } from '../../test/helpers/made-pictures.js';
import { MACHINE, NAME } from '../../test/helpers/outside-visitor-world.js';
import { withEphemeralPostgres } from '../../test/helpers/postgres.js';

type Rows = Json[];
/** The shop with the view of everything as often as asked, all on one page. */
const withViews = (many: number) => {
  const design = structuredClone(partShop.design);
  const views = design.outsideViews as Rows;
  const one = views.find(({ title }) => title === ALL_OF_IT)!;
  const page = (design.outsidePages as Rows).find(
    ({ title }) => title === 'Everything we did',
  )!;
  const [part] = page.parts as Rows;
  for (let n = 2; n <= many; n += 1) {
    const viewId = `${ALL_VIEW}_${String(n)}`;
    views.push({ ...one, viewId, title: `${ALL_OF_IT} ${String(n)}` });
    (page.parts as Rows).push({ ...part, viewId });
  }
  design.outsidePages = [page];
  return { ...partShop, design };
};
const spread = (all: number[]) => {
  const sorted = [...all].sort((a, b) => a - b);
  return `half under ${sorted[sorted.length >> 1]!.toFixed(0)} ms, longest ${sorted.at(-1)!.toFixed(0)} ms`;
};

const many = Number(process.argv[2] ?? 30);
void withEphemeralPostgres(
  'measure-visit',
  async ({ pool, connection }) => {
    const client = await pool.connect();
    try {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex(({ name }) =>
        name.endsWith('_outside_visitor.sql'),
      );
      await runMigrations(client, all.slice(0, at));
      await makeLineTables(client, partShop);
      await runMigrations(client, all);
    } finally {
      client.release();
    }
    const w = await partsWorld(pool, connection, withViews(many));
    const door = await w.open();
    const machine = await w.add(MACHINE, { [NAME]: 'Digger' });
    const ids: string[] = [];
    for (let n = 0; n < 24; n += 1) {
      const id = await w.job({ [OF_JOB]: machine });
      for (let line = 1; line <= 10; line += 1)
        await w.task(id, `Task ${String(line)}`, { [USED]: machine });
      ids.push(id);
    }
    await w.put('job', ids[0]!, photo(80, 60));
    await w.make();
    await pool.query('ANALYZE');
    const { rows } = await pool.query<{ parts: number; rights: number }>(
      `SELECT (SELECT count(*)::integer FROM jsonb_object_keys(p.shown)) AS parts,
          (SELECT count(*)::integer FROM jsonb_each(p.asks) i, jsonb_array_elements(i.value)) AS rights
         FROM platform.outside_plans p WHERE door_id=$1`,
      [door],
    );
    console.log(
      `${String(many)} views, ${String(rows[0]!.parts)} parts, ${String(rows[0]!.rights)} rights beside them`,
    );
    const visitor = new pg.Pool({
      ...connection,
      user: 'north_star_visitor',
      max: 6,
    });
    const asks = {
      'which parts go out, asked once': () =>
        pool.query(
          'SELECT north_star_internal.outside_out(d) FROM platform.outside_doors d WHERE door_id=$1',
          [door],
        ),
      'a page of 24': () => w.records(door, ALL_VIEW, null, visitor),
      'one record with its lines': () =>
        w.record(door, ids[0]!, ALL_VIEW, visitor),
      'one picture': () =>
        w.small(door, ids[0]!, ALL_VIEW, RESULT.name, visitor),
    };
    for (const [what, ask] of Object.entries(asks))
      for (const together of [1, 6]) {
        const times: number[] = [];
        for (let n = 0; n < 11; n += 1) {
          const round = await Promise.all(
            Array.from({ length: together }, async () => {
              const from = performance.now();
              if (!(await ask())) throw new Error(`nothing: ${what}`);
              return performance.now() - from;
            }),
          );
          // The first makes the connections.
          if (n) times.push(...round);
        }
        console.log(`${what}, ${String(together)} at once: ${spread(times)}`);
      }
    await visitor.end();
    await w.end();
  },
  { dataSizeMegabytes: 512 },
);
