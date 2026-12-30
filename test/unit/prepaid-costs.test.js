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
/**
 * PREPAID-SPREAD-1: a bill type that spreads costs over months, as Customize
 * declares it. The amounts, the months and the refusals in the books are proven
 * in test/postgres/prepaid-costs.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const open_item_posting_js_1 = require("../../packages/customization/src/open-item-posting.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role = (name) => `northstar.ledger:role.${name}`;
const PREPAID = role('prepaid_expense');
const parse = customization.CustomizationPatchSchema.parse;
const choice = (spreadCosts, entity = open_item_fixture_js_1.NOTE) => ({
    kind: 'declareOpenItemPosting',
    entity,
    defaultRoleId: role('expense'),
    allowedRoleIds: [role('expense')],
    lineChoosesAccount: false,
    ...(spreadCosts ? { spreadCosts } : {}),
});
const bills = (0, open_item_fixture_js_1.openItemAuthored)({ payable: true, posting: [] });
const apply = (authored, input) => customization.applyCustomizationPatches(authored, [parse(input)]);
const applied = (input) => {
    const result = apply(bills.authored, input);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const runLabels = (authored) => [
    ...authored.operations.filter((o) => o.operationId.endsWith('.bookkeeping_recognition_run')),
    ...authored.surfaces.flatMap((s) => (s.composition?.actions ?? []).filter((a) => a.actionId.endsWith('.bookkeeping_recognition_run'))),
].map((one) => one.label);
(0, node_test_1.default)('a bill whose lines may be paid for several months: its fields, its rule and its words', () => {
    for (const holding of [PREPAID, role('other_current_asset')]) {
        const authored = applied(choice(holding));
        const line = (label) => authored.fields.find((f) => f.entity.targetId === 'northstar.app:entity.custom_fee_note_lines' &&
            f.label === label);
        strict_1.default.equal(line('Cost from')?.fieldType.kind, 'dateFieldType');
        strict_1.default.equal(line('Number of months')?.fieldType.kind, 'integerFieldType');
        const rule = authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE);
        strict_1.default.deepEqual(rule.counterRole.recognition, {
            startFieldId: line('Cost from').fieldId,
            periodsFieldId: line('Number of months').fieldId,
            holdingRoleId: holding,
        });
        strict_1.default.equal((0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored)).status, 'bound');
        strict_1.default.equal(Math.max(...(0, index_js_1.postingOperationReaderFloors)(authored, 0)), index_js_1.COST_SPREAD_OPERATION_READER, 'a runtime that cannot read the holding account would serve this release');
        strict_1.default.deepEqual(runLabels(authored), [
            'Book the months that are due',
            'Book the months that are due',
        ]);
    }
    const authored = applied(choice(PREPAID));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bills.bindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
    const { text } = customization.renderReleaseDiff({
        from: bills.authored,
        to: authored,
        diff: { changes: [] },
        storage: [],
    });
    strict_1.default.match(text, /Issuing the bill puts it on the company's Prepaid expense account/u);
    strict_1.default.match(text, /Nobody books a share by itself/u);
    // 100.00 over 12 months is 8.33, 8.33 and 8.34, four times over.
    strict_1.default.match(text, /Where the amount does not divide evenly, some shares are one cent more than others; together they are the exact amount\./u);
    strict_1.default.doesNotMatch(text, /last share|odd cent/u);
});
(0, node_test_1.default)('without the part a bill type, its rule and the company page keep their bytes', () => {
    const plain = applied(choice());
    strict_1.default.deepEqual(runLabels(plain), [
        'Recognize revenue',
        'Recognize revenue',
    ]);
    strict_1.default.ok(Math.max(...(0, index_js_1.postingOperationReaderFloors)(plain, 0)) <
        index_js_1.RECOGNITION_OPERATION_READER);
    strict_1.default.equal((0, open_item_posting_js_1.postingRuleId)(choice()), (0, open_item_posting_js_1.postingRuleId)({ ...choice(), spreadCosts: undefined }));
    strict_1.default.notEqual((0, open_item_posting_js_1.postingRuleId)(choice(PREPAID)), (0, open_item_posting_js_1.postingRuleId)(choice()));
});
(0, node_test_1.default)('it is refused where it has no meaning or could book a cost beside its schedule', () => {
    const invoices = (0, open_item_fixture_js_1.openItemAuthored)({ posting: [] }).authored;
    strict_1.default.equal(apply(invoices, {
        ...choice(PREPAID),
        defaultRoleId: role('revenue'),
        allowedRoleIds: [role('revenue')],
    }).status, 'refused', 'a customer invoice accepted costs over months');
    strict_1.default.equal(apply(bills.authored, {
        ...choice(PREPAID),
        allowedRoleIds: [role('expense'), PREPAID],
        lineChoosesAccount: true,
    }).status, 'refused', 'a line could choose the account its months wait in');
    for (const wrong of ['inventory_asset', 'cash', 'fixed_asset', 'expense'])
        strict_1.default.throws(() => parse(choice(role(wrong))), wrong);
    // The compiler holds the same, whoever wrote the release.
    const authored = applied(choice(PREPAID));
    const mutate = (change) => {
        const next = structuredClone(authored);
        change(next.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE)
            .counterRole);
        return (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(next)).status;
    };
    strict_1.default.equal(mutate((r) => {
        r.allowedRoleIds = [...r.allowedRoleIds, PREPAID].sort();
    }), 'refused');
    strict_1.default.equal(mutate((r) => {
        delete r.recognition.holdingRoleId;
    }), 'refused', 'a bill deferred its cost as revenue');
});
(0, node_test_1.default)('the form, the assistant and the offer share one choice', () => {
    strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)('declareOpenItemPosting'), /spreadCosts/u);
    const form = {
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.NOTE,
        defaultRoleId: role('expense'),
    };
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({ ...form, spreadCosts: PREPAID }), choice(PREPAID));
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({ ...form, spreadCosts: '' }), choice());
    const offered = customization.customizationTargets(bills.authored).postingTargets;
    strict_1.default.equal(offered.find((t) => t.entityId === open_item_fixture_js_1.NOTE)?.spreadable, true);
    strict_1.default.equal(offered.find((t) => t.entityId === open_item_fixture_js_1.RECEIPT)?.spreadable, undefined);
});
(0, node_test_1.default)('it stays closed in the real sign-in, whatever was opened', () => {
    const set = (spreadCosts) => ({
        kind: 'changeSet',
        patches: [choice(spreadCosts)],
    });
    const opened = (0, staff_review_kinds_js_1.openedKinds)([
        'declareOpenItemPosting',
        'spreadCosts',
        'pricedBy',
    ]);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(set(PREPAID), opened), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(set(), opened), false);
});
(0, node_test_1.default)('what a person reads: a refused void, and the bills that can end early', () => {
    const booked = Array.from({ length: 30 }, (_, i) => `2025-01-${String(i + 1).padStart(2, '0')} 1.00`);
    const long = (0, plain_refusals_js_1.plainRefusalSentence)(new Error('recognition.costsBooked: ' + booked.join(', ')));
    strict_1.default.match(long, /2025-01-12 1\.00 and 18 more, the last 2025-01-30 1\.00/u);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(new Error('recognition.other')), null);
    // For costs and for income alike, never the refusal of a right.
    for (const [name, words] of [
        ['recognition.nothingDue', /^No month is due to be booked now\./u],
        ['recognition.nothingScheduled', /no cost and no revenue that is booked/u],
        ['recognition.costLineNegative', /^A line with an amount below zero/u],
        [
            'recognition.lineNegative: 4b0f9a52-5f0c-4c0f-9d59-3f7a5a3d6a11',
            /^A line with an amount below zero/u,
        ],
        ['recognition.totalMismatch', /^The monthly shares do not add up/u],
        ['recognition.costLineTaxed', /^A line with tax that cannot be claimed/u],
    ]) {
        const sentence = (0, plain_refusals_js_1.plainRefusalSentence)(new Error(name));
        strict_1.default.match(sentence ?? 'Access denied', words, name);
        strict_1.default.doesNotMatch(sentence, /recognition\.|4b0f9a52/u);
    }
    const { html } = (0, surface_runtime_js_1.renderSpreadEndChoice)({ label: 'Company' }, { label: 'Book the months that are due', operationId: 'op' }, 'record', '/company?x=1&y=2', [{ recordId: 'one', words: 'B-1 <b>: CAD 900.00 left' }]);
    strict_1.default.match(html, /name="endsRecord" value="one" required/u);
    strict_1.default.match(html, /B-1 &lt;b&gt;: CAD 900\.00 left/u);
    strict_1.default.match(html, /action="\/company\?x=1&amp;y=2"/u);
});
