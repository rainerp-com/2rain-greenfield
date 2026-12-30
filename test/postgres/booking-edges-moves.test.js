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
// postgres-suite: postgres-295 (estimate 367 s)
/**
 * BOOKING-EDGES-1 (N8, N3, C2) on the configured company: a move refused or
 * warned because of the state of a linked record or a waiting booking, the
 * hours a booking takes from the order's own dates, and the sentence for a
 * code that is used already.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const validation_refusal_js_1 = require("../../apps/web/src/validation-refusal.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_2 = require("../agent/agent-world.js");
const one_day_js_1 = require("../helpers/one-day.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-moves'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const DAY = 86_400_000;
const at = (days) => `${(0, one_day_js_1.utcDay)(days)}T09:00`;
(0, node_test_1.default)('a job whose unit is in repair does not close; one without a unit does', async () => {
    const w = await shared();
    const { job: jobs, unit: units } = w.TYPES;
    const make = await w.setting('M1');
    const unit = (await make.unit('Loader M1')).recordId;
    const job = (await make.job('Job M1', unit)).recordId;
    await w.move(jobs, job, 'open');
    await w.move(units, unit, 'send_to_repair');
    const refused = await refusal(w.move(jobs, job, 'close'));
    strict_1.default.equal(await w.state(jobs, job), 'open', 'the job closed while its unit is in repair');
    strict_1.default.equal(refused?.code, 'MODULE_TRANSITION_GUARD_REFUSED', String(refused));
    strict_1.default.equal(refused.message, 'Close is not possible now. Fleet units Loader M1 is In repair, not Available. Nothing was changed.');
    await w.move(units, unit, 'back_in_service');
    await w.move(jobs, job, 'close');
    strict_1.default.equal(await w.state(jobs, job), 'closed');
    const plain = (await make.job('Job M1 plain')).recordId;
    await w.move(jobs, plain, 'open');
    await w.move(jobs, plain, 'close');
    strict_1.default.equal(await w.state(jobs, plain), 'closed');
});
(0, node_test_1.default)('sending a booked unit to repair says who waits, on the unit and through the job, and goes ahead', async () => {
    const w = await shared();
    const make = await w.setting('M2');
    const unit = (await make.unit('Loader M2')).recordId;
    const job = (await make.job('Job M2', unit)).recordId;
    await w.move(w.TYPES.job, job, 'open');
    const warnings = (type, id, action) => w.warnings(type, id, action);
    strict_1.default.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), []);
    const [starts, ends] = [at(5), at(7)];
    const rental = await w.agreedRental(make, 'Rental M2', starts, ends);
    await w.book(rental, unit, starts, ends);
    const waits = `Loader M2 is booked: Rental orders Rental M2, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
    strict_1.default.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), [
        waits,
    ]);
    // The job's own press moves the unit too, so it says the same.
    strict_1.default.deepEqual(await warnings(w.TYPES.job, job, 'take_unit_in'), [waits]);
    await w.move(w.TYPES.unit, unit, 'send_to_repair');
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
});
(0, node_test_1.default)('the assistant says the warning before the yes, keeps it in the receipt, and stops at one nobody read', async () => {
    const w = await shared();
    const make = await w.setting('M5');
    const [starts, ends] = [at(5), at(7)];
    const booked = async (code) => {
        const unit = (await make.unit(`Loader ${code}`)).recordId;
        const rental = await w.agreedRental(make, `Rental ${code}`, starts, ends);
        const book = () => w.book(rental, unit, starts, ends);
        return { unit, book };
    };
    const waits = (code) => `Loader ${code} is booked: Rental orders Rental ${code}, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
    const shown = [];
    const plan = async (unit, before = () => Promise.resolve(), runsEverything = false) => {
        const assistant = new index_js_1.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: w.world.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: agent_world_js_2.COMPANY,
            autoApproveReversible: true,
            ...(runsEverything
                ? {
                    aiEmployee: {
                        approvedArgument: 'approved',
                        confirmation: () => Promise.resolve(new Proxy({}, { get: () => 'run' })),
                    },
                }
                : {}),
            approve: async (one) => {
                shown.push(one);
                await before();
                return true;
            },
        });
        await assistant.call('erp_query', {
            queryId: `${agent_world_js_1.NS}:query.${w.TYPES.unit}_get`,
            arguments: { recordId: unit },
        });
        const planned = await assistant.call('erp_plan', {
            intents: [
                {
                    operationId: (0, booking_edges_world_js_1.op)(`${w.TYPES.unit}_action_send_to_repair`),
                    target: unit,
                },
            ],
        });
        strict_1.default.equal(planned.isError, false, JSON.stringify(planned.content));
        return async () => (await assistant.call('erp_execute', {
            planId: planned.content.planId,
            executionIdempotencyKey: 'once',
        })).content;
    };
    const first = await booked('M5a');
    await first.book();
    // Also where the owner lets an AI employee act without asking.
    const run = await plan(first.unit, undefined, true);
    strict_1.default.equal(shown.length, 1, 'a warned move ran without asking a person');
    strict_1.default.equal(shown[0].reasons?.[0], waits('M5a'), 'the assistant asked for a yes without the owner’s warning');
    strict_1.default.deepEqual(shown[0].steps[0].warnings, [waits('M5a')]);
    const done = await run();
    strict_1.default.equal(done.steps[0].outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.deepEqual(done.steps[0].warnings, [waits('M5a')], 'the receipt lost the warning');
    strict_1.default.equal(await w.state(w.TYPES.unit, first.unit), 'in_repair');
    // Booked between the plan and the yes: nobody has read that.
    const second = await booked('M5b');
    const late = await plan(second.unit, second.book);
    strict_1.default.equal(shown[1].steps[0].warnings, undefined);
    const stopped = await late();
    strict_1.default.equal(await w.state(w.TYPES.unit, second.unit), 'available', 'the unit left on a yes given before the warning existed');
    strict_1.default.equal(stopped.steps[0].outcome, 'not-run', JSON.stringify(stopped));
    strict_1.default.ok(stopped.steps[0].error.startsWith(waits('M5b')));
});
(0, node_test_1.default)('a Task and the person asked to approve read the same warning', async () => {
    const w = await shared();
    const make = await w.setting('M6');
    const unit = (await make.unit('Loader M6')).recordId;
    const [starts, ends] = [at(5), at(7)];
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.unit, unit);
    await page.post('repair_task');
    const free = await page.post('repair_task', { taskStage: 'prepare' });
    strict_1.default.match(free, /data-task-prepared/u, free);
    strict_1.default.doesNotMatch(free, /data-move-warning/u);
    const rental = await w.agreedRental(make, 'Rental M6', starts, ends);
    await w.book(rental, unit, starts, ends);
    const again = (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.unit, unit);
    await again.post('repair_task');
    const review = await again.post('repair_task', { taskStage: 'prepare' });
    const waits = `Loader M6 is booked: Rental orders Rental M6, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
    strict_1.default.ok(review.includes(`data-move-warning>${waits} You can still confirm.</p>`), `the Task asked for a yes without the warning: ${review}`);
    const request = {
        approvalId: 'one',
        kind: 'move',
        status: 'PENDING',
        recordId: unit,
        recordType: `${agent_world_js_1.NS}:entity.${w.TYPES.unit}`,
        companyId: agent_world_js_2.COMPANY,
        operationId: (0, booking_edges_world_js_1.op)(`${w.TYPES.unit}_action_send_to_repair`),
        requestedBy: 'x',
        input: null,
        decidedBy: null,
        decisionReason: null,
    };
    const asked = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, surface_runtime_js_1.recordApprovalWarnings)(view, [request, { ...request, approvalId: 'two', valuesHidden: true }], w.world.runtime.operationGateway));
    strict_1.default.deepEqual([...asked], [['one', waits]]);
});
(0, node_test_1.default)('who booked it is named only to a person who may read that record', async () => {
    const w = await shared();
    const make = await w.setting('M4');
    const unit = (await make.unit('Loader M4')).recordId;
    const [starts, ends] = [at(5), at(7)];
    const rental = await w.agreedRental(make, 'Rental M4', starts, ends);
    await w.book(rental, unit, starts, ends);
    const taken = () => w.takenOf(unit, new Date(Date.now() + 4 * DAY).toISOString(), new Date(Date.now() + 8 * DAY).toISOString());
    strict_1.default.equal((await taken())[0]?.by?.recordId, rental);
    await w.without(`${w.TYPES.rental}_read`, async () => {
        strict_1.default.deepEqual(await w.warnings(w.TYPES.unit, unit, 'send_to_repair'), ['Loader M4 is booked. You cannot see which record booked it.'], 'another customer’s record was named in the warning');
        const [booking] = await taken();
        strict_1.default.equal(booking?.by, null, 'another customer’s record was named in the list');
    });
});
(0, node_test_1.default)('a code used already is named by its field', async () => {
    const w = await shared();
    await w.item('SKU-M3');
    const error = await refusal(w.item('SKU-M3'));
    strict_1.default.equal(error?.code, 'MODULE_UNIQUE_VIOLATION', String(error));
    strict_1.default.equal(error.message, '"SKU" already has this value on another record, which may be archived. Enter a different one.');
    const shown = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, validation_refusal_js_1.validationRefusalForOperation)(view, (0, booking_edges_world_js_1.op)('item_create'), error)));
    strict_1.default.deepEqual(shown?.fieldAnchors, [`${agent_world_js_1.NS}:field.item_sku`]);
});
