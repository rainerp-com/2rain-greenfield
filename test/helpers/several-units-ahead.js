"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitAhead = unitAhead;
/**
 * SEVERAL-UNITS-1 on PostgreSQL: time billed ahead on a line. The button on the
 * line gives back what was not used, of that unit alone.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const credit_ahead_plan_js_1 = require("./credit-ahead-plan.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
async function unitAhead(w) {
    const s = await (0, several_units_js_1.severalUnits)(w);
    const start = '2027-06-01T09:00';
    await w.clock('2027-05-31T09:00');
    const one = await s.order(await w.party('Alder'));
    await w.edit(several_units_js_1.ORDER, one.id, {
        from: (0, proof_world_js_1.when)(start),
        until: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)(start, 60)),
    });
    const units = [
        await one.unit(start, (0, proof_hire_price_js_1.later)(start, 60)),
        await one.unit(start, (0, proof_hire_price_js_1.later)(start, 60)),
    ];
    for (const [k, unit] of units.entries()) {
        await unit.hold(s.pumps[k]);
        await unit.confirm();
    }
    await w.publish(several_units_js_1.ORDER, one.id, several_units_js_1.DEPOSIT, { price: '50' });
    await w.publish(several_units_js_1.UNIT, units[0].line, credit_ahead_plan_js_1.AHEAD_PLAN, {
        ...credit_ahead_plan_js_1.AHEAD_RATES,
        fourWeek: '1500',
    });
    await w.clock(start);
    for (const unit of units)
        await unit.out();
    // Billed ahead from the moment after the start.
    await w.clock('2027-06-01T10:00');
    strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
    const charged = async (line) => (await w.charges(line, several_units_js_1.INVOICE)).map((c) => c.cents).sort();
    // Its rule bills after each 28 days, the units' ahead of them.
    strict_1.default.deepEqual(await charged(one.id), []);
    for (const { line } of units)
        strict_1.default.deepEqual(await charged(line), ['150000', '18000'], await s.preview(one.id));
    // Issued once its days are over; then the first turns out to be back since
    // the 22nd day.
    await w.clock((0, proof_hire_price_js_1.later)(start, 28));
    const [{ invoice } = { invoice: '' }] = await w.charges(units[0].line, several_units_js_1.INVOICE);
    strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, (0, proof_hire_price_js_1.later)(start, 28).slice(0, 10)), 'succeeded');
    await units[0].back(new Date((0, proof_world_js_1.at)((0, proof_hire_price_js_1.later)(start, 22))).toISOString());
    const button = w.authored().documentGenerations.find((g) => g.target.kind === 'unusedTime');
    const local = String(button.operationId).split(':operation.')[1];
    const pressed = await w.tried(local, await w.onRecord(several_units_js_1.UNIT, units[0].line));
    strict_1.default.equal(pressed, 'succeeded');
    // 22 days cost three weeks and a day: 1,300.00, and 156.00 with the waiver.
    const { rows } = await w.pool.query(`SELECT supply_key::jsonb->>2 AS record, count(*)::int AS lines FROM platform.open_item_supplied_lines
          WHERE supply_key LIKE '["$unused",%' AND released_at IS NULL GROUP BY 1`);
    strict_1.default.deepEqual(rows.map((row) => row.record), [units[0].line]);
    const credits = await w.world.list('northstar.app:query.custom_order_credit_list');
    const lines = (await Promise.all(credits.map((c) => w.linesOf('custom_order_credit', c.recordId)))).flat();
    strict_1.default.equal(lines.reduce((sum, { values }) => sum +
        Number(values['northstar.app:field.custom_order_credit_lines_amount']), 0), 224, '1,680.00 less 1,456.00');
}
