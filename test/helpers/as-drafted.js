"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.asDrafted = asDrafted;
/**
 * IMPORT-BOOKS-1: a change as the form and the assistant draft it on a design:
 * what it brings along (a page for rows, the names of its columns) is written
 * into it here, and applying it only copies that.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const declare_budget_js_1 = require("../../packages/customization/src/change-kinds/declare-budget.js");
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const builder_js_1 = require("../../packages/customization/src/change-kinds/builder.js");
const opening_bills_js_1 = require("../../packages/customization/src/change-kinds/opening-bills.js");
const opening_bills_js_2 = require("../../packages/customization/src/apply/opening-bills.js");
function asDrafted(definition, input) {
    const kind = [declare_budget_js_1.budgetKind, declare_file_import_js_1.fileImportKind, opening_bills_js_1.openingBillsKind].find((one) => one.kind === input.kind);
    strict_1.default.ok(kind, String(input.kind));
    const members = (0, builder_js_1.changeKindMembers)(kind, input, {
        openingBillsOffers: (0, opening_bills_js_2.openingBillsOffers)(definition),
        fileImportOffers: (0, declare_file_import_js_1.fileImportOffers)(definition),
    });
    strict_1.default.equal(members.length, 1);
    return members[0];
}
