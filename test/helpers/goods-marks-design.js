"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILL_SHOP = exports.JOB_SHOP = exports.PLACE_SHOP = exports.shopLink = exports.SHOP = void 0;
exports.goodsMarksDesign = goodsMarksDesign;
const strict_1 = __importDefault(require("node:assert/strict"));
const declare_result_mark_js_1 = require("../../packages/customization/src/apply/declare-result-mark.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_designs_js_1 = require("./finish-designs.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * SHOP-RESULT-2: the business of MAKE-STOCK-1 (parts taken for a job at cost, a
 * bill for work outside, later costs, finished goods, counts), whose owner keeps
 * its costs apart. A shop is only an example: a repair business has two shops,
 * a hire company its depots.
 */
exports.SHOP = (0, part_for_record_designs_js_1.entity)('custom_shop');
const shopLink = (paper) => (0, part_for_record_designs_js_1.relation)(`${paper.startsWith('custom_') ? paper : `custom_${paper}`}_shop`);
exports.shopLink = shopLink;
exports.PLACE_SHOP = (0, exports.shopLink)('location');
exports.JOB_SHOP = (0, exports.shopLink)(part_for_record_designs_js_1.JOB);
exports.BILL_SHOP = (0, exports.shopLink)(part_for_record_bills_js_1.OUTSIDE);
/** What was taken for a job can come back in parts. */
function partsBack(design) {
    const change = (0, index_js_1.draftRecordAdditions)(design, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        partReturns: true,
    });
    strict_1.default.ok(change, 'returns in parts are not offered');
    return (0, part_for_record_designs_js_1.changed)(design, change);
}
/** `plain` leaves the kind out: the same lists and links, and nothing else.
 * `also` names more record types that get a link to the shop and give it. */
function goodsMarksDesign(plain = false, base = partsBack((0, finish_designs_js_1.finishDesign)()), also = []) {
    const linked = [
        {
            kind: 'addRecordType',
            label: 'Shop',
            companyOwnership: 'tenantShared',
            fields: [{ type: 'text', label: 'Name' }],
        },
        ...[
            (0, part_for_record_designs_js_1.entity)('location'),
            (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            (0, part_for_record_designs_js_1.entity)(part_for_record_bills_js_1.OUTSIDE),
            ...also.map(part_for_record_designs_js_1.entity),
        ].map((from) => ({
            kind: 'addLink',
            entity: from,
            label: 'Shop',
            target: exports.SHOP,
        })),
    ].reduce((design, patch) => (0, part_for_record_designs_js_1.changed)(design, patch), base);
    if (plain)
        return linked;
    const sources = (0, declare_result_mark_js_1.resultMarkSources)(linked).filter((s) => s.list === exports.SHOP);
    strict_1.default.deepEqual([...new Set(sources.map((s) => s.id))].sort(), [exports.BILL_SHOP, exports.JOB_SHOP, exports.PLACE_SHOP, ...also.map(exports.shopLink)].sort());
    return (0, part_for_record_designs_js_1.changed)(linked, {
        kind: 'declareResultMark',
        entity: exports.SHOP,
        name: 'Shop',
        sources: [...new Set(sources.map((s) => s.id))],
    });
}
