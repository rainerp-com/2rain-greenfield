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
// JOB-PROFITABILITY-2: an owner chooses, in Customize or through the drafter
// (one shared choice schema), which link of an invoice's or bill's lines
// names the job; the compiled release then requires the reader rung that
// carries the record onto journal lines.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const open_item_posting_js_1 = require("../../packages/customization/src/open-item-posting.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const ns = 'northstar.app:';
const NOTE_UNIT = `${ns}relation.custom_fee_note_lines_unit`;
const NOTE_HEADER_UNIT = `${ns}relation.custom_fee_note_unit`;
const role = (name) => 'northstar.ledger:role.' + name;
const parse = customization.CustomizationPatchSchema.parse;
function withUnit() {
    return (0, open_item_fixture_js_1.openItemAuthored)({
        posting: [],
        extraPatches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                scope: 'line',
                relationId: ledger_cost_object_fixture_js_1.UNIT_LINK,
                operationId: `${ns}operation.bookkeeping_draft_post`,
            },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE_LINES, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
        ],
    });
}
const posting = (costObjectLink) => ({
    kind: 'declareOpenItemPosting',
    entity: open_item_fixture_js_1.NOTE,
    defaultRoleId: role('revenue'),
    allowedRoleIds: [role('revenue')],
    ...(costObjectLink ? { costObjectLink } : {}),
});
(0, node_test_1.default)('the line link to a cost object is offered, applied and compiled at its rung', () => {
    const { authored, bindings } = withUnit();
    const lineEntity = open_item_fixture_js_1.NOTE_LINES;
    strict_1.default.deepEqual((0, open_item_posting_js_1.postingCostObjectLinks)(authored, lineEntity).map((l) => l.relationId), [NOTE_UNIT], 'only the lines’ own link to a cost-object type is offered');
    const applied = customization.applyCustomizationPatches(authored, [
        parse(posting(NOTE_UNIT)),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const rule = applied.authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE);
    strict_1.default.equal(rule.counterRole.costObjectLink, NOTE_UNIT);
    const plain = customization.applyCustomizationPatches(authored, [
        parse(posting()),
    ]);
    strict_1.default.equal(plain.status, 'applied');
    const plainRule = plain.authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.NOTE);
    strict_1.default.notEqual(rule.id, plainRule.id, 'the link is part of the rule');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(applied.authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'failed' && compiled.diagnostics));
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((r) => r.familyId.endsWith('.operation-catalog'))?.requiredRuntimeCapability.minimumVersion, open_item_js_1.LINE_COST_OBJECT_OPERATION_READER, 'a runtime that drops the line link could serve this release');
});
(0, node_test_1.default)('a link that is not the lines’ own is refused', () => {
    const { authored, bindings } = withUnit();
    const refused = customization.applyCustomizationPatches(authored, [
        parse(posting(NOTE_HEADER_UNIT)),
    ]);
    strict_1.default.equal(refused.status, 'refused');
    // As data, past Customize: the compiler refuses it too.
    const forged = structuredClone(authored);
    forged.openItemPostings = [
        {
            id: `${ns}posting.custom_forged`,
            version: 1,
            openItemEntityId: open_item_fixture_js_1.NOTE,
            counterRole: {
                defaultRoleId: role('revenue'),
                allowedRoleIds: [role('revenue')],
                costObjectLink: NOTE_HEADER_UNIT,
            },
        },
    ];
    const result = (0, open_item_fixture_js_1.compileOpenItems)(forged, bindings);
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.match(JSON.stringify(result.status === 'failed' && result.diagnostics), /record link is a to-one link from the item/u);
});
(0, node_test_1.default)('the drafter and the builder form share the choice', () => {
    strict_1.default.equal(patch_js_1.OpenItemPostingChoiceSchema.safeParse(posting(NOTE_UNIT)).success, true);
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.NOTE,
        defaultRoleId: role('revenue'),
        costObjectLink: NOTE_UNIT,
    }), { ...posting(NOTE_UNIT), lineChoosesAccount: false });
});
