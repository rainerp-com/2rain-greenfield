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
// postgres-suite: postgres-641 (estimate 260 s)
/**
 * SELL-HOME-1 in a repair shop: a unit goes to repair only while nothing has
 * it. The Task page, the list of approvals and the assistant say who has it
 * before the yes, as the page of the action does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const one_day_js_1 = require("../helpers/one-day.js");
/** Wider than the warning this company has on the action, and in its place. */
const RULE = {
    kind: 'guardMove',
    entity: `${agent_world_js_1.NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
    action: 'Send to repair',
    requires: { kind: 'notBooked', nobodyHas: true },
};
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('sell-home-doors', (0, booking_edges_world_js_1.edgesRelease)([RULE])));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const at = (days) => `${(0, one_day_js_1.utcDay)(days)}T09:00`;
(0, node_test_1.default)('a Task and the list of approvals say the refusal before the yes', async () => {
    const w = await shared();
    const make = await w.setting('D1');
    const unit = (await make.unit('Loader D1')).recordId;
    const review = async () => {
        const page = (0, booking_edges_world_js_1.pageOf)(w.world, three_in_one_setup_js_1.TYPES.unit, unit);
        await page.post('repair_task');
        return page.post('repair_task', { taskStage: 'prepare' });
    };
    const asked = () => w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => [
        ...(await (0, surface_runtime_js_1.recordApprovalWarnings)(view, [
            {
                approvalId: 'one',
                kind: 'move',
                status: 'PENDING',
                recordId: unit,
                recordType: `${agent_world_js_1.NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
                companyId: agent_world_js_1.COMPANY,
                operationId: (0, booking_edges_world_js_1.op)(`${three_in_one_setup_js_1.TYPES.unit}_action_send_to_repair`),
                requestedBy: 'x',
                input: null,
                decidedBy: null,
                decisionReason: null,
            },
        ], w.world.runtime.operationGateway)),
    ]);
    strict_1.default.match(await review(), /data-task-prepared/u);
    strict_1.default.deepEqual(await asked(), []);
    const rental = await w.agreedRental(make, 'Rental D1', at(5), at(7));
    await w.book(rental, unit, at(5), at(7));
    const why = `Loader D1 is not free: Rental orders Rental D1, confirmed, ${at(5).replace('T', ' ')} to ${at(7).replace('T', ' ')}. Return it, or finish or cancel that first.`;
    const page = await review();
    strict_1.default.ok(page.includes(why), page);
    strict_1.default.match(page, /data-task-review-refusal/u);
    strict_1.default.doesNotMatch(page, /data-task-prepared/u);
    strict_1.default.deepEqual(await asked(), [
        ['one', `Send to repair is not possible now. ${why} Nothing was changed.`],
    ]);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a repair takes a free unit by its own step, and is not refused for having it', async () => {
    const w = await shared();
    const make = await w.setting('D2');
    const unit = (await make.unit('Loader D2')).recordId;
    const job = (await make.job('Job D2', unit)).recordId;
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    const reviewed = await w.review(three_in_one_setup_js_1.TYPES.job, job, 'take_unit_in');
    await w.confirm(three_in_one_setup_js_1.TYPES.job, 'take_unit_in', reviewed);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
});
(0, node_test_1.default)('a unit booked from now, with no hour typed, is refused with its times', async () => {
    const w = await shared();
    const make = await w.setting('D3');
    const unit = (await make.unit('Loader D3')).recordId;
    const until = at(2);
    const rental = await w.agreedRental(make, 'Rental D3', new Date(Date.now() - 60_000).toISOString().slice(0, 16), until);
    await w.world.invoke(`${three_in_one_setup_js_1.TYPES.rental}_unit_hold`, {
        recordId: rental,
        expectedRevision: (await w.world.read(three_in_one_setup_js_1.TYPES.rental, rental)).revision,
        arguments: {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'now', end: until },
        },
    });
    // The state writer asks it in the role records are written in.
    await strict_1.default.rejects(w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'send_to_repair'), /Loader D3 is not free: Rental orders Rental D3, held, \d{4}-\d\d-\d\d \d\d:\d\d to \d{4}-\d\d-\d\d 09:00\./u);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
});
