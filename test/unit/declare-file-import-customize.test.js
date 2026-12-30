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
 * IMPORT-FILE-1: which lists take a file of records, as Customize, the
 * compiler and the drafter see it. Without the part a design is what it was.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const takes = (entity, take = true) => ({
    kind: 'declareFileImport',
    entity,
    take,
});
const PARTY = `${change_history_fixture_js_1.NS}:entity.party`;
const refused = (...chain) => {
    const outcome = (0, change_history_fixture_js_1.applyChain)([...(0, change_history_fixture_js_1.orderTypes)(), ...chain]);
    strict_1.default.equal(outcome.status, 'refused', JSON.stringify(outcome).slice(0, 200));
    return outcome;
};
(0, node_test_1.default)('a list takes a file and stops again, and leaves no trace', () => {
    const before = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const on = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), takes(change_history_fixture_js_1.PLAIN)]);
    strict_1.default.deepEqual(on.fileImports, [{ entityId: change_history_fixture_js_1.PLAIN }]);
    const rest = { ...on };
    delete rest.fileImports;
    strict_1.default.deepEqual(rest, before, 'no permission, action or field is written');
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), takes(change_history_fixture_js_1.PLAIN), takes(change_history_fixture_js_1.PLAIN, false)]), before);
    const floors = (source) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(source)));
    strict_1.default.ok(!floors(before).includes(file_import_js_1.FILE_IMPORT_OPERATION_READER));
    strict_1.default.equal(Math.max(...floors(on)), file_import_js_1.FILE_IMPORT_OPERATION_READER);
});
(0, node_test_1.default)('lines, papers, stock and the books are not offered, in words', () => {
    strict_1.default.match(refused(takes(change_history_fixture_js_1.PLAIN), takes(change_history_fixture_js_1.PLAIN)).message, /already takes/u);
    strict_1.default.match(refused(takes(change_history_fixture_js_1.PLAIN, false)).message, /does not take/u);
    const lines = refused(takes(change_history_fixture_js_1.LINES));
    strict_1.default.equal(lines.code, 'CUSTOMIZE_FILE_IMPORT_INVALID');
    strict_1.default.match(lines.message, /lines of another record/u);
    for (const name of [
        'sales_order',
        'customer_invoice',
        'stock_count',
        'inventory_transaction',
        'bookkeeping_draft',
        'vendor_bill',
        'legal_entity',
    ])
        strict_1.default.match(refused(takes(`${change_history_fixture_js_1.NS}:entity.${name}`)).message, /issued, signed, posted or counted/u, name);
    // An owner's own type is judged by what its design says it does.
    const base = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    strict_1.default.equal((0, file_import_js_1.fileImportRefusal)(base, change_history_fixture_js_1.ORDER), null);
    strict_1.default.match((0, file_import_js_1.fileImportRefusal)({ ...base, openItems: [{ entityId: change_history_fixture_js_1.ORDER }] }, change_history_fixture_js_1.ORDER) ??
        '', /issued/u);
    // BATCH-281: a type that a stage bills, by the marks of its lines
    // (STAGE-BILLS-1), is not offered; one with an ordinary button is.
    const button = { sourceEntityId: change_history_fixture_js_1.ORDER, target: { kind: 'bill' } };
    strict_1.default.equal((0, file_import_js_1.fileImportRefusal)({ ...base, documentGenerations: [button] }, change_history_fixture_js_1.ORDER), null);
    strict_1.default.match((0, file_import_js_1.fileImportRefusal)({ ...base, documentGenerations: [{ ...button, rules: { upTo: [] } }] }, change_history_fixture_js_1.ORDER) ?? '', /issued/u);
    // A type that only is named by a bill stays a list.
    strict_1.default.equal((0, file_import_js_1.fileImportRefusal)({ ...base, openItems: [{ entityId: change_history_fixture_js_1.ORDER, counterparty: change_history_fixture_js_1.PLAIN }] }, change_history_fixture_js_1.PLAIN), null);
    const offered = (0, declare_file_import_js_1.fileImportOffers)(base).map((one) => one.entityId);
    for (const entity of ['party', 'item', 'location'].map((name) => `${change_history_fixture_js_1.NS}:entity.${name}`))
        strict_1.default.ok(offered.includes(entity), entity);
    strict_1.default.ok(offered.includes(change_history_fixture_js_1.PLAIN));
    strict_1.default.ok(!offered.includes(change_history_fixture_js_1.LINES));
    strict_1.default.ok(!offered.includes(`${change_history_fixture_js_1.NS}:entity.sales_order`));
    // The compiler asks the same question of a design written by hand.
    const forged = { ...base, fileImports: [{ entityId: change_history_fixture_js_1.LINES }] };
    strict_1.default.equal((0, file_import_js_1.fileImportProblem)(forged)?.entityId, change_history_fixture_js_1.LINES);
});
(0, node_test_1.default)('a file of customers or suppliers says which they are', () => {
    const [party] = (0, file_import_js_1.bindFileImports)((0, change_history_fixture_js_1.authoredWith)([takes(PARTY)]));
    strict_1.default.equal(party?.permissionId, `${change_history_fixture_js_1.NS}:permission.party_read`);
    strict_1.default.deepEqual(party?.companion?.kinds.map(({ label }) => label).slice(0, 2), ['Supplier', 'Customer']);
    const [plain] = (0, file_import_js_1.bindFileImports)((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), takes(change_history_fixture_js_1.PLAIN)]));
    strict_1.default.equal(plain?.companion, undefined);
});
(0, node_test_1.default)('the approver reads who may use it and what it never does', () => {
    const from = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const to = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), takes(change_history_fixture_js_1.PLAIN)]);
    const [sentence, ...more] = (0, declare_file_import_js_1.fileImportSentences)(from, to);
    strict_1.default.deepEqual(more, []);
    strict_1.default.match(sentence, /whoever may add one of them by hand/u);
    strict_1.default.match(sentence, /take an import back/u);
    strict_1.default.match(sentence, /Nothing is posted, issued, signed or sent/u);
    strict_1.default.match((0, declare_file_import_js_1.fileImportSentences)(to, from)[0], /no longer takes/u);
    strict_1.default.deepEqual((0, declare_file_import_js_1.fileImportSentences)(to, to), []);
});
(0, node_test_1.default)('the form and the drafter give the same change', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone((0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)()))));
    const offer = customization
        .changeKindOffers(declare_file_import_js_1.fileImportKind, targets)
        .find((one) => one.entityId === change_history_fixture_js_1.PLAIN);
    strict_1.default.ok(offer);
    const input = customization.changeKindFormInput(declare_file_import_js_1.fileImportKind, offer, {});
    const [built] = customization.changeKindMembers(declare_file_import_js_1.fileImportKind, input, targets);
    strict_1.default.deepEqual(built, takes(change_history_fixture_js_1.PLAIN), 'an empty form says more than before');
    let asked = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareFileImport'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-file-import',
        next() {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'Let the list of plain records take a file', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
