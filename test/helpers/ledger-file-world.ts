/**
 * LEDGER-FILE-1: two companies with books of their own, a rental company and a
 * repair shop, and their ledger read whole by the engine, as the person who
 * asks. Every name and amount is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type {
  LedgerFileHead,
  LedgerFileLimits,
  LedgerFileRequest,
  LedgerFileRow,
} from '../../packages/postgres-provider/src/ledger-file-read.js';
import { ACCOUNTS, NS, type MonthlyBooksWorld } from './monthly-books-world.js';
import { withoutTags } from './visible-text.js';

export type Entry = readonly [code: string, side: 'D' | 'C', cents: number];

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
  /** One page of a report of the company page: the cells of its rows. */
  const page = async (
    owner: string,
    query: string,
    inquiry: Readonly<Record<string, string>>,
  ) => {
    const response = await fetch(
      `${w.app.baseUrl}/?${new URLSearchParams({
        surface: `${NS}:surface.legal_entity_detail`,
        record: owner,
        inquiry: `${NS}:query.bookkeeping_${query}`,
        ...Object.fromEntries(
          Object.entries(inquiry).map(([k, v]) => [`inquiry.${k}`, v]),
        ),
      }).toString()}`,
      { headers: { cookie: 'northstar-demo-actor=manager' } },
    );
    const text = await response.text();
    assert.equal(response.status, 200);
    return [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, row]) =>
      [...row!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) =>
        withoutTags(cell!).trim(),
      ),
    );
  };
  const files = w.app.runtime.ledgerFiles;
  const as = <T>(
    actor: string,
    work: (view: Parameters<typeof files.whole>[0]) => Promise<T>,
  ) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      work,
    );
  /** The whole ledger as the engine hands it on: its head, then its rows. */
  const whole = async (
    company: string,
    ask: Omit<LedgerFileRequest, 'company'> = {},
    actor = 'manager',
    limits?: LedgerFileLimits,
    each?: (part: number) => unknown,
  ) => {
    const rows: LedgerFileRow[] = [];
    let head: LedgerFileHead | null = null;
    let parts = 0;
    const answer = await as(actor, (view) =>
      files.whole(
        view,
        { company, ...ask },
        {
          start(found) {
            head = found;
          },
          async rows(more) {
            rows.push(...more);
            parts += 1;
            await each?.(parts);
          },
        },
        limits,
      ),
    );
    return { answer, head: head as LedgerFileHead | null, rows, parts };
  };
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
  return {
    ...w,
    company,
    write,
    page,
    as,
    files,
    whole,
    manyAccounts,
    ACCOUNTS,
  };
}
export type LedgerFileWorld = Awaited<ReturnType<typeof ledgerFileWorld>>;
