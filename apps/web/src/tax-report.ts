import type {
  TaxFigure,
  TaxReport,
  TaxReportAnswer,
  TaxReportFigure,
  TaxReportGateway,
} from '../../../packages/postgres-provider/src/tax-report.js';
import { firstDayWords } from '../../../packages/canonical-model/src/first-day-words.js';
import {
  dayCell,
  figureCell,
  fileText,
  type FileCell,
} from '../../../packages/runtime/src/excel-file.js';
import { csvSheet } from './list-declaration.js';
import { groupedAmount, zeroAmount } from './open-accounts.js';

export type { TaxReport, TaxReportAnswer, TaxReportGateway };

/**
 * SALES-TAX-T8: the tax report's address, its words and its spreadsheet. The
 * markup is in the component registry (`taxReportBody`).
 */
export const TAX_REPORT_PARAMETER = 'taxReport';
export const TAX_REPORT_TITLE = 'Tax report';

/** What each figure is, as its heading and as the title of its bills. */
export const TAX_FIGURE_WORDS: Readonly<Record<TaxFigure, string>> = {
  all: 'All sales',
  sold: 'On documents with a tax answer',
  bare: 'On documents without tax settings',
  taxed: 'Sales with this tax',
  untaxed: 'Sales without this tax',
  collected: 'Tax on sales',
  owed: 'Tax the company owes itself on purchases',
  claimed: 'Tax on purchases, to claim back',
  claimedByHand: 'Tax to claim back, entered by hand',
  difference: 'Difference',
  unclaimed: 'Tax on purchases, not claimed',
  bills: 'Tax of the bills',
  hand: 'Entered by hand',
  opening: 'Brought over',
  movement: 'All entries of the account',
};
const TAX_COLUMNS = [
  'taxed',
  'untaxed',
  'collected',
  'owed',
  'claimed',
  'claimedByHand',
  'difference',
  'unclaimed',
] as const satisfies readonly TaxFigure[];
/** The columns of a report. Tax the company owes itself has one only where
 * there is some: a company without it reads the page it always had. */
export const taxColumns = (
  report: Pick<TaxReport, 'taxes'>,
): readonly (typeof TAX_COLUMNS)[number][] =>
  report.taxes.some(({ owed }) => !zeroAmount(owed))
    ? TAX_COLUMNS
    : TAX_COLUMNS.filter((column) => column !== 'owed');
export const TAX_ACCOUNT_COLUMNS = [
  'bills',
  'hand',
  'opening',
  'movement',
] as const satisfies readonly TaxFigure[];

export const TAX_SALES_ROWS = [
  'all',
  'sold',
  'bare',
] as const satisfies readonly TaxFigure[];

/**
 * What the program does where the answer is the accountant's. The page, the
 * print and the file say it; nothing here is advice.
 */
export const TAX_COUNTING = {
  title: 'Your accountant decides',
  lead: 'This is how the program counts. Ask your accountant whether your return counts the same way:',
  points: [
    'Which day counts. Here a bill counts on its own date, whether it is paid or not.',
    'What to do about a void, a credit or a late bill after a return was sent. Here a voided bill stays in its month and comes back as a minus on the day it was voided, and a bill issued late still changes the month of its date.',
    'Sales at a rate of 0. Here they stand under “Sales with this tax”, and exempt sales under “Sales without this tax”.',
    'When tax on a supplier’s bill may be claimed. Here it stands under “Tax on purchases, to claim back” as soon as the bill is issued, also when it is not paid.',
    'Whether tax to claim back that was entered by hand, without a bill, belongs in the difference. Here it stands beside it.',
  ],
} as const;
/** CURRENCY-1: one more question, only where the report holds a second currency. */
export const countingPoints = (
  report: Pick<TaxReport, 'sales' | 'taxes'>,
): readonly string[] => {
  const held = [
    ...new Set(
      [...report.sales, ...report.taxes].map(({ currency }) => currency),
    ),
  ].sort();
  return held.length > 1
    ? [
        ...TAX_COUNTING.points,
        `What sales in another currency are worth on the return. Here ${held.join(' and ')} stand apart, each in its own money, and are never added up.`,
      ]
    : TAX_COUNTING.points;
};
export const TAX_HAND_NOTE =
  'Entries by hand and tax brought over are not in these figures or in the difference; they stand below, by account. Only tax to claim back that was entered by hand has a column here, beside the difference.';
export const bareNote = (count: number) =>
  `${String(count)} ${count === 1 ? 'document has' : 'documents have'} no tax answer: issued before tax was turned on, or of a type without tax. Their sales are not under “Sales without this tax”.`;
export const earlyNote = (booksStart: string) =>
  `The books start on ${booksStart}. These bills carry tax and are older, so the books cannot hold them and no figure here counts them. Ask your accountant whether their tax was already reported and whether the opening entry already holds it.`;
export const TIE_WARNING =
  'Do not use these figures before this is cleared up. Ask whoever keeps the books.';
/** Which month a page shows that was opened without a first day. */
export const openedNote = (through: string | null) =>
  `This is the ${through === null ? 'current month' : 'month of the last day'}. Choose other days for another period.`;
/** When the figures were read, in the company's own time. */
export const madeAt = ({ meta }: Pick<TaxReport, 'meta'>) =>
  `Made on ${new Intl.DateTimeFormat('en-CA', {
    timeZone: meta.zone,
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(new Date(meta.readInstant))} (${meta.zone})`;

export interface TaxReportAsk {
  readonly company: string | null;
  readonly from: string | null;
  readonly through: string | null;
  readonly behind: TaxReportFigure | null;
  readonly page: number;
  readonly output: 'page' | 'print' | 'csv' | 'xlsx';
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
      tax:
        ofAccount || TAX_SALES_ROWS.some((name) => name === figure)
          ? null
          : one('tax'),
      account,
    };
  }
  const page = one('page') ?? '1';
  const output = one('output') ?? 'page';
  if (
    !/^[1-9]\d{0,3}$/u.test(page) ||
    !(
      output === 'page' ||
      output === 'print' ||
      output === 'csv' ||
      output === 'xlsx'
    )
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
  Record<Exclude<TaxReportAnswer['kind'], 'report' | 'narrow'>, string>
> = {
  unavailable:
    'This report is not available to you for this company. It is for people who may read the ledger reports of the company.',
  booksNotStarted: firstDayWords('firstDay.taxReport', { setsUp: true }),
  booksToCome: firstDayWords('firstDay.taxReport', {
    setsUp: true,
    daySet: true,
  }),
  notYet: firstDayWords('firstDay.taxReport', null),
  badDate: 'Enter each day as a full date, for example 2026-12-31.',
  wrongDays: 'Choose a first day that is not after the last day.',
  tooManyRows:
    'There are more than 500 rows behind this figure, too many for one print or spreadsheet. Choose a shorter period.',
  failed:
    'The report could not be worked out just now, so no figure is shown. Try again; if it keeps happening, ask for help.',
};

/** Too much at once: no figure, and the longest period that works. */
export const narrowSentence = (
  answer: Extract<TaxReportAnswer, { kind: 'narrow' }>,
) =>
  `There are too many bills in this period to add up at once, so no figure is shown. ${
    answer.longest
      ? `From ${answer.from ?? ''} the longest period that works ends on ${answer.longest}.`
      : 'Choose a shorter period.'
  }`;

export const taxReportName = (row: {
  readonly label: string | null;
  readonly tax: string | null;
}) => row.label ?? row.tax ?? 'Tax not named';

/** An account whose entries are more or less than what stands behind them. */
export const leftOverSentence = (row: TaxReport['accounts'][number]) =>
  `Account ${row.code} ${row.label}, ${row.currency}: ${groupedAmount(row.difference)} is left over.`;

/** What does not tie, one sentence each; `bill` is its name or "A bill". */
export function brokenSentence(
  row: TaxReport['broken'][number],
  bill: string,
): string {
  const tax = `${taxReportName(row)}, ${row.owed ? 'owed by the company itself' : row.collects ? 'on sales' : 'on purchases'}`;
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

/** The same as a CSV carries it. */
export const taxReportCsv = (
  ...args: Parameters<typeof taxReportRows>
): string => csvSheet(taxReportRows(...args).map((row) => row.map(fileText)));

/** The whole report, or the rows behind one figure, as the page shows it. */
export function taxReportRows(
  report: TaxReport,
  company: string,
  typeName: (type: string) => string,
  behind: TaxReportFigure | null,
): FileCell[][] {
  const { from, through } = report.meta;
  const name = (document: TaxReport['broken'][number]['document']) =>
    document
      ? `${typeName(document.type)} ${document.number ?? ''}`.trim()
      : 'A document you may not open';
  const head: FileCell[][] = [
    [TAX_REPORT_TITLE, company],
    ['From', dayCell(from)],
    ['Through', dayCell(through)],
    [madeAt(report)],
    [
      'Agrees with the books',
      report.ties ? 'Yes' : 'No: see Does not agree below',
    ],
  ];
  const leftOver = report.accounts.filter((row) => !zeroAmount(row.difference));
  const broken = !report.ties
    ? [
        [],
        ['Does not agree', `${String(report.brokenCount)} in all`],
        [TIE_WARNING],
        ...leftOver.map((row) => [leftOverSentence(row)]),
        ...report.broken.map((row) => [
          dayCell(row.day),
          brokenSentence(row, name(row.document)),
        ]),
        ...(report.brokenCount > report.broken.length
          ? [[`And ${String(report.brokenCount - report.broken.length)} more`]]
          : []),
      ]
    : [];
  const early = report.early.length
    ? [
        [],
        ['Older than the books', earlyNote(report.meta.booksStart)],
        ...report.early.map((row) => [
          dayCell(row.day),
          name(row.document),
          row.currency,
          figureCell(row.stored, row.currency),
        ]),
        ...(report.earlyCount > report.early.length
          ? [[`And ${String(report.earlyCount - report.early.length)} more`]]
          : []),
      ]
    : [];
  const counting = [
    [],
    [TAX_COUNTING.title],
    [TAX_COUNTING.lead],
    ...countingPoints(report).map((point) => [point]),
    ['Nothing is filed from here.'],
  ];
  const { unposted } = report;
  const missing = unposted
    ? unposted.counts.reduce((sum, row) => sum + row.count, 0)
    : 0;
  if (behind && report.behind)
    return [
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
        dayCell(row.day),
        row.entry ?? '',
        row.document || row.source ? name(row.document) : 'Journal entry',
        originWords(row),
        behind.currency,
        figureCell(row.amount, behind.currency),
      ]),
      [
        'Total',
        '',
        '',
        '',
        behind.currency,
        figureCell(report.behind.sum, behind.currency),
      ],
      ...broken,
      ...counting,
    ];
  return [
    ...head,
    [],
    [
      'Currency',
      'Tax',
      'Place',
      ...taxColumns(report).map((c) => TAX_FIGURE_WORDS[c]),
    ],
    ...report.taxes.map((row) => [
      row.currency,
      taxReportName(row),
      row.place ?? '',
      ...taxColumns(report).map((column) =>
        figureCell(row[column], row.currency),
      ),
    ]),
    [],
    [TAX_HAND_NOTE],
    [],
    ['Currency', 'Sales', 'Amount'],
    ...report.sales.flatMap((row) => [
      ...TAX_SALES_ROWS.map((figure) => [
        row.currency,
        TAX_FIGURE_WORDS[figure],
        figureCell(row[figure], row.currency),
      ]),
      ...(row.bareCount ? [[row.currency, bareNote(row.bareCount)]] : []),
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
      ...TAX_ACCOUNT_COLUMNS.map((column) =>
        figureCell(row[column], row.currency),
      ),
      figureCell(row.difference, row.currency),
    ]),
    ...broken,
    ...early,
    [],
    ['Issued, but not in the books'],
    ...(unposted
      ? [
          ...unposted.counts.map((row) => [
            row.currency ?? 'No currency',
            figureCell(String(row.count)),
            unpostedWords(row.reason),
          ]),
          ...unposted.rows.map((row) => [
            dayCell(row.day),
            name(row.document),
            row.currency ?? 'No currency',
            unpostedWords(row.reason),
          ]),
          ...(missing > unposted.rows.length
            ? [[`And ${String(missing - unposted.rows.length)} more`]]
            : []),
          ...(missing ? [] : [['None']]),
        ]
      : [['Could not be counted']]),
    ...counting,
  ];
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
