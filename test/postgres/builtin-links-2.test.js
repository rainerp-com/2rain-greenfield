"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-176 (estimate 448 s)
/**
 * BUILTIN-LINKS-2 on PostgreSQL, through the Customize service a person uses.
 * Every change is drafted from the live catalog (the choice the screen form
 * and the AI drafter submit), approved and activated, then used:
 *
 * - Drop ship: "Order from supplier" on a sales order raises one draft
 *   purchase order through the purchase order's own create, in the sales
 *   order's company, its two lines copied (item and quantity; no price). A
 *   second press raises nothing. A line in another unit than its item
 *   refuses the press, naming the line, and nothing is created (review S1).
 * - The party rule: a sales order linked to its own customer's agreement is
 *   kept; one linked to ANOTHER customer's agreement in the same company is
 *   refused, and so is an edit that moves a linked order to another
 *   customer. Nothing is stored.
 * - A purchase order's link to another company's agreement is refused by the
 *   runtime's company lookup (review item 3).
 * - Without the agreement read grant, the linked agreement's values are
 *   never shown: the sales order list carries no agreement value, and the
 *   party rule cannot read the agreement, so the write is refused rather
 *   than answered.
 *
 * "Agreement" and "drop ship" are test names only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builtin_links_fixture_js_1 = require("../helpers/builtin-links-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const c = builtin_links_fixture_js_1.LINKS.custom;
const a = builtin_links_fixture_js_1.LINKS.app;
const local = (operationId) => operationId.split(':operation.')[1];
const outcomeText = (promise) => promise.then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${String(error)}`);
(0, node_test_1.default)('BUILTIN-LINKS-2: a sales order raises a drop-ship purchase order; an order cannot link to another customer’s agreement; a linked value needs its read grant', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('builtin-links-2', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'builtin-links-2',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            seedProfile: 'distributor',
        });
        const customer = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge);
        const otherCustomer = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.cascade);
        const supplier = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.cascade);
        const item = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.notebook);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated');
            };
            await ship((0, builtin_links_fixture_js_1.linkTypes)());
            await ship({
                kind: 'changeSet',
                patches: [
                    (0, builtin_links_fixture_js_1.salesOrderAgreementLink)(),
                    { ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(), entity: builtin_links_fixture_js_1.LINKS.purchaseOrder },
                    (0, builtin_links_fixture_js_1.dropShipField)(),
                ],
            });
            const live = await opened.service.targets();
            await ship((0, index_js_1.draftDocumentGeneration)(live.documentGenerations, (0, builtin_links_fixture_js_1.dropShipChoice)()));
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const companyB = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'BLKC',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            }));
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
            const countOf = async (entityId) => Number((await pool.query(`SELECT count(*)::text AS n FROM ${tableName(entityId)} WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0].n);
            const agreement = async (name, company, customerId = customer) => succeeded(await world.invoke('custom_agreement_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [c('agreement_name')]: name,
                    [c('agreement_customer_id')]: customerId,
                    [c('agreement_currency_code')]: 'CAD',
                },
                relations: {},
            }));
            const salesOrder = (agreementId, extra = {}) => world.invoke('sales_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [a('sales_order_customer_party_id')]: customer,
                    [a('sales_order_currency')]: 'CAD',
                    [a('sales_order_order_date')]: new Date().toISOString(),
                    [a('sales_order_notes')]: 'Drop ship to the site',
                    ...extra,
                },
                relations: agreementId
                    ? { [builtin_links_fixture_js_1.LINKS.salesOrderAgreement]: agreementId }
                    : {},
            });
            await t.test('drop ship: a sales order raises one draft purchase order with its lines in its own company; a second press raises nothing', async () => {
                let order = succeeded(await salesOrder(null, { [builtin_links_fixture_js_1.DROP.supplierField]: supplier }));
                for (const [n, quantity] of [
                    ['1', '5'],
                    ['2', '3'],
                ])
                    succeeded(await world.invoke('sales_order_line_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [a('sales_order_line_line_number')]: n,
                            [a('sales_order_line_item_id')]: item,
                            [a('sales_order_line_ordered_quantity')]: quantity,
                            [a('sales_order_line_unit_id')]: 'EA',
                            [a('sales_order_line_unit_price')]: '12.50',
                        },
                        relations: { [builtin_links_fixture_js_1.DROP.salesLines]: order.recordId },
                    }));
                order = await world.read('sales_order', order.recordId);
                const purchases = await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder);
                const press = () => world.invoke(local(builtin_links_fixture_js_1.DROP.operation), {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                }, { actor: 'manager', idempotencyKey: (0, node_crypto_1.randomUUID)() });
                const pressed = await press();
                succeeded(pressed);
                const raised = pressed.capabilityResult.raised;
                strict_1.default.equal(raised.length, 1);
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder), purchases + 1);
                const made = (await pool.query(`SELECT ${stateCol(builtin_links_fixture_js_1.LINKS.purchaseOrder)}::text AS state,
                          ${col(builtin_links_fixture_js_1.LINKS.purchaseOrder, a('purchase_order_supplier_party_id'))}::text AS supplier,
                          ${col(builtin_links_fixture_js_1.LINKS.purchaseOrder, a('purchase_order_notes'))} AS notes,
                          ${companyCol(builtin_links_fixture_js_1.LINKS.purchaseOrder)}::text AS company
                     FROM ${tableName(builtin_links_fixture_js_1.LINKS.purchaseOrder)}
                    WHERE tenant_id = $1 AND record_id = $2`, [app.runtime.identity.tenantId, raised[0]])).rows[0];
                strict_1.default.ok(made.state?.endsWith('purchase_order_draft'), made.state ?? '');
                strict_1.default.deepEqual([made.supplier, made.notes, made.company], [supplier, 'Drop ship to the site', agent_world_js_1.COMPANY]);
                const lineTable = 'northstar.app:entity.purchase_order_line';
                const lines = (await pool.query(`SELECT ${col(lineTable, a('purchase_order_line_item_id'))}::text AS item,
                          ${col(lineTable, a('purchase_order_line_ordered_quantity'))}::text AS quantity,
                          ${col(lineTable, a('purchase_order_line_unit_price'))}::text AS price,
                          ${companyCol(lineTable)}::text AS company
                     FROM ${tableName(lineTable)}
                    WHERE tenant_id = $1 AND ${rel(builtin_links_fixture_js_1.DROP.purchaseLines)} = $2
                    ORDER BY ${col(lineTable, a('purchase_order_line_line_number'))}`, [app.runtime.identity.tenantId, raised[0]])).rows;
                strict_1.default.deepEqual(lines.map((x) => [x.item, Number(x.quantity), x.company]), [
                    [item, 5, agent_world_js_1.COMPANY],
                    [item, 3, agent_world_js_1.COMPANY],
                ]);
                strict_1.default.ok(lines.every((x) => x.price === null || Number(x.price) === 0), `the sale price never becomes the purchase cost: ${JSON.stringify(lines)}`);
                strict_1.default.match(await outcomeText(press()), /Order from supplier: this record already raised one/u, 'a second press raises no second purchase order');
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder), purchases + 1);
            });
            await t.test('a line in another unit than its item refuses the press, naming the line; nothing is created', async () => {
                // Review S1: the line's own create accepts a unit other than
                // the item's (a Raise, an import or an API write can save one);
                // the purchase order line counts in the item's own unit.
                let order = succeeded(await salesOrder(null, { [builtin_links_fixture_js_1.DROP.supplierField]: supplier }));
                for (const [n, quantity, unit] of [
                    ['1', '4', 'EA'],
                    ['2', '2', 'CS'],
                ])
                    succeeded(await world.invoke('sales_order_line_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [a('sales_order_line_line_number')]: n,
                            [a('sales_order_line_item_id')]: item,
                            [a('sales_order_line_ordered_quantity')]: quantity,
                            [a('sales_order_line_unit_id')]: unit,
                            [a('sales_order_line_unit_price')]: '12.50',
                        },
                        relations: { [builtin_links_fixture_js_1.DROP.salesLines]: order.recordId },
                    }));
                order = await world.read('sales_order', order.recordId);
                const purchases = await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder);
                const purchaseLines = await countOf('northstar.app:entity.purchase_order_line');
                const outcome = await outcomeText(world.invoke(local(builtin_links_fixture_js_1.DROP.operation), {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                }, { actor: 'manager', idempotencyKey: (0, node_crypto_1.randomUUID)() }));
                strict_1.default.doesNotMatch(outcome, /"outcome":"succeeded"/u, 'a line in another unit never raises a purchase order');
                strict_1.default.match(outcome, /Line 2 is in CS; the line it raises is counted in the item's own unit, EA, and CS has no exact conversion to EA\. Nothing was raised\./u, 'the refusal names the line and both units');
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder), purchases);
                strict_1.default.equal(await countOf('northstar.app:entity.purchase_order_line'), purchaseLines, 'nothing is created');
            });
            await t.test("the party rule: an order keeps its own customer's agreement; another customer's agreement in the same company is refused, on create and on an edit", async () => {
                // The rule goes live here: activation runs its proved examples
                // through the runtime, so a runtime that would not refuse the
                // violating example never lets the rule go live.
                const orderTarget = (await opened.service.targets()).validationTargets.find((v) => v.entityId === builtin_links_fixture_js_1.LINKS.salesOrder);
                const live = await (async () => {
                    const drafted = await opened.service.draft((0, validation_draft_js_1.fieldComparisonValidationDraft)(orderTarget, builtin_links_fixture_js_1.PARTY_RULE_INPUT), 'visualBuilder');
                    if (drafted.status !== 'drafted')
                        return JSON.stringify(drafted);
                    await opened.service.approve(drafted.patchId);
                    return String((await opened.service.activate(drafted.patchId)).status);
                })().catch((error) => String(error));
                strict_1.default.equal(live, 'activated', "the party rule goes live only when another customer's agreement is refused");
                const mine = await agreement('AGR-10 mine', agent_world_js_1.COMPANY);
                const theirs = await agreement('AGR-11 another customer', agent_world_js_1.COMPANY, otherCustomer);
                const kept = succeeded(await salesOrder(mine.recordId));
                succeeded(await salesOrder(null));
                const orders = await countOf(builtin_links_fixture_js_1.LINKS.salesOrder);
                strict_1.default.match(await outcomeText(salesOrder(theirs.recordId)), /This agreement belongs to another customer\./u, "a link to another customer's agreement is refused");
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.salesOrder), orders, 'nothing is stored');
                strict_1.default.match(await outcomeText(world.invoke('sales_order_update', {
                    recordId: kept.recordId,
                    expectedRevision: kept.revision,
                    patch: {
                        [a('sales_order_customer_party_id')]: otherCustomer,
                    },
                })), /This agreement belongs to another customer\./u, 'moving a linked order to another customer is refused');
                const stored = (await pool.query(`SELECT ${col(builtin_links_fixture_js_1.LINKS.salesOrder, a('sales_order_customer_party_id'))}::text AS customer
                     FROM ${tableName(builtin_links_fixture_js_1.LINKS.salesOrder)} WHERE tenant_id = $1 AND record_id = $2`, [app.runtime.identity.tenantId, kept.recordId])).rows[0].customer;
                strict_1.default.equal(stored, customer);
                // Review announce 4: an existing order linked later. The
                // built-in order's update takes no link (it is set at create;
                // Customize emits no set operation for it), so the write is
                // refused before any rule is read.
                const unlinked = succeeded(await salesOrder(null));
                const later = await outcomeText(world.invoke('sales_order_update', {
                    recordId: unlinked.recordId,
                    expectedRevision: unlinked.revision,
                    patch: { [a('sales_order_notes')]: 'Linked later' },
                    relations: { [builtin_links_fixture_js_1.LINKS.salesOrderAgreement]: theirs.recordId },
                }));
                strict_1.default.doesNotMatch(later, /"outcome":"succeeded"/u, "an existing order is never linked later to another customer's agreement");
                strict_1.default.match(later, /operation input has unknown keys/u);
                const link = (await pool.query(`SELECT ${rel(builtin_links_fixture_js_1.LINKS.salesOrderAgreement)}::text AS link
                     FROM ${tableName(builtin_links_fixture_js_1.LINKS.salesOrder)} WHERE tenant_id = $1 AND record_id = $2`, [app.runtime.identity.tenantId, unlinked.recordId])).rows[0].link;
                strict_1.default.equal(link, null, 'nothing is stored');
            });
            await t.test("a purchase order's link to another company's agreement is refused by the runtime's company lookup", async () => {
                const theirs = await agreement('AGR-12 theirs', companyB);
                const purchases = await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder);
                strict_1.default.match(await outcomeText(world.invoke('purchase_order_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: { [builtin_links_fixture_js_1.LINKS.purchaseOrderAgreement]: theirs.recordId },
                    values: {
                        [a('purchase_order_supplier_party_id')]: supplier,
                        [a('purchase_order_order_date')]: new Date().toISOString(),
                        [a('purchase_order_currency')]: 'CAD',
                    },
                })), /relation target was not found/u, "a purchase order cannot link to another company's agreement");
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.purchaseOrder), purchases);
            });
            await t.test('without the agreement read grant, no agreement value is shown through the link and the party rule refuses rather than reads', async () => {
                const mine = await agreement('AGR-13 mine', agent_world_js_1.COMPANY);
                const linkedOrder = succeeded(await salesOrder(mine.recordId));
                const grant = async (revoke) => {
                    const changed = await pool.query(`UPDATE platform.current_policy_permission_grants
                      SET revoked_at = ${revoke ? 'transaction_timestamp()' : 'NULL'}
                    WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                      AND revoked_at IS ${revoke ? 'NULL' : 'NOT NULL'}
                    RETURNING permission_id`, [
                        app.runtime.identity.tenantId,
                        app.runtime.identity.environmentId,
                        `${NS}permission.custom_agreement_read`,
                    ]);
                    strict_1.default.ok(changed.rows.length > 0, 'the agreement read grant exists');
                };
                await grant(true);
                try {
                    const listed = await outcomeText(world.list(`${NS}query.sales_order_list`));
                    // The list answers the person's own sales orders; nothing of
                    // the agreement (its name, its customer) is read for them.
                    strict_1.default.doesNotMatch(listed, /AGR-13 mine/u, 'no agreement label leaks');
                    // Review announce 4: the list is not denied as a whole; the
                    // linked order is still listed (the screen's label path,
                    // `relationLabels`, is not exercised here).
                    strict_1.default.ok(listed.startsWith('[') &&
                        listed.includes(linkedOrder.recordId), `the sales order list still answers: ${listed.slice(0, 200)}`);
                    const orders = await countOf(builtin_links_fixture_js_1.LINKS.salesOrder);
                    const written = await outcomeText(salesOrder(mine.recordId));
                    strict_1.default.doesNotMatch(written, /"outcome":"succeeded"/u, 'the write is refused without the agreement read');
                    strict_1.default.match(written, /MODULE_VALIDATION_OPERAND_UNREADABLE/u, 'the rule cannot read the agreement, so the write is refused');
                    strict_1.default.doesNotMatch(written, /AGR-13|Lethbridge/u, 'nothing of the agreement is returned');
                    strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.salesOrder), orders);
                }
                finally {
                    await grant(false);
                }
                succeeded(await salesOrder(mine.recordId));
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
