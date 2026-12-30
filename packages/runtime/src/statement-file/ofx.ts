/**
 * BANK-LINES-1: a statement in OFX (1.x with open tags, 2.x as XML) or QFX, which
 * is the same. The standard names every part, so nobody is asked. A file that
 * ends before its end, or holds two accounts, is refused whole.
 */
import { isSeen } from './seen.js';
import {
  ownNumbers,
  plainMinor,
  refuseStatement,
  STATEMENT_LIMITS,
  statementDay,
  statementWords,
  tooMany,
  type StatementBalance,
  type StatementFile,
  type StatementLine,
} from './lines.js';

const OFX = /OFXHEADER|<OFX>|<\?OFX/iu;
/** Its text, or null for a file that is no OFX. */
export function ofxText(bytes: Uint8Array): string | null {
  if (!OFX.test(Buffer.from(bytes.subarray(0, 1024)).toString('latin1')))
    return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
/** A file that is no table is held as its text: OFX, or what was read from a
 * paper. Null for a table. */
export const heldText = (bytes: Uint8Array): string | null => {
  const start = Buffer.from(bytes.subarray(0, 64)).toString('latin1');
  return isSeen(start) ? new TextDecoder().decode(bytes) : ofxText(bytes);
};
/** The same text out of the cells it was held in, or null for a table. */
export function heldTextOfRows(
  rows: readonly { readonly cells: readonly unknown[] }[],
): string | null {
  const text = rows
    .map(({ cells }) => (typeof cells[0] === 'string' ? cells[0] : ''))
    .join('');
  return isSeen(text) || OFX.test(text.slice(0, 1024)) ? text : null;
}

const ENTITIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  amp: '&',
  nbsp: ' ',
};
const valueOf = (block: string, tag: string): string =>
  (new RegExp(`<${tag}>([^<\\r\\n]*)`, 'iu').exec(block)?.[1] ?? '')
    .trim()
    // Once, from left to right: "&amp;lt;" is "&lt;".
    .replaceAll(
      /&(lt|gt|quot|apos|amp|nbsp);/gu,
      (_, name: string) => ENTITIES[name]!,
    );
/** Where a tag stands first from there on, or -1. A plain search, once: a file
 * that repeats a tag and never closes it costs one walk through it. */
const tagAt = (text: string, tag: string, from = 0): number => {
  const plain = new RegExp(`<${tag}>`, 'giu');
  plain.lastIndex = from;
  return plain.exec(text)?.index ?? -1;
};
const dayOf = (text: string) => statementDay(text.slice(0, 8), 'yearFirst');

/** An amount, a day and their tags: far more than any balance takes. */
const BALANCE = 2000;

export function readOfx(
  text: string,
  /** How many decimals the currency of the file has; null for none we know. */
  placesOf: (currency: string) => number | null,
): StatementFile {
  if ((text.match(/<(?:CC)?STMTRS>/giu) ?? []).length !== 1)
    refuseStatement(
      'This file does not hold the statement of exactly one account.',
    );
  const listed = tagAt(text, '/BANKTRANLIST');
  const ends = listed < 0 ? -1 : tagAt(text, '/(?:CC)?STMTRS', listed);
  if (ends < 0 || !/<\/OFX>\s*$/iu.test(text))
    refuseStatement('This file ends before its end. Fetch it again.');
  // Every one that is opened is read up to the next, so none is lost.
  const blocks = text
    .split(/<STMTTRN>/iu)
    .slice(1)
    .map((block) => block.split(/<\/STMTTRN>|<\/BANKTRANLIST>/iu)[0]!);
  if (tagAt(text, 'STMTTRN', listed) >= 0)
    refuseStatement('A line stands after the end of the list in this file.');
  if (blocks.length > STATEMENT_LIMITS.lines) tooMany();
  const currency = valueOf(text, 'CURDEF').toUpperCase();
  const places = placesOf(currency);
  if (places === null)
    return refuseStatement(
      currency
        ? `The books know no currency “${currency.slice(0, 10)}”, which this file is in.`
        : 'This file does not say its currency.',
    );
  const empty: number[] = [];
  const lines = blocks.flatMap((block, index): StatementLine[] => {
    const row = index + 1;
    const written = valueOf(block, 'DTPOSTED');
    const day =
      dayOf(written) ??
      refuseStatement(
        `Line ${String(row)}: “${written.slice(0, 40)}” is no day.`,
        row,
      );
    // Its amount is not in the currency of the file. What it was before it was
    // changed into that (ORIGCURRENCY) is a note.
    const own = tagAt(block, 'CURRENCY');
    if (own >= 0) {
      const symbol = valueOf(
        block.slice(own).split(/<\/CURRENCY>|<ORIGCURRENCY>/iu)[0]!,
        'CURSYM',
      ).toUpperCase();
      if (symbol !== currency)
        refuseStatement(
          `Line ${String(row)} is in ${symbol.slice(0, 10) || 'a currency of its own'}, not in ${currency} as the file. Fetch the file as CSV or Excel, with the amounts in ${currency}.`,
          row,
        );
    }
    const corrects = valueOf(block, 'CORRECTFITID');
    if (corrects || valueOf(block, 'CORRECTACTION'))
      refuseStatement(
        `Line ${String(row)} corrects or deletes an earlier line${corrects ? ` (number ${corrects.slice(0, 40)})` : ''}, and is no line of its own. Fetch these days as CSV or Excel, where they stand as they are now.`,
        row,
      );
    const amount = plainMinor(valueOf(block, 'TRNAMT'), places);
    if (amount === 'twoWays')
      return refuseStatement(
        `Line ${String(row)}: “${valueOf(block, 'TRNAMT')}” can be read two ways, as thousands or as decimals. Fetch the file as CSV or Excel, where that is asked.`,
        row,
      );
    if (amount === null)
      return refuseStatement(
        `Line ${String(row)}: “${valueOf(block, 'TRNAMT').slice(0, 40)}” is no amount in ${currency}.`,
        row,
      );
    if (amount === 0n) {
      empty.push(row);
      return [];
    }
    const name = valueOf(block, 'NAME') || valueOf(block, 'PAYEE');
    const memo = valueOf(block, 'MEMO');
    const cheque = valueOf(block, 'CHECKNUM');
    return [
      {
        row,
        day,
        amount: amount.toString(),
        words: statementWords(
          [
            name,
            memo === name ? '' : memo,
            cheque ? `Cheque ${cheque}` : '',
          ].join(' '),
          STATEMENT_LIMITS.words,
        ),
        number:
          statementWords(valueOf(block, 'FITID'), STATEMENT_LIMITS.number) ||
          null,
      },
    ];
  });
  let closing: StatementBalance | null = null;
  const from = tagAt(text, 'LEDGERBAL');
  if (from >= 0) {
    if (tagAt(text, 'LEDGERBAL', from + 1) >= 0)
      refuseStatement('This file says its balance twice.');
    const ledger = text
      .slice(from, from + BALANCE)
      .split(/<\/LEDGERBAL>|<AVAILBAL>|<\/(?:CC)?STMTRS>/iu)[0]!;
    const amount = plainMinor(valueOf(ledger, 'BALAMT'), places);
    if (amount === 'twoWays')
      return refuseStatement(
        `The balance “${valueOf(ledger, 'BALAMT')}” of this file can be read two ways, as thousands or as decimals. Fetch the file as CSV or Excel.`,
      );
    const day = dayOf(valueOf(ledger, 'DTASOF'));
    const last = lines.reduce((a, b) => (b.day > a ? b.day : a), '');
    const through = dayOf(valueOf(text, 'DTEND'));
    if (amount !== null && day)
      closing = {
        amount: amount.toString(),
        day,
        ends: day === through || day === last,
      };
  }
  return { lines: ownNumbers(lines), empty, currency, closing };
}
