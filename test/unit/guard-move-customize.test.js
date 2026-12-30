"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CROSS-RECORD-RULES S1 (docs/design-notes/CROSS-RECORD-RULES.md §2): the
 * `guardMove` Customize member, `linkedIn` only. It compiles to one X3
 * guard bound to every move into the action's target state; the screen form
 * and the drafter choose from the same catalog; the preview and the refusals
 * are one sentence each. Assembly and Fabrication are test cases only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const at = (local) => `${NS}:${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const assembly = at('entity.custom_assembly');
const fabrication = at('entity.custom_fabrication');
const link = at('relation.custom_assembly_fabrication');
const types = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Fabrication',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Number', type: 'text', required: true }],
        },
        {
            kind: 'addRecordType',
            label: 'Assembly',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Number', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: assembly,
            label: 'Fabrication',
            target: fabrication,
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity: fabrication,
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'In progress' }, { label: 'Done' }],
            transitions: [
                { label: 'Begin', from: 'Open', to: 'In progress' },
                { label: 'Finish', from: 'In progress', to: 'Done' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: assembly,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Started' }, { label: 'Held' }],
            transitions: [
                { label: 'Start', from: 'Planned', to: 'Started' },
                // A second action into Started: the guard covers the state (X3 A3).
                { label: 'Resume', from: 'Held', to: 'Started' },
                { label: 'Hold', from: 'Planned', to: 'Held' },
            ],
        },
    ],
};
const guard = {
    kind: 'guardMove',
    entity: assembly,
    action: 'Start',
    requires: { kind: 'linkedIn', link, states: ['Done'] },
};
function apply(chain) {
    return (0, index_js_1.applyCustomizationPatches)(base, chain);
}
function authored(chain) {
    const result = apply(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
function refusalOf(change) {
    const result = apply([types, change]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
    const { code, message } = result;
    strict_1.default.equal(code, 'CUSTOMIZE_GUARD_MOVE_INVALID', message);
    return message;
}
const rulesOf = (d) => (d.formulaRules ?? []);
(0, node_test_1.default)('guardMove is a patch kind the drafter emits, in its own draft', () => {
    strict_1.default.ok(index_js_1.CUSTOMIZATION_PATCH_KINDS.includes('guardMove'));
    strict_1.default.ok(index_js_1.DRAFTER_KIND_NAMES.includes('guardMove'));
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)(guard).status, 'parsed');
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)({ ...guard, extra: true }).status, 'invalid');
    // S1 has linkedIn only (everyIn / noneIn / ownIn are S2).
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)({
        ...guard,
        requires: { kind: 'everyIn', via: link, states: ['Done'] },
    }).status, 'invalid');
    const grouped = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [guard, guard],
    });
    strict_1.default.equal(grouped.status, 'unsupported');
    strict_1.default.equal(grouped.missingCapability, 'move rules in a grouped draft');
});
(0, node_test_1.default)('the catalog lists the moves and the links to record types with stages', () => {
    const targets = (0, index_js_1.guardMoveTargets)(authored([types]));
    strict_1.default.deepEqual(targets.filter((t) => t.linkedLifecycles.length).map((t) => t.entityId), [assembly], 'Fabrication links nothing, so no rule on a link is offered');
    // FACTS-1: Assembly links to Fabrication, and only that is offered there.
    const linkedTo = targets.filter((t) => t.entityId !== assembly);
    strict_1.default.deepEqual(linkedTo.map((t) => [
        t.label,
        t.linkedLifecycles,
        t.linkedHere?.map((from) => [from.relationId, from.label]),
        t.booked ?? t.lineAnswers ?? t.parts ?? t.clocks ?? t.signatures ?? null,
    ]), [['Fabrication', [], [[link, 'Assembly']], null]]);
    const target = targets.find((t) => t.entityId === assembly);
    strict_1.default.deepEqual(target.moves.map((m) => [m.label, m.to]), [
        ['Start', 'Started'],
        ['Resume', 'Started'],
        ['Hold', 'Held'],
    ]);
    strict_1.default.deepEqual(target.linkedLifecycles.map((l) => [
        l.link,
        l.targetLabel,
        l.states.map((s) => s.label),
    ]), [[link, 'Fabrication', ['Open', 'In progress', 'Done']]]);
    strict_1.default.deepEqual((0, index_js_1.customizationTargets)(authored([types])).guardMoves, targets);
});
(0, node_test_1.default)('apply writes one TRUE-only X3 guard over the linked state, bound to every move into Started', () => {
    const before = authored([types]);
    const d = authored([types, guard]);
    const added = rulesOf(d).filter((r) => !rulesOf(before).some((old) => old.ruleId === r.ruleId));
    strict_1.default.equal(added.length, 1);
    const [rule] = added;
    strict_1.default.equal(rule.ruleId, at(`${index_js_1.GUARD_MOVE_RULE_LOCAL_PREFIX.slice(0, -1)}_assembly_start_1`));
    strict_1.default.deepEqual(rule.boundOperationIds, [
        at('operation.custom_assembly_action_start'),
        at('operation.custom_assembly_action_resume'),
    ]);
    strict_1.default.deepEqual(rule.fieldAnchors, [link]);
    strict_1.default.equal(rule.message, 'Assembly cannot start yet: it needs the linked Fabrication to be Done.');
    strict_1.default.equal(rule.message, (0, index_js_1.guardMoveDefaultMessage)('Assembly', 'Start', 'Fabrication', ['Done']));
    strict_1.default.deepEqual((0, index_js_1.linkedInGuardShape)(rule), {
        relationId: link,
        fieldId: at('derived_state_field.machine.custom_fabrication'),
        stateIds: [at('state.custom_fabrication_done')],
    });
    // Two stages are "any"; the owner's sentence replaces the default.
    const two = rulesOf(authored([
        types,
        {
            ...guard,
            requires: { kind: 'linkedIn', link, states: ['done', 'In progress'] },
            message: 'Finish the fabrication first.',
        },
    ])).at(-1);
    strict_1.default.equal(two.predicate.kind, 'any');
    strict_1.default.equal(two.message, 'Finish the fabrication first.');
    strict_1.default.deepEqual((0, index_js_1.linkedInGuardShape)(two)?.stateIds, [
        at('state.custom_fabrication_done'),
        at('state.custom_fabrication_in_progress'),
    ]);
});
(0, node_test_1.default)('each refusal is one sentence that names what is offered (note §2.3, A10)', () => {
    strict_1.default.equal(refusalOf({ ...guard, action: 'Launch' }), '"Assembly" has no action "Launch". Its actions are: Start, Resume, Hold.');
    strict_1.default.equal(refusalOf({
        ...guard,
        requires: { kind: 'linkedIn', link, states: ['Finished'] },
    }), 'Fabrication has no stage "Finished". Its stages are: Open, In progress, Done.');
    strict_1.default.equal(refusalOf({
        ...guard,
        requires: {
            kind: 'linkedIn',
            link: at('relation.custom_assembly_nothing'),
            states: ['Done'],
        },
    }), `Assembly has no link "${at('relation.custom_assembly_nothing')}" to a record type with stages.`);
    // A machine a capability or the kernel moves cannot wait (X3 A2).
    const orders = (0, index_js_1.guardMoveTargets)(base).map((t) => t.entityId);
    strict_1.default.ok(!orders.includes(at('entity.purchase_order')));
    // A10: a move a customer decides runs in SQL with no guard.
    const decided = authored([types]);
    decided.customerLinks = [
        {
            definitionId: at('link.custom_assembly_ok'),
            entityId: assembly,
            label: 'OK',
            purpose: {
                kind: 'decide',
                approveOperationId: at('operation.custom_assembly_action_resume'),
                declineOperationId: at('operation.custom_assembly_action_hold'),
            },
        },
    ];
    const refused = (0, index_js_1.applyCustomizationPatches)(decided, [guard]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.message, '"Start" on Assembly is decided by the customer, so it cannot wait for other records. Remove the customer decision first.');
});
(0, node_test_1.default)('the preview says what is refused and that an empty link refuses (A9)', () => {
    const { text } = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_2.normalizeApplicationPackage)(authored([types])),
        to: (0, index_js_2.normalizeApplicationPackage)(authored([types, guard])),
        storage: [],
    });
    strict_1.default.ok(text.includes('Start and Resume on Assembly will be refused unless the linked Fabrication is Done. If no Fabrication is linked, start is refused.'), text);
});
(0, node_test_1.default)('the release compiles: the X3 binder admits the guard', async () => {
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement,
        base,
        chain: [types, guard],
        tip: (0, index_js_1.serializeRelease)(tip),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 600));
});
function scripted(answers) {
    let index = 0;
    const model = {
        modelId: 'guard-move-scripted',
        next() {
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: 'c' + String(index),
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    };
    return model;
}
(0, node_test_1.default)('the drafter chooses listed IDs and drafts the same member the form does', async () => {
    const offers = (0, index_js_1.customizationTargets)(authored([types]));
    const target = offers.guardMoves.find((t) => t.entityId === assembly);
    const choice = {
        kind: 'guardMove',
        entity: assembly,
        action: target.moves[0].operationId,
        link,
        states: [target.linkedLifecycles[0].states.at(-1).stateId],
    };
    const draft = (input) => (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            tool: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['guardMove'] },
        },
        { tool: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input },
    ]), 'Make Start on Assembly wait for its Fabrication to be done', offers);
    const proposal = await draft(choice);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual(proposal.patch, guard);
    // An unknown stage or an unlisted link is never turned into a member.
    for (const wrong of [
        { ...choice, states: [at('state.custom_fabrication_finished')] },
        { ...choice, link: at('relation.custom_other') },
    ])
        strict_1.default.notEqual((await draft(wrong)).status, 'parsed');
});
(0, node_test_1.default)('the screen form offers "Rule on an action" and drafts with its preview', async () => {
    const offers = (0, index_js_1.customizationTargets)(authored([types]));
    const drafts = [];
    const service = {
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve(offers),
        draft: (patch) => {
            drafts.push(patch);
            return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
    };
    const overview = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    strict_1.default.match(overview.html, /Rule on an action: Assembly waits for the linked Fabrication/u);
    strict_1.default.match(overview.html, /If no Fabrication is linked, the action is refused\./u);
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'draft',
        kind: 'guardMove',
        entityId: assembly,
        link,
        operationId: at('operation.custom_assembly_action_start'),
        [`stage:${at('state.custom_fabrication_done')}`]: 'on',
        message: '',
    });
    strict_1.default.deepEqual(drafts, [guard], response.html.slice(0, 400));
});
(0, node_test_1.default)('review FIX 1: a refused move shows the guard sentence as text, with the code as reference', async () => {
    const { moveRefusalOf } = await import('../../apps/web/src/validation-refusal.js');
    const { moveRefusalHtml } = await import('../../apps/web/src/component-registry.js');
    const { ModuleRuntimeInterpreterError } = await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
    const sentence = 'A-1 cannot start yet: Fabrication F-1 is Open, not Done.';
    const refusal = moveRefusalOf(new ModuleRuntimeInterpreterError('MODULE_TRANSITION_GUARD_REFUSED', sentence));
    strict_1.default.deepEqual(refusal, {
        code: 'MODULE_TRANSITION_GUARD_REFUSED',
        message: sentence,
    });
    const html = moveRefusalHtml({ refusal: refusal });
    strict_1.default.ok(html.includes(`<p data-move-refusal-sentence>${sentence}</p>`));
    strict_1.default.match(html, /Reference: <code>MODULE_TRANSITION_GUARD_REFUSED<\/code>/u);
    // Other refusals keep their catalog page (the sentence is the guard's only).
    strict_1.default.equal(moveRefusalOf(new ModuleRuntimeInterpreterError('MODULE_VALIDATION_REFUSED', 'x')), undefined);
    strict_1.default.equal(moveRefusalOf(new Error('MODULE_TRANSITION_GUARD_REFUSED')), undefined);
});
(0, node_test_1.default)('review FIX 1: a blocking title that contains HTML is escaped, never markup', async () => {
    const { moveRefusalOf } = await import('../../apps/web/src/validation-refusal.js');
    const { moveRefusalHtml } = await import('../../apps/web/src/component-registry.js');
    const { ModuleRuntimeInterpreterError } = await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
    const html = moveRefusalHtml({
        refusal: moveRefusalOf(new ModuleRuntimeInterpreterError('MODULE_TRANSITION_GUARD_REFUSED', 'A-1 cannot start yet: Fabrication <img src=x onerror="alert(1)"> & co is Open, not Done.')),
    });
    strict_1.default.ok(!html.includes('<img'), html);
    strict_1.default.ok(html.includes('Fabrication &lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; co is Open'), html);
});
