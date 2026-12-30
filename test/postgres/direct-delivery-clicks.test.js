"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-571 (estimate 240 s)
/**
 * DROP-SHIP-1 in Chromium, for a business that bills what was taken, 120.00
 * each: an order for 2 at 80.00 is made for delivery from the customer's own
 * order, with the address on it; one of two is received, which delivers it;
 * the customer is billed for that one; and the delivery that nobody has
 * billed yet is taken back from the arrival's own page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('DROP-SHIP-1: ordered for the customer, delivered, billed and taken back by clicking', { timeout: 900_000 }, async () => {
    const base = (0, direct_delivery_designs_js_1.withBilledLines)();
    await (0, postgres_js_1.withEphemeralPostgres)('direct-delivery-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, direct_delivery_designs_js_1.directChange)(base), 'direct-delivery-clicks', connection, pool);
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        let browser;
        try {
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const o = (0, owner_clicks_js_1.ownerClicks)(await context.newPage(), w.origin, w.origin);
            const page = (type, recordId) => `${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${type}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`;
            const item = await w.item('CRATE');
            const { recordId: job } = await w.world.create(part_for_record_designs_js_1.JOB, { name: 'Order 21', currency: 'CAD' }, { customer: w.customer, location: w.main });
            await d.change(part_for_record_designs_js_1.JOB, job, { [direct_delivery_designs_js_1.SITE]: '12 Sample Road, Gate 3' });
            const { recordId: line } = await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, {
                line_number: '1',
                description: 'Crate',
                needed: '2',
                price: '120',
                charge: '240',
            }, { parent: job, product: item });
            await d.change(`${part_for_record_designs_js_1.JOB}_lines`, line, { [direct_delivery_designs_js_1.DIRECT]: true });
            await w.move(part_for_record_designs_js_1.JOB, job, 'open');
            await o.visit(page(part_for_record_designs_js_1.JOB, job));
            strict_1.default.match(await o.text(), /2 EA still to order; the supplier delivers it to the customer\./u);
            await o.press('Order for delivery to the customer');
            strict_1.default.match(await o.text(), /1 line is filled in for Order 21: what the supplier delivers straight to the customer.*The address was filled in from the record/u);
            await o.fill('Name', 'PO-21');
            await o.fill('Currency', 'CAD');
            await o.choose('Supplier', 'Supplier', 'Supplier A');
            await o.fill('Line 1 unit rate', '80');
            await o.fill('Line 1 amount', '160');
            await o.press('Save draft');
            strict_1.default.equal(await o.heading(), 'PO-21');
            const text = await o.text();
            strict_1.default.match(text, /12 Sample Road, Gate 3/u, 'the address is lost');
            strict_1.default.match(text, /for Order 21, line 1\. The supplier delivers it straight to the customer; nothing is put in stock\./u);
            const { rows: [made], } = await pool.query(`SELECT ol.${w.table(`${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.ORDER}_lines`).link(`${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.ORDER}_lines_parent`)}::text AS order,
                    ol.record_id::text AS line
               FROM ${w.table(`${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.ORDER}_lines`).name} ol
              WHERE ol.archived_at IS NULL`);
            await w.move(part_for_record_designs_js_1.ORDER, made.order, 'open');
            const truck = await w.arrival('Slip 7', made.order, [
                { item, quantity: '1', origin: made.line, cost: '80' },
            ]);
            await o.visit(page(part_for_record_designs_js_1.ARRIVAL, truck));
            await o.press('Receive stock');
            strict_1.default.match(await o.text(), /The supplier delivers these goods straight to the customer for Order 21\..*nothing is in stock before or after/u);
            strict_1.default.deepEqual(await d.moved(item), [], 'reading it moved stock');
            await o.press('Confirm Receive stock');
            strict_1.default.deepEqual((await d.moved(item)).map((m) => m.delta), ['1', '-1']);
            // One of two is delivered: exactly one is billed.
            await o.visit(page(part_for_record_designs_js_1.JOB, job));
            const after = await o.text();
            strict_1.default.match(after, /the supplier delivers it straight to the customer\. It counts as taken when that is received/u);
            await o.press('Bill what was taken');
            await o.press('Review Bill what was taken');
            await o.press('Confirm Bill what was taken');
            const bills = async () => (await w.world.list(`${part_for_record_designs_js_1.ns}query.custom_customer_bill_lines_list`)).map((row) => row.values[`${part_for_record_designs_js_1.ns}field.custom_customer_bill_lines_amount`]);
            strict_1.default.deepEqual((await bills()).map(Number), [120]);
            // Nothing is issued yet: the whole act is taken back.
            await o.visit(page(part_for_record_designs_js_1.ARRIVAL, truck));
            await o.press('Send goods back');
            await o.press('Review Send goods back');
            await o.press('Confirm Send goods back');
            const back = (await w.world.list(`${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.SENT}_list`))[0]
                .recordId;
            await w.move(part_for_record_designs_js_1.SENT, back, 'mark_ready');
            await o.visit(page(part_for_record_designs_js_1.SENT, back));
            await o.press('Send goods back');
            strict_1.default.match(await o.text(), /This takes the whole delivery back/u);
            await o.press('Confirm Send goods back');
            strict_1.default.deepEqual((await d.moved(item)).map((m) => m.delta), ['1', '-1', '1', '-1']);
            await o.visit(page(part_for_record_designs_js_1.JOB, job));
            strict_1.default.match(await o.text(), /the supplier delivers 2 EA straight/u);
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
