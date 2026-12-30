"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-486 (estimate 272 s)
/**
 * DOCUMENT-FROM-SOURCE-1 on PostgreSQL, through the Customize service a
 * person uses. Both buttons are drafted from the shared catalog (the choice
 * the screen form and the AI drafter submit), approved and activated, then
 * pressed by a person:
 *
 * - A job-like record raises one draft purchase order, through the purchase
 *   order's own create, for only the lines short of what they need, each
 *   ordered for the difference; a second press raises nothing; a retry of
 *   the made press replays it; a record with nothing short refuses.
 * - A contract-like record raises one draft sales order with its lines.
 * - Without the sales order's own create grant, or its line create grant,
 *   the press is refused and nothing is created.
 * - A line stored in another company under the job is never copied.
 *
 * "Service job" and "Service contract" are test names only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const price_demo_notebook_js_1 = require("../helpers/price-demo-notebook.js");
const document_from_source_fixture_js_1 = require("../helpers/document-from-source-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const c = document_from_source_fixture_js_1.FROM_SOURCE.custom;
const a = document_from_source_fixture_js_1.FROM_SOURCE.app;
const local = (operationId) => operationId.split(':operation.')[1];
(0, node_test_1.default)('DOCUMENT-FROM-SOURCE-1: owner-built records raise a draft purchase order for their short lines and a draft sales order', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('document-from-source', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'document-from-source',
        };
        // The seeded demo company: a sales order prices a real catalog item
        // for a real customer through its own create.
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            seedProfile: 'distributor',
        });
        await (0, price_demo_notebook_js_1.priceDemoNotebook)(app.runtime);
        const customer = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge);
        const notebook = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.notebook);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated');
            };
            await ship((0, document_from_source_fixture_js_1.fromSourceTypes)());
            // The buttons as the form and the drafter make them: from the
            // live catalog of the active release.
            const offered = (await opened.service.targets()).documentGenerations;
            strict_1.default.ok(offered?.length, 'the live catalog lists the buttons');
            await ship({
                kind: 'changeSet',
                patches: [(0, document_from_source_fixture_js_1.raiseShortParts)(), (0, document_from_source_fixture_js_1.raiseContractOrder)()].map((member) => (0, index_js_1.draftDocumentGeneration)(offered, (0, document_from_source_fixture_js_1.fromSourceChoice)(member))),
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const raisedBy = (outcome) => {
                succeeded(outcome);
                return outcome.capabilityResult;
            };
            const companyB = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'DFSB',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            }));
            const job = async (name, lines) => {
                const head = succeeded(await world.invoke('custom_service_job_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [c('service_job_name')]: name,
                        [c('service_job_supplier_id')]: 'SUP-7',
                        [c('service_job_currency_code')]: 'CAD',
                    },
                    relations: {},
                }));
                const ids = [];
                let n = 0;
                for (const [item, needed, have] of lines)
                    ids.push(succeeded(await world.invoke('custom_service_job_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [c('service_job_lines_line_number')]: String(++n),
                            [c('service_job_lines_item')]: item,
                            [c('service_job_lines_needed')]: needed,
                            ...(have !== null && {
                                [c('service_job_lines_on_hand')]: have,
                            }),
                        },
                        relations: { [document_from_source_fixture_js_1.FROM_SOURCE.jobLinesParent]: head.recordId },
                    })).recordId);
                return { ...head, lines: ids };
            };
            const contract = async (name, lines) => {
                const head = succeeded(await world.invoke('custom_service_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [c('service_contract_name')]: name,
                        [c('service_contract_customer_id')]: customer,
                        [c('service_contract_currency_code')]: 'CAD',
                    },
                    relations: {},
                }));
                let n = 0;
                for (const [item, unit, quantity, rate] of lines)
                    succeeded(await world.invoke('custom_service_contract_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [c('service_contract_lines_line_number')]: String(++n),
                            [c('service_contract_lines_item')]: item,
                            [c('service_contract_lines_unit')]: unit,
                            [c('service_contract_lines_quantity')]: quantity,
                            [c('service_contract_lines_rate')]: rate,
                        },
                        relations: { [document_from_source_fixture_js_1.FROM_SOURCE.contractLinesParent]: head.recordId },
                    }));
                return head;
            };
            const press = (head, operation, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.invoke(local(operation), { recordId: head.recordId, expectedRevision: head.revision }, { actor: 'buyer', idempotencyKey });
            // Storage, read as the test owner (never through the runtime).
            const plan = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
            const table = (entityId) => plan.entities.find((e) => e.entityId === entityId);
            const tableName = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(table(entityId).physicalTableName)}`;
            const col = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(table(entityId).columns.find((x) => x.canonicalFieldId === fieldId).physicalName);
            const stateCol = (entityId) => (0, pg_1.escapeIdentifier)(table(entityId).columns.find((x) => x.canonicalFieldId.startsWith(`${NS}derived_state_field.`)).physicalName);
            const rel = (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === relationId)
                .relationColumn.physicalName);
            const companyCol = (entityId) => (0, pg_1.escapeIdentifier)(table(entityId).legalEntity.column);
            /** The made documents' heads and lines (item, quantity, price). */
            const documents = async (kind, recordIds) => {
                const head = kind === 'purchase' ? document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder : document_from_source_fixture_js_1.FROM_SOURCE.salesOrder;
                const lines = kind === 'purchase' ? document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrderLines : document_from_source_fixture_js_1.FROM_SOURCE.salesOrderLines;
                const parent = kind === 'purchase'
                    ? document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrderLinesParent
                    : document_from_source_fixture_js_1.FROM_SOURCE.salesOrderLinesParent;
                const p = kind === 'purchase' ? 'purchase_order' : 'sales_order';
                const party = kind === 'purchase'
                    ? 'purchase_order_supplier_party_id'
                    : 'sales_order_customer_party_id';
                const heads = await pool.query(`SELECT record_id::text, ${stateCol(head)}::text AS state,
                      ${col(head, a(party))} AS party,
                      ${col(head, a(`${p}_currency`))} AS currency,
                      ${col(head, a(`${p}_notes`))} AS notes,
                      ${col(head, a(`${p}_order_date`))} IS NOT NULL AS dated,
                      ${companyCol(head)}::text AS company
                 FROM ${tableName(head)}
                WHERE tenant_id = $1 AND record_id = ANY($2::uuid[]) AND archived_at IS NULL`, [app.runtime.identity.tenantId, recordIds]);
                const rows = await pool.query(`SELECT ${col(lines, a(`${p}_line_item_id`))} AS item,
                      ${col(lines, a(`${p}_line_ordered_quantity`))}::numeric::text AS qty,
                      ${kind === 'sales' ? `${col(lines, a('sales_order_line_unit_price'))}::numeric::text` : 'NULL::text'} AS price
                 FROM ${tableName(lines)}
                WHERE tenant_id = $1 AND ${rel(parent)} = ANY($2::uuid[]) AND archived_at IS NULL
                ORDER BY ${col(lines, a(`${p}_line_line_number`))}`, [app.runtime.identity.tenantId, recordIds]);
                return {
                    heads: heads.rows,
                    lines: rows.rows.map((r) => [
                        r.item,
                        Number(r.qty),
                        ...(kind === 'sales' ? [Number(r.price)] : []),
                    ]),
                };
            };
            const countOf = async (entityId) => Number((await pool.query(`SELECT count(*)::text AS n FROM ${tableName(entityId)} WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0].n);
            const policyScope = async () => (await pool.query(`SELECT tenant_id::text AS tenant, environment_id::text AS environment
                   FROM platform.active_release_pointers WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0];
            // Revokes (or restores) one grant of the buyer's demo role, which
            // holds every released grant.
            const grant = async (permissionId, revoked) => {
                const scope = await policyScope();
                const changed = await pool.query(`UPDATE platform.current_policy_permission_grants g
                  SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key = 'local-demo-full-release'
                  AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`, [scope.tenant, scope.environment, permissionId]);
                strict_1.default.equal(changed.rowCount, 1, `the buyer holds ${permissionId}`);
            };
            await t.test('a job raises one draft purchase order for only the lines it lacks, each for the difference; a second press raises nothing', async () => {
                const j = await job('JOB-1 pump overhaul', [
                    ['SEAL-4', '5', '2'],
                    ['BOLT-10', '3', '3'],
                    ['GASKET-2', '4', null],
                    ['RING-8', '1', '6'],
                ]);
                const result = raisedBy(await press(j, document_from_source_fixture_js_1.FROM_SOURCE.poOperation));
                strict_1.default.match(result.notes[0], /^Raised PO-\d+\.$/u);
                const made = await documents('purchase', result.raised);
                strict_1.default.deepEqual(made.heads.map((h) => [
                    h.state.endsWith('purchase_order_draft'),
                    h.party,
                    h.currency,
                    h.notes,
                    h.dated,
                    h.company,
                ]), [[true, 'SUP-7', 'CAD', 'JOB-1 pump overhaul', true, agent_world_js_1.COMPANY]], 'one draft purchase order in the job company');
                strict_1.default.deepEqual(made.lines, [
                    ['SEAL-4', 3],
                    ['GASKET-2', 4],
                ], 'only the short lines, each ordered for what it lacks');
                const orders = await countOf(document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder);
                await strict_1.default.rejects(press(j, document_from_source_fixture_js_1.FROM_SOURCE.poOperation), /Order missing parts: this record already raised one\./u, 'a second press raises no second purchase order');
                strict_1.default.equal(await countOf(document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder), orders);
            });
            await t.test('a retry of a made press replays it; a job with nothing short refuses and creates nothing', async () => {
                const j = await job('JOB-2 retry', [['SEAL-4', '2', '0']]);
                const key = (0, node_crypto_1.randomUUID)();
                const first = raisedBy(await press(j, document_from_source_fixture_js_1.FROM_SOURCE.poOperation, key));
                const orders = await countOf(document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder);
                const again = raisedBy(await press(j, document_from_source_fixture_js_1.FROM_SOURCE.poOperation, key));
                strict_1.default.deepEqual(again, first, 'the retry names the same order');
                strict_1.default.equal(await countOf(document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder), orders);
                const covered = await job('JOB-3 covered', [
                    ['SEAL-4', '2', '2'],
                    ['BOLT-10', '1', '5'],
                ]);
                await strict_1.default.rejects(press(covered, document_from_source_fixture_js_1.FROM_SOURCE.poOperation), /Order missing parts: no line of this record is short\./u);
                strict_1.default.equal(await countOf(document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrder), orders);
            });
            await t.test('a contract raises one draft sales order with its lines, in its company, priced by the sales order itself', async () => {
                const k = await contract('CON-1 maintenance', [
                    [notebook, 'EA', '2', '10'],
                    [notebook, 'EA', '3', '10'],
                ]);
                const result = raisedBy(await press(k, document_from_source_fixture_js_1.FROM_SOURCE.soOperation));
                const made = await documents('sales', result.raised);
                strict_1.default.deepEqual(made.heads.map((h) => [
                    h.state.endsWith('sales_order_draft'),
                    h.party,
                    h.currency,
                    h.notes,
                    h.dated,
                    h.company,
                ]), [[true, customer, 'CAD', 'CON-1 maintenance', true, agent_world_js_1.COMPANY]]);
                strict_1.default.deepEqual(made.lines, [
                    [notebook, 2, 10],
                    [notebook, 3, 10],
                ]);
                // The sales order's own pricing still decides: a copied rate
                // that differs from the catalog price is an override the
                // person must be allowed to make, and nothing is created.
                const orders = await countOf(document_from_source_fixture_js_1.FROM_SOURCE.salesOrder);
                const off = await contract('CON-3 other rate', [
                    [notebook, 'EA', '1', '150'],
                ]);
                await strict_1.default.rejects(press(off, document_from_source_fixture_js_1.FROM_SOURCE.soOperation), /Permission to override this value is required/u);
                strict_1.default.equal(await countOf(document_from_source_fixture_js_1.FROM_SOURCE.salesOrder), orders);
            });
            await t.test("without the sales order's own create grant, or its line create grant, the press is refused and nothing is created", async () => {
                for (const permission of [
                    document_from_source_fixture_js_1.FROM_SOURCE.soCreatePermission,
                    document_from_source_fixture_js_1.FROM_SOURCE.soLineCreatePermission,
                ]) {
                    const orders = await countOf(document_from_source_fixture_js_1.FROM_SOURCE.salesOrder);
                    await grant(permission, true);
                    try {
                        const k = await contract('CON-2 no grant', [
                            [notebook, 'EA', '1', '10'],
                        ]);
                        await strict_1.default.rejects(press(k, document_from_source_fixture_js_1.FROM_SOURCE.soOperation), /you need permission to create this record in this company/u, `without ${permission} the press is refused`);
                    }
                    finally {
                        await grant(permission, false);
                    }
                    strict_1.default.equal(await countOf(document_from_source_fixture_js_1.FROM_SOURCE.salesOrder), orders);
                }
            });
            await t.test('a line stored in another company under the job is never copied', async () => {
                const j = await job('JOB-4 crossed', [
                    ['SEAL-4', '2', '0'],
                    ['FOREIGN-1', '9', '0'],
                ]);
                // The second line is moved to company B behind the runtime's
                // back (the owner connection, triggers off for this write).
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    const moved = await client.query(`UPDATE ${tableName(document_from_source_fixture_js_1.FROM_SOURCE.jobLines)} SET ${companyCol(document_from_source_fixture_js_1.FROM_SOURCE.jobLines)} = $1
                    WHERE tenant_id = $2 AND record_id = $3`, [companyB, app.runtime.identity.tenantId, j.lines[1]]);
                    strict_1.default.equal(moved.rowCount, 1);
                    await client.query('COMMIT');
                }
                finally {
                    client.release();
                }
                const result = raisedBy(await press(j, document_from_source_fixture_js_1.FROM_SOURCE.poOperation));
                strict_1.default.deepEqual((await documents('purchase', result.raised)).lines, [['SEAL-4', 2]], "only the job company's own lines are copied");
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
