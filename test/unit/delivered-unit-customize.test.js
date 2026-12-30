"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * DELIVER-UNIT-1 in Customize: a step that hands over or takes back what is
 * kept in stock is offered in the form, drafted the same by the form and by the
 * assistant, and the owner, the approver of the change and the approver of the
 * record each read that stock moves with it. Without stock nothing is added.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const linked_step_js_1 = require("../../packages/customization/src/linked-step.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const ns = 'northstar.app:';
const raw = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** Every change over the released application, as a release applies them. */
const apply = (chain) => {
    const result = (0, index_js_1.applyCustomizationPatches)(raw, chain, undefined, true);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
    return result.authored;
};
const booked = [
    (0, index_js_1.draftStockedBooking)(raw, 'Visit', {
        record: 'Equipment',
        itemLink: 'Stock item',
        homeLink: 'Available at',
        outLink: 'Out at',
    }),
    ...(0, delivered_unit_fixture_js_1.jobTypes)(),
];
const stocked = apply(booked);
const slotId = (0, index_js_1.slotStockTargets)(stocked).find((one) => one.linked).slotId;
const unlinked = [
    ...booked,
    ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(stocked), {
        action: 'unlinkStock',
        slotId,
    }),
];
const plain = apply(unlinked);
const targetsOf = (app) => (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(app));
const steps = [
    {
        entity: `${ns}entity.custom_delivery`,
        link: `${ns}relation.custom_delivery_visit`,
        operation: `${ns}operation.custom_visit_equipment_start`,
    },
    {
        entity: `${ns}entity.custom_pickup`,
        link: `${ns}relation.custom_pickup_visit`,
        operation: `${ns}operation.custom_visit_equipment_return`,
    },
];
const STOCK = /is kept in stock, so its stock moves with it: one unit/u;
/** What the form sends on, and the page it answers with. */
async function clicked(app, step) {
    const drafted = [];
    const service = {
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve(targetsOf(app)),
        draft: (patch) => {
            drafted.push(patch);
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
    };
    const shown = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null);
    const option = `value="${step.link} ${step.operation}">([^<]*)<`;
    const offered = new RegExp(option, 'u').exec(shown.html)?.[1];
    strict_1.default.ok(offered, 'the form does not offer the step');
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addLinkedStep',
        entity: step.entity,
        move: 'Complete',
        step: `${step.link} ${step.operation}`,
    });
    return { drafted, offered, page: page.html };
}
(0, node_test_1.test)('the form offers the step on a stocked role, says that stock moves, and the assistant drafts the same', async () => {
    for (const step of steps) {
        const { drafted, offered, page } = await clicked(stocked, step);
        strict_1.default.match(offered, /, and its stock moves with it$/u);
        strict_1.default.equal(drafted.length, 1, page.slice(0, 500));
        strict_1.default.match(page, STOCK);
        const wanted = { kind: 'addLinkedStep', action: 'Complete', ...step };
        strict_1.default.deepEqual(drafted[0], wanted);
        const answers = [
            {
                name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['addLinkedStep'] },
            },
            { name: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input: wanted },
        ];
        const ai = await (0, index_js_1.draftPatchFromRequest)({
            modelId: 'delivered-unit-scripted',
            next: () => Promise.resolve({
                text: '',
                toolCalls: [{ id: 'call', ...answers.shift() }],
            }),
        }, 'When the job is done the unit goes with it', targetsOf(stocked));
        strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
        const parsed = (0, index_js_1.parseCustomizationPatch)(drafted[0]);
        strict_1.default.ok(parsed.status === 'parsed');
        strict_1.default.deepEqual(ai.patch, parsed.patch);
    }
    strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)('addLinkedStep'), /listed with movesStock/u);
    const listed = targetsOf(stocked).linkedSteps.map(linked_step_js_1.listedForAssistant);
    strict_1.default.match(listed.join(''), /"movesStock":true/u);
});
(0, node_test_1.test)('without stock the form says nothing of it, and the choice is what it was', async () => {
    for (const step of steps) {
        const { drafted, offered, page } = await clicked(plain, step);
        strict_1.default.doesNotMatch(offered, /stock/u);
        strict_1.default.equal(drafted.length, 1);
        strict_1.default.doesNotMatch(page, /stock moves/u);
    }
    strict_1.default.doesNotMatch(targetsOf(plain).linkedSteps.map(linked_step_js_1.listedForAssistant).join(''), /movesStock/u);
});
(0, node_test_1.test)('who approves the change reads it for a new step, and when a step in use begins or stops to move stock', () => {
    const members = steps.map((step) => ({
        kind: 'addLinkedStep',
        action: 'Complete',
        ...step,
    }));
    const [moving, still] = [
        apply([...booked, ...members]),
        apply([...unlinked, ...members]),
    ];
    const said = (from, to) => (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_2.normalizeApplicationPackage)(from),
        to: (0, index_js_2.normalizeApplicationPackage)(to),
    }).text;
    const count = (text) => text.split('its stock moves with it: one unit').length - 1;
    strict_1.default.equal(count(said(stocked, moving)), 2);
    strict_1.default.equal(count(said(plain, still)), 0);
    strict_1.default.equal(count(said(still, moving)), 2, 'a step in use begins to');
    strict_1.default.equal(said(moving, still).split('It no longer moves stock.').length - 1, 2);
    strict_1.default.equal(count(said(moving, moving)), 0);
});
(0, node_test_1.test)('who approves the record is told that stock moves with the step', () => {
    const sentence = (app) => (0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: steps[0].operation,
        targetEntityId: `${ns}entity.custom_visit`,
        access: 'read',
        targetRecordId: 'V-1',
    }, (0, index_js_2.normalizeApplicationPackage)(app)
        .operations, { target: 'Visit', state: (id) => id });
    strict_1.default.match(sentence(stocked), /both are done, or neither\. Stock moves/u);
    strict_1.default.doesNotMatch(sentence(plain), /[Ss]tock/u);
});
