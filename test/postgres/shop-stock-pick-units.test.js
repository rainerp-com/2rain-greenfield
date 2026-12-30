"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-515 (estimate 260 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: the pick list of another trade, visits that book
 * a unit. The unit is listed at the place it is kept, until it is out.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const to_take_source_js_1 = require("../../packages/postgres-provider/src/to-take-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booked_number_world_js_1 = require("../helpers/booked-number-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const VISITS = `${line_stock_world_js_1.NS}entity.custom_visit`;
(0, node_test_1.default)('SHOP-STOCK-1 pick list, booked units', { timeout: 900_000 }, async (t) => {
    await (0, booked_number_world_js_1.withBookedNumbers)('shop-stock-pick-units', async (w) => {
        const { line, world, pool } = w;
        await (0, daily_stock_world_js_1.takesFromStock)(line, pool, VISITS);
        await t.test('a booked unit stands at the place it is kept until it is out', async () => {
            const saw = await (0, tracked_documents_js_1.itemsOf)(w.line)('unit', 'SAW');
            await (0, tracked_documents_js_1.comesIn)(world, saw, w.yard, [['S-1', '1']]);
            const unit = await w.tool('S-1', saw);
            const visit = await w.book(unit, 'Visit 9');
            const rows = () => line.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                const sheet = await line.app.runtime.dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, { from: '2000-01-01', to: '2100-01-01', undated: true });
                strict_1.default.ok(!('withheld' in sheet), JSON.stringify(sheet));
                return (0, to_take_source_js_1.toTakeRows)(sheet).map(({ values }) => [stock_sources_js_1.STOCK_COLUMNS.place, stock_sources_js_1.STOCK_COLUMNS.needed, stock_sources_js_1.STOCK_COLUMNS.itemName, stock_sources_js_1.STOCK_COLUMNS.forName, stock_sources_js_1.STOCK_COLUMNS.which].map((id) => values[id]));
            });
            const [row] = await rows();
            strict_1.default.deepEqual(row?.slice(0, 4), ['YARD', '1', 'S-1', 'Visit 9']);
            strict_1.default.match(row[4], /^Booked from \d+ [A-Z][a-z]+ \d{4}, /u);
            await visit.handOver();
            strict_1.default.deepEqual(await rows(), []);
        });
    });
});
