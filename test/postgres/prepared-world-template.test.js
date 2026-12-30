"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-248 (estimate 397 s)
/**
 * CI-SPEED-1: the prepared template database a test world is cloned from
 * (test/helpers/prepared-template.ts, wired into withAgentWorlds). Every world
 * is its own database; a fresh install still runs the real install; a
 * template changed after it was made is refused. CI-SPEED-2: the first world
 * over an application installs in place (review M1); a changed row value,
 * sequence position, view definition or row security flag is refused (L1). The key half (a changed
 * migration invalidates it) is test/unit/prepared-template.test.ts.
 * Controls: test/evidence/CI-SPEED-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const agent_world_js_1 = require("../agent/agent-world.js");
let worlds;
let release;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('prepared-template', async (w) => {
            worlds = w;
            ready();
            await new Promise((done) => (release = done));
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    release?.();
    await running;
});
// A fresh parse each time: equal bytes, never the same object.
const application = () => (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
const adminUrl = (databaseUrl, database) => databaseUrl.replace(/\/[^/]+$/u, `/${database}`);
/**
 * No session is left in `database`. `pg.Pool.end()` resolves before its backends
 * have gone (test/agent/agent-world.ts, CI-FLAKES-1): one that is ended by force
 * in that moment fails whichever test is running, so they may leave first.
 */
async function emptied(admin, database) {
    const sessions = 'FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()';
    const settleBy = performance.now() + 2_000;
    while (performance.now() < settleBy) {
        const left = await admin.query(`SELECT 1 ${sessions}`, [database]);
        if (!left.rowCount)
            return;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await admin.query(`SELECT pg_terminate_backend(pid) ${sessions}`, [database]);
}
/** The prepared template of `application()`, made if it is not yet. */
async function preparedTemplate() {
    const one = await worlds.fresh('prepared-warm-1', application());
    const two = await worlds.fresh('prepared-warm-2', application());
    await one.close();
    await two.close();
    strict_1.default.ok(two.preparedFrom, 'no prepared template was made');
    return two.preparedFrom;
}
/**
 * CI-SPEED-2 (review L1): changes one value of the prepared template in place
 * (`tamper`, which returns its undo), requires the next world to be refused,
 * undoes it, and requires the next world to be cloned again: the refusal
 * came from that value, and the fingerprint is not of counts alone.
 */
async function refusedUntilRestored(label, tamper) {
    const template = await preparedTemplate();
    const probe = await worlds.fresh('prepared-probe', application());
    const admin = new pg_1.default.Pool({
        connectionString: adminUrl(probe.databaseUrl, 'postgres'),
    });
    await probe.close();
    const inTemplate = async (work) => {
        await admin.query(`ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS true IS_TEMPLATE false`);
        const inside = new pg_1.default.Pool({
            connectionString: adminUrl(probe.databaseUrl, template),
        });
        try {
            return await work(inside);
        }
        finally {
            await inside.end();
            await emptied(admin, template);
            await admin.query(`ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS false IS_TEMPLATE true`);
        }
    };
    try {
        const undo = await inTemplate(tamper);
        await strict_1.default.rejects(worlds.fresh('prepared-changed', application()), /PREPARED_TEMPLATE_REFUSED/u, `a world was cloned from a template whose ${label} changed`);
        await inTemplate(undo);
        const again = await worlds.fresh('prepared-restored', application());
        strict_1.default.equal(again.preparedFrom, template);
        await again.close();
    }
    finally {
        await admin.end();
    }
}
const SYSTEM = "('pg_catalog', 'information_schema')";
(0, node_test_1.test)('the first world over an application installs in place; later worlds are cloned from one prepared template, each its own database', async () => {
    // BATCH-248 (review L4): evidence apart from the flags the code sets --
    // the cluster's own list of databases.
    const preparedDatabases = async (url) => {
        const admin = new pg_1.default.Pool({ connectionString: adminUrl(url, 'postgres') });
        try {
            const found = await admin.query("SELECT datname FROM pg_database WHERE datname LIKE 'prepared\\_%' ORDER BY 1");
            return found.rows.map(({ datname }) => datname);
        }
        finally {
            await admin.end();
        }
    };
    const first = await worlds.fresh('prepared-first', application());
    const afterFirst = await preparedDatabases(first.databaseUrl);
    const second = await worlds.fresh('prepared-second', application());
    const afterSecond = await preparedDatabases(first.databaseUrl);
    const third = await worlds.fresh('prepared-third', application());
    try {
        // Review M1: the first world runs on the runtime that installed the release.
        strict_1.default.equal(first.installedInPlace, true, 'the first world was cloned');
        strict_1.default.equal(first.preparedFrom, undefined);
        strict_1.default.ok(second.preparedFrom, 'the second world was not prepared');
        strict_1.default.equal(second.installedInPlace, undefined);
        strict_1.default.equal(third.preparedFrom, second.preparedFrom);
        // After the flags, so CI-SPEED-2's first-world control keeps its message.
        strict_1.default.deepEqual(afterFirst, [], 'a template existed after the first world');
        strict_1.default.equal(afterSecond.length, 1, 'the second world made no template');
        strict_1.default.deepEqual(await preparedDatabases(first.databaseUrl), afterSecond, 'the third world made another template');
        strict_1.default.equal(new Set([first, second, third].map((world) => world.databaseName)).size, 3);
        const a = new pg_1.default.Pool({ connectionString: second.databaseUrl });
        const b = new pg_1.default.Pool({ connectionString: third.databaseUrl });
        try {
            await a.query('CREATE TABLE public.only_in_second (x int)');
            await a.query('INSERT INTO public.only_in_second VALUES (1)');
            const seen = await b.query("SELECT to_regclass('public.only_in_second')::text AS name");
            strict_1.default.equal(seen.rows[0].name, null, 'one world saw another world');
        }
        finally {
            await a.end();
            await b.end();
        }
        // Each opened runtime serves the release in its own database.
        for (const world of [first, third]) {
            const listed = await world.list('northstar.app:query.inventory_movement_list');
            strict_1.default.ok(Array.isArray(listed));
        }
    }
    finally {
        await first.close();
        await second.close();
        await third.close();
    }
});
(0, node_test_1.test)('a world asked for as a fresh install runs the real install, never a prepared template', async () => {
    const world = await worlds.fresh('prepared-install', application(), {
        freshInstall: true,
    });
    try {
        strict_1.default.equal(world.preparedFrom, undefined);
    }
    finally {
        await world.close();
    }
});
(0, node_test_1.test)('a template whose row value changed, not its row count, is refused', async () => {
    await refusedUntilRestored('row value', async (inside) => {
        const columns = await inside.query(`
      SELECT format('%I.%I', table_schema, table_name) AS t,
             quote_ident(column_name) AS c
        FROM information_schema.columns
        JOIN information_schema.tables USING (table_schema, table_name)
       WHERE data_type = 'text' AND is_generated = 'NEVER'
         AND table_type = 'BASE TABLE' AND table_schema NOT IN ${SYSTEM}
       ORDER BY 1, 2`);
        const client = await inside.connect();
        try {
            await client.query('BEGIN');
            // The triggers that would refuse the write switched off: a tamper.
            await client.query("SET LOCAL session_replication_role = 'replica'");
            for (const { t, c } of columns.rows) {
                const row = await client.query(`SELECT ctid::text AS ctid, ${c} AS old FROM ${t} WHERE ${c} IS NOT NULL LIMIT 1`);
                const found = row.rows[0];
                if (!found)
                    continue;
                const count = async () => (await client.query(`SELECT count(*)::text AS n FROM ${t}`)).rows[0].n;
                const before = await count();
                await client.query('SAVEPOINT tamper');
                try {
                    const changed = await client.query(`UPDATE ${t} SET ${c} = ${c} || ' (changed)' WHERE ctid = $1::tid RETURNING ctid::text AS ctid`, [found.ctid]);
                    strict_1.default.equal(await count(), before, 'the tamper changed a count');
                    await client.query('COMMIT');
                    const at = changed.rows[0].ctid;
                    return async (again) => {
                        const undo = await again.connect();
                        try {
                            await undo.query('BEGIN');
                            await undo.query("SET LOCAL session_replication_role = 'replica'");
                            await undo.query(`UPDATE ${t} SET ${c} = $1 WHERE ctid = $2::tid`, [found.old, at]);
                            await undo.query('COMMIT');
                        }
                        finally {
                            undo.release();
                        }
                    };
                }
                catch {
                    await client.query('ROLLBACK TO SAVEPOINT tamper');
                }
            }
            throw new Error('no text value in the template could be changed');
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw error;
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.test)('a template whose sequence position moved is refused', async () => {
    await refusedUntilRestored('sequence position', async (inside) => {
        const named = await inside.query(`
      SELECT format('%I.%I', schemaname, sequencename) AS s
        FROM pg_sequences WHERE schemaname NOT IN ${SYSTEM} ORDER BY 1 LIMIT 1`);
        const sequence = named.rows[0]?.s;
        strict_1.default.ok(sequence, 'the template holds no sequence');
        const state = await inside.query(`SELECT last_value::text AS last, is_called AS called FROM ${sequence}`);
        const { last, called } = state.rows[0];
        await inside.query('SELECT setval($1::regclass, $2::bigint + 7, true)', [
            sequence,
            last,
        ]);
        return async (again) => {
            await again.query('SELECT setval($1::regclass, $2::bigint, $3)', [
                sequence,
                last,
                called,
            ]);
        };
    });
});
(0, node_test_1.test)('a template whose view definition changed is refused', async () => {
    await refusedUntilRestored('view definition', async (inside) => {
        const named = await inside.query(`
      SELECT format('%I.%I', n.nspname, c.relname) AS v,
             rtrim(pg_get_viewdef(c.oid), '; ' || chr(10)) AS def
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relkind = 'v' AND c.reloptions IS NULL
         AND n.nspname NOT IN ${SYSTEM}
       ORDER BY 1 LIMIT 1`);
        const view = named.rows[0];
        strict_1.default.ok(view, 'the template holds no view');
        // Same columns, a different definition.
        await inside.query(`CREATE OR REPLACE VIEW ${view.v} AS SELECT * FROM (${view.def}) AS changed WHERE false`);
        return async (again) => {
            await again.query(`CREATE OR REPLACE VIEW ${view.v} AS ${view.def}`);
        };
    });
});
(0, node_test_1.test)('a template whose row security was switched off is refused', async () => {
    await refusedUntilRestored('row security', async (inside) => {
        const named = await inside.query(`
      SELECT format('%I.%I', n.nspname, c.relname) AS t
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relkind = 'r' AND c.relrowsecurity
         AND n.nspname NOT IN ${SYSTEM}
       ORDER BY 1 LIMIT 1`);
        const table = named.rows[0]?.t;
        strict_1.default.ok(table, 'the template holds no table under row security');
        await inside.query(`ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY`);
        return async (again) => {
            await again.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        };
    });
});
(0, node_test_1.test)('a prepared template changed after it was made is refused, and no world is cloned from it', async () => {
    const template = await preparedTemplate();
    const made = await worlds.fresh('prepared-made', application());
    strict_1.default.equal(made.preparedFrom, template);
    const admin = new pg_1.default.Pool({
        connectionString: adminUrl(made.databaseUrl, 'postgres'),
    });
    await made.close();
    try {
        await admin.query(`ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS true IS_TEMPLATE false`);
        const inside = new pg_1.default.Pool({
            connectionString: adminUrl(made.databaseUrl, template),
        });
        try {
            // One row of one table, the triggers that would refuse it switched off:
            // a tamper, not a catalog change.
            const tables = await inside.query(`
        SELECT format('%I.%I', schemaname, tablename) AS name
          FROM pg_tables
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
         ORDER BY schemaname, tablename`);
            let table;
            for (const { name } of tables.rows) {
                const held = await inside.query(`SELECT 1 FROM ${name} LIMIT 1`);
                if (held.rowCount) {
                    table = name;
                    break;
                }
            }
            strict_1.default.ok(table, 'the template holds no rows to tamper with');
            await inside.query('BEGIN');
            await inside.query("SET LOCAL session_replication_role = 'replica'");
            await inside.query(`DELETE FROM ${table} WHERE ctid = (SELECT ctid FROM ${table} LIMIT 1)`);
            await inside.query('COMMIT');
        }
        finally {
            await inside.end();
        }
        await emptied(admin, template);
        await admin.query(`ALTER DATABASE ${template} WITH ALLOW_CONNECTIONS false IS_TEMPLATE true`);
        await strict_1.default.rejects(worlds.fresh('prepared-tampered', application()), /PREPARED_TEMPLATE_REFUSED/u, 'a world was cloned from a tampered template');
        const left = await admin.query("SELECT count(*)::int AS n FROM pg_database WHERE datname LIKE 'agent_prepared_tampered_%'");
        strict_1.default.equal(left.rows[0].n, 0, 'the refused clone was left behind');
    }
    finally {
        await admin.end();
    }
});
