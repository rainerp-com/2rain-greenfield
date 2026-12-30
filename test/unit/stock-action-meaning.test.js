"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STOCK-BOOKS-CARRY-2: the reviewer reads, before approval, that an enabled
 * stock action stops, exactly for the changes the go-live switch stops it for
 * (the same cases run in `test/postgres/stock-routes-carry.test.ts`).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const stock_action_meaning_js_1 = require("../../packages/customization/src/stock-action-meaning.js");
const stock_setup_review_js_1 = require("../../packages/postgres-provider/src/stock-setup-review.js");
const stock_action_cases_js_1 = require("../helpers/stock-action-cases.js");
(0, node_test_1.default)('the review says a stock action stops exactly when its meaning changes', () => {
    const definitions = (0, stock_action_cases_js_1.stockActionDefinitions)();
    for (const { name, app, operation, stays, change } of stock_action_cases_js_1.STOCK_ACTION_CASES) {
        const from = definitions[app];
        const to = structuredClone(from);
        change(to);
        const was = (0, stock_action_meaning_js_1.stockActionMeaning)(from, operation);
        strict_1.default.ok(was, name + ': the action is not a stock action');
        const next = (0, stock_action_meaning_js_1.stockActionMeaning)(to, operation);
        strict_1.default.equal(next === was, stays, name);
        const action = to.operations.find((o) => o.operationId === operation);
        const said = (0, stock_action_meaning_js_1.stockActionStopSentences)(from, to).filter((s) => s.startsWith(`Where a company has stock accounting switched on for “${String(action.label)}” on `));
        // Nobody can press a removed action, so nothing is said about it.
        if (stays || action.lifecycle === 'retired')
            strict_1.default.deepEqual(said, [], name);
        else {
            strict_1.default.equal(said.length >= 1, true, name);
            strict_1.default.match(said[0], /, it stops when this goes live, until the accounts are confirmed again\.$/u);
        }
    }
});
(0, node_test_1.default)('the company task offers the actions that still need confirming first', () => {
    const actions = ['Issue', 'Receive', 'Return'].map((label) => ({
        operationId: label.toLowerCase(),
        label,
    }));
    const names = (enabledOperationIds) => (0, stock_setup_review_js_1.needingSetupFirst)(actions, {
        kind: 'facts',
        facts: {
            companyId: 'c',
            releaseId: 'r',
            enrolment: null,
            costOfSalesAccountId: null,
            enabledOperationIds,
            accounts: [],
            currencies: [],
        },
    }).map((a) => a.label);
    strict_1.default.deepEqual(names([]), ['Issue', 'Receive', 'Return']);
    strict_1.default.deepEqual(names(['issue', 'return']), ['Receive', 'Issue', 'Return']);
    strict_1.default.deepEqual((0, stock_setup_review_js_1.needingSetupFirst)(actions, {
        kind: 'unavailable',
        reason: 'restricted',
        nextConnection: '',
    }), actions);
});
