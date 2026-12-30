"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial-2
require("../helpers/use-orders-design.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const metric = (record, key) => record.values[`${ns}:metric.${key}`];
const refusedWith = (code) => (error) => error.code === code;
// A stored quantity reads with its column's scale (`5.000000000000000000`);
// the received and open figures are computed, canonical decimals.
const canonical = (value) => typeof value === 'string' && value.includes('.')
    ? value.replace(/0+$/u, '').replace(/\.$/u, '')
    : value;
(0, node_test_1.default)('PURCHASING-PARITY: a received order is never cancelled; a line’s open remainder closes with a reason, then the order closes', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const query = (queryId, args) => fixture.app.runtime.entry.run({ headers: {} }, (view) => {
            const definition = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.${queryId}`);
            return fixture.app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: definition.queryId,
                arguments: {
                    ...args,
                    [definition.legalEntityScope.operand.parameterId]: fixture.scope,
                },
            });
        });
        const order = async (orderId) => {
            const read = await query('purchase_order_get', {
                recordId: orderId,
                includeArchived: false,
            });
            const record = read.records[0];
            return {
                revision: record.revision,
                state: String(record.values[`${ns}:derived_state_field.machine.purchase_order_lifecycle`]).split('.purchase_order_')[1],
            };
        };
        // Ordered, received and still open, per line, as the order page reads
        // them.
        const progress = async (orderId) => (await query('commercial_purchase_order_lines', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [],
                relationLabels: [],
                parentScope: {
                    relationId: `${ns}:relation.purchase_order_line_order`,
                    recordId: orderId,
                },
            },
        })).records.map((record) => [
            canonical(record.values[`${ns}:field.purchase_order_line_ordered_quantity`]),
            metric(record, 'received'),
            metric(record, 'open_to_receive'),
        ]);
        const released = async () => {
            const created = await fixture.create('purchase_order', {
                supplier_party_id: fixture.customer,
                order_date: new Date().toISOString(),
                expected_date: null,
                currency: 'CAD',
                notes: null,
            });
            const line = await fixture.create('purchase_order_line', {
                line_number: '1',
                item_id: fixture.item,
                ordered_quantity: '5',
                unit_price: null,
            }, { order: created.recordId });
            const release = await fixture.invoke('purchase_order_release', {
                recordId: created.recordId,
                expectedRevision: created.revision,
            });
            strict_1.default.equal(release.outcome, 'succeeded');
            return { orderId: created.recordId, line };
        };
        const lifecycle = async (action, orderId) => fixture.invoke(`purchase_order_${action}`, {
            recordId: orderId,
            expectedRevision: (await order(orderId)).revision,
        });
        const partly = await released();
        strict_1.default.deepEqual(await progress(partly.orderId), [['5', '0', '5']]);
        // Two of five arrive.
        const receipt = await fixture.create('goods_receipt', {
            state: `${ns}:option.goods_receipt_state_draft`,
            kind: `${ns}:option.goods_receipt_kind_initial`,
            effective_at: new Date().toISOString(),
            location_id: fixture.location,
            reason_code: 'RECEIVE',
            reason_narrative: 'Partial delivery',
        }, { order: partly.orderId });
        await fixture.create('goods_receipt_line', {
            line_number: '1',
            item_id: fixture.item,
            quantity: '2',
            unit_id: 'EA',
            cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
            unit_cost: null,
            currency: null,
            reversal_of_movement_id: null,
        }, { receipt: receipt.recordId, order_line: partly.line.recordId });
        const posted = await fixture.invoke('goods_receipt_post', {
            recordId: receipt.recordId,
            expectedRevision: receipt.revision,
        });
        strict_1.default.equal(posted.outcome, 'succeeded');
        strict_1.default.deepEqual(await progress(partly.orderId), [['5', '2', '3']]);
        // Received goods are never cancelled away, and three are still open.
        await strict_1.default.rejects(lifecycle('cancel', partly.orderId), refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'));
        await strict_1.default.rejects(lifecycle('close', partly.orderId), refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'));
        strict_1.default.equal((await order(partly.orderId)).state, 'released');
        const closeInput = {
            recordId: partly.line.recordId,
            expectedRevision: partly.line.revision,
            arguments: { reason: 'Supplier discontinued the rest' },
        };
        const requestKey = (0, node_crypto_1.randomUUID)();
        const amended = await fixture.invoke('purchase_order_line_amend', closeInput, requestKey);
        strict_1.default.equal(amended.outcome, 'succeeded');
        strict_1.default.deepEqual((await fixture.invoke('purchase_order_line_amend', closeInput, requestKey)).trust, amended.trust);
        strict_1.default.deepEqual(await progress(partly.orderId), [['2', '2', '0']]);
        strict_1.default.equal((await lifecycle('close', partly.orderId)).outcome, 'succeeded');
        strict_1.default.equal((await order(partly.orderId)).state, 'closed');
        // Reopened, it is still an order with receipts: cancel stays refused.
        strict_1.default.equal((await lifecycle('reopen', partly.orderId)).outcome, 'succeeded');
        await strict_1.default.rejects(lifecycle('cancel', partly.orderId), refusedWith('RECEIPT_QUANTITY_OUT_OF_BOUNDS'));
        const untouched = await released();
        await strict_1.default.rejects(fixture.invoke('purchase_order_line_amend', {
            recordId: untouched.line.recordId,
            expectedRevision: untouched.line.revision,
            arguments: { reason: 'Close remainder', quantity: '4' },
        }), refusedWith('INVENTORY_POSTING_INPUT_INVALID'));
        strict_1.default.deepEqual(await progress(untouched.orderId), [['5', '0', '5']]);
        // An order with nothing received cancels, through the same route.
        strict_1.default.equal((await lifecycle('cancel', untouched.orderId)).outcome, 'succeeded');
        strict_1.default.equal((await order(untouched.orderId)).state, 'cancelled');
        // CANCELLED-ASKS-1: nothing of it is still to arrive.
        strict_1.default.deepEqual(await progress(untouched.orderId), [['5', '0', '0']], 'a cancelled purchase order still waits for goods');
        // The same of a sales order: 5 to ship, cancelled 0.
        const sale = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${ns}:option.sales_order_payment_terms_net_30`,
            ship_to_name: 'Receiving dock',
            ship_to_street: '100 Industrial Way',
            ship_to_city: 'Calgary',
            ship_to_region: 'AB',
            ship_to_postal_code: 'T2P 0A1',
            ship_to_country: 'Canada',
        });
        await fixture.create('sales_order_line', {
            line_number: '1',
            item_id: fixture.item,
            unit_id: 'EA',
            ordered_quantity: '5',
            unit_price: '12.5',
        }, { order: sale.recordId });
        const toShip = async () => (await query('fulfillment_order_lines', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [],
                relationLabels: [],
                parentScope: {
                    relationId: `${ns}:relation.sales_order_line_order`,
                    recordId: sale.recordId,
                },
            },
        })).records.map((record) => metric(record, 'open_to_ship'));
        strict_1.default.deepEqual(await toShip(), ['5']);
        const dropped = await fixture.invoke('sales_order_draft_cancel', {
            recordId: sale.recordId,
            expectedRevision: sale.revision,
        });
        strict_1.default.equal(dropped.outcome, 'succeeded');
        strict_1.default.deepEqual(await toShip(), ['0'], 'a cancelled sales order still has goods to ship');
        // What has arrived re-enters current authority over the receiving
        // projection: withheld, neither received nor open is stated.
        await fixture.measure('deny', undefined, undefined, 'purchase_order_received_read');
        strict_1.default.deepEqual(await progress(partly.orderId), [['2', null, null]]);
        await fixture.measure('allow', undefined, undefined, 'purchase_order_received_read');
        strict_1.default.deepEqual(await progress(partly.orderId), [['2', '2', '0']]);
    });
});
(0, node_test_1.default)('X30 retirement refuses while either legacy request family has pending rows', { timeout: 120_000 }, async () => {
    const migrations = await (0, migrations_js_1.loadMigrations)('db/migrations');
    const retirementIndex = migrations.findIndex((entry) => entry.name.endsWith('_refuse_pending_legacy_approvals.sql'));
    strict_1.default.ok(retirementIndex >= 0);
    const ns = 'northstar.app';
    const approval = 'north_star_module.' +
        (0, index_js_1.physicalNameFor)('table', ns + ':entity.purchase_order_approval');
    const amendment = 'north_star_module.' +
        (0, index_js_1.physicalNameFor)('table', ns + ':entity.purchase_order_amendment');
    const state = (0, index_js_1.physicalNameFor)('column', ns + ':field.purchase_order_approval_state');
    await (0, postgres_js_1.withEphemeralPostgres)('approval-retirement', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, migrations.slice(0, retirementIndex));
            await client.query('CREATE SCHEMA IF NOT EXISTS north_star_module');
            await client.query(`CREATE TABLE ${approval} (${state} text, archived_at timestamptz)`);
            await client.query(`CREATE TABLE ${amendment} (archived_at timestamptz)`);
            await client.query(`INSERT INTO ${approval} VALUES ($1, NULL)`, [
                ns + ':option.purchase_order_approval_state_pending',
            ]);
            const retire = () => (0, migrations_js_1.runMigrations)(client, migrations.slice(0, retirementIndex + 1));
            await strict_1.default.rejects(retire, { code: '55000', message: /Legacy purchase approvals are pending/u }, 'X30 reset accepted a pending legacy approval');
            await client.query(`UPDATE ${approval} SET ${state} = $1`, [
                ns + ':option.purchase_order_approval_state_rejected',
            ]);
            await client.query(`INSERT INTO ${amendment} VALUES (NULL)`);
            await strict_1.default.rejects(retire, { code: '55000', message: /Legacy purchase amendments are pending/u }, 'X30 reset accepted a pending legacy amendment');
            await client.query(`UPDATE ${amendment} SET archived_at = transaction_timestamp()`);
            await retire();
            strict_1.default.equal((await client.query(`SELECT count(*)::int AS count FROM ${approval}`))
                .rows[0]?.count, 1);
            strict_1.default.equal((await client.query(`SELECT count(*)::int AS count FROM ${amendment}`)).rows[0]?.count, 1);
        }
        finally {
            client.release();
        }
    });
});
