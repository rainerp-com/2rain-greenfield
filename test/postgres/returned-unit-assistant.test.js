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
// postgres-suite: postgres-181 (estimate 441 s)
/**
 * GREEN-TAG-1 (review B2): the assistant returns a unit in the configured
 * company. Its plan names the unit, the record that is opened and the first
 * move; the yes covers exactly those; a refusal names a right only when that
 * right is missing. Also a unit with a second stage that cannot be booked,
 * and a line failed while the check is released.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-assistant', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, returned_unit_setup_js_1.composeSecondStop)())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
/** A unit of a kind with one question, out with a customer. */
async function out(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const name = `Rental ${code}`;
    return { w, make, unit, name, ...(await w.rentOut(make, unit, name)) };
}
const said = ({ shown }) => shown[0]?.steps[0]?.effect;
const START = '“Start check” (which also does “Send to repair” on the linked fleet units), or if that is not possible “Start check of a noted unit” (which also does “Take noted unit in” on the linked fleet units)';
(0, node_test_1.default)('the assistant returns a unit: the plan names the unit, the check and its first move, and one yes makes them once', async () => {
    const { w, unit, name, rental } = await out('S1');
    const { CHECK, TYPES } = w;
    const back = (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`);
    // Without a yes nothing happens.
    const declined = await w.asked(TYPES.rental, rental, back, { yes: false });
    strict_1.default.match((await declined.run()).error ?? '', /did not approve/u);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
    // Also where the owner lets an AI employee act without asking.
    const plan = await w.asked(TYPES.rental, rental, back, {
        runsEverything: true,
    });
    strict_1.default.equal(plan.planned.isError, false, JSON.stringify(plan.plan));
    strict_1.default.equal(plan.shown.length, 1, 'the check was opened without a yes');
    strict_1.default.equal(plan.shown[0].steps[0].operationLabel, 'Return Fleet unit');
    // A type the company made itself: by its name, with its page.
    strict_1.default.equal(plan.shown[0].steps[0].targetText, name);
    strict_1.default.match(plan.shown[0].steps[0].targetEntityId, new RegExp(`${TYPES.rental}$`, 'u'));
    strict_1.default.equal(said(plan), `returns Loader S1. The same confirmation also opens one unit checks record, with its lines. If it cannot be opened, nothing is recorded. Its first move is made at once: ${START}.`);
    const done = await plan.run();
    strict_1.default.equal(done.steps[0].outcome, 'succeeded', JSON.stringify(done));
    const checks = await w.named(CHECK, name);
    strict_1.default.equal(checks.length, 1);
    strict_1.default.equal(await w.state(CHECK, checks[0].recordId), 'being_checked');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    // The same request again answers the same, and a new plan has nothing out.
    strict_1.default.equal((await plan.run()).steps[0].outcome, 'succeeded');
    strict_1.default.equal((await w.named(CHECK, name)).length, 1);
    const again = await w.asked(TYPES.rental, rental, back);
    strict_1.default.equal(again.shown.length, 0);
    strict_1.default.match(again.plan.error ?? '', /No fleet units is handed over on this record that can be returned here/u);
});
(0, node_test_1.default)('the same request sent twice through the gateway opens one check; one that names no opening is refused', async () => {
    const { w, unit, name, rental, booking } = await out('S2');
    const { CHECK, TYPES } = w;
    const operationId = (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`);
    const input = {
        recordId: rental,
        expectedRevision: (await w.world.read(TYPES.rental, rental)).revision,
        arguments: {
            bookingId: booking.bookingId,
            bookingRevision: booking.revision,
        },
    };
    const check = `${agent_world_js_1.NS}:entity.${CHECK}`;
    const moves = ['start_check', 'start_check_of_a_noted_unit'].map((move) => (0, booking_edges_world_js_1.op)(`${CHECK}_action_${move}`));
    const send = (key, opening) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: key,
        confirmationGrant: w.world.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
    }, w.world.runtime.operationMediation.issueInvocation(view, 'AGENT', undefined, opening)));
    // Nobody read it, or something else was read: nothing is recorded.
    for (const read of [
        undefined,
        { entityId: check, moves: moves.slice(0, 1) },
        { entityId: `${agent_world_js_1.NS}:entity.${TYPES.job}`, moves },
    ]) {
        const refused = await send((0, node_crypto_1.randomUUID)(), read).then(() => null, (error) => error);
        strict_1.default.equal(refused?.message, "Return Fleet unit was not recorded: it also opens another record, which nobody has said yes to. A person confirms it on the record's page. Nothing was changed.");
        strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
        strict_1.default.equal((await w.named(CHECK, name)).length, 0);
    }
    const key = (0, node_crypto_1.randomUUID)();
    const first = await send(key, { entityId: check, moves });
    const second = await send(key, { entityId: check, moves });
    strict_1.default.ok(first.opened);
    strict_1.default.deepEqual(second.opened, first.opened);
    strict_1.default.equal((await w.named(CHECK, name)).length, 1);
});
(0, node_test_1.default)('a refusal names the right that is really missing, and changes nothing', async () => {
    const { w, unit, name, rental } = await out('S3');
    const { CHECK, TYPES } = w;
    const back = (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`);
    for (const [permission, sentence] of [
        [`${CHECK}_create`, 'You need permission to add one.'],
        [
            `${CHECK}_action_start_check`,
            'You need permission to make its first move, “Start check”.',
        ],
        [
            `${TYPES.unit}_action_send_to_repair`,
            'You need permission for “Send to repair” on the record it links to.',
        ],
    ]) {
        const report = await w.without(permission, async () => (await w.asked(TYPES.rental, rental, back)).run());
        strict_1.default.equal(report.steps[0].error?.replace(/^\w+: /u, ''), `Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused. ${sentence} Nothing was changed.`);
        strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
        strict_1.default.equal((await w.named(CHECK, name)).length, 0);
    }
    const done = await (await w.asked(TYPES.rental, rental, back)).run();
    strict_1.default.equal(done.steps[0].outcome, 'succeeded', JSON.stringify(done));
});
(0, node_test_1.default)('a record opened by an ordinary first move is named in the plan too', async () => {
    const { w, name, rental, booking } = await out('S4');
    const { CHECK, TYPES } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    // Nobody read what it opens: refused, also where nothing else would stop it.
    const workshop = (0, booking_edges_world_js_1.op)(`${CHECK}_action_hand_to_the_workshop`);
    const input = {
        recordId: check,
        expectedRevision: (await w.world.read(CHECK, check)).revision,
    };
    const { runtime } = w.world;
    const unread = await runtime.entry
        .run(booking_slot_ui_world_js_1.manager, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: workshop,
        input,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: runtime.operationMediation.issueOrdinaryGrant(view, workshop, input),
    }, runtime.operationMediation.issueInvocation(view, 'AGENT')))
        .then(() => 'recorded', (error) => error.message);
    strict_1.default.equal((await w.named(TYPES.job, name)).length, 0, 'the assistant opened a record nobody had read about');
    strict_1.default.match(unread, /which nobody has said yes to/u);
    const plan = await w.asked(CHECK, check, workshop);
    strict_1.default.equal(said(plan), 'moves this unit checks from being checked to with the workshop. The same confirmation also opens one jobs record. If it cannot be opened, nothing is recorded. Its first move is made at once: “Open”.');
    strict_1.default.equal((await plan.run()).steps[0].outcome, 'succeeded');
    const jobs = await w.named(TYPES.job, name);
    strict_1.default.equal(jobs.length, 1);
    strict_1.default.equal(await w.state(TYPES.job, jobs[0].recordId), 'open');
});
(0, node_test_1.default)('a check lets go into a second stage that cannot be booked; the repair takes the unit on and brings it back', async () => {
    const { w, unit, name, rental, booking } = await out('S5');
    const { CHECK, TYPES } = w;
    const press = async (type, record, action) => w.confirm(type, action, await w.review(type, record, action));
    const refused = (action) => w.move(TYPES.unit, unit, action).then(() => 'accepted', (error) => error.message);
    const check = (await w.press(rental, 'return', booking)).opened;
    strict_1.default.match(await refused('back_in_service'), new RegExp(`Unit checks ${name} still holds it`, 'u'));
    await w.answer(w.LINES, check, ['fail']);
    await press(CHECK, check, 'not_usable');
    const [repair, ...more] = await w.named(TYPES.job, name);
    strict_1.default.equal(more.length, 0);
    strict_1.default.equal(await w.state(TYPES.job, repair.recordId), 'unit_in_repair');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    // Now the repair holds it, and the check no longer does.
    const held = await refused('back_in_service');
    strict_1.default.match(held, new RegExp(`Jobs ${name} still holds it`, 'u'));
    strict_1.default.doesNotMatch(held, /Unit checks/u);
    await w.answer(w.FINDINGS, repair.recordId, ['pass']);
    await press(TYPES.job, repair.recordId, 'return_unit_to_service');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a line failed at the moment of the release never leaves the unit free with a failed line', async () => {
    const { w, unit, rental, booking } = await out('S6');
    const { CHECK, LINES, TYPES } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    await w.answer(LINES, check, ['pass']);
    const [line] = await w.linesOf(LINES, check);
    const reviewed = await w.review(CHECK, check, 'ready');
    const [ready, failed] = await Promise.allSettled([
        w.confirm(CHECK, 'ready', reviewed),
        w.move(LINES, line.recordId, 'fail_after_pass'),
    ]);
    const wins = [ready, failed].filter((one) => one.status === 'fulfilled');
    strict_1.default.equal(wins.length, 1, JSON.stringify([ready, failed]));
    strict_1.default.deepEqual([await w.state(TYPES.unit, unit), await w.state(LINES, line.recordId)], ready.status === 'fulfilled'
        ? ['available', 'pass']
        : ['in_repair', 'fail']);
});
(0, node_test_1.default)('the assistant returns a unit without a second connection', async () => {
    const { w, unit, name, rental } = await out('S7');
    const { CHECK, TYPES } = w;
    const done = await (0, pool_of_one_js_1.onPoolOfOne)('the assistant’s Return', async () => (await w.asked(TYPES.rental, rental, (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`))).run());
    strict_1.default.equal(done.steps[0].outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.equal((await w.named(CHECK, name)).length, 1);
});
(0, node_test_1.default)('a refusal names no right that would not help, and the next first move is tried', async () => {
    const { w, make, unit, name, rental, booking } = await out('S8');
    const { CHECK, TYPES } = w;
    const answerOf = (run) => run.then(() => 'recorded', (error) => error.message);
    // The unit waits in a stage neither first move starts from, so the right
    // to “Send to repair”, or to “Start check” itself, is not what is missing.
    await w.move(TYPES.unit, unit, 'send_to_repair');
    await w.move(TYPES.unit, unit, 'queue_for_repair');
    const stage = 'Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused. The record it links to is in a stage none of the first moves of Unit checks can start from. Nothing was changed.';
    const back = () => w.press(rental, 'return', booking);
    strict_1.default.equal(await answerOf(back()), stage);
    for (const permission of [
        `${TYPES.unit}_action_send_to_repair`,
        `${CHECK}_action_start_check`,
    ])
        strict_1.default.equal(await w.without(permission, () => answerOf(back())), stage, permission);
    strict_1.default.equal((await w.named(CHECK, name)).length, 0);
    await w.move(TYPES.unit, unit, 'begin_repair');
    const { opened: check } = await back();
    await w.answer(w.LINES, check, ['pass']);
    await w.confirm(CHECK, 'usable_with_a_note', await w.review(CHECK, check, 'usable_with_a_note'));
    // A noted unit is taken in by the second first move, which this person may
    // make, although they may not make the first.
    const second = await w.rentOut(make, unit, 'Rental S8b', 10);
    const again = await w.without(`${CHECK}_action_start_check`, () => w.atClock(30, () => w.press(second.rental, 'return', second.booking)));
    strict_1.default.equal(await w.state(CHECK, again.opened), 'being_checked');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
});
