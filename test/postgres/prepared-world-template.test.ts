// postgres-suite: postgres-136 (estimate 200 s)
/**
 * CI-SPEED-1: the prepared template database a test world is cloned from
 * (test/helpers/prepared-template.ts, wired into withAgentWorlds). Every world
 * is its own database; a fresh install still runs the real install; a
 * template changed after it was made is refused. The key half (a changed
 * migration invalidates it) is test/unit/prepared-template.test.ts.
 * Controls: test/evidence/CI-SPEED-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { withAgentWorlds, type AgentWorlds } from '../agent/agent-world.js';

let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('prepared-template', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

// A fresh parse each time: equal bytes, never the same object.
const application = () =>
  readCompiledRelease('apps/web/release/app.compiled') as unknown;
const adminUrl = (databaseUrl: string, database: string) =>
  databaseUrl.replace(/\/[^/]+$/u, `/${database}`);

test('worlds over the same application are cloned from one prepared template, each its own database', async () => {
  const first = await worlds.fresh('prepared-first', application());
  const second = await worlds.fresh('prepared-second', application());
  try {
    assert.ok(first.preparedFrom, 'the first world was not prepared');
    assert.equal(second.preparedFrom, first.preparedFrom);
    assert.notEqual(second.databaseName, first.databaseName);
    const a = new pg.Pool({ connectionString: first.databaseUrl });
    const b = new pg.Pool({ connectionString: second.databaseUrl });
    try {
      await a.query('CREATE TABLE public.only_in_first (x int)');
      await a.query('INSERT INTO public.only_in_first VALUES (1)');
      const seen = await b.query<{ name: string | null }>(
        "SELECT to_regclass('public.only_in_first')::text AS name",
      );
      assert.equal(seen.rows[0]!.name, null, 'one world saw another world');
    } finally {
      await a.end();
      await b.end();
    }
    // The opened runtime serves the release in the clone.
    const listed = await second.list(
      'northstar.app:query.inventory_movement_list',
    );
    assert.ok(Array.isArray(listed));
  } finally {
    await first.close();
    await second.close();
  }
});

test('a world asked for as a fresh install runs the real install, never a prepared template', async () => {
  const world = await worlds.fresh('prepared-install', application(), {
    freshInstall: true,
  });
  try {
    assert.equal(world.preparedFrom, undefined);
  } finally {
    await world.close();
  }
});

test('a prepared template changed after it was made is refused, and no world is cloned from it', async () => {
  const made = await worlds.fresh('prepared-made', application());
  const template = made.preparedFrom!;
  const admin = new pg.Pool({
    connectionString: adminUrl(made.databaseUrl, 'postgres'),
  });
  await made.close();
  try {
    await admin.query(
      `ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS true IS_TEMPLATE false`,
    );
    const inside = new pg.Pool({
      connectionString: adminUrl(made.databaseUrl, template),
    });
    try {
      // One row of one table, the triggers that would refuse it switched off:
      // a tamper, not a catalog change.
      const tables = await inside.query<{ name: string }>(`
        SELECT format('%I.%I', schemaname, tablename) AS name
          FROM pg_tables
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
         ORDER BY schemaname, tablename`);
      let table: string | undefined;
      for (const { name } of tables.rows) {
        const held = await inside.query(`SELECT 1 FROM ${name} LIMIT 1`);
        if (held.rowCount) {
          table = name;
          break;
        }
      }
      assert.ok(table, 'the template holds no rows to tamper with');
      await inside.query('BEGIN');
      await inside.query("SET LOCAL session_replication_role = 'replica'");
      await inside.query(
        `DELETE FROM ${table} WHERE ctid = (SELECT ctid FROM ${table} LIMIT 1)`,
      );
      await inside.query('COMMIT');
    } finally {
      await inside.end();
    }
    await admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [template],
    );
    await admin.query(
      `ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS false IS_TEMPLATE true`,
    );
    await assert.rejects(
      worlds.fresh('prepared-tampered', application()),
      /PREPARED_TEMPLATE_REFUSED/u,
      'a world was cloned from a tampered template',
    );
    const left = await admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_database WHERE datname LIKE 'agent_prepared_tampered_%'",
    );
    assert.equal(left.rows[0]!.n, 0, 'the refused clone was left behind');
  } finally {
    await admin.end();
  }
});
