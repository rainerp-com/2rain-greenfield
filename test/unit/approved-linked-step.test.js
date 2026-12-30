"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ONE-DOOR-1 (b), without a database: what is approved includes the step, the
 * words each person reads, and what the design refuses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const move_approval_js_1 = require("../../packages/postgres-provider/src/move-approval.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const one_door_fixture_js_1 = require("../helpers/one-door-fixture.js");
const NS = 'northstar.app';
const step = {
    operationId: `${NS}:operation.custom_visit_action_send_out`,
    relationId: `${NS}:relation.custom_delivery_visit`,
    stepId: `${NS}:linkedstep.custom_delivery_complete.move`,
    targetEntityId: `${NS}:entity.custom_visit`,
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    operationKind: 'move',
};
(0, node_test_1.default)('the compiled step is part of what is approved; a move without one keeps its bytes', () => {
    const input = { recordId: 'a', expectedRevision: 3 };
    const plain = (0, move_approval_js_1.approvalArgumentsDigest)('move', input);
    // Pinned: the digest every approval stored before this packet carries.
    strict_1.default.equal(plain, '28cea75aa4b9403a17321414b859d90e7d6bf216b4b0176aa96b2c9a4a8675fa');
    const covered = (0, move_approval_js_1.approvalArgumentsDigest)('move', input, undefined, [step]);
    strict_1.default.notEqual(covered, plain, 'the step is not bound');
    // The presser's own review of the linked record is not the approver's.
    strict_1.default.equal((0, move_approval_js_1.approvalArgumentsDigest)('move', { ...input, linkedSteps: [{ stepId: step.stepId, targetRevision: 7 }] }, undefined, [step]), covered);
    for (const other of [
        { ...step, operationId: `${NS}:operation.other` },
        { ...step, relationId: `${NS}:relation.other` },
    ])
        strict_1.default.notEqual((0, move_approval_js_1.approvalArgumentsDigest)('move', input, undefined, [other]), covered);
    // On a move with no step the key is unknown and stays visible.
    strict_1.default.notEqual((0, move_approval_js_1.approvalArgumentsDigest)('move', { ...input, linkedSteps: [] }), plain);
});
(0, node_test_1.default)('approval and step compile together, whichever is put on first, and ask for their own reader', () => {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step: patch } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    for (const patches of [
        [...before, patch, one_door_fixture_js_1.approveComplete],
        [...before, one_door_fixture_js_1.approveComplete, patch],
    ]) {
        const applied = (0, index_js_2.applyCustomizationPatches)(base, patches);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 400));
        if (applied.status !== 'applied')
            return;
        const compiled = (0, linked_step_js_1.compiledLinkedSteps)(applied.authored);
        strict_1.default.equal(compiled.problem, null);
        strict_1.default.ok(compiled.moves.has(linked_step_fixture_js_1.completeOp));
        strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(applied.authored).includes(linked_step_js_1.LINKED_STEP_APPROVAL_OPERATION_READER));
    }
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)((0, linked_move_fixture_js_1.linkedMoveAuthored)()).includes(linked_step_js_1.LINKED_STEP_APPROVAL_OPERATION_READER), 'a design without both asks for a newer reader');
    const text = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, one_door_fixture_js_1.oneDoorRelease)())
        .application.compiled.stagedArtifacts.map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .join('\n');
    strict_1.default.match(text, /"kind":"moveApprovalRefusal"/u);
    strict_1.default.match(text, /"kind":"linkedStepWitness"/u);
});
(0, node_test_1.default)('the form and the assistant offer an approved action, and every text says what its approval covers', () => {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step: patch } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const ready = (0, index_js_2.applyCustomizationPatches)(base, [...before, one_door_fixture_js_1.approveComplete]);
    strict_1.default.equal(ready.status, 'applied');
    if (ready.status !== 'applied')
        return;
    const target = (0, linked_step_js_2.linkedStepTargets)(ready.authored).find(({ entityId }) => entityId === linked_move_fixture_js_1.deliveryId);
    const move = target.moves.find(({ action }) => action === 'Complete');
    strict_1.default.equal(move.needsApproval, true);
    const choice = target.steps.find(({ operation }) => operation === step.operationId);
    const { kind, entity, action, link, operation } = patch;
    strict_1.default.deepEqual((0, linked_step_js_2.draftLinkedStep)([target], { kind, entity, action, link, operation }), patch);
    const words = 'The approval of Complete on a Delivery covers this step too: whoever approves reads both, and a person who may not read the Visit cannot approve it. An approval given before the step was added does not count.';
    strict_1.default.ok((0, linked_step_js_2.linkedStepSentence)(target, move, choice).endsWith(words));
    const definition = (patches) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(base, [...before, ...patches]);
        strict_1.default.equal(applied.status, 'applied');
        return applied.authored;
    };
    const both = definition([one_door_fixture_js_1.approveComplete, patch]);
    // Whichever half the change adds, its reviewer reads the sentence, once.
    for (const from of [definition([one_door_fixture_js_1.approveComplete]), definition([patch])])
        strict_1.default.deepEqual((0, render_js_1.approvalSentences)(from, both).filter((line) => line === words), [words]);
    strict_1.default.ok(!(0, render_js_1.approvalSentences)(both, both).includes(words));
});
(0, node_test_1.default)('a named approver whose role may not read the linked record is refused at compile', () => {
    const problem = (reads) => {
        const authored = (0, linked_move_fixture_js_1.linkedMoveAuthored)([one_door_fixture_js_1.approveComplete]);
        authored.staffRoles = [
            ...(authored.staffRoles ?? []),
            {
                roleKey: 'checker',
                label: 'Checker',
                applicationPermissions: [
                    `${NS}:permission.custom_delivery_approve_complete`,
                    `${NS}:permission.custom_delivery_read`,
                    ...reads,
                ].sort(),
                manageStaff: false,
            },
        ];
        const complete = authored.stateMachines.find(({ entity }) => entity.targetId === linked_move_fixture_js_1.deliveryId).transitions[0];
        complete.approval = {
            ...complete.approval,
            approver: { kind: 'role', roleKey: 'checker' },
        };
        return (0, move_approvals_js_1.moveApprovalProblem)((0, index_js_1.normalizeApplicationPackage)(authored))
            ?.rule;
    };
    strict_1.default.match(problem([]) ?? '(accepted)', /The staff role “Checker” is named as the approver of “Delivery” but may not .*custom_visit_read.*, so nobody could approve/u);
    strict_1.default.equal(problem([`${NS}:permission.custom_visit_read`]), undefined);
});
(0, node_test_1.default)('the approver reads the step in words, and never a name they may not read', () => {
    const words = {
        target: 'Visit',
        state: (id) => id.split('_').at(-1),
    };
    const operations = [
        {
            operationId: step.operationId,
            label: 'Send out',
            effect: {
                kind: 'transitionStateEffect',
                fromStateId: 'visit_Reserved',
                toStateId: 'visit_Out',
            },
        },
    ];
    const design = {
        operationId: step.operationId,
        targetEntityId: step.targetEntityId,
    };
    strict_1.default.match((0, approval_linked_step_js_1.approvalStepSentence)({ ...design, access: 'read', targetRecordId: 'id', name: 'V-7' }, operations, words), /^This action also does “Send out” on Visit V-7, from Reserved to Out,/u);
    // BATCH-262: who has a booked record afterwards is a part of the yes.
    const after = (does) => (0, approval_linked_step_js_1.approvalStepSentence)({ ...design, access: 'read', targetRecordId: 'id', name: 'V-7', does }, operations, words);
    strict_1.default.match(after('takes'), /After it this record has Visit V-7, and nobody/u);
    strict_1.default.match(after('keeps'), /After it this record still has Visit V-7, and/u);
    strict_1.default.match(after('lets'), /After it this record no longer has Visit V-7\./u);
    // Even handed one, a text for a person who may not read it holds no name.
    const hidden = (0, approval_linked_step_js_1.approvalStepSentence)({ ...design, access: 'policy', targetRecordId: 'id-7', name: 'V-7' }, operations, words);
    strict_1.default.match(hidden, /on a linked Visit that you may not read\./u);
    strict_1.default.doesNotMatch(hidden, /V-7|id-7/u);
    strict_1.default.match((0, approval_linked_step_js_1.approvalStepSentence)({ ...design, access: 'empty' }, operations, words), /It is linked to none now, so the action stops until it is/u);
    strict_1.default.equal((0, approval_linked_step_js_1.approvalStepRefusal)([{ access: 'read' }]), null);
    strict_1.default.equal((0, approval_linked_step_js_1.approvalStepRefusal)(undefined), null);
    strict_1.default.match((0, approval_linked_step_js_1.approvalStepRefusal)([{ access: 'policy' }]), /may not read/u);
    strict_1.default.match((0, approval_linked_step_js_1.approvalStepRefusal)([{ access: 'unavailable' }]), /could not be read just now/u);
    // A record the reader may not read carries no step either.
    strict_1.default.equal((0, record_approvals_js_1.withoutHiddenValues)({
        valuesHidden: true,
        input: null,
        linkedSteps: [{ ...design, access: 'read' }],
    }).linkedSteps, undefined);
});
