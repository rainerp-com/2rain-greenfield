"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1 (BATCH-283-NOTES 32): what a report change writes is stored
 * when it is drafted. Every publish applies all recorded changes again and
 * compares the release, so a source of ours that is renamed, gets a column,
 * loses one or goes may not change a byte of what a company has, or stop it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_source_report_js_1 = require("../../apps/web/src/customize-source-report.js");
const source_report_js_1 = require("../../apps/web/src/source-report.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const source_report_body_js_1 = require("../../packages/canonical-model/src/source-report-body.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const declare_monthly_books_js_1 = require("../../packages/customization/src/change-kinds/declare-monthly-books.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const BROOK = 'invented.brook';
const LEVELS = `${BROOK}:source.levels`;
const LIST = 'northstar.app:surface.item_stock_list';
const first = {
    sourceId: LEVELS,
    label: 'Levels of the brook',
    row: 'one reading',
    columns: [
        {
            columnId: `${BROOK}:column.place`,
            label: 'Where',
            value: { kind: 'text' },
        },
        {
            columnId: `${BROOK}:column.height`,
            label: 'Height',
            value: { kind: 'quantity', unit: 'cm' },
            adds: true,
        },
    ],
    parts: [
        {
            partId: `${BROOK}:part.all`,
            label: 'Brook',
            rests: {
                queryIds: ['northstar.app:query.location_list'],
                fieldIds: [],
            },
        },
    ],
    order: [],
    companies: 'one',
    speaksOf: 'now',
    limits: { rows: 100 },
};
let there = [first];
(0, engine_sources_js_1.registerEngineSourceProvider)({ provider: BROOK, sources: () => there });
void (0, node_test_1.default)('a source of ours that changes or goes stops nothing and changes no byte', () => {
    const report = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_designs_js_1.baseAuthored)(), LIST, { reads: LEVELS }, {
        label: 'High water',
        rows: 'by',
        'by0.column': `${BROOK}:column.place`,
        'figure0.column': `${BROOK}:column.height`,
    });
    const choices = report.body.engine;
    const opened = () => (0, source_report_body_js_1.openedSourceReport)((0, engine_sources_js_1.engineSourceIndex)((0, monthly_books_designs_js_1.baseAuthored)()), choices);
    const stored = (0, company_rule_fixture_js_1.releaseDigests)((0, source_report_designs_js_1.servedWith)(report));
    strict_1.default.ok(opened());
    const [place, height] = first.columns;
    for (const [what, sources, opens] of [
        [
            'other names, and one column more',
            [
                {
                    ...first,
                    label: 'Water',
                    row: 'a look at the brook',
                    columns: [
                        { ...place, label: 'At' },
                        { ...height, label: 'How high' },
                        { ...place, columnId: `${BROOK}:column.who`, label: 'Who looked' },
                    ],
                },
            ],
            true,
        ],
        ['a column gone', [{ ...first, columns: [height] }], false],
        ['the source gone', [], false],
    ]) {
        there = sources;
        strict_1.default.deepEqual((0, company_rule_fixture_js_1.releaseDigests)((0, source_report_designs_js_1.servedWith)(report)), stored, what);
        strict_1.default.equal(opened() !== null, opens, what);
    }
    // Its page says so in words, and it can still be taken off.
    const page = (0, source_report_js_1.sourceReportHtml)({ label: 'High water', revision: report }, null, new URL('http://localhost/'), 'Mill', { kind: 'gone' }, true);
    strict_1.default.match(page, /What this report reads is not there any more/u);
    const targets = (0, index_js_1.sourceReportTargets)((0, monthly_books_designs_js_1.booksAuthored)([report]));
    const host = targets.hosts.find((h) => h.source.listSurfaceId === LIST);
    strict_1.default.equal(host.reports.length, 1);
    const off = (0, customize_source_report_js_1.sourceReportSubmission)(targets, {
        ...(0, source_report_designs_js_1.sentForm)((0, customize_source_report_js_1.goneSourceReportForm)(host, host.reports[0])),
        status: 'retired',
    });
    strict_1.default.equal(off.status, 'retired');
    (0, source_report_designs_js_1.servedWith)(report, off);
    // Nobody drafts a new one on what is not there.
    strict_1.default.equal((0, source_report_body_js_1.resolveSourceReport)(targets.sources, host.source, choices), 'What this report reads is not offered here.');
    there = [first];
    strict_1.default.ok(opened(), 'its figures come back with its source');
});
void (0, node_test_1.default)('a design with the earlier cash flow page keeps it, shows nothing by it, and may take it off', () => {
    const part = (show) => ({
        kind: 'declareMonthlyBooks',
        part: 'cashFlow',
        entity: 'northstar.app:entity.legal_entity',
        show,
    });
    const had = (0, monthly_books_designs_js_1.booksAuthored)([part(true)]);
    strict_1.default.deepEqual(had.monthlyBooks, [
        { part: 'cashFlow', entityId: 'northstar.app:entity.legal_entity' },
    ]);
    (0, source_report_designs_js_1.servedWith)(part(true));
    const offered = (definition) => (0, declare_monthly_books_js_1.monthlyBooksOffers)(definition)
        .filter((one) => one.part === 'cashFlow')
        .map((one) => one.shown);
    strict_1.default.deepEqual(offered((0, monthly_books_designs_js_1.baseAuthored)()), [], 'offered to a new company');
    strict_1.default.deepEqual(offered(had), [true]);
    strict_1.default.deepEqual(offered((0, monthly_books_designs_js_1.booksAuthored)([part(true), part(false)])), []);
});
