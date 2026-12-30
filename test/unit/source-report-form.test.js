"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1: a ready-made report is what a person could choose on the
 * form: drawn and sent again unchanged it gives the same choices, and what
 * makes no sense comes back in words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_source_report_js_1 = require("../../apps/web/src/customize-source-report.js");
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const ledger_report_js_1 = require("../../packages/canonical-model/src/ledger-report.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const source_condition_js_1 = require("../../packages/canonical-model/src/source-condition.js");
const source_report_words_js_1 = require("../../packages/canonical-model/src/source-report-words.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const ledger_groups_js_1 = require("../../packages/postgres-provider/src/ledger-groups.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const sources = (0, books_sources_js_1.booksSources)({
    entities: [{ entityId: 'a.b:entity.bill', label: 'Bill' }],
    openItems: [
        {
            entityId: 'a.b:entity.bill',
            counterpartyRelationId: 'a.b:relation.bill_partner',
        },
    ],
    queries: [
        {
            queryId: 'a.b:query.income_statement',
            readModel: {
                binding: ledger_report_js_1.JOURNAL_INQUIRY_BINDING,
                resultFields: { incomeStatement: 'a.b:metric.income' },
            },
        },
        {
            queryId: 'a.b:query.bill_get',
            queryType: 'get',
            tier: 'q0',
            legalEntityScope: { cardinality: 'exactlyOne' },
            sourceEntity: { targetId: 'a.b:entity.bill' },
        },
        {
            queryId: 'a.b:query.partner_list',
            queryType: 'list',
            sourceEntity: { targetId: 'a.b:entity.partner' },
        },
    ],
    costObjects: [{ entityId: 'a.b:entity.site' }],
    relations: [
        {
            relationId: 'a.b:relation.bill_partner',
            targetEntity: { targetId: 'a.b:entity.partner' },
        },
    ],
});
const target = {
    label: 'Journal entries',
    source: { listSurfaceId: 'a.b:surface.journal_list' },
};
const sourceOf = (sourceId) => sources.find((one) => one.sourceId === sourceId);
const lines = sources[0];
const again = (choices, change = {}) => {
    const source = sourceOf(choices.sourceId) ?? lines;
    return (0, customize_source_report_js_1.sourceReportChoices)(source, {
        ...(0, source_report_designs_js_1.sentForm)((0, customize_source_report_js_1.sourceReportEditor)(target, source, { label: 'Any', choices })),
        ...change,
    });
};
void (0, node_test_1.default)('every ready-made report holds together and survives its form', () => {
    strict_1.default.ok(index_js_1.READY_SOURCE_REPORTS.length);
    for (const { id, choices } of index_js_1.READY_SOURCE_REPORTS) {
        const source = sourceOf(choices.sourceId);
        if (!source)
            continue;
        // CASH-BASIS-1: what a source asks of every report is said by the company,
        // so a ready-made one leaves it open and cannot be saved until it is said.
        for (const { options } of source.chooses ?? [{ options: [null] }])
            for (const option of options) {
                if (option === null) {
                    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(choices, sourceOf), null, id);
                    strict_1.default.deepEqual(again(choices), choices, id);
                    continue;
                }
                strict_1.default.equal(choices.chosen, undefined, id);
                strict_1.default.match((0, source_report_js_1.sourceReportProblem)(choices, sourceOf), /^Say first: /u);
                strict_1.default.throws(() => again(choices), /^Error: Say first: /u);
                const said = {
                    ...choices,
                    chosen: [
                        {
                            choiceId: source.chooses[0].choiceId,
                            optionId: option.optionId,
                        },
                    ],
                };
                strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(said, sourceOf), null, id);
                strict_1.default.deepEqual(again(said), said, id);
            }
    }
});
void (0, node_test_1.default)('a list with a name that has a comma, a sum and days survives its form', () => {
    const statement = {
        sourceId: lines.sourceId,
        rows: {
            kind: 'lines',
            against: false,
            lines: [
                {
                    kind: 'sorted',
                    lineId: 'one',
                    label: 'One',
                    when: { where: (0, source_condition_js_1.isOneOf)(books_sources_js_1.BOOKS_COLUMNS.how, ['manual']) },
                },
                {
                    kind: 'sum',
                    lineId: 'all',
                    label: 'All',
                    of: ['one'],
                    turned: true,
                },
            ],
            rest: 'The others',
            onlyFilled: false,
        },
        figures: [{ columnId: books_sources_js_1.BOOKS_COLUMNS.debit, label: 'Debit', show: 'net' }],
        total: 'Everything',
        compare: 'yearBefore',
        csv: false,
    };
    strict_1.default.deepEqual(again(statement), statement);
    // A line is put between two others by its place, and one with a comma in
    // its name can be added up.
    const more = again(statement, {
        'line2.label': 'Rent, heat',
        'line2.place': '1.5',
        'line2.when0.column': books_sources_js_1.BOOKS_COLUMNS.how,
        'line2.when0.answers': 'By hand',
        'line1.adds': 'One, "Rent, heat"',
    });
    strict_1.default.ok(more.rows.kind === 'lines');
    strict_1.default.deepEqual(more.rows.lines.map((line) => line.label), ['One', 'Rent, heat', 'All']);
    strict_1.default.deepEqual(again(more), more);
    // Every way a row can be asked, filled in by hand, stands there again when
    // the report is opened.
    const rows = [
        [books_sources_js_1.BOOKS_COLUMNS.debit, 'moreThan', 'CAD 100.00'],
        [books_sources_js_1.BOOKS_COLUMNS.credit, 'between', 'CAD 1, 20.5'],
        [books_sources_js_1.BOOKS_COLUMNS.day, 'betweenDays', '2027-01-01, 2027-01-31'],
        [books_sources_js_1.BOOKS_COLUMNS.day, 'thisMonth', ''],
        [books_sources_js_1.BOOKS_COLUMNS.day, 'nextDays', '14'],
        [books_sources_js_1.BOOKS_COLUMNS.day, 'dueWithin', '30'],
        [books_sources_js_1.BOOKS_COLUMNS.party, 'is', '"Example, Limited", "Say ""yes"""'],
        [books_sources_js_1.BOOKS_COLUMNS.job, 'empty', ''],
    ];
    const filled = Object.fromEntries(rows.flatMap(([of, how, answers], i) => [
        [`keep${String(i)}.column`, of],
        [`keep${String(i)}.how`, how],
        [`keep${String(i)}.answers`, answers],
    ]));
    for (const match of ['all', 'any']) {
        const asked = again(statement, { ...filled, 'keep.match': match });
        strict_1.default.equal(asked.keep.where.kind, match);
        strict_1.default.deepEqual(again(asked), asked);
        // An amount stands beside the column that names its currency.
        strict_1.default.deepEqual((0, source_report_js_1.boundSourceReport)(lines, asked).keep.currencies, [
            { of: books_sources_js_1.BOOKS_COLUMNS.credit, by: books_sources_js_1.BOOKS_COLUMNS.currency },
            { of: books_sources_js_1.BOOKS_COLUMNS.debit, by: books_sources_js_1.BOOKS_COLUMNS.currency },
        ]);
        strict_1.default.deepEqual((0, source_report_js_1.boundSourceReport)(lines, again((0, source_report_js_1.boundSourceReport)(lines, asked))), (0, source_report_js_1.boundSourceReport)(lines, asked));
    }
    const words = (0, source_report_words_js_1.sourceReportWords)(lines, again(statement, { ...filled, 'keep.match': 'all' })).join(' ');
    strict_1.default.match(words, /Debit is more than CAD 100/u);
    strict_1.default.match(words, /is on or before 30 days from today/u);
    const none = again(statement, {
        'keep0.column': books_sources_js_1.BOOKS_COLUMNS.kind,
        'keep0.how': 'isNot',
        'keep0.answers': 'Cash and bank, Loans',
    });
    strict_1.default.equal(none.keep.where.kind, 'all');
    strict_1.default.deepEqual(again(none), none);
    // One the rows cannot say is shown in words, and stays until a row replaces it.
    const nested = {
        ...statement,
        keep: {
            where: {
                kind: 'any',
                schemaVersion: 'v6',
                terms: [
                    {
                        kind: 'all',
                        schemaVersion: 'v6',
                        terms: [
                            (0, source_condition_js_1.isOneOf)(books_sources_js_1.BOOKS_COLUMNS.how, ['manual']),
                            (0, source_condition_js_1.isOneOf)(books_sources_js_1.BOOKS_COLUMNS.kind, ['cash']),
                            (0, source_condition_js_1.isDueWithin)(books_sources_js_1.BOOKS_COLUMNS.day, 3),
                        ],
                    },
                    (0, source_condition_js_1.isOneOf)(books_sources_js_1.BOOKS_COLUMNS.kind, ['loan']),
                ],
            },
        },
    };
    strict_1.default.match((0, customize_source_report_js_1.sourceReportEditor)(target, lines, { label: 'Any', choices: nested }), /It stays as it is: \(How .*Fill in a row to say something else/u);
    strict_1.default.deepEqual(again(nested), nested);
    const list = {
        sourceId: lines.sourceId,
        rows: {
            kind: 'by',
            columns: [{ columnId: books_sources_js_1.BOOKS_COLUMNS.party, label: 'Who' }, { columnId: books_sources_js_1.BOOKS_COLUMNS.day }],
        },
        figures: [{ columnId: books_sources_js_1.BOOKS_COLUMNS.credit, label: 'Credit', show: 'net' }],
        total: 'Total',
        csv: true,
    };
    strict_1.default.deepEqual(again(list), list);
});
void (0, node_test_1.default)('a column that is gone is named, and one that is there is not', () => {
    const by = (columnId) => ({
        sourceId: lines.sourceId,
        rows: { kind: 'by', columns: [{ columnId, label: 'Whose' }] },
        figures: [{ columnId: source_report_js_1.ROWS_COLUMN, label: 'How many', show: 'net' }],
        csv: false,
    });
    const page = (choices) => (0, customize_source_report_js_1.sourceReportEditor)(target, lines, { label: 'Any', choices });
    strict_1.default.doesNotMatch(page(by(books_sources_js_1.BOOKS_COLUMNS.how)), /Not there any more/u);
    strict_1.default.match(page(by('northstar.ledger:column.gone')), /Not there any more, and left out when you save: Whose\./u);
});
void (0, node_test_1.default)('an answer or a line that is none is said back by its name', () => {
    const [ready] = index_js_1.READY_SOURCE_REPORTS;
    strict_1.default.throws(() => again(ready.choices, { 'keep0.answers': 'Cash and bank, Gold' }), /“Kind of account” has no answer “Gold”/u);
    strict_1.default.throws(() => again(ready.choices, {
        'line10.label': 'All',
        'line10.adds': 'Loans, Gifts',
    }), /“All” adds up “Gifts”, which is no line/u);
    strict_1.default.throws(() => again(ready.choices, { 'line10.label': 'Empty' }), /“Empty”: say what stands in it/u);
});
void (0, node_test_1.default)('the approver reads every line in words', () => {
    const words = (0, source_report_words_js_1.sourceReportWords)(lines, index_js_1.READY_SOURCE_REPORTS[0].choices).join(' ');
    strict_1.default.match(words, /Counts rows where Kind of account is Cash and bank or Undeposited funds\./u);
    strict_1.default.match(words, /Line “Loans”: Kind of account is Loans\./u);
    strict_1.default.match(words, /Nothing is left out\./u);
    strict_1.default.doesNotMatch(words, /undeposited_funds|northstar|columnId/u);
});
void (0, node_test_1.default)('the kinds and groups of accounts are those of the chart', () => {
    const income = ['revenue', 'other_income', 'discounts_given'];
    const classes = {
        income,
        liability: [
            'payable',
            'tax_payable',
            'deferred_revenue',
            'customer_deposits',
            'customer_credit',
            'accrued_liability',
            'other_current_liability',
            'loan',
        ],
        equity: ['owner_equity', 'retained_earnings', 'opening_balance'],
        expense: [
            'expense',
            'cost_of_sales',
            'purchase_price_variance',
            'stock_differences',
            'other_expense',
            'bank_fees',
            'rounding_difference',
        ],
    };
    for (const kind of Object.keys(books_sources_js_1.ACCOUNT_KINDS)) {
        const found = Object.entries(classes).find(([, all]) => all.includes(kind));
        const group = (0, ledger_groups_js_1.groupOf)({
            class: (found?.[0] ?? 'asset'),
            group: `northstar.ledger:role.${kind}`,
        });
        strict_1.default.ok(group in books_sources_js_1.ACCOUNT_GROUPS, kind);
    }
});
void (0, node_test_1.default)('a report is made anew from one that stands, and that one stays', () => {
    const reportId = 'a.b:report.custom_one';
    const drawn = (0, customize_source_report_js_1.sourceReportEditor)(target, lines, {
        label: 'Cash flow statement',
        choices: index_js_1.READY_SOURCE_REPORTS[0].choices,
        reportId,
        revisionId: 'r1',
    });
    strict_1.default.match(drawn, />Draft as a new report</u);
    const sent = {
        ...(0, source_report_designs_js_1.sentForm)(drawn),
        label: 'Cash, by month',
        status: 'copy',
    };
    strict_1.default.equal(sent.reportId, reportId);
    strict_1.default.deepEqual((0, customize_source_report_js_1.asNewReport)(sent), {
        ...sent,
        status: 'active',
        reportId: '',
        prior: '',
    });
    // An ordinary change stays a change of the same report.
    strict_1.default.equal((0, customize_source_report_js_1.asNewReport)({ ...sent, status: 'active' }).reportId, reportId);
    const fresh = (0, customize_source_report_js_1.sourceReportEditor)(target, lines, {
        label: 'New',
        choices: undefined,
    });
    strict_1.default.doesNotMatch(fresh, /Draft as a new report/u);
});
