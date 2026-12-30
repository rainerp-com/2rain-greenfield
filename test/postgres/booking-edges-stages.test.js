"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-366 (estimate 323 s)
/**
 * BOOKING-EDGES-1, review round 1 (B2): a unit is never stuck. A rental keeps
 * it "Out" and a job keeps it "In repair"; whoever finishes first always lets
 * go of its own hold, and the last one brings the unit back by the move the
 * unit's own design has from where it stands, or leaves it for a press by
 * hand. Also "refuse while booked", alone and in a race with a Hold.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const one_day_js_1 = require("../helpers/one-day.js");
const NS = 'northstar.app';
const entity = (type) => `${NS}:entity.${type}`;
const step = (type, action, link, move, 
/** The owner's word: after it the record still has the unit. */
keeps) => ({
    kind: 'addLinkedStep',
    entity: entity(type),
    action,
    link: `${NS}:relation.${type}_${link}`,
    operation: (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.unit}_action_${move}`),
    ...(keeps ? { keeps: true } : {}),
});
/** The unit's further stages, a rental that takes the unit out itself, and a
 * job that takes in a unit that is out. */
const CHANGES = [
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.unit),
        states: [
            { label: 'Out', role: 'inProgress' },
            { label: 'Awaiting check', role: 'attention' },
            { label: 'Quarantine', role: 'blocked' },
        ],
        transitions: [
            { label: 'Hand out', from: 'Available', to: 'Out' },
            { label: 'Take back', from: 'Out', to: 'Available' },
            { label: 'Repair from hire', from: 'Out', to: 'In repair' },
            { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
            { label: 'Repair again', from: 'Awaiting check', to: 'In repair' },
            { label: 'Put in quarantine', from: 'In repair', to: 'Quarantine' },
            { label: 'Release', from: 'Quarantine', to: 'Available' },
        ],
    },
    { kind: 'requireApproval', entity: entity(three_in_one_setup_js_1.TYPES.unit), action: 'Release' },
    {
        kind: 'guardMove',
        entity: entity(three_in_one_setup_js_1.TYPES.unit),
        action: 'Hand out',
        requires: { kind: 'notBooked' },
    },
    {
        kind: 'addLink',
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        label: 'Unit out',
        target: entity(three_in_one_setup_js_1.TYPES.unit),
        required: false,
    },
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        states: [{ label: 'On hire', role: 'inProgress' }],
        transitions: [
            { label: 'Start hire', from: 'Agreed', to: 'On hire' },
            { label: 'End hire', from: 'On hire', to: 'Closed' },
        ],
    },
    step(three_in_one_setup_js_1.TYPES.rental, 'Start hire', 'unit_out', 'hand_out'),
    step(three_in_one_setup_js_1.TYPES.rental, 'End hire', 'unit_out', 'take_back'),
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.job),
        states: [],
        transitions: [
            { label: 'Take unit from hire', from: 'Open', to: 'Unit in repair' },
        ],
    },
    step(three_in_one_setup_js_1.TYPES.job, 'Take unit from hire', 'fleet_unit', 'repair_from_hire', 'keeps'),
];
const BLOCKED = ['in_repair', 'out', 'awaiting_check', 'quarantine'];
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-stages', (0, booking_edges_world_js_1.edgesRelease)(CHANGES, BLOCKED)));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const at = (days) => `${(0, one_day_js_1.utcDay)(days)}T09:00`;
const GIVE = 'return_unit_to_service';
/** The review's line, as the page says it. */
const said = (line) => (0, linked_step_review_js_1.linkedMoveLine)(line, {
    step: line.operationId.split('_action_')[1],
    target: 'Fleet units',
    targetName: 'Loader',
    state: (id) => String(id).split(`state.${three_in_one_setup_js_1.TYPES.unit}_`)[1] ?? 'unknown',
});
async function press(w, type, id, action, outcome) {
    const reviewed = await w.review(type, id, action);
    const line = reviewed.review.moveLines?.[0];
    strict_1.default.equal(line?.outcome, outcome, `${action} could not let go: ${JSON.stringify(reviewed.review)}`);
    await w.confirm(type, action, reviewed);
    return line;
}
/** A unit out on a rental, broken there, and taken into a job. */
async function outAndBroken(w, code) {
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
        unit_out: unit,
    });
    const job = (await make.job(`Job ${code}`, unit)).recordId;
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'start_hire', 'move');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'out');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, 'take_unit_from_hire', 'move');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    return { unit, rental, job };
}
(0, node_test_1.default)('a rental and a job hold one unit; the job finishes first, and the rental brings it back from where it stands', async () => {
    const w = await shared();
    const { unit, rental, job } = await outAndBroken(w, 'S1');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, GIVE, 'stillHeld');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, job), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    strict_1.default.equal((await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'back_in_service')))?.code, 'MODULE_RECORD_STILL_HELD');
    // The rental's own step starts from Out; the unit has another way back.
    const line = await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'move');
    strict_1.default.equal(line.operationId, (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.unit}_action_back_in_service`));
    strict_1.default.match(said(line), /from in_repair to available/u);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available', 'nobody holds the unit and it did not come back');
});
(0, node_test_1.default)('the rental finishes first although the unit is in another stage by then', async () => {
    const w = await shared();
    const { unit, rental, job } = await outAndBroken(w, 'S2');
    const line = await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'stillHeld');
    strict_1.default.match(said(line), /^Fleet units Loader stays in_repair: /u);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, GIVE, 'move');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('without a move from where the unit stands the hold ends all the same, and the unit is free to be moved by hand', async () => {
    const w = await shared();
    const jobOn = async (code, away) => {
        const make = await w.setting(code);
        const unit = (await make.unit(`Loader ${code}`)).recordId;
        const job = (await make.job(`Job ${code}`, unit)).recordId;
        await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
        await press(w, three_in_one_setup_js_1.TYPES.job, job, 'take_unit_in', 'move');
        await w.move(three_in_one_setup_js_1.TYPES.unit, unit, away);
        return { unit, job };
    };
    const check = await jobOn('S3', 'send_to_check');
    const noMove = await press(w, three_in_one_setup_js_1.TYPES.job, check.job, GIVE, 'letGo');
    strict_1.default.equal(said(noMove), "Fleet units Loader stays awaiting_check. Fleet units has no action from awaiting_check to available; whoever manages Customize can add one. Confirming finishes this record's part, and this record no longer holds it.");
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, check.job), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, check.unit), 'awaiting_check');
    await w.move(three_in_one_setup_js_1.TYPES.unit, check.unit, 'repair_again');
    await w.move(three_in_one_setup_js_1.TYPES.unit, check.unit, 'back_in_service');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, check.unit), 'available');
    // A move that needs an approval is a person's to ask for, on the unit.
    const kept = await jobOn('S4', 'put_in_quarantine');
    const byHand = await press(w, three_in_one_setup_js_1.TYPES.job, kept.job, GIVE, 'letGo');
    strict_1.default.equal(said(byHand), "Fleet units Loader stays quarantine. Somebody who may brings it to available by pressing release on it. Confirming finishes this record's part, and this record no longer holds it.");
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, kept.unit), 'quarantine');
});
(0, node_test_1.default)('a review made while nobody else held the unit is not used once somebody does', async () => {
    const w = await shared();
    const make = await w.setting('S5');
    const unit = (await make.unit('Loader S5')).recordId;
    const jobs = [];
    for (const name of ['A', 'B']) {
        const { recordId } = await make.job(`Job S5${name}`, unit);
        await w.move(three_in_one_setup_js_1.TYPES.job, recordId, 'open');
        jobs.push(recordId);
    }
    const [a, b] = jobs;
    await press(w, three_in_one_setup_js_1.TYPES.job, a, 'take_unit_in', 'move');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'send_to_check');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'repair_again');
    const alone = await w.review(three_in_one_setup_js_1.TYPES.job, a, GIVE);
    strict_1.default.equal(alone.review.moveLines?.[0]?.outcome, 'move');
    await press(w, three_in_one_setup_js_1.TYPES.job, b, 'take_unit_in', 'alreadyMoved');
    strict_1.default.equal((await refusal(w.confirm(three_in_one_setup_js_1.TYPES.job, GIVE, alone)))?.code, 'MODULE_LINKED_STEP_REFUSED');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, a), 'unit_in_repair');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
});
(0, node_test_1.default)('a rule that refuses while booked: by hand, and against a Hold at the same moment', async () => {
    const w = await shared();
    const make = await w.setting('S6');
    const unit = (await make.unit('Loader S6')).recordId;
    const [starts, ends] = [at(5), at(7)];
    const rental = await w.agreedRental(make, 'Rental S6', starts, ends);
    await w.book(rental, unit, starts, ends);
    const refused = await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'hand_out'));
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available', 'a booked unit left although the rule refuses it');
    strict_1.default.equal(refused?.code, 'MODULE_TRANSITION_GUARD_REFUSED', String(refused));
    strict_1.default.equal(refused.message, `Hand out is not possible now. Loader S6 is booked: Rental orders Rental S6, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}. Nothing was changed.`);
    // Not booked: it goes. Then both at once, a few times: never both.
    const won = new Set();
    for (let round = 0; round < 4; round += 1) {
        const other = (await make.unit(`Loader S6 ${String(round)}`)).recordId;
        const order = await w.agreedRental(make, `Rental S6 ${String(round)}`, starts, ends);
        const [held, left] = await Promise.all([
            refusal(w.book(order, other, starts, ends)),
            refusal(w.move(three_in_one_setup_js_1.TYPES.unit, other, 'hand_out')),
        ]);
        strict_1.default.ok(held !== null || left !== null, 'the unit was booked and left at the same moment');
        won.add(held === null ? 'booked' : 'left');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, other), left === null ? 'out' : 'available');
    }
    strict_1.default.ok(won.size > 0);
});
