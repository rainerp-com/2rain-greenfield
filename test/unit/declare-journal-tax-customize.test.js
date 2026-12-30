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
 * SALES-TAX-T7A, declareJournalTax: the journal posted by hand gets two
 * optional line fields, in its editor and its reads; a record type that is no
 * journal is refused; and the builder form and the scripted AI drafter propose
 * the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const JOURNAL = 'northstar.app:entity.bookkeeping_draft';
const TAX = 'northstar.app:field.custom_bookkeeping_draft_line_tax';
const member = { kind: 'declareJournalTax', entity: JOURNAL };
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (chain) => customization.applyCustomizationPatches(base, chain.map(parse));
(0, node_test_1.default)('the journal gets two optional line fields a person sees and the books read', () => {
    const applied = apply([member]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const added = authored.fields.slice(base.fields.length);
    strict_1.default.deepEqual(added.map((f) => [f.fieldId, f.label, f.presence]), [
        [TAX, 'Tax', 'optional'],
        [`${TAX}_use`, 'Tax is', 'optional'],
    ]);
    const editors = authored.surfaces.flatMap((surface) => {
        const editor = surface.documentEditor;
        return editor?.headerLabel === 'Journal draft'
            ? [editor.lineFields.map((f) => f.label)]
            : [];
    });
    strict_1.default.ok(editors.length > 0);
    for (const labels of editors)
        strict_1.default.deepEqual(labels, [
            'Account code',
            'Side',
            'Amount',
            'Tax',
            'Tax is',
        ]);
    for (const query of authored.queries.filter((q) => String(q.queryId).includes('bookkeeping_draft_line_')))
        strict_1.default.equal(query.selections.length, 6, String(query.queryId));
    (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
});
(0, node_test_1.default)('declareJournalTax refuses what is no journal, and a second time', () => {
    for (const chain of [
        [{ ...member, entity: 'northstar.app:entity.item' }],
        [member, member],
    ]) {
        const refused = apply(chain);
        strict_1.default.equal(refused.status, 'refused');
        strict_1.default.equal(refused.code, 'CUSTOMIZE_JOURNAL_TAX_INVALID');
    }
});
(0, node_test_1.default)('declareJournalTax: the builder form and the AI drafter propose the same member', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone(base)));
    const offers = customization.changeKindOffers(index_js_2.journalTaxKind, targets);
    strict_1.default.deepEqual(offers, [{ entityId: JOURNAL, label: 'Journal draft' }]);
    const input = customization.changeKindFormInput(index_js_2.journalTaxKind, offers[0], {});
    strict_1.default.deepEqual(input, member);
    const [built] = customization.changeKindMembers(index_js_2.journalTaxKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareJournalTax'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-journal-tax',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Let me post a payment of sales tax by hand and say which tax it is', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
