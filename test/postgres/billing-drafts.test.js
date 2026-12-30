"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial-2
/**
 * BILLING-1 s3b on PostgreSQL: a tenant-built agreement billed weekly in
 * advance has its charges drafted as lines of a tenant-declared receivable
 * fee note by Generate charges, through the installed gateways and the
 * document core. A re-run adds nothing, a source edit fences the draft until
 * it is refreshed, issue numbers it, and a void bills the period again. Each
 * assertion message names the silent harm its removal would let through
 * (rule 8; test/evidence/BILLING-1-s3b.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const NS = 'northstar.app:';
const DAY = 86_400_000;
const outcome = (promise) => promise.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
/**
 * One instant for every dated value of this file. Two reads of the clock a
 * second apart can straddle a minute, and a 2-day interval that gains a
 * minute bills a third day; the test must not depend on when it runs.
 */
const TEST_NOW = Date.now();
/** A logical date-time `days` from the test's instant, to the minute, in the plan's zone. */
function civil(days) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: role_binding_fixture_js_1.ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(new Date(TEST_NOW + days * DAY))
        .map((p) => [p.type, p.value]));
    return {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`,
        zone: role_binding_fixture_js_1.ZONE,
    };
}
const plan = billing_js_1.BillingPlanSchema.parse((0, billing_drafts_fixture_js_1.billingDraftsAuthored)().authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN));
(0, node_test_1.default)('BILLING-1 s3b: an agreement billed weekly in advance is drafted, fenced, refreshed, issued and voided', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-drafts', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'billing-drafts';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, billing_drafts_fixture_js_1.billingDraftsApplication)(),
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
                WHERE tn.slug = $1`, [tenantSlug])).rows[0];
            const storage = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                   AND blob.artifact_kind = 'projectionChunk'
                WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenant, environment])).rows[0].plan;
            const physical = (entityId) => {
                const entity = storage.entities.find((e) => e.entityId === entityId);
                return {
                    table: `north_star_module.${(0, pg_1.escapeIdentifier)(entity.physicalTableName)}`,
                    column: (fieldId) => (0, pg_1.escapeIdentifier)(entity.columns.find((c) => c.canonicalFieldId === fieldId)
                        .physicalName),
                    relation: (relationId) => (0, pg_1.escapeIdentifier)(storage.relations.find((r) => r.relationId === relationId)
                        .relationColumn.physicalName),
                    company: (0, pg_1.escapeIdentifier)(entity.legalEntity.column),
                };
            };
            const notes = physical(open_item_fixture_js_1.NOTE), lines = physical(open_item_fixture_js_1.NOTE_LINES);
            /** Every live fee note line: its note, amount and note company. */
            const drafted = async (party) => (await pool.query(`SELECT l.${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)}::text AS note,
                        l.${lines.column((0, open_item_fixture_js_1.line)('amount'))}::text AS amount,
                        n.${notes.company}::text AS company,
                        n.${notes.column((0, open_item_fixture_js_1.note)('number'))} AS number
                   FROM ${lines.table} l JOIN ${notes.table} n
                     ON (n.tenant_id, n.environment_id, n.record_id) = (l.tenant_id, l.environment_id, l.${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)})
                  WHERE (l.tenant_id, l.environment_id) = ($1,$2) AND l.archived_at IS NULL
                    AND n.${notes.relation(open_item_fixture_js_1.NOTE_ACCOUNT)} = $3
                  ORDER BY l.${lines.column((0, open_item_fixture_js_1.line)('amount'))}`, [tenant, environment, party])).rows;
            const noteRevision = async (noteId) => Number((await pool.query(`SELECT revision::text FROM ${notes.table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, noteId])).rows[0].revision);
            const liveLines = async (noteId) => (await pool.query(`SELECT record_id::text AS "recordId", revision::int AS revision FROM ${lines.table}
                  WHERE (tenant_id, environment_id) = ($1,$2) AND ${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)} = $3
                    AND archived_at IS NULL`, [tenant, environment, noteId])).rows;
            const issue = async (noteId, total) => outcome(world.invoke('custom_fee_note_action_issue', {
                recordId: noteId,
                expectedRevision: await noteRevision(noteId),
                arguments: {
                    total,
                    lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(await liveLines(noteId)),
                },
            }));
            const voidNote = async (noteId) => outcome(world.invoke('custom_fee_note_action_void', {
                recordId: noteId,
                expectedRevision: await noteRevision(noteId),
                arguments: {},
            }));
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const account = async (name) => succeeded(await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [`${NS}field.custom_account_name`]: name },
            })).recordId;
            const harbour = await account('Harbour Clinic');
            const agreement = async (options) => succeeded(await world.invoke('custom_agreement_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: options.company ?? agent_world_js_1.COMPANY,
                values: {
                    [(0, role_binding_fixture_js_1.field)('agreement_name')]: 'Hire',
                    [(0, role_binding_fixture_js_1.field)('agreement_currency')]: 'CAD',
                    [(0, role_binding_fixture_js_1.field)('agreement_customer_code')]: 'UNUSED',
                    [role_binding_fixture_js_1.STARTS]: civil(-3),
                    ...(options.end && { [role_binding_fixture_js_1.ENDS]: options.end }),
                    ...(options.proposal !== undefined && {
                        [(0, role_binding_fixture_js_1.field)('agreement_billing_proposal')]: JSON.stringify(options.proposal),
                    }),
                },
                relations: { [role_binding_fixture_js_1.CUSTOMER]: options.customer ?? harbour },
            }));
            const current = async (recordId) => Number((await pool.query(`SELECT revision::text FROM ${physical(`${NS}entity.custom_agreement`).table}
                    WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId])).rows[0].revision);
            const generate = async (recordId) => outcome(world.invoke('custom_agreement_billing_generate', {
                recordId,
                expectedRevision: await current(recordId),
            }));
            // CAD 30 a day in company A.
            succeeded(await world.invoke('custom_agreement_billing_publish', await (async () => {
                const record = await agreement({
                    proposal: {
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        version: 'a',
                        currency: 'CAD',
                        selector: { kind: 'base' },
                        planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        values: { daily: '30' },
                    },
                });
                return {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                };
            })()));
            /** One customer and one agreement per scenario, so each stands alone. */
            const service = async (name) => {
                const customer = await account(name);
                const hire = await agreement({ customer });
                return { customer, hire, lines: () => drafted(customer) };
            };
            /** Drafted, then issued at 210.00: the week opened three days ago. */
            const issuedWeek = async (name) => {
                const s = await service(name);
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                const [draft] = await s.lines();
                strict_1.default.equal(await issue(draft.note, '210'), 'succeeded');
                return { ...s, note: draft.note };
            };
            await t.test('Generate drafts the opened week once, and a re-run adds nothing', async () => {
                const s = await service('Once Rentals');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.deepEqual((await s.lines()).map((l) => [l.amount, l.company, l.number]), [['210.00', agent_world_js_1.COMPANY, null]], 'the opened week must be drafted once, unnumbered, in the stored company');
                // A re-run under a fresh request key: nothing is added.
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['210.00'], 'a re-run must never draft a covered period twice (double billing)');
            });
            await t.test('a source edit fences the draft until Generate refreshes it', async () => {
                const s = await service('Fence Hire');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                const [draft] = await s.lines();
                // The agreed end is set to yesterday: the agreement's revision moves.
                succeeded(await world.invoke('custom_agreement_update', {
                    recordId: s.hire.recordId,
                    expectedRevision: await current(s.hire.recordId),
                    patch: { [role_binding_fixture_js_1.ENDS]: civil(-1) },
                }));
                strict_1.default.match(await issue(draft.note, '210'), /openItem\.lineSourceChanged/u, 'a draft whose source moved must never be issued (fence bypass)');
                // The refresh withdraws the stale 210.00 and drafts two days
                // onto the same draft.
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.deepEqual((await s.lines()).map((l) => [l.note, l.amount]), [[draft.note, '60.00']], 'the stale line must be withdrawn and the period re-drafted on current evidence');
                strict_1.default.equal(await issue(draft.note, '60'), 'succeeded');
            });
            await t.test('an issued week is never drafted again', async () => {
                const s = await issuedWeek('Issued Rentals');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['210.00'], 'an issued period must never be drafted again (double billing)');
            });
            await t.test('a void bills the period again, and only once', async () => {
                const s = await issuedWeek('Void Rentals');
                strict_1.default.equal(await voidNote(s.note), 'succeeded');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                const after = await s.lines();
                strict_1.default.deepEqual(after.map((l) => l.amount), ['210.00', '210.00'], 'a voided period must be billed again (lost period)');
                strict_1.default.notEqual(after.find((l) => l.number === null)?.note, s.note, 'the re-billed period goes on a new draft, never the voided item');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.equal((await s.lines()).length, 2, 'a re-run after the re-bill must add nothing (double billing)');
            });
            await t.test('a hand-added line on a billing draft is issued with it and never counts as coverage', async () => {
                const s = await service('Extras Hire');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                const [draft] = await s.lines();
                succeeded(await world.invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.line)('item')]: 'Delivery',
                        [(0, open_item_fixture_js_1.line)('amount')]: '25',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: draft.note },
                }));
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.equal(await issue(draft.note, '235'), 'succeeded');
                strict_1.default.equal(await generate(s.hire.recordId), 'succeeded');
                strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['25.00', '210.00'], 'a hand-added line must not stand in for, or add to, billed coverage');
            });
            await t.test('issue numbers each fee note once, in one gap-free series per company (ruling 14)', async () => {
                // Every note issued above in company A, the voided one included.
                const numbers = (await pool.query(`SELECT ${notes.column((0, open_item_fixture_js_1.note)('number'))} AS number FROM ${notes.table}
                    WHERE (tenant_id, environment_id) = ($1,$2) AND ${notes.column((0, open_item_fixture_js_1.note)('number'))} IS NOT NULL
                    ORDER BY 1`, [tenant, environment])).rows.map((r) => r.number);
                strict_1.default.deepEqual(numbers, numbers.map((_, k) => `FN-${String(k + 1).padStart(6, '0')}`), 'issue must number each fee note once, gap-free, at issue only');
                strict_1.default.equal(numbers.length, 4, JSON.stringify(numbers));
            });
            await t.test('the supplied rows and coverage are not the serving role’s to write', async () => {
                const grants = await pool.query(`SELECT c.relname AS table FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'platform'
                    AND c.relname IN ('open_item_supplied_lines','billing_service_coverage','billing_charge_sets','billing_charge_lines')
                    AND (has_table_privilege('north_star_runtime', c.oid, 'INSERT')
                      OR has_table_privilege('north_star_runtime', c.oid, 'UPDATE')
                      OR has_table_privilege('north_star_runtime', c.oid, 'DELETE'))`);
                strict_1.default.deepEqual(grants.rows, [], 'a direct write would let coverage or the issue fence be forged');
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
