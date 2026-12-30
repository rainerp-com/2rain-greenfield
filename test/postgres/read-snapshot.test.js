"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-186 (estimate 14 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const postgres_js_1 = require("../helpers/postgres.js");
// SPEED-1 slice 2: one page's reads share one read-only REPEATABLE READ
// snapshot, and the guarantees around it hold: writes never join it, a policy
// change while it is held discards the page, a page never needs a second
// connection, and a failed read never poisons the reads after it.
const migrations = (0, node_path_1.resolve)('db/migrations');
const tenantId = 'b1000000-0000-4000-8000-000000000001';
const environmentId = 'b2000000-0000-4000-8000-000000000002';
const principalId = 'b3000000-0000-4000-8000-000000000003';
const otherPrincipalId = 'b3000000-0000-4000-8000-000000000004';
const roleId = 'b4000000-0000-4000-8000-000000000004';
const membershipId = 'b5000000-0000-4000-8000-000000000005';
const scopedMembershipId = 'b5000000-0000-4000-8000-000000000006';
const legalEntityId = 'b6000000-0000-4000-8000-000000000006';
const foreignLegalEntityId = 'b6000000-0000-4000-8000-000000000007';
const binding = current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.find((candidate) => candidate.permissionId === 'northstar.app:permission.goods_receipt_create');
const identity = Object.freeze({ environmentId, principalId, tenantId });
const otherEnvironmentId = 'b2000000-0000-4000-8000-000000000003';
(0, node_test_1.default)('SPEED-1 read snapshot: one transaction per page, writes apart, policy changes discard the page', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('read-snapshot', async ({ connection, pool: admin }) => {
        const migrationClient = await admin.connect();
        try {
            await (0, migrations_js_1.runMigrations)(migrationClient, await (0, migrations_js_1.loadMigrations)(migrations));
        }
        finally {
            migrationClient.release();
        }
        await seedPolicy(admin);
        // A table the runtime role may write, standing in for a denial row.
        await admin.query(`CREATE TABLE public.snapshot_probe (note text NOT NULL);
         GRANT SELECT, INSERT ON public.snapshot_probe TO north_star_runtime`);
        const revoke = (revoked) => admin.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = ${revoked ? 'clock_timestamp()' : 'NULL'}
            WHERE tenant_id = $1 AND environment_id = $2
              AND role_id = $3 AND permission_id = $4`, [tenantId, environmentId, roleId, binding.permissionId]);
        // max 1: a page that needed a second connection would hang here.
        const runtime = (0, request_work_meter_js_1.meterPoolStatements)(new pg_1.default.Pool({ ...connection, max: 1, user: 'north_star_runtime' }));
        runtime.on('error', () => undefined);
        const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS);
        const entry = requestEntry(identity, policy);
        /** A page's read decision: reusable within the page's snapshot. */
        const allows = async (view, legalEntityId) => (await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, binding.permissionId, Object.freeze({
            kind: 'semanticQueryPolicyInput',
            ...(legalEntityId ? { input: { legalEntityId } } : {}),
        }))).decision;
        /** An invocation's decision: live per call, never from the snapshot. */
        const invokes = async (view) => (await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, binding.permissionId, Object.freeze({ kind: 'semanticOperationPolicyInput' }))).decision;
        const page = (work) => bounded((0, request_context_js_1.withReadSnapshot)(runtime, work));
        try {
            // One page: the entry's epoch read and three decisions share one
            // snapshot; the live policy check after it is the second transaction.
            const meter = new request_work_meter_js_1.RequestWorkMeter();
            const decisions = await (0, request_work_meter_js_1.runWithRequestWorkMeter)(meter, () => page(() => entry.run({}, async (view) => [
                await allows(view),
                await allows(view),
                await allows(view),
            ])));
            strict_1.default.deepEqual(decisions, ['ALLOW', 'ALLOW', 'ALLOW']);
            // The snapshot's epoch, its one grants read, the live epoch after.
            strict_1.default.deepEqual([meter.counts().transactions, meter.counts().authorization], [2, 3]);
            // The snapshot is read-only REPEATABLE READ under the trusted
            // identity; a transaction of its own is neither.
            const context = await trustedContext(identity);
            const settings = await page(async () => {
                const joined = await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, async (client) => (await client.query(settingsSql)).rows[0]);
                const own = await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => (await client.query(settingsSql)).rows[0]);
                return { joined, own };
            });
            strict_1.default.deepEqual(settings.joined, {
                isolation: 'repeatable read',
                principal: principalId,
                read_only: 'on',
            });
            strict_1.default.deepEqual(settings.own, {
                isolation: 'read committed',
                principal: principalId,
                read_only: 'off',
            });
            // A write sent through the read entry point fails at the database,
            // and the next read still succeeds on a fresh snapshot.
            const afterFailure = await page(async () => {
                await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestRead)(runtime, context, (client) => client.query(`INSERT INTO public.snapshot_probe VALUES ('x')`)), /read-only transaction/u);
                return (0, request_context_js_1.withTrustedRequestRead)(runtime, context, async (client) => (await client.query(settingsSql)).rows[0]);
            });
            strict_1.default.deepEqual(afterFailure, {
                isolation: 'repeatable read',
                principal: principalId,
                read_only: 'on',
            });
            // A write of its own inside a page (a denial row) commits durably,
            // and the page's reads continue on one connection.
            await page(async () => {
                strict_1.default.equal((await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, readProbe)).length, 0);
                await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => client.query(`INSERT INTO public.snapshot_probe VALUES ('denial')`));
                strict_1.default.equal((await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, readProbe)).length, 1);
            });
            strict_1.default.equal((await admin.query(`SELECT note FROM public.snapshot_probe`)).rows
                .length, 1);
            // A joined read may not open a transaction of its own.
            await page(() => strict_1.default.rejects((0, request_context_js_1.withTrustedRequestRead)(runtime, context, () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async () => 1)), request_context_js_1.ReadSnapshotIntegrityError));
            // Another identity never reads under the open snapshot's settings.
            const other = await trustedContext({
                ...identity,
                principalId: otherPrincipalId,
            });
            const principals = await page(async () => [
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf),
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, other, principalOf),
            ]);
            strict_1.default.deepEqual(principals, [principalId, otherPrincipalId]);
            // Revoked mid-page: the frozen snapshot still allows, so the page is
            // discarded and assembled again under the live policy, which denies.
            let attempts = 0;
            const revokedMidPage = await page(() => entry.run({}, async (view) => {
                attempts += 1;
                const before = await allows(view);
                if (attempts === 1)
                    await revoke(true);
                return [before, await allows(view)];
            }));
            strict_1.default.equal(attempts, 2);
            strict_1.default.deepEqual(revokedMidPage, ['DENY', 'DENY']);
            await revoke(false);
            // Changed during both attempts: the page is refused, never sent.
            let flips = 0;
            await strict_1.default.rejects(page(() => entry.run({}, async (view) => {
                const decision = await allows(view);
                flips += 1;
                await revoke(flips % 2 === 1);
                return decision;
            })), request_context_js_1.ReadSnapshotPolicyChangedError);
            strict_1.default.equal(flips, 2);
            await revoke(false);
            // An invocation's decision inside a page is live: a revocation is seen
            // at once, while the page's read decisions keep the snapshot's (and
            // the page itself is then discarded).
            const invoked = [];
            await strict_1.default.rejects(page(() => entry.run({}, async (view) => {
                const read = await allows(view);
                await admin.query(`UPDATE platform.current_policy_roles
                    SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3`, [tenantId, environmentId, roleId]);
                invoked.push(`${read}/${await invokes(view)}`);
            })), request_context_js_1.ReadSnapshotPolicyChangedError);
            strict_1.default.equal(invoked[0], 'ALLOW/DENY');
            // Revoked role, revoked membership: a fresh page's snapshot denies.
            strict_1.default.equal(await page(() => entry.run({}, (view) => allows(view))), 'DENY');
            await admin.query(`UPDATE platform.current_policy_roles SET revoked_at = NULL
            WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3`, [tenantId, environmentId, roleId]);
            await admin.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [tenantId, environmentId, membershipId]);
            strict_1.default.equal(await page(() => entry.run({}, (view) => allows(view))), 'DENY');
            // A membership scoped to one company admits that company only.
            await admin.query(`INSERT INTO platform.current_policy_memberships (
             tenant_id, environment_id, membership_id, principal_id, role_id,
             legal_entity_id
           ) VALUES ($1,$2,$3,$4,$5,$6)`, [
                tenantId,
                environmentId,
                scopedMembershipId,
                principalId,
                roleId,
                legalEntityId,
            ]);
            strict_1.default.deepEqual(await page(() => entry.run({}, async (view) => [
                await allows(view, legalEntityId),
                await allows(view, foreignLegalEntityId),
                await allows(view),
            ])), ['ALLOW', 'DENY', 'DENY']);
            await admin.query(`UPDATE platform.current_policy_memberships SET revoked_at = NULL
            WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [tenantId, environmentId, membershipId]);
            // Outside a page every read is live, as before.
            await entry.run({}, async (view) => {
                strict_1.default.equal(await allows(view), 'ALLOW');
                await revoke(true);
                strict_1.default.equal(await allows(view), 'DENY');
                await revoke(false);
            });
        }
        finally {
            await runtime.end();
        }
    });
});
(0, node_test_1.default)('SPEED-1 security fixes: one scope per page, both scopes of a moved grant, denials after the reads, one connection per request, invocations live', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('read-snapshot-fixes', async ({ connection, pool: admin }) => {
        const migrationClient = await admin.connect();
        try {
            await (0, migrations_js_1.runMigrations)(migrationClient, await (0, migrations_js_1.loadMigrations)(migrations));
        }
        finally {
            migrationClient.release();
        }
        await seedPolicy(admin);
        // A second environment of the tenant, with the same role id.
        await admin.query(`INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1, $2, 'staging')`, [tenantId, otherEnvironmentId]);
        await admin.query(`INSERT INTO platform.current_policy_roles (
           tenant_id, environment_id, role_id, role_key
         ) VALUES ($1,$2,$3,'reader')`, [tenantId, otherEnvironmentId, roleId]);
        await admin.query(`CREATE TABLE public.snapshot_probe (note text NOT NULL);
         GRANT SELECT, INSERT ON public.snapshot_probe TO north_star_runtime`);
        const runtime = (0, request_work_meter_js_1.meterPoolStatements)(new pg_1.default.Pool({ ...connection, max: 2, user: 'north_star_runtime' }));
        runtime.on('error', () => undefined);
        const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS);
        const entry = requestEntry(identity, policy);
        const decide = async (view) => (await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, binding.permissionId, Object.freeze({ kind: 'semanticQueryPolicyInput' }))).decision;
        const page = (work, options) => bounded((0, request_context_js_1.withReadSnapshot)(runtime, work, options));
        const context = await trustedContext(identity);
        try {
            // S4: a page reads one tenant and environment.
            const elsewhere = await trustedContext({
                ...identity,
                environmentId: otherEnvironmentId,
            });
            await strict_1.default.rejects(page(async () => {
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf);
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, elsewhere, principalOf);
            }), request_context_js_1.ReadSnapshotScopeError);
            // S3: moving the membership from this environment to another bumps
            // this environment's epoch too, so the page holding its grants is
            // discarded and assembled again, now denied.
            const epochOf = async (environment) => Number((await admin.query(`SELECT policy_version::text AS v
                   FROM platform.current_policy_epochs
                  WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environment])).rows[0]?.v ?? 0);
            const destinationBefore = await epochOf(otherEnvironmentId);
            let moved = false;
            const afterMove = await page(() => entry.run({}, async (view) => {
                const before = await decide(view);
                if (!moved) {
                    moved = true;
                    await admin.query(`UPDATE platform.current_policy_memberships
                    SET environment_id = $3
                  WHERE tenant_id = $1 AND environment_id = $2
                    AND membership_id = $4`, [tenantId, environmentId, otherEnvironmentId, membershipId]);
                }
                return [before, await decide(view)];
            }));
            strict_1.default.deepEqual(afterMove, ['DENY', 'DENY']);
            // ...and the destination's epoch too: authority arrived there.
            strict_1.default.equal(await epochOf(otherEnvironmentId), destinationBefore + 1);
            await admin.query(`UPDATE platform.current_policy_memberships SET environment_id = $2
            WHERE tenant_id = $1 AND membership_id = $3`, [tenantId, environmentId, membershipId]);
            // Fix read 5 (S3): two opposite moves bump the two scopes' epochs in
            // one canonical order, so neither holds one epoch while waiting for
            // the other's. A third session holds the destination's epoch so the
            // two moves queue: the first (B to A) waits for it, the second (A to
            // B) behind; when it is released, both commit. Bumped OLD first, the
            // first holds B and waits for A, which the second holds: 40P01.
            const [scopeA, scopeB] = [environmentId, otherEnvironmentId].sort();
            strict_1.default.equal(scopeA, environmentId, 'the seeded membership is in A');
            await admin.query(`INSERT INTO platform.current_policy_epochs (
             tenant_id, environment_id, policy_version
           ) VALUES ($1, $2, 1), ($1, $3, 1)
           ON CONFLICT (tenant_id, environment_id) DO NOTHING`, [tenantId, scopeA, scopeB]);
            const otherMembershipId = 'b5000000-0000-4000-8000-0000000000b5';
            await admin.query(`INSERT INTO platform.current_policy_memberships (
             tenant_id, environment_id, membership_id, principal_id, role_id
           ) VALUES ($1, $2, $3, 'b3000000-0000-4000-8000-0000000000b3', $4)`, [tenantId, scopeB, otherMembershipId, roleId]);
            const [holder, first, second] = await Promise.all([
                admin.connect(),
                admin.connect(),
                admin.connect(),
            ]);
            const waiting = async (client) => {
                const pid = (await client.query(`SELECT pg_backend_pid() AS pid`)).rows[0].pid;
                return async () => {
                    for (let attempt = 0; attempt < 400; attempt += 1) {
                        const row = await admin.query(`SELECT wait_event_type AS w FROM pg_stat_activity WHERE pid = $1`, [pid]);
                        if (row.rows[0]?.w === 'Lock')
                            return;
                        await new Promise((resolve) => setTimeout(resolve, 25));
                    }
                    throw new Error(`backend ${String(pid)} never waited`);
                };
            };
            const move = (client, membership, from, to) => client.query(`UPDATE platform.current_policy_memberships SET environment_id = $3
              WHERE tenant_id = $1 AND environment_id = $2
                AND membership_id = $4`, [tenantId, from, to, membership]);
            const firstWaits = await waiting(first);
            const secondWaits = await waiting(second);
            try {
                await holder.query('BEGIN');
                await holder.query(`SELECT 1 FROM platform.current_policy_epochs
              WHERE tenant_id = $1 AND environment_id = $2 FOR UPDATE`, [tenantId, scopeB]);
                await first.query('BEGIN');
                await second.query('BEGIN');
                const firstMove = move(first, otherMembershipId, scopeB, scopeA);
                firstMove.catch(() => undefined);
                await firstWaits();
                const secondMove = move(second, membershipId, scopeA, scopeB);
                secondMove.catch(() => undefined);
                await secondWaits();
                await holder.query('COMMIT');
                const outcome = async (client, statement) => {
                    try {
                        await statement;
                        await client.query('COMMIT');
                        return 'moved';
                    }
                    catch (error) {
                        return String(error.code);
                    }
                };
                strict_1.default.deepEqual([
                    await outcome(first, firstMove),
                    await outcome(second, secondMove),
                ], ['moved', 'moved']);
            }
            finally {
                for (const client of [holder, first, second]) {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            }
            // Back where they were.
            await admin.query(`UPDATE platform.current_policy_memberships SET environment_id = $2
            WHERE tenant_id = $1 AND membership_id = $3`, [tenantId, environmentId, membershipId]);
            await admin.query(`DELETE FROM platform.current_policy_memberships
            WHERE tenant_id = $1 AND membership_id = $2`, [tenantId, otherMembershipId]);
            // ADR-0071 (amended): a task step's snapshot is READ ONLY too, so a
            // write attempted inside it fails; writes go through the live
            // invocation path, outside the snapshot.
            await strict_1.default.rejects(page(() => (0, request_context_js_1.withTrustedRequestRead)(runtime, context, (client) => client.query(`INSERT INTO public.snapshot_probe VALUES ('in snapshot')`)), { retry: false }), (error) => error.code === '25006');
            strict_1.default.equal((await admin.query(`SELECT 1 FROM public.snapshot_probe WHERE note = 'in snapshot'`)).rowCount, 0);
            // retry: false refuses at once.
            let tries = 0;
            await strict_1.default.rejects(page(() => entry.run({}, async (view) => {
                tries += 1;
                await decide(view);
                await admin.query(`UPDATE platform.current_policy_roles SET role_key = role_key
                    WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
            }), { retry: false }), request_context_js_1.ReadSnapshotPolicyChangedError);
            strict_1.default.equal(tries, 1);
            // S8: parallel reads beside a write of its own never need a second
            // connection: two pages, a pool of two, each page's write in parallel
            // with its reads.
            const busy = () => page(() => Promise.all([
                (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf),
                (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => client.query(`INSERT INTO public.snapshot_probe VALUES ('w')`)),
                (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf),
                (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf),
            ]));
            await Promise.all([busy(), busy()]);
            // S1: work outside the snapshot decides live: a reusable decision
            // after a revocation denies, though the page's grants still allow.
            const observed = [];
            await page(() => entry.run({}, async (view) => {
                const read = await decide(view);
                await admin.query(`UPDATE platform.current_policy_permission_grants
                  SET revoked_at = clock_timestamp()
                WHERE tenant_id = $1 AND environment_id = $2
                  AND permission_id = $3`, [tenantId, environmentId, binding.permissionId]);
                observed.push([
                    read,
                    await (0, request_context_js_1.withoutReadSnapshot)(() => decide(view)),
                ]);
            })).catch(() => undefined);
            strict_1.default.deepEqual(observed[0], ['ALLOW', 'DENY']);
            await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
            WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`, [tenantId, environmentId, binding.permissionId]);
            const insideInvoke = [];
            const route = () => Object.freeze({
                operationGateway: {
                    invoke: async () => {
                        insideInvoke.push(await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, async (_c, held) => (held === null ? 'live' : 'snapshot')));
                        return {};
                    },
                },
                policy,
                queryGateway: {},
            });
            const operations = new composed_application_runtime_js_1.ReleaseRoutingOperationGateway(route, policy, new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority());
            await page(async () => {
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf);
                await operations.invoke({ release: { releaseId: 'r' } }, {}, {});
            });
            strict_1.default.deepEqual(insideInvoke, ['live']);
            // S9: a release still loading is awaited outside the snapshot: with
            // one connection left, the loader (another request) gets it.
            let release;
            const loader = new Promise((resolve) => {
                release = resolve;
            }).then(() => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async () => undefined));
            const pending = loader.then(() => Object.freeze({
                operationGateway: {},
                policy,
                queryGateway: { invoke: async () => 'answered' },
            }));
            const queries = new composed_application_runtime_js_1.ReleaseRoutingQueryGateway(() => pending, policy);
            const blocker = await runtime.connect();
            try {
                const answer = page(async () => {
                    await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf);
                    release();
                    return queries.invoke({ release: { releaseId: 'r' } }, {});
                });
                strict_1.default.equal(await answer, 'answered');
            }
            finally {
                blocker.release();
            }
            // Fix read 4: an invocation and a sibling read of one cold release in
            // one page, the invocation first, the release's real route loading it
            // (with a connection of its own) while the page holds the other.
            const coldRoute = (0, composed_application_runtime_js_1.releaseServingRoute)(async () => {
                await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => client.query(`SELECT 1`));
                return 'loaded';
            }, () => Object.freeze({
                operationGateway: {
                    invoke: async () => 'invoked',
                },
                policy,
                queryGateway: { invoke: async () => 'answered' },
            }));
            const coldOperations = new composed_application_runtime_js_1.ReleaseRoutingOperationGateway(coldRoute, policy, new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority());
            const coldQueries = new composed_application_runtime_js_1.ReleaseRoutingQueryGateway(coldRoute, policy);
            const cold = { release: { releaseId: 'cold' } };
            const occupied = await runtime.connect();
            try {
                strict_1.default.deepEqual(await page(async () => {
                    await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, principalOf);
                    return Promise.all([
                        coldOperations.invoke(cold, {}, {}),
                        coldQueries.invoke(cold, {}),
                    ]);
                }), ['invoked', 'answered']);
            }
            finally {
                occupied.release();
            }
            // Fix read 2: the anchor's epoch lock is scope-checked, and a policy
            // change waits behind a transaction holding it.
            await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => client.query(`SELECT platform.lock_current_policy_epoch($1, $2)`, [
                tenantId,
                otherEnvironmentId,
            ])), /trusted session scope/u);
            await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => {
                await client.query("SELECT set_config('north_star.principal_id', '', true)");
                await client.query('SELECT platform.lock_current_policy_epoch($1, $2)', [tenantId, environmentId]);
            }), { code: '42501' }, 'epoch lock requires a principal');
            const epochNow = async () => `northstar.current-policy/${String(await epochOf(environmentId))}`;
            let revoked = false;
            let revocation;
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (client) => {
                await (0, module_runtime_interpreter_js_1.assertScopePolicyCurrent)(client, {
                    context,
                    definition: { queryId: 'northstar.test:query.x' },
                    legalEntityReadScope: { policyVersion: await epochNow() },
                });
                revocation = admin
                    .query(`UPDATE platform.current_policy_roles SET role_key = role_key
                WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId])
                    .then(() => {
                    revoked = true;
                });
                await new Promise((resolve) => setTimeout(resolve, 750));
                // Still waiting: the anchor transaction holds the epoch row.
                strict_1.default.equal(revoked, false);
            });
            await revocation;
            strict_1.default.equal(revoked, true);
            // Module role: a module read runs as the module role, verified the
            // first time each way; a runtime read after it runs as the login role.
            const verified = [];
            const spy = {
                async assume(client, verify) {
                    verified.push(`assume:${String(verify)}`);
                    await module_runtime_interpreter_js_1.MODULE_RUNTIME_READ_ROLE.assume(client, verify);
                },
                async restore(client, verify) {
                    verified.push(`restore:${String(verify)}`);
                    await module_runtime_interpreter_js_1.MODULE_RUNTIME_READ_ROLE.restore(client, verify);
                },
            };
            const whoAmI = async (client) => (await client.query(`SELECT current_user AS who`))
                .rows[0].who;
            const roles = await page(async () => [
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, whoAmI, spy),
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, whoAmI),
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, whoAmI, spy),
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, whoAmI),
            ]);
            strict_1.default.deepEqual(roles, [
                'north_star_module_runtime',
                'north_star_runtime',
                'north_star_module_runtime',
                'north_star_runtime',
            ]);
            strict_1.default.deepEqual(verified, [
                'assume:true',
                'restore:true',
                'assume:false',
                'restore:false',
            ]);
            // A memo lives as long as one snapshot: after a write ends it, the
            // next snapshot loads again.
            let loads = 0;
            await page(async () => {
                const memoised = (client, held) => held.memo('k', async () => {
                    loads += 1;
                    return principalOf(client);
                });
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, memoised);
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, memoised);
                await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async () => undefined);
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, context, memoised);
            });
            strict_1.default.equal(loads, 2);
            // After a failed read the connection returns clean: no role, no identity.
            await page(async () => {
                await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestRead)(runtime, context, (client) => client.query(`SELECT 1/0`)));
            });
            const clean = await runtime.connect();
            try {
                strict_1.default.deepEqual((await clean.query(`SELECT current_user AS who,
                        nullif(current_setting('north_star.principal_id', true), '') AS principal`)).rows[0], { principal: null, who: 'north_star_runtime' });
            }
            finally {
                clean.release();
            }
            // S5: a scoped read's anchor transaction refuses a moved epoch.
            const scoped = (version) => ({
                context,
                definition: { queryId: 'northstar.test:query.x' },
                legalEntityReadScope: { policyVersion: version },
            });
            const current = await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => client.query(`SELECT policy_version::text AS v FROM platform.current_policy_epochs
              WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]));
            const now = `northstar.current-policy/${current.rows[0].v}`;
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => (0, module_runtime_interpreter_js_1.assertScopePolicyCurrent)(client, scoped(now)));
            // A version another policy gateway issued names no epoch here.
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => (0, module_runtime_interpreter_js_1.assertScopePolicyCurrent)(client, scoped('a-test-policy/v1')));
            await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => (0, module_runtime_interpreter_js_1.assertScopePolicyCurrent)(client, scoped('northstar.current-policy/1'))), /MODULE_READ_SCOPE_POLICY_CHANGED|policy changed after this read/u);
        }
        finally {
            await runtime.end();
        }
    });
});
(0, node_test_1.default)('SPEED-1 identical-read keys: release, query, arguments, plans and company scope each separate two reads', () => {
    const base = {
        arguments: { recordId: 'a' },
        definition: { queryId: 'q' },
        filterPlans: [],
        legalEntityReadScope: { legalEntityIds: ['c1'] },
        list: null,
        parameterValues: {},
        view: { release: { contentHash: 'h', releaseId: 'r' } },
    };
    const key = (change) => (0, module_runtime_interpreter_js_1.identicalReadKey)({ ...base, ...change });
    const keys = [
        key({}),
        key({ view: { release: { contentHash: 'h', releaseId: 'r2' } } }),
        key({ view: { release: { contentHash: 'h2', releaseId: 'r' } } }),
        key({ definition: { queryId: 'q2' } }),
        key({ arguments: { recordId: 'b' } }),
        key({ legalEntityReadScope: { legalEntityIds: ['c2'] } }),
        key({ legalEntityReadScope: null }),
        key({ list: { cursor: 'x' } }),
        key({ parameterValues: { p: 1 } }),
    ];
    strict_1.default.equal(new Set(keys).size, keys.length);
    strict_1.default.equal(key({}), keys[0]);
});
const settingsSql = `SELECT current_setting('transaction_isolation') AS isolation,
         current_setting('north_star.principal_id') AS principal,
         current_setting('transaction_read_only') AS read_only`;
const readProbe = async (client) => (await client.query(`SELECT note FROM public.snapshot_probe`)).rows;
const principalOf = async (client) => (await client.query(`SELECT current_setting('north_star.principal_id') AS principal`)).rows[0].principal;
/** A hang (two connections from a pool of one) fails instead of waiting. */
async function bounded(work) {
    let timer;
    try {
        return await Promise.race([
            work,
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    reject(new Error('the page waited for a second connection'));
                }, 20_000);
            }),
        ]);
    }
    finally {
        clearTimeout(timer);
    }
}
async function seedPolicy(admin) {
    await admin.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1, 'read-snapshot')`, [tenantId]);
    await admin.query(`INSERT INTO platform.environments (tenant_id, id, slug)
     VALUES ($1, $2, 'production')`, [tenantId, environmentId]);
    await admin.query(`INSERT INTO platform.current_policy_roles (
       tenant_id, environment_id, role_id, role_key
     ) VALUES ($1,$2,$3,'reader')`, [tenantId, environmentId, roleId]);
    await admin.query(`INSERT INTO platform.current_policy_permission_grants (
       tenant_id, environment_id, role_id, permission_id, resource_id
     ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, binding.permissionId, binding.resourceId]);
    await admin.query(`INSERT INTO platform.current_policy_memberships (
       tenant_id, environment_id, membership_id, principal_id, role_id
     ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, membershipId, principalId, roleId]);
}
function trustedContext(value) {
    return new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => value).enter({});
}
function requestEntry(value, policy) {
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => value), Object.freeze({
        async load() {
            return loadedDefinition(value);
        },
    }), policy);
}
function loadedDefinition(value) {
    const empty = Object.freeze([]);
    const family = request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES;
    return {
        environmentId: value.environmentId,
        pointer: { fence: 1, pointerId: 'b7000000-0000-4000-8000-000000000007' },
        projections: {
            agent: projection(family.agent, 'northstar.agent-discovery-payload/v0-provisional', {
                kind: 'agentDiscoveryPayload',
                operations: empty,
                queries: empty,
                schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
                surfaces: empty,
                toolIds: empty,
            }),
            catalog: projection(family.catalog, 'northstar.semantic-model-payload/v0-provisional', {
                constructs: empty,
                kind: 'semanticModelPayload',
                schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
            }),
            operation: projection(family.operation, 'northstar.operation-catalog-payload/v0-provisional', {
                kind: 'operationCatalogPayload',
                operations: empty,
                schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
            }),
            query: projection(family.query, 'northstar.query-catalog-payload/v0-provisional', {
                kind: 'queryCatalogPayload',
                queries: empty,
                schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
            }),
            surface: projection(family.surface, 'northstar.surface-manifest-payload/v0-provisional', {
                kind: 'surfaceManifestPayload',
                schemaVersion: 'northstar.surface-manifest-payload/v0-provisional',
                surfaces: empty,
            }),
        },
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'b8000000-0000-4000-8000-000000000008',
        },
        tenantId: value.tenantId,
    };
}
function projection(familyId, payloadSchemaVersion, payload) {
    return {
        artifactRoot: 'c'.repeat(64),
        familyId,
        instanceId: `northstar.test:projection.${familyId.split('.').at(-1)}`,
        payload,
        payloadSchemaVersion,
        semanticDigest: 'd'.repeat(64),
    };
}
