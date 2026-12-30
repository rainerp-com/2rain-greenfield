"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const stock_difference_js_1 = require("../../apps/web/src/stock-difference.js");
const stock_difference_js_2 = require("../../packages/canonical-model/src/stock-difference.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const stock_difference_js_3 = require("../../packages/postgres-provider/src/stock-difference.js");
const last_function_text_js_1 = require("../helpers/last-function-text.js");
const LINE = '00000000-0000-4000-8000-000000000001';
const document = {
    company: '00000000-0000-4000-8000-0000000000c0',
    effect: 'count',
    entityId: 'northstar.app:entity.stock_count',
    effectiveAt: null,
    reversal: false,
    opening: false,
    lines: [
        {
            id: LINE,
            number: '1',
            itemId: LINE,
            locationId: LINE,
            unitId: 'EA',
            quantity: '-1',
            trackingNumber: null,
        },
    ],
};
/** A company in the books, or not, and everything else the database answers empty. */
const context = (books) => {
    const asked = [];
    const client = {
        query: async (query) => {
            const sql = typeof query === 'string' ? query : query.text;
            asked.push(sql);
            if (books && sql.includes('stock_check_document'))
                throw new Error('stockAccounting.valuedRefused');
            const role = sql.startsWith('SET LOCAL ROLE')
                ? 'north_star_module_runtime'
                : 'north_star_runtime';
            const answer = {
                rows: [
                    {
                        role,
                        current_role: role,
                        session_role: 'north_star_runtime',
                        can_login: true,
                    },
                ],
                rowCount: 1,
            };
            return /^(?:SET LOCAL|RESET) ROLE[^;]*;/u.test(sql)
                ? [answer, answer]
                : answer;
        },
        on: () => client,
        removeListener: () => client,
        release: () => undefined,
    };
    return {
        asked,
        context: {
            pool: { connect: async () => client },
            currentInstant: () => '2026-12-24T00:00:00.000Z',
        },
    };
};
const entered = new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
    tenantId: LINE,
    environmentId: LINE,
    principalId: LINE,
})).enter({});
const request = async (input = {}) => ({
    input,
    view: { release: { releaseId: LINE }, pointer: { fence: '1' } },
    definition: { operationId: 'northstar.app:operation.stock_count_post' },
    context: await entered,
});
const preview = async (at) => (0, stock_difference_js_3.previewDifference)(at.context, await request(), document, async () => 'Part', async () => 'an order', (error) => error);
(0, node_test_1.default)('a company without stock in its books meets nothing of this', async () => {
    const at = context(false);
    strict_1.default.equal(await preview(at), null);
    strict_1.default.equal(await (0, stock_difference_js_3.differenceApproval)(at.context, await request(), document), undefined);
    await strict_1.default.rejects((0, stock_difference_js_3.differenceApproval)(at.context, await request({ stockDifference: { digest: 'a'.repeat(64) } }), document), /books no stock differences/u);
    strict_1.default.ok(!at.asked.some((sql) => sql.includes('stock_difference_preview')));
});
(0, node_test_1.default)('every refusal the database raises about a difference has its sentence', () => {
    const migration = (0, last_function_text_js_1.allMigrations)();
    const raised = new Set([...migration.matchAll(/'(stockDifference\.[A-Za-z]+)/gu)].map(([, code]) => code));
    // How a preview hands its figures over before it is rolled back: no refusal.
    raised.delete('stockDifference.previewed');
    strict_1.default.ok(raised.size > 5);
    for (const code of raised) {
        const said = (0, stock_difference_js_3.stockDifferenceSentence)(code === 'stockDifference.closed'
            ? 'stockDifference.closed: 2026-11-30 2026-11-30'
            : code === 'stockDifference.otherCurrency'
                ? 'stockDifference.otherCurrency: CAD'
                : code);
        strict_1.default.ok(said, code + ' reaches the page as a code');
        strict_1.default.doesNotMatch(said, /stockDifference/u);
    }
    strict_1.default.equal((0, stock_difference_js_3.stockDifferenceSentence)('somethingElse'), null);
});
(0, node_test_1.default)('a typed cost is a plain number and a currency; anything else is not carried', () => {
    const cost = (unitCost, currency = 'CAD') => (0, stock_difference_js_2.parseStockDifferenceInput)({
        foundCosts: { [LINE]: { unitCost, currency } },
    });
    strict_1.default.ok(cost('3.25'));
    strict_1.default.ok(cost('0'));
    for (const wrong of ['-1', '1e3', '3,25', '1.1234567', '', 'NaN'])
        strict_1.default.equal(cost(wrong), null, wrong);
    strict_1.default.equal(cost('1', 'cad'), null);
    strict_1.default.equal((0, stock_difference_js_2.parseStockDifferenceInput)({ amount: '1' }), null);
    strict_1.default.deepEqual((0, stock_difference_js_2.parseStockDifferenceInput)(undefined), {});
});
(0, node_test_1.default)('the boxes for costs are the page’s own and only its own', async () => {
    strict_1.default.deepEqual((0, stock_difference_js_1.foundCostAnswers)({ ['found-cost.' + LINE]: '3', reason: 'x' }), {
        [LINE]: '3',
    });
    const action = (inputs) => ({ inputs, steps: [{}, {}] });
    strict_1.default.equal((0, stock_difference_js_1.asksOnlyFoundCosts)(action([{ inputId: 'reason' }])), false);
    let asked = 0;
    const gateway = {
        previewTaskStep: async () => {
            asked += 1;
            return null;
        },
    };
    for (const other of [action([]), action([{ inputId: 'reason' }])])
        strict_1.default.equal(await (0, stock_difference_js_1.offerFoundCosts)({}, gateway, other, LINE, {
            recordId: LINE,
            revision: 1,
        }), null);
    strict_1.default.equal(asked, 0, 'an action of another kind asked the stock engine');
});
