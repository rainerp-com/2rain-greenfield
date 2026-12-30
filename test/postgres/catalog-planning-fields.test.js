"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-389 (estimate 168 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
/**
 * BOM-6a on real PostgreSQL, through the real gateways: the item's lead time
 * and preferred supplier are two nullable columns the materializer added;
 * they are written by the item's own update and read back by the planning
 * read beside the reorder levels and rule; unset reads as unstated, never 0;
 * the item get and list -- which every current page, form, picker and List
 * reads -- never carry them. Every expectation is checked against the stored
 * row, not against the read under test.
 */
const ns = 'northstar.app';
const LEAD_TIME = `${ns}:field.item_lead_time_days`;
const SUPPLIER = `${ns}:field.item_preferred_supplier_id`;
async function itemStorage() {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const item = target.entities.find((value) => value.entityId === `${ns}:entity.item`);
    return {
        table: (0, fulfillment_js_1.fulfillmentTable)(item),
        lead: (0, fulfillment_js_1.fulfillmentColumn)(item, 'item_lead_time_days'),
        supplier: (0, fulfillment_js_1.fulfillmentColumn)(item, 'item_preferred_supplier_id'),
        point: (0, fulfillment_js_1.fulfillmentColumn)(item, 'item_reorder_point'),
    };
}
async function stored(fixture, itemId) {
    const s = await itemStorage();
    return (await fixture.pool.query(`SELECT revision::text AS revision, "${s.lead}"::text AS lead,
              "${s.supplier}" AS supplier, "${s.point}"::text AS point
         FROM ${s.table} WHERE record_id = $1`, [itemId])).rows[0];
}
/** The item's row in the planning read (one page; the demo has few items). */
async function planning(fixture, itemId) {
    const record = (await read(fixture, 'item_planning_list', { includeArchived: false })).find((value) => value.recordId === itemId);
    strict_1.default.ok(record, 'the item is in the planning read');
    return record;
}
async function read(fixture, local, args) {
    return fixture.app.runtime.entry.run({ headers: {} }, async (view) => (await fixture.app.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}:query.${local}`,
        arguments: args,
    })).records);
}
/** The refusal a write raised: its code, message and subject. */
async function refusalOf(run) {
    try {
        const result = await run();
        strict_1.default.fail(`the write was not refused: ${JSON.stringify(result)}`);
    }
    catch (error) {
        if (error instanceof strict_1.default.AssertionError)
            throw error;
        const caught = error;
        return {
            code: String(caught.code ?? error),
            message: String(caught.message ?? ''),
            subject: String(caught.subjectId ?? ''),
        };
    }
}
async function update(fixture, itemId, patch) {
    const { revision } = await stored(fixture, itemId);
    return fixture.invoke('item_update', {
        recordId: itemId,
        expectedRevision: Number(revision),
        patch,
    });
}
(0, node_test_1.default)('BOM-6a: lead time and preferred supplier are stored nullable, written by the item update, read by the planning read only, unset never zero', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        // The materializer's two columns: an integer and a text, both nullable.
        const s = await itemStorage();
        const [schema, table] = s.table
            .split('.')
            .map((part) => part.replace(/^"|"$/gu, ''));
        const columns = (await fixture.pool.query(`SELECT column_name, data_type, is_nullable, column_default
             FROM information_schema.columns
            WHERE table_schema = $1 AND table_name = $2
              AND column_name = ANY($3::text[])
            ORDER BY column_name`, [schema, table, [s.lead, s.supplier]])).rows;
        strict_1.default.equal(columns.length, 2, JSON.stringify(columns));
        const lead = columns.find((c) => c.column_name === s.lead);
        const supplier = columns.find((c) => c.column_name === s.supplier);
        strict_1.default.match(lead.data_type, /integer|bigint|numeric/u);
        strict_1.default.equal(lead.is_nullable, 'YES');
        strict_1.default.equal(lead.column_default, null);
        strict_1.default.match(supplier.data_type, /text|character varying/u);
        strict_1.default.equal(supplier.is_nullable, 'YES');
        strict_1.default.equal(supplier.column_default, null);
        // Unset: the stored row holds nothing and the planning read says so.
        const before = await stored(fixture, fixture.item);
        strict_1.default.equal(before.lead, null);
        strict_1.default.equal(before.supplier, null);
        const unset = await planning(fixture, fixture.item);
        strict_1.default.equal(unset.recordId, fixture.item);
        strict_1.default.equal(unset.values[LEAD_TIME], null, 'unset lead time read as 0');
        strict_1.default.equal(unset.values[SUPPLIER], null);
        // Written by the item's own update, read back by the planning read
        // beside the item's reorder point, equal to the stored row.
        const written = await update(fixture, fixture.item, {
            [LEAD_TIME]: '14',
            [SUPPLIER]: fixture.customer,
            [`${ns}:field.item_reorder_point`]: '20',
        });
        strict_1.default.equal(written.outcome, 'succeeded', JSON.stringify(written));
        const row = await stored(fixture, fixture.item);
        strict_1.default.equal(row.lead, '14');
        strict_1.default.equal(row.supplier, fixture.customer);
        const planned = await planning(fixture, fixture.item);
        strict_1.default.equal(String(planned.values[LEAD_TIME]), row.lead);
        strict_1.default.equal(planned.values[SUPPLIER], row.supplier);
        strict_1.default.equal(Number(planned.values[`${ns}:field.item_reorder_point`]), Number(row.point));
        // Whole days only: a fraction is refused as an invalid field value,
        // naming the lead time, and nothing is written.
        const fraction = await refusalOf(() => update(fixture, fixture.item, { [LEAD_TIME]: '2.5' }));
        strict_1.default.equal(fraction.code, 'MODULE_FIELD_VALUE_INVALID');
        strict_1.default.equal(fraction.subject, LEAD_TIME);
        strict_1.default.equal((await stored(fixture, fixture.item)).lead, '14');
        // Cleared, it is unstated again -- not zero.
        const cleared = await update(fixture, fixture.item, {
            [LEAD_TIME]: null,
        });
        strict_1.default.equal(cleared.outcome, 'succeeded', JSON.stringify(cleared));
        strict_1.default.equal((await stored(fixture, fixture.item)).lead, null);
        strict_1.default.equal((await planning(fixture, fixture.item)).values[LEAD_TIME], null);
        // The reads every current screen, picker and List uses never carry the
        // two fields, though the item now holds a supplier.
        const get = (await read(fixture, 'item_get', { recordId: fixture.item }))[0];
        const listed = await read(fixture, 'item_list', {
            includeArchived: false,
        });
        strict_1.default.ok(listed.some((record) => record.recordId === fixture.item));
        for (const record of [get, ...listed])
            for (const id of [LEAD_TIME, SUPPLIER])
                strict_1.default.equal(Object.hasOwn(record.values, id), false, `${id} reached a current screen's read`);
    });
});
