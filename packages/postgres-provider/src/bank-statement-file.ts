import { createHash } from 'node:crypto';

import { readImportCsv, RecordImportInputError } from './record-import-csv.js';

/**
 * ACCT-BANK-1 slice 1: a bank statement file read by code, never by AI. Every
 * amount becomes a signed whole count of minor units (a deposit is positive) by
 * string arithmetic; a value with more decimals than the currency has, or any
 * character the grammar does not name, refuses with its data record number.
 */
export const BANK_CSV_PARSER = 'northstar.bank-statement.csv/v1';
export const BANK_OFX_PARSER = 'northstar.bank-statement.ofx/v1';
export const BANK_FILE_LIMITS = Object.freeze({
  bytes: 1024 * 1024,
  records: 5000,
  columns: 64,
  cellBytes: 16 * 1024,
});

export const BANK_DATE_FORMATS = [
  'YYYY-MM-DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYYMMDD',
] as const;
export type BankDateFormat = (typeof BANK_DATE_FORMATS)[number];

/** The column-mapping step: headers named by the person (or suggested). */
export interface BankCsvMapping {
  readonly date: string;
  readonly dateFormat: BankDateFormat;
  /** One signed amount column, or a withdrawal column and a deposit column. */
  readonly amount?: string | undefined;
  readonly withdrawal?: string | undefined;
  readonly deposit?: string | undefined;
  readonly description: string;
  readonly reference?: string | undefined;
  /** The bank writes withdrawals as positive numbers in the amount column. */
  readonly invertSign?: boolean | undefined;
}

export interface BankStatementLine {
  /** The data record's position in the file, from one. */
  readonly lineNumber: number;
  readonly postedOn: string;
  /** Signed minor units as an integer string. */
  readonly amount: string;
  readonly description: string;
  readonly reference: string | null;
}

export interface ParsedBankStatement {
  readonly format: 'csv' | 'ofx';
  readonly parser: string;
  readonly sha256: string;
  readonly bytes: Buffer;
  readonly mapping: Record<string, unknown>;
  readonly lines: readonly BankStatementLine[];
  readonly currency: string | null;
  readonly closing: { readonly amount: string; readonly on: string } | null;
}

export class BankStatementFileError extends Error {
  override readonly name = 'BankStatementFileError';
  constructor(
    readonly code: string,
    message: string,
    readonly row = 0,
  ) {
    super(message);
  }
}

const refuse = (code: string, message: string, row = 0): never => {
  throw new BankStatementFileError(code, message, row);
};

/** Parse a money text into signed minor units for a currency of `exponent`
 * decimals. Accepts a leading or trailing minus, or parentheses (never both:
 * "(-5.00)" is refused, not read as +5.00), a currency symbol, and comma
 * thousands separators; nothing else. */
/** Null for an empty cell, undefined for a value outside the grammar. */
export function parseMinorUnits(
  text: string,
  exponent = 2,
): bigint | null | undefined {
  let value = text.trim();
  if (!value) return null;
  let negative = false;
  if (/^\(.*\)$/u.test(value)) {
    negative = true;
    value = value.slice(1, -1).trim();
    if (/^[-+]|-$/u.test(value)) return undefined;
  }
  if (value.startsWith('-')) {
    negative = !negative;
    value = value.slice(1).trim();
  } else if (value.endsWith('-')) {
    negative = !negative;
    value = value.slice(0, -1).trim();
  } else if (value.startsWith('+')) value = value.slice(1).trim();
  value = value.replace(/^(?:CA|US)?\$|^€/u, '').trim();
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/u.exec(value);
  if (!match) return undefined;
  const whole = match[1]!.replaceAll(',', '');
  const fraction = match[2] ?? '';
  if (fraction.length > exponent) return undefined;
  const digits = (whole + fraction.padEnd(exponent, '0')).replace(
    /^0+(?=\d)/u,
    '',
  );
  if (digits.length > 18) return undefined;
  const units = BigInt(digits);
  return negative ? -units : units;
}

function money(text: string, row: number, exponent: number): bigint | null {
  const units = parseMinorUnits(text, exponent);
  if (units === undefined)
    return refuse(
      'bank.invalidAmount',
      `Record ${row}: "${text}" is not an amount.`,
      row,
    );
  return units;
}

const daysIn = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A civil date in the named format, refused unless it exists. */
export function parseBankDate(
  text: string,
  format: BankDateFormat,
): string | null {
  const value = text.trim();
  const shapes: Record<BankDateFormat, RegExp> = {
    'YYYY-MM-DD': /^(?<y>\d{4})-(?<m>\d{2})-(?<d>\d{2})$/u,
    'MM/DD/YYYY': /^(?<m>\d{1,2})\/(?<d>\d{1,2})\/(?<y>\d{4})$/u,
    'DD/MM/YYYY': /^(?<d>\d{1,2})\/(?<m>\d{1,2})\/(?<y>\d{4})$/u,
    YYYYMMDD: /^(?<y>\d{4})(?<m>\d{2})(?<d>\d{2})$/u,
  };
  const groups = shapes[format].exec(value)?.groups;
  if (!groups) return null;
  const y = Number(groups.y),
    m = Number(groups.m),
    d = Number(groups.d);
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > daysIn(y, m)) return null;
  return `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const clip = (text: string, max: number) =>
  text.trim().replaceAll(/\s+/gu, ' ').slice(0, max);

export function detectBankFileFormat(bytes: Buffer): 'csv' | 'ofx' {
  const head = bytes.subarray(0, 512).toString('latin1');
  return /OFXHEADER|<OFX>|<\?OFX/iu.test(head) ? 'ofx' : 'csv';
}

/** The column-mapping step's suggestion from the header names. */
export function suggestBankCsvMapping(
  headers: readonly string[],
  sample: readonly (readonly string[])[] = [],
): Partial<BankCsvMapping> {
  const find = (pattern: RegExp) => headers.find((h) => pattern.test(h.trim()));
  const date = find(/date|posted/iu);
  const amount = find(/^amount$|^amount \(|^montant/iu);
  const withdrawal = find(/withdraw|debit|paid out|money out/iu);
  const deposit = find(/deposit|credit|paid in|money in/iu);
  const description = find(/description|payee|memo|details|narrative|name/iu);
  const reference = find(/reference|^ref|cheque|check|fitid|transaction id/iu);
  // A date format is suggested only when exactly one fits every sample date:
  // when day and month are both 12 or less, the person must choose.
  let dateFormat: BankDateFormat | undefined;
  if (date) {
    const column = headers.indexOf(date);
    const values = sample.map((r) => r[column] ?? '').filter(Boolean);
    const fitting = BANK_DATE_FORMATS.filter(
      (f) => values.length > 0 && values.every((v) => parseBankDate(v, f)),
    );
    if (fitting.length === 1) dateFormat = fitting[0];
  }
  return {
    ...(date ? { date } : {}),
    ...(dateFormat ? { dateFormat } : {}),
    ...(amount
      ? { amount }
      : withdrawal && deposit
        ? { withdrawal, deposit }
        : {}),
    ...(description ? { description } : {}),
    ...(reference && reference !== description ? { reference } : {}),
  };
}

export async function readBankCsvHeaders(bytes: Buffer) {
  try {
    const csv = await readImportCsv([bytes], {}, BANK_FILE_LIMITS);
    return {
      headers: csv.headers,
      sample: csv.rows.slice(0, 5),
      rowCount: csv.rows.length,
      sha256: csv.sha256,
    };
  } catch (error) {
    if (error instanceof RecordImportInputError)
      return refuse(
        error.code.replace(/^import\./u, 'bank.'),
        error.message,
        error.row,
      );
    throw error;
  }
}

export async function parseBankCsv(
  bytes: Buffer,
  mapping: BankCsvMapping,
  exponent = 2,
): Promise<ParsedBankStatement> {
  let csv;
  try {
    csv = await readImportCsv([bytes], {}, BANK_FILE_LIMITS);
  } catch (error) {
    if (error instanceof RecordImportInputError)
      return refuse(
        error.code.replace(/^import\./u, 'bank.'),
        error.message,
        error.row,
      );
    throw error;
  }
  if (!BANK_DATE_FORMATS.includes(mapping.dateFormat))
    refuse('bank.invalidMapping', 'Choose a date format.');
  const column = (name: string | undefined, required: boolean) => {
    if (name === undefined || name === '') {
      if (required)
        refuse('bank.invalidMapping', 'Choose every required column.');
      return -1;
    }
    const index = csv.headers.indexOf(name);
    if (index < 0)
      refuse('bank.invalidMapping', `There is no column "${name}".`);
    return index;
  };
  const signed = mapping.amount !== undefined && mapping.amount !== '';
  if (
    signed ===
    (mapping.withdrawal !== undefined || mapping.deposit !== undefined)
  )
    refuse(
      'bank.invalidMapping',
      'Choose one amount column, or a withdrawal and a deposit column.',
    );
  const at = {
    date: column(mapping.date, true),
    amount: column(mapping.amount, signed),
    withdrawal: column(mapping.withdrawal, !signed),
    deposit: column(mapping.deposit, !signed),
    description: column(mapping.description, true),
    reference: column(mapping.reference, false),
  };
  const lines: BankStatementLine[] = [];
  csv.rows.forEach((cells, index) => {
    const row = index + 1;
    const postedOn = parseBankDate(cells[at.date]!, mapping.dateFormat);
    if (!postedOn)
      refuse(
        'bank.invalidDate',
        `Record ${row}: "${cells[at.date]!}" is not a ${mapping.dateFormat} date.`,
        row,
      );
    let amount: bigint | null;
    if (signed) {
      amount = money(cells[at.amount]!, row, exponent);
      if (amount !== null && mapping.invertSign) amount = -amount;
    } else {
      const out = money(cells[at.withdrawal]!, row, exponent);
      const into = money(cells[at.deposit]!, row, exponent);
      // A negative in a split column (a reversed deposit, a refunded
      // withdrawal) has no one reading; it is refused, never guessed.
      if ((out !== null && out < 0n) || (into !== null && into < 0n))
        refuse(
          'bank.invalidAmount',
          `Record ${row}: a withdrawal or deposit column holds a negative amount.`,
          row,
        );
      if (out !== null && into !== null && out !== 0n && into !== 0n)
        refuse(
          'bank.invalidAmount',
          `Record ${row}: both a withdrawal and a deposit.`,
          row,
        );
      amount = out !== null && out !== 0n ? -out : into;
    }
    if (amount === null || amount === 0n)
      refuse(
        'bank.invalidAmount',
        `Record ${row}: the amount is empty or zero.`,
        row,
      );
    lines.push({
      lineNumber: row,
      postedOn: postedOn!,
      amount: amount!.toString(),
      description: clip(cells[at.description]!, 500),
      reference:
        at.reference < 0 ? null : clip(cells[at.reference]!, 200) || null,
    });
  });
  return {
    format: 'csv',
    parser: BANK_CSV_PARSER,
    sha256: csv.sha256,
    bytes: csv.bytes,
    mapping: { ...mapping, invertSign: !!mapping.invertSign },
    lines,
    currency: null,
    closing: null,
  };
}

const ofxValue = (block: string, tag: string): string | null => {
  const found = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'iu').exec(block);
  if (!found) return null;
  return found[1]!
    .trim()
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
};

/** OFX 1.x (SGML) and 2.x (XML), and QFX, which is OFX: one statement's
 * transactions, its currency and its ledger balance. */
export function parseBankOfx(bytes: Buffer, exponent = 2): ParsedBankStatement {
  if (bytes.length < 1 || bytes.length > BANK_FILE_LIMITS.bytes)
    refuse('bank.fileTooLarge', 'The file exceeds the byte limit.');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = bytes.toString('latin1');
  }
  const statements = text.match(/<STMTRS>|<CCSTMTRS>/giu) ?? [];
  if (statements.length !== 1)
    refuse('bank.invalidOfx', 'The file must hold exactly one bank statement.');
  // A file cut off in transit is refused whole: it must close its transaction
  // list and its OFX element, and every transaction it opens must be read.
  if (!/<\/BANKTRANLIST>/iu.test(text) || !/<\/OFX>\s*$/iu.test(text))
    refuse('bank.invalidOfx', 'The file is incomplete: it does not end.');
  const blocks = [
    ...text.matchAll(
      /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>))/giu,
    ),
  ].map((m) => m[1]!);
  const opened = (text.match(/<STMTTRN>/giu) ?? []).length;
  if (opened !== blocks.length)
    refuse(
      'bank.invalidOfx',
      `The file is incomplete: ${String(opened)} transactions opened, ${String(blocks.length)} read.`,
    );
  if (!blocks.length)
    refuse('bank.emptyFile', 'The statement has no transactions.');
  const currency = ofxValue(text, 'CURDEF');
  if (!currency || !/^[A-Z]{3}$/u.test(currency))
    refuse('bank.invalidOfx', 'The file names no currency (CURDEF).');
  if (blocks.length > BANK_FILE_LIMITS.records)
    refuse('bank.tooManyRecords', 'The file exceeds the transaction limit.');
  const lines = blocks.map((block, index): BankStatementLine => {
    const row = index + 1;
    const posted = ofxValue(block, 'DTPOSTED') ?? '';
    const postedOn = parseBankDate(posted.slice(0, 8), 'YYYYMMDD');
    if (!postedOn)
      refuse(
        'bank.invalidDate',
        `Transaction ${row}: "${posted}" is not a date.`,
        row,
      );
    const amount = money(ofxValue(block, 'TRNAMT') ?? '', row, exponent);
    if (amount === null || amount === 0n)
      refuse(
        'bank.invalidAmount',
        `Transaction ${row}: the amount is empty or zero.`,
        row,
      );
    const name = ofxValue(block, 'NAME') ?? '';
    const memo = ofxValue(block, 'MEMO') ?? '';
    const reference = ofxValue(block, 'FITID') ?? ofxValue(block, 'CHECKNUM');
    return {
      lineNumber: row,
      postedOn: postedOn!,
      amount: amount!.toString(),
      description: clip([name, memo].filter(Boolean).join(' · '), 500),
      reference: reference ? clip(reference, 200) : null,
    };
  });
  const ledger =
    /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|(?=<AVAILBAL>)|(?=<\/STMTRS>)|(?=<\/CCSTMTRS>))/iu.exec(
      text,
    )?.[1];
  let closing: ParsedBankStatement['closing'] = null;
  if (ledger) {
    const balance = money(ofxValue(ledger, 'BALAMT') ?? '', 0, exponent);
    const on = parseBankDate(
      (ofxValue(ledger, 'DTASOF') ?? '').slice(0, 8),
      'YYYYMMDD',
    );
    if (balance !== null && on) closing = { amount: balance.toString(), on };
  }
  return {
    format: 'ofx',
    parser: BANK_OFX_PARSER,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
    mapping: { format: 'ofx' },
    lines,
    currency,
    closing,
  };
}
