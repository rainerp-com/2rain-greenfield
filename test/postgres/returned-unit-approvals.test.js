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
// postgres-suite: postgres-336 (estimate 342 s)
/**
 * GREEN-TAG-1 (review round 2) on the configured company, without a browser,
 * where the owner asks for approvals: extra work approved at 100 is never set
 * to 1,000 afterwards, also not while the job is open for editing in a later
 * stage; and a Return whose first move waits for an approval says so, and
 * goes through once somebody gave it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
/** The design with both, as its owner would first draft it; refused, he takes
 * the editing in a later stage away. */
const SENTENCE = 'so Jobs cannot have both editing while it is “Unit in repair” and the approval of “Agree” on its Extra work: take one of the two away.';
let refused = false;
function design() {
    try {
        return (0, returned_unit_setup_js_1.composeApprovals)(true);
    }
    catch (error) {
        if (!error.message.includes(SENTENCE))
            throw error;
        refused = true;
        return (0, returned_unit_setup_js_1.composeApprovals)(false);
    }
}
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-approvals', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, design())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const answerOf = (run) => run.then(() => 'accepted', (error) => error.message);
(0, node_test_1.default)('extra work approved at 100 while the unit is in repair is not set to 1,000 afterwards', async () => {
    const w = await shared();
    const { world, TYPES } = w;
    const make = await w.setting('X1');
    const { recordId: unit } = await make.unit('Loader X1');
    const { recordId: job } = await make.job('Job X1', unit);
    const line = await world.create(returned_unit_setup_js_1.EXTRA_WORK, { line_number: '1', work: 'Weld the frame', agreed_charge: '100' }, { parent: job });
    await w.move(TYPES.job, job, 'open');
    await w.approved(TYPES.unit, unit, 'send_to_repair');
    await w.confirm(TYPES.job, 'take_unit_in', await w.review(TYPES.job, job, 'take_unit_in'));
    strict_1.default.equal(await w.state(TYPES.job, job), 'unit_in_repair');
    await w.approved(returned_unit_setup_js_1.EXTRA_WORK, line.recordId, 'agree');
    await w.move(returned_unit_setup_js_1.EXTRA_WORK, line.recordId, 'agree');
    strict_1.default.equal(await w.state(returned_unit_setup_js_1.EXTRA_WORK, line.recordId), 'agreed');
    const charge = 'northstar.app:field.' + returned_unit_setup_js_1.EXTRA_WORK + '_agreed_charge';
    const read = async () => world.read(returned_unit_setup_js_1.EXTRA_WORK, line.recordId);
    const edited = await answerOf(world.invoke(`${returned_unit_setup_js_1.EXTRA_WORK}_update`, {
        recordId: line.recordId,
        expectedRevision: (await read()).revision,
        patch: { [charge]: '1000' },
    }));
    strict_1.default.equal(Number((await read()).values[charge]), 100, 'extra work approved at 100 was set to 1,000 and the approval stands');
    strict_1.default.notEqual(edited, 'accepted');
    strict_1.default.ok(refused, 'the owner could have both');
});
(0, node_test_1.default)('a return whose first move waits for an approval says so, and is recorded once it is given', async () => {
    const w = await shared();
    const { TYPES, CHECK } = w;
    const make = await w.setting('X2');
    const kind = await w.kind('Kind X2', [['Brakes hold', true]]);
    const { recordId: unit } = await make.unit('Loader X2', { kind });
    const { rental, booking } = await w.rentOut(make, unit, 'Rental X2');
    const start = 'Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused.';
    const back = () => w.press(rental, 'return', booking);
    strict_1.default.equal(await answerOf(back()), `${start} The record it links to needs an approval for “Send to repair” first, and none covers it as it is now. Ask for that approval on that record, then do this again. Nothing was changed.`);
    // A right that is missing as well is what the person needs first.
    strict_1.default.equal(await w.without(`${TYPES.unit}_action_send_to_repair`, () => answerOf(back())), `${start} You need permission for “Send to repair” on the record it links to. Nothing was changed.`);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
    strict_1.default.equal((await w.named(CHECK, 'Rental X2')).length, 0);
    await w.approved(TYPES.unit, unit, 'send_to_repair');
    const { opened: check } = await back();
    strict_1.default.equal(await w.state(CHECK, check), 'being_checked');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
});
