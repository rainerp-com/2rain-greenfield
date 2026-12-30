"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// COST-OBJECT-SOURCES-2, part B: the review follow-ups of
// COST-OBJECT-SOURCES-1. An owner adds "Record part costs" to lines that
// already take stock with cost (L5), in Customize or through the drafter (one
// shared choice); the panel's coverage sentence says only what is true (L1,
// L2); a take whose record can no longer carry its cost is refused in plain
// words (M1).
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/apply/line-stock.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const rows = (a, key) => (a[key] ?? []);
const PARTS = { noun: 'parts' };
const costObject = {
    kind: 'declareJournalCostObject',
    entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
    scope: 'line',
    relationId: (0, line_stock_fixture_js_1.rel)('journal_repair_order'),
    operationId: `${line_stock_fixture_js_1.NS}:operation.bookkeeping_draft_post`,
};
const withCost = (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { costing: 'withCost' });
const addLink = (0, line_stock_fixture_js_1.lineStockMember)(PARTS, {
    costing: 'withCost',
    costObjectLink: 'record',
});
const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
function applied(chain) {
    const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const block = (a, operationId) => rows(a, 'operations').find((o) => o.operationId === operationId)
    ?.documentPosting;
(0, node_test_1.default)('existing lines that take stock with cost gain the link, and nothing else changes', () => {
    const before = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost]);
    const after = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost, addLink]);
    const issue = block(after, ids.issueOperationId);
    strict_1.default.equal(issue.costObjectLink, issue.roles.costObject);
    strict_1.default.equal((0, document_posting_js_1.declaresStockCostObject)(after), true);
    // The same release as declaring the link at once.
    strict_1.default.deepEqual(after, applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, addLink]));
    // Only the issue binding differs from before.
    const strip = (a) => {
        const copy = structuredClone(a);
        delete block(copy, ids.issueOperationId).costObjectLink;
        return copy;
    };
    strict_1.default.deepEqual(strip(after), before);
});
(0, node_test_1.default)('the edit refuses anything but adding the link', () => {
    const sentence = line_stock_js_1.LINE_STOCK_SENTENCES.costObjectLink('Repair order');
    const refused = (chain) => {
        const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)(chain);
        strict_1.default.equal(result.status, 'refused', 'an edit changed more than the link: ' + JSON.stringify(result));
        return result.message;
    };
    // Lines that take stock quantity only cannot gain the link by it.
    strict_1.default.equal(refused([(0, line_stock_fixture_js_1.hostChange)(), costObject, (0, line_stock_fixture_js_1.lineStockMember)(PARTS), addLink]), sentence);
    // A record type that is not a cost object.
    strict_1.default.equal(refused([(0, line_stock_fixture_js_1.hostChange)(), withCost, addLink]), sentence);
    // Already linked.
    strict_1.default.equal(refused([(0, line_stock_fixture_js_1.hostChange)(), costObject, addLink, addLink]), line_stock_js_1.LINE_STOCK_SENTENCES.duplicate);
    // Without the link, or with another choice changed, it is a second
    // declaration of the same lines and stays refused as before.
    for (const other of [
        withCost,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'spares' }, {
            costing: 'withCost',
            costObjectLink: 'record',
        }),
    ])
        strict_1.default.match(refused([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost, other]), /already|one block|exists/iu);
});
(0, node_test_1.default)('review C2 and L2: the edit refuses a member that also asks for anything else, one field at a time', () => {
    const link = { costing: 'withCost', costObjectLink: 'record' };
    const asks = {
        'a hold': { hold: { on: [`${line_stock_fixture_js_1.NS}:operation.custom_repair_order_start`] } },
        'a take step': {
            take: { when: 'button', inStates: [`${line_stock_fixture_js_1.NS}:state.custom_open`] },
        },
        'an approval exception': { beforeApproval: { take: [] } },
        'a return panel': { returnPanel: true },
        'settle moves': { settledOn: [`${line_stock_fixture_js_1.NS}:operation.custom_done`] },
        'put-back moves': { putBackOn: [`${line_stock_fixture_js_1.NS}:operation.custom_done`] },
        'another item': { item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_other') },
        'another quantity': { quantity: `${line_stock_fixture_js_1.NS}:field.custom_other_qty` },
        'a unit': { unit: `${line_stock_fixture_js_1.NS}:field.custom_repair_order_lines_unit` },
        'a per-slip limit': { limitPerSlip: `${line_stock_fixture_js_1.NS}:field.custom_limit` },
        'another location': {
            location: { on: 'line', link: (0, line_stock_fixture_js_1.rel)('repair_order_lines_take_from') },
        },
    };
    for (const [what, extra] of Object.entries(asks)) {
        const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)([
            (0, line_stock_fixture_js_1.hostChange)(),
            costObject,
            withCost,
            (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { ...link, ...extra }),
        ]);
        strict_1.default.notEqual(result.status, 'applied', `an edit asking for ${what} was applied with it ignored`);
    }
});
(0, node_test_1.default)('the form and the drafter offer the edit from one catalog', () => {
    const marked = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost]);
    const target = (0, index_js_1.lineStockTargets)(marked).find((t) => t.recordType === (0, line_stock_fixture_js_1.ent)('repair_order'));
    strict_1.default.ok(target, 'the existing lines were not offered');
    strict_1.default.equal(target.adds, 'costObjectLink');
    strict_1.default.deepEqual(target.costings, ['withCost']);
    strict_1.default.equal(target.items.length, 1);
    strict_1.default.match((0, index_js_1.lineStockSentence)(target), /from now on/u);
    const choice = {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: target.items[0].id,
        quantity: target.quantities[0].id,
        location: { on: target.locations[0].on, link: target.locations[0].id },
        costing: 'withCost',
        costObjectLink: 'record',
    };
    const member = (0, index_js_1.draftLineStock)([target], choice);
    strict_1.default.equal((0, line_stock_fixture_js_1.applyChainWithArrivals)([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost, member]).status, 'applied');
    const without = { ...choice };
    delete without.costObjectLink;
    strict_1.default.throws(() => (0, index_js_1.draftLineStock)([target], without), /the only change left is to record part costs/u);
    // Review C2: the drafter refuses the same extra asks, never drops them.
    for (const extra of [
        { hold: { on: ['x'] } },
        { takeIn: ['x'] },
        { beforeApproval: { take: ['x'] } },
    ])
        strict_1.default.throws(() => (0, index_js_1.draftLineStock)([target], { ...choice, ...extra }), /the only change left is to record part costs/u, JSON.stringify(extra));
    // Not offered once linked, without cost, or off a cost object. The one other
    // thing recorded lines may still gain is part returns (RETURN-PART-2).
    for (const chain of [
        [(0, line_stock_fixture_js_1.hostChange)(), costObject, addLink],
        [(0, line_stock_fixture_js_1.hostChange)(), costObject, (0, line_stock_fixture_js_1.lineStockMember)(PARTS)],
        [(0, line_stock_fixture_js_1.hostChange)(), withCost],
    ])
        strict_1.default.equal((0, index_js_1.lineStockTargets)(applied(chain)).some((t) => t.recordType === (0, line_stock_fixture_js_1.ent)('repair_order') && t.adds !== 'partReturns'), false, JSON.stringify(chain.at(-1)));
});
(0, node_test_1.default)('the approval says the link applies from now on', () => {
    const from = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost]);
    const to = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost, addLink]);
    const text = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: from,
        to: to,
        storage: [],
    }).lines.join('\n');
    strict_1.default.match(text, /From now on.*records its cost of sales on its "Repair order".*Slips confirmed before this change keep the posting they had/u);
});
(0, node_test_1.default)('the edited release compiles', async () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), costObject, withCost, addLink];
    const ok = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.baseWithArrivals)(),
        chain: chain.map(line_stock_fixture_js_1.parse).map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(ok.status, 'compiled', JSON.stringify(ok.status === 'compiled' ? '' : ok).slice(0, 1500));
});
(0, node_test_1.default)('the coverage sentence lists parts as missing only when some are', () => {
    // A zero-value take, or a link with nothing taken yet: nothing left out.
    strict_1.default.equal((0, costing_js_1.profitabilityCoverage)(['journal'], 0), 'Margin counts manual journals only. Not in it: invoices, bills and time recorded for this record (time is not posted to the ledger).');
    strict_1.default.equal((0, costing_js_1.profitabilityCoverage)(['journal', 'document', 'stock'], 2), 'Margin counts journals, the invoice or bill lines that name this record and the cost of parts taken from stock for it. Not in it: parts taken from stock and time recorded for this record (time is not posted to the ledger). 2 part lines taken from stock for this record have no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.');
    // A server before 0200 keeps the old wording.
    strict_1.default.match((0, costing_js_1.profitabilityCoverage)(['journal']), /parts taken from stock/u);
    strict_1.default.match((0, costing_js_1.profitabilityCoverage)(['stock'], 0, 1), /A put back is waiting to post; the parts' cost still counts here until it posts\.$/u);
    strict_1.default.match((0, costing_js_1.profitabilityCoverage)(['stock'], 0, 2), /2 put backs are waiting to post; the parts' cost still counts here until they post\.$/u);
});
(0, node_test_1.default)('a take whose record cannot carry its cost is refused in plain words', () => {
    const translated = (0, inventory_posting_service_js_1.translateInventoryPostingError)({
        code: 'P0001',
        message: 'ledger.costObjectUnavailable',
    });
    strict_1.default.ok(translated instanceof inventory_posting_service_js_1.InventoryPostingError);
    strict_1.default.equal(translated.code, 'INVENTORY_STOCK_ACCOUNTING_REFUSED');
    strict_1.default.match(translated.message, /archived.*Restore the record or ask for access to it.*never posted without its record/u);
});
