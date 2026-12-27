/**
 * LEDGER-FILE-1: two companies with books of their own, a rental company and a
 * repair shop, and their ledger pages taken as files. Every name and amount is
 * invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ACCOUNTS, NS, type MonthlyBooksWorld } from './monthly-books-world.js';

export type Entry = readonly [code: string, side: 'D' | 'C', cents: number];

/** The cells of a file, by row; the mark in front is taken off. */
export function cellsOf(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/u, '');
  for (let at = 0; at < source.length; at += 1) {
    const sign = source[at]!;
    if (quoted) {
      if (sign !== '"') cell += sign;
      else if (source[at + 1] === '"') {
        cell += '"';
        at += 1;
      } else quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === ',' || sign === '\n') {
      rows.at(-1)!.push(cell);
      cell = '';
      if (sign === '\n') rows.push([]);
    } else if (sign !== '\r') cell += sign;
  }
  rows.pop();
  return rows;
}
/** 1234.50 as 123450; a cell that is no plain figure is a fault. */
export function cents(cell: string): number {
  assert.match(cell, /^-?\d+\.\d\d$/u, `not a plain amount: ${cell}`);
  return Number(cell.replace('.', ''));
}
export const sum = (values: readonly number[]) =>
  values.reduce((all, one) => all + one, 0);

export async function ledgerFileWorld(w: MonthlyBooksWorld) {
  const company = async (code: string, name: string) => {
    const id = randomUUID();
    const made = await w.world.invoke('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [`${NS}:field.legal_entity_code`]: code,
        [`${NS}:field.legal_entity_name`]: name,
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    await w.openBooks(id, '2024-01-01');
    return id;
  };
  const write = (
    owner: string,
    day: string,
    lines: readonly Entry[],
    currency = 'CAD',
    source?: { readonly type: string; readonly record: string },
  ) =>
    w.asOwner(
      "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$4,$5,$6,NULL)",
      [
        w.releaseId,
        owner,
        JSON.stringify({ civil: day }),
        currency,
        JSON.stringify(
          lines.map(([code, side, amount]) => ({
            accountId: w.accounts.get(`${owner} ${code}`),
            side,
            amount,
          })),
        ),
        {
          operationReceiptId: randomUUID(),
          entryOrdinal: 1,
          ...(source && {
            sourceTypeId: source.type,
            recordId: source.record,
            sourceHeaderRevision: 1,
          }),
        },
      ],
    );
  const get = async (
    parameters: Readonly<Record<string, string>>,
    actor = 'manager',
  ) => {
    const response = await fetch(
      `${w.app.baseUrl}/?${new URLSearchParams(parameters).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
    );
    // `text()` would take the mark in front of the file off.
    const text = Buffer.from(await response.arrayBuffer()).toString('utf8');
    return {
      status: response.status,
      text,
      file:
        response.headers
          .get('content-disposition')
          ?.match(/^attachment; filename="([^"]+)"$/u)?.[1] ?? null,
      cells: () => cellsOf(text),
    };
  };
  /** A report of the company page, as a page or as a file. */
  const report = (
    owner: string,
    query: string,
    inquiry: Readonly<Record<string, string>>,
    file = true,
    actor = 'manager',
  ) =>
    get(
      {
        surface: `${NS}:surface.legal_entity_detail`,
        record: owner,
        inquiry: `${NS}:query.bookkeeping_${query}`,
        ...Object.fromEntries(
          Object.entries(inquiry).map(([k, v]) => [`inquiry.${k}`, v]),
        ),
        ...(file && { export: 'csv' }),
      },
      actor,
    );
  const whole = (
    owner: string,
    ask: Readonly<Record<string, string>> = {},
    actor = 'manager',
  ) => get({ wholeLedger: 'csv', company: owner, ...ask }, actor);
  /** More accounts than one page of the trial balance shows. */
  const manyAccounts = async (owner: string, many: number) => {
    const codes = Array.from({ length: many }, (_, at) => String(7000 + at));
    for (const code of codes) {
      const id = randomUUID();
      w.accounts.set(`${owner} ${code}`, id);
      await w.asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [owner, id, code, 'northstar.ledger:role.expense', `Cost ${code}`],
      );
    }
    return codes;
  };
  return { ...w, company, write, get, report, whole, manyAccounts, ACCOUNTS };
}
export type LedgerFileWorld = Awaited<ReturnType<typeof ledgerFileWorld>>;

/** The rows of the whole ledger, by name of the column. */
export function ledgerRows(cells: readonly (readonly string[])[]) {
  const head = cells.findIndex((row) => row[0] === 'Currency');
  assert.ok(head > 0, 'the file has no heading');
  const names = cells[head]!;
  return cells
    .slice(head + 1)
    .map(
      (row) =>
        Object.fromEntries(
          names.map((name, at) => [name, row[at] ?? '']),
        ) as Record<
          | 'Currency'
          | 'Account code'
          | 'Account name'
          | 'Line'
          | 'Date'
          | 'Entry number'
          | 'Journal'
          | 'Words'
          | 'Came from'
          | 'Debit'
          | 'Credit'
          | 'Balance',
          string
        >,
    );
}
