"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-169 (estimate 23 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migrations = (0, node_path_1.resolve)('db/migrations');
const tenantId = 'a1000000-0000-4000-8000-000000000001';
const environmentId = 'a2000000-0000-4000-8000-000000000002';
const principalId = 'a3000000-0000-4000-8000-000000000003';
const ungrantedPrincipalId = 'a3000000-0000-4000-8000-000000000004';
const roleId = 'a4000000-0000-4000-8000-000000000004';
const membershipId = 'a5000000-0000-4000-8000-000000000005';
const legalEntityId = 'a6000000-0000-4000-8000-000000000006';
const foreignLegalEntityId = 'a6000000-0000-4000-8000-000000000007';
const binding = current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.find((candidate) => candidate.permissionId === 'northstar.app:permission.goods_receipt_create');
const permissionId = binding.permissionId;
const resourceId = binding.resourceId;
(0, node_test_1.default)('current policy evaluates live grants and scope under the non-admin runtime role', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('current-policy', async ({ connection, pool }) => {
        const migrationClient = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(migrationClient, await (0, migrations_js_1.loadMigrations)(migrations));
        }
        finally {
            migrationClient.release();
        }
        await pool.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1, 'current-policy')`, [tenantId]);
        await pool.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1, $2, 'production')`, [tenantId, environmentId]);
        await pool.query(`INSERT INTO platform.current_policy_roles (
         tenant_id, environment_id, role_id, role_key
       ) VALUES ($1,$2,$3,'reader')`, [tenantId, environmentId, roleId]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants (
         tenant_id, environment_id, role_id, permission_id, resource_id
       ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permissionId, resourceId]);
        await pool.query(`INSERT INTO platform.current_policy_memberships (
         tenant_id, environment_id, membership_id, principal_id, role_id
       ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, membershipId, principalId, roleId]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_runtime',
        });
        runtimePool.on('error', () => undefined);
        try {
            const identity = Object.freeze({
                environmentId,
                principalId,
                tenantId,
            });
            const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS);
            const entry = requestEntry(identity, policy);
            await entry.run({}, async (view) => {
                const admitted = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, permissionId, Object.freeze({}));
                strict_1.default.equal(admitted.decision, 'ALLOW');
                const unknown = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, 'northstar.test:permission.unknown', Object.freeze({}));
                strict_1.default.equal(unknown.decision, 'DENY');
                await pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2
              AND role_id = $3 AND permission_id = $4`, [tenantId, environmentId, roleId, permissionId]);
                const revoked = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, permissionId, Object.freeze({}));
                strict_1.default.equal(revoked.decision, 'DENY');
                strict_1.default.notEqual(revoked.policyVersion, admitted.policyVersion);
                await pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = NULL
            WHERE tenant_id = $1 AND environment_id = $2
              AND role_id = $3 AND permission_id = $4`, [tenantId, environmentId, roleId, permissionId]);
                await pool.query(`UPDATE platform.current_policy_memberships
              SET legal_entity_id = $4
            WHERE tenant_id = $1 AND environment_id = $2
              AND membership_id = $3`, [tenantId, environmentId, membershipId, legalEntityId]);
                strict_1.default.equal((await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, permissionId, Object.freeze({ legalEntityId }))).decision, 'ALLOW');
                for (const decisionInput of [
                    Object.freeze({}),
                    Object.freeze({ legalEntityId: foreignLegalEntityId }),
                    Object.freeze({ legalEntityId: 'not-a-uuid' }),
                ]) {
                    strict_1.default.equal((await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, permissionId, decisionInput)).decision, 'DENY');
                }
            });
            const ungrantedPolicy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS);
            await requestEntry({ environmentId, principalId: ungrantedPrincipalId, tenantId }, ungrantedPolicy).run({}, async (view) => {
                strict_1.default.equal((await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(ungrantedPolicy, view, permissionId, Object.freeze({}))).decision, 'DENY');
            });
            const trusted = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => identity).enter({});
            const directlyVisible = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, trusted, (client) => client.query(`SELECT principal_id::text AS principal_id
               FROM platform.current_policy_memberships`));
            strict_1.default.deepEqual(directlyVisible.rows, [{ principal_id: principalId }]);
            const otherRoleId = 'a4000000-0000-4000-8000-000000000005';
            const otherMembershipId = 'a5000000-0000-4000-8000-000000000006';
            const nonMemberRoleId = 'a4000000-0000-4000-8000-000000000006';
            await pool.query(`INSERT INTO platform.current_policy_roles
             (tenant_id, environment_id, role_id, role_key)
           VALUES ($1,$2,$3,'non-member')`, [tenantId, environmentId, nonMemberRoleId]);
            await pool.query(`INSERT INTO platform.current_policy_roles
             (tenant_id, environment_id, role_id, role_key)
           VALUES ($1,$2,$3,'other-reader')`, [tenantId, environmentId, otherRoleId]);
            const otherEnvironmentId = 'a2000000-0000-4000-8000-000000000003';
            await pool.query(`INSERT INTO platform.environments (tenant_id, id, slug)
           VALUES ($1,$2,'other-environment')`, [tenantId, otherEnvironmentId]);
            await pool.query(`INSERT INTO platform.current_policy_roles
             (tenant_id, environment_id, role_id, role_key)
           VALUES ($1,$2,$3,'elsewhere')`, [tenantId, otherEnvironmentId, otherRoleId]);
            const directory = (context) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => (await client.query('SELECT * FROM platform.customization_permission_roles()')).rows);
            strict_1.default.deepEqual(await directory(trusted), []);
            await pool.query(`INSERT INTO platform.current_policy_memberships
             (tenant_id, environment_id, membership_id, principal_id, role_id)
           VALUES ($1,$2,$3,$4,$5)`, [
                tenantId,
                environmentId,
                otherMembershipId,
                principalId,
                otherRoleId,
            ]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants
             (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1,$2,$3,'northstar.runtime:permission.customize_author',
                   'northstar.runtime:customization.application')`, [tenantId, environmentId, otherRoleId]);
            strict_1.default.deepEqual(await directory(trusted), [
                { role_key: 'non-member', label: 'Non Member' },
                { role_key: 'other-reader', label: 'Other Reader' },
                { role_key: 'reader', label: 'Reader' },
            ], 'the directory only returns roles from the caller’s environment');
            strict_1.default.deepEqual(await directory(await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                ...identity,
                principalId: ungrantedPrincipalId,
            })).enter({})), []);
            strict_1.default.deepEqual(await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, trusted, async (client) => (await client.query('SELECT role_key FROM platform.current_policy_roles ORDER BY role_key')).rows), [{ role_key: 'other-reader' }, { role_key: 'reader' }]);
            const operationId = 'northstar.app:operation.goods_receipt_create';
            const narrowed = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS, [
                {
                    operationId,
                    permissionId,
                    excludedRoleKeys: ['reader'],
                    tier: 'o0',
                    lifecycle: 'active',
                    precondition: {},
                    confirmation: 'none',
                    readBackQueryId: 'northstar.app:query.goods_receipt_get',
                    effect: {
                        kind: 'createRecordEffect',
                        schemaVersion: 'v6',
                        entity: {
                            kind: 'entityReference',
                            schemaVersion: 'v6',
                            targetId: 'northstar.app:entity.goods_receipt',
                        },
                    },
                },
            ]);
            await requestEntry(identity, narrowed).run({}, async (view) => {
                const decide = (input) => (0, request_runtime_view_js_1.authorizeCurrentPolicy)(narrowed, view, permissionId, input);
                const decisionInput = { operationId, legalEntityId };
                strict_1.default.equal((await decide(decisionInput)).decision, 'DENY');
                await pool.query(`INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, otherRoleId, permissionId, resourceId]);
                strict_1.default.equal((await decide(decisionInput)).decision, 'ALLOW');
                strict_1.default.equal((await decide({ legalEntityId })).decision, 'DENY');
                strict_1.default.equal((await decide({
                    legalEntityId,
                    operationId: 'northstar.app:operation.unknown',
                })).decision, 'DENY');
            });
        }
        finally {
            await runtimePool.end();
        }
    });
});
(0, node_test_1.default)("BATCH-249G: the decisions before an invocation's door share one live read taken after it began, outside any page snapshot; after the door and in the next invocation the grants are read again", async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('current-policy-invocation-read', async ({ connection, pool }) => {
        const migrationClient = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(migrationClient, await (0, migrations_js_1.loadMigrations)(migrations));
        }
        finally {
            migrationClient.release();
        }
        await pool.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1, 'current-policy')`, [tenantId]);
        await pool.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1, $2, 'production')`, [tenantId, environmentId]);
        await pool.query(`INSERT INTO platform.current_policy_roles (
         tenant_id, environment_id, role_id, role_key
       ) VALUES ($1,$2,$3,'reader')`, [tenantId, environmentId, roleId]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants (
         tenant_id, environment_id, role_id, permission_id, resource_id
       ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permissionId, resourceId]);
        await pool.query(`INSERT INTO platform.current_policy_memberships (
         tenant_id, environment_id, membership_id, principal_id, role_id
       ) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, membershipId, principalId, roleId]);
        const grant = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = ${revoked ? 'clock_timestamp()' : 'NULL'}
            WHERE tenant_id = $1 AND environment_id = $2
              AND role_id = $3 AND permission_id = $4`, [tenantId, environmentId, roleId, permissionId]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_runtime',
        });
        runtimePool.on('error', () => undefined);
        // Count the transactions the runtime pool opens.
        let transactions = 0;
        runtimePool.on('connect', (client) => {
            const query = client.query.bind(client);
            client.query = (...args) => {
                if (typeof args[0] === 'string' && /^\s*BEGIN\b/iu.test(args[0]))
                    transactions += 1;
                return query(...args);
            };
        });
        try {
            const identity = Object.freeze({
                environmentId,
                principalId,
                tenantId,
            });
            const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS);
            await requestEntry(identity, policy).run({}, async (view) => {
                const decide = (read, input = Object.freeze({})) => (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, view, permissionId, input, read);
                // Ordered so each check runs before anything that could hide the
                // next one's failure (a closed read, a restored grant).
                // A withdrawal before the invocation began: refused, as today.
                await grant(true);
                await (0, request_runtime_view_js_1.withInvocationDecisionRead)(view, async (read) => {
                    strict_1.default.equal((await decide(read)).decision, 'DENY', 'a withdrawn grant was read as live');
                });
                // Each invocation reads again: nothing is carried to the next.
                const carried = "the next invocation was answered from the previous one's read";
                await grant(false);
                await (0, request_runtime_view_js_1.withInvocationDecisionRead)(view, async (read) => {
                    strict_1.default.equal((await decide(read)).decision, 'ALLOW', carried);
                });
                await grant(true);
                await (0, request_runtime_view_js_1.withInvocationDecisionRead)(view, async (read) => {
                    strict_1.default.equal((await decide(read)).decision, 'DENY', carried);
                });
                // A decision outside any invocation: today's per-decision read.
                await grant(false);
                const single = await decide();
                strict_1.default.equal(single.decision, 'ALLOW');
                // Before the door: one read for every decision, taken at the first.
                let afterDoor;
                let before = [];
                const opened = transactions;
                await (0, request_runtime_view_js_1.withInvocationDecisionRead)(view, async (read) => {
                    before = [
                        await decide(read),
                        await decide(read),
                        await decide(read),
                    ];
                    strict_1.default.equal(transactions - opened, 1, 'one read before the door');
                    await grant(true);
                    before.push(await decide(read));
                    read.door();
                    afterDoor = await decide(read);
                });
                strict_1.default.deepEqual(before.map((decision) => decision.decision), ['ALLOW', 'ALLOW', 'ALLOW', 'ALLOW']);
                strict_1.default.deepEqual([...new Set(before.map((decision) => decision.policyVersion))], [single.policyVersion], 'the decisions of one read carry the one policy version a single decision reports at that epoch');
                strict_1.default.equal(afterDoor?.decision, 'DENY', 'a decision after the door was answered from the read before it');
                strict_1.default.notEqual(afterDoor.policyVersion, before[0].policyVersion);
                // Inside a page's read snapshot, an invocation's read is live: a
                // grant the snapshot still shows, withdrawn since, is refused.
                await grant(false);
                let inSnapshot;
                await (0, request_context_js_1.withReadSnapshot)(runtimePool, async () => {
                    const shown = await decide(undefined, Object.freeze({ kind: 'registeredSemanticQueryPolicyInput' }));
                    strict_1.default.equal(shown.decision, 'ALLOW');
                    await grant(true);
                    await (0, request_runtime_view_js_1.withInvocationDecisionRead)(view, async (read) => {
                        inSnapshot = await decide(read);
                    });
                }, { retry: false }).catch((error) => {
                    // The page itself is discarded: the epoch moved under it.
                    strict_1.default.match(String(error), /policy/iu);
                });
                strict_1.default.equal(inSnapshot?.decision, 'DENY', "an invocation's decision was served from the page snapshot");
                // BATCH-281: the lines of a document are read in one snapshot of the
                // invocation. A right withdrawn between two lines counts for all.
                await grant(false);
                const lines = [];
                await (0, request_context_js_1.withManyReads)(runtimePool, async () => {
                    lines.length = 0;
                    for (const line of ['first', 'second']) {
                        const shown = await decide(undefined, Object.freeze({ kind: 'registeredSemanticQueryPolicyInput' }));
                        lines.push(`${line} ${shown.decision}`);
                        if (line === 'first')
                            await grant(true);
                    }
                });
                strict_1.default.deepEqual(lines, ['first DENY', 'second DENY'], 'a line was read by a right withdrawn meanwhile');
            });
        }
        finally {
            await runtimePool.end();
        }
    });
});
function requestEntry(identity, policy) {
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => identity), Object.freeze({
        async load() {
            return loadedDefinition(identity);
        },
    }), policy);
}
function loadedDefinition(identity) {
    const empty = Object.freeze([]);
    return {
        environmentId: identity.environmentId,
        pointer: {
            fence: 1,
            pointerId: 'a7000000-0000-4000-8000-000000000007',
        },
        projections: {
            agent: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, 'northstar.agent-discovery-payload/v0-provisional', {
                kind: 'agentDiscoveryPayload',
                operations: empty,
                queries: empty,
                schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
                surfaces: empty,
                toolIds: empty,
            }),
            catalog: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, 'northstar.semantic-model-payload/v0-provisional', {
                constructs: empty,
                kind: 'semanticModelPayload',
                schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
            }),
            operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, 'northstar.operation-catalog-payload/v0-provisional', {
                kind: 'operationCatalogPayload',
                operations: empty,
                schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
            }),
            query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, 'northstar.query-catalog-payload/v0-provisional', {
                kind: 'queryCatalogPayload',
                queries: empty,
                schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
            }),
            surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, 'northstar.surface-manifest-payload/v0-provisional', {
                kind: 'surfaceManifestPayload',
                schemaVersion: 'northstar.surface-manifest-payload/v0-provisional',
                surfaces: empty,
            }),
        },
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'a8000000-0000-4000-8000-000000000008',
        },
        tenantId: identity.tenantId,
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
