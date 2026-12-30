"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// COST-OBJECT-SOURCES-1: an owner marks a record type as a cost object and
// lets its lines take stock with cost; in Customize or through the drafter
// (one shared choice), the take records its cost of sales on the record. The
// compiled release requires the reader rung that carries the record onto the
// cost line, and the compiler refuses the link on anything but the issue's
// own record.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/apply/line-stock.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const rows = (a, key) => (a[key] ?? []);
const PARTS = { noun: 'parts' };
const costObject = {
    kind: 'declareJournalCostObject',
    entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
    scope: 'line',
    relationId: (0, line_stock_fixture_js_1.rel)('journal_repair_order'),
    operationId: `${line_stock_fixture_js_1.NS}:operation.bookkeeping_draft_post`,
};
const recorded = (0, line_stock_fixture_js_1.lineStockMember)(PARTS, {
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
(0, node_test_1.default)('the take names its own record as the cost line’s record, and needs its rung', () => {
    const to = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, recorded]);
    const issue = block(to, ids.issueOperationId);
    strict_1.default.equal(issue.costing, 'movingAverage');
    strict_1.default.equal(issue.costObjectLink, issue.roles.costObject, 'the issue named another link than its own record');
    strict_1.default.equal('costObjectLink' in block(to, ids.returnOperationId), false, 'a return mirrors its issue; it declares nothing of its own');
    strict_1.default.equal((0, document_posting_js_1.declaresStockCostObject)(to), true);
    strict_1.default.equal((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(to))[0], document_posting_js_1.STOCK_COST_OBJECT_OPERATION_READER, 'a runtime that drops the record could serve this release');
    // Without the choice the take is as before.
    const plain = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        costObject,
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { costing: 'withCost' }),
    ]);
    strict_1.default.equal('costObjectLink' in block(plain, ids.issueOperationId), false);
    strict_1.default.equal((0, document_posting_js_1.declaresStockCostObject)(plain), false);
});
(0, node_test_1.default)('the choice needs cost and a cost-object record type', () => {
    const sentence = line_stock_js_1.LINE_STOCK_SENTENCES.costObjectLink('Repair order');
    for (const chain of [
        [(0, line_stock_fixture_js_1.hostChange)(), recorded],
        [
            (0, line_stock_fixture_js_1.hostChange)(),
            costObject,
            (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { costObjectLink: 'record' }),
        ],
    ]) {
        const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)(chain);
        strict_1.default.ok(result.status === 'refused' && result.message === sentence, JSON.stringify(result.status === 'applied' ? 'applied' : result));
    }
});
(0, node_test_1.default)('the approval says where the part cost goes', () => {
    const from = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject]);
    const to = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, recorded]);
    const added = (key, idKey, constructKind) => rows(to, key)
        .filter((r) => !rows(from, key).some((o) => o[idKey] === r[idKey]))
        .map((r) => ({
        changeKind: 'added',
        constructKind,
        subjectId: String(r[idKey]),
    }));
    const text = (0, index_js_1.renderReleaseDiff)({
        diff: {
            changes: [
                ...added('entities', 'entityId', 'entityDefinition'),
                ...added('operations', 'operationId', 'operationDefinition'),
            ],
        },
        from: from,
        to: to,
        storage: [],
    }).lines.join('\n');
    strict_1.default.match(text, /records its cost of sales on its "Repair order".*reverses the cost on the same Repair order/u);
});
// STOCK-BOOKS-CARRY-2 (ruling O2): recording part costs in profit changes what
// the journal says, so the accounts are confirmed again, for both actions.
(0, node_test_1.default)('the approval says that recording part costs asks for the accounts again', () => {
    const plain = (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { costing: 'withCost' });
    const from = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, plain]);
    const render = (to) => (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: from,
        to: to,
        storage: [],
    }).lines.filter((line) => /it stops when this goes live/u.test(line));
    strict_1.default.deepEqual(render(from), []);
    const said = render(applied([(0, line_stock_fixture_js_1.hostChange)(), costObject, plain, recorded]));
    strict_1.default.equal(said.length, 2, said.join('\n'));
    for (const line of said)
        strict_1.default.match(line, /^Where a company has stock accounting switched on for “[^”]+” on “[^”]+”, it stops when this goes live, until the accounts are confirmed again\.$/u);
});
(0, node_test_1.default)('the drafter offers the choice only where the builder does', () => {
    const marked = applied([(0, line_stock_fixture_js_1.hostChange)(), costObject]);
    const target = (0, index_js_1.lineStockTargets)(marked).find((t) => t.recordType === (0, line_stock_fixture_js_1.ent)('repair_order'));
    strict_1.default.ok(target?.recordsCost, 'a cost-object record type was not offered');
    const choice = {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: target.items[0].id,
        quantity: target.quantities[0].id,
        location: {
            on: target.locations[0].on,
            link: target.locations[0].id,
        },
        costing: 'withCost',
        costObjectLink: 'record',
    };
    const member = (0, index_js_1.draftLineStock)([target], choice);
    strict_1.default.equal(member.costObjectLink, 'record');
    strict_1.default.equal((0, line_stock_fixture_js_1.applyChainWithArrivals)([(0, line_stock_fixture_js_1.hostChange)(), costObject, member]).status, 'applied');
    strict_1.default.throws(() => (0, index_js_1.draftLineStock)([target], { ...choice, costing: 'quantityOnly' }), /only when it is a cost object and stock is taken with cost/u);
    const unmarked = (0, index_js_1.lineStockTargets)(applied([(0, line_stock_fixture_js_1.hostChange)()])).find((t) => t.recordType === (0, line_stock_fixture_js_1.ent)('repair_order'));
    strict_1.default.ok(unmarked && !unmarked.recordsCost);
    strict_1.default.throws(() => (0, index_js_1.draftLineStock)([unmarked], choice), /only when it is a cost object/u);
});
(0, node_test_1.default)('the take compiles; the compiler refuses a link that is not the issue’s own record', async () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), costObject, recorded];
    const ok = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.baseWithArrivals)(),
        chain: chain.map(line_stock_fixture_js_1.parse).map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(ok.status, 'compiled', JSON.stringify(ok.status === 'compiled' ? '' : ok).slice(0, 1500));
    // As data, past Customize: another link, or a quantity-only take.
    const to = applied(chain);
    const bindings = (0, index_js_2.customPermissionBindings)(to);
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(to, bindings).status, 'compiled');
    for (const forge of [
        (b) => {
            b.costObjectLink = b.roles.item;
        },
        // Another link to the same cost-object type (the journal's): only the
        // own-record rule refuses it.
        (b) => {
            b.costObjectLink = (0, line_stock_fixture_js_1.rel)('journal_repair_order');
        },
        (b) => {
            b.costing = 'quantityOnly';
        },
    ]) {
        const forged = structuredClone(to);
        const issue = block(forged, ids.issueOperationId);
        forge(issue);
        if (issue.costing === 'quantityOnly')
            block(forged, ids.returnOperationId).costing = 'quantityOnly';
        const result = (0, line_totals_fixture_js_1.compileRental)(forged, bindings);
        strict_1.default.equal(result.status, 'failed');
        strict_1.default.match(JSON.stringify(result.status === 'failed' && result.diagnostics), /costObjectLink/u);
    }
});
(0, node_test_1.default)('the panel says what its margin counts and what it leaves out', () => {
    strict_1.default.equal((0, costing_js_1.profitabilityCoverage)(['journal']), 'Margin counts manual journals only. Not in it: invoices, bills, parts taken from stock and time recorded for this record (time is not posted to the ledger).');
    strict_1.default.equal((0, costing_js_1.profitabilityCoverage)(['journal', 'document', 'stock'], 2), 'Margin counts journals, the invoice or bill lines that name this record and the cost of parts taken from stock for it. Not in it: parts taken from stock and time recorded for this record (time is not posted to the ledger). 2 part lines taken from stock for this record have no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.');
});
