"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-773 (estimate 240 s)
/**
 * BATCH-279: RENT-STOPS-1 beside KIND-COUNT-1. One of three pumps is out and two
 * are asked for by kind. The one that was collected is on its way back, not
 * home: it stays counted as out, none is free, and a third is not promised.
 * After its return one is free. LINES-MOVE-1: a line that asks by kind counts as
 * booked, so it does not go to another order. Machines are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const STEPS = [
    ...batch_277_kind_steps_js_1.LOST_WITHOUT_STOCK,
    {
        name: 'The charge can stop before the return',
        draft: (authored) => (0, booking_slot_stop_js_1.draftSlotStop)((0, booking_slot_stop_js_1.slotStopTargets)(authored), {
            action: 'allowChargeStop',
            slotId: several_units_steps_js_1.SLOT,
        }),
    },
    {
        name: 'It is collected before it is back',
        draft: (authored) => (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(authored), {
            action: 'allowCollection',
            slotId: several_units_steps_js_1.SLOT,
        }),
    },
    {
        name: 'Lines go to another order',
        draft: (authored) => (0, batch_279_lines_js_1.movingDraft)(authored, (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER), (0, proof_names_js_1.relation)(`${several_units_steps_js_1.UNIT}_parent`)),
    },
];
(0, node_test_1.default)('BATCH-279: one on its way back is not free, also where it is asked for by kind', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('batch-279-kind-collected', STEPS, async (w) => {
    const start = (0, lost_unit_world_js_1.at)(-3);
    const soon = [(0, lost_unit_world_js_1.at)(1), (0, lost_unit_world_js_1.at)(2)];
    await w.clock(start);
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const draft = await (await y.order(await w.party('Ash'))).unit(start, (0, lost_unit_world_js_1.at)(3));
    await w.publish(several_units_steps_js_1.UNIT, draft.line, several_units_steps_js_1.RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
    });
    await w.clock(start);
    const alder = await y.lineOf('Alder', start, (0, lost_unit_world_js_1.at)(3));
    await alder.unit.hold(y.pumps[0]);
    await alder.unit.confirm();
    await w.clock(Date.now());
    await alder.unit.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
    const press = async (verb, args) => {
        const { rows } = await w.pool.query(`SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
             JOIN platform.booking_owner_cursors o USING (owner_key)
            WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state='inUse'`, [alder.unit.line, several_units_steps_js_1.SLOT]);
        return w.tried(`${several_units_steps_js_1.UNIT}_pump_${verb}`, await w.onRecord(several_units_steps_js_1.UNIT, alder.unit.line, {
            bookingId: rows[0].id,
            bookingRevision: rows[0].revision,
            reason: null,
            ...args,
        }));
    };
    const free = () => y.free(...soon);
    strict_1.default.equal(await free(), 2);
    const birk = await y.lineOf('Birk', ...soon);
    strict_1.default.equal(await birk.asks.hold('2', ...soon), 'succeeded');
    strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
    strict_1.default.equal(await free(), 0);
    strict_1.default.equal(await press('collected', { pauseReason: 'collected' }), 'succeeded');
    strict_1.default.equal(await free(), 0, 'one on its way back is counted as free');
    const cedar = await y.lineOf('Cedar', ...soon);
    strict_1.default.match(await cedar.asks.hold('1', ...soon), /booking\.classCapacityTaken/u);
    strict_1.default.equal(await press('return', {}), 'succeeded');
    strict_1.default.equal(await free(), 1);
    strict_1.default.equal(await cedar.asks.hold('1', ...soon), 'succeeded');
    strict_1.default.equal(await free(), 0);
    const { review } = (0, lines_mover_js_1.linesMover)(w.world.runtime, (0, batch_279_lines_js_1.movingButton)(w.authored(), several_units_steps_js_1.ORDER), (id) => w.revision(several_units_steps_js_1.ORDER, id));
    const shown = await review(birk.order.id);
    strict_1.default.ok(shown?.kind === 'refused' && shown.lineMove, JSON.stringify(shown));
    strict_1.default.deepEqual(shown.lineMove.lines.map(({ stop }) => stop), ['it has a booking']);
}));
