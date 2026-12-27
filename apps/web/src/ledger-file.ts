import type { OpenAccountsAnswer } from '../../../packages/canonical-model/src/open-item-history.js';
import type {
  LedgerFileAnswer,
  LedgerFileHead,
  LedgerFileRow,
  LedgerFiles,
} from '../../../packages/postgres-provider/src/ledger-file-read.js';
import type { CashFlow } from '../../../packages/postgres-provider/src/cash-flow-read.js';
import type { RecordInquiry } from '../../../packages/runtime/src/record-inquiry.js';
import { csvSheet } from './list-declaration.js';
import { cashFlowTables, mixedWords } from './monthly-books.js';
import { currencyName, OPEN_ACCOUNTS_WORDS } from './open-accounts.js';

/**
 * LEDGER-FILE-1: the pages of the ledger as files, and the whole ledger as
 * one. A page's file is its own address with `export=csv`: the page is read
 * again, with its rights, and its rows are written down as they stand there.
 */
export const FILE_PARAMETER = 'export';
export const asksForFile = (url: URL) =>
  url.searchParams.get(FILE_PARAMETER) === 'csv';
/** This page as a file: the whole report, from its first page on. */
export function fileHref(url: URL): string {
  const at = new URL(url);
  at.searchParams.delete('inquiry.cursor');
  at.searchParams.set(FILE_PARAMETER, 'csv');
  return at.pathname + at.search;
}

export type { LedgerFiles };

type Rows = readonly (readonly string[])[];
/** Excel reads the names right only with the mark in front. */
export const ledgerCsv = (rows: Rows) => '\uFEFF' + csvSheet(rows);

/** A report of the company page: its notes and its tables, one below another. */
export const inquiryCsv = (report: RecordInquiry, company: string) =>
  ledgerCsv([
    [report.title, company],
    ...report.notes.map((note) => [note]),
    ...report.tables.flatMap((table) => [
      [],
      [table.label],
      table.columns,
      ...table.rows.map(({ cells }) => cells),
    ]),
  ]);

export const cashFlowCsv = (flow: CashFlow, company: string) => {
  const mixed = mixedWords(flow);
  return ledgerCsv([
    ['Cash flow statement', company],
    ['From', flow.from],
    ['Through', flow.through],
    ['Books start', flow.booksStart],
    ['Books closed through', flow.closedThrough ?? 'no day yet'],
    ...cashFlowTables(flow, false).flatMap((one) => [
      [],
      ['Currency', 'Kind', 'In', 'Out', 'Together'],
      ...one.kinds.map((row) => [one.currency, ...row]),
      [one.check],
      [],
      ['Currency', 'Account', 'At the start', 'Movement', 'At the end'],
      ...one.accounts.map((row) => [one.currency, ...row]),
    ]),
    ...(mixed.length ? [[], ['Not sorted'], ...mixed.map((one) => [one])] : []),
  ]);
};

/** Who owes what, or one account's statement, as the page shows it. */
export function openAccountsCsv(
  answer: Extract<OpenAccountsAnswer, { kind: 'accounts' }>,
  company: string,
): string {
  const words = OPEN_ACCOUNTS_WORDS[answer.direction];
  const { statement, ledger } = answer;
  const bands = [...answer.bands.map((band) => band.label), 'No due date'];
  const figures = (row: {
    readonly bands: readonly string[];
    readonly charges: string;
    readonly credits: string;
    readonly net: string;
  }) => [...row.bands, row.charges, row.credits, row.net];
  if (statement)
    return ledgerCsv([
      [`Statement: ${statement.partyTitle}`, company],
      ['From', statement.since],
      ['Through', answer.day],
      [],
      [
        'Currency',
        'Date',
        'Document',
        'Due',
        'Charges',
        'Payments and credits',
        'Balance',
      ],
      ...statement.accounts.flatMap((account) => {
        const currency = currencyName(account.currency);
        return [
          [
            currency,
            statement.since,
            'Opening balance',
            '',
            '',
            '',
            account.opening,
          ],
          ...account.lines.map((line) => [
            currency,
            line.day,
            `${line.label} ${line.number}${line.kind === 'withdrawn' ? ' withdrawn' : ''}`,
            line.dueDate ?? '',
            line.charge ?? '',
            line.credit ?? '',
            line.balance,
          ]),
          [
            currency,
            answer.day,
            'Closing balance',
            '',
            account.charges,
            account.credits,
            account.closing,
          ],
        ];
      }),
      [],
      ['Currency', ...bands, words.charges, words.credits, 'Balance'],
      ...answer.ageing.map(({ currency, total }) => [
        currencyName(currency),
        ...figures(total),
      ]),
    ]);
  return ledgerCsv([
    [words.title, company],
    ['At the end of', answer.day],
    [],
    [
      'Currency',
      words.party,
      ...bands,
      words.charges,
      words.credits,
      words.net,
    ],
    ...answer.ageing.flatMap(({ currency, rows, total }) => [
      ...rows.map((row) => [
        currencyName(currency),
        row.partyTitle,
        ...figures(row),
      ]),
      [currencyName(currency), 'Total', ...figures(total)],
    ]),
    ...(ledger?.kind === 'compared'
      ? [
          [],
          ['Compared with the ledger'],
          ['Currency', 'Here', `The ledger’s ${words.account}`, 'Difference'],
          ...ledger.rows.map((row) => [
            currencyName(row.currency),
            row.listed,
            row.ledger ?? '',
            row.difference ?? 'Cannot be compared',
          ]),
        ]
      : []),
    ...(ledger?.kind === 'compared' && answer.unposted.length
      ? [
          [
            `Documents of these types never post to the ledger: ${answer.unposted.join(', ')}.`,
          ],
        ]
      : []),
  ]);
}

// ---- The whole ledger -------------------------------------------------------
export const WHOLE_LEDGER = 'wholeLedger';
export const WHOLE_LEDGER_TITLE = 'Whole ledger';
export interface WholeLedgerAsk {
  readonly company: string;
  readonly from?: string;
  readonly through?: string;
  readonly currency?: string;
}
/** The file's own address; each value may be given once. */
export function readWholeLedgerAsk(url: URL): WholeLedgerAsk | null {
  const names = [WHOLE_LEDGER, 'company', 'from', 'through', 'currency'];
  if (names.some((name) => url.searchParams.getAll(name).length > 1))
    return null;
  const one = (name: string) => url.searchParams.get(name)?.trim();
  const [from, through, currency] = ['from', 'through', 'currency'].map(one);
  if (one(WHOLE_LEDGER) !== 'csv') return null;
  return {
    company: one('company') ?? '',
    ...(from && { from }),
    ...(through && { through }),
    ...(currency && { currency }),
  };
}

const count = (value: number) => value.toLocaleString('en-US');
/** Why there is no file, and what to do instead. */
export function wholeLedgerRefusal(
  answer: Exclude<LedgerFileAnswer, { kind: 'sent' }>,
): { readonly statusCode: number; readonly sentence: string } {
  switch (answer.kind) {
    // The words of any report of the ledger that is not for this person.
    case 'unavailable':
      return { statusCode: 404, sentence: 'Report unavailable' };
    case 'badDate':
      return {
        statusCode: 422,
        sentence: 'Enter each day as a full date, for example 2026-12-31.',
      };
    case 'wrongDays':
      return {
        statusCode: 422,
        sentence: 'Choose a first day that is not after the last day.',
      };
    case 'twoYears':
      return {
        statusCode: 422,
        sentence: `These days, ${answer.from} to ${answer.through}, are in two financial years. Income and cost start again at 0.00 with each year, so one file holds days of one year only. Choose a first day from ${answer.fiscal} on, and take the days before it as a file of their own.`,
      };
    case 'tooMany':
      return {
        statusCode: 422,
        sentence: `This period has ${count(answer.lines)} lines, and one file holds at most ${count(answer.most)}. Nothing was left out: no file was made. Choose a shorter period${answer.fits ? `: ${answer.from} to ${answer.fits} fits` : ''}.`,
      };
    case 'busy':
      return {
        statusCode: 503,
        sentence:
          'Other ledger files are being made just now. Try again in a minute.',
      };
    case 'slow':
      return {
        statusCode: 503,
        sentence:
          'The file took too long to make. Choose a shorter period, or try again later.',
      };
    case 'failed':
      return {
        statusCode: 503,
        sentence:
          'The file could not be made just now. Try again; if it keeps happening, ask for help.',
      };
  }
}

const JOURNALS: Readonly<Record<string, string>> = {
  posting: 'Document',
  recognition: 'Spread over time',
  repost: 'Posted again',
  reclass: 'Moved to another account',
  opening: 'Opening',
  manual: 'By hand',
  reversal: 'Reversal',
};
const LINES = { opening: 'Opening balance', closing: 'Closing balance' };

export const wholeLedgerHead = (head: LedgerFileHead, company: string) =>
  ledgerCsv([
    [WHOLE_LEDGER_TITLE, company],
    ['From', head.from],
    ['Through', head.through],
    ['Books start', head.booksStart],
    ['Books closed through', head.closedThrough ?? 'open'],
    ['Lines', String(head.lines)],
    [`Read ${head.readInstant} · ${head.zone} · day starts ${head.boundary}`],
    [
      'A balance is debits less credits: one on the credit side is negative. It runs in the order of the entry numbers.',
    ],
    [],
    [
      'Currency',
      'Account code',
      'Account name',
      'Line',
      'Date',
      'Entry number',
      'Journal',
      'Words',
      'Came from',
      'Debit',
      'Credit',
      'Balance',
    ],
  ]);

export const wholeLedgerRows = (
  rows: readonly LedgerFileRow[],
  typeName: (type: string) => string,
) =>
  csvSheet(
    rows.map(({ row, currency, code, label, day, balance, line }) => {
      const from = line?.from;
      return [
        currency,
        code,
        label,
        ...(line && row === 'line'
          ? [
              'Entry',
              day,
              line.entry,
              JOURNALS[line.kind] ?? line.kind,
              line.words,
              from === undefined || from === 'none'
                ? ''
                : from === 'withheld'
                  ? 'Withheld'
                  : `${typeName(from.type)} ${from.name}`.trim(),
              line.debit,
              line.credit,
            ]
          : [row === 'line' ? '' : LINES[row], day, '', '', '', '', '', '']),
        balance,
      ];
    }),
  );
