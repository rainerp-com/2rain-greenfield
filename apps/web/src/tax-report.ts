import type {
  TaxFigure,
  TaxReport,
  TaxReportAnswer,
  TaxReportFigure,
  TaxReportGateway,
} from '../../../packages/postgres-provider/src/tax-report.js';
import { csvCell } from './list-declaration.js';

export type { TaxReport, TaxReportAnswer, TaxReportGateway };

/**
 * SALES-TAX-T8: the tax report's address, its words and its spreadsheet. The
 * markup is in the component registry (`taxReportBody`).
 */
export const TAX_REPORT_PARAMETER = 'taxReport';
export const TAX_REPORT_TITLE = 'Tax report';

/** What each figure is, as its heading and as the title of its bills. */
export const TAX_FIGURE_WORDS: Readonly<Record<TaxFigure, string>> = {
  sales: 'All sales on these bills',
  taxed: 'Sales with this tax',
  untaxed: 'Sales without this tax',
  collected: 'Collected',
  claimed: 'Paid and claimed back',
  difference: 'Difference',
  unclaimed: 'Paid, not claimed back',
  bills: 'Tax of the bills',
  hand: 'Entered by hand',
  opening: 'Brought over',
  movement: 'All entries of the account',
};
export const TAX_COLUMNS = [
  'taxed',
  'untaxed',
  'collected',
  'claimed',
  'difference',
  'unclaimed',
] as const satisfies readonly TaxFigure[];
export const TAX_ACCOUNT_COLUMNS = [
  'bills',
  'hand',
  'opening',
  'movement',
] as const satisfies readonly TaxFigure[];

export interface TaxReportAsk {
  readonly company: string | null;
  readonly from: string | null;
  readonly through: string | null;
  readonly behind: TaxReportFigure | null;
  readonly page: number;
  readonly output: 'page' | 'print' | 'csv';
}
const NAMES = [
  TAX_REPORT_PARAMETER,
  'company',
  'from',
  'through',
  'figure',
  'currency',
  'tax',
  'account',
  'page',
  'output',
];

/** The page's own address; each value may be given once. */
export function readTaxReportAsk(url: URL): TaxReportAsk | null {
  if (NAMES.some((name) => url.searchParams.getAll(name).length > 1))
    return null;
  const one = (name: string) => url.searchParams.get(name)?.trim() || null;
  const figure = one('figure');
  const currency = one('currency');
  const account = one('account');
  let behind: TaxReportFigure | null = null;
  if (figure !== null) {
    const ofAccount = TAX_ACCOUNT_COLUMNS.some((name) => name === figure);
    if (
      !Object.hasOwn(TAX_FIGURE_WORDS, figure) ||
      !currency ||
      ofAccount !== (account !== null)
    )
      return null;
    behind = {
      figure: figure as TaxFigure,
      currency,
      tax: ofAccount || figure === 'sales' ? null : one('tax'),
      account,
    };
  }
  const page = one('page') ?? '1';
  const output = one('output') ?? 'page';
  if (
    !/^[1-9]\d{0,3}$/u.test(page) ||
    !(output === 'page' || output === 'print' || output === 'csv')
  )
    return null;
  return {
    company: one('company'),
    from: one('from'),
    through: one('through'),
    behind,
    page: Number(page),
    output,
  };
}

export function taxReportHref(ask: Partial<TaxReportAsk> = {}): string {
  const query = new URLSearchParams({ [TAX_REPORT_PARAMETER]: '' });
  for (const name of ['company', 'from', 'through'] as const)
    if (ask[name]) query.set(name, ask[name]);
  for (const name of ['figure', 'currency', 'tax', 'account'] as const)
    if (ask.behind?.[name]) query.set(name, ask.behind[name]);
  if (ask.page && ask.page > 1) query.set('page', String(ask.page));
  if (ask.output && ask.output !== 'page') query.set('output', ask.output);
  return '/?' + query.toString();
}

export const TAX_REPORT_REFUSALS: Readonly<
  Record<Exclude<TaxReportAnswer['kind'], 'report'>, string>
> = {
  unavailable:
    'This report is not available to you for this company. It is for people who may read the ledger reports of the company.',
  booksNotStarted:
    'This company has not started its books, so there is nothing to compare its bills with. Set the day its books start first.',
  badDate: 'Enter each day as a full date, for example 2026-12-31.',
  wrongDays: 'Choose a first day that is not after the last day.',
  narrow:
    'There are too many bills to add up at once, or adding them up took too long. No figure is shown. Choose a shorter period.',
  tooManyRows:
    'There are more than 500 rows behind this figure, too many for one print or spreadsheet. Choose a shorter period.',
  failed:
    'The report could not be worked out just now, so no figure is shown. Try again; if it keeps happening, ask for help.',
};

export const taxReportName = (row: {
  readonly label: string | null;
  readonly tax: string | null;
}) => row.label ?? row.tax ?? 'Tax not named';

/** What does not tie, one sentence each; `bill` is its name or "A bill". */
export function brokenSentence(
  row: TaxReport['broken'][number],
  bill: string,
): string {
  const tax = `${taxReportName(row)}, ${row.collects ? 'collected' : 'claimed back'}`;
  const account = row.account ? ` on account ${row.account}` : '';
  const { stored, booked, currency } = row;
  switch (row.why) {
    case 'differs':
      return `${bill} holds ${currency} ${stored} of ${tax}, but the books hold ${booked}${account}.`;
    case 'noStoredTax':
      return `${bill} has ${currency} ${booked} of ${tax} in the books${account}, but no such tax is stored with it.`;
    case 'noEntry':
      return `${bill} holds ${currency} ${stored} of ${tax}, but it is not in the books.`;
    case 'noVoidEntry':
      return `${bill} was voided, but the books still hold its ${tax}: ${currency} ${stored} is missing there.`;
  }
}

const UNPOSTED: Readonly<Record<string, string>> = {
  noDisposition: 'issued, but nothing was ever decided about its entry',
  undeclared: 'of a type that never makes an entry',
  booksNotStarted: 'issued before the books started',
  voidNotReversed: 'voided, but its entry was not taken back',
};
export const unpostedWords = (reason: string) => UNPOSTED[reason] ?? reason;

/** A figure stays a number; any other text can never start a formula. */
const cell = (value: string) =>
  /^-?\d+(\.\d+)?$/u.test(value) ? value : csvCell(value);
const sheet = (rows: readonly (readonly string[])[]) =>
  rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';

/** The whole report, or the rows behind one figure, as the page shows it. */
export function taxReportCsv(
  report: TaxReport,
  company: string,
  typeName: (type: string) => string,
  behind: TaxReportFigure | null,
): string {
  const { from, through } = report.meta;
  const name = (document: TaxReport['broken'][number]['document']) =>
    document
      ? `${typeName(document.type)} ${document.number ?? ''}`.trim()
      : '';
  const head = [
    [TAX_REPORT_TITLE, company],
    ['From', from],
    ['Through', through],
    [
      'Agrees with the books',
      report.ties ? 'Yes' : 'No: see Does not agree below',
    ],
  ];
  const broken = report.broken.length
    ? [
        [],
        ['Does not agree', `${String(report.brokenCount)} in all`],
        ...report.broken.map((row) => [
          row.day,
          brokenSentence(row, name(row.document) || 'A document'),
        ]),
      ]
    : [];
  if (behind && report.behind)
    return sheet([
      ...head,
      ['Figure', TAX_FIGURE_WORDS[behind.figure]],
      [
        'Of',
        [
          report.taxes.find(
            (row) => row.tax === behind.tax && row.currency === behind.currency,
          )?.label ?? behind.tax,
          report.accounts.find((row) => row.account === behind.account)?.code,
          behind.currency,
        ]
          .filter(Boolean)
          .join(', '),
      ],
      [],
      ['Date', 'Entry', 'Document', 'What', 'Currency', 'Amount'],
      ...report.behind.rows.map((row) => [
        row.day,
        row.entry ?? '',
        name(row.document),
        originWords(row),
        behind.currency,
        row.amount,
      ]),
      ['Total', '', '', '', behind.currency, report.behind.sum],
      ...broken,
    ]);
  return sheet([
    ...head,
    [],
    [
      'Currency',
      'Tax',
      'Place',
      ...TAX_COLUMNS.map((c) => TAX_FIGURE_WORDS[c]),
    ],
    ...report.taxes.map((row) => [
      row.currency,
      taxReportName(row),
      row.place ?? '',
      ...TAX_COLUMNS.map((column) => row[column]),
    ]),
    [],
    [
      'Currency',
      'Account',
      'Account name',
      ...TAX_ACCOUNT_COLUMNS.map((c) => TAX_FIGURE_WORDS[c]),
      'Left over',
    ],
    ...report.accounts.map((row) => [
      row.currency,
      row.code,
      row.label,
      ...TAX_ACCOUNT_COLUMNS.map((column) => row[column]),
      row.difference,
    ]),
    ...broken,
    [],
    ['Issued without an entry in the books'],
    ...(report.unposted
      ? report.unposted.counts.map((row) => [
          row.currency ?? 'No currency',
          String(row.count),
          unpostedWords(row.reason),
        ])
      : [['Could not be counted']]),
  ]);
}

export const originWords = (row: {
  readonly origin: 'bills' | 'hand' | 'opening';
  readonly void: boolean;
}) =>
  row.origin === 'hand'
    ? 'Entered by hand'
    : row.origin === 'opening'
      ? 'Brought over'
      : row.void
        ? 'Voided'
        : 'Issued';
