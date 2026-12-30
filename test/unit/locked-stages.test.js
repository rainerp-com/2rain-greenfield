"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKED-STAGES-1: "records cannot be edited here", one optional setting on a
 * stage. What it writes, what it refuses in words, how it joins the limit of a
 * signature, what the approver reads, and that a release which does not keep
 * it is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const locked_stages_js_1 = require("../../packages/canonical-model/src/locked-stages.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const signed_terms_js_1 = require("../../packages/customization/src/signed-terms.js");
const at = (local) => `northstar.app:${local}`;
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const ORDER = at('entity.custom_work_note');
const type = (label = 'Work note') => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const lines = {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [{ label: 'Description', type: 'text', required: true }],
};
const stages = (edit = {}, lock = ['Approved']) => ({
    kind: 'declareLifecycle',
    entity: ORDER,
    initial: 'Quote',
    states: [
        { label: 'Quote' },
        { label: 'Approved' },
        { label: 'Working' },
        { label: 'Done', role: 'success' },
    ].map((s) => ({ ...s, ...(lock.includes(s.label) && { locked: true }) })),
    transitions: [
        { label: 'Approve', from: 'Quote', to: 'Approved' },
        { label: 'Revise', from: 'Approved', to: 'Quote' },
        { label: 'Start', from: 'Approved', to: 'Working' },
        { label: 'Finish', from: 'Working', to: 'Done' },
    ],
    ...edit,
});
const set = (...patches) => ({ kind: 'changeSet', patches });
const applied = (...chain) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const refused = (...patches) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [set(...patches)]);
    strict_1.default.notEqual(result.status, 'applied', 'nothing was refused');
    return result.message;
};
const rows = (d, key) => (d[key] ?? []);
const editedIn = (d) => {
    const update = rows(d, 'operations').find((o) => o.operationId === at('operation.custom_work_note_update'));
    const limit = (0, signed_terms_js_1.editLimitOf)(update.precondition);
    return limit.kind === 'none'
        ? null
        : (limit.states ?? []).map((s) => s.split('custom_work_note_')[1]);
};
const normalized = (d) => structuredClone((0, index_js_1.normalizeApplicationPackage)(d));
const said = (to, from = base) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: normalized(from),
    to: normalized(to),
    storage: [],
}).text;
(0, node_test_1.default)('a locked stage stops edits there and nowhere else, and is written on the stage', () => {
    const d = applied(set(type(), stages()));
    strict_1.default.deepEqual(editedIn(d), ['quote', 'working', 'done']);
    const machine = rows(d, 'stateMachines').find((m) => m.entity.targetId === ORDER);
    strict_1.default.deepEqual(machine.states.map((s) => s.editing ?? null), [null, 'locked', null, null]);
    strict_1.default.equal((0, documents_js_1.lockedStageRefusal)(normalized(d)), null);
});
(0, node_test_1.default)('without the setting the design has the bytes it had, and any program reads it', () => {
    const d = applied(set(type(), stages({}, [])));
    strict_1.default.equal(editedIn(d), null);
    strict_1.default.ok(!(0, index_js_1.canonicalize)(d).includes('"editing"'));
    strict_1.default.equal((0, locked_stages_js_1.declaresLockedStages)(d), false);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(d)).includes(locked_stages_js_1.LOCKED_STAGE_OPERATION_READER));
});
(0, node_test_1.default)('a program that does not know the setting is kept from such a release', () => {
    const floors = (0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(applied(set(type(), stages()))));
    strict_1.default.ok(floors.includes(locked_stages_js_1.LOCKED_STAGE_OPERATION_READER), 'an older program would serve a stage it does not know is locked');
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= locked_stages_js_1.LOCKED_STAGE_OPERATION_READER);
});
(0, node_test_1.default)('a record with lines keeps its narrower limit, which covers every lock', () => {
    for (const chain of [
        [type(), lines, stages()],
        [type(), stages(), lines],
    ]) {
        const d = applied(set(...chain));
        strict_1.default.deepEqual(editedIn(d), ['quote']);
        strict_1.default.equal((0, documents_js_1.lockedStageRefusal)(normalized(d)), null);
    }
});
(0, node_test_1.default)('a stage added later can be edited, and the locks stay', () => {
    const more = {
        kind: 'extendLifecycle',
        entity: ORDER,
        states: [{ label: 'Paused' }],
        transitions: [{ label: 'Pause', from: 'Working', to: 'Paused' }],
    };
    strict_1.default.deepEqual(editedIn(applied(set(type(), stages()), more)), [
        'quote',
        'working',
        'done',
        'paused',
    ]);
});
(0, node_test_1.default)('what cannot be locked is refused in words', () => {
    strict_1.default.equal(refused(type(), stages({}, ['Quote'])), 'A new record starts in “Quote”, so it has to be possible to edit it there. Lock a later stage.');
    // No way on, and not an end the owner named.
    strict_1.default.equal(refused(type(), stages({
        transitions: [{ label: 'Approve', from: 'Quote', to: 'Approved' }],
    })), 'A record in “Approved” could never be edited or finished again. Add an action that leads on from it, or, if the record ends there, give that stage the meaning Success or Blocked.');
    // Two locked stages that lead only to each other are no way out either.
    strict_1.default.match(refused(type(), stages({
        transitions: [
            { label: 'Approve', from: 'Quote', to: 'Approved' },
            { label: 'Start', from: 'Approved', to: 'Working' },
            { label: 'Stop', from: 'Working', to: 'Approved' },
        ],
    }, ['Approved', 'Working'])), /^A record in “Approved” could never be edited or finished again\./u);
    strict_1.default.equal(refused(type(), lines, {
        ...stages(),
        entity: at('entity.custom_work_note_lines'),
    }), 'Lines are edited with the record they belong to. Lock a stage of that record instead.');
    strict_1.default.deepEqual(editedIn(applied(set(type(), stages({}, ['Approved', 'Working', 'Done'])))), ['quote'], 'a named end may be locked too');
});
(0, node_test_1.default)('a release whose locked stage can still be edited is refused', () => {
    const d = normalized(applied(set(type(), stages())));
    const update = rows(d, 'operations').find((o) => o.operationId === at('operation.custom_work_note_update'));
    const kept = update.precondition;
    update.precondition = {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: true,
    };
    strict_1.default.match((0, documents_js_1.lockedStageRefusal)(d)?.message ?? 'admitted', /^Records cannot be edited while they are “Approved”/u);
    // An edit that asks for approval there is an edit all the same.
    update.precondition = kept;
    update.changeApproval = {
        whileIn: [{ targetId: at('state.custom_work_note_approved') }],
    };
    strict_1.default.match((0, documents_js_1.lockedStageRefusal)(d)?.message ?? 'admitted', /^Records cannot be edited while they are “Approved”/u);
});
(0, node_test_1.default)('the approver reads where edits stop, with lines or without', () => {
    strict_1.default.ok(said(applied(set(type(), stages()))).includes('Work note cannot be edited while it is “Approved”.'));
    strict_1.default.ok(said(applied(set(type(), lines, stages()))).includes('Work note cannot be edited while it is “Approved”, “Working” or “Done”.'));
});
(0, node_test_1.default)('the stage form of Customize offers it and writes the same member', () => {
    const form = {
        kind: 'extendRecordType',
        entity: ORDER,
        initial: 'Quote',
        state_1_label: 'Quote',
        state_2_label: 'Approved',
        state_2_locked: '1',
        transition_1_label: 'Approve',
        transition_1_from: 'Quote',
        transition_1_to: 'Approved',
        transition_2_label: 'Revise',
        transition_2_from: 'Approved',
        transition_2_to: 'Quote',
    };
    const member = (0, customize_screen_js_1.patchFromForm)(form);
    strict_1.default.deepEqual(member.states, [
        { label: 'Quote' },
        { label: 'Approved', locked: true },
    ]);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(member).status, 'parsed');
});
