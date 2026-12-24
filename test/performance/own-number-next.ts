/**
 * NUMBER-OWN-1 (D6): what the next number costs while its lock is held. In a
 * throwaway database, in no suite; two minutes:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx test/performance/own-number-next.ts
 *
 * One company has 50,000 numbered records, another one 200,000. It prints the
 * plan of the query that finds the highest number, how many rows of the other
 * company it read, and the time of a create and of what the list asks.
 */
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const MINE = Number(process.env.MINE ?? 50_000);
const THEIRS = Number(process.env.THEIRS ?? 200_000);
const N = 'northstar.app:';
const middle = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

withEphemeralPostgres(
  'own-number-next',
  async ({ connection: c, pool }) => {
    const app = await startComposedApplication({
      compiledApplication: installableRelease(
        composeSteps([...NUMBER_SETUP, NUMBERED.jobs]).changes.map(
          ({ patch }) => patch,
        ),
      ),
      databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
      port: 0,
      tenantSlug: 'own-number-next',
    });
    try {
      const world = worldOver(app.runtime, String(c.database));
      const other = randomUUID();
      const field = (local: string) => `${N}field.${local}`;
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
      const { recordId } = await world.create(JOBS, { title: 'First' });
      const { rows: tables } = await pool.query<{ name: string }>(
        `SELECT DISTINCT table_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = 'legal_entity_id'`,
      );
      let table = '';
      for (const { name } of tables)
        if (
          !table &&
          (
            await pool.query(
              `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
              [recordId],
            )
          ).rowCount
        )
          table = name;
      const { rows: columns } = await pool.query<{
        name: string;
        generated: string;
      }>(
        `SELECT column_name AS name, is_generated AS generated
           FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND table_name = $1
          ORDER BY ordinal_position`,
        [table],
      );
      const [row] = (
        await pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module."${table}" WHERE record_id = $1`,
          [recordId],
        )
      ).rows;
      const number = columns.find(
        ({ name, generated }) =>
          generated === 'NEVER' && row![name] === 'J-0101',
      )!.name;
      const stored = columns.filter(({ generated }) => generated === 'NEVER');
      for (const [company, count] of [
        [COMPANY, MINE - 1],
        [other, THEIRS],
      ] as const)
        await pool.query(
          `INSERT INTO north_star_module."${table}" (${stored.map(({ name }) => `"${name}"`).join(', ')})
           SELECT ${stored
             .map(({ name }) =>
               name === 'record_id'
                 ? 'gen_random_uuid()'
                 : name === 'legal_entity_id'
                   ? '$1::uuid'
                   : name === number
                     ? `'J-' || lpad((101 + n)::text, greatest(4, length((101 + n)::text)), '0')`
                     : `one."${name}"`,
             )
             .join(', ')}
             FROM north_star_module."${table}" one, generate_series(1, $2::int) n
            WHERE one.record_id = $3`,
          [company, count, recordId],
        );
      await pool.query(`VACUUM ANALYZE north_star_module."${table}"`);
      const { rows: plan } = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)
         SELECT max(((regexp_match("${number}", '^[Jj]-([0-9]+)$'))[1])::numeric)::text
           FROM north_star_module."${table}"
          WHERE tenant_id = '${String(row!.tenant_id)}' AND environment_id = '${String(row!.environment_id)}'
            AND legal_entity_id = '${COMPANY}'`,
      );
      console.log(plan.map((line) => line['QUERY PLAN']).join('\n'));
      const times: number[] = [];
      for (let round = 0; round < 15; round += 1) {
        const start = performance.now();
        await world.create(JOBS, { title: `Round ${String(round)}` });
        times.push(performance.now() - start);
      }
      console.log(`a create: ${middle(times).toFixed(0)} ms`);
      const offers: number[] = [];
      for (let round = 0; round < 5; round += 1) {
        const start = performance.now();
        await app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            app.runtime.recordNumbers.offer(
              view,
              `${N}entity.${JOBS}`,
              COMPANY,
            ),
        );
        offers.push(performance.now() - start);
      }
      console.log(
        `asked by the list, none without a number: ${middle(offers).toFixed(0)} ms`,
      );
      const many = performance.now();
      await Promise.all(
        Array.from({ length: 20 }, (_, at) =>
          world.create(JOBS, { title: `Together ${String(at)}` }),
        ),
      );
      console.log(
        `20 people at once: ${(performance.now() - many).toFixed(0)} ms`,
      );
    } finally {
      await app.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
