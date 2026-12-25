/**
 * MERGE-RECORDS-1: how long the list of probable duplicates takes on 10,000
 * records (and on 50,000), and that its time limit really ends it. Runs in
 * about a minute on a database of its own:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx scripts/measure-merge-alike.ts
 */
import console from 'node:console';
import { performance } from 'node:perf_hooks';

import {
  ALIKE_MILLISECONDS,
  readAlikeGroups,
} from '../packages/postgres-provider/src/record-merge-alike.js';
import type { MergeEntity } from '../packages/postgres-provider/src/record-merge-state.js';
import { withEphemeralPostgres } from '../test/helpers/postgres.js';

const column = (id: string) => ({ canonicalFieldId: id, physicalName: id });
const entity = {
  physicalTableName: 'measured',
  recordIdentity: { column: 'record_id' },
  archive: { archivedAtColumn: 'archived_at' },
  legalEntity: { column: 'company' },
  columns: [column('code'), column('title')],
} as unknown as MergeEntity;

void withEphemeralPostgres('measure-merge-alike', async ({ pool }) => {
  await pool.query('CREATE SCHEMA IF NOT EXISTS north_star_module');
  await pool.query(
    'CREATE TABLE north_star_module.measured(record_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company uuid, archived_at timestamptz, code text, title text)',
  );
  let rows = 0;
  for (const target of [10_000, 50_000, 400_000]) {
    // One record in a hundred is alike by its code, one by its name.
    await pool.query(
      `INSERT INTO north_star_module.measured(company,code,title)
       SELECT '00000000-0000-4000-8000-000000000001',
              CASE WHEN n%100=0 THEN 'PART ' ELSE 'part-' END||(n-(n%100=0)::int)||'-A',
              CASE WHEN n%100=50 THEN 'Customer '||(n-1)||' Inc.' ELSE 'Customer '||n END
         FROM generate_series($1::int+1,$2::int) n`,
      [rows, target],
    );
    rows = target;
    await pool.query('ANALYZE north_star_module.measured');
    const { rows: one } = await pool.query<{ id: string }>(
      "SELECT record_id::text AS id FROM north_star_module.measured WHERE code='PART 99-A'",
    );
    const client = await pool.connect();
    try {
      for (let run = 1; run <= 5; run++) {
        const start = performance.now();
        await client.query('BEGIN');
        const said = await readAlikeGroups(
          client,
          entity,
          { code: 'code', title: 'title' },
          one[0]!.id,
        ).then(
          (groups) => `${String(groups.length)} groups`,
          (error: unknown) =>
            (error as { code?: string }).code === '57014'
              ? 'left out: the time limit ended it'
              : Promise.reject(error as Error),
        );
        await client.query('ROLLBACK');
        console.log(
          `${String(rows)} records, run ${String(run)}: ${(performance.now() - start).toFixed(0)} ms, ${said} (limit ${String(ALIKE_MILLISECONDS)} ms)`,
        );
      }
    } finally {
      client.release();
    }
  }
});
