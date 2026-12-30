"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-187 (estimate 436 s)
/**
 * RECONCILE-SHIPMENTS-1. A shipment is an inventory-moving source document the
 * platform posts every day, so the source-document reconciler must derive its
 * expected effect from the document and check the ledger against it -- not
 * read 'indeterminate' with SOURCE_DOCUMENT_TYPE_UNRECOGNIZED for every tenant
 * that ships. Two companies (two tenants over one database), each receives and
 * then ships through the governed operations, and each reconciles through the
 * operator CLI against its own active release.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const postgres_js_1 = require("../helpers/postgres.js");
async function draftSeven(world, orderPrice = '3.25') {
    const { notebook: item, calgary: location, cascade } = (0, arrange_js_1.ids)();
    const instant = new Date().toISOString();
    const po = await (0, arrange_js_1.purchaseOrder)(world, cascade, [{ item, quantity: '7', price: orderPrice }], true, location);
    const receipt = await world.create('goods_receipt', {
        state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
        kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
        effective_at: instant,
        location_id: location,
        reason_code: 'RECEIVE',
        reason_narrative: 'Received in full',
    }, { order: po.recordId });
    await world.create('goods_receipt_line', {
        line_number: '1',
        item_id: item,
        quantity: '7',
        unit_id: 'EA',
        cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_known`,
        unit_cost: '3.25',
        currency: 'CAD',
    }, { receipt: receipt.recordId, order_line: po.lines[0] });
    const current = await world.read('goods_receipt', receipt.recordId);
    return {
        order: po.recordId,
        orderLine: po.lines[0],
        input: { recordId: receipt.recordId, expectedRevision: current.revision },
    };
}
/** Receive 7 into the location, then reserve and ship 3 of them. */
async function receiveThenShip(world) {
    const { notebook: item, calgary: location, lethbridge } = (0, arrange_js_1.ids)();
    const posted = await world.invoke('goods_receipt_post', (await draftSeven(world)).input);
    strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
    const so = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
        { item, quantity: '3', price: '12.5' },
    ]);
    await (0, arrange_js_1.ship)(world, so, item, '3', location);
    await checkOnHand(world, '4');
}
async function checkOnHand(world, expected) {
    const { notebook: item, calgary: location } = (0, arrange_js_1.ids)();
    // The anchor arm needs a real aggregate anchor, or it is blind.
    const horizon = new Date().toISOString();
    const onHand = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invokeAggregate(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: (0, arrange_js_1.q)('inventory_movement_on_hand'),
        arguments: {
            [`${agent_world_js_1.NS}:parameter.on_hand_at_time`]: horizon,
            [`${agent_world_js_1.NS}:parameter.on_hand_recorded_at_horizon`]: horizon,
            [`${agent_world_js_1.NS}:parameter.on_hand_legal_entity_id`]: agent_world_js_1.COMPANY,
            [`${agent_world_js_1.NS}:parameter.on_hand_item_id`]: item,
            [`${agent_world_js_1.NS}:parameter.on_hand_location_id`]: location,
        },
    }));
    strict_1.default.equal((0, arrange_js_1.canonical)(String(onHand.value.value)), expected);
}
// The two operator views must agree with the posted cost even though the
// order price is different and the supplied receipt columns no longer exist.
function costViewReader(world) {
    return (local, recordId) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, (0, arrange_js_1.q)(local));
        strict_1.default.ok(query?.legalEntityScope);
        const result = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                includeArchived: false,
                [query.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
            },
        });
        strict_1.default.equal(result.records.length, 1);
        strict_1.default.equal(result.records[0].recordId, recordId);
        return result.records[0].values;
    });
}
async function checkReceiptCostViews(world, order) {
    const read = costViewReader(world);
    const value = await read('inventory_value_get', (0, arrange_js_1.ids)().notebook);
    strict_1.default.equal(value[agent_world_js_1.NS + ':metric.inventory_value'], 'CAD 22.75', 'inventory valuation lost the released receipt cost');
    strict_1.default.equal(value[agent_world_js_1.NS + ':metric.on_hand'], '7');
    strict_1.default.equal(value[agent_world_js_1.NS + ':metric.average_cost'], 'CAD 3.25');
    strict_1.default.equal(value[agent_world_js_1.NS + ':metric.unvalued_quantity'], '0');
    const draft = await world.create('vendor_bill', {
        state: agent_world_js_1.NS + ':option.vendor_bill_state_draft',
        bill_date: new Date().toISOString(),
        supplier_total: '22.75',
        supplier_invoice_number: null,
    }, { order });
    const comparison = await read('bill_comparison_get', draft.recordId).catch((cause) => {
        throw new Error('comparison could not follow the configured order line', {
            cause,
        });
    });
    strict_1.default.match(String(comparison[agent_world_js_1.NS + ':metric.receipt_prices']), /receipt CAD 3\.25, PO CAD 3$/u, 'bill comparison lost the released receipt cost');
}
async function reconcile(world) {
    const { tenantId, environmentId, principalId } = world.runtime.identity;
    const url = new URL(world.databaseUrl);
    url.username = 'north_star_runtime';
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, [
        '--import',
        'tsx',
        'scripts/reconcile-inventory.ts',
        tenantId,
        environmentId,
        principalId,
        agent_world_js_1.COMPANY,
    ], { env: { ...process.env, DATABASE_URL: url.href } }).catch((error) => {
        // The CLI prints its report on exit 2 (discrepant) or 3 (indeterminate).
        if (error instanceof Error &&
            'stdout' in error &&
            typeof error.stdout === 'string' &&
            error.stdout.trim())
            return { stdout: error.stdout };
        throw error;
    });
    return JSON.parse(stdout.trim().split('\n').at(-1));
}
const codes = (report) => report.findings.map((finding) => `${finding.armId}:${finding.code}`).sort();
(0, node_test_1.default)('shipments reconcile against their declared expected effect in each of two companies', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('reconcile-shipments', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
        };
        const alphaApp = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            tenantSlug: 'alpha',
        });
        try {
            const betaApp = await (0, composition_root_js_1.startComposedApplication)({
                ...options,
                tenantSlug: 'beta',
            });
            try {
                const database = String(connection.database);
                const alpha = (0, agent_world_js_1.worldOver)(alphaApp.runtime, database, databaseUrl, 'alpha');
                const beta = (0, agent_world_js_1.worldOver)(betaApp.runtime, database, databaseUrl, 'beta');
                strict_1.default.notEqual(alpha.runtime.identity.tenantId, beta.runtime.identity.tenantId);
                await receiveThenShip(alpha);
                await receiveThenShip(beta);
                const binding = (0, fulfillment_js_1.fulfillmentBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
                const movement = binding.movement;
                const quantityColumn = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_quantity_delta'));
                const sourceTypeColumn = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_source_type'));
                const lineColumn = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(binding, movement, 'inventory_movement_transaction_line'));
                const shipmentLine = async (world) => {
                    const rows = await pool.query(`SELECT ${lineColumn}::text AS line FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
                  WHERE tenant_id=$1 AND ${sourceTypeColumn}='shipment'`, [world.runtime.identity.tenantId]);
                    strict_1.default.equal(rows.rows.length, 1);
                    return rows.rows[0].line;
                };
                /** A constraint-disabled restore that rewrote one shipment movement. */
                const tamper = async (world, quantity) => {
                    const client = await pool.connect();
                    try {
                        await client.query('SET session_replication_role = replica');
                        const updated = await client.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(movement)} SET ${quantityColumn}=$2::numeric
                    WHERE tenant_id=$1 AND ${sourceTypeColumn}='shipment'`, [world.runtime.identity.tenantId, quantity]);
                        strict_1.default.equal(updated.rowCount, 1);
                    }
                    finally {
                        await client.query('RESET session_replication_role');
                        client.release();
                    }
                };
                await t.test('a company that receives then ships reconciles consistent with its shipment line examined on both axes', async () => {
                    for (const world of [alpha, beta]) {
                        const report = await reconcile(world);
                        const line = await shipmentLine(world);
                        strict_1.default.deepEqual(codes(report), [], `RECEIVE_THEN_SHIP_NOT_CONSISTENT ${world.tenantSlug}`);
                        strict_1.default.equal(report.outcome, 'consistent', `RECEIVE_THEN_SHIP_NOT_CONSISTENT ${world.tenantSlug}`);
                        strict_1.default.ok(report.arms
                            .find((arm) => arm.armId === 'sourceDocuments')
                            .subjectIds.includes(line), 'the shipment line is a source-document subject');
                        strict_1.default.ok(report.balances.consistentSubjectIds.includes(line));
                        strict_1.default.ok(report.integrity.consistentSubjectIds.includes(line));
                    }
                });
                await t.test('a shipment movement tampered to the wrong quantity or sign reconciles discrepant on that line while the other company stays consistent', async () => {
                    const line = await shipmentLine(alpha);
                    for (const observed of ['-2', '3']) {
                        await tamper(alpha, observed);
                        const report = await reconcile(alpha);
                        strict_1.default.equal(report.outcome, 'discrepant');
                        const divergence = report.findings.find((finding) => finding.code === 'SOURCE_DOCUMENT_QUANTITY_DIVERGED' &&
                            finding.subjectId === line);
                        strict_1.default.ok(divergence, `TAMPERED_SHIPMENT_NOT_NAMED ${codes(report).join(',')}`);
                        strict_1.default.equal((0, arrange_js_1.canonical)(String(divergence.declaredValue)), '-3', 'TAMPERED_SHIPMENT_DECLARED_WRONG');
                        strict_1.default.equal((0, arrange_js_1.canonical)(String(divergence.observedValue)), observed);
                        const other = await reconcile(beta);
                        strict_1.default.deepEqual(codes(other), [], 'OTHER_COMPANY_NOT_CONSISTENT');
                        strict_1.default.equal(other.outcome, 'consistent');
                    }
                    await tamper(alpha, '-3');
                    const restored = await reconcile(alpha);
                    strict_1.default.deepEqual(codes(restored), []);
                    strict_1.default.equal(restored.outcome, 'consistent');
                });
            }
            finally {
                await betaApp.close();
            }
        }
        finally {
            await alphaApp.close();
        }
    }, { dataSizeMegabytes: 2048 });
});
const node_crypto_1 = require("node:crypto");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const configured_order_source_js_1 = require("../helpers/configured-order-source.js");
(0, node_test_1.default)('released order actions receive, reserve and ship once under new IDs and reconcile', { timeout: 900_000 }, configuredStockCycle('supplied'));
(0, node_test_1.default)('released order actions receive, reserve and ship once with six renamed stock fields and reconcile', { timeout: 900_000 }, configuredStockCycle('renamed'));
// Submit the authored IDs through the same mediated gateway as the supplied
// fields. Only the linked variant remaps the receipt's source order line.
function createWithRenamedFields(world, selection) {
    return async (local, values, relations = {}, recordId = (0, node_crypto_1.randomUUID)()) => {
        if (local !== 'goods_receipt_line' &&
            (selection === 'linked' || local !== 'shipment_line'))
            return world.create(local, values, relations, recordId);
        const side = local === 'goods_receipt_line' ? 'inbound' : 'outbound';
        const fields = {
            item_id: `${agent_world_js_1.NS}:field.custom_${side}_resource`,
            unit_id: `${agent_world_js_1.NS}:field.custom_${side}_measure`,
            quantity: `${agent_world_js_1.NS}:field.custom_${side}_amount`,
            ...(selection === 'linked' && {
                unit_cost: `${agent_world_js_1.NS}:field.custom_received_rate`,
            }),
        };
        const result = await world.invoke(`${local}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                fields[name] ?? `${agent_world_js_1.NS}:field.${local}_${name}`,
                value,
            ])),
            relations: Object.fromEntries(Object.entries(relations).map(([name, value]) => [
                selection === 'linked' && name === 'order_line'
                    ? configured_order_source_js_1.customReceiptOrigin
                    : `${agent_world_js_1.NS}:relation.${local}_${name}`,
                value,
            ])),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        strict_1.default.ok(result.readBack);
        for (const [slot, field] of Object.entries(fields)) {
            const observed = result.readBack.values[field];
            strict_1.default.equal(slot === 'quantity' || (slot === 'unit_cost' && observed !== null)
                ? (0, arrange_js_1.canonical)(String(observed))
                : observed, values[slot], field);
            strict_1.default.ok(!Object.hasOwn(result.readBack.values, `${agent_world_js_1.NS}:field.${local}_${slot}`));
        }
        return result.readBack;
    };
}
function configuredStockCycle(lineFields) {
    return async () => {
        const compiledApplication = (0, application_before_stock_count_workflow_js_1.singleTransitionApplication)((0, configured_order_source_js_1.configuredOrderSource)(false, lineFields)).release;
        await (0, postgres_js_1.withEphemeralPostgres)('order-catalog', async ({ connection, pool }) => {
            const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
            const app = await (0, composition_root_js_1.startComposedApplication)({
                compiledApplication,
                databaseUrl,
                port: 0,
                seedProfile: 'distributor',
                tenantSlug: 'configured',
            });
            try {
                const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, 'configured');
                const names = new Map([
                    ['goods_receipt_post', 'custom_step_0'],
                    ['reservation_reserve', 'custom_step_7'],
                    ['shipment_post', 'custom_step_6'],
                ]);
                const executed = [];
                // Use the normal workflow with the configured commands, including
                // real catalog lookup, confirmation, authorization and trust receipts.
                await receiveThenShip({
                    ...world,
                    create: lineFields === 'renamed'
                        ? createWithRenamedFields(world, lineFields)
                        : world.create,
                    async invoke(local, input, options) {
                        const name = names.get(local);
                        if (!name)
                            return world.invoke(local, input, options);
                        const key = (0, node_crypto_1.randomUUID)();
                        const call = () => world.invoke(name, input, { ...options, idempotencyKey: key });
                        const first = await call();
                        strict_1.default.equal(first.outcome, 'succeeded');
                        strict_1.default.equal(first.operationId, agent_world_js_1.NS + ':operation.' + name);
                        strict_1.default.ok(first.trust?.invocationId);
                        const retry = await call();
                        strict_1.default.equal(retry.outcome, 'succeeded');
                        strict_1.default.deepEqual(retry.trust, first.trust, 'retry minted a second receipt for ' + name);
                        // An additional key can return the original trust IDs without
                        // moving any stock. Verify the persisted key and its cardinality.
                        const receipts = await pool.query(`SELECT idempotency_key,invocation_id FROM platform.semantic_operation_receipts
                  WHERE tenant_id=$1 AND environment_id=$2 AND (invocation_id=$3 OR idempotency_key=$4)`, [
                            world.runtime.identity.tenantId,
                            world.runtime.identity.environmentId,
                            first.trust.invocationId,
                            key,
                        ]);
                        strict_1.default.deepEqual(receipts.rows, [
                            {
                                idempotency_key: key,
                                invocation_id: first.trust.invocationId,
                            },
                        ], 'retry did not preserve exactly one stored key for ' + name);
                        executed.push(first.operationId);
                        return first;
                    },
                });
                strict_1.default.deepEqual(executed, ['custom_step_0', 'custom_step_7', 'custom_step_6'].map((name) => agent_world_js_1.NS + ':operation.' + name));
                const report = await reconcile(world);
                strict_1.default.deepEqual(codes(report), []);
                strict_1.default.equal(report.outcome, 'consistent');
                const subjects = report.arms.find((arm) => arm.armId === 'sourceDocuments').subjectIds;
                // Read the persisted lines independently of the CLI. Two arbitrary
                // subjects, or a successful retry that writes another pair, cannot pass.
                const binding = (0, fulfillment_js_1.fulfillmentBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
                const movement = binding.movement;
                const source = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_source_type'));
                const quantity = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_quantity_delta'));
                const line = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentRelation)(binding, movement, 'inventory_movement_transaction_line'));
                const { rows } = await pool.query(`SELECT ${source} AS kind, ${quantity}::text AS quantity, ${line}::text AS line
          FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${source} IN ('goodsReceipt','shipment')
          ORDER BY ${source}`, [
                    world.runtime.identity.tenantId,
                    world.runtime.identity.environmentId,
                ]);
                strict_1.default.deepEqual(rows.map((row) => [row.kind, (0, arrange_js_1.canonical)(row.quantity)]), [
                    ['goodsReceipt', '7'],
                    ['shipment', '-3'],
                ]);
                strict_1.default.notEqual(rows[0].line, rows[1].line);
                for (const row of rows) {
                    strict_1.default.ok(subjects.includes(row.line), 'missing source document for ' + row.kind);
                    strict_1.default.ok(report.balances.consistentSubjectIds.includes(row.line));
                    strict_1.default.ok(report.integrity.consistentSubjectIds.includes(row.line));
                }
            }
            finally {
                await app.close();
            }
        }, { dataSizeMegabytes: 2048 });
    };
}
// Exercise the allocator separately on the real, booked receipt. These
// temporary shipment facts never leave this transaction. The actual order
// below must still go through approval, reservation, posting and reversal.
async function checkShipmentRounding(db, tenant, environment, receipt) {
    const probe = async (quantities) => {
        const tx = (0, node_crypto_1.randomUUID)();
        const args = [tenant, environment, agent_world_js_1.COMPANY, tx];
        await db.query('BEGIN');
        try {
            const { rowCount } = await db.query(`INSERT INTO platform.inventory_movement_facts
           (tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
            source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,
            effect,disposition,item_id,location_id,base_unit_id,quantity_delta,effective_at,
            recorded_at,business_day,basis_digest,unvalued_quantity_delta)
         SELECT $1,$2,$3,gen_random_uuid(),$4,operation_id,source_entity_id,$4,source_line_entity_id,
           gen_random_uuid(),source_revision,'shipment','complete',item_id,location_id,base_unit_id,
           -amount,effective_at,recorded_at,business_day,basis_digest,unvalued_quantity_delta
         FROM platform.inventory_movement_facts CROSS JOIN unnest($6::numeric[]) q(amount)
         WHERE (tenant_id,environment_id,company_id,source_record_id,effect)=($1,$2,$3,$5,'receipt')`, [...args, receipt, quantities]);
            strict_1.default.equal(rowCount, quantities.length);
            if (quantities[0] === '0.02' && quantities.length === 1) {
                // Tied instants. Inserting this shipment after the receipt is legal.
                // Inserting the receipt behind that shipment would change its cost.
                await db.query('SELECT north_star_internal.stock_require_append($1,$2,$3,$4)', args);
                await db.query('SAVEPOINT order_probe');
                await strict_1.default.rejects(db.query(`SELECT north_star_internal.stock_require_append($1,$2,$3,transaction_id)
           FROM platform.inventory_movement_facts
           WHERE (tenant_id,environment_id,company_id,source_record_id,effect)=($1,$2,$3,$4,'receipt')`, [tenant, environment, agent_world_js_1.COMPANY, receipt]), /stockAccounting\.costOrder/u, 'accepted receipt behind shipment with identical timestamps');
                await db.query('ROLLBACK TO SAVEPOINT order_probe');
                // Model a receipt released in a later accounting month. For this
                // admission check only the release date and the tied movements matter.
                const delayed = await db.query(`INSERT INTO platform.stock_accounting_releases
             (tenant_id,environment_id,company_id,transaction_id,currency_code,entry_id,accounting_instant)
           SELECT m.tenant_id,m.environment_id,m.company_id,m.transaction_id,o.currency_code,o.entry_id,
             m.effective_at+interval '1 month'
           FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_outcomes o
             USING(tenant_id,environment_id,company_id,transaction_id)
           WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_record_id,m.effect)=($1,$2,$3,$4,'receipt')`, [tenant, environment, agent_world_js_1.COMPANY, receipt]);
                strict_1.default.equal(delayed.rowCount, 1);
                await strict_1.default.rejects(db.query('SELECT north_star_internal.stock_require_append($1,$2,$3,$4)', args), /stockAccounting\.beforeFunding/u, 'shipment posted before receipt release day');
                await db.query('ROLLBACK TO SAVEPOINT order_probe');
            }
            await db.query('SELECT north_star_internal.stock_ship_relief($1,$2,$3,$4)', args);
            return (await db.query(`SELECT k.minor_delta::text AS minor,k.unit_cost,k.value_delta
         FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
         USING(tenant_id,environment_id,company_id,movement_id)
         WHERE (tenant_id,environment_id,company_id,transaction_id)=($1,$2,$3,$4)
         ORDER BY m.source_line_id`, args)).rows;
        }
        finally {
            await db.query('ROLLBACK');
        }
    };
    const exact = {
        unit_cost: { n: '13', d: '4' },
        value_delta: { n: '-13', d: '200' },
    };
    strict_1.default.deepEqual(await probe(['0.02', '0.02']), [
        { minor: '-7', ...exact },
        { minor: '-6', ...exact },
    ], 'shipment split did not assign the single residual cent in line order');
    strict_1.default.deepEqual(await probe(['0.02']), [{ minor: '-7', ...exact }], 'shipment half cent did not round up');
    strict_1.default.deepEqual((await probe(['3.5', '3.5'])).map((row) => row.minor), ['-1138', '-1137'], 'last shipment did not take exactly the remaining cents');
    await strict_1.default.rejects(probe(['7.000000000000000001']), /stockAccounting.costHoldRefused/, 'shipment consumed beyond the funded quantity');
}
// Exercise both sides against the same pool. The sale price is deliberately
// different from the cost carried by the original receipt.
async function bookAndReverseShipment(world, db, asset, costOfSales, postOnce) {
    const { tenantId, environmentId } = world.runtime.identity;
    const { notebook: item, calgary: location, lethbridge } = (0, arrange_js_1.ids)();
    const order = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
        { item, quantity: '3', price: '12.5' },
    ]);
    const orderLine = order.lines[0];
    const reservation = await world.create('reservation', {
        item_id: item,
        location_id: location,
        number: 'RSV-' + (0, node_crypto_1.randomUUID)().slice(0, 8),
        quantity: '3',
        reason: 'Reserved for shipment',
        state: agent_world_js_1.NS + ':option.reservation_state_draft',
        unit_id: 'EA',
    }, { order_line: orderLine });
    await postOnce({ recordId: reservation.recordId, expectedRevision: reservation.revision }, 'custom_step_7');
    const post = async (prior) => {
        const shipment = await world.create('shipment', {
            state: agent_world_js_1.NS + ':option.shipment_state_draft',
            kind: agent_world_js_1.NS + ':option.shipment_kind_' + (prior ? 'reversal' : 'initial'),
            effective_at: new Date().toISOString(),
            location_id: location,
            external_reference: (0, node_crypto_1.randomUUID)(),
            reason_code: prior ? 'REVERSE' : 'SHIP',
            reason_narrative: prior
                ? 'Restore the full shipment'
                : 'Fill the order',
            carrier: 'Northline Freight',
            shipping_reference_kind: agent_world_js_1.NS + ':option.shipment_shipping_reference_kind_tracking',
            shipping_reference: 'TRK-' + (0, node_crypto_1.randomUUID)().slice(0, 8),
            ...arrange_js_1.SHIP_TO,
        }, { order: order.recordId, ...(prior && { supersedes: prior.shipment }) });
        const line = await world.create('shipment_line', {
            line_number: '1',
            item_id: item,
            quantity: '3',
            unit_id: 'EA',
            reversal_of_movement_id: prior?.movement_id ?? null,
        }, {
            shipment: shipment.recordId,
            order_line: orderLine,
            reservation: reservation.recordId,
        });
        const current = await world.read('shipment', shipment.recordId);
        await postOnce({ recordId: shipment.recordId, expectedRevision: current.revision }, 'custom_step_6');
        await checkOnHand(world, prior ? '7' : '4');
        // Follow the actual shipment line to its frozen cost, decision and journal.
        // The reversal must mirror the exact movement, transaction and entry.
        const { rows } = await db.query(`SELECT m.movement_id,m.transaction_id,o.entry_id
         FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
         JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
         JOIN platform.stock_books_claims b USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.company_id=$3
          AND m.source_record_id=$4 AND m.source_line_id=$5 AND m.operation_id=$6
          AND m.effect='shipment' AND m.disposition='complete' AND m.quantity_delta=$7
          AND k.currency='CAD' AND k.minor_scale=2 AND k.minor_delta=$8
          AND o.currency_code='CAD' AND o.disposition='posted' AND o.known_minor=k.minor_delta
          AND o.movement_ids=ARRAY[m.movement_id]
          AND m.reversal_of_movement_id IS NOT DISTINCT FROM $9::uuid
          AND o.mirror_of IS NOT DISTINCT FROM $10::uuid
          AND b.original_entry_id IS NOT DISTINCT FROM $11::uuid`, [
            tenantId,
            environmentId,
            agent_world_js_1.COMPANY,
            shipment.recordId,
            line.recordId,
            agent_world_js_1.NS + ':operation.custom_step_6',
            prior ? 3 : -3,
            prior ? 975 : -975,
            prior?.movement_id ?? null,
            prior?.transaction_id ?? null,
            prior?.entry_id ?? null,
        ]);
        strict_1.default.equal(rows.length, 1, prior ? 'missing shipment cost mirror' : 'missing frozen shipment cost');
        const booked = rows[0];
        const journal = await db.query(`SELECT x.entry_id,l.account_id,l.side,l.amount::text AS amount
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,company_id,entry_id,currency_code)
        WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3 AND x.record_id=$4
          AND x.source_type_id='northstar.stock:transaction' AND x.currency_code='CAD'
        ORDER BY l.side`, [tenantId, environmentId, agent_world_js_1.COMPANY, booked.transaction_id]);
        strict_1.default.deepEqual(journal.rows, [
            {
                entry_id: booked.entry_id,
                account_id: prior ? costOfSales : asset,
                side: 'C',
                amount: '975',
            },
            {
                entry_id: booked.entry_id,
                account_id: prior ? asset : costOfSales,
                side: 'D',
                amount: '975',
            },
        ], 'shipment did not post exactly one balanced cost journal');
        const reconciled = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
        const remaining = prior ? '2275' : '1300';
        strict_1.default.deepEqual(reconciled.rows, [
            {
                currency_code: 'CAD',
                fact_minor: remaining,
                asset_minor: remaining,
                held_minor: '0',
                entitlement_minor: '2275',
                clearing_minor: '2275',
                first_movement: null,
                difference: '0',
            },
        ], 'shipment changed receipt clearing or left stock and books out of balance');
        // Simulate a damaged component in the disposable database. Roll back
        // both the discrepancy and the temporary change to the fixture guard.
        await db.query('BEGIN');
        try {
            await db.query('ALTER TABLE platform.inventory_cost_components DISABLE TRIGGER inventory_component_immutable');
            const changed = await db.query(`UPDATE platform.inventory_cost_components SET minor_delta=minor_delta+1
         WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)`, [tenantId, environmentId, agent_world_js_1.COMPANY, booked.movement_id]);
            strict_1.default.equal(changed.rowCount, 1);
            const broken = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
            strict_1.default.equal(broken.rows[0]?.first_movement, booked.movement_id, 'reconciliation did not name the damaged shipment movement');
            if (!prior) {
                // Add a zero-cent line sorting first in the disposable transaction.
                // The mismatched pair still identifies only the other movement.
                const earlier = '00000000-0000-4000-8000-000000000001';
                const scope = [
                    tenantId,
                    environmentId,
                    agent_world_js_1.COMPANY,
                    booked.movement_id,
                    earlier,
                ];
                await db.query(`INSERT INTO platform.inventory_movement_facts
           (tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
            source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,
            effect,disposition,item_id,location_id,base_unit_id,quantity_delta,effective_at,
            recorded_at,business_day,basis_digest,unvalued_quantity_delta)
           SELECT tenant_id,environment_id,company_id,$5,transaction_id,operation_id,
             source_entity_id,source_record_id,source_line_entity_id,$5,source_revision,
             effect,disposition,item_id,location_id,base_unit_id,-0.0001,effective_at,
             recorded_at-interval '1 microsecond',business_day,basis_digest,unvalued_quantity_delta
           FROM platform.inventory_movement_facts m
           WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)`, scope);
                await db.query(`INSERT INTO platform.inventory_cost_components
           SELECT tenant_id,environment_id,company_id,$5,currency,minor_scale,0,
             north_star_internal.stock_rational_of(-0.0001),unit_cost,north_star_internal.stock_rational_of(-0.000325)
           FROM platform.inventory_cost_components
           WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)`, scope);
                await db.query('ALTER TABLE platform.stock_accounting_outcomes DISABLE TRIGGER immutable');
                await db.query(`UPDATE platform.stock_accounting_outcomes SET movement_ids=array_prepend($5::uuid,movement_ids)
            WHERE (tenant_id,environment_id,company_id,transaction_id)=($1,$2,$3,$4)`, [tenantId, environmentId, agent_world_js_1.COMPANY, booked.transaction_id, earlier]);
                const precise = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.equal(precise.rows[0]?.first_movement, booked.movement_id, 'reconciliation blamed the intact line before a specific broken pair');
            }
            if (prior) {
                const lost = await db.query(`UPDATE platform.inventory_cost_components SET minor_delta=0
           WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND movement_id IN ($4,$5)`, [
                    tenantId,
                    environmentId,
                    agent_world_js_1.COMPANY,
                    prior.movement_id,
                    booked.movement_id,
                ]);
                strict_1.default.equal(lost.rowCount, 2);
                const net = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.equal(net.rows[0]?.difference, '0');
                strict_1.default.equal(net.rows[0]?.first_movement, prior.movement_id, 'offsetting zeroed components hid both posted journals');
            }
        }
        finally {
            await db.query('ROLLBACK');
        }
        return { ...booked, shipment: shipment.recordId };
    };
    const issued = await post();
    const receiptGuard = () => db.query(`SELECT north_star_internal.stock_require_receipt_returnable($1,$2,$3,transaction_id)
     FROM platform.inventory_movement_facts
     WHERE (tenant_id,environment_id,company_id,effect)=($1,$2,$3,'receipt')`, [tenantId, environmentId, agent_world_js_1.COMPANY]);
    await strict_1.default.rejects(receiptGuard(), /stockAccounting\.receiptInUse/u, 'outstanding shipment permitted removing a consumed receipt');
    const restored = await post(issued);
    // A stock restoration held outside the ledger cannot fund a receipt
    // reversal. Simulate that missing release in a rollback-only fixture.
    await db.query('BEGIN');
    try {
        await db.query('ALTER TABLE platform.stock_accounting_outcomes DISABLE TRIGGER immutable');
        const held = await db.query(`UPDATE platform.stock_accounting_outcomes
       SET disposition='held',hold_reason='missingMap',entry_id=NULL
       WHERE (tenant_id,environment_id,company_id,transaction_id)=($1,$2,$3,$4)`, [tenantId, environmentId, agent_world_js_1.COMPANY, restored.transaction_id]);
        strict_1.default.equal(held.rowCount, 1);
        await strict_1.default.rejects(receiptGuard(), /stockAccounting\.receiptInUse/u, 'unreleased shipment restoration funded a receipt reversal');
    }
    finally {
        await db.query('ROLLBACK');
    }
    strict_1.default.equal((await receiptGuard()).rowCount, 1);
    strict_1.default.notEqual(restored.entry_id, issued.entry_id);
    // Reversing a shipment reopens its reservation. Release that commitment
    // before the purchase reversal removes all seven units.
    const active = await world.read('reservation', reservation.recordId);
    strict_1.default.equal(active.values[agent_world_js_1.NS + ':field.reservation_state'], agent_world_js_1.NS + ':option.reservation_state_active');
    await postOnce({ recordId: active.recordId, expectedRevision: active.revision }, 'custom_step_8');
}
(0, node_test_1.default)('released order actions book and fully reverse a renamed receipt once each and reconcile stock to clearing', { timeout: 900_000 }, async () => {
    const source = (0, configured_order_source_js_1.configuredOrderSource)(true, 'linked');
    strict_1.default.ok(!JSON.stringify(source).includes(agent_world_js_1.NS + ':relation.goods_receipt_line_order_line'));
    source.operations.find((op) => op.operationId === agent_world_js_1.NS + ':operation.custom_step_6').stockBinding = {
        bindingVersion: 'stockAccounting/v1',
        familyId: agent_world_js_1.NS + ':entity.shipment',
        effect: 'shipment',
        assetRole: 'northstar.ledger:role.inventory_asset',
        counterRole: 'northstar.ledger:role.cost_of_sales',
    };
    const compiledApplication = (0, application_before_stock_count_workflow_js_1.singleTransitionApplication)(source).release;
    await (0, postgres_js_1.withEphemeralPostgres)('order-receipt-books', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication,
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
            tenantSlug: 'receipt-books',
        });
        try {
            const base = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, 'receipt-books');
            const world = {
                ...base,
                create: createWithRenamedFields(base, 'linked'),
            };
            const { tenantId, environmentId } = world.runtime.identity;
            const db = await pool.connect();
            try {
                await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenantId, environmentId]);
                await db.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
                await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [agent_world_js_1.COMPANY]);
                const asset = (0, node_crypto_1.randomUUID)(), clearing = (0, node_crypto_1.randomUUID)(), costOfSales = (0, node_crypto_1.randomUUID)();
                for (const [account, role] of [
                    [asset, 'inventory_asset'],
                    [clearing, 'accrued_liability'],
                    [costOfSales, 'cost_of_sales'],
                ])
                    await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [
                        agent_world_js_1.COMPANY,
                        account,
                        role + account.slice(0, 4),
                        'northstar.ledger:role.' + role,
                    ]);
                await db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [agent_world_js_1.COMPANY, asset, clearing]);
                const designate = (account) => db.query('SELECT north_star_internal.stock_designate_cost_of_sales($1,$2)', [agent_world_js_1.COMPANY, account]);
                await strict_1.default.rejects(designate(asset), /stockAccounting.unavailable/, 'accepted the inventory asset as a cost of sales account');
                await designate(costOfSales);
                await designate(costOfSales);
                // The order price must not substitute for the actual cost on the
                // receipt. Only the renamed CAD 3.25 rate yields CAD 22.75.
                const { input, order, orderLine } = await draftSeven(world, '3');
                const assertStoredOrigin = async (receiptId) => {
                    const lineTable = (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, storage_js_1.physicalNameFor)('table', agent_world_js_1.NS + ':entity.goods_receipt_line'));
                    const link = (id) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, storage_js_1.physicalNameFor)('column', id + '/target-record-id'));
                    const stored = await db.query(`SELECT ${link(configured_order_source_js_1.customReceiptOrigin)} AS origin
                   FROM north_star_module.${lineTable}
                  WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
                    AND ${link(agent_world_js_1.NS + ':relation.goods_receipt_line_receipt')}=$4 AND archived_at IS NULL`, [tenantId, environmentId, agent_world_js_1.COMPANY, receiptId]);
                    strict_1.default.deepEqual(stored.rows, [{ origin: orderLine }]);
                };
                const postOnce = async (command, operation = 'custom_step_0') => {
                    const key = (0, node_crypto_1.randomUUID)();
                    const submit = () => world.invoke(operation, command, { idempotencyKey: key });
                    const first = await submit();
                    strict_1.default.equal(first.operationId, agent_world_js_1.NS + ':operation.' + operation);
                    strict_1.default.equal(first.outcome, 'succeeded');
                    strict_1.default.ok(first.trust?.invocationId);
                    const retry = await submit();
                    strict_1.default.equal(retry.outcome, 'succeeded');
                    strict_1.default.deepEqual(retry.trust, first.trust);
                    const receipts = await db.query(`SELECT idempotency_key,invocation_id FROM platform.semantic_operation_receipts
                WHERE tenant_id=$1 AND environment_id=$2 AND (invocation_id=$3 OR idempotency_key=$4)`, [tenantId, environmentId, first.trust.invocationId, key]);
                    strict_1.default.deepEqual(receipts.rows, [
                        {
                            idempotency_key: key,
                            invocation_id: first.trust.invocationId,
                        },
                    ]);
                };
                await strict_1.default.doesNotReject(postOnce(input), 'receipt post or replay lost the selected cost');
                await checkOnHand(world, '7');
                await assertStoredOrigin(input.recordId);
                await checkReceiptCostViews(world, order);
                const stored = await db.query(`SELECT l.account_id, l.side, l.amount::text AS amount
          FROM platform.inventory_movement_facts m
          JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.record_id)=(m.tenant_id,m.environment_id,m.company_id,m.transaction_id)
          JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)
          WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.company_id=$3 AND m.source_record_id=$4
          ORDER BY l.line_number`, [tenantId, environmentId, agent_world_js_1.COMPANY, input.recordId]);
                strict_1.default.deepEqual(stored.rows, [
                    { account_id: asset, side: 'D', amount: '2275' },
                    { account_id: clearing, side: 'C', amount: '2275' },
                ]);
                const result = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.deepEqual(result.rows, [
                    {
                        currency_code: 'CAD',
                        fact_minor: '2275',
                        asset_minor: '2275',
                        held_minor: '0',
                        entitlement_minor: '2275',
                        clearing_minor: '2275',
                        first_movement: null,
                        difference: '0',
                    },
                ]);
                await checkShipmentRounding(db, tenantId, environmentId, input.recordId);
                await bookAndReverseShipment(world, db, asset, costOfSales, postOnce);
                const original = await db.query(`SELECT movement_id, transaction_id FROM platform.inventory_movement_facts
               WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND source_record_id=$4
                 AND effect='receipt' AND quantity_delta=7`, [tenantId, environmentId, agent_world_js_1.COMPANY, input.recordId]);
                strict_1.default.equal(original.rows.length, 1);
                const { movement_id: movement, transaction_id: transaction } = original.rows[0];
                const { notebook: item, calgary: location } = (0, arrange_js_1.ids)();
                const reversal = await world.create('goods_receipt', {
                    state: agent_world_js_1.NS + ':option.goods_receipt_state_draft',
                    kind: agent_world_js_1.NS + ':option.goods_receipt_kind_reversal',
                    effective_at: new Date().toISOString(),
                    location_id: location,
                    reason_code: 'REVERSE',
                    reason_narrative: 'Reverse the entire receipt',
                }, { order, supersedes: input.recordId });
                await world.create('goods_receipt_line', {
                    line_number: '1',
                    item_id: item,
                    quantity: '-7',
                    unit_id: 'EA',
                    cost_status: agent_world_js_1.NS + ':option.goods_receipt_line_cost_status_absent',
                    unit_cost: null,
                    currency: null,
                    reversal_of_movement_id: movement,
                }, { receipt: reversal.recordId, order_line: orderLine });
                const current = await world.read('goods_receipt', reversal.recordId);
                await postOnce({
                    recordId: reversal.recordId,
                    expectedRevision: current.revision,
                });
                await checkOnHand(world, '0');
                await assertStoredOrigin(reversal.recordId);
                // Join the exact inverse to the original transaction and retired
                // clearing entitlement. A zero net journal alone cannot prove either.
                const reversed = await db.query(`SELECT l.account_id, l.side, l.amount::text AS amount
               FROM platform.inventory_movement_facts m
               JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
               JOIN platform.stock_clearing_retirements r
                 ON (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id,r.reversal_movement_id,r.reversal_entry_id)
                  = (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.reversal_of_movement_id,m.movement_id,o.entry_id)
               JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id)
                  = (o.tenant_id,o.environment_id,o.company_id,o.entry_id)
               WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.company_id=$3 AND m.source_record_id=$4
                 AND m.reversal_of_movement_id=$5 AND o.mirror_of=$6 AND m.quantity_delta=-7
                 AND o.currency_code='CAD' AND o.disposition='posted'
               ORDER BY l.line_number`, [
                    tenantId,
                    environmentId,
                    agent_world_js_1.COMPANY,
                    reversal.recordId,
                    movement,
                    transaction,
                ]);
                strict_1.default.deepEqual(reversed.rows, [
                    { account_id: asset, side: 'C', amount: '2275' },
                    { account_id: clearing, side: 'D', amount: '2275' },
                ], 'missing mirror of the configured receipt');
                const final = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
                strict_1.default.deepEqual(final.rows, [
                    {
                        currency_code: 'CAD',
                        fact_minor: '0',
                        asset_minor: '0',
                        held_minor: '0',
                        entitlement_minor: '0',
                        clearing_minor: '0',
                        first_movement: null,
                        difference: '0',
                    },
                ]);
                // A live supplier bill with a nonzero charge forces valuation to
                // follow the receipt's own order line. A draft alone skips this join.
                const charged = await draftSeven({
                    ...world,
                    create: (local, values, ...rest) => world.create(local, local === 'purchase_order'
                        ? { ...values, freight_amount: '7' }
                        : values, ...rest),
                });
                await postOnce(charged.input);
                const bill = await world.create('vendor_bill', {
                    state: agent_world_js_1.NS + ':option.vendor_bill_state_draft',
                    bill_date: new Date().toISOString(),
                    supplier_total: '29.75',
                    supplier_invoice_number: 'FREIGHT-' + (0, node_crypto_1.randomUUID)(),
                }, { order: charged.order });
                const billed = await world.invoke('vendor_bill_post', {
                    recordId: bill.recordId,
                    expectedRevision: bill.revision,
                });
                strict_1.default.equal(billed.outcome, 'succeeded');
                const landed = await costViewReader(world)('inventory_value_get', (0, arrange_js_1.ids)().notebook).catch((cause) => {
                    throw new Error('valuation could not follow the configured order line', { cause });
                });
                strict_1.default.equal(landed[agent_world_js_1.NS + ':metric.landed_cost_coverage'], 'Operational estimate · Allocated by actual receipt value');
                strict_1.default.equal(landed[agent_world_js_1.NS + ':metric.inventory_value'], 'CAD 29.75');
            }
            finally {
                db.release(true);
            }
        }
        finally {
            await app.close();
        }
    }, { dataSizeMegabytes: 2048 });
});
