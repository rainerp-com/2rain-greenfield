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
// postgres-suite: postgres-786 (estimate 300 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a hire: return freight of 60.00 stays out of the
 * first bill, is named there as waiting, and comes by itself onto the last one,
 * on one bill with the rent of 270.00. A second trade for the same parts.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const stage_bills_hire_days_js_1 = require("../helpers/stage-bills-hire-days.js");
const stage_bills_hire_js_1 = require("../helpers/stage-bills-hire.js");
let opened;
const world = () => (opened ??= (0, lost_unit_world_js_1.lostWorld)('stage-bills-hire', {
    steps: stage_bills_hire_js_1.HIRE_STEPS,
    bare: true,
    daily: true,
    day: '90.00',
}));
(0, node_test_1.after)(async () => {
    await (await opened)?.admin.end();
});
(0, node_test_1.default)('60.00 of freight waits, and comes with the 270.00 of rent', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const { hire, back } = await (0, stage_bills_hire_days_js_1.hired)(w, 'Freight', ['Delivery', '45'], ['Freight back', '60', 'freight_back']);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /Freight back on Freight \(CAD 60\.00\) waits: it is billed once nothing booked here is planned or out any more\./u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['45.00']]);
    const [first] = await w.bills(before);
    await w.date(first.id);
    await w.post(three_in_one_setup_js_1.TYPES.invoice, first.id);
    const now = await (0, stage_bills_hire_days_js_1.known)(w);
    await back();
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, now), [['270.00', '60.00']]);
    // Undone: that draft is gone, the 45.00 stands.
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.UNDO, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, now), []);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['45.00']]);
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, now), [['270.00', '60.00']]);
});
(0, node_test_1.default)('rent that was drafted before stands on the same bill', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const { hire, back } = await (0, stage_bills_hire_days_js_1.hired)(w, 'Rent first', [
        'Freight back',
        '60',
        'freight_back',
    ]);
    await back();
    await w.generate(hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['270.00']]);
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['270.00', '60.00']]);
});
(0, node_test_1.default)('an agreed total covers the rent as well, by every door', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const { hire, back } = await (0, stage_bills_hire_days_js_1.hired)(w, 'Agreed', ['The whole hire', '200', 'agreed_total'], ['Freight on top', '60', 'freight_on_top'], ['Delivery', '45']);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /Freight on top on Agreed \(CAD 60\.00\) waits/u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['200.00']]);
    await back();
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)(w.generate(hire)), /has an agreed total, which stands for its work, so nothing else is billed\./u);
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['200.00', '60.00']]);
});
(0, node_test_1.default)('nothing was ever booked: billed with the rest, and said', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const hire = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'No pump', [
        'Freight back',
        '60',
        'freight_back',
    ]);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire), /Nothing was ever booked, so it is billed with the rest\./u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['60.00']]);
});
(0, node_test_1.default)('a line waits for a linked job, and the page says there is none', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const hire = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'Cleaned', ['Cleaning', '80', 'after_the_job'], ['Delivery', '45']);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /Cleaning on Cleaned \(CAD 80\.00\) waits: .*there is none now/u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['45.00']]);
});
/** "Ready to bill" of the extras, as the page reads it: by order, the amount
 * and what of it waits. */
const ready = async (w) => {
    const { runtime } = w.world;
    const read = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.unbilledLines.ready(view, w.company, view.projections.surface.payload.documentGenerations.find(({ label }) => label === 'Bill extras')));
    strict_1.default.equal(read.status, 'read');
    return new Map((read.status === 'read' ? read.rows : []).map(({ recordId, amount, waits }) => [recordId, { amount, waits }]));
};
(0, node_test_1.default)('cancelled before it went out: the freight waits no longer', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const unit = await w.unit('Pump cancelled', null);
    const hire = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'Called off', [
        'Freight back',
        '60',
        'freight_back',
    ]);
    await w.book(hire, unit, (0, lost_unit_world_js_1.at)(3), (0, lost_unit_world_js_1.at)(5));
    // Still planned: it is on the list in every live stage, with the reason.
    const listed = (await ready(w)).get(hire);
    strict_1.default.equal(listed?.amount, 'CAD 60.00');
    strict_1.default.match(String(listed?.waits), /is planned or out any more/u);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /waits: it is billed once/u);
    const booking = await w.booking(hire);
    await w.press(hire, 'cancel', {
        bookingId: booking.id,
        bookingRevision: booking.revision,
        reason: 'Called off',
    });
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['60.00']]);
    strict_1.default.equal((await ready(w)).get(hire), undefined);
});
(0, node_test_1.default)('only a person on the page prepares the bill', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const hire = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'By itself', ['Delivery', '45']);
    const reviewed = await w.review(stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.ok(reviewed.grant);
    const { runtime } = w.world;
    for (const channel of ['API', 'AGENT', 'WORKFLOW'])
        await strict_1.default.rejects(runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: stage_bills_hire_days_js_1.CLOSE,
            input: reviewed.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: reviewed.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, channel))));
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), []);
});
