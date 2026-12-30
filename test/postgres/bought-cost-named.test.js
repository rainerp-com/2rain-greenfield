"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-658 (estimate 110 s)
/**
 * LAST-RULES-1 on PostgreSQL, the same company with the link the other way
 * round: a wish names the errand it is for, so one errand may have several.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bought_cost_days_js_1 = require("../helpers/bought-cost-days.js");
const bought_cost_steps_js_1 = require("../helpers/bought-cost-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('bought lines that name the line', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('bought-cost-named', (0, bought_cost_steps_js_1.tripSteps)(bought_cost_steps_js_1.BY_WISH), async (w) => {
    const x = await (0, bought_cost_days_js_1.expeditions)(w);
    await t.test('two wishes for one errand are added up', async () => {
        const trip = await x.trip('Two wishes');
        const errand = await x.errand(trip, 'Ropes');
        const [one, two] = [
            await x.wish(trip, { for_the_errand: errand }, { worth: '80' }),
            await x.wish(trip, { for_the_errand: errand }, { worth: '40' }),
        ];
        await x.home(trip);
        strict_1.default.deepEqual(await x.issue(), ['144.00']);
        // 95.00 for the first; the second is still to come at 40.00: 135.00.
        await x.note([{ trip, wish: one.line, amount: '95', count: '10' }]);
        strict_1.default.equal(await x.ready(trip), 'CAD 18.00');
        await x.charge(trip);
        strict_1.default.deepEqual(await x.issue(), ['18.00']);
        // The second came in at 45.00: 140.00 in all, 6.00 more, once.
        await x.note([{ trip, wish: two.line, amount: '45', count: '10' }]);
        await x.charge(trip);
        strict_1.default.deepEqual(await x.issue(), ['6.00']);
        strict_1.default.match(await x.charge(trip), /Nothing new to bill/u);
        strict_1.default.equal(await x.ready(trip), null);
        strict_1.default.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
            ['144.00'],
            ['18.00'],
            ['6.00'],
        ]);
    });
    await t.test('a bill never changes company under its lines', async () => {
        const trip = await x.trip('Ours');
        const errand = await x.errand(trip, 'Ropes');
        const { line } = await x.wish(trip, { for_the_errand: errand });
        const note = await x.note([
            { trip, wish: line, amount: '135', count: '10' },
        ]);
        const other = await w.secondCompany('Other', 'OTHER');
        // The keys of the database hold a bill, its lines and what they name in
        // one company, so no figure of another one can stand behind a line.
        await strict_1.default.rejects(w.pool.query(`UPDATE north_star_module.${await tableOf(w.pool, note.id)} SET legal_entity_id = $1 WHERE record_id = $2`, [other, note.id]), { code: '23503' });
    });
}));
/** The table a record stands in; the test puts one in another company by hand,
 * which no page can do either. */
async function tableOf(pool, recordId) {
    const { rows } = await pool.query(`SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'legal_entity_id'`);
    for (const { name } of rows)
        if ((await pool.query(`SELECT 1 AS name FROM north_star_module."${name}" WHERE record_id = $1`, [recordId])).rows.length)
            return `"${name}"`;
    throw new Error('no such record');
}
