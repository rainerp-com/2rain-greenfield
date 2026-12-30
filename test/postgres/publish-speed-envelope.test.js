"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-177 (estimate 6 s)
/**
 * PUBLISH-SPEED-1: the trusted envelope keeps its checks when its statements
 * share a round trip. The connection's return to the pool sends `RESET ROLE;
 * RESET ALL` as one query, and the module role switch sends each role
 * statement together with the role read it is checked by. On one reused
 * pooled connection:
 *
 * - a session-level setting or role made inside a request transaction does
 *   not reach the next borrower (a crossed tenant boundary would otherwise be
 *   silent);
 * - DML inside `withModuleRuntimeRole` runs as the least-privilege module role
 *   and the trusted runtime login is restored before evidence writes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
const identity = {
    environmentId: 'a1000000-0000-4000-8000-000000000001',
    principalId: 'aa000000-0000-4000-8000-000000000001',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};
(0, node_test_1.default)('one reused connection: a session setting never reaches the next borrower, and module DML runs as the module role', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('publish-speed-envelope', async (database) => {
        const admin = await database.pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            admin.release();
        }
        const runtime = new pg_1.default.Pool({
            ...database.connection,
            max: 1,
            user: 'north_star_runtime',
        });
        try {
            const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => identity).enter({});
            const roles = await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => {
                // Session level (is_local false): only the cleanup removes it.
                await client.query("SELECT set_config('north_star.publish_speed_probe', 'leaked', false)");
                const inside = await (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, async () => {
                    const { rows } = await client.query('SELECT current_user AS role');
                    return rows[0].role;
                });
                const { rows } = await client.query('SELECT current_user AS role');
                // Session level (not LOCAL): survives COMMIT; only the cleanup's
                // RESET ROLE removes it (RESET ALL does not reset the role).
                await client.query('SET ROLE north_star_module_runtime');
                return { inside, after: rows[0].role };
            });
            strict_1.default.deepEqual(roles, { inside: 'north_star_module_runtime', after: 'north_star_runtime' }, 'module DML did not run as the module role, or the runtime login was not restored');
            const next = await runtime.connect();
            try {
                const { rows } = await next.query(`SELECT nullif(current_setting('north_star.publish_speed_probe', true), '') AS probe,
                  current_user AS role`);
                strict_1.default.equal(rows[0].role, 'north_star_runtime', "a session-level role survived the connection's return to the pool");
                strict_1.default.deepEqual(rows[0], { probe: null, role: 'north_star_runtime' }, "a session setting survived the connection's return to the pool");
            }
            finally {
                next.release();
            }
        }
        finally {
            await runtime.end();
        }
    });
});
