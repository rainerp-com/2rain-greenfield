"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-362 (estimate 155 s)
/**
 * HOLDS-HOME-1 on PostgreSQL, through the Customize service an owner uses, in
 * a release without sales orders and so without a hold's link to their lines:
 * "ordered for" is not taken off while goods are held for a record, in the
 * usual words; a hold is let go on its own page; Stock by item says what is
 * there and leaves out what no order counts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const holds_world_js_1 = require("../helpers/holds-world.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const NS = 'northstar.app';
const said = (error) => `${String(error.code)}: ${String(error.message)}`;
/** Stock by item as the page serves it: each item's cells by column name. */
async function stockByItem(origin) {
    const url = new URL(origin);
    url.searchParams.set('surface', `${NS}:surface.item_stock_list`);
    url.searchParams.set(`${NS}:parameter.item_stock_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    const response = await fetch(url, { redirect: 'manual' });
    const html = await response.text();
    strict_1.default.equal(response.status, 200, html.slice(0, 2000));
    return new Map([
        ...html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu),
    ].map((row) => [
        row[1],
        Object.fromEntries([
            ...row[2].matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map((cell) => [cell[1], (0, visible_text_js_1.withoutTags)(cell[2]).trim()])),
    ]));
}
(0, node_test_1.default)('HOLDS-HOME-1: "ordered for" is taken off a design without the order-line link only when nothing is held', { timeout: 900_000 }, async () => {
    const authored = (0, part_for_record_designs_js_1.withoutOrderingFor)(false, (0, holds_world_js_1.withoutSales)());
    await (0, postgres_js_1.withEphemeralPostgres)('holds-ordered-for-removed', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(authored, (0, part_for_record_designs_js_1.orderingChange)(authored), 'holds-ordered-for-removed', connection, pool);
        try {
            const rollback = () => w.service.rollback().then(({ status }) => status, said);
            const pump = await w.item('PUMP');
            const j = await w.job('Job', [
                [pump, '2'],
                [pump, '1'],
            ]);
            const o = await w.order('Order', [
                { item: pump, quantity: '2', for: j.lines[0] },
                { item: pump, quantity: '1', for: j.lines[1] },
                { item: pump, quantity: '1' },
            ]);
            await w.receive(await w.arrival('Truck', o.recordId, ['2', '1', '1'].map((quantity, k) => ({
                item: pump,
                quantity,
                origin: o.lines[k],
                cost: '4',
            }))));
            strict_1.default.deepEqual([await w.heldFor(j.lines[0]), await w.heldFor(j.lines[1])], [2, 1]);
            const cells = (await stockByItem(w.origin)).get(pump);
            // 4 came, 3 are held, and the job still has 3 to take.
            strict_1.default.deepEqual([
                cells['On hand'],
                cells.Reserved,
                cells.Available,
                cells['On order'],
                cells.Committed,
                cells.Projected,
            ], ['4', '3', '1', '0', '3', '1']);
            // The figure of the sales orders is left out with its column.
            for (const gone of ['Open demand', 'Sales orders'])
                strict_1.default.ok(!(gone in cells), `${gone} is shown without sales orders`);
            const other = await w.job('Other', [[pump, '2']]);
            const slip = await w.takeSlip(other.recordId);
            strict_1.default.match(await w.tryTake(slip).then((r) => JSON.stringify(r), said), /reserv|held|available/iu, 'another job took a part that is held');
            strict_1.default.match(await rollback(), /^CUSTOMIZE_ARRIVALS_HELD: The design without “Order what its lines are short of” cannot be live yet\. 2 reservations hold what arrived for the lines of 1 record,/u, 'the change was not refused in the usual words');
            strict_1.default.equal(await w.letGo(j.lines[1]), 1);
            strict_1.default.equal(await w.heldFor(j.lines[1]), 0);
            strict_1.default.match(await rollback(), /1 reservation holds/u);
            await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'cancel');
            strict_1.default.equal(await w.heldFor(j.lines[0]), 0);
            strict_1.default.equal(await rollback(), 'rolledBack');
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
