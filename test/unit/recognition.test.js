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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const open_item_posting_js_1 = require("../../packages/customization/src/open-item-posting.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
// DEFERRED-REVENUE-1: the by-days arithmetic, the posting-rule member,
// and the one Customize choice the builder and the drafter share.
const role = (name) => 'northstar.ledger:role.' + name;
(0, node_test_1.default)('a schedule earns by days (ADR-0093 §4) and ends exactly at the line', () => {
    const shares = (amount, start, until) => (0, index_js_1.recognitionSchedule)(amount, start, (0, index_js_1.recognitionEnd)(start, { until }), start).map((p) => p.amount);
    // 90 days: earned through 31 January floor(10000 x 31 / 90) = 3444,
    // through 28 February floor(10000 x 59 / 90) = 6555, then all of it.
    strict_1.default.deepEqual(shares(10000n, '2026-01-01', '2026-03-31'), [
        3444n,
        3111n,
        3445n,
    ]);
    // 55 days from 10 January: floor(220/55)=4, floor(500/55)=9, then 10.
    strict_1.default.deepEqual(shares(10n, '2026-01-10', '2026-03-05'), [4n, 5n, 1n]);
    // A share is never negative, even for one minor unit over many months.
    strict_1.default.deepEqual(shares(1n, '2026-01-01', '2026-08-31'), [
        0n,
        0n,
        0n,
        0n,
        0n,
        0n,
        0n,
        1n,
    ]);
    for (const [amount, start, end] of [
        [0n, '2026-01-01', '2026-05-01'],
        [1n, '2026-01-15', '2035-12-31'],
        [999999999999n, '2025-11-30', '2026-06-02'],
        [12345n, '2024-02-29', '2025-01-17'],
    ]) {
        const rows = (0, index_js_1.recognitionSchedule)(amount, start, end, start);
        strict_1.default.equal(rows.reduce((sum, row) => sum + row.amount, 0n), amount);
        strict_1.default.ok(rows.every((row) => row.amount >= 0n));
        // Every running total is the ADR's floor at that month's end.
        const first = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8));
        const last = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8));
        const total = BigInt((last - first) / 86_400_000);
        let running = 0n;
        for (const row of rows.slice(0, -1)) {
            running += row.amount;
            const next = Date.UTC(+row.month.slice(0, 4), +row.month.slice(5, 7), 1);
            strict_1.default.equal(running, (amount * BigInt((next - first) / 86_400_000)) / total);
        }
    }
});
(0, node_test_1.default)('periods are calendar months, booked at month end or on a later issue day', () => {
    strict_1.default.equal((0, index_js_1.recognitionMonths)('2026-01-31', '2026-03-02'), 3);
    strict_1.default.equal((0, index_js_1.recognitionMonths)('2025-11-15', '2026-02-15'), 4);
    strict_1.default.equal((0, index_js_1.recognitionMonths)('2026-01-01', '2026-02-01'), 1);
    strict_1.default.throws(() => (0, index_js_1.recognitionMonths)('2026-03-01', '2026-03-01'));
    strict_1.default.equal((0, index_js_1.recognitionEnd)('2026-01-31', { periods: 1 }), '2026-02-28');
    strict_1.default.equal((0, index_js_1.recognitionEnd)('2024-01-31', { periods: 1 }), '2024-02-29');
    strict_1.default.equal((0, index_js_1.recognitionEnd)('2026-01-15', { periods: 12 }), '2027-01-15');
    strict_1.default.equal((0, index_js_1.recognitionEnd)('2026-12-31', { until: '2026-12-31' }), '2027-01-01');
    const rows = (0, index_js_1.recognitionSchedule)(300n, '2024-01-20', (0, index_js_1.recognitionEnd)('2024-01-20', { periods: 2 }), '2024-02-10');
    strict_1.default.deepEqual(rows.map((p) => [p.month, p.date]), [
        ['2024-01-01', '2024-02-10'],
        ['2024-02-01', '2024-02-29'],
        ['2024-03-01', '2024-03-31'],
    ]);
    strict_1.default.throws(() => (0, index_js_1.recognitionEnd)('2026-01-01', { periods: 0 }));
    strict_1.default.throws(() => (0, index_js_1.recognitionEnd)('2026-01-01', { periods: 121 }));
    strict_1.default.throws(() => (0, index_js_1.recognitionEnd)('2026-02-01', { until: '2026-01-31' }));
    strict_1.default.throws(() => (0, index_js_1.recognitionSchedule)(1n, '2026-01-15', '2036-01-16', '2026-01-01'));
    strict_1.default.throws(() => (0, index_js_1.recognitionSchedule)(1n, '2026-02-30', '2026-03-01', '2026-01-01'));
});
const base = (0, open_item_fixture_js_1.openItemAuthored)({ posting: [] });
const parse = customization.CustomizationPatchSchema.parse;
const choice = (entity, recognizeOverTime, def = 'revenue') => ({
    kind: 'declareOpenItemPosting',
    entity,
    defaultRoleId: role(def),
    allowedRoleIds: [role(def)],
    lineChoosesAccount: false,
    ...(recognizeOverTime ? { recognizeOverTime } : {}),
});
const apply = (authored, input) => customization.applyCustomizationPatches(authored, [parse(input)]);
(0, node_test_1.default)('Customize adds the line dates and declares recognition on a lined invoice', () => {
    for (const [mode, closing, kind] of [
        ['endDate', 'Recognize until', 'dateFieldType'],
        ['periods', 'Recognition periods', 'integerFieldType'],
    ]) {
        const result = apply(base.authored, choice(open_item_fixture_js_1.NOTE, mode));
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        const authored = result.authored;
        const fields = authored.fields.filter((f) => f.entity.targetId === 'northstar.app:entity.custom_fee_note_lines');
        const labelled = (label) => fields.find((f) => f.label === label);
        strict_1.default.equal(labelled('Recognize from')?.fieldType.kind, 'dateFieldType');
        strict_1.default.equal(labelled(closing)?.fieldType.kind, kind);
        const rule = authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE);
        strict_1.default.deepEqual(rule.counterRole.recognition, {
            startFieldId: labelled('Recognize from').fieldId,
            [mode === 'endDate' ? 'endFieldId' : 'periodsFieldId']: labelled(closing).fieldId,
        });
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, base.bindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
        const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
        strict_1.default.ok(bound.status === 'bound');
        const issue = bound.binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
        strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v2');
        strict_1.default.deepEqual(issue.item.posting?.counterRole.recognition, rule.counterRole.recognition);
        strict_1.default.equal(Math.max(...(0, index_js_1.postingOperationReaderFloors)(authored, 0)), index_js_1.RECOGNITION_OPERATION_READER, 'a runtime that cannot read recognition would serve this release');
        const rendered = customization.renderReleaseDiff({
            from: base.authored,
            to: authored,
            diff: { changes: [] },
            storage: [],
        });
        strict_1.default.match(rendered.text, /posts to Deferred revenue/u);
    }
});
(0, node_test_1.default)('recognition is refused on anything but a lined invoice', () => {
    const receipt = apply(base.authored, choice(open_item_fixture_js_1.RECEIPT, 'endDate', 'cash'));
    strict_1.default.equal(receipt.status, 'refused');
    const bills = (0, open_item_fixture_js_1.openItemAuthored)({ payable: true, posting: [] }).authored;
    strict_1.default.equal(apply(bills, choice(open_item_fixture_js_1.NOTE, 'periods', 'expense')).status, 'refused', 'a supplier bill accepted revenue recognition');
    strict_1.default.throws(() => parse({ ...choice(open_item_fixture_js_1.NOTE), recognizeOverTime: 'days' }));
});
(0, node_test_1.default)('the compiler holds the declaration to the invoice’s own stored lines', () => {
    const declared = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, recognition: 'periods' });
    strict_1.default.equal((0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(declared.authored)).status, 'bound');
    const mutate = (change) => {
        const authored = structuredClone(declared.authored);
        change(authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE).counterRole);
        return (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored)).status;
    };
    strict_1.default.equal(mutate((r) => {
        r.recognition.periodsFieldId = open_item_fixture_js_1.NOTE_RECOGNIZE_FROM;
    }), 'refused', 'a date field was accepted as a count');
    strict_1.default.equal(mutate((r) => {
        r.recognition.startFieldId = open_item_fixture_js_1.NOTE_RECOGNITION_PERIODS;
    }), 'refused');
    strict_1.default.equal(mutate((r) => {
        r.allowedRoleIds = [...r.allowedRoleIds, role('deferred_revenue')].sort();
    }), 'refused', 'a line could credit deferred revenue without a schedule');
});
(0, node_test_1.default)('the builder and the drafter share one choice, and old rule IDs are unchanged', () => {
    strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)('declareOpenItemPosting'), /recognizeOverTime/u);
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.NOTE,
        defaultRoleId: role('revenue'),
        recognizeOverTime: 'periods',
    }), choice(open_item_fixture_js_1.NOTE, 'periods'));
    strict_1.default.equal('recognizeOverTime' in
        (0, customize_screen_js_1.patchFromForm)({
            kind: 'declareOpenItemPosting',
            entity: open_item_fixture_js_1.NOTE,
            defaultRoleId: role('revenue'),
            recognizeOverTime: '',
        }), false);
    const plain = choice(open_item_fixture_js_1.NOTE);
    strict_1.default.notEqual((0, open_item_posting_js_1.postingRuleId)({ ...plain, recognizeOverTime: 'endDate' }), (0, open_item_posting_js_1.postingRuleId)(plain));
    strict_1.default.equal((0, open_item_posting_js_1.postingRuleId)(plain), (0, open_item_posting_js_1.postingRuleId)({ ...plain, recognizeOverTime: undefined }));
    const targets = customization.customizationTargets(base.authored).postingTargets;
    strict_1.default.equal(targets.find((t) => t.entityId === open_item_fixture_js_1.NOTE)?.recognizable, true);
    strict_1.default.equal(targets.find((t) => t.entityId === open_item_fixture_js_1.RECEIPT)?.recognizable, undefined);
});
(0, node_test_1.default)('a credit note names its deferred invoice through Customize, the drafter and the compiler', () => {
    const declared = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, recognition: 'endDate' });
    // The fixture's credit note rule declares the link; the compiler binds it.
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(declared.authored));
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound));
    const mutate = (change) => {
        const authored = structuredClone(declared.authored);
        change(authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.CREDIT).counterRole);
        return (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored)).status;
    };
    strict_1.default.equal(mutate((r) => {
        r.recognition.creditsRelationId = open_item_fixture_js_1.CREDIT_ACCOUNT;
    }), 'refused', 'a credit note named a customer as its deferred invoice');
    // Customize: a credit type without a rule yet offers the link only once
    // the invoice type recognizes lines over time.
    const draft = structuredClone(declared.authored);
    draft.openItemPostings = draft.openItemPostings.filter((r) => r.openItemEntityId !== open_item_fixture_js_1.CREDIT);
    const targets = customization.customizationTargets(draft);
    const target = targets.postingTargets?.find((t) => t.entityId === open_item_fixture_js_1.CREDIT);
    strict_1.default.deepEqual(target?.creditLinks?.map((l) => l.relationId), [open_item_fixture_js_1.CREDIT_CREDITS_INVOICE]);
    strict_1.default.match(customization.draftingSystemPrompt(targets), /credit links: .*credit_note_credits_invoice/u);
    const credit = {
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.CREDIT,
        defaultRoleId: role('revenue'),
        allowedRoleIds: [role('revenue')],
        lineChoosesAccount: false,
        creditsInvoiceRelationId: open_item_fixture_js_1.CREDIT_CREDITS_INVOICE,
    };
    const applied = apply(draft, credit);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const rule = applied.authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.CREDIT);
    strict_1.default.deepEqual(rule.counterRole.recognition, {
        creditsRelationId: open_item_fixture_js_1.CREDIT_CREDITS_INVOICE,
    });
    strict_1.default.notEqual(rule.id, (0, open_item_posting_js_1.postingRuleId)({ ...credit, creditsInvoiceRelationId: undefined }));
    strict_1.default.equal(apply(draft, { ...credit, creditsInvoiceRelationId: open_item_fixture_js_1.CREDIT_ACCOUNT })
        .status, 'refused', 'Customize accepted a link that names no deferred invoice');
    strict_1.default.equal(apply(draft, {
        ...credit,
        entity: open_item_fixture_js_1.NOTE,
        creditsInvoiceRelationId: open_item_fixture_js_1.CREDIT_CREDITS_INVOICE,
    }).status, 'refused');
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.CREDIT,
        defaultRoleId: role('revenue'),
        creditsInvoiceRelationId: open_item_fixture_js_1.CREDIT_CREDITS_INVOICE,
    }), credit);
    strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)('declareOpenItemPosting'), /creditsInvoiceRelationId/u);
});
(0, node_test_1.default)('the company page offers a reviewed Task as a review door posting its record', () => {
    const action = {
        actionId: 'northstar.app:action.bookkeeping_recognition_run',
        label: 'Recognize revenue',
        description: 'Moves earned revenue.',
        conditions: [],
        inputs: [],
        steps: [],
    };
    const html = (0, surface_composition_js_1.linkedStepDoorForms)({
        record: { recordId: 'c1', revision: 4, values: {} },
        url: '/company/c1',
        offeredActionIds: new Set(),
        linkedStepDoors: [
            {
                actionId: action.actionId,
                label: action.label,
                operationId: 'northstar.app:operation.bookkeeping_recognition_run',
                door: true,
                sentence: action.description,
                reviewed: true,
            },
        ],
        children: [],
    }, [action]);
    strict_1.default.match(html, /data-review-door="northstar\.app:action\.bookkeeping_recognition_run"/u);
    strict_1.default.match(html, /name="operationId" value="northstar\.app:operation\.bookkeeping_recognition_run"/u);
    strict_1.default.match(html, /name="recordId" value="c1"/u);
    strict_1.default.match(html, />Review Recognize revenue</u);
    strict_1.default.doesNotMatch(html, /also does a step on the record it links to/u);
});
