"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CODE_FIELD = exports.outcome = exports.DAY = void 0;
exports.civil = civil;
exports.previewPosting = previewPosting;
exports.withBillingDraftsWorld = withBillingDraftsWorld;
/**
 * BILLING-SUPPLY-SEAM: the billing-drafts fixture installed on PostgreSQL,
 * with the reads and writes its scenarios share (an agreement billed weekly
 * in advance, drafted onto a fee note by Generate charges, issued through
 * the document core). The world is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("./billing-drafts-fixture.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const postgres_js_1 = require("./postgres.js");
const role_binding_fixture_js_1 = require("./role-binding-fixture.js");
const NS = 'northstar.app:';
exports.DAY = 86_400_000;
const outcome = (promise) => promise.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
exports.outcome = outcome;
/** A logical date-time `days` from now, to the minute, in the plan's zone. */
function civil(days, midnight = false) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: role_binding_fixture_js_1.ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(new Date(Date.now() + days * exports.DAY))
        .map((p) => [p.type, p.value]));
    return {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${parts.year}-${parts.month}-${parts.day}T${midnight ? '00:00' : parts.hour + ':' + parts.minute}`,
        zone: role_binding_fixture_js_1.ZONE,
    };
}
/** The billed record's text field a `{fieldId}` tax code reads. */
exports.CODE_FIELD = (0, role_binding_fixture_js_1.field)('agreement_customer_code');
async function previewPosting(pool, world, operation, recordId, company = agent_world_js_1.COMPANY) {
    return world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [view.tenantId, view.environmentId, view.principalId]);
            await client.query('SET LOCAL ROLE north_star_runtime');
            const result = await client.query('SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan', [
                view.release.releaseId,
                NS + 'operation.' + operation,
                recordId,
                company,
            ]);
            await client.query('COMMIT');
            return result.rows[0].plan;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    });
}
/**
 * Install the fixture (with `options`) on its own database and run `body`.
 * `rates` are the published rate table's values (CAD 30 a day by default).
 */
async function withBillingDraftsWorld(slug, options, rates, body) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        let current = (0, billing_drafts_fixture_js_1.billingDraftsApplication)(options);
        const boot = (compiledApplication) => (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication,
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug: slug,
        });
        let runtime = await boot(current);
        const activeWorld = () => (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, slug);
        try {
            let world = activeWorld();
            const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
              WHERE tn.slug = $1`, [slug])).rows[0];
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
                    company: (0, pg_1.escapeIdentifier)(entity.legalEntity?.column ?? 'legal_entity_id'),
                };
            };
            const notes = physical(open_item_fixture_js_1.NOTE), lines = physical(open_item_fixture_js_1.NOTE_LINES);
            const codeColumn = options.tax
                ? `l.${lines.column((0, open_item_fixture_js_1.line)('tax_code'))}`
                : 'NULL';
            const drafted = async (party) => (await pool.query(`SELECT l.record_id::text AS "lineId",
                      l.${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)}::text AS note,
                      l.${lines.column((0, open_item_fixture_js_1.line)('amount'))}::text AS amount,
                      l.${lines.column((0, open_item_fixture_js_1.line)('item'))}::text AS role,
                      ${codeColumn}::text AS code
                 FROM ${lines.table} l JOIN ${notes.table} n
                   ON (n.tenant_id, n.environment_id, n.record_id) = (l.tenant_id, l.environment_id, l.${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)})
                WHERE (l.tenant_id, l.environment_id) = ($1,$2) AND l.archived_at IS NULL
                  AND n.${notes.relation(open_item_fixture_js_1.NOTE_ACCOUNT)} = $3
                ORDER BY l.${lines.column((0, open_item_fixture_js_1.line)('amount'))}`, [tenant, environment, party])).rows;
            const revisionOf = async (table, recordId) => Number((await pool.query(`SELECT revision::text FROM ${table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId])).rows[0].revision);
            const liveLines = async (noteId) => (await pool.query(`SELECT record_id::text AS "recordId", revision::int AS revision FROM ${lines.table}
                WHERE (tenant_id, environment_id) = ($1,$2) AND ${lines.relation(open_item_fixture_js_1.NOTE_LINES_PARENT)} = $3
                  AND archived_at IS NULL`, [tenant, environment, noteId])).rows;
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const account = async (name) => succeeded(await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [`${NS}field.custom_account_name`]: name },
            })).recordId;
            const agreements = physical(`${NS}entity.custom_agreement`).table;
            const agreement = async (o) => succeeded(await world.invoke('custom_agreement_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, role_binding_fixture_js_1.field)('agreement_name')]: 'Hire',
                    [(0, role_binding_fixture_js_1.field)('agreement_currency')]: 'CAD',
                    [exports.CODE_FIELD]: o.code ?? 'UNUSED',
                    ...(o.dates?.starts !== null && {
                        [role_binding_fixture_js_1.STARTS]: o.dates
                            ? civil(o.dates.starts, o.dates.midnight ?? false)
                            : civil(options.posting ? -10 : -3, options.posting),
                    }),
                    ...(o.dates
                        ? o.dates.ends !== null && {
                            [role_binding_fixture_js_1.ENDS]: civil(o.dates.ends, o.dates.midnight ?? false),
                        }
                        : options.posting && { [role_binding_fixture_js_1.ENDS]: civil(-3, true) }),
                    ...(o.proposal !== undefined && {
                        [(0, role_binding_fixture_js_1.field)('agreement_billing_proposal')]: JSON.stringify(o.proposal),
                    }),
                },
                relations: { [role_binding_fixture_js_1.CUSTOMER]: o.customer },
            }));
            let active = options;
            let publications = 0;
            const planOf = (o) => billing_js_1.BillingPlanSchema.parse((0, billing_drafts_fixture_js_1.billingDraftsAuthored)(o).authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN));
            /** Publish the rate table of the active plan (rates are keyed by its digest). */
            const publishRates = async () => {
                const publisher = await agreement({
                    customer: await account(publications++ === 0
                        ? 'Rate Holder'
                        : `Rate Holder ${String(publications)}`),
                    proposal: {
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        version: publications === 1 ? 'a' : `v${String(publications)}`,
                        currency: 'CAD',
                        selector: { kind: 'base' },
                        planDigest: (0, terms_js_1.compileRatePlan)(planOf(active)).digest,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        values: rates,
                    },
                });
                succeeded(await world.invoke('custom_agreement_billing_publish', {
                    recordId: publisher.recordId,
                    expectedRevision: publisher.revision,
                }));
            };
            await publishRates();
            const overrideRates = async (customer, values) => {
                const proposer = await agreement({
                    customer: await account(`Override for ${customer}`),
                    proposal: {
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        version: `customer-${customer}`,
                        currency: 'CAD',
                        selector: { kind: 'customer', customerId: customer },
                        planDigest: (0, terms_js_1.compileRatePlan)(planOf(active)).digest,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        values,
                    },
                });
                succeeded(await world.invoke('custom_agreement_billing_override', {
                    recordId: proposer.recordId,
                    expectedRevision: proposer.revision,
                }));
            };
            // BILLING-MANY-1: the fees binding's prices, through its own action.
            const publishFees = async () => {
                const publisher = await agreement({
                    customer: await account('Fee Holder'),
                });
                const fees = billing_js_1.BillingPlanSchema.parse((0, billing_drafts_fixture_js_1.billingDraftsAuthored)(active).authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.FEES_PLAN));
                succeeded(await world.invoke('custom_agreement_update', {
                    recordId: publisher.recordId,
                    expectedRevision: publisher.revision,
                    patch: {
                        [(0, role_binding_fixture_js_1.field)('agreement_fees_billing_proposal')]: JSON.stringify({
                            schemaVersion: 'northstar.billing-rate-table/v1',
                            version: 'a',
                            currency: 'CAD',
                            selector: { kind: 'base' },
                            planDigest: (0, terms_js_1.compileRatePlan)(fees).digest,
                            effectiveFrom: '2020-01-01T00:00:00.000Z',
                            values: active.fees.rates,
                        }),
                    },
                }));
                succeeded(await world.invoke('custom_agreement_fees_billing_publish', {
                    recordId: publisher.recordId,
                    expectedRevision: publisher.revision + 1,
                }));
            };
            if (options.fees?.rates && !options.fees.publishLater)
                await publishFees();
            await body({
                pool,
                tenant,
                environment,
                get world() {
                    return world;
                },
                publishRates,
                publishFees,
                overrideRates,
                linesOf: drafted,
                activateOptions: async (changes) => {
                    active = { ...active, ...changes };
                    const next = (0, billing_drafts_fixture_js_1.billingDraftsApplication)(active, (0, composed_application_runtime_js_1.parseCompiledApplication)(current));
                    const successor = await boot(next);
                    await runtime.close();
                    current = next;
                    runtime = successor;
                    world = activeWorld();
                },
                activateLines: async (lines) => {
                    const next = (0, billing_drafts_fixture_js_1.billingDraftsApplication)({ ...active, lines }, (0, composed_application_runtime_js_1.parseCompiledApplication)(current));
                    const successor = await boot(next);
                    await runtime.close();
                    current = next;
                    runtime = successor;
                    world = activeWorld();
                },
                physical,
                service: async (name, code, dates) => {
                    const customer = await account(name);
                    const hire = await agreement({
                        customer,
                        ...(code !== undefined && { code }),
                        ...(dates && { dates }),
                    });
                    const book = async (verb, args) => {
                        // BILLING-BINDINGS 1b: the Equipment role the slot member made
                        // names its operations by the role; the hand-built fixture's
                        // carry `_service`.
                        const result = await world.invoke(options.possession
                            ? `custom_agreement_equipment_${verb === 'correctActuals' ? 'correct_actuals' : verb}`
                            : `custom_agreement_${verb === 'correctActuals' ? 'correct_actuals' : verb}_service`, {
                            recordId: hire.recordId,
                            expectedRevision: await revisionOf(agreements, hire.recordId),
                            arguments: args,
                        });
                        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                        return result.capabilityResult;
                    };
                    const equipment = async () => options.possession
                        ? succeeded(await world.invoke('custom_equipment_create', {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            legalEntityId: agent_world_js_1.COMPANY,
                            relations: {},
                            values: {
                                [`${NS}field.custom_equipment_name`]: `${name} unit`,
                            },
                        })).recordId
                        : (await agreement({
                            customer: await account(`${name} unit`),
                        })).recordId;
                    const possession = async (bookingId) => (await pool.query(`SELECT to_jsonb(u.effective_start)#>>'{}' AS start, to_jsonb(u.effective_end)#>>'{}' AS "end"
                     FROM platform.booking_use_revisions u
                    WHERE (u.tenant_id, u.environment_id) = ($1,$2)
                      AND u.evidence_kind = 'use' AND NOT u.voided
                      AND ($3::uuid IS NULL OR u.booking_id = $3::uuid)
                      AND u.revision = (SELECT max(m.revision) FROM platform.booking_use_revisions m
                                         WHERE (m.tenant_id, m.environment_id, m.booking_id, m.evidence_id) = (u.tenant_id, u.environment_id, u.booking_id, u.evidence_id))
                    ORDER BY u.effective_start`, [tenant, environment, bookingId ?? null])).rows;
                    return {
                        customer,
                        hire,
                        lines: () => drafted(customer),
                        book,
                        equipment,
                        possession,
                    };
                },
                readQuote: async (recordId, binding) => {
                    const quote = `custom_agreement_${binding === undefined ? '' : `${binding}_`}billing`;
                    const result = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: `${NS}query.${quote}_quote`,
                        arguments: {
                            recordId,
                            [`${NS}parameter.custom_agreement_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        },
                    }));
                    return JSON.parse(String(result.records[0].values[`${NS}metric.${quote}_explanation`]));
                },
                generate: async (recordId) => (0, exports.outcome)(world.invoke('custom_agreement_billing_generate', {
                    recordId,
                    expectedRevision: await revisionOf(agreements, recordId),
                })),
                changeCustomer: async (recordId, customer) => {
                    const agreementTable = physical(`${NS}entity.custom_agreement`);
                    const moved = await pool.query(`UPDATE ${agreementTable.table}
                  SET ${agreementTable.relation(role_binding_fixture_js_1.CUSTOMER)} = $4, revision = revision + 1
                WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId, customer]);
                    strict_1.default.equal(moved.rowCount, 1);
                },
                voidNote: async (noteId) => (0, exports.outcome)(world.invoke('custom_fee_note_action_void', {
                    recordId: noteId,
                    expectedRevision: await revisionOf(notes.table, noteId),
                    arguments: {},
                })),
                updateAgreement: async (recordId, patch) => {
                    succeeded(await world.invoke('custom_agreement_update', {
                        recordId,
                        expectedRevision: await revisionOf(agreements, recordId),
                        patch,
                    }));
                },
                dateNote: async (noteId, daysAgo = 1) => {
                    succeeded(await world.invoke('custom_fee_note_update', {
                        recordId: noteId,
                        expectedRevision: await revisionOf(notes.table, noteId),
                        patch: {
                            [(0, open_item_fixture_js_1.note)('document_date')]: typeof daysAgo === 'string'
                                ? daysAgo
                                : new Date(Date.now() - daysAgo * exports.DAY)
                                    .toISOString()
                                    .slice(0, 10),
                        },
                    }));
                },
                issue: async (noteId, total, postingDigest) => (0, exports.outcome)(world.invoke('custom_fee_note_action_issue', {
                    recordId: noteId,
                    expectedRevision: await revisionOf(notes.table, noteId),
                    arguments: {
                        total,
                        ...(options.posting &&
                            postingDigest !== null && {
                            postingDigest: postingDigest ??
                                (await previewPosting(pool, world, 'custom_fee_note_action_issue', noteId)).postingDigest,
                        }),
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(await liveLines(noteId)),
                    },
                })),
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
