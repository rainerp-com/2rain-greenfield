"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FEES_BY_SHOP = exports.SHOP_MANAGER = exports.PARTY = void 0;
exports.withManagers = withManagers;
exports.withFeesByShop = withFeesByShop;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const result_marks_design_js_1 = require("./result-marks-design.js");
const report_opens_design_js_1 = require("./report-opens-design.js");
/** ONE-SHOP-ROLE-1: a list of shops whose link “Manager” names a person. */
exports.PARTY = `${result_marks_design_js_1.NS}entity.party`;
exports.SHOP_MANAGER = `${result_marks_design_js_1.NS}relation.custom_shop_manager`;
/** The two changes the owner makes in Customize, over any design with shops. */
function withManagers(authored) {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addLink',
            entity: result_marks_design_js_1.SHOP,
            label: 'Manager',
            target: exports.PARTY,
        }),
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'declareResultMark',
            entity: result_marks_design_js_1.SHOP,
            sources: [],
            person: exports.SHOP_MANAGER,
        }),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
/** REPORT-OPENS-1: the fee notes of each shop, as the owner's form makes it. */
exports.FEES_BY_SHOP = 'Fees by shop';
function withFeesByShop(authored) {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        index_js_1.CustomizationPatchSchema.parse((0, report_opens_design_js_1.reportStep)({
            name: exports.FEES_BY_SHOP,
            on: 'custom_fee_note',
            groups: ['Shop (linked record)'],
            sums: ['Sum Total'],
        }).draft(authored)),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
