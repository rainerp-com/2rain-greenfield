// postgres-suite: postgres-190 (estimate 300 s)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import type pg from 'pg';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { lanesJourney, moduleColumn } from '../helpers/verification-lanes.js';

const ns = 'northstar.app:';

/** Three real faults, each in the tables the check runs on. */
const FAULTS: readonly {
  readonly name: string;
  readonly code: string;
  readonly plant: (pool: pg.Pool) => Promise<() => Promise<unknown>>;
}[] = [
  {
    name: 'a unique key without its index',
    code: 'VERIFICATION_NEGATIVE_PROBE_DID_NOT_FAIL',
    plant: async (pool) => {
      // Every unique index of the table but the ones on the record's own id.
      const { table } = moduleColumn(
        ns + 'entity.party',
        ns + 'field.party_number',
      );
      const { rows } = await pool.query<{ name: string; definition: string }>(
        `SELECT indexrelid::regclass::text AS name, pg_get_indexdef(indexrelid) AS definition
           FROM pg_index
          WHERE indrelid = $1::regclass AND indisunique
            AND pg_get_indexdef(indexrelid) NOT LIKE '%record_id%'`,
        [`north_star_module.${table}`],
      );
      assert.ok(rows.length > 0);
      for (const { name } of rows) await pool.query(`DROP INDEX ${name}`);
      return async () => {
        for (const { definition } of rows) await pool.query(definition);
      };
    },
  },
  {
    name: 'a hidden field made searchable',
    code: 'VERIFICATION_SEARCH_EXCLUSION_FAILED',
    plant: (pool) => {
      const { table, column } = moduleColumn(
        ns + 'entity.party',
        ns + 'field.party_name',
      );
      const hidden = moduleColumn(
        ns + 'entity.party',
        ns + 'field.party_contact_summary',
      ).column;
      return trigger(
        pool,
        table,
        `NEW.${column} := NEW.${column} || ' ' || coalesce(NEW.${hidden}, '');`,
      );
    },
  },
  {
    name: 'a link whose archive guard is missing',
    code: 'VERIFICATION_NEGATIVE_PROBE_DID_NOT_FAIL',
    plant: (pool) => {
      const { table, column } = moduleColumn(
        ns + 'entity.location',
        ns + 'relation.location_parent',
      );
      // The guard asks for live records linking to the parent: it finds none.
      return trigger(pool, table, `NEW.${column} := NULL;`);
    },
  },
];

async function trigger(pool: pg.Pool, table: string, body: string) {
  await pool.query(
    `CREATE FUNCTION public.planted_fault() RETURNS trigger LANGUAGE plpgsql
     AS $$ BEGIN ${body} RETURN NEW; END $$`,
  );
  await pool.query(
    `CREATE TRIGGER planted_fault BEFORE INSERT ON north_star_module.${table}
     FOR EACH ROW EXECUTE FUNCTION public.planted_fault()`,
  );
  return () => pool.query('DROP FUNCTION public.planted_fault() CASCADE');
}

// PREPARE-LANES-1, the real proof: faults that must be refused are refused by
// the same code whether one environment checks the design or three do, and a
// worker killed while an area is being checked leaves nothing behind that the
// next pass does not clear.
test('three lanes refuse what one lane refuses, and a worker killed inside an area is recovered', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const journey = await lanesJourney(f);
      for (const [index, fault] of FAULTS.entries()) {
        const from = await journey.now();
        const mend = await fault.plant(pool);
        try {
          // A refusal for a fault is final, so each check has its own design.
          for (const lanes of [1, 3] as const) {
            const sent = await journey.send(
              `lanes-fault-${String(index)}-${String(lanes)}`,
            );
            const refused = await journey.prepare(lanes);
            assert.deepEqual(
              { status: refused.status, codes: refused.codes },
              { status: 'REFUSED', codes: [fault.code] },
              `${fault.name} was not refused by its own code in ${String(lanes)} lane(s)`,
            );
            assert.equal(refused.times.lanes.length, lanes);
            assert.equal(await journey.evidence(sent.releaseId), null);
            assert.equal(await journey.preparations(sent.patchId), 0);
          }
        } finally {
          await mend();
        }
        for (const [id, { live }] of await journey.written(from))
          assert.equal(live, 0, `${fault.name}: a record is live in ${id}`);
      }

      // A real worker process, killed while the areas are being checked.
      const killed = await journey.send('lanes-killed');
      const from = await journey.now();
      const child = spawn(
        process.execPath,
        [
          '--import',
          'tsx',
          'test/helpers/staff-review-worker-child.ts',
          review.databaseUrl('postgres'),
          review.databaseUrl('north_star_activation_verifier'),
          JSON.stringify(realm),
        ],
        { stdio: ['ignore', 'inherit', 'inherit'] },
      );
      const exited = new Promise<NodeJS.Signals | number | null>((resolve) =>
        child.once('exit', (code, signal) => resolve(signal ?? code)),
      );
      const areas = await journey.areas();
      const inAreas = async () => {
        const written = await journey.written(from);
        return Math.min(...areas.map((id) => written.get(id)?.live ?? 0));
      };
      while ((await inAreas()) < 20) {
        assert.equal(child.exitCode, null, 'the worker ended before the kill');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      child.kill('SIGKILL');
      assert.equal(await exited, 'SIGKILL');
      assert.equal(await journey.evidence(killed.releaseId), null);
      await pool.query(
        `UPDATE platform.staff_customize_review_requests SET claimed_at = claimed_at - interval '6 minutes'
          WHERE patch_id = $1`,
        [killed.patchId],
      );
      assert.equal(
        (await journey.prepare(3)).status,
        'PREPARED',
        'a design whose worker was killed inside an area was not recovered',
      );
      for (const [id, { live }] of await journey.written(from))
        assert.equal(
          live,
          0,
          `the killed worker's test records are still live in ${id}`,
        );
    },
    { drafts: true },
  );
});
