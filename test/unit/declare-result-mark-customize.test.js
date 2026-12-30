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
 * SHOP-RESULT-1A, declareResultMark (“Result by...”): the company names its own
 * kind, the list that holds it, and which links of which papers give it. The
 * form and the assistant propose one member; every refusal is a sentence; the
 * approver reads what changes. A design without the kind compiles to the bytes
 * it had (the pins of company B hold that for the shipped design).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ledger_dimension_js_1 = require("../../packages/canonical-model/src/ledger-dimension.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const result_mark_words_js_1 = require("../../packages/customization/src/result-mark-words.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const result_marks_design_js_1 = require("../helpers/result-marks-design.js");
const CODE = 'CUSTOMIZE_RESULT_MARK_INVALID';
const plain = (0, result_marks_design_js_1.markedDesign)('bill', true);
const design = () => structuredClone(plain.authored);
const member = (over = {}) => ({
    kind: 'declareResultMark',
    entity: result_marks_design_js_1.SHOP,
    name: 'Shop',
    sources: [result_marks_design_js_1.BILL_SHOP, result_marks_design_js_1.LINE_SHOP, result_marks_design_js_1.CREDIT_SHOP, result_marks_design_js_1.JOURNAL],
    ...over,
});
const applyTo = (authored, ...chain) => customization.applyCustomizationPatches(authored, chain.map((input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
}));
const applied = (authored, ...chain) => {
    const result = applyTo(authored, ...chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const refused = (authored, ...chain) => {
    const result = applyTo(authored, ...chain);
    strict_1.default.equal(result.status, 'refused', 'the change was taken');
    strict_1.default.equal(result.code, CODE);
    return String(result.message);
};
const rule = (authored, paper) => authored.openItemPostings.find((r) => r.openItemEntityId === paper).counterRole;
const journal = (authored) => authored.operations.find((o) => o.operationId === result_marks_design_js_1.POST_JOURNAL)
    .documentPosting;
const targetsOf = (authored) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authored));
(0, node_test_1.default)('the kind, its list and every link are written, and the design compiles', () => {
    const authored = applied(design(), member());
    strict_1.default.deepEqual(authored.ledgerDimensions, [
        { dimensionId: 'shop', entityId: result_marks_design_js_1.SHOP, label: 'Shop' },
    ]);
    strict_1.default.deepEqual(rule(authored, open_item_fixture_js_1.NOTE).dimensionLinks, [
        {
            dimensionId: 'shop',
            headerRelationId: result_marks_design_js_1.BILL_SHOP,
            lineRelationId: result_marks_design_js_1.LINE_SHOP,
        },
    ]);
    strict_1.default.deepEqual(rule(authored, open_item_fixture_js_1.CREDIT).dimensionLinks, [
        { dimensionId: 'shop', headerRelationId: result_marks_design_js_1.CREDIT_SHOP },
    ]);
    // The journal keeps the record that collects costs beside the new kind.
    const binding = journal(authored);
    strict_1.default.equal(binding.bindingVersion, 'documentPosting/v3');
    strict_1.default.equal('costObject' in binding, false);
    strict_1.default.deepEqual(binding.dimensions.map((d) => [
        d.dimensionId,
        d.scope,
        d.relationId,
        d.otherwise,
    ]), [
        [
            'costObject',
            'line',
            'northstar.app:relation.custom_journal_unit',
            undefined,
        ],
        ['shop', 'line', result_marks_design_js_1.JOURNAL_LINE_SHOP, result_marks_design_js_1.JOURNAL_SHOP],
    ]);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, plain.bindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 600));
});
(0, node_test_1.default)('only a design that names a kind asks for the new reader', () => {
    const before = (0, index_js_1.normalizeApplicationPackage)(design());
    const after = (0, index_js_1.normalizeApplicationPackage)(applied(design(), member()));
    strict_1.default.equal((0, open_item_js_1.declaresResultMarks)(before), false);
    strict_1.default.equal((0, ledger_dimension_js_1.hasLedgerDimensions)(before), false);
    strict_1.default.equal((0, document_posting_engines_js_1.postingOperationReaderFloors)(before).includes(open_item_js_1.RESULT_MARK_OPERATION_READER), false);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(after).includes(open_item_js_1.RESULT_MARK_OPERATION_READER), 'an older runtime would book the papers without their mark');
});
(0, node_test_1.default)('a paper is added later without a name, and a job still finds the journal', () => {
    const first = applied(design(), member({ sources: [result_marks_design_js_1.LINE_SHOP] }));
    const offer = targetsOf(first).resultMarkOffers.find((o) => o.entityId === result_marks_design_js_1.SHOP);
    strict_1.default.equal(offer.name, 'Shop');
    strict_1.default.deepEqual(offer.sources.map((s) => s.value).sort(), [result_marks_design_js_1.BILL_SHOP, result_marks_design_js_1.CREDIT_SHOP, result_marks_design_js_1.JOURNAL].sort(), 'what gives the shop already is offered again');
    const later = member({ sources: [result_marks_design_js_1.BILL_SHOP, result_marks_design_js_1.JOURNAL] });
    delete later.name;
    const both = applied(first, later);
    strict_1.default.deepEqual(rule(both, open_item_fixture_js_1.NOTE).dimensionLinks, [
        {
            dimensionId: 'shop',
            headerRelationId: result_marks_design_js_1.BILL_SHOP,
            lineRelationId: result_marks_design_js_1.LINE_SHOP,
        },
    ]);
});
(0, node_test_1.default)('a journal that names a shop first can name a record that collects costs after', () => {
    const type = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const first = applied(shipped, type('Shop'), type('Unit'), member({ sources: [result_marks_design_js_1.JOURNAL] }));
    strict_1.default.ok(targetsOf(first).journalCostObjectTargets?.some((t) => t.operationId === result_marks_design_js_1.POST_JOURNAL), 'the journal is no longer offered to a record that collects costs');
    const chain = [
        type('Shop'),
        type('Unit'),
        member({ sources: [result_marks_design_js_1.JOURNAL] }),
        {
            kind: 'declareJournalCostObject',
            entityId: ledger_cost_object_fixture_js_1.UNIT,
            scope: 'line',
            relationId: ledger_cost_object_fixture_js_1.UNIT_LINK,
            operationId: result_marks_design_js_1.POST_JOURNAL,
        },
    ];
    const made = applyTo(shipped, ...chain);
    const both = made.authored;
    strict_1.default.deepEqual(journal(both).dimensions.map((d) => d.dimensionId), ['costObject', 'shop']);
    strict_1.default.equal((0, open_item_fixture_js_1.compileOpenItems)(both, made.permissionBindings).status, 'compiled');
});
(0, node_test_1.default)('every refusal is a sentence and changes nothing', () => {
    const unnamed = member();
    delete unnamed.name;
    strict_1.default.match(refused(design(), unnamed), /Say what one of them is called/u);
    strict_1.default.match(refused(design(), member({ entity: open_item_fixture_js_1.NOTE })), /Choose a list of your own/u);
    strict_1.default.match(refused(design(), member({ sources: [result_marks_design_js_1.LINE_SHOP, result_marks_design_js_1.LINE_SHOP] })), /Name each choice once/u);
    // A link to something else is no way to say which shop.
    strict_1.default.match(refused(design(), member({
        sources: ['northstar.app:relation.custom_fee_note_lines_unit'],
    })), /Choose what gives the Shop/u);
    const named = applied(design(), member({ sources: [result_marks_design_js_1.LINE_SHOP] }));
    strict_1.default.match(refused(named, member({ name: 'Place', sources: [result_marks_design_js_1.BILL_SHOP] })), /already gives the result by “Shop”/u);
    strict_1.default.match(refused(named, member({ sources: [result_marks_design_js_1.LINE_SHOP] })), /already gives a mark/u);
    strict_1.default.match(refused(named, member({ entity: ledger_cost_object_fixture_js_1.UNIT, name: 'shop', sources: [result_marks_design_js_1.JOURNAL] })), /Another list already gives the result by “shop”/u);
    const twice = applied(design(), {
        kind: 'addLink',
        entity: open_item_fixture_js_1.NOTE_LINES,
        label: 'Other shop',
        target: result_marks_design_js_1.SHOP,
    });
    strict_1.default.match(refused(twice, member({
        sources: [
            result_marks_design_js_1.LINE_SHOP,
            'northstar.app:relation.custom_fee_note_lines_other_shop',
        ],
    })), /another link there already gives the Shop/u);
});
(0, node_test_1.default)('three kinds are the most, in all releases of the app together', () => {
    const list = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const kind = (label) => member({
        entity: `northstar.app:entity.custom_${label.toLowerCase()}`,
        name: label,
        sources: [result_marks_design_js_1.JOURNAL],
    });
    const labels = ['Office', 'Place', 'Region'];
    const full = applied(design(), ...labels.map(list), member({ sources: [result_marks_design_js_1.JOURNAL] }), kind('Office'), kind('Place'));
    strict_1.default.deepEqual(journal(full).dimensions.map((d) => d.dimensionId), ['costObject', 'office', 'place', 'shop']);
    strict_1.default.match(refused(full, kind('Region')), /There are three kinds already/u);
    strict_1.default.equal(targetsOf(full).resultMarkOffers.some((o) => o.label === 'Region'), false, 'a fourth kind is offered');
});
(0, node_test_1.default)('a credit of invoice lines has no choice of its own and follows its invoice', () => {
    const lines = (0, result_marks_design_js_1.markedDesign)('lines', true);
    const offer = targetsOf(lines.authored).resultMarkOffers.find((o) => o.entityId === result_marks_design_js_1.SHOP);
    strict_1.default.deepEqual(offer.sources.map((s) => s.value).sort(), [result_marks_design_js_1.JOURNAL, result_marks_design_js_1.LINE_SHOP, result_marks_design_js_1.BILL_SHOP].sort());
    strict_1.default.match(refused(structuredClone(lines.authored), member({ sources: [result_marks_design_js_1.CREDIT_SHOP] })), /Choose what gives the Shop/u);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(applied(structuredClone(lines.authored), member({ sources: [result_marks_design_js_1.BILL_SHOP] })), lines.bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        return;
    const { operations } = (0, composed_application_suite_js_1.projectionPayload)(compiled, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    const credit = operations.find((o) => o.operationId ===
        'northstar.app:operation.custom_credit_note_action_issue').openItem.item;
    strict_1.default.equal(credit.credits.invoiceRelationId, result_marks_design_js_1.CREDITED);
    strict_1.default.deepEqual(credit.credits.invoice.dimensionLinks, [
        { dimensionId: 'shop', headerRelationId: result_marks_design_js_1.BILL_SHOP },
    ]);
    strict_1.default.equal('dimensionLinks' in credit.posting.counterRole, false);
});
(0, node_test_1.default)('the compiler refuses a mark given by a foreign link, for each paper', () => {
    const compiles = (edit) => {
        const authored = applied(design(), member());
        edit(authored);
        try {
            return (0, open_item_fixture_js_1.compileOpenItems)(authored, plain.bindings).status;
        }
        catch (error) {
            return String(error.message);
        }
    };
    const links = (authored) => rule(authored, open_item_fixture_js_1.NOTE).dimensionLinks[0];
    strict_1.default.equal(compiles(() => undefined), 'compiled');
    for (const edit of [
        // The link of another paper, of the lines as the paper's own, of a job.
        (a) => (links(a).headerRelationId = result_marks_design_js_1.CREDIT_SHOP),
        (a) => (links(a).headerRelationId = result_marks_design_js_1.LINE_SHOP),
        (a) => (links(a).lineRelationId =
            'northstar.app:relation.custom_fee_note_lines_unit'),
        (a) => (links(a).dimensionId = 'place'),
        (a) => (journal(a).dimensions[1].otherwise = result_marks_design_js_1.JOURNAL_LINE_SHOP),
    ])
        strict_1.default.notEqual(compiles((authored) => void edit(authored)), 'compiled', `a foreign link gives the mark: ${String(edit)}`);
});
(0, node_test_1.default)('the approver reads the kind and everything that gives it', () => {
    const from = design();
    const words = (0, result_mark_words_js_1.resultMarkSentences)(from, applied(design(), member()));
    strict_1.default.equal(words.length, 2);
    strict_1.default.match(words[0], /kept apart by “Shop”, one of Shop/u);
    for (const part of [
        /Fee note: “/u,
        /Fee note, each line: “/u,
        /Credit note: “/u,
        /a choice on each line, else/u,
    ])
        strict_1.default.match(words[0], part);
    strict_1.default.match(words[1], /also one this person may not see or that is archived/u);
    strict_1.default.deepEqual((0, result_mark_words_js_1.resultMarkSentences)(from, from), []);
    const first = applied(design(), member({ sources: [result_marks_design_js_1.LINE_SHOP] }));
    strict_1.default.deepEqual((0, result_mark_words_js_1.resultMarkSentences)(first, first), []);
});
(0, node_test_1.default)('the builder form and the AI drafter propose the same member', async () => {
    const targets = targetsOf(design());
    const offers = customization.changeKindOffers(index_js_2.resultMarkKind, targets);
    const offer = offers.find((o) => o.entityId === result_marks_design_js_1.SHOP);
    strict_1.default.ok(offer, 'the builder offers the list');
    const page = (0, customize_screen_js_1.renderChangeKindForm)(index_js_2.resultMarkKind, targets, offers.indexOf(offer));
    for (const id of [result_marks_design_js_1.BILL_SHOP, result_marks_design_js_1.LINE_SHOP, result_marks_design_js_1.CREDIT_SHOP, result_marks_design_js_1.JOURNAL])
        strict_1.default.ok(page.includes(`name="sources:${id}" value="yes"`), `the form has no box for ${id}`);
    const input = customization.changeKindFormInput(index_js_2.resultMarkKind, offer, {
        name: 'Shop',
        [`sources:${result_marks_design_js_1.LINE_SHOP}`]: 'yes',
        [`sources:${result_marks_design_js_1.JOURNAL}`]: 'yes',
    });
    strict_1.default.deepEqual(input, member({ sources: [result_marks_design_js_1.LINE_SHOP, result_marks_design_js_1.JOURNAL] }));
    const [built] = customization.changeKindMembers(index_js_2.resultMarkKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareResultMark'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-result-mark',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Keep my income and costs apart by shop', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
(0, node_test_1.default)('a posting rule is not offered the kind yet', () => {
    const forms = JSON.stringify(targetsOf(applied(design(), member())).postingRuleForms ?? []);
    strict_1.default.equal(forms.includes('_shop"'), false);
});
