"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINKED-STEP-MOVE-2: a linked move that needs its own approval compiles, is
 * offered and says so; and the Customize form and the assistant take a linked
 * step off with the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const change_title_js_1 = require("../../packages/postgres-provider/src/change-title.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const targetsOf = (authored) => (0, index_js_2.customizationTargets)(authored);
const removal = {
    kind: 'addLinkedStep',
    entity: linked_move_fixture_js_1.deliveryId,
    action: 'Complete',
    remove: true,
};
(0, node_test_1.default)('a linked move with its own approval compiles, whichever is put on first, and the approver reads what it needs', async () => {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    for (const chain of [
        [...before, linked_move_fixture_js_1.approveSendOut, step],
        [...before, step, linked_move_fixture_js_1.approveSendOut],
    ]) {
        const applied = (0, index_js_2.applyCustomizationPatches)(base, chain);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        const compiled = (0, linked_step_js_1.compiledLinkedSteps)(applied.authored);
        strict_1.default.equal(compiled.problem, null);
        strict_1.default.equal(compiled.moves.get(linked_step_fixture_js_1.completeOp)?.[0]?.operationId, linked_move_fixture_js_1.sendOutOp);
    }
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'northstar.app:package.application'),
        base,
        chain: [...before, linked_move_fixture_js_1.approveSendOut, step],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.some((line) => line.endsWith('Send out needs its own approval: without one that covers the visit as it is, neither record moves.')), lines.join('\n'));
});
(0, node_test_1.default)('the choice and the page say the approval is needed, and what to do', () => {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const ready = (0, index_js_2.applyCustomizationPatches)(base, [...before, linked_move_fixture_js_1.approveSendOut]);
    strict_1.default.equal(ready.status, 'applied');
    const target = targetsOf(ready.authored).linkedSteps.find((t) => t.entityId === linked_move_fixture_js_1.deliveryId);
    const step = target.steps.find((s) => s.operation === linked_move_fixture_js_1.sendOutOp);
    strict_1.default.equal(step.needsApproval, true);
    strict_1.default.match((0, linked_step_js_2.linkedStepSentence)(target, target.moves[0], step), /needs its own approval: without one that covers the Visit as it is, neither record moves\.$/u);
    const line = (0, linked_step_review_js_1.linkedMoveLine)({
        kind: 'move',
        stepId: 's',
        operationId: linked_move_fixture_js_1.sendOutOp,
        targetEntityId: 'b',
        targetRecordId: 'r',
        outcome: 'needsApproval',
    }, {
        step: 'Send out',
        target: 'Visit',
        targetName: 'V-1',
        state: () => 'Out',
    });
    strict_1.default.equal(line, 'Visit V-1 needs an approval before Send out, and none covers it as it is now. Ask for approval of Send out on the visit, then come back and confirm.');
});
(0, node_test_1.default)('taking a step off: the form and the assistant draft the same member, and the move is offered again', async () => {
    const authored = (0, linked_move_fixture_js_1.linkedMoveAuthored)();
    const targets = targetsOf(authored);
    strict_1.default.deepEqual(targets.linkedStepRemovals?.map((r) => [
        r.entityId,
        r.action,
        r.targetLabel,
    ]), [[linked_move_fixture_js_1.deliveryId, 'Complete', 'Visit']]);
    // The form.
    const drafted = [];
    const service = {
        draft: (input) => {
            drafted.push(input);
            strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(input).status, 'parsed');
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve(targets),
    };
    const url = 'http://local/?customize';
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null);
    const form = /<form method="post">(?:(?!<\/form>).)*?Take a linked step off Delivery.*?<\/form>/su.exec(page.html)?.[0];
    strict_1.default.ok(form, 'no form takes the step off');
    // Post exactly what the rendered form carries.
    const fields = Object.fromEntries([...form.matchAll(/name="(\w+)" value="([^"]*)"/gu)].map((m) => [
        m[1],
        m[2],
    ]));
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, fields);
    strict_1.default.equal(response.statusCode, 200, response.html);
    strict_1.default.match(response.html, /Complete on a Delivery no longer also does/u);
    strict_1.default.deepEqual(drafted, [removal]);
    // The assistant.
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Linked steps moves do today/u);
    const answers = [
        {
            tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addLinkedStep'] },
        },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: removal },
    ];
    const proposal = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'linked-move-scripted',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: '',
                toolCalls: answer
                    ? [{ id: 'c', input: answer.input, name: answer.tool }]
                    : [],
            });
        },
    }, 'Completing a delivery should no longer send the visit out', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual(proposal.patch, removal);
    // It applies, and the move takes another step.
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(base);
    const off = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        step,
        removal,
    ]);
    strict_1.default.equal(off.status, 'applied');
    const again = targetsOf(off.authored);
    strict_1.default.equal(again.linkedStepRemovals, undefined);
    strict_1.default.deepEqual((0, linked_step_js_2.draftLinkedStep)(again.linkedSteps, {
        kind: 'addLinkedStep',
        entity: linked_move_fixture_js_1.deliveryId,
        action: 'Complete',
        link: linked_move_fixture_js_1.deliveryVisit,
        operation: linked_move_fixture_js_1.sendOutOp,
    }), step);
});
(0, node_test_1.default)('only a listed step is taken off, and a removal names no new step', () => {
    const removals = targetsOf((0, linked_move_fixture_js_1.linkedMoveAuthored)()).linkedStepRemovals;
    for (const wrong of [
        { ...removal, action: 'Reopen' },
        { ...removal, entity: `${linked_move_fixture_js_1.deliveryId}_x` },
        { ...removal, link: linked_move_fixture_js_1.deliveryVisit, operation: linked_move_fixture_js_1.sendOutOp },
    ])
        strict_1.default.throws(() => (0, linked_step_js_2.draftLinkedStepRemoval)(removals, wrong));
    strict_1.default.throws(() => (0, linked_step_js_2.draftLinkedStep)([], removal), /names no new step/u);
});
/** What the approver reads for one change set, from the real compared diff. */
function said(before, change) {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const at = (chain) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(base, chain);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return (0, index_js_1.normalizeApplicationPackage)({
            ...applied.authored,
            package: base.package,
        });
    };
    const from = at(before);
    const to = at([...before, { kind: 'changeSet', patches: change }]);
    const { text } = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: (0, index_js_3.diffSemanticModels)(from, to) },
        from: from,
        storage: [],
        to: to,
    });
    strict_1.default.doesNotMatch(text, /No change a person would see/u, 'LINKED-STEP-MOVE-2 B1: a changed move reads as nothing');
    return text;
}
const cancelVisit = {
    kind: 'extendLifecycle',
    entity: linked_move_fixture_js_1.visitId,
    states: [{ label: 'Cancelled' }],
    transitions: [
        {
            label: 'Cancel visit',
            from: 'Reserved',
            to: 'Cancelled',
            cancels: true,
        },
    ],
};
const cancelOp = 'northstar.app:operation.custom_visit_action_cancel_visit';
const secondVisit = 'northstar.app:relation.custom_delivery_second_visit';
const doing = (operation, link = linked_move_fixture_js_1.deliveryVisit) => ({
    kind: 'addLinkedStep',
    entity: linked_move_fixture_js_1.deliveryId,
    action: 'Complete',
    link,
    operation,
});
(0, node_test_1.default)('exchanging the linked step of a move in one change set is said in words: another move, another booking step, another link', () => {
    const { before } = (0, linked_move_fixture_js_1.linkedMoveChain)();
    // The defect as reviewed: "sends the visit out" becomes "cancels it".
    const move = said([...before, cancelVisit, doing(linked_move_fixture_js_1.sendOutOp)], [removal, doing(cancelOp)]);
    strict_1.default.match(move, /Delivery "Complete" does another linked step from now on: “Cancel visit” on the Visit its “Visit” link names\. It no longer does “Send out” on the Visit its “Visit” link names\./u);
    strict_1.default.match(move, /also moves the Visit it links to from Reserved to Cancelled \(Cancel visit\)/u);
    // Hand over exchanged for Return.
    const booking = said([...before, doing(linked_step_fixture_js_1.handOverOp)], [removal, doing(linked_step_fixture_js_1.returnOp)]);
    strict_1.default.match(booking, /does another linked step from now on: “Return/u);
    strict_1.default.match(booking, /It no longer does “Hand over/u);
    strict_1.default.match(booking, /also returns the Equipment on the Visit/u);
    // The same move on the record another link names.
    strict_1.default.match(said([
        ...before,
        {
            kind: 'addLink',
            entity: linked_move_fixture_js_1.deliveryId,
            label: 'Second visit',
            target: linked_move_fixture_js_1.visitId,
        },
        doing(linked_move_fixture_js_1.sendOutOp),
    ], [removal, doing(linked_move_fixture_js_1.sendOutOp, secondVisit)]), /“Send out” on the Visit its “Second visit” link names\. It no longer does “Send out” on the Visit its “Visit” link names\./u);
});
(0, node_test_1.default)('an approval put on or taken off a move that a live linked step does names the first record too', () => {
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)();
    strict_1.default.match(said([...before, step], [linked_move_fixture_js_1.approveSendOut, cancelVisit]), /Delivery "Complete" also does “Send out” on the Visit its “Visit” link names, so it now waits too: unless that record has already moved, neither record moves without an approval that covers it as it is\./u);
    strict_1.default.match(said([...before, linked_move_fixture_js_1.approveSendOut, step], [{ ...linked_move_fixture_js_1.approveSendOut, required: false }, cancelVisit]), /Delivery "Complete" also does “Send out” on the Visit its “Visit” link names, and no longer waits for an approval of it\./u);
});
(0, node_test_1.default)('two more blocks that keep their ID: an approval that now covers values, and a new action on a lifecycle', () => {
    const { before } = (0, linked_move_fixture_js_1.linkedMoveChain)();
    strict_1.default.match(said([...before, linked_move_fixture_js_1.approveSendOut], [
        { ...linked_move_fixture_js_1.approveSendOut, required: false },
        { ...linked_move_fixture_js_1.approveSendOut, argumentFields: [linked_move_fixture_js_1.driverNote] },
    ]), /Visit "Send out": the person who asks for the approval enters "Driver note", and the approval covers those values\./u);
    strict_1.default.match(said(before, [
        {
            kind: 'extendLifecycle',
            entity: linked_move_fixture_js_1.visitId,
            states: [],
            transitions: [
                { label: 'Close early', from: 'Reserved', to: 'Returned' },
            ],
        },
    ]), /New action on Visit: "Close early" changes "Reserved" to "Returned" after confirmation\./u);
});
(0, node_test_1.default)('a change that takes a linked step off is titled as a removal', () => {
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(removal), 'Takes off a linked step between records');
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(doing(linked_move_fixture_js_1.sendOutOp)), 'Adds a linked step between records');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(removal), 'Linked step of Complete: taken off');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(doing(linked_move_fixture_js_1.sendOutOp)), 'Linked step of Complete: added');
});
