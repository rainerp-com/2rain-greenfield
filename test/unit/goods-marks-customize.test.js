"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-RESULT-2, "Result by..." for goods: which links say whose cost it is when
 * goods are sold, used, counted or scrapped. The form offers what the design's own
 * stock actions name, every refusal is a sentence, the approver reads what changes,
 * and a design without it keeps its bytes. Trades differ, the change does not: jobs
 * that take parts here, a depot's shelves in another company.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_dimension_js_1 = require("../../packages/canonical-model/src/ledger-dimension.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const document_posting_admission_js_1 = require("../../packages/compiler/src/document-posting-admission.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const declare_result_mark_js_1 = require("../../packages/customization/src/apply/declare-result-mark.js");
const result_mark_words_js_1 = require("../../packages/customization/src/result-mark-words.js");
const goods_marks_design_js_1 = require("../helpers/goods-marks-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const plain = (0, goods_marks_design_js_1.goodsMarksDesign)(true);
const member = (over = {}) => index_js_2.CustomizationPatchSchema.parse({
    kind: 'declareResultMark',
    entity: goods_marks_design_js_1.SHOP,
    name: 'Shop',
    sources: [goods_marks_design_js_1.PLACE_SHOP],
    ...over,
});
const applied = (design, ...chain) => {
    const result = (0, index_js_2.applyCustomizationPatches)(design, chain, undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const refusal = (design, ...chain) => {
    const result = (0, index_js_2.applyCustomizationPatches)(design, chain, undefined, true);
    strict_1.default.ok(result.status === 'refused', 'the change was taken');
    return result.message;
};
const later = (sources) => {
    const { name: _name, ...rest } = member({ sources });
    void _name;
    return index_js_2.CustomizationPatchSchema.parse(rest);
};
const kinds = (design) => design.ledgerDimensions;
(0, node_test_1.default)('a place, a record that goods are for and a bill are offered, each in words', () => {
    const offer = (0, declare_result_mark_js_1.resultMarkLists)(plain).find((o) => o.entityId === goods_marks_design_js_1.SHOP);
    const words = Object.fromEntries(offer.sources.map(({ value, label }) => [value, label]));
    strict_1.default.equal(words[goods_marks_design_js_1.JOB_SHOP], 'Goods taken for Jobs: “Shop”');
    strict_1.default.equal(words[goods_marks_design_js_1.PLACE_SHOP], 'Goods of each Location, when nothing else says it: “Shop”');
    strict_1.default.equal(words[goods_marks_design_js_1.BILL_SHOP], 'Outside bill: “Shop”');
    const roles = (0, ledger_dimension_js_1.goodsMarkSources)(plain);
    strict_1.default.equal(roles.get((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)), 'record');
    strict_1.default.equal(roles.get((0, part_for_record_designs_js_1.entity)('location')), 'place');
    strict_1.default.equal(roles.get((0, part_for_record_designs_js_1.entity)('custom_jobs_lines_stock_slip')), 'paper');
    strict_1.default.equal(roles.get((0, part_for_record_designs_js_1.entity)('custom_jobs_lines_stock_slip_lines')), 'line');
    strict_1.default.equal(roles.get((0, part_for_record_designs_js_1.entity)('stock_count')), 'paper');
});
(0, node_test_1.default)('the links are kept with the kind, sorted, and more can be added later', () => {
    const first = applied(plain, member());
    strict_1.default.deepEqual(kinds(first), [
        {
            dimensionId: 'shop',
            entityId: goods_marks_design_js_1.SHOP,
            label: 'Shop',
            goodsLinks: [goods_marks_design_js_1.PLACE_SHOP],
        },
    ]);
    const both = applied(first, later([goods_marks_design_js_1.JOB_SHOP]));
    strict_1.default.deepEqual(kinds(both)[0].goodsLinks, [goods_marks_design_js_1.JOB_SHOP, goods_marks_design_js_1.PLACE_SHOP].sort());
    strict_1.default.match(refusal(first, later([goods_marks_design_js_1.PLACE_SHOP])), /already gives a mark/u);
    const catalog = (0, document_posting_admission_js_1.ledgerDimensionCatalogOf)((0, index_js_1.normalizeApplicationPackage)(both));
    strict_1.default.deepEqual(catalog.kinds[0].goods, [goods_marks_design_js_1.JOB_SHOP, goods_marks_design_js_1.PLACE_SHOP].sort().map((relationId) => ({
        relationId,
        entityId: relationId === goods_marks_design_js_1.PLACE_SHOP ? (0, part_for_record_designs_js_1.entity)('location') : (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        ...(relationId === goods_marks_design_js_1.PLACE_SHOP && { place: true }),
    })));
});
(0, node_test_1.default)('only a design whose goods name a kind asks for the new reader', () => {
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(design));
    strict_1.default.equal((0, ledger_dimension_js_1.declaresGoodsMarks)(plain), false);
    strict_1.default.equal(floors(plain).includes(ledger_dimension_js_1.GOODS_MARK_OPERATION_READER), false);
    const papers = applied(plain, member({ sources: [goods_marks_design_js_1.BILL_SHOP] }));
    strict_1.default.equal(floors(papers).includes(ledger_dimension_js_1.GOODS_MARK_OPERATION_READER), false);
    strict_1.default.ok(floors(applied(plain, member())).includes(ledger_dimension_js_1.GOODS_MARK_OPERATION_READER), 'an older runtime would read the release without its links');
});
(0, node_test_1.default)('a design made by hand is refused where a link cannot give the kind', () => {
    const problem = (goodsLinks, shared = true) => {
        const design = structuredClone(applied(plain, member()));
        kinds(design)[0].goodsLinks = goodsLinks;
        return (0, ledger_dimension_js_1.goodsLinksProblem)((0, index_js_1.normalizeApplicationPackage)(design), (id) => id === goods_marks_design_js_1.SHOP && !shared
            ? 'entityOwned'
            : id === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)
                ? 'entityOwned'
                : 'tenantShared');
    };
    strict_1.default.equal(problem([goods_marks_design_js_1.JOB_SHOP, goods_marks_design_js_1.PLACE_SHOP].sort()), undefined);
    strict_1.default.equal(problem([goods_marks_design_js_1.JOB_SHOP, goods_marks_design_js_1.PLACE_SHOP].sort().reverse()), [goods_marks_design_js_1.JOB_SHOP, goods_marks_design_js_1.PLACE_SHOP].sort()[0]);
    // A bill books no goods; a link to another list names none of these.
    strict_1.default.equal(problem([goods_marks_design_js_1.BILL_SHOP]), goods_marks_design_js_1.BILL_SHOP);
    const makes = `northstar.app:relation.${part_for_record_designs_js_1.JOB}_makes`;
    strict_1.default.equal(problem([makes]), makes);
    // One company's shop on a shelf that all of them share.
    strict_1.default.equal(problem([goods_marks_design_js_1.PLACE_SHOP], false), goods_marks_design_js_1.PLACE_SHOP);
});
(0, node_test_1.default)('the approver reads that goods keep the shop of the day they went', () => {
    const words = (0, result_mark_words_js_1.resultMarkSentences)(plain, applied(plain, member()));
    strict_1.default.match(words[0], /Goods of each Location, when nothing else says it/u);
    strict_1.default.match(words.at(-1), /then the record they are taken for, then the place/u);
    strict_1.default.match(words.at(-1), /also when the place belongs to another Shop by then/u);
    strict_1.default.equal((0, result_mark_words_js_1.resultMarkSentences)(plain, applied(plain, member({ sources: [goods_marks_design_js_1.BILL_SHOP] })))
        .length, 2, 'a kind without goods got a sentence about them');
});
