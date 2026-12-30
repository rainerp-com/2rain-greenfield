"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-748 (estimate 120 s)
/**
 * CLOCKS-1 on PostgreSQL, a fabrication shop with other record types: steps
 * linked to a work, shifts across midnight and both nights the clocks change,
 * End the shift ends the step's clock too, and planned hours beside real ones.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const clocks_world_js_1 = require("../helpers/clocks-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const world = () => (shared ??= (0, clocks_world_js_1.clocksWorld)('clocks-fabrication', (0, clocks_fixture_js_1.releaseOf)((0, clocks_fixture_js_1.fabricationAuthored)())));
async function work({ w }, name, planned) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${clocks_fixture_js_1.WORK}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [(0, clocks_world_js_1.field)(clocks_fixture_js_1.WORK, 'name')]: name,
            ...(planned && { [(0, clocks_world_js_1.field)(clocks_fixture_js_1.WORK, 'planned_hours')]: planned }),
        },
        relations: {},
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
const step = async (c, on, name) => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await c.w.world.invoke(`${clocks_fixture_js_1.STEP}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [(0, clocks_world_js_1.field)(clocks_fixture_js_1.STEP, 'name')]: name },
        relations: { [clocks_fixture_js_1.STEP_WORK]: on },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
};
(0, node_test_1.default)('planned against real counts the running clock on the page: 4.00 planned, 2.75 worked, 1.25 left; ended stays 2.25', async () => {
    const c = await world();
    const { w } = c;
    const frame = await work(c, 'Frame', '4');
    const cut = await step(c, frame, 'Cut');
    const day = '2031-06-03';
    await w.clock((0, clocks_world_js_1.at)(day, '08:00'));
    await w.clockIn(w.ana, clocks_fixture_js_1.STEP, cut);
    await w.clock((0, clocks_world_js_1.at)(day, '10:15'));
    await c.stop(w.ana, false);
    await w.clock((0, clocks_world_js_1.at)(day, '10:30'));
    await w.clockIn(w.ana, clocks_fixture_js_1.STEP, cut);
    await w.clock((0, clocks_world_js_1.at)(day, '11:00'));
    const { shown, ended, record } = await c.read('manager', clocks_fixture_js_1.WORK, frame);
    strict_1.default.deepEqual([shown[clocks_fixture_js_1.WORK_HOURS], shown[clocks_fixture_js_1.WORK_LEFT]], ['2.75', '1.25']);
    strict_1.default.deepEqual([ended[clocks_fixture_js_1.WORK_HOURS], ended[clocks_fixture_js_1.WORK_LEFT]], ['2.25', '1.75'], 'what is billed, paid or booked counts a running clock');
    strict_1.default.equal(record.runningTime[clocks_fixture_js_1.WORK_HOURS].clocks, 1);
    // The shift ends the step's clock with it, at one moment.
    strict_1.default.ok(!('refused' in (await c.stop(w.ana, true))));
    strict_1.default.deepEqual((await c.entryRows(w.ana)).map(({ is_day, to }) => [is_day, to]), [
        [true, `${day} 11:00`],
        [false, `${day} 10:15`],
        [false, `${day} 11:00`],
    ]);
});
(0, node_test_1.default)('across midnight a shift stays one, also on both nights the clocks change', async () => {
    const c = await world();
    const { w } = c;
    const gate = await work(c, 'Gate');
    const weld = await step(c, gate, 'Weld');
    for (const [day, next, before, after, hours] of [
        // 2031-11-02 has one hour twice, 2032-03-14 one hour less.
        ['2031-11-01', '2031-11-02', '-06:00', '-07:00', 9],
        ['2032-03-13', '2032-03-14', '-07:00', '-06:00', 7],
        ['2032-05-04', '2032-05-05', '-06:00', '-06:00', 8],
    ]) {
        await w.clock((0, clocks_world_js_1.at)(day, '22:00', before));
        await w.clockIn(w.ben, clocks_fixture_js_1.STEP, weld);
        await w.clock((0, clocks_world_js_1.at)(next, '00:30', before));
        await c.stop(w.ben, false);
        // After midnight the same shift runs on: no second one starts.
        await w.clockIn(w.ben, clocks_fixture_js_1.STEP, weld);
        await w.clock((0, clocks_world_js_1.at)(next, '06:00', after));
        await c.stop(w.ben, true);
        strict_1.default.deepEqual(await c.days(w.ben, day), [
            [`${day} 22:00`, `${next} 06:00`],
        ]);
        const { rows } = await w.admin.query(`SELECT sum(extract(epoch FROM ended_at-started_at)) FILTER (WHERE is_day)::integer AS day,
              sum(extract(epoch FROM ended_at-started_at)) FILTER (WHERE NOT is_day)::integer AS jobs
         FROM platform.time_entry_heads WHERE tenant_id=$1 AND principal_id=$2 AND started_at>=$3`, [w.tenant, w.ben.principal, (0, clocks_world_js_1.at)(day, '22:00', before)]);
        strict_1.default.deepEqual(rows[0], { day: hours * 3600, jobs: hours * 3600 });
    }
    // The next evening is a new work day, and a new shift.
    await w.clock((0, clocks_world_js_1.at)('2032-05-05', '22:00'));
    await w.clockIn(w.ben, clocks_fixture_js_1.STEP, weld);
    strict_1.default.equal((await c.days(w.ben, '2032-05-05')).length, 1);
    await w.clock((0, clocks_world_js_1.at)('2032-05-05', '23:00'));
    await c.stop(w.ben, true);
});
(0, node_test_1.default)('named work has no price until somebody gives it one, and stays in its company', async () => {
    const c = await world();
    const { w } = c;
    const stairs = await work(c, 'Stairs');
    await w.clock((0, clocks_world_js_1.at)('2032-06-01', '08:00'));
    const done = await c.name(w.ana, clocks_fixture_js_1.STEP, stairs, 'Grind the edges');
    const made = done.opened.recordId;
    const { ended } = await c.read('manager', clocks_fixture_js_1.STEP, made);
    strict_1.default.equal(ended[(0, clocks_world_js_1.field)(clocks_fixture_js_1.STEP, 'name')], 'Grind the edges');
    strict_1.default.equal(ended[(0, clocks_world_js_1.field)(clocks_fixture_js_1.STEP, 'price')] ?? null, null);
    await w.clock((0, clocks_world_js_1.at)('2032-06-01', '09:00'));
    await c.stop(w.ana, true);
    // A clock sent with a time of its own, or with another person's clock, is refused.
    await w.clockIn(w.ben, clocks_fixture_js_1.STEP, made);
    const theirs = (await c.entryRows(w.ben)).find((one) => one.state === 'open' && !one.is_day);
    const shift = await w.record(clocks_fixture_js_1.SHIFT, 'By hand');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, `${clocks_fixture_js_1.SHIFT}_clock_in`, {
        recordId: shift,
        arguments: { withJob: theirs.entry_id },
    })), 'timeClock.inputRefused', 'a day took the moment of somebody else’s clock');
    await w.clock((0, clocks_world_js_1.at)('2032-06-01', '09:30'));
    await c.stop(w.ben, true);
});
(0, node_test_1.default)('the compiler takes a price that is worked out, and refuses it beside named work, whichever comes first', () => {
    const plain = (0, clocks_fixture_js_1.fabricationAuthored)(false);
    const compiled = (chain) => {
        const authored = (0, line_host_fixture_js_1.applied)(plain, chain);
        authored.package = plain.package;
        return (0, clocks_fixture_js_1.releaseOf)(authored);
    };
    const lines = (0, line_host_fixture_js_1.applied)((0, clocks_fixture_js_1.repairAuthored)(), [...clocks_fixture_js_1.TASK_PRICES, clocks_fixture_js_1.TASK_AMOUNT]);
    lines.package = plain.package;
    const refused = /fills itself in, so a .* would be charged with nobody pricing it/u;
    // Each of the designs without the choice is one the compiler takes.
    strict_1.default.ok(compiled([clocks_fixture_js_1.WORK_STEP_PRICE, clocks_fixture_js_1.STEP_PRICE]));
    strict_1.default.throws(() => compiled([clocks_fixture_js_1.WORK_STEP_PRICE, (0, clocks_fixture_js_1.start)(clocks_fixture_js_1.STEP, 'name'), clocks_fixture_js_1.STEP_PRICE]), refused);
    strict_1.default.throws(() => (0, clocks_fixture_js_1.releaseOf)(lines), refused);
    strict_1.default.ok((0, clocks_fixture_js_1.releaseOf)((0, clocks_fixture_js_1.tasksWithAmount)()));
});
(0, node_test_1.default)('an application without the choice compiles without a trace of it', () => {
    const plain = JSON.stringify((0, clocks_fixture_js_1.fabricationAuthored)(false));
    for (const word of ['startsWithJob', 'jobAtEnd', '"named"'])
        strict_1.default.ok(!plain.includes(word), word);
    void agent_world_js_1.NS;
});
