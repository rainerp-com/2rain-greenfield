"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-163 (estimate 19 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_trust_service_js_1 = require("../../packages/postgres-provider/src/trust/postgres-trust-service.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const contracts_js_1 = require("../../packages/platform-runtime/src/trust/contracts.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('custody event storage', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('custody-events', async ({ connection, pool }) => {
        const admin = await pool.connect();
        const issuer = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_approval_issuer',
        });
        const runtime = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
        });
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            const tenantId = (0, node_crypto_1.randomUUID)(), environmentId = (0, node_crypto_1.randomUUID)(), principalId = (0, node_crypto_1.randomUUID)();
            const company = (0, node_crypto_1.randomUUID)(), releaseId = (0, node_crypto_1.randomUUID)(), revision = (0, node_crypto_1.randomUUID)();
            const releaseContentHash = 'a'.repeat(64);
            await admin.query("INSERT INTO platform.tenants(id,slug) VALUES ($1,'custody')", [tenantId]);
            await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'custody')", [tenantId, environmentId]);
            await admin.query(`INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
        canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
        VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`, [tenantId, revision, principalId]);
            await admin.query(`INSERT INTO platform.release_artifact_blobs VALUES($1,'releaseManifest','fixture',
        'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`, [releaseContentHash]);
            await admin.query(`INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
        compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
        VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',$5,repeat('b',64),gen_random_uuid(),$6)`, [
                tenantId,
                environmentId,
                releaseId,
                revision,
                releaseContentHash,
                principalId,
            ]);
            const { pointer_id: pointerId, fence } = (await admin.query(`UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1
        WHERE tenant_id=$1 AND environment_id=$2 RETURNING pointer_id, fence`, [tenantId, environmentId, releaseId])).rows[0];
            // The approved physical mapping is a chunk of the release. The test's
            // projection tables expose changes independently of the custody journal.
            const chunk = JSON.stringify({
                entities: ['position', 'event'].map((name) => ({
                    entityId: 'example.office:entity.' + name,
                    physicalTableName: 'test_' + name,
                    confirmedFact: true,
                })),
            });
            const chunkHash = (0, node_crypto_1.createHash)('sha256').update(chunk).digest('hex'), manifest = 'e'.repeat(64);
            await admin.query(`INSERT INTO platform.release_artifact_blobs VALUES ($1,'projectionChunk','fixture','application/vnd.northstar.canonical+json',
          convert_to($2::text,'UTF8'),octet_length($2::text)), ($3,'projectionManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`, [chunkHash, chunk, manifest]);
            await admin.query(`INSERT INTO platform.tenant_release_artifact_links VALUES ($1,$2,$3,$4,'projectionChunk'),($1,$2,$3,$5,'projectionManifest')`, [tenantId, environmentId, releaseId, chunkHash, manifest]);
            await admin.query(`INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,projection_family_id,projection_manifest_hash)
          VALUES ($1,$2,$3,'storage','northstar.compiler:projection-family.storage-target',$4)`, [tenantId, environmentId, releaseId, manifest]);
            await admin.query(`INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
          VALUES ($1,$2,$3,'storage','payload',$4)`, [tenantId, environmentId, releaseId, chunkHash]);
            await admin.query(`CREATE TABLE north_star_module.test_position (tenant_id uuid,environment_id uuid,legal_entity_id uuid,
          record_id uuid PRIMARY KEY, archived_at timestamptz, direction text)`);
            await admin.query(`CREATE TABLE north_star_module.test_event (tenant_id uuid,environment_id uuid,legal_entity_id uuid,
          record_id uuid PRIMARY KEY, lot uuid, parent uuid, delta integer)`);
            await admin.query(`CREATE TABLE north_star_module.test_source (tenant_id uuid,environment_id uuid,legal_entity_id uuid,
          record_id uuid PRIMARY KEY,revision bigint DEFAULT 1,archived_at timestamptz)`);
            for (const table of ['test_position', 'test_event']) {
                await admin.query(`CREATE TRIGGER confirmed_fact_insert BEFORE INSERT ON north_star_module.${table}
            FOR EACH ROW EXECUTE FUNCTION north_star_internal.verify_confirmed_fact()`);
            }
            const role = (0, node_crypto_1.randomUUID)();
            const grant = 'example.office:permission.write', resource = 'example.office:entity.line';
            await admin.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'clerk')", [tenantId, environmentId, role]);
            await admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,$3,$4,$5)', [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), principalId, role]);
            await admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenantId, environmentId, role, grant, resource]);
            const grantRead = 'example.office:permission.position', eventRead = 'example.office:permission.event';
            await admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5),($1,$2,$3,$6,$7)', [
                tenantId,
                environmentId,
                role,
                grantRead,
                'example.office:entity.position',
                eventRead,
                'example.office:entity.event',
            ]);
            const epoch = (await admin.query(`SELECT policy_version::text AS version FROM platform.current_policy_epochs
        WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0]?.version ?? '0';
            const policyVersion = 'northstar.current-policy/' + epoch;
            const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({ tenantId, environmentId, principalId })).enter({});
            const actor = await new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
                async resolve() {
                    return {
                        approvingHumanId: null,
                        delegation: null,
                        executionPrincipal: { kind: 'HUMAN', principalId },
                        initiatingHumanId: null,
                        subject: null,
                    };
                },
            }).issue(context);
            const trust = new postgres_trust_service_js_1.PostgresTrustService(runtime);
            const holderId = (0, node_crypto_1.randomUUID)(), obligorId = (0, node_crypto_1.randomUUID)(), kindId = (0, node_crypto_1.randomUUID)();
            const post = async (action, quantity, lotId, options = {}) => {
                const grant = (0, node_crypto_1.randomUUID)(), idempotencyKey = (0, node_crypto_1.randomUUID)(), sourceId = (0, node_crypto_1.randomUUID)();
                const actionId = 'example.office:operation.' + action;
                const date = options.date ?? (action === 'issue' ? '2026-11-01' : '2026-11-02');
                const owner = options.company ?? company;
                const lineId = options.lineId ?? (0, node_crypto_1.randomUUID)();
                await admin.query('INSERT INTO north_star_module.test_source (tenant_id,environment_id,legal_entity_id,record_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [tenantId, environmentId, owner, lineId]);
                const effect = {
                    eventType: 'example.office:entity.event',
                    writePermission: 'example.office:permission.write',
                    outputReads: [
                        {
                            permission: grantRead,
                            resource: 'example.office:entity.position',
                        },
                        {
                            permission: options.historyPermission ?? eventRead,
                            resource: 'example.office:entity.event',
                        },
                    ],
                    reads: [
                        {
                            table: 'test_source',
                            id: lineId,
                            revision: 1,
                            order: 1,
                            owned: true,
                            permission: options.readPermission ?? 'example.office:permission.write',
                            resource,
                        },
                    ],
                    projection: {
                        position: {
                            table: 'test_position',
                            cells: { direction: options.direction ?? 'out' },
                        },
                        event: {
                            table: 'test_event',
                            cells: { delta: action === 'issue' ? quantity : -quantity },
                            positionColumn: 'parent',
                            lotColumn: 'lot',
                        },
                    },
                    positionType: 'example.office:entity.position',
                    partyType: 'example.office:entity.account',
                    holderId,
                    obligorId,
                    kindType: 'example.office:entity.article',
                    kindId,
                    countUnit: 'each',
                    direction: options.direction ?? 'out',
                    sourceType: 'example.office:entity.order',
                    sourceId,
                    lineType: 'example.office:entity.line',
                    lineId,
                    action,
                    quantity,
                    lotId,
                    effectiveAt: {
                        schemaVersion: 'northstar.date-time-value/v1',
                        instant: date + 'T08:00:00.000Z',
                        civil: date + 'T08:00:00.000',
                        zone: 'UTC',
                        zoneSource: { kind: 'perRecordIana' },
                        offsetSeconds: 0,
                        tzdbVersion: '2026a',
                    },
                    maximumLines: options.cap ?? 100,
                    ...(action === 'forfeit' ? { reason: 'Loss confirmed' } : {}),
                };
                const inputDigest = (0, node_crypto_1.createHash)('sha256')
                    .update(JSON.stringify(effect))
                    .digest('hex');
                await issuer.query('SELECT platform.custody_attest($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [
                    grant,
                    tenantId,
                    environmentId,
                    owner,
                    principalId,
                    releaseId,
                    fence,
                    policyVersion,
                    actionId,
                    idempotencyKey,
                    inputDigest,
                    'UI',
                    effect,
                ]);
                return (await trust.executeIdempotentAcceptedMutation(context, actor, {
                    actionId,
                    idempotencyKey,
                    inputDigest,
                    pointerId,
                    fence: Number(fence),
                    releaseContentHash,
                    releaseId,
                }, async (client) => {
                    const row = (await client.query('SELECT * FROM platform.custody_append($1,$2,$3,$4,$5)', [
                        grant,
                        owner,
                        idempotencyKey,
                        inputDigest,
                        effect,
                    ])).rows[0];
                    return {
                        mutationResult: row,
                        command: {
                            actionId,
                            releaseId,
                            releaseContentHash,
                            correlationId: (0, node_crypto_1.randomUUID)(),
                            causationId: null,
                            channel: 'UI',
                            invocationId: options.skipReceipt
                                ? (0, node_crypto_1.randomUUID)()
                                : row.invocation_id,
                            metadata: {},
                            policy: {
                                schemaVersion: contracts_js_1.POLICY_DECISION_EVIDENCE_VERSION,
                                decision: 'ALLOW',
                                policyVersion,
                                evaluatorVersion: 'fixture/v1',
                                relevantInputs: {},
                            },
                            change: {
                                recordType: effect.sourceType,
                                recordId: sourceId,
                                changeDocumentId: (0, node_crypto_1.randomUUID)(),
                                revision: 1,
                                changes: [
                                    {
                                        classification: 'INTERNAL',
                                        fieldId: 'quantity',
                                        oldState: { state: 'ABSENT' },
                                        newState: { state: 'VALUE', value: quantity },
                                    },
                                ],
                            },
                            event: {
                                eventId: (0, node_crypto_1.randomUUID)(),
                                eventType: 'example.office:event.custody',
                                eventSchemaVersion: 'example.office:v1',
                                payload: {},
                            },
                            outbox: { outboxId: (0, node_crypto_1.randomUUID)(), deduplicationKey: grant },
                        },
                    };
                })).mutationResult;
            };
            await t.test('three issued and two returned retain two dated facts and one unit', async () => {
                const a = await post('issue', 3);
                await post('return', 2, a.event_id);
                const b = await post('issue', 3, undefined, { direction: 'in' });
                strict_1.default.notEqual(b.position_id, a.position_id);
                const history = (await admin.query(`SELECT principal_id,action,quantity,effective_at->>'instant' AS instant,
          sum(CASE WHEN action='issue' THEN quantity ELSE -quantity END) OVER (ORDER BY (effective_at->>'instant')::timestamptz)::int AS balance
          FROM platform.custody_events WHERE position_id=$1 ORDER BY instant`, [a.position_id])).rows;
                strict_1.default.deepEqual(history, [
                    {
                        principal_id: principalId,
                        action: 'issue',
                        quantity: 3,
                        instant: '2026-11-01T08:00:00.000Z',
                        balance: 3,
                    },
                    {
                        principal_id: principalId,
                        action: 'return',
                        quantity: 2,
                        instant: '2026-11-02T08:00:00.000Z',
                        balance: 1,
                    },
                ]);
            });
            await t.test('a return and forfeit compete for the last unit', async () => {
                const { event_id } = await post('issue', 1);
                const race = await Promise.allSettled([
                    post('return', 1, event_id),
                    post('forfeit', 1, event_id),
                ]);
                strict_1.default.equal(race.filter((r) => r.status === 'fulfilled').length, 1, 'two operations retired the same unit');
                strict_1.default.match(String(race.find((r) => r.status === 'rejected')?.reason), /custody\.exceedsIssue/u);
            });
            await t.test('a foreign lot and a missing lot have identical refusals', async () => {
                await strict_1.default.rejects(post('issue', 1, undefined, {
                    historyPermission: 'example.office:permission.hidden',
                }), { message: 'custody.unavailable' }, 'issue requires the complete history read');
                const other = await post('issue', 1, undefined, {
                    company: (0, node_crypto_1.randomUUID)(),
                });
                const local = await post('issue', 1);
                await strict_1.default.rejects(post('return', 1, local.event_id, {
                    readPermission: 'example.office:permission.hidden',
                }), { message: 'custody.unavailable' }, 'an unreadable operand was distinguishable from an unknown lot');
                for (const id of [other.event_id, (0, node_crypto_1.randomUUID)()]) {
                    await strict_1.default.rejects(post('return', 1, id), { message: 'custody.unavailable' }, 'a foreign lot was distinguishable from an unknown lot');
                }
            });
            await t.test('event rows refuse mutation and require their own consumed grant and receipt', async () => {
                const a = await post('issue', 1);
                await strict_1.default.rejects(admin.query('INSERT INTO north_star_module.test_event(record_id,tenant_id,environment_id,legal_entity_id,delta) VALUES($1,$2,$3,$4,5)', [(0, node_crypto_1.randomUUID)(), tenantId, environmentId, company]), /custody\.unverifiedProjection/u, 'a fact was visible without a consumed grant');
                await strict_1.default.rejects(admin.query('UPDATE platform.custody_events SET quantity=5 WHERE event_id=$1', [a.event_id]), /custody\.immutable/u, 'a recorded event was editable');
                await strict_1.default.rejects(post('issue', 1, undefined, { skipReceipt: true }), /custody\.unverified/u, 'an event committed without its receipt');
                await strict_1.default.rejects(runtime.query('INSERT INTO platform.custody_events DEFAULT VALUES'), { code: '42501' });
                await strict_1.default.rejects(admin.query('TRUNCATE platform.custody_events'), /custody\.immutable/u);
            });
            await t.test('a full page reserves closing capacity for each lot', async () => {
                const first = await post('issue', 2, undefined, { cap: 3 });
                const next = await post('issue', 1, undefined, { cap: 3 });
                strict_1.default.notEqual(first.position_id, next.position_id);
                await strict_1.default.rejects(post('return', 1, first.event_id, { cap: 3, date: '2026-10-01' }), /custody\.beforeIssue/u);
                strict_1.default.equal((await post('return', 1, first.event_id, { cap: 3 })).position_id, first.position_id);
                strict_1.default.equal((await post('forfeit', 1, first.event_id, { cap: 3 }))
                    .position_id, first.position_id);
            });
        }
        finally {
            admin.release();
            await Promise.all([issuer.end(), runtime.end()]);
        }
    });
});
