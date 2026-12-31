/**
 * BOOKS-REPORT-1: a ready-made report is what a person could choose on the
 * form: drawn and sent again unchanged it gives the same choices, and what
 * makes no sense comes back in words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  asNewReport,
  sourceReportChoices,
  sourceReportEditor,
} from '../../apps/web/src/customize-source-report.js';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_KINDS,
  BOOKS_COLUMNS as C,
  booksSources,
} from '../../packages/canonical-model/src/books-sources.js';
import { JOURNAL_INQUIRY_BINDING } from '../../packages/canonical-model/src/ledger-report.js';
import {
  boundSourceReport,
  ROWS_COLUMN,
  sourceReportProblem,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import {
  isDueWithin,
  isOneOf,
} from '../../packages/canonical-model/src/source-condition.js';
import { sourceReportWords } from '../../packages/canonical-model/src/source-report-words.js';
import {
  READY_SOURCE_REPORTS,
  type SourceReportHost,
} from '../../packages/customization/src/index.js';
import { groupOf } from '../../packages/postgres-provider/src/ledger-groups.js';
import { sentForm } from '../helpers/source-report-designs.js';

const sources = booksSources({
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
        binding: JOURNAL_INQUIRY_BINDING,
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
} as unknown as SourceReportHost;
const sourceOf = (sourceId: string) =>
  sources.find((one) => one.sourceId === sourceId);
const lines = sources[0]!;

const again = (
  choices: SourceReportChoices,
  change: Record<string, string> = {},
) => {
  const source = sourceOf(choices.sourceId) ?? lines;
  return sourceReportChoices(source, {
    ...sentForm(sourceReportEditor(target, source, { label: 'Any', choices })),
    ...change,
  });
};

void test('every ready-made report holds together and survives its form', () => {
  assert.ok(READY_SOURCE_REPORTS.length);
  for (const { id, choices } of READY_SOURCE_REPORTS) {
    const source = sourceOf(choices.sourceId);
    if (!source) continue;
    // CASH-BASIS-1: what a source asks of every report is said by the company,
    // so a ready-made one leaves it open and cannot be saved until it is said.
    for (const { options } of source.chooses ?? [{ options: [null] }])
      for (const option of options) {
        if (option === null) {
          assert.equal(sourceReportProblem(choices, sourceOf), null, id);
          assert.deepEqual(again(choices), choices, id);
          continue;
        }
        assert.equal(choices.chosen, undefined, id);
        assert.match(sourceReportProblem(choices, sourceOf)!, /^Say first: /u);
        assert.throws(() => again(choices), /^Error: Say first: /u);
        const said: SourceReportChoices = {
          ...choices,
          chosen: [
            {
              choiceId: source.chooses![0]!.choiceId,
              optionId: option.optionId,
            },
          ],
        };
        assert.equal(sourceReportProblem(said, sourceOf), null, id);
        assert.deepEqual(again(said), said, id);
      }
  }
});

void test('a list with a name that has a comma, a sum and days survives its form', () => {
  const statement: SourceReportChoices = {
    sourceId: lines.sourceId,
    rows: {
      kind: 'lines',
      against: false,
      lines: [
        {
          kind: 'sorted',
          lineId: 'one',
          label: 'One',
          when: { where: isOneOf(C.how, ['manual']) },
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
    figures: [{ columnId: C.debit, label: 'Debit', show: 'net' }],
    total: 'Everything',
    compare: 'yearBefore',
    csv: false,
  };
  assert.deepEqual(again(statement), statement);
  // A line is put between two others by its place, and one with a comma in
  // its name can be added up.
  const more = again(statement, {
    'line2.label': 'Rent, heat',
    'line2.place': '1.5',
    'line2.when0.column': C.how,
    'line2.when0.answers': 'By hand',
    'line1.adds': 'One, "Rent, heat"',
  });
  assert.ok(more.rows.kind === 'lines');
  assert.deepEqual(
    more.rows.lines.map((line) => line.label),
    ['One', 'Rent, heat', 'All'],
  );
  assert.deepEqual(again(more), more);
  // Every way a row can be asked, filled in by hand, stands there again when
  // the report is opened.
  const rows = [
    [C.debit, 'moreThan', 'CAD 100.00'],
    [C.credit, 'between', 'CAD 1, 20.5'],
    [C.day, 'betweenDays', '2027-01-01, 2027-01-31'],
    [C.day, 'thisMonth', ''],
    [C.day, 'nextDays', '14'],
    [C.day, 'dueWithin', '30'],
    [C.party, 'is', '"Example, Limited", "Say ""yes"""'],
    [C.job, 'empty', ''],
  ] as const;
  const filled = Object.fromEntries(
    rows.flatMap(([of, how, answers], i) => [
      [`keep${String(i)}.column`, of],
      [`keep${String(i)}.how`, how],
      [`keep${String(i)}.answers`, answers],
    ]),
  );
  for (const match of ['all', 'any']) {
    const asked = again(statement, { ...filled, 'keep.match': match });
    assert.equal(asked.keep!.where.kind, match);
    assert.deepEqual(again(asked), asked);
    // An amount stands beside the column that names its currency.
    assert.deepEqual(boundSourceReport(lines, asked).keep!.currencies, [
      { of: C.credit, by: C.currency },
      { of: C.debit, by: C.currency },
    ]);
    assert.deepEqual(
      boundSourceReport(lines, again(boundSourceReport(lines, asked))),
      boundSourceReport(lines, asked),
    );
  }
  const words = sourceReportWords(
    lines,
    again(statement, { ...filled, 'keep.match': 'all' }),
  ).join(' ');
  assert.match(words, /Debit is more than CAD 100/u);
  assert.match(words, /is on or before 30 days from today/u);
  const none = again(statement, {
    'keep0.column': C.kind,
    'keep0.how': 'isNot',
    'keep0.answers': 'Cash and bank, Loans',
  });
  assert.equal(none.keep!.where.kind, 'all');
  assert.deepEqual(again(none), none);
  // One the rows cannot say is shown in words, and stays until a row replaces it.
  const nested: SourceReportChoices = {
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
              isOneOf(C.how, ['manual']),
              isOneOf(C.kind, ['cash']),
              isDueWithin(C.day, 3),
            ],
          },
          isOneOf(C.kind, ['loan']),
        ],
      },
    },
  };
  assert.match(
    sourceReportEditor(target, lines, { label: 'Any', choices: nested }),
    /It stays as it is: \(How .*Fill in a row to say something else/u,
  );
  assert.deepEqual(again(nested), nested);
  const list: SourceReportChoices = {
    sourceId: lines.sourceId,
    rows: {
      kind: 'by',
      columns: [{ columnId: C.party, label: 'Who' }, { columnId: C.day }],
    },
    figures: [{ columnId: C.credit, label: 'Credit', show: 'net' }],
    total: 'Total',
    csv: true,
  };
  assert.deepEqual(again(list), list);
});

void test('a column that is gone is named, and one that is there is not', () => {
  const by = (columnId: string): SourceReportChoices => ({
    sourceId: lines.sourceId,
    rows: { kind: 'by', columns: [{ columnId, label: 'Whose' }] },
    figures: [{ columnId: ROWS_COLUMN, label: 'How many', show: 'net' }],
    csv: false,
  });
  const page = (choices: SourceReportChoices) =>
    sourceReportEditor(target, lines, { label: 'Any', choices });
  assert.doesNotMatch(page(by(C.how)), /Not there any more/u);
  assert.match(
    page(by('northstar.ledger:column.gone')),
    /Not there any more, and left out when you save: Whose\./u,
  );
});

void test('an answer or a line that is none is said back by its name', () => {
  const [ready] = READY_SOURCE_REPORTS;
  assert.throws(
    () => again(ready!.choices, { 'keep0.answers': 'Cash and bank, Gold' }),
    /“Kind of account” has no answer “Gold”/u,
  );
  assert.throws(
    () =>
      again(ready!.choices, {
        'line11.label': 'All',
        'line11.adds': 'Loans, Gifts',
      }),
    /“All” adds up “Gifts”, which is no line/u,
  );
  assert.throws(
    () => again(ready!.choices, { 'line11.label': 'Empty' }),
    /“Empty”: say what stands in it/u,
  );
});

void test('the approver reads every line in words', () => {
  const words = sourceReportWords(lines, READY_SOURCE_REPORTS[0]!.choices).join(
    ' ',
  );
  assert.match(
    words,
    /Counts rows where Kind of account is Cash and bank or Undeposited funds\./u,
  );
  assert.match(words, /Line “Loans”: Kind of account is Loans\./u);
  assert.match(words, /Nothing is left out\./u);
  // CURRENCY-1: a line that counts in the sum and is no movement says so, and only then.
  const apart =
    /“What exchange rates did to money held” counts in the sum, but neither came in nor went out\./u;
  assert.match(words, apart);
  const choices = READY_SOURCE_REPORTS[0]!.choices;
  assert.ok(choices.rows.kind === 'lines');
  assert.doesNotMatch(
    sourceReportWords(lines, {
      ...choices,
      rows: {
        ...choices.rows,
        lines: choices.rows.lines.map((line) =>
          line.kind === 'sorted' ? { ...line, apart: undefined } : line,
        ),
      },
    }).join(' '),
    apart,
  );
  assert.doesNotMatch(words, /undeposited_funds|northstar|columnId/u);
});

void test('the kinds and groups of accounts are those of the chart', () => {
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
  } as const;
  for (const kind of Object.keys(ACCOUNT_KINDS)) {
    const found = Object.entries(classes).find(([, all]) =>
      (all as readonly string[]).includes(kind),
    );
    const group = groupOf({
      class: (found?.[0] ?? 'asset') as 'asset',
      group: `northstar.ledger:role.${kind}`,
    });
    assert.ok(group in ACCOUNT_GROUPS, kind);
  }
});

void test('a report is made anew from one that stands, and that one stays', () => {
  const reportId = 'a.b:report.custom_one';
  const drawn = sourceReportEditor(target, lines, {
    label: 'Cash flow statement',
    choices: READY_SOURCE_REPORTS[0]!.choices,
    reportId,
    revisionId: 'r1',
  });
  assert.match(drawn, />Draft as a new report</u);
  const sent: Record<string, string> = {
    ...sentForm(drawn),
    label: 'Cash, by month',
    status: 'copy',
  };
  assert.equal(sent.reportId, reportId);
  assert.deepEqual(asNewReport(sent), {
    ...sent,
    status: 'active',
    reportId: '',
    prior: '',
  });
  // An ordinary change stays a change of the same report.
  assert.equal(asNewReport({ ...sent, status: 'active' }).reportId, reportId);
  const fresh = sourceReportEditor(target, lines, {
    label: 'New',
    choices: undefined,
  });
  assert.doesNotMatch(fresh, /Draft as a new report/u);
});
