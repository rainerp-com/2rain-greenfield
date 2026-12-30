"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// On-demand files-mode measurement for G15's 20,000 items × 30 lists × 3 breaks.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const governed_storage_target_js_1 = require("./governed-storage-target.js");
const order_entry_fixture_js_1 = require("./order-entry-fixture.js");
(0, node_test_1.default)('G15 measures the production lookup at 1.8 million rows with the shipped composite index', async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const ns = 'northstar.app';
        const storage = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const entry = storage.entities.find((e) => e.entityId === ns + ':entity.price_list_entry');
        const table = (0, fulfillment_js_1.fulfillmentTable)(entry);
        const column = (name) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(entry, 'price_list_entry_' + name));
        const parent = (0, fulfillment_js_1.quoteFulfillmentIdentifier)(storage.relations.find((r) => r.sourceEntityId === entry.entityId &&
            r.ownership === 'parentScopedChild').relationColumn.physicalName);
        await f.pool.query('CREATE EXTENSION pg_stat_statements');
        // Bind the fragment so the stats query cannot match its own SQL text.
        const stats = async () => {
            const result = await f.pool.query(`SELECT COALESCE(sum(calls), 0)::integer AS calls,
                  COALESCE(sum(total_exec_time), 0)::double precision AS ms
             FROM pg_stat_statements WHERE strpos(query, $1) > 0`, ['candidate.value::text AS ranked']);
            return result.rows[0];
        };
        const order = await f.create('sales_order', {
            customer_party_id: f.customer,
            order_date: new Date().toISOString(),
            currency: 'CAD',
        });
        let number = 0;
        const measuredLine = async () => {
            const before = await stats();
            const line = await f.create('sales_order_line', {
                item_id: f.item,
                unit_id: 'EA',
                ordered_quantity: '12',
                line_number: String(++number),
            }, { order: order.recordId });
            const after = await stats();
            strict_1.default.equal(after.calls - before.calls, 1, 'one ranked lookup per saved line');
            return { line, elapsed: after.ms - before.ms };
        };
        const probe = await measuredLine();
        strict_1.default.equal(Number(probe.line.values[ns + ':field.sales_order_line_unit_price']), 12.5);
        const lists = [];
        for (let i = 0; i < 30; i++) {
            const list = await f.create('price_list', {
                code: 'VOLUME-' + i,
                name: 'Volume ' + i,
                priority: String(i),
                currency: 'CAD',
                status: ns + ':option.price_list_status_active',
            }, {}, false);
            lists.push(list.recordId);
            if (i < 2)
                await f.create('price_list_assignment', { party_id: f.customer }, { price_list: list.recordId }, false);
        }
        for (const list of lists) {
            const fill = await f.pool.query(`INSERT INTO ${table}
        (tenant_id, environment_id, record_id, ${parent}, ${column('item_id')}, ${column('minimum_quantity')}, ${column('unit_price')})
        SELECT $1, $2, gen_random_uuid(), $3, CASE WHEN item = 1 THEN $4 ELSE md5(item::text)::uuid::text END, minimum, 20 - minimum/10
          FROM generate_series(1, 20000) item CROSS JOIN (VALUES (1), (10), (50)) breaks(minimum)`, [
                f.app.runtime.identity.tenantId,
                f.app.runtime.identity.environmentId,
                list,
                f.item,
            ]);
            strict_1.default.equal(fill.rowCount, 60000);
        }
        await f.pool.query(`ANALYZE ${table}`);
        const sample = async (index) => {
            const times = [];
            for (let i = 0; i < 21; i++) {
                const { line, elapsed } = await measuredLine();
                strict_1.default.equal(line.values[ns + ':field.sales_order_line_price_list_id'], lists[1]);
                strict_1.default.equal(Number(line.values[ns + ':field.sales_order_line_unit_price']), 19);
                times.push(elapsed);
            }
            const warm = times.slice(1).sort((a, b) => a - b);
            t.diagnostic(`${index}, 1.8M rows, 2 assigned lists, 20 warm PostgreSQL executions: median ${warm[9].toFixed(2)} ms, p95 ${warm[18].toFixed(2)} ms`);
            strict_1.default.ok(warm[18] <= 5, 'shipped p95 ' + warm[18] + ' ms exceeds 5 ms');
        };
        await sample('shipped indexes');
    }, 'demo', 0, 0, undefined, false, { dataSizeMegabytes: 3072, trackStatements: true });
});
