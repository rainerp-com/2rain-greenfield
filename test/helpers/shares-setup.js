"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sharesInitial = exports.PROJECT = exports.PHASE = void 0;
/**
 * EVERY-LINKED-1: a company with books, whose customer bills are paid and
 * credited, that also agrees projects in phases with a deposit for each. All
 * of it is design data, drafted as the Builder's forms draft it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const line_account_design_js_1 = require("./line-account-design.js");
Object.defineProperty(exports, "PHASE", { enumerable: true, get: function () { return line_account_design_js_1.PHASE; } });
Object.defineProperty(exports, "PROJECT", { enumerable: true, get: function () { return line_account_design_js_1.PROJECT; } });
const staff_credit_lines_js_1 = require("./staff-credit-lines.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const billing = {
    name: 'Projects bill their phases in shares',
    draft: (authored) => {
        const all = (0, index_js_1.shareBillingTargets)(authored);
        const offers = all.filter((t) => t.source === (0, three_in_one_setup_js_1.entity)(line_account_design_js_1.PROJECT) &&
            t.document === (0, three_in_one_setup_js_1.entity)(staff_held_money_js_1.BILL) &&
            t.amount === (0, three_in_one_setup_js_1.field)(`${line_account_design_js_1.PHASE}_agreed`) &&
            t.share?.deposit === (0, three_in_one_setup_js_1.field)(`${line_account_design_js_1.PHASE}_deposit`));
        strict_1.default.equal(offers.length, 1, 'no offer to bill the phases in shares');
        return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill phases')
            .member;
    },
};
/** Its design: the customer bill, the payment and the credit of bill lines. */
const sharesInitial = (more = []) => (0, staff_credit_lines_js_1.billInitialWith)({ after: [line_account_design_js_1.projects, billing, ...more] }, 'payment', 'lineCredit');
exports.sharesInitial = sharesInitial;
