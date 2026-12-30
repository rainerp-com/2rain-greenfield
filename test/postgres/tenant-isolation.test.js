"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-192 (estimate 7 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const request_context_js_2 = require("../../packages/postgres-provider/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
const checkedInMigrations = (0, node_path_1.resolve)('db/migrations');
const tenantA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tenantB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const environmentA = 'a1000000-0000-4000-8000-000000000001';
const environmentA2 = 'a2000000-0000-4000-8000-000000000002';
const environmentB = 'b1000000-0000-4000-8000-000000000001';
const principalA = 'aa000000-0000-4000-8000-000000000001';
const principalB = 'bb000000-0000-4000-8000-000000000001';
const recordA = 'a0000000-0000-4000-8000-000000000001';
const recordA2 = 'a0000000-0000-4000-8000-000000000002';
const recordB = 'b0000000-0000-4000-8000-000000000001';
const identities = new Map([
    [
        'Bearer session-a',
        {
            environmentId: environmentA,
            principalId: principalA,
            tenantId: tenantA,
        },
    ],
    [
        'Bearer session-b',
        {
            environmentId: environmentB,
            principalId: principalB,
            tenantId: tenantB,
        },
    ],
]);
function requestEntry() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const authorization = request.headers?.authorization;
        return typeof authorization === 'string'
            ? (identities.get(authorization) ?? null)
            : null;
    });
}
(0, node_test_1.default)('request entry accepts only authenticated identity and rejects caller identity', async () => {
    const entry = requestEntry();
    const context = await entry.enter({
        arguments: { operation: 'fixture.read' },
        headers: { authorization: 'Bearer session-a' },
    });
    strict_1.default.equal(context.tenantId, tenantA);
    strict_1.default.equal(context.environmentId, environmentA);
    strict_1.default.equal(context.principalId, principalA);
    strict_1.default.match(context.requestId, /^[0-9a-f-]{36}$/);
    strict_1.default.equal(Object.isFrozen(context), true);
    await strict_1.default.rejects(entry.enter({
        headers: {
            authorization: 'Bearer session-a',
            'X-Tenant-ID': tenantB,
        },
    }), request_context_js_1.UntrustedIdentityInputError);
    await strict_1.default.rejects(entry.enter({
        arguments: { environmentId: environmentB, principalId: principalB },
        headers: { authorization: 'Bearer session-a' },
    }), request_context_js_1.UntrustedIdentityInputError);
    await strict_1.default.rejects(entry.enter({ headers: { authorization: 'Bearer unknown' } }), request_context_js_1.AuthenticationRequiredError);
});
(0, node_test_1.default)('two tenants and environments remain isolated across one reused pooled connection', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('tenant-pool-isolation', async ({ connection, pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)(checkedInMigrations));
            const runtimeRole = await admin.query(`
          SELECT rolbypassrls, rolcanlogin, rolinherit, rolpassword, rolsuper
          FROM pg_catalog.pg_authid
          WHERE rolname = 'north_star_runtime'
        `);
            strict_1.default.deepEqual(runtimeRole.rows[0], {
                rolbypassrls: false,
                rolcanlogin: true,
                rolinherit: false,
                rolpassword: null,
                rolsuper: false,
            });
            await seedFixture(admin);
        }
        finally {
            admin.release();
        }
        const singleConnectionPool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_runtime',
        });
        try {
            const entry = requestEntry();
            const contextA = await entry.enter({
                headers: { authorization: 'Bearer session-a' },
            });
            const contextB = await entry.enter({
                headers: { authorization: 'Bearer session-b' },
            });
            await strict_1.default.rejects((0, request_context_js_2.withTrustedRequestTransaction)(pool, contextA, async () => undefined), request_context_js_2.UnsafeDatabaseRoleError);
            await pool.query('ALTER ROLE north_star_runtime BYPASSRLS');
            try {
                await strict_1.default.rejects((0, request_context_js_2.withTrustedRequestTransaction)(singleConnectionPool, contextA, async () => undefined), request_context_js_2.UnsafeDatabaseRoleError);
            }
            finally {
                await pool.query('ALTER ROLE north_star_runtime NOBYPASSRLS');
            }
            const first = await readVisibleFixture(singleConnectionPool, contextA);
            strict_1.default.deepEqual(first.labels, ['tenant-a']);
            strict_1.default.equal(first.tenantId, tenantA);
            strict_1.default.equal(first.environmentId, environmentA);
            strict_1.default.equal(first.principalId, principalA);
            strict_1.default.equal(first.role, 'north_star_runtime');
            strict_1.default.equal(first.sessionRole, 'north_star_runtime');
            await assertConnectionCleared(singleConnectionPool, first.backendPid);
            await strict_1.default.rejects((0, request_context_js_2.withTrustedRequestTransaction)(singleConnectionPool, contextA, async (client) => {
                await client.query(`INSERT INTO platform.tenant_fixture_records
                   (tenant_id, environment_id, id, label)
                 VALUES ($1, $2, $3, $4)`, [tenantB, environmentB, recordB, 'cross-tenant-write']);
            }), /row-level security policy/);
            await assertConnectionCleared(singleConnectionPool, first.backendPid);
            const second = await readVisibleFixture(singleConnectionPool, contextB);
            strict_1.default.deepEqual(second.labels, ['tenant-b']);
            strict_1.default.equal(second.tenantId, tenantB);
            strict_1.default.equal(second.environmentId, environmentB);
            strict_1.default.equal(second.principalId, principalB);
            strict_1.default.equal(second.sessionRole, 'north_star_runtime');
            strict_1.default.equal(second.backendPid, first.backendPid);
            await assertConnectionCleared(singleConnectionPool, first.backendPid);
            const noContext = await singleConnectionPool.connect();
            try {
                const hidden = await noContext.query('SELECT count(*) FROM platform.tenant_fixture_records');
                strict_1.default.equal(hidden.rows[0]?.count, '0');
            }
            finally {
                noContext.release();
            }
            const forged = {
                environmentId: environmentB,
                principalId: principalB,
                requestId: 'b0000000-0000-4000-8000-000000000099',
                tenantId: tenantB,
            };
            await strict_1.default.rejects((0, request_context_js_2.withTrustedRequestTransaction)(singleConnectionPool, forged, async () => undefined), /must be issued by AuthenticatedRequestEntryAdapter/);
        }
        finally {
            await singleConnectionPool.end();
        }
    });
});
async function readVisibleFixture(pool, context) {
    return (0, request_context_js_2.withTrustedRequestTransaction)(pool, context, async (client) => {
        const rows = await client.query('SELECT label FROM platform.tenant_fixture_records ORDER BY label');
        const state = await client.query(`
      SELECT pg_backend_pid() AS backend_pid,
             current_user AS role,
             session_user AS session_role,
             current_setting('north_star.tenant_id') AS tenant_id,
             current_setting('north_star.environment_id') AS environment_id,
             current_setting('north_star.principal_id') AS principal_id
    `);
        const current = state.rows[0];
        strict_1.default.ok(current);
        return {
            backendPid: current.backend_pid,
            environmentId: current.environment_id,
            labels: rows.rows.map(({ label }) => label),
            principalId: current.principal_id,
            role: current.role,
            sessionRole: current.session_role,
            tenantId: current.tenant_id,
        };
    });
}
async function assertConnectionCleared(pool, expectedBackendPid) {
    const client = await pool.connect();
    try {
        const result = await client.query(`
      SELECT pg_backend_pid() AS backend_pid,
             current_user AS role,
             session_user AS session_role,
             nullif(current_setting('north_star.tenant_id', true), '') AS tenant_id,
             nullif(current_setting('north_star.environment_id', true), '') AS environment_id,
             nullif(current_setting('north_star.principal_id', true), '') AS principal_id,
             nullif(current_setting('north_star.request_id', true), '') AS request_id
    `);
        strict_1.default.deepEqual(result.rows[0], {
            backend_pid: expectedBackendPid,
            environment_id: null,
            principal_id: null,
            request_id: null,
            role: 'north_star_runtime',
            session_role: 'north_star_runtime',
            tenant_id: null,
        });
    }
    finally {
        client.release();
    }
}
async function seedFixture(client) {
    await client.query(`INSERT INTO platform.tenants (id, slug)
     VALUES ($1, 'tenant-a'), ($2, 'tenant-b')`, [tenantA, tenantB]);
    await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
     VALUES ($1, $2, 'production'),
            ($1, $3, 'preview'),
            ($4, $5, 'production')`, [tenantA, environmentA, environmentA2, tenantB, environmentB]);
    await client.query(`INSERT INTO platform.tenant_fixture_records
       (tenant_id, environment_id, id, label)
     VALUES ($1, $2, $3, 'tenant-a'),
            ($1, $4, $5, 'tenant-a-preview'),
            ($6, $7, $8, 'tenant-b')`, [
        tenantA,
        environmentA,
        recordA,
        environmentA2,
        recordA2,
        tenantB,
        environmentB,
        recordB,
    ]);
}
