"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINKED-STEP-MOVE slice 1a (docs/design-notes/LINKED-STEP-MOVE.md, Status
 * AMENDED): the Customize member writes a move step, the compiler admits it
 * by M1-M11 with their sentences, the approver's preview sentence, the pure
 * parts of the step (outcome, refusal map), the page's lines, and the
 * architecture of B's run (the by-hand functions, amendment 1).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const merged_steps_js_1 = require("../../packages/canonical-model/src/merged-steps.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_admission_js_1 = require("../../packages/compiler/src/linked-step-admission.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const linked_step_js_1 = require("../../packages/customization/src/linked-step.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const linked_step_runner_js_1 = require("../../packages/postgres-provider/src/linked-step-runner.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_2 = require("../helpers/linked-step-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const machineOf = (d, entity) => d.stateMachines.find((m) => m.entity.targetId === entity);
const completeTransition = (d) => machineOf(d, linked_move_fixture_js_1.deliveryId).transitions[0];
const sendOutTransition = (d) => machineOf(d, linked_move_fixture_js_1.visitId).transitions.find((t) => t.label === 'Send out');
(0, node_test_1.default)('addLinkedStep naming a move writes a move step (operationKind, .move id) and rides its rung', () => {
    const d = (0, linked_move_fixture_js_1.linkedMoveAuthored)();
    strict_1.default.deepEqual(completeTransition(d).linkedSteps, [
        {
            kind: 'linkedStep',
            operationId: linked_move_fixture_js_1.sendOutOp,
            relationId: linked_move_fixture_js_1.deliveryVisit,
            schemaVersion: 'v6',
            stepId: linked_move_fixture_js_1.moveStepId,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
            operationKind: 'move',
        },
    ]);
    strict_1.default.ok((0, index_js_1.declaresLinkedMove)((0, merged_steps_js_1.mergedSteps)(d)));
    const compiled = (0, index_js_1.compiledLinkedSteps)(d);
    strict_1.default.equal(compiled.problem, null);
    strict_1.default.deepEqual(compiled.moves.get(linked_step_fixture_js_1.completeOp), [
        {
            operationId: linked_move_fixture_js_1.sendOutOp,
            relationId: linked_move_fixture_js_1.deliveryVisit,
            stepId: linked_move_fixture_js_1.moveStepId,
            targetEntityId: linked_move_fixture_js_1.visitId,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
            operationKind: 'move',
        },
    ]);
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)(d).includes(index_js_1.LINKED_STEP_MOVE_OPERATION_READER));
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, linked_move_fixture_js_1.linkedMoveRelease)()).application;
    const text = release.compiled.stagedArtifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .join('\n');
    strict_1.default.match(text, /"operationKind":"move"/u);
    strict_1.default.match(text, /"kind":"linkedStepWitness"/u);
});
(0, node_test_1.default)('LINKED-MOVE-REDO-1: the Customize form and the assistant list the move and draft the same member', () => {
    const base = (0, linked_step_fixture_js_2.linkedStepBase)();
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const ready = (0, index_js_2.applyCustomizationPatches)(base, before);
    strict_1.default.equal(ready.status, 'applied', JSON.stringify(ready).slice(0, 400));
    const targets = (0, linked_step_js_1.linkedStepTargets)(ready.authored);
    const delivery = targets.find((t) => t.entityId === linked_move_fixture_js_1.deliveryId);
    strict_1.default.ok(delivery, JSON.stringify(targets));
    const offered = delivery.steps.filter((s) => s.link === linked_move_fixture_js_1.deliveryVisit);
    // Both Visit moves a person confirms are listed, beside any booking step.
    strict_1.default.ok(offered.some((s) => s.operation === linked_move_fixture_js_1.sendOutOp));
    strict_1.default.ok(offered.some((s) => s.operation === linked_move_fixture_js_1.returnOrderOp));
    // The screen form and the drafter turn the listed choice into the same
    // member the patch names, and it applies to the same definition.
    const member = (0, linked_step_js_1.draftLinkedStep)(targets, {
        kind: 'addLinkedStep',
        entity: linked_move_fixture_js_1.deliveryId,
        action: 'Complete',
        link: linked_move_fixture_js_1.deliveryVisit,
        operation: linked_move_fixture_js_1.sendOutOp,
    });
    strict_1.default.deepEqual(member, step);
    const applied = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        member,
    ]);
    strict_1.default.equal(applied.status, 'applied');
    strict_1.default.equal((0, index_js_1.compiledLinkedSteps)(applied.authored).problem, null);
    // LINKED-STEP-MOVE-2 (M2 lifted): a Visit move that needs an approval is
    // offered, and the choice says so.
    const approved = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        {
            kind: 'requireApproval',
            entity: linked_move_fixture_js_1.visitId,
            action: 'Send out',
        },
    ]);
    strict_1.default.equal(approved.status, 'applied');
    strict_1.default.deepEqual((0, linked_step_js_1.linkedStepTargets)(approved.authored)
        .flatMap((t) => t.steps)
        .filter((s) => s.operation === linked_move_fixture_js_1.sendOutOp)
        .map((s) => s.needsApproval), [true]);
    strict_1.default.ok(offered.every((s) => s.needsApproval === undefined), 'a move with no approval was said to need one');
});
(0, node_test_1.default)('the reviewed token carries ids, a revision and an outcome only; kinds do not mix', () => {
    const move = {
        stepId: linked_move_fixture_js_1.moveStepId,
        targetRecordId: '76100000-0000-4000-8000-000000000001',
        targetRevision: 2,
        expect: 'move',
    };
    strict_1.default.ok(index_js_1.ReviewedLinkedSteps.safeParse([move]).success);
    strict_1.default.ok(!index_js_1.ReviewedLinkedSteps.safeParse([{ ...move, fromStateId: 'x' }]).success);
    strict_1.default.ok(!index_js_1.ReviewedLinkedSteps.safeParse([{ ...move, expect: 'handOver' }]).success);
});
// ------------------------------------------------------------ admission
function problemOf(mutate, progress = []) {
    const d = structuredClone((0, linked_move_fixture_js_1.linkedMoveAuthored)());
    mutate(d);
    return (0, linked_step_admission_js_1.linkedStepProblem)(d, undefined, {
        progressOperationIds: new Set(progress),
        revision: d,
    })?.rule;
}
(0, node_test_1.default)('admission M1-M4: a move a person confirms on the linked type, with or without its own approval, no values, no step of its own', () => {
    strict_1.default.equal(problemOf((d) => {
        sendOutTransition(d).approval = {
            kind: 'moveApproval',
            decider: {
                kind: 'permissionReference',
                schemaVersion: 'v6',
                targetId: 'x',
            },
            schemaVersion: 'v6',
        };
    }), 
    // Admitted past M2 (LINKED-STEP-MOVE-2); the next rule needs storage,
    // which this helper does not pass.
    'A linked step needs stored record types.');
    strict_1.default.equal(problemOf((d) => {
        sendOutTransition(d).argumentFields = [
            {
                kind: 'fieldReference',
                schemaVersion: 'v6',
                targetId: `${NS}:field.custom_visit_driver_note`,
            },
        ];
    }), 'A move that asks for values cannot be a linked step yet.');
    strict_1.default.equal(problemOf((d) => {
        const op = d.operations.find((o) => o.operationId === linked_move_fixture_js_1.sendOutOp);
        op.confirmation = 'none';
    }), 'A linked step does a move a person confirms on the linked record type.');
    // A move step naming the delivery's own move: not on the linked type.
    strict_1.default.equal(problemOf((d) => {
        completeTransition(d).linkedSteps[0].operationId = linked_step_fixture_js_1.completeOp;
    }), 'A linked step does a move a person confirms on the linked record type.');
    // M4: B's move carries a linked step itself.
    strict_1.default.equal(problemOf((d) => {
        sendOutTransition(d).linkedSteps = [
            {
                ...completeTransition(d).linkedSteps[0],
                stepId: `${NS}:linkedstep.other`,
            },
        ];
    }), 'A linked step cannot do a move that has a linked step itself.');
});
(0, node_test_1.default)('admission M7-M11 (amendments 2, 6, 10): progress, the 0127 keys, Decide moves, stepped Decide moves, customer-linked types', () => {
    strict_1.default.equal(problemOf(() => undefined, [linked_move_fixture_js_1.sendOutOp]), 'A move that records progress cannot be a linked step yet.');
    for (const key of [
        'booking',
        'changeApproval',
        'stagedChangeWriter',
        'custody',
        'stockBinding',
        'documentPosting',
    ])
        strict_1.default.equal(problemOf((d) => {
            d.operations.find((o) => o.operationId === linked_move_fixture_js_1.sendOutOp)[key] =
                {};
        }), 'A move that also books, posts, stages or moves stock cannot be a linked step.', key);
    const decide = (approve, entity) => (d) => {
        d.customerLinks = [
            {
                entityId: entity,
                purpose: {
                    kind: 'decide',
                    approveOperationId: approve,
                    declineOperationId: linked_move_fixture_js_1.returnOrderOp,
                },
            },
        ];
    };
    // M10: the stepped move itself is a customer's Decide move.
    strict_1.default.equal(problemOf(decide(linked_step_fixture_js_1.completeOp, linked_move_fixture_js_1.deliveryId)), 'A move that does a linked step is pressed by a person only.');
    // M9: the target move is a customer's Decide move.
    strict_1.default.equal(problemOf(decide(linked_move_fixture_js_1.sendOutOp, linked_move_fixture_js_1.visitId)), 'A move a customer decides on a link cannot be a linked step.');
    // M11 (MQ6 default): customers sign on the linked type.
    strict_1.default.equal(problemOf((d) => {
        d.customerLinks = [{ entityId: linked_move_fixture_js_1.visitId, purpose: { kind: 'sign' } }];
    }), 'A linked step cannot move a record type customers sign or decide on, yet.');
    // M10: a capability declaring the stepped move's edge.
    strict_1.default.equal(problemOf((d) => {
        d.operations.push({
            operationId: `${NS}:operation.other_capability`,
            lifecycle: 'active',
            confirmation: 'humanRequired',
            effect: {
                kind: 'registeredCapabilityEffect',
                capability: { targetId: 'x' },
                transitions: [
                    { targetId: completeTransition(d).transitionId },
                ],
            },
        });
    }), 'A move that does a linked step is pressed by a person only.');
});
(0, node_test_1.default)('the approver reads the move preview sentence and the standing line', async () => {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const base = (0, linked_step_fixture_js_2.linkedStepBase)();
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...before, step],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.includes('When a person moves a Delivery to Completed, that same confirmation also moves the Visit it links to from Reserved to Out (Send out), with the same checks as pressing Send out. If the visit was already Out when the person reviewed, the delivery moves and both records say so. If the visit cannot be moved — it is not Reserved, its own checks refuse, or the person may not send out it — the delivery does not move. Rules on this move see the visit before it is moved.'), lines.join('\n'));
});
(0, node_test_1.default)('a move step applied twice is refused; remove: true takes it off', () => {
    const base = (0, linked_step_fixture_js_2.linkedStepBase)();
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const twice = (0, index_js_2.applyCustomizationPatches)(base, [...before, step, step]);
    strict_1.default.equal(twice.status, 'unsupported');
    const removed = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        step,
        {
            kind: 'addLinkedStep',
            entity: linked_move_fixture_js_1.deliveryId,
            action: 'Complete',
            remove: true,
        },
    ]);
    strict_1.default.equal(removed.status, 'applied');
    strict_1.default.equal('linkedSteps' in
        completeTransition(removed.authored), false);
});
// ------------------------------------------------------------ the step
(0, node_test_1.default)("B's state names the outcome; B's by-hand refusals map to the step's reasons and never return", () => {
    const target = {
        definition: {
            effect: {
                fromStateId: 'reserved',
                toStateId: 'out',
            },
        },
    };
    strict_1.default.equal((0, linked_step_runner_js_1.linkedMoveOutcome)(target, 'reserved'), 'move');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedMoveOutcome)(target, 'out'), 'alreadyMoved');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedMoveOutcome)(target, 'returned'), 'wrongState');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedMoveOutcome)(target, null), 'wrongState');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_REVISION_CONFLICT'), 'stale');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_MUTATION_PRECONDITION_FAILED'), 'stale');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_OPERATION_PRECONDITION_REFUSED'), 'stale');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_TRANSITION_GUARD_REFUSED'), 'rule');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('LINE_STOCK_SLIP_WAITING'), 'rule');
    // Amendment 12: B's declared by-hand refusals that name no rule.
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_MOVE_APPROVAL_REQUIRED'), 'needsApproval');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_RECORD_NOT_FOUND'), 'refused');
    // Fix round 1 item 1: anything else is no business refusal.
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('MODULE_PROVIDER_FAILURE'), null);
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)(null), null);
});
/**
 * Fix round 1: `runLinkedMove` over a scripted client. A (delivery `a1`, in
 * company `c1`) links to B (visit `b1`, revision 3, in `c1`, Reserved); the
 * review said "move" at revision 3. Each scene changes one fact.
 */
function moveScene(change = {}) {
    const calls = [];
    let onWriteClient = false;
    const storage = {
        entities: [
            {
                entityId: 'app:entity.delivery',
                physicalTableName: 'delivery',
                legalEntity: { column: 'legal_entity_id' },
                recordIdentity: { column: 'record_id' },
                optimisticRevision: { column: 'revision' },
                archive: { archivedAtColumn: 'archived_at' },
            },
            {
                entityId: 'app:entity.visit',
                physicalTableName: 'visit',
                columns: [{ canonicalFieldId: 'app:field.state', physicalName: 'st' }],
                legalEntity: { column: 'legal_entity_id' },
                recordIdentity: { column: 'record_id' },
                optimisticRevision: { column: 'revision' },
                archive: { archivedAtColumn: 'archived_at' },
            },
        ],
        relations: [
            {
                relationId: 'app:relation.delivery_visit',
                sourceEntityId: 'app:entity.delivery',
                targetEntityId: 'app:entity.visit',
                relationColumn: { physicalName: 'visit' },
            },
        ],
    };
    const client = {
        query: async (sql, values = []) => {
            if (sql.includes('north_star_module."delivery"'))
                return {
                    rows: [
                        { revision: '1', company: 'c1', target: change.aTarget ?? 'b1' },
                    ],
                };
            if (sql.includes('north_star_module."visit"')) {
                calls.push(`readB:${values[0]}`);
                return {
                    rows: [
                        {
                            revision: String(change.bRevision ?? 3),
                            company: change.bCompany ?? 'c1',
                            state: change.bState ?? 'reserved',
                        },
                    ],
                };
            }
            // BOOKING-EDGES-1: asked as the runtime login whether a booking of A
            // exchanged the record it links to: none did, so it is that one still.
            if (sql.includes('current_user'))
                return { rows: [{ role: 'runtime' }] };
            if (sql.includes('record_holds_of'))
                return {
                    rows: [{ holds: { holders: [], had: false, now: values[2] } }],
                };
            throw new Error(`unexpected SQL ${sql}`);
        },
    };
    const target = {
        stepId: 'app:linkedstep.complete.move',
        definition: {
            operationId: 'app:operation.send_out',
            effect: {
                entity: { targetId: 'app:entity.visit' },
                stateFieldId: 'app:field.state',
                fromStateId: 'reserved',
                toStateId: 'out',
            },
        },
        readBackDefinition: {},
    };
    const step = {
        stepId: target.stepId,
        operationKind: 'move',
        operationId: target.definition.operationId,
        relationId: 'app:relation.delivery_visit',
        targetEntityId: 'app:entity.visit',
    };
    const request = {
        input: { recordId: 'a1', expectedRevision: 1 },
        idempotencyKey: 'k1',
        view: {
            release: { releaseId: 'r1' },
            projections: {
                operation: {
                    payload: {
                        kind: 'operationCatalogPayload',
                        operations: [],
                        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
                    },
                },
            },
        },
        linkedMoveTargets: [target],
        authorizeLinkedMove: async () => {
            calls.push(onWriteClient ? 'decide:writeClient' : 'decide:elsewhere');
            return 'allow';
        },
    };
    const hooks = {
        lockedEpoch: async () => {
            calls.push('lockEpoch');
            return change.lockedEpoch ?? 'p1';
        },
        onWriteClient: async (decide) => {
            onWriteClient = true;
            try {
                return await decide();
            }
            finally {
                onWriteClient = false;
            }
        },
        run: async (_target, recordId, expectedRevision, company) => {
            calls.push(`run:${recordId}@${expectedRevision}:${company}`);
            if (change.run)
                return change.run();
            return { change: { changeDocumentId: 'cd-b' } };
        },
    };
    const go = () => (0, linked_step_runner_js_1.runLinkedMove)(client, storage, request, {
        operationId: 'app:operation.complete',
        effect: { entity: { targetId: 'app:entity.delivery' } },
    }, step, {
        stepId: step.stepId,
        targetRecordId: 'b1',
        targetRevision: 3,
        expect: 'move',
    }, 'c1', 'p1', hooks, (run) => run());
    return { calls, go };
}
const refusedFor = (reason) => (error) => {
    strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
    strict_1.default.equal(error.details.reason, reason);
    return true;
};
(0, node_test_1.default)('fix round 1: the reviewed move runs on the reviewed B, at the reviewed revision, decided on the write client', async () => {
    const { calls, go } = moveScene();
    const run = await go();
    strict_1.default.equal(run.outcome, 'moved');
    strict_1.default.deepEqual(calls, [
        'readB:b1',
        'lockEpoch',
        'decide:writeClient',
        'run:b1@3:c1',
    ]);
});
(0, node_test_1.default)('fix round 1 item 1: a deadlock or an unknown error in B keeps its identity; a declared refusal is the step reason', async () => {
    const deadlock = Object.assign(new Error('deadlock detected'), {
        code: 'MODULE_PROVIDER_FAILURE',
        providerMetadata: { sqlstate: '40P01' },
    });
    await strict_1.default.rejects(moveScene({ run: () => Promise.reject(deadlock) }).go(), (error) => error === deadlock);
    const serialization = Object.assign(new Error('could not serialize'), {
        code: '40001',
    });
    await strict_1.default.rejects(moveScene({ run: () => Promise.reject(serialization) }).go(), (error) => error === serialization);
    const bug = new TypeError('x is undefined');
    await strict_1.default.rejects(moveScene({ run: () => Promise.reject(bug) }).go(), (error) => error === bug);
    await strict_1.default.rejects(moveScene({
        run: () => Promise.reject(Object.assign(new Error('changed'), {
            code: 'MODULE_REVISION_CONFLICT',
        })),
    }).go(), refusedFor('stale'));
});
(0, node_test_1.default)('Company (amendment 4): B in another company than the one A moved in is unavailable, never moved', async () => {
    const { calls, go } = moveScene({ bCompany: 'c2' });
    await strict_1.default.rejects(go(), refusedFor('unavailable'));
    strict_1.default.ok(!calls.some((c) => c.startsWith('run:')), calls.join());
});
(0, node_test_1.default)("Epoch lock (amendment 8a): the policy epoch is locked before the decision and must be A's; else try again, never moved", async () => {
    const { calls, go } = moveScene({ lockedEpoch: 'p2' });
    await strict_1.default.rejects(go(), refusedFor('tryAgain'));
    strict_1.default.deepEqual(calls, ['readB:b1', 'lockEpoch']);
});
(0, node_test_1.default)('Found by the link: A linked to another B than the reviewed one is stale, and the other B is never read or moved', async () => {
    const { calls, go } = moveScene({ aTarget: 'b2' });
    await strict_1.default.rejects(go(), refusedFor('stale'));
    strict_1.default.deepEqual(calls, []);
});
(0, node_test_1.default)("fix round 1 item 4 (amendment 14): a refused step names its step, reason and linked operation for A's attempt", () => {
    strict_1.default.deepEqual((0, semantic_operation_gateway_js_1.linkedStepFailureDetails)(new linked_step_runner_js_1.LinkedStepRefusalError('rule', 'app:linkedstep.complete.move', 'MODULE_TRANSITION_GUARD_REFUSED', { operationId: 'app:operation.send_out', message: 'A note.' })), {
        linkedStepId: 'app:linkedstep.complete.move',
        linkedStepReason: 'rule',
        linkedOperationId: 'app:operation.send_out',
        linkedStepCode: 'MODULE_TRANSITION_GUARD_REFUSED',
    });
    strict_1.default.equal((0, semantic_operation_gateway_js_1.linkedStepFailureDetails)(new Error('other')), undefined);
});
(0, node_test_1.default)('the page says what the move step does, or why not, with a way forward (amendment 13)', () => {
    const names = {
        step: 'Send out',
        target: 'Rental order',
        targetName: 'RO-104',
        state: (stateId) => (0, linked_step_review_js_1.stateLabelFromId)(stateId, `${NS}:entity.custom_visit`),
    };
    const line = (outcome, currentStateId = null) => (0, linked_step_review_js_1.linkedMoveLine)({
        kind: 'move',
        stepId: linked_move_fixture_js_1.moveStepId,
        operationId: linked_move_fixture_js_1.sendOutOp,
        targetEntityId: linked_move_fixture_js_1.visitId,
        targetRecordId: 'r',
        outcome: outcome,
        fromStateId: `${NS}:state.custom_visit_reserved`,
        toStateId: `${NS}:state.custom_visit_out`,
        currentStateId,
    }, names);
    strict_1.default.equal(line('move'), "This will also move Rental order RO-104 from Reserved to Out (Send out), with the same checks as pressing Send out. Send out's own checks run when you confirm.");
    strict_1.default.equal(line('alreadyMoved'), 'Rental order RO-104 was already Out. Confirming records that; it is not moved again.');
    strict_1.default.equal(line('wrongState', `${NS}:state.custom_visit_returned`), "Rental order RO-104 is Returned, so it can't be moved to Out (Send out). Move it back to Reserved first, or ask whoever manages Customize to change this step.");
    strict_1.default.equal(line('permission'), "You can't send out rental orders.");
    strict_1.default.equal((0, linked_step_review_js_1.linkedMoveLine)({
        kind: 'move',
        stepId: linked_move_fixture_js_1.moveStepId,
        operationId: linked_move_fixture_js_1.sendOutOp,
        targetEntityId: linked_move_fixture_js_1.visitId,
        targetRecordId: null,
        outcome: 'unavailable',
    }, { ...names, targetName: null }), "The linked rental order can't be found.");
});
(0, node_test_1.default)("amendment 1: B's run calls every listed by-hand function, in the by-hand order", () => {
    const source = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-runtime-interpreter.ts', 'utf8');
    const start = source.indexOf('  async #runLinkedMove(');
    strict_1.default.ok(start > 0, '#runLinkedMove is missing');
    const end = source.indexOf('\n  }\n', start);
    const body = source.slice(start, end);
    const order = [
        'parseMutationInput(',
        'assertOperationSystemInputStorageContract(',
        'this.#authorizeValidationReads(',
        'withModuleRuntimeRole(',
        'lockTotalledParents(',
        'prepareMutationOnClient(',
        'this.#boundWriteInvariants(',
        'executeMutationOnClient(',
        'validateSelectionSources(',
        'refreshHeaderTotals(',
        'acceptedCommand(',
        'translateModuleProviderError(',
    ];
    let at = 0;
    for (const call of order) {
        const found = body.indexOf(call, at);
        strict_1.default.ok(found >= 0, `#runLinkedMove does not call ${call} in order`);
        at = found;
    }
    // Fix round 1 item 7: B's own input digest, never A's.
    strict_1.default.match(body, /inputDigest: digestOperationInput\(input\)/u);
    strict_1.default.doesNotMatch(body, /parent\.inputDigest/u);
    // Fix round 1 item 2: B's occurrence is named by B's own action.
    strict_1.default.match(body, /set_config\('north_star\.creation_action', \$1, true\)",\s*\[request\.definition\.operationId\]/u);
    // Fix round 1 item 3: B's decision is made on this write's connection.
    strict_1.default.match(source, /onWriteClient: \(decide\) =>\s*withRecordCompanyPolicyClient\(\s*this\.pool,\s*client,/u);
    strict_1.default.match(body, /parentGuards: parent\.parentGuards/u);
    strict_1.default.match(body, /readBackDefinition: target\.readBackDefinition/u);
    strict_1.default.match(body, /editCompany: company/u);
});
