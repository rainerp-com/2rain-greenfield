"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const metric = (record, key) => record.values[`${ns}:metric.${key}`];
(0, node_test_1.default)('ruling B: line amounts and order totals are read exactly, half up per line, from each line and charge own frozen figures', { timeout: 300_000 }, async () => {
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
        const totals = async (orderId) => {
            const read = await query('commercial_order_get', {
                recordId: orderId,
                includeArchived: false,
            });
            strict_1.default.equal(read.outcome, 'exact');
            return Object.fromEntries(['order_subtotal', 'order_charges', 'order_tax', 'order_total'].map((key) => [key, metric(read.records[0], key)]));
        };
        const pricedLines = async (orderId) => (await query('commercial_order_lines', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [
                    {
                        fieldId: `${ns}:field.sales_order_line_line_number`,
                        direction: 'ascending',
                    },
                ],
                relationLabels: [],
                parentScope: {
                    relationId: `${ns}:relation.sales_order_line_order`,
                    recordId: orderId,
                },
            },
        })).records.map((record) => [
            metric(record, 'line_amount'),
            metric(record, 'line_tax'),
            metric(record, 'price_basis'),
        ]);
        const order = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            freight_amount: '25',
            freight_tax_code_id: fixture.taxCode,
            freight_tax_rate_percent: '5',
            other_fee_amount: '10',
            other_fee_tax_code_id: null,
            other_fee_tax_rate_percent: null,
        });
        const line = (values) => fixture.create('sales_order_line', { item_id: fixture.item, unit_id: 'EA', ...values }, { order: order.recordId });
        // 3 × 12.50 less 10% = 33.75; 5% tax 1.6875 → 1.69; at its list price.
        await line({
            line_number: '1',
            ordered_quantity: '3',
            unit_price: '12.5',
            list_price: '12.5',
            discount_percent: '10',
            tax_code_id: fixture.taxCode,
            tax_rate_percent: '5',
        });
        // 0.5 × 19.95 = 9.975 → 9.98, untaxed; a price changed by hand.
        await line({
            line_number: '2',
            ordered_quantity: '0.5',
            unit_price: '19.95',
            list_price: '12.5',
            discount_percent: null,
            tax_code_id: null,
            tax_rate_percent: null,
        });
        strict_1.default.deepEqual(await pricedLines(order.recordId), [
            ['33.75', '1.69', 'Item price'],
            ['9.98', '0.00', 'Manual price'],
        ]);
        // Subtotal 43.73; freight 25 (+1.25 tax) and an untaxed fee of 10.
        strict_1.default.deepEqual(await totals(order.recordId), {
            order_subtotal: '43.73',
            order_charges: '35.00',
            order_tax: '2.94',
            order_total: '81.67',
        });
        // A figure that cannot be stated makes every total it feeds unknown:
        // a line with a tax code but no frozen rate.
        await line({
            line_number: '3',
            ordered_quantity: '1',
            unit_price: '13',
            list_price: null,
            discount_percent: null,
            tax_code_id: fixture.taxCode,
            tax_rate_percent: null,
        });
        strict_1.default.deepEqual((await pricedLines(order.recordId))[2], [
            null,
            null,
            'Manual price',
        ]);
        strict_1.default.deepEqual(await totals(order.recordId), {
            order_subtotal: null,
            order_charges: null,
            order_tax: null,
            order_total: null,
        });
        // Totals re-enter current authority: without line read they are not
        // computed from lines the caller may no longer see.
        await fixture.measure('deny', undefined, undefined, 'sales_order_line_read');
        await strict_1.default.rejects(totals(order.recordId));
        await fixture.measure('allow', undefined, undefined, 'sales_order_line_read');
        strict_1.default.equal((await totals(order.recordId)).order_total, null);
    });
});
(0, node_test_1.default)('PURCHASING-PARITY: a purchase order states the same figures from its own terms, lines and charges', { timeout: 300_000 }, async () => {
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
        const totals = async (orderId) => {
            const read = await query('commercial_purchase_order_get', {
                recordId: orderId,
                includeArchived: false,
            });
            strict_1.default.equal(read.outcome, 'exact');
            return Object.fromEntries(['order_subtotal', 'order_charges', 'order_tax', 'order_total'].map((key) => [key, metric(read.records[0], key)]));
        };
        const pricedLines = async (orderId) => (await query('commercial_purchase_order_lines', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                search: '',
                sort: [
                    {
                        fieldId: `${ns}:field.purchase_order_line_line_number`,
                        direction: 'ascending',
                    },
                ],
                relationLabels: [],
                parentScope: {
                    relationId: `${ns}:relation.purchase_order_line_order`,
                    recordId: orderId,
                },
            },
        })).records.map((record) => [
            metric(record, 'line_amount'),
            metric(record, 'line_tax'),
            // A purchase line has no list price, so no price basis is stated.
            Object.hasOwn(record.values, `${ns}:metric.price_basis`),
        ]);
        const order = await fixture.create('purchase_order', {
            supplier_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
            tax_code_id: fixture.taxCode,
            freight_amount: '25',
            freight_tax_code_id: fixture.taxCode,
            freight_tax_rate_percent: '5',
            other_fee_amount: '10',
            other_fee_tax_code_id: null,
            other_fee_tax_rate_percent: null,
        });
        const line = (values) => fixture.create('purchase_order_line', { item_id: fixture.item, ...values }, { order: order.recordId });
        // 3 × 12.50 less 10% = 33.75; 5% tax 1.6875 → 1.69.
        await line({
            line_number: '1',
            ordered_quantity: '3',
            unit_price: '12.5',
            discount_percent: '10',
            tax_code_id: fixture.taxCode,
            tax_rate_percent: '5',
        });
        // 2.5 × 3.99 = 9.975 → 9.98, untaxed.
        await line({
            line_number: '2',
            ordered_quantity: '2.5',
            unit_price: '3.99',
            discount_percent: null,
            tax_code_id: null,
            tax_rate_percent: null,
        });
        strict_1.default.deepEqual(await pricedLines(order.recordId), [
            ['33.75', '1.69', false],
            ['9.98', '0.00', false],
        ]);
        strict_1.default.deepEqual(await totals(order.recordId), {
            order_subtotal: '43.73',
            order_charges: '35.00',
            order_tax: '2.94',
            order_total: '81.67',
        });
        // An unpriced line (no unit cost) makes every total it feeds unknown.
        await line({
            line_number: '3',
            ordered_quantity: '1',
            unit_price: null,
            discount_percent: null,
            tax_code_id: null,
            tax_rate_percent: null,
        });
        strict_1.default.deepEqual((await pricedLines(order.recordId))[2], [
            null,
            null,
            false,
        ]);
        strict_1.default.equal((await totals(order.recordId)).order_total, null);
        // Totals re-enter current authority over the lines.
        await fixture.measure('deny', undefined, undefined, 'purchase_order_line_read');
        await strict_1.default.rejects(totals(order.recordId));
        await fixture.measure('allow', undefined, undefined, 'purchase_order_line_read');
        strict_1.default.equal((await totals(order.recordId)).order_total, null);
    });
});
