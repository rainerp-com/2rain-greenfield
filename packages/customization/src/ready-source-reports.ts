/**
 * BOOKS-REPORT-1: ready-made reports. Each is only what a person could have
 * chosen on the form: data that fills it in. Nothing in the program knows one
 * of them; a company opens it, changes what it likes, and saves its own report.
 */
import {
  BOOKS_COLUMNS as C,
  BOOKS_LINES_SOURCE,
  BOOKS_WHEN_PAID_SOURCE,
  BOOKS_WHY_PAID_SOURCE,
  WHEN_PAID,
  WHY_PAID,
} from '../../canonical-model/src/books-sources.js';
import {
  STOCK_COLUMNS as K,
  STOCK_LOTS_SOURCE,
  STOCK_TO_TAKE_SOURCE,
} from '../../canonical-model/src/stock-sources.js';
import {
  isDueWithin,
  isOneOf,
} from '../../canonical-model/src/source-condition.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import {
  TOGETHER_COLUMNS as T,
  TOGETHER_DIFFERS_SOURCE,
  TOGETHER_LINES_SOURCE,
  TOGETHER_SOURCE,
} from '../../canonical-model/src/together-sources.js';

import {
  TAX_COLUMNS as X,
  TAX_ROWS_SOURCE,
  TAX_WHAT,
} from '../../canonical-model/src/tax-sources.js';

export interface ReadySourceReport {
  readonly id: string;
  readonly label: string;
  readonly words: string;
  readonly choices: SourceReportChoices;
}

const kinds = (
  lineId: string,
  label: string,
  ...values: readonly string[]
) => ({
  kind: 'sorted' as const,
  lineId,
  label,
  when: { where: isOneOf(C.kind, values) },
});

/** A line for one answer of a column, under the name the source gives it. */
const lineOf =
  <T extends string>(columnId: string, names: Readonly<Record<T, string>>) =>
  (lineId: T, label: string = names[lineId]) => ({
    kind: 'sorted' as const,
    lineId,
    label,
    when: { where: isOneOf(columnId, [lineId]) },
  });
const paid = lineOf(C.what, WHEN_PAID);
const why = lineOf(C.reason, WHY_PAID);
/** A box of a tax form: what stands in it, under a name to be changed. */
const box = (
  lineId: string,
  what: keyof typeof TAX_WHAT,
  { label = TAX_WHAT[what], turned = false } = {},
) => ({
  kind: 'sorted' as const,
  lineId,
  label,
  when: { where: isOneOf(X.what, [what]) },
  ...(turned && { turned: true as const }),
});
/** TOGETHER-1: one statement of several companies, by group and shared line. */
const together = (
  statement: 'income' | 'balance',
  total: string,
): SourceReportChoices => ({
  sourceId: TOGETHER_SOURCE,
  keep: { where: isOneOf(T.statement, [statement]) },
  rows: {
    kind: 'by',
    columns: [
      { columnId: T.group, label: 'Group' },
      { columnId: T.line, label: 'Line' },
      { columnId: T.company },
    ],
    sums: [T.group, T.line],
    ask: [T.company],
  },
  figures: [
    { columnId: T.own, label: 'In the companies', show: 'net' },
    { columnId: T.out, label: 'Taken out between them', show: 'net' },
    { columnId: T.together, label: 'Together', show: 'net' },
  ],
  total,
  opens: 'thisYear',
  csv: true,
});

export const READY_SOURCE_REPORTS: readonly ReadySourceReport[] = [
  {
    id: 'cash_flow',
    label: 'Cash flow statement',
    words:
      'Money that came in and went out of the cash, bank and undeposited accounts, by what it was for, with the start and the end.',
    choices: {
      sourceId: BOOKS_LINES_SOURCE,
      keep: { where: isOneOf(C.kind, ['cash', 'undeposited_funds']) },
      rows: {
        kind: 'lines',
        against: true,
        lines: [
          kinds(
            'customers',
            'Customers and sales',
            'receivable',
            'customer_deposits',
            'customer_credit',
            'deferred_revenue',
            'revenue',
            'discounts_given',
          ),
          kinds(
            'suppliers',
            'Suppliers and costs owed',
            'payable',
            'supplier_prepayments',
            'supplier_credit',
            'accrued_liability',
          ),
          kinds(
            'costs',
            'Costs paid directly',
            'expense',
            'cost_of_sales',
            'other_expense',
            'bank_fees',
            'prepaid_expense',
          ),
          kinds('tax', 'Sales tax', 'tax_payable', 'tax_recoverable'),
          kinds('assets', 'Equipment and other fixed assets', 'fixed_asset'),
          kinds('loans', 'Loans', 'loan'),
          kinds('owner', 'Owner', 'owner_equity'),
          kinds('other_income', 'Other income', 'other_income'),
          kinds(
            'held',
            'Money held and other debts',
            'other_current_liability',
          ),
          {
            ...kinds(
              'rates',
              'What exchange rates did to money held',
              'exchange_gain',
              'exchange_loss',
            ),
            apart: true,
          },
          kinds(
            'opening',
            'Opening balances entered in this period',
            'opening_balance',
          ),
        ],
        rest: 'Not sorted',
        restBy: C.account,
        onlyFilled: true,
      },
      figures: [
        { columnId: C.homeNet, label: 'In', show: 'in' },
        { columnId: C.homeNet, label: 'Out', show: 'out' },
        { columnId: C.homeNet, label: 'Together', show: 'net' },
      ],
      total: 'Movement',
      balance: {
        opening: 'At the start',
        movement: 'Movement',
        closing: 'At the end',
        by: [C.account],
      },
      csv: true,
    },
  },
  {
    id: 'when_paid',
    label: 'Income and costs when paid',
    words:
      'The income that was paid to you and the costs you paid, by the day the money moved, with the profit; below it the money that is no income and no cost. You say whether goods count when paid for or when sold or used.',
    choices: {
      sourceId: BOOKS_WHEN_PAID_SOURCE,
      rows: {
        kind: 'lines',
        against: false,
        lines: [
          paid('income'),
          paid('goods'),
          paid('cost'),
          paid('earlier'),
          paid('ahead'),
          paid('hand'),
          paid('moved'),
          {
            kind: 'sum',
            lineId: 'profit',
            label: 'Profit when paid',
            of: [
              'income',
              'goods',
              'cost',
              'earlier',
              'ahead',
              'hand',
              'moved',
            ],
          },
          paid(
            'unmatched',
            'Not matched to a paper yet. Match these payments first; money that came in counts when it is matched.',
          ),
          paid('held'),
          paid('tax'),
          paid('stock'),
          paid('apart'),
          paid('before'),
          paid(
            'mixed',
            'Not sorted: one entry with several things, such as wages with tax kept back',
          ),
          paid('by_hand'),
          paid('not_explained'),
        ],
        rest: 'Something else',
        onlyFilled: true,
      },
      figures: [{ columnId: C.paidAmount, label: 'Amount', show: 'net' }],
      csv: true,
    },
  },
  {
    id: 'why_when_paid',
    label: 'Why it differs from the books',
    words:
      'It starts at the profit in the books and ends at the profit when paid, with every step between them. Make it with the same choice about goods as the report “Income and costs when paid”.',
    choices: {
      sourceId: BOOKS_WHY_PAID_SOURCE,
      rows: {
        kind: 'lines',
        against: false,
        lines: [
          why('books'),
          why('not_yet'),
          why('earlier'),
          why('spread'),
          why('goods_sold'),
          why('goods_billed'),
          why('by_hand'),
          why('mixed'),
          why('not_explained'),
          {
            kind: 'sum',
            lineId: 'profit',
            label: 'Profit when paid',
            of: [
              'books',
              'not_yet',
              'earlier',
              'spread',
              'goods_sold',
              'goods_billed',
              'by_hand',
              'mixed',
              'not_explained',
            ],
          },
          why('tie_money'),
          why('tie_owed'),
        ],
        rest: 'Something else',
        onlyFilled: true,
      },
      figures: [{ columnId: C.paidAmount, label: 'Amount', show: 'net' }],
      csv: true,
    },
  },
  {
    id: 'tax_form',
    label: 'Tax form',
    words:
      'The tax of the books for a period, box by box, with what is owed. Give each box the name and the number of your own form, take boxes off or add some. Where a sale bears two taxes it stands in “with this tax” once for each: take a box of sales for one tax. With more than one tax office, say first which one counts. Whether a form is right is for your accountant to say.',
    choices: {
      sourceId: TAX_ROWS_SOURCE,
      rows: {
        kind: 'lines',
        against: false,
        lines: [
          box('sold_with', 'soldWith'),
          box('sold_without', 'soldWithout'),
          box('tax_sold', 'taxSold'),
          box('bought_owing', 'boughtOwing'),
          box('owing', 'owing'),
          box('claimed', 'claimed', { turned: true }),
          box('owing_claimed', 'owingClaimed', { turned: true }),
          box('claimed_by_hand', 'claimedByHand', { turned: true }),
          {
            kind: 'sum',
            lineId: 'owed',
            label: 'Owed; with a minus, to get back',
            of: [
              'tax_sold',
              'owing',
              'claimed',
              'owing_claimed',
              'claimed_by_hand',
            ],
          },
          box('bought_with', 'boughtWith'),
          box('bought_without', 'boughtWithout'),
          box('not_claimed', 'notClaimed'),
        ],
        rest: 'Paid by hand, or brought over: in no box',
        onlyFilled: false,
      },
      figures: [{ columnId: X.amount, label: 'Amount', show: 'net' }],
      csv: true,
    },
  },
  {
    id: 'income_together',
    label: 'Income statement of your companies as one',
    words:
      'Income above zero and costs below, by shared line and company, with what is taken out between them; it ends at the result.',
    choices: together('income', 'Result'),
  },
  {
    id: 'balance_together',
    label: 'Balance sheet of your companies as one',
    words:
      'What is owned above zero, what is owed and equity below, at the last day, with what is taken out between the companies and what they do not agree on; it ends at 0.00.',
    choices: together('balance', 'Must be 0.00'),
  },
  {
    id: 'lines_together',
    label: 'The entries behind it',
    words:
      'Every posted line of each company by shared line, day and entry number: the way down from a figure of the two statements.',
    choices: {
      sourceId: TOGETHER_LINES_SOURCE,
      rows: {
        kind: 'by',
        columns: [
          { columnId: T.line, label: 'Line' },
          { columnId: T.company },
          { columnId: T.account },
          { columnId: T.day },
          { columnId: T.entry },
        ],
        sums: [T.line],
        ask: [T.line, T.company],
      },
      figures: [{ columnId: T.amount, label: 'Amount', show: 'net' }],
      csv: true,
    },
  },
  {
    id: 'differs_together',
    label: 'What does not match between your companies',
    words:
      'What two companies do not say the same of at the last day, with both papers, and what could not be taken out.',
    choices: {
      sourceId: TOGETHER_DIFFERS_SOURCE,
      rows: {
        kind: 'by',
        columns: [
          { columnId: T.first },
          { columnId: T.second },
          { columnId: T.why },
          { columnId: T.firstPaper },
          { columnId: T.secondPaper },
        ],
      },
      figures: [
        { columnId: T.firstSays, label: 'The company says', show: 'net' },
        { columnId: T.secondSays, label: 'The other says', show: 'net' },
        { columnId: T.difference, label: 'Difference', show: 'net' },
        { columnId: T.twice, label: 'Still counted twice', show: 'net' },
      ],
      opens: 'thisYear',
      csv: true,
    },
  },
  {
    id: 'lots_running_out',
    label: 'Lots that run out soon',
    words:
      'The lots that are there and are over, or end within 30 days: the first to end stands first. The reader can ask for other days.',
    choices: {
      sourceId: STOCK_LOTS_SOURCE,
      keep: { where: isDueWithin(K.until, 30) },
      rows: {
        kind: 'by',
        columns: [
          { columnId: K.until },
          { columnId: K.standing, label: 'Is it good' },
          { columnId: K.item },
          { columnId: K.number, label: 'Lot' },
          { columnId: K.place },
        ],
      },
      figures: [
        { columnId: K.quantity, label: 'There', show: 'net' },
        { columnId: K.value, label: 'Value', show: 'net' },
      ],
      total: 'Together',
      csv: true,
    },
  },
  {
    id: 'pick_list',
    label: 'Pick list',
    words:
      'What is still to be taken from stock, by place and item, for which records: needed, to take now and short, with the lots that go first.',
    choices: {
      sourceId: STOCK_TO_TAKE_SOURCE,
      rows: {
        kind: 'by',
        columns: [
          { columnId: K.place },
          { columnId: K.title },
          { columnId: K.there, label: 'There' },
          { columnId: K.forRecord },
          { columnId: K.day },
          { columnId: K.which, label: 'Which' },
        ],
        sums: [K.there],
        ask: [K.place, K.forRecord],
      },
      figures: [
        { columnId: K.needed, label: 'Needed', show: 'net' },
        { columnId: K.gets, label: 'To take now', show: 'net' },
        { columnId: K.short, label: 'Short', show: 'net' },
      ],
      opens: 'today',
      csv: true,
    },
  },
];
