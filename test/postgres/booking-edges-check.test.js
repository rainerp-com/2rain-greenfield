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
// postgres-suite: postgres-359 (estimate 327 s)
/**
 * BOOKING-EDGES-1, review round 2 (A and B). A return that sends the unit to a
 * check first is a give-back like any other, although the check stops bookings
 * too: the rental holds the unit until then, lets go with that press wherever
 * the unit stands, and the unit is never Available while a record holds it.
 * And a warning on a line's action, which no other page can show, is read
 * before the person confirms.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const one_day_js_1 = require("../helpers/one-day.js");
const NS = 'northstar.app';
const LINE = `${three_in_one_setup_js_1.TYPES.rental}_lines`;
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
const CHANGES = [
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.unit),
        states: [
            { label: 'Out', role: 'inProgress' },
            { label: 'Awaiting check', role: 'attention' },
        ],
        transitions: [
            { label: 'Hand out', from: 'Available', to: 'Out' },
            { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
            { label: 'Repair from hire', from: 'Out', to: 'In repair' },
            { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
            { label: 'Checked', from: 'Awaiting check', to: 'Available' },
        ],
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
    step(three_in_one_setup_js_1.TYPES.rental, 'End hire', 'unit_out', 'take_to_check'),
    {
        kind: 'extendLifecycle',
        entity: entity(three_in_one_setup_js_1.TYPES.job),
        states: [],
        transitions: [
            { label: 'Take unit from hire', from: 'Open', to: 'Unit in repair' },
            {
                label: 'Return unit for check',
                from: 'Unit in repair',
                to: 'Closed',
            },
        ],
    },
    step(three_in_one_setup_js_1.TYPES.job, 'Take unit from hire', 'fleet_unit', 'repair_from_hire', 'keeps'),
    step(three_in_one_setup_js_1.TYPES.job, 'Return unit for check', 'fleet_unit', 'send_to_check'),
    // The review's line table: each machine of a rental links to a unit.
    {
        kind: 'addLineTable',
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        label: 'Machines',
        fields: [{ label: 'Note', type: 'text' }],
    },
    {
        kind: 'addLink',
        entity: entity(LINE),
        label: 'Fleet unit',
        target: entity(three_in_one_setup_js_1.TYPES.unit),
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: entity(LINE),
        initial: 'Planned',
        states: [
            { label: 'Planned', role: 'draft' },
            { label: 'With customer', role: 'inProgress' },
            { label: 'Back', role: 'success' },
        ],
        transitions: [
            { label: 'Hand over', from: 'Planned', to: 'With customer' },
            { label: 'Bring back', from: 'With customer', to: 'Back' },
        ],
    },
    {
        kind: 'guardMove',
        entity: entity(LINE),
        action: 'Hand over',
        requires: {
            kind: 'linkedIn',
            link: `${NS}:relation.${LINE}_fleet_unit`,
            states: ['Available'],
            whenEmpty: 'allow',
        },
        otherwise: 'warn',
    },
];
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-check', (0, booking_edges_world_js_1.edgesRelease)(CHANGES, ['in_repair', 'out', 'awaiting_check'])));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const at = (days) => `${(0, one_day_js_1.utcDay)(days)}T09:00`;
const GIVE = 'return_unit_to_service';
const FOR_CHECK = 'return_unit_for_check';
async function press(w, type, id, action, outcome, why) {
    const reviewed = await w.review(type, id, action);
    const line = reviewed.review.moveLines?.[0];
    strict_1.default.equal(line?.outcome, outcome, why);
    await w.confirm(type, action, reviewed);
    return line;
}
/** The unit goes out on a rental, and says so. */
async function onHire(w, code) {
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
        unit_out: unit,
    });
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'start_hire', 'move', 'handed out');
    return { make, unit, rental };
}
/** It breaks there and a job takes it in: two records hold it. */
async function outAndBroken(w, code) {
    const { make, unit, rental } = await onHire(w, code);
    const job = (await make.job(`Job ${code}`, unit)).recordId;
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, 'take_unit_from_hire', 'move', 'taken in');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    return { unit, rental, job };
}
/** No press on the unit itself makes it bookable while a record holds it. */
async function staysHeld(w, unit, by) {
    const before = await w.state(three_in_one_setup_js_1.TYPES.unit, unit);
    const refused = await refusal(w.move(three_in_one_setup_js_1.TYPES.unit, unit, by));
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), before);
    strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HELD', String(refused));
}
(0, node_test_1.default)('the job finishes first: the unit waits for the rental, whose return sends it to the check', async () => {
    const w = await shared();
    const { unit, rental, job } = await outAndBroken(w, 'C1');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, GIVE, 'stillHeld', 'the job freed a unit that is still on hire');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, job), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    await staysHeld(w, unit, 'back_in_service');
    // The rental's own step starts from Out; the unit has another way there.
    const line = await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'move', 'the rental could not be ended');
    strict_1.default.equal(line.operationId, (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.unit}_action_send_to_check`));
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'awaiting_check');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'checked');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('the rental ends first although its unit is in repair by then', async () => {
    const w = await shared();
    const { unit, rental, job } = await outAndBroken(w, 'C2');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'stillHeld', 'the rental could not be ended');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    await staysHeld(w, unit, 'back_in_service');
    await press(w, three_in_one_setup_js_1.TYPES.job, job, GIVE, 'move', 'the job could not finish');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('both give back through the check, in either order, and only then it is checked', async () => {
    const w = await shared();
    for (const [code, rentalFirst] of [
        ['C3', true],
        ['C4', false],
    ]) {
        const { unit, rental, job } = await outAndBroken(w, code);
        const end = (what, outcome) => press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', outcome, what);
        const give = (what, outcome) => press(w, three_in_one_setup_js_1.TYPES.job, job, FOR_CHECK, outcome, what);
        const [first, last] = rentalFirst ? [end, give] : [give, end];
        await first(`${code}: the first could not end`, 'stillHeld');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
        await staysHeld(w, unit, 'back_in_service');
        await last(`${code}: the last could not end`, 'move');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.job, job), 'closed');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'awaiting_check');
        await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'checked');
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
    }
});
(0, node_test_1.default)('“Checked” by hand is refused while the rental still holds the unit', async () => {
    const w = await shared();
    const { unit, rental } = await onHire(w, 'C5');
    // By hand between two blocked stages: allowed, and it frees nothing.
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'take_to_check');
    await staysHeld(w, unit, 'checked');
    await press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'alreadyMoved', 'the rental could not be ended');
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'checked');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('letting go while another holds the unit asks for no right on the unit; bringing it back does', async () => {
    const w = await shared();
    const { unit, rental, job } = await outAndBroken(w, 'C6');
    await w.without(`${three_in_one_setup_js_1.TYPES.unit}_action_take_to_check`, () => press(w, three_in_one_setup_js_1.TYPES.rental, rental, 'end_hire', 'stillHeld', 'a right on the unit was asked for although it does not move'));
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'closed');
    await w.without(`${three_in_one_setup_js_1.TYPES.unit}_action_back_in_service`, async () => {
        const { review } = await w.review(three_in_one_setup_js_1.TYPES.job, job, GIVE);
        strict_1.default.equal(review.moveLines?.[0]?.outcome, 'permission');
    });
    await press(w, three_in_one_setup_js_1.TYPES.job, job, GIVE, 'move', 'the job could not finish');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a line’s action says the owner’s warning before the yes', async () => {
    const w = await shared();
    const make = await w.setting('C7');
    const unit = (await make.unit('Loader C7')).recordId;
    const rental = (await make.rental('Rental C7', at(1), at(3))).recordId;
    const machine = async (note) => (await w.world.create(LINE, { note, line_number: '1' }, { parent: rental, fleet_unit: unit })).recordId;
    const review = async (line) => {
        const page = (0, booking_edges_world_js_1.pageOf)(w.world, three_in_one_setup_js_1.TYPES.rental, rental, {
            type: LINE,
            recordId: line,
        });
        await page.post('hand_over');
        const html = await page.post('hand_over', { taskStage: 'prepare' });
        strict_1.default.match(html, /data-task-prepared/u, html);
        return html;
    };
    const first = await machine('One');
    strict_1.default.doesNotMatch(await review(first), /data-move-warning/u);
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'send_to_repair');
    const warned = await review(first);
    strict_1.default.match(warned, /data-move-warning>[^<]*Fleet units Loader C7 is In repair, not Available\. You can still confirm\.</u, 'the line was handed over without the owner’s warning');
});
(0, node_test_1.default)('a Task that moves a record it creates itself says that it could not look at it', async () => {
    const w = await shared();
    const make = await w.setting('C8');
    const unit = (await make.unit('Loader C8')).recordId;
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, three_in_one_setup_js_1.TYPES.unit, unit);
    await page.post('spare_task');
    const html = await page.post('spare_task', { taskStage: 'prepare' });
    strict_1.default.match(html, /data-task-prepared/u, html);
    strict_1.default.match(html, /data-move-unlooked>Send to repair moves a record this Task creates first, so whether something speaks against it could not be looked at yet\.</u, 'the Task was silent about a record nobody could look at');
});
