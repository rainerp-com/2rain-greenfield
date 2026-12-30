"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APPROVAL-FORM-1: the Customize form for the approval of a move. The form is
 * read as a person reads it (options and boxes by their words), posted as a
 * browser posts it, and the change composed from that post is what is shown.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const staff_approval_screen_js_1 = require("../../apps/web/src/staff-approval-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const NS = 'northstar.app';
const quote = `${NS}:entity.custom_quote`;
const line = `${NS}:entity.custom_quote_lines`;
const approveRight = `${NS}:permission.custom_quote_approve_open`;
const readRight = `${NS}:permission.custom_quote_read`;
const released = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const role = (roleKey, label, held) => ({
    kind: 'saveStaffRole',
    role: { roleKey, label, applicationPermissions: held },
});
const on = { kind: 'requireApproval', entity: quote, action: 'Open' };
const named = (roleKey) => ({
    ...on,
    approver: { kind: 'role', roleKey },
});
const DESIGN = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Quote',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        {
            kind: 'declareLifecycle',
            entity: quote,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Live' }, { label: 'Done' }],
            transitions: [
                { label: 'Open', from: 'Draft', to: 'Live' },
                { label: 'Close', from: 'Live', to: 'Done' },
            ],
        },
    ],
};
const ROLES = [
    role('quote-desk', 'Quote desk', [approveRight, readRight]),
    role('quote-lead', 'Quote lead', [approveRight, readRight]),
    role('blind', 'Blind desk', [approveRight]),
    role('reader', 'Quote reader', [readRight]),
];
function world(...patches) {
    const applied = (0, index_js_2.applyCustomizationPatches)(released, [
        DESIGN,
        ...patches,
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 400));
    const authored = applied.authored;
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    const screen = {
        types: (0, index_js_2.moveApprovalTargets)(definition),
        roles: definition
            .staffRoles,
    };
    return { authored, definition, screen };
}
const unescaped = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** The options of one select, by their words. */
function options(html, name) {
    const select = new RegExp(`<select name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
    strict_1.default.ok(select, 'the form has no ' + name);
    return [...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</gu)].map(([, value, words]) => ({
        value: unescaped(value),
        words: unescaped(words),
    }));
}
/** What a browser posts for the hidden controls of the save form. */
function hidden(html) {
    const form = [...html.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
        .map(([, body]) => body)
        .find((body) => body.includes('Save draft'));
    strict_1.default.ok(form, 'nothing to save is offered');
    return Object.fromEntries([...form.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu)].map(([, name, value]) => [name, unescaped(value)]));
}
/** A person fills the form by its words and previews it. */
function preview({ screen, definition, authored }, picked) {
    const html = (0, component_registry_js_1.approvalForm)('base', screen);
    const pick = (name, words) => {
        const found = options(html, name).filter((one) => words.test(one.words));
        strict_1.default.equal(found.length, 1, `${name}: ${String(words)}`);
        return found[0].value;
    };
    const request = (0, staff_approval_screen_js_1.previewApproval)({
        previewBase: 'base',
        previewLabel: 'Approval of a move',
        previewApprovalMove: pick('previewApprovalMove', picked.move),
        previewApprovalNeed: picked.needed === false ? 'no' : 'yes',
        previewApprovalRole: pick('previewApprovalRole', new RegExp(`^${picked.who ?? 'Anyone who may approve it'}$`, 'u')),
        ...(picked.asker && { previewApprovalAsker: 'yes' }),
    });
    strict_1.default.ok(request, 'the posted form was not read');
    return {
        request,
        composed: (0, index_js_2.composeMoveApproval)(definition, authored, request),
    };
}
(0, node_test_1.default)('the form offers each move of a record type and says what it needs now', () => {
    const plain = world(on, ...ROLES, named('quote-desk'));
    const moves = options((0, component_registry_js_1.approvalForm)('base', plain.screen), 'previewApprovalMove').map(({ words }) => words);
    strict_1.default.ok(moves.includes('Quote: Open (approved by Quote desk)'));
    strict_1.default.ok(moves.includes('Quote: Close'));
    // Two moves that read the same cannot be told apart by their label.
    const twice = structuredClone(plain.definition);
    twice.stateMachines.find(({ entity }) => entity.targetId === quote).transitions[1].label = 'Open';
    strict_1.default.ok(!(0, index_js_2.moveApprovalTargets)(twice).some(({ entity }) => entity === quote), 'a move that shares its label with another was offered');
});
(0, node_test_1.default)('a line table’s own moves are not offered: approvals are asked on the record', () => {
    const { definition } = world({
        kind: 'addLineTable',
        entity: quote,
        label: 'Lines',
        fields: [{ label: 'Description', type: 'text', required: true }],
    }, {
        kind: 'declareLifecycle',
        entity: line,
        initial: 'Waiting',
        states: [{ label: 'Waiting' }, { label: 'Packed' }],
        transitions: [{ label: 'Pack', from: 'Waiting', to: 'Packed' }],
    });
    const offered = (0, index_js_2.moveApprovalTargets)(definition).map(({ entity }) => entity);
    strict_1.default.ok(offered.includes(quote));
    strict_1.default.ok(!offered.includes(line));
});
(0, node_test_1.default)('the role a person picks by name is the role the change stores, on the preview and on the save', () => {
    const made = world(on, ...ROLES);
    for (const [who, roleKey] of [
        ['Quote desk', 'quote-desk'],
        ['Quote lead', 'quote-lead'],
    ]) {
        const { request, composed } = preview(made, { move: /^Quote: Open/u, who });
        strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
        strict_1.default.deepEqual(composed.change, { ...named(roleKey) }, 'APPROVAL-FORM-1 role: the change stores another role than the one picked');
        strict_1.default.ok((0, staff_approval_screen_js_1.sameApproval)(composed.stored, request));
        strict_1.default.match(composed.sentences.join(' '), new RegExp(`decided by the staff role "${who}"`, 'u'), 'APPROVAL-FORM-1 role: the page shows another role than the one picked');
        const page = (0, component_registry_js_1.renderApprovalSlot)('properties', 'base', {
            ...made.screen,
            request,
            sentences: composed.sentences,
            offer: 'f'.repeat(64),
        });
        strict_1.default.match(page, new RegExp(`decided by the staff role &quot;${who}`));
        const again = (0, staff_approval_screen_js_1.previewApproval)(hidden(page));
        strict_1.default.deepEqual(again, request, 'APPROVAL-FORM-1 role: Save draft posts another choice than the one shown');
        const saved = (0, index_js_2.composeMoveApproval)(made.definition, made.authored, again);
        strict_1.default.ok(saved.status === 'proposed');
        strict_1.default.deepEqual(saved.change, composed.change, 'APPROVAL-FORM-1 role: Save draft saves another change than the one shown');
    }
});
(0, node_test_1.default)('put on, let the asker decide, change only who approves, take off', () => {
    const bare = world(...[]);
    const put = preview(bare, { move: /^Quote: Open$/u }).composed;
    strict_1.default.ok(put.status === 'proposed');
    strict_1.default.deepEqual(put.change, on);
    strict_1.default.match(put.sentences.join(' '), /now needs an approval/u);
    const asker = preview(bare, { move: /^Quote: Open$/u, asker: true }).composed;
    strict_1.default.ok(asker.status === 'proposed');
    strict_1.default.deepEqual(asker.change, { ...on, requesterMayDecide: true });
    const live = world(on, ...ROLES, named('quote-desk'));
    const lead = preview(live, { move: /^Quote: Open/u, who: 'Quote lead' });
    strict_1.default.ok(lead.composed.status === 'proposed');
    strict_1.default.match(lead.composed.sentences.join(' '), /"Quote lead" \(was the staff role "Quote desk"\)/u);
    // The role left in the list says nothing about a move that needs none.
    const off = preview(live, {
        move: /^Quote: Open/u,
        needed: false,
        who: 'Quote desk',
    }).composed;
    strict_1.default.ok(off.status === 'proposed');
    strict_1.default.deepEqual(off.change, { ...on, required: false });
    strict_1.default.match(off.sentences.join(' '), /no longer needs an approval/u);
    strict_1.default.deepEqual((0, index_js_2.savedMoveApproval)(off.change), off.stored);
});
(0, node_test_1.default)('a refusal is the engine’s own sentence, beside the field it is about', () => {
    const live = world(on, ...ROLES);
    const wanted = (made, picked, field, message) => {
        const { request, composed } = preview(made, picked);
        strict_1.default.ok(composed.status === 'refused', JSON.stringify(composed));
        strict_1.default.equal(composed.field, field, composed.message);
        strict_1.default.match(composed.message, message);
        const html = (0, component_registry_js_1.approvalForm)('base', {
            ...made.screen,
            request,
            refusal: composed,
        });
        const name = field === 'move' ? 'previewApprovalMove' : 'previewApprovalRole';
        strict_1.default.match(html, new RegExp(`name="${name}"[^>]*aria-describedby="approval-refusal"[\\s\\S]*?</select></label><p role="alert" id="approval-refusal"`, 'u'));
    };
    const open = /^Quote: Open/u;
    wanted(live, { move: open, who: 'Quote reader' }, 'approver', /“Quote reader” is named as the approver of “Quote” but may not “Approve Open”/u);
    wanted(live, { move: open, who: 'Blind desk' }, 'approver', /“Blind desk” .* may not .*custom_quote_read/u);
    const desk = world(on, ...ROLES, named('quote-desk'));
    wanted(desk, { move: open, who: 'Quote desk' }, 'approver', /“Quote desk” is already the approver/u);
    wanted(desk, { move: open, who: 'Quote lead', asker: true }, 'move', /take it off first to change it/u);
    wanted(desk, { move: /^Quote: Close$/u, needed: false }, 'move', /does not need an approval/u);
});
(0, node_test_1.default)('only a post of this form is read, and names are escaped', () => {
    const good = {
        previewApprovalMove: `${quote}|Open`,
        previewApprovalNeed: 'yes',
        previewApprovalRole: '',
    };
    strict_1.default.ok((0, staff_approval_screen_js_1.previewApproval)(good));
    strict_1.default.equal((0, staff_approval_screen_js_1.previewApproval)({ previewLabel: 'x' }), undefined);
    for (const bad of [
        { ...good, previewApprovalMove: 'Open' },
        { ...good, previewApprovalMove: `${NS}:permission.x|Open` },
        { ...good, previewApprovalNeed: 'maybe' },
        { ...good, previewApprovalAsker: 'on' },
        { previewApprovalMove: good.previewApprovalMove },
    ])
        strict_1.default.equal((0, staff_approval_screen_js_1.previewApproval)(bad), null, JSON.stringify(bad));
    const html = (0, component_registry_js_1.approvalForm)('base', {
        types: [{ entity: quote, label: '<b>', moves: [{ action: '"Go"' }] }],
        roles: [{ roleKey: 'a', label: '<i>' }],
    });
    strict_1.default.doesNotMatch(html, /<b>|<i>|"Go"/u);
});
(0, node_test_1.default)('the assistant is told the settings a change of approver must repeat', () => {
    const { definition } = world(on, ...ROLES, named('quote-desk'));
    const prompt = (0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(definition));
    strict_1.default.ok(prompt.includes(`- ${quote} "Open" — Quote: approver quote-desk, requesterMayDecide false`));
});
// APPROVAL-FORM-2: what the staff worker asks before it prepares a review.
(0, node_test_1.default)('only the change this form would build is one it recognises', () => {
    const live = world(on, ...ROLES);
    const same = (made, change) => (0, index_js_2.matchesMoveApproval)(made.definition, made.authored, change);
    strict_1.default.ok(same(live, named('quote-desk')));
    strict_1.default.ok(same(live, { ...on, required: false }));
    strict_1.default.ok(same(live, { ...on, action: 'Close' }));
    for (const [change, why] of [
        [on, 'an approval that is already on'],
        [{ ...on, action: 'Close', required: true }, 'other bytes'],
        [{ ...on, action: 'close' }, 'a move by another spelling'],
        [named('quote-reader'), 'a role that may not approve'],
        [
            {
                ...on,
                action: 'Close',
                argumentFields: [`${NS}:field.custom_quote_name`],
            },
            'values the asker enters',
        ],
        [
            { kind: on.kind, entity: quote, changes: true, whileIn: ['Live'] },
            'edits',
        ],
        [{ kind: 'saveStaffRole' }, 'another kind'],
    ])
        strict_1.default.ok(!same(live, change), why);
    // A line's own moves are not on the form, so not in the review either.
    const lines = world({
        kind: 'addLineTable',
        entity: quote,
        label: 'Lines',
        fields: [{ label: 'Description', type: 'text', required: true }],
    }, {
        kind: 'declareLifecycle',
        entity: line,
        initial: 'Waiting',
        states: [{ label: 'Waiting' }, { label: 'Packed' }],
        transitions: [{ label: 'Pack', from: 'Waiting', to: 'Packed' }],
    });
    strict_1.default.ok(!same(lines, { ...on, entity: line, action: 'Pack' }));
});
// APPROVAL-FORM-2, review findings S1 and S2.
(0, node_test_1.default)('taking an approval off, and naming a role, say who must be given the role again', () => {
    const live = world(on, ...ROLES, named('quote-desk'));
    const off = preview(live, { move: /^Quote: Open/u, needed: false }).composed;
    strict_1.default.ok(off.status === 'proposed');
    strict_1.default.match(off.sentences.join(' '), /no longer needs an approval \(was decided by the staff role "Quote desk"\)\. When this goes live, everyone but the owner loses the right to approve it\. If the approval is put back later, the people who approve must be given the staff role "Quote desk" again\./u, 'the reviewer is not told who loses the right to approve');
    const name = preview(world(on, ...ROLES), {
        move: /^Quote: Open/u,
        who: 'Quote desk',
    }).composed;
    strict_1.default.ok(name.status === 'proposed');
    strict_1.default.match(name.sentences.join(' '), /Anyone given that role before it could approve, or before this approval was last taken off, must be given it again/u);
    const html = (0, component_registry_js_1.approvalForm)('base', live.screen);
    strict_1.default.match(html, /Last, on the Decisions page, give the role again to everyone who already had it/u);
    strict_1.default.match(html, /If the person who asks may decide there now, tick that/u);
});
(0, node_test_1.default)('one approval is recorded in one spelling, whoever wrote it', () => {
    const spelled = { ...on, required: true, requesterMayDecide: false };
    strict_1.default.deepEqual((0, index_js_2.recordedApprovals)(spelled), on);
    strict_1.default.deepEqual((0, index_js_2.recordedApprovals)({
        kind: 'changeSet',
        patches: [spelled, ROLES[0]],
    }), { kind: 'changeSet', patches: [on, ROLES[0]] });
    for (const kept of [
        { ...on, requesterMayDecide: true },
        { ...on, required: false },
        named('quote-desk'),
    ])
        strict_1.default.deepEqual((0, index_js_2.recordedApprovals)(kept), kept);
    // A draft from before is the same change to the form and to the worker.
    const live = world(on, ...ROLES);
    const older = { ...named('quote-desk'), requesterMayDecide: false };
    strict_1.default.ok((0, index_js_2.matchesMoveApproval)(live.definition, live.authored, older));
    strict_1.default.ok((0, index_js_2.storedAs)(named('quote-desk'), older));
    strict_1.default.ok(!(0, index_js_2.storedAs)(named('quote-lead'), older));
    strict_1.default.ok(!(0, index_js_2.storedAs)({ ...on, requesterMayDecide: true }, {
        ...on,
        requesterMayDecide: false,
    }), 'an approval the asker may decide passes for one they may not');
});
(0, node_test_1.default)('an approval that also collects values is not taken off here', () => {
    const made = world({
        ...on,
        argumentFields: [`${NS}:field.custom_quote_name`],
    });
    const { composed } = preview(made, { move: /^Quote: Open/u, needed: false });
    strict_1.default.ok(composed.status === 'refused', 'taking it off would leave the move writing the values with no approval');
    strict_1.default.equal(composed.message, 'This approval also collects values, so it cannot be taken off here.');
    strict_1.default.ok(!(0, index_js_2.matchesMoveApproval)(made.definition, made.authored, {
        ...on,
        required: false,
    }));
});
