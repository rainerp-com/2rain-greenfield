/**
 * NUMBER-OWN-1 (D6, B1): numbering goes live on a type that has many records,
 * and what the next number costs while its lock is held. In a throwaway
 * database, in no suite; about four minutes:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx test/performance/own-number-next.ts
 *
 * One company has 50,000 records with a typed number, another one 200,000,
 * before anybody asks for numbers. Then the change is drafted, approved and
 * goes live; in a new field with KIND=new. It prints how long each step took,
 * the plan of the query that finds the highest number, and the time of a
 * create, of what the list asks, and of twenty people at once.
 *
 * With WHOLE=1 the page goes on, as after one yes, until no record is without
 * a number, and nothing else is timed after it. Each record without one has the
 * history line of its creation. 200,000 records, 50,000 without a number:
 *
 *   WHOLE=1 MINE=150000 BLANK=50000 THEIRS=0 (and the same command)
 */
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { Pool } from 'pg';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { NumberingPlace } from '../../packages/postgres-provider/src/give-numbers.js';
import { typedNumberPattern } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { manyRows, tableOf, type RowTable } from '../helpers/many-rows.js';
import {
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field, N } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const MINE = Number(process.env.MINE ?? 50_000);
const THEIRS = Number(process.env.THEIRS ?? 200_000);
const BLANK = Number(process.env.BLANK ?? 5_000);
const WHOLE = process.env.WHOLE === '1';
const middle = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** The history line of its creation, for each record without a number: the one
 * of `like`, a second apart. Past the runtime, as `manyRows` writes. */
const historyOf = async (
  pool: Pool,
  { name }: RowTable,
  number: string,
  like: string,
) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const { rowCount } = await client.query(
      `INSERT INTO platform.trust_business_change_documents
       SELECT (jsonb_populate_record(d, jsonb_build_object(
                'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
                'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(),
                'record_id', r.record_id, 'recorded_at', d.recorded_at - r.n * interval '1 second'))).*
         FROM platform.trust_business_change_documents d,
              (SELECT record_id, row_number() OVER () AS n
                 FROM north_star_module."${name}" WHERE "${number}" IS NULL) r
        WHERE d.record_id = $1`,
      [like],
    );
    await client.query('COMMIT');
    await client.query('ANALYZE platform.trust_business_change_documents');
    console.log('history lines written:', rowCount);
  } finally {
    client.release();
  }
};

const timed = async <T>(what: string, run: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const result = await run();
  console.log(`${what}: ${(performance.now() - start).toFixed(0)} ms`);
  return result;
};
const repeated = async (
  what: string,
  rounds: number,
  run: () => Promise<unknown>,
) => {
  const times: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }
  console.log(`${what}, the middle one: ${middle(times).toFixed(0)} ms`);
};

withEphemeralPostgres(
  'own-number-next',
  async ({ connection: c, pool }) => {
    const options = {
      compiledApplication: installableRelease(
        composeSteps(NUMBER_SETUP).changes.map(({ patch }) => patch),
      ),
      databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
      tenantSlug: 'own-number-next',
    };
    const app = await startComposedApplication({ ...options, port: 0 });
    const { service, close } = await openCustomizeService(options);
    try {
      const world = worldOver(app.runtime, String(c.database));
      const other = randomUUID();
      await world.invoke('legal_entity_create', {
        recordId: other,
        values: {
          [field('legal_entity_code')]: 'PERF-B',
          [field('legal_entity_name')]: 'Company B',
          [field('legal_entity_is_default')]: false,
          [field('legal_entity_status')]:
            `${N}option.legal_entity_status_active`,
        },
      });
      const { recordId } = await world.create(JOBS, {
        title: 'First',
        old_number: 'J-100',
      });
      const jobs = await tableOf(pool, recordId);
      const number = jobs.columns.find((name) => jobs.row[name] === 'J-100')!;
      await manyRows(pool, jobs, MINE - 1, { [number]: `'J-' || (100 + n)` });
      // Old ones without a number, for the press.
      await manyRows(pool, jobs, BLANK, { [number]: 'NULL' });
      if (WHOLE) await historyOf(pool, jobs, number, recordId);
      await manyRows(pool, jobs, THEIRS, {
        legal_entity_id: `'${other}'::uuid`,
        [number]: `'J-' || (100 + n)`,
      });
      await repeated('a create before, without a number', 15, () =>
        world.create(JOBS, { title: 'Before' }),
      );
      const member =
        process.env.KIND === 'new'
          ? NUMBERED.jobs.draft()
          : {
              kind: 'declareNumbering',
              entity: `${N}entity.${JOBS}`,
              numberField: field(`${JOBS}_old_number`),
              prefix: 'J',
              start: '300000',
              earlier: 'inOrder',
            };
      const change = await timed('drafted', () =>
        service.draft(member as unknown as CustomizationPatch, 'visualBuilder'),
      );
      if (change.status !== 'drafted') throw new Error(JSON.stringify(change));
      await timed('approved', () => service.approve(change.patchId));
      await timed('live', () => service.activate(change.patchId));
      const pattern = typedNumberPattern('J').replaceAll("'", "''");
      const { rows: plan } = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)
         SELECT max(((regexp_match("${number}", '${pattern}'))[1])::numeric)::text
           FROM north_star_module."${jobs.name}"
          WHERE tenant_id = '${String(jobs.row.tenant_id)}'
            AND environment_id = '${String(jobs.row.environment_id)}'
            AND legal_entity_id = '${COMPANY}'`,
      );
      console.log(plan.map((line) => line['QUERY PLAN']).join('\n'));
      await repeated('a create', 15, () =>
        world.create(JOBS, { title: 'After' }),
      );
      await repeated('asked by the list', 5, () =>
        app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            app.runtime.recordNumbers.offer(
              view,
              `${N}entity.${JOBS}`,
              COMPANY,
            ),
        ),
      );
      const press = (most?: number, after?: NumberingPlace) =>
        app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            app.runtime.recordNumbers.give(view, {
              entityId: `${N}entity.${JOBS}`,
              company: COMPANY,
              requestKey: randomUUID(),
              ...(most && { most }),
              ...(after && { after }),
            }),
        );
      await timed('the reading of the old records, and one of them', () =>
        press(1),
      );
      await timed('one part: the reading, and 25 of them', () => press(25));
      if (WHOLE) {
        const took: number[] = [];
        const start = performance.now();
        let given = 0;
        let after: NumberingPlace | undefined;
        do {
          const began = performance.now();
          const done = await press(undefined, after);
          took.push(performance.now() - began);
          if (typeof done !== 'object' || done.stopped)
            throw new Error(JSON.stringify(done));
          given += done.given;
          after = done.next;
          if (took.length % 20 === 0)
            console.log(
              `after ${String(took.length)} presses: ${String(given)}`,
            );
        } while (after);
        const seconds = (performance.now() - start) / 1_000;
        console.log(
          `the whole run: ${String(given)} numbers, ${String(took.length)} presses, ${seconds.toFixed(0)} s;`,
          `a press: the middle one ${middle(took).toFixed(0)} ms, the longest ${Math.max(...took).toFixed(0)} ms`,
        );
        const { rows } = await pool.query<{ all: number; apart: number }>(
          `SELECT count(*)::integer AS all, count(DISTINCT "${number}")::integer AS apart
             FROM north_star_module."${jobs.name}" WHERE legal_entity_id = $1`,
          [COMPANY],
        );
        console.log('records, and different numbers:', rows[0]);
        return;
      }
      const pressed = await timed('one press of “Give numbers”', () => press());
      console.log('it gave', typeof pressed === 'object' && pressed.given);
      await timed('20 people at once, all of them', () =>
        Promise.all(
          Array.from({ length: 20 }, () =>
            world.create(JOBS, { title: 'Together' }),
          ),
        ),
      );
    } finally {
      await close();
      await app.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
