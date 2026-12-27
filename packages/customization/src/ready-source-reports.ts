/**
 * BOOKS-REPORT-1: ready-made reports. Each is only what a person could have
 * chosen on the form: data that fills it in. Nothing in the program knows one
 * of them; a company opens it, changes what it likes, and saves its own report.
 */
import {
  BOOKS_COLUMNS as C,
  BOOKS_LINES_SOURCE,
} from '../../canonical-model/src/books-sources.js';
import {
  STOCK_COLUMNS as K,
  STOCK_LOTS_SOURCE,
  STOCK_TO_TAKE_SOURCE,
} from '../../canonical-model/src/stock-sources.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';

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
  when: {
    match: 'all' as const,
    tests: [{ of: C.kind, is: 'oneOf' as const, values: [...values] }],
  },
});

export const READY_SOURCE_REPORTS: readonly ReadySourceReport[] = [
  {
    id: 'cash_flow',
    label: 'Cash flow statement',
    words:
      'Money that came in and went out of the cash, bank and undeposited accounts, by what it was for, with the start and the end.',
    choices: {
      sourceId: BOOKS_LINES_SOURCE,
      keep: {
        match: 'all',
        tests: [
          { of: C.kind, is: 'oneOf', values: ['cash', 'undeposited_funds'] },
        ],
      },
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
        { columnId: C.net, label: 'In', show: 'in' },
        { columnId: C.net, label: 'Out', show: 'out' },
        { columnId: C.net, label: 'Together', show: 'net' },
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
    id: 'lots_running_out',
    label: 'Lots that run out soon',
    words:
      'The lots that are there and are over, or end within 30 days: the first to end stands first. The reader can ask for other days.',
    choices: {
      sourceId: STOCK_LOTS_SOURCE,
      keep: {
        match: 'any',
        tests: [
          { of: K.until, is: 'beforeToday' },
          { of: K.until, is: 'nextDays', days: 30 },
        ],
      },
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
          { columnId: K.itemName },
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
