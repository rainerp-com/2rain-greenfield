"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1, without a database: whoever is kept to their own records is
 * told nothing by a report over the books, the stock or a company's records.
 * Their readers add up every record of the company, so every list a source or a
 * column rests on has to be the person's whole.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
require("../../packages/canonical-model/src/index.js");
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const record_sources_js_1 = require("../../packages/canonical-model/src/record-sources.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
void (0, node_test_1.default)('every list a source rests on is asked whole', () => {
    const sources = (0, engine_sources_js_1.engineSourceIndex)((0, monthly_books_designs_js_1.baseAuthored)());
    const seen = new Set();
    for (const { sourceId } of sources.names) {
        const source = sources.of(sourceId);
        if (!source)
            continue;
        seen.add(source.provider);
        const rests = [
            ...source.parts.map((part) => part.rests),
            ...source.columns.flatMap((column) => column.rests ?? []),
        ];
        strict_1.default.ok(source.parts.length, sourceId);
        for (const { queryIds, wholeQueryIds = [] } of rests)
            strict_1.default.deepEqual([...wholeQueryIds], [...queryIds], `a part of a list is enough for ${sourceId}`);
    }
    strict_1.default.deepEqual([...seen].sort(), [
        'northstar.bank',
        'northstar.ledger',
        'northstar.records',
        'northstar.stock',
        'northstar.stockworth',
        'northstar.unposted',
    ]);
});
void (0, node_test_1.default)('a field two links away asks every list on the way', () => {
    const sources = (0, engine_sources_js_1.engineSourceIndex)((0, monthly_books_designs_js_1.baseAuthored)());
    let far = 0;
    for (const { sourceId } of sources.names)
        for (const { columnId, rests } of sources.of(sourceId).columns) {
            if (!sources.ofCompany(sourceId))
                continue;
            const { via } = (0, record_sources_js_1.recordColumnPath)(columnId);
            if (via.length < 2)
                continue;
            far += 1;
            strict_1.default.ok(rests.queryIds.length >= 2 ||
                // Back at the list the first link leads to.
                new Set(rests.queryIds).size === 1, columnId);
            const first = sources
                .of(sourceId)
                .columns.find((c) => (0, record_sources_js_1.recordColumnPath)(c.columnId).via.length === 1 &&
                (0, record_sources_js_1.recordColumnPath)(c.columnId).via[0] === via[0]);
            if (first)
                strict_1.default.ok(rests.queryIds.includes(first.rests.queryIds[0]), `${columnId} is told without the right to the list it goes by`);
        }
    strict_1.default.ok(far > 0);
});
void (0, node_test_1.default)('what a line came from and its job are told with the right to those lists', () => {
    const { columns } = (0, engine_sources_js_1.engineSourceIndex)((0, monthly_books_designs_js_1.baseAuthored)()).of('northstar.ledger:source.posted_lines');
    const rests = columns.find((c) => c.columnId === books_sources_js_1.BOOKS_COLUMNS.from)?.rests;
    strict_1.default.ok(rests?.queryIds.includes('northstar.app:query.bookkeeping_draft_list'));
});
void (0, node_test_1.default)('an amount goes with its currency, a quantity with its unit', () => {
    const column = (name) => `invented.till:column.${name}`;
    const kept = (0, engine_sources_js_1.keptWithTheirUnits)([
        { columnId: column('money'), label: 'M', value: { kind: 'text' } },
        {
            columnId: column('taken'),
            label: 'Taken',
            value: { kind: 'money', currency: { columnId: column('money') } },
        },
        {
            columnId: column('fixed'),
            label: 'In CAD',
            value: { kind: 'money', currency: 'CAD' },
        },
    ], new Set([column('money')]));
    strict_1.default.deepEqual([...kept], [column('money'), column('taken')]);
});
void (0, node_test_1.default)('a field may be hidden from a role beside a report that uses it, whichever came first', () => {
    const list = `${(0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE).replace(':entity.', ':surface.')}_list`;
    const report = (0, source_report_designs_js_1.sourceReportPatch)((0, role_reads_fixture_js_1.shop)().authored, list, { reads: (0, record_sources_js_1.recordSourceId)(list) }, {
        label: 'What the machines cost',
        'by0.column': (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_name`),
        'figure0.column': source_report_js_1.ROWS_COLUMN,
        'keep0.column': role_reads_fixture_js_1.PRICE,
        'keep0.how': 'filled',
    });
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)(report, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE)).said, null);
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), report).said, null);
});
void (0, node_test_1.default)('a change that is applied again asks no engine what it lists today', () => {
    const def = (0, monthly_books_designs_js_1.baseAuthored)();
    let read = 0;
    const counted = new Proxy(def, {
        get: (of, key) => {
            if (key === 'openItems')
                read += 1;
            return Reflect.get(of, key);
        },
    });
    const sources = (0, engine_sources_js_1.engineSourceIndex)(def);
    const host = {
        ...(0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_designs_js_1.baseAuthored)(), 'northstar.app:surface.item_stock_list', {
            ready: 'cash_flow',
        }).body,
    }.source;
    const { choices } = index_js_1.READY_SOURCE_REPORTS.find((r) => r.id === 'cash_flow');
    const patch = (0, report_revision_js_1.draftSourceReport)({
        sources,
        hosts: [{ source: host, label: 'Stock', reports: [] }],
    }, 'northstar.app:surface.item_stock_list', 'Cash', choices);
    read = 0;
    strict_1.default.equal((0, report_revision_js_1.applyReportRevision)(counted, patch, false), null);
    strict_1.default.equal(read, 0, 'the design was walked for the engines');
});
