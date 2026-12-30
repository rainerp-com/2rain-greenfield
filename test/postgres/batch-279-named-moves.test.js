"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-775 (estimate 150 s)
/**
 * BATCH-279: LINES-MOVE-1 with CLOCKS-1. Work that a person named while
 * clocking in is a line like any other: while the clock runs it stays, and who
 * is clocked in is told; afterwards it goes to another job with its hours. A
 * repair shop is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const clocks_world_js_1 = require("../helpers/clocks-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const before = (0, clocks_fixture_js_1.repairAuthored)();
const authored = (0, line_host_fixture_js_1.applied)(before, [
    (0, line_host_fixture_js_1.patch)((0, batch_279_lines_js_1.movingDraft)(before, line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_PARENT)),
]);
authored.package = before.package;
(0, node_test_1.default)('named work stays while its clock runs, and goes with its hours afterwards', async () => {
    const c = await (0, clocks_world_js_1.clocksWorld)('batch-279-named-moves', (0, clocks_fixture_js_1.releaseOf)(authored));
    const { w } = c;
    const { review, move } = (0, lines_mover_js_1.linesMover)(w.world.runtime, (0, batch_279_lines_js_1.movingButton)(authored, line_host_fixture_js_1.JOB), async (id) => (await w.world.read(line_host_fixture_js_1.JOB, id)).revision);
    const [from, to] = [
        await w.record(line_host_fixture_js_1.JOB, 'Pump'),
        await w.record(line_host_fixture_js_1.JOB, 'Motor'),
    ];
    await w.clock((0, clocks_world_js_1.at)('2031-05-06', '08:00'));
    const named = await c.name(w.ana, line_host_fixture_js_1.TASK, from, 'Hunt the rattle');
    strict_1.default.equal(named.outcome, 'succeeded', JSON.stringify(named));
    const offer = async (id = from) => {
        const shown = await review(id);
        strict_1.default.ok(shown?.kind === 'refused' && shown.lineMove, JSON.stringify(shown));
        return shown.lineMove.lines;
    };
    const [line] = await offer();
    strict_1.default.equal(line.stop, 'somebody is clocked in on it');
    const choice = { lines: [line.id], into: to };
    strict_1.default.match(await move(from, choice), /Ana Ruiz is clocked in on it/u);
    await w.clock((0, clocks_world_js_1.at)('2031-05-06', '10:15'));
    await c.stop(w.ana, false);
    strict_1.default.equal((await offer())[0].stop, null);
    strict_1.default.equal(await move(from, choice), 'Moved: 1 line to Motor.');
    const { ended } = await c.read('manager', line_host_fixture_js_1.TASK, line.id);
    strict_1.default.equal(ended[(0, clocks_world_js_1.field)(line_host_fixture_js_1.TASK, 'description')], 'Hunt the rattle');
    strict_1.default.deepEqual([await offer(), await offer(to)].map((all) => all.map(({ id }) => id)), [[], [line.id]], 'it stands on the other job');
    strict_1.default.equal((await w.admin.query(`SELECT 1 FROM platform.time_entry_heads WHERE record_id=$1 AND state<>'void' AND ended_at-started_at='2 hours 15 minutes'::interval`, [line.id])).rowCount, 1);
});
