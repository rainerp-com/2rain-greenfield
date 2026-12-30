"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
// OWNER-JOURNEYS-4 (OWNER-JOURNEYS-3 review B1): the scoreboard is exact in
// both directions, including a name that is no longer on the debt list.
(0, node_test_1.default)('assertDebts refuses an expected name that is not on the debt list', () => {
    const ledger = new from_blank_debts_js_1.DebtLedger();
    ledger.record('operatorInstallsTenantWithCompany');
    (0, from_blank_debts_js_1.assertDebts)(ledger, ['operatorInstallsTenantWithCompany']);
    strict_1.default.throws(() => (0, from_blank_debts_js_1.assertDebts)(ledger, [
        'operatorInstallsTenantWithCompany',
        // A retired debt, as a journey run without type-checking could list it.
        'serviceSendsOwnerCommand',
    ]), /expected a debt that is not on the list/u);
    strict_1.default.throws(() => (0, from_blank_debts_js_1.assertDebts)(ledger, [
        'operatorInstallsTenantWithCompany',
        'operatorInvitesFirstOwner',
    ]), /a different set of operator or service steps/u);
    strict_1.default.throws(() => ledger.record('serviceSendsOwnerCommand'), /a retired from-blank shortcut was used: serviceSendsOwnerCommand/u);
});
// OWNER-JOURNEYS-4 (review H3, ruling 3): a debt used more or fewer times
// than the journey states fails; four designs posted is four, not "some".
(0, node_test_1.default)('assertDebts with counts refuses a debt used a different number of times', () => {
    const ledger = new from_blank_debts_js_1.DebtLedger();
    for (let design = 0; design < 4; design++)
        ledger.record('designsPostedNotClicked');
    ledger.record('reviewerIdReadFromStorage');
    (0, from_blank_debts_js_1.assertDebts)(ledger, {
        designsPostedNotClicked: 4,
        reviewerIdReadFromStorage: 1,
    });
    strict_1.default.throws(() => (0, from_blank_debts_js_1.assertDebts)(ledger, {
        designsPostedNotClicked: 3,
        reviewerIdReadFromStorage: 1,
    }), /a debt a different number of times/u);
    strict_1.default.throws(() => (0, from_blank_debts_js_1.assertDebts)(ledger, { designsPostedNotClicked: 4 }), /a different set of operator or service steps/u);
    strict_1.default.throws(() => (0, from_blank_debts_js_1.assertDebts)(ledger, {
        designsPostedNotClicked: 4,
        reviewerIdReadFromStorage: 1,
        serviceSendsOwnerCommand: 1,
    }), /expected a debt that is not on the list/u);
});
