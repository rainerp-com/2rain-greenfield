"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINKED-STEP S2 (docs/design-notes/LINKED-STEP.md §11 S2, rulings Q8, R1-R4):
 * Return is the second linkable operation on the same member. Completing a
 * Pickup, confirmed by a person, also does Return on the booking of the Visit
 * it links to. Here: the member and admission, rung 108, the preview, the
 * outcome the booking state gives, the one command (no quantity, no time),
 * the writer's compares, and the page's lines. The engine, billing and the
 * start guard are pinned in test/postgres/linked-step-return.test.ts.
 */
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const merged_steps_js_1 = require("../../packages/canonical-model/src/merged-steps.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const linked_step_runner_js_1 = require("../../packages/postgres-provider/src/linked-step-runner.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const visit = `${NS}:entity.custom_visit`;
const u = (n) => `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// ------------------------------------------------------------ the member
(0, node_test_1.default)('S2: addLinkedStep takes Return on the same member; the move compiles its step and rides rung 108', () => {
    const d = (0, linked_step_fixture_js_1.linkedReturnAuthored)();
    const machine = d.stateMachines.find((m) => m.entity.targetId === linked_step_fixture_js_1.pickupId);
    strict_1.default.deepEqual(machine.transitions[0].linkedSteps, [
        {
            kind: 'linkedStep',
            operationId: linked_step_fixture_js_1.returnOp,
            relationId: linked_step_fixture_js_1.pickupVisit,
            schemaVersion: 'v6',
            stepId: linked_step_fixture_js_1.returnStepId,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
        },
    ]);
    const compiled = (0, index_js_1.compiledLinkedSteps)(d);
    strict_1.default.equal(compiled.problem, null);
    strict_1.default.deepEqual(compiled.moves.get(linked_step_fixture_js_1.pickupCompleteOp), [
        {
            operationId: linked_step_fixture_js_1.returnOp,
            relationId: linked_step_fixture_js_1.pickupVisit,
            stepId: linked_step_fixture_js_1.returnStepId,
            targetEntityId: visit,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
        },
    ]);
    // A runtime at rung 103 reads Hand over only; a Return step asks for 108.
    strict_1.default.ok((0, index_js_1.declaresLinkedReturn)((0, merged_steps_js_1.mergedSteps)(d)));
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)(d).every((floor) => floor >= index_js_1.LINKED_STEP_RETURN_OPERATION_READER));
    const handOverOnly = (0, linked_step_fixture_js_1.linkedStepAuthored)();
    strict_1.default.equal((0, index_js_1.declaresLinkedReturn)((0, merged_steps_js_1.mergedSteps)(handOverOnly)), false);
    strict_1.default.ok(index_js_1.LINKED_STEP_RETURN_OPERATION_READER > index_js_1.LINKED_STEP_OPERATION_READER);
});
(0, node_test_1.default)('S2 admission: only Hand over or Return on a unit or pool role; a class Return is refused by name', () => {
    const refusal = (mutate) => {
        const d = structuredClone((0, linked_step_fixture_js_1.linkedReturnAuthored)());
        mutate(d);
        return (0, index_js_1.compiledLinkedSteps)(d).problem?.rule;
    };
    const step = (d) => d.stateMachines.find((m) => m.entity.targetId === linked_step_fixture_js_1.pickupId).transitions[0].linkedSteps[0];
    strict_1.default.equal(refusal((d) => {
        step(d).operationId = `${NS}:operation.custom_visit_rental_hold`;
    }), 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.');
    strict_1.default.equal(refusal((d) => {
        const op = d.operations.find((o) => o.operationId === linked_step_fixture_js_1.returnOp);
        op.booking.kind = 'class';
    }), 'A linked step cannot hand over or return a class booking.');
    // Any other fulfilment command (pause, swap, ...) is not linkable.
    strict_1.default.equal(refusal((d) => {
        const op = d.operations.find((o) => o.operationId === linked_step_fixture_js_1.returnOp);
        op.booking.operation = 'pause';
    }), 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.');
});
(0, node_test_1.default)('S2: the approver reads the Return preview sentence and the standing line', async () => {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...before, step, ...(0, linked_step_fixture_js_1.pickupPatches)(), (0, linked_step_fixture_js_1.returnStep)()],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.includes("When a person moves a Pickup to Completed, that same confirmation also returns the Equipment on the Visit it links to (Return), all of it that is out, recorded when they confirm. If the person's review showed it already returned on that visit's booking, and nothing changed before they confirm, the pickup completes and both records say who returned it and when. If it cannot be returned — it is not out, or there is no booking — the pickup does not move."), lines.join('\n'));
    strict_1.default.ok(lines.includes('A person confirms; no workflow or assistant can do this step on its own.'));
});
// ------------------------------------------------------------ the step
const live = {
    bookingId: u(20),
    state: 'inUse',
    kind: 'unit',
    revision: 3,
    resourceId: u(30),
    agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
    handedOverAt: '2031-03-04T09:12:00Z',
    handedOverBy: u(50),
};
const returned = {
    bookingId: u(20),
    state: 'returned',
    revision: 4,
    resourceId: u(30),
    returnedAt: '2031-03-04T15:00:00Z',
    returnedBy: u(51),
    returnedByName: 'Kim',
};
const state = (over = {}) => ({
    ownerCompany: u(10),
    ownerRevision: 3,
    mayHandOver: true,
    operation: 'return',
    now: '2031-03-04T16:00:00Z',
    latestState: null,
    latest: null,
    live,
    ...over,
});
(0, node_test_1.default)('S2: the booking state gives one Return outcome; already returned only with its return row; permission on every branch', () => {
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state()), 'return');
    // Return has no hours check: after the booked hours the unit still comes back.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ now: '2031-03-05T09:00:00Z' })), 'return');
    // An imported in-use booking (no hand-over row) can still be returned.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: { ...live, handedOverAt: null, handedOverBy: null } })), 'return');
    for (const held of ['hold', 'confirmed'])
        strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: { ...live, state: held } })), 'notOut');
    const none = { live: null, latestState: 'returned' };
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ ...none, latest: returned })), 'alreadyReturned');
    strict_1.default.deepEqual((0, linked_step_runner_js_1.linkedStepBooking)(state({ ...none, latest: returned })), {
        bookingId: u(20),
        revision: 4,
        outcome: 'alreadyReturned',
    });
    // No return row (an imported returned booking): nobody to name, no booking.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({
        ...none,
        latest: { ...returned, returnedAt: null, returnedBy: null },
    })), 'noBooking');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({
        live: null,
        latestState: 'cancelled',
        latest: { ...returned, state: 'cancelled' },
    })), 'noBooking');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: null })), 'noBooking');
    // R4: the Return permission, on both branches.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ mayHandOver: false })), 'permission');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ ...none, latest: returned, mayHandOver: false })), 'permission');
    // S1 is unchanged when the role is Hand over.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ operation: 'start', live })), 'alreadyOut');
});
const compiledStep = {
    operationId: linked_step_fixture_js_1.returnOp,
    relationId: linked_step_fixture_js_1.pickupVisit,
    stepId: linked_step_fixture_js_1.returnStepId,
    targetEntityId: visit,
    time: 'confirmation',
    whenLinkEmpty: 'stop',
};
const moveDefinition = {
    operationId: linked_step_fixture_js_1.pickupCompleteOp,
    effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: linked_step_fixture_js_1.pickupId },
        linkedSteps: [compiledStep],
    },
};
const reviewed = (expect, revision) => ({
    stepId: linked_step_fixture_js_1.returnStepId,
    targetRecordId: u(40),
    targetRevision: 3,
    bookingId: u(20),
    bookingRevision: revision,
    expect,
});
(0, node_test_1.default)('S2: the Return command is built once, with no quantity, time or reason; already returned attests nothing (R3)', async () => {
    const attested = [];
    const authority = (expect) => ({
        verify: () => u(1),
        reviewedInput: () => ({
            linkedSteps: [reviewed(expect, expect === 'return' ? 3 : 4)],
        }),
        approvalPool: {
            query: async (_text, values) => {
                attested.push(values);
                return { rows: [] };
            },
        },
    });
    const request = {
        input: { recordId: u(41) },
        idempotencyKey: u(60),
        channel: 'UI',
        confirmationGrant: 'token',
        context: { tenantId: u(2), environmentId: u(3), principalId: u(50) },
        view: {
            release: { releaseId: 'r' },
            pointer: { fence: 1 },
            // DELIVER-UNIT-1: a release in which this role moves no stock.
            projections: {
                operation: {
                    payload: {
                        kind: 'operationCatalogPayload',
                        schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
                        operations: [],
                    },
                },
            },
        },
    };
    const actor = {
        actor: { executionPrincipal: { kind: 'HUMAN', principalId: u(50) } },
    };
    const plan = await (0, linked_step_runner_js_1.prepareLinkedSteps)(authority('return'), request, moveDefinition, actor);
    strict_1.default.equal(attested.length, 1);
    // Q8: no returnedQuantity -- the engine returns what is out.
    strict_1.default.deepEqual(plan.steps[0].command, {
        bookingId: u(20),
        bookingRevision: 3,
        recordId: u(40),
        expectedOwnerRevision: 3,
        expectedRevision: 3,
    });
    // The same bytes go to the attest and, later, to booking_apply.
    strict_1.default.equal(attested[0][7], linked_step_fixture_js_1.returnOp);
    strict_1.default.deepEqual(attested[0][9], plan.steps[0].command);
    const done = await (0, linked_step_runner_js_1.prepareLinkedSteps)(authority('alreadyReturned'), request, moveDefinition, actor);
    strict_1.default.equal(attested.length, 1, 'an already-returned step attested a grant');
    strict_1.default.equal(done.steps[0].command, undefined);
});
/** A scripted client: the state read says one thing; the writer records. */
function scripted(read) {
    const calls = [];
    const client = {
        query: async (text, values = []) => {
            calls.push({ text, values });
            if (text.includes('booking_linked_state'))
                return { rows: [{ state: read }] };
            if (text.includes('record_linked_step_run'))
                return {
                    rows: [
                        {
                            result: {
                                handedOverBy: u(51),
                                handedOverAt: '2031-03-04T15:00:00Z',
                            },
                        },
                    ],
                };
            if (text.includes('booking_apply'))
                return { rows: [{ result: {} }] };
            return {
                rows: [{ revision: '2', company: u(10), target: u(40) }],
            };
        },
    };
    return { client: client, calls };
}
const storageOf = {
    entities: [
        {
            entityId: linked_step_fixture_js_1.pickupId,
            physicalTableName: 'custom_pickup',
            legalEntity: { column: 'legal_entity_id' },
            recordIdentity: { column: 'record_id' },
            optimisticRevision: { column: 'revision' },
            archive: { archivedAtColumn: 'archived_at' },
        },
    ],
    relations: [
        {
            relationId: linked_step_fixture_js_1.pickupVisit,
            sourceEntityId: linked_step_fixture_js_1.pickupId,
            targetEntityId: visit,
            relationColumn: { physicalName: 'custom_pickup_visit' },
        },
    ],
};
const run = (client, expect, revision) => (0, linked_step_runner_js_1.runLinkedSteps)(client, storageOf, {
    input: { recordId: u(41) },
    idempotencyKey: u(60),
    channel: 'UI',
    view: {
        release: { releaseId: 'r' },
        pointer: { fence: 1 },
        // DELIVER-UNIT-1: a release in which this role moves no stock.
        projections: {
            operation: {
                payload: {
                    kind: 'operationCatalogPayload',
                    schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
                    operations: [],
                },
            },
        },
    },
}, moveDefinition, {
    human: u(50),
    steps: [
        {
            compiled: compiledStep,
            reviewed: reviewed(expect, revision),
            ...(expect === 'return'
                ? {
                    requestKey: u(70),
                    grantId: u(71),
                    command: { bookingId: u(20) },
                }
                : {}),
        },
    ],
}, u(10), { actor: {}, requestId: 'q' }, 'p', (body) => body());
(0, node_test_1.default)('S2 writer: Return applies and records "returned"; reviewed already returned records without the engine; a Return made after a "will return" review is stale', async () => {
    const out = scripted(state());
    const runs = await run(out.client, 'return', 3);
    strict_1.default.equal(runs[0].outcome, 'returned');
    strict_1.default.ok(out.calls.some((c) => c.text.includes('booking_apply')));
    const join = out.calls.find((c) => c.text.includes('record_linked_step_run'));
    strict_1.default.equal(join.values[6], 'returned');
    const back = scripted(state({ live: null, latestState: 'returned', latest: returned }));
    const done = await run(back.client, 'alreadyReturned', 4);
    strict_1.default.equal(done[0].outcome, 'alreadyReturned');
    strict_1.default.equal(back.calls.some((c) => c.text.includes('booking_apply')), false, 'an already-returned step called the engine');
    // R1: reviewed "will return" (revision 3); returned by hand since (revision 4).
    const raced = scripted(state({ live: null, latestState: 'returned', latest: returned }));
    await strict_1.default.rejects(run(raced.client, 'return', 3), (error) => {
        strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
        strict_1.default.equal(error.reason, 'stale');
        return true;
    });
    strict_1.default.equal(raced.calls.some((c) => c.text.includes('booking_apply') ||
        c.text.includes('record_linked_step_run')), false);
    // R4: the Return permission is required on the already-returned branch.
    const barred = scripted(state({
        live: null,
        latestState: 'returned',
        latest: returned,
        mayHandOver: false,
    }));
    await strict_1.default.rejects(run(barred.client, 'alreadyReturned', 4), (error) => {
        strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
        strict_1.default.equal(error.reason, 'permission');
        return true;
    });
});
(0, node_test_1.default)('S2 page: will return, already returned, not out and no permission read apart; B shows who returned and from which pickup', () => {
    const names = {
        step: 'return rental unit',
        target: 'Visit',
        targetName: 'Order A',
        unitName: 'U-7',
        unitRole: 'equipment',
        zone: 'America/Toronto',
        source: 'pickup',
        move: 'complete',
    };
    const line = (outcome, extra = {}) => (0, linked_step_review_js_1.linkedStepLine)({
        stepId: linked_step_fixture_js_1.returnStepId,
        operationId: linked_step_fixture_js_1.returnOp,
        targetEntityId: visit,
        targetRecordId: u(40),
        operation: 'return',
        outcome: outcome,
        ...extra,
    }, names);
    strict_1.default.equal(line('return', { viewerName: 'Sam' }), 'This will also return rental unit U-7 on Visit Order A (all of it that is out), recorded as Sam when you confirm.');
    strict_1.default.equal(line('alreadyReturned', {
        returnedByName: 'Kim',
        returnedAt: '2031-03-04T15:00:00Z',
    }), 'U-7 was already returned on Visit Order A by Kim at 4 March 2031, 10:00. Confirming records that, as you; nothing is returned again.');
    strict_1.default.equal(line('notOut'), "U-7 isn't out on Visit Order A yet, so there is nothing to return.");
    strict_1.default.equal(line('permission'), "You can't return on visits.");
    strict_1.default.equal(line('noBooking', { latestState: 'returned' }), 'The booking on Visit Order A was returned, and no return was recorded.');
    strict_1.default.equal(line('refused'), 'Visit Order A could not be returned.');
    const run = {
        stepId: linked_step_fixture_js_1.returnStepId,
        aRecord: u(41),
        aOperation: linked_step_fixture_js_1.pickupCompleteOp,
        bRecord: u(40),
        handedOverBy: u(51),
        handedOverByName: 'Kim',
        handedOverAt: '2031-03-04T15:00:00Z',
        humanId: u(50),
        humanName: 'Sam',
        createdAt: '2031-03-04T16:00:00Z',
    };
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRunLine)({ ...run, outcome: 'returned' }, 'Pickup P-1', 'Complete', 'America/Toronto'), 'Returned by Kim at 4 March 2031, 10:00, from Pickup P-1.');
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRunLine)({ ...run, outcome: 'alreadyReturned' }, 'Pickup P-1', 'Complete', 'America/Toronto'), 'Pickup P-1 (Complete) on 4 March 2031, 11:00; already returned by Kim at 4 March 2031, 10:00.');
});
