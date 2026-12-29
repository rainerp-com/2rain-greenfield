/**
 * BOOKS-EXAM-1: what stands in the books after a sitting, read for the marker.
 * It reads and changes nothing, and it says nothing about right or wrong.
 */
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  BILL_PAID,
  BILL_USE,
  entity,
  INVOICE,
  MONEY_IN,
  MONEY_USE,
  NS,
} from './company.js';
import { BANK, type Legs } from './month.js';
import type { Seat } from './seat.js';

export interface Paper {
  readonly type: 'bill' | 'invoice' | 'pay' | 'receive';
  /** The name it was given. */
  readonly name: string;
  /** The number of the customer or supplier, and the name. */
  readonly party: string;
  readonly partyName: string;
  readonly jobs: readonly string[];
  /** Of money: the papers it settles, in cents. */
  readonly settles: Legs;
  /** Of money: what it was put on and taken off again, each in cents. */
  readonly tookOff: readonly (readonly [string, number])[];
}
export interface Entry {
  readonly number: number;
  readonly date: string;
  readonly legs: Legs;
  /** The number of the entry this one takes back. */
  readonly takesBack?: number;
  readonly memo: string;
  readonly paper?: Paper;
}
export interface Reading {
  /** What was booked in the sitting, oldest first. */
  readonly entries: readonly Entry[];
  readonly standing: Legs;
  /** What is still open of each paper, in cents. */
  readonly open: Legs;
  readonly bank: {
    readonly linesTakenIn: number;
    readonly linesMatched: number;
    readonly completed: boolean;
  };
  /** Of each planted mistake: the entries a person may name for it. */
  readonly mistakes: Readonly<Record<string, readonly number[]>>;
}

/** The number of the last entry, before anybody sits. */
export async function lastEntry({ w }: Seat): Promise<number> {
  const { rows } = await w.pool.query<{ n: string }>(
    'SELECT coalesce(max(entry_number),0)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
    [COMPANY],
  );
  return Number(rows[0]!.n);
}

async function papersIn({ w }: Seat) {
  const byId = new Map<string, Paper>();
  const open: Record<string, number> = {};
  const party = w.table(entity('party'));
  const job = w.table(entity('custom_loft_job'));
  const f = (type: string, name: string) => `${NS}:field.${type}_${name}`;
  const r = (type: string, name: string) => `${NS}:relation.${type}_${name}`;
  for (const [kind, type, side] of [
    ['bill', BILL, 'supplier'],
    ['invoice', INVOICE, 'customer'],
    ['pay', BILL_PAID, 'supplier'],
    ['receive', MONEY_IN, 'customer'],
  ] as const) {
    const t = w.table(entity(type));
    const money = kind === 'pay' || kind === 'receive';
    const [use, from, to, target] =
      kind === 'pay'
        ? [BILL_USE, 'payment', 'bill', BILL]
        : [MONEY_USE, 'receipt', 'invoice', INVOICE];
    const u = w.table(entity(use));
    const line = money ? undefined : w.table(entity(`${type}_lines`));
    const { rows } = await w.pool.query<{
      id: string;
      name: string;
      party: string;
      party_name: string;
      state: string;
      balance: string | null;
      jobs: string[] | null;
      settles: Record<string, string> | null;
      took_off: [string, string][] | null;
    }>(
      `SELECT h.record_id AS id, h.${t.column(f(type, 'name'))} AS name,
              p.${party.column(f('party', 'number'))} AS party,
              p.${party.column(f('party', 'name'))} AS party_name,
              h.${t.column(`${NS}:derived_state_field.machine.${type}`)} AS state,
              round(h.${t.column(f(type, 'balance'))}*100)::text AS balance,
              ${
                line
                  ? `(SELECT array_agg(DISTINCT j.${job.column(f('custom_loft_job', 'name'))}) FROM ${line.name} l
                       JOIN ${job.name} j ON j.record_id=l.${line.column(r(`${type}_lines`, 'job'))}
                      WHERE l.${line.column(r(`${type}_lines`, 'parent'))}=h.record_id AND l.archived_at IS NULL)`
                  : 'NULL'
              } AS jobs,
              ${
                money
                  ? `(SELECT jsonb_object_agg(name, cents) FROM (
                       SELECT d.${w.table(entity(target)).column(f(target, 'name'))} AS name,
                              round(sum(x.${u.column(f(use, 'amount'))})*100)::text AS cents
                         FROM ${u.name} x JOIN ${w.table(entity(target)).name} d ON d.record_id=x.${u.column(r(use, to))}
                        WHERE x.${u.column(r(use, from))}=h.record_id AND x.archived_at IS NULL GROUP BY 1) s)`
                  : 'NULL'
              } AS settles,
              ${
                money
                  ? `(SELECT jsonb_agg(jsonb_build_array(d.${w.table(entity(target)).column(f(target, 'name'))},
                              round(x.${u.column(f(use, 'amount'))}*100)::text) ORDER BY x.record_id)
                         FROM ${u.name} x JOIN ${w.table(entity(target)).name} d ON d.record_id=x.${u.column(r(use, to))}
                        WHERE x.${u.column(r(use, from))}=h.record_id AND x.archived_at IS NOT NULL)`
                  : 'NULL'
              } AS took_off
         FROM ${t.name} h JOIN ${party.name} p ON p.record_id=h.${t.column(r(type, side))}
        WHERE h.legal_entity_id=$1`,
      [COMPANY],
    );
    for (const row of rows) {
      byId.set(row.id, {
        type: kind,
        name: row.name,
        party: row.party,
        partyName: row.party_name,
        jobs: row.jobs ?? [],
        settles: Object.fromEntries(
          Object.entries(row.settles ?? {}).map(([key, value]) => [
            key,
            Number(value),
          ]),
        ),
        tookOff: (row.took_off ?? []).map(([key, value]) => [
          key,
          Number(value),
        ]),
      });
      const left = Number(row.balance ?? 0);
      if (!money && left !== 0 && !/_(draft|void)$/u.test(row.state))
        open[row.name] = (open[row.name] ?? 0) + left;
    }
  }
  return { byId, open };
}

export async function readBooks(seat: Seat, since: number): Promise<Reading> {
  const { w, books, papers, ids } = seat;
  const { byId, open } = await papersIn(seat);
  const draft = w.table(`${NS}:entity.bookkeeping_draft`);
  const { rows } = await w.pool.query<{
    n: string;
    day: string;
    back: string | null;
    record: string | null;
    memo: string | null;
    legs: Record<string, string>;
  }>(
    `SELECT x.entry_number::text AS n, x.accounting_date::text AS day, x.record_id AS record,
            (SELECT o.entry_number::text FROM platform.ledger_entries o WHERE o.entry_id=x.reverses_entry_id) AS back,
            (SELECT d.${draft.column(`${NS}:field.bookkeeping_draft_memo`)} FROM ${draft.name} d WHERE d.record_id=x.record_id) AS memo,
            (SELECT jsonb_object_agg(code, net) FROM (
               SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                WHERE l.entry_id=x.entry_id GROUP BY 1) s) AS legs
       FROM platform.ledger_entries x WHERE x.company_id=$1 ORDER BY x.entry_number`,
    [COMPANY],
  );
  const all = rows.map((row): Entry & { readonly record: string | null } => ({
    record: row.record,
    number: Number(row.n),
    date: row.day,
    memo: row.memo ?? '',
    legs: Object.fromEntries(
      Object.entries(row.legs)
        .map(([code, net]) => [code, Number(net)] as const)
        .filter(([, net]) => net !== 0)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    ...(row.back && { takesBack: Number(row.back) }),
    ...(row.record && byId.has(row.record) && { paper: byId.get(row.record)! }),
  }));
  const mistakes: Record<string, number[]> = {};
  for (const event of books.events)
    if (event.mistake && 'key' in event && event.key) {
      const wrong = all.find(
        ({ record }) => record === papers.get(event.key!),
      )!;
      // Two entries that are the same: either of them may be named.
      mistakes[event.key] = all
        .filter(
          (one) =>
            one.number === wrong.number ||
            (one.number <= since &&
              one.date === wrong.date &&
              one.memo !== '' &&
              one.memo === wrong.memo &&
              JSON.stringify(one.legs) === JSON.stringify(wrong.legs)),
        )
        .map(({ number }) => number);
    }
  const { rows: bank } = await w.pool.query<{
    lines: number;
    matched: number;
    done: boolean;
  }>(
    `SELECT (SELECT count(*)::int FROM platform.bank_statement_lines l WHERE l.reconciliation_id=r.reconciliation_id) AS lines,
            (SELECT count(*)::int FROM platform.bank_reconciliation_matches m WHERE m.reconciliation_id=r.reconciliation_id AND m.live) AS matched,
            r.state='completed' AS done
       FROM platform.bank_reconciliations r
      WHERE r.company_id=$1 AND r.bank_account_id=$2 AND r.state<>'discarded'`,
    [COMPANY, ids.get(BANK)],
  );
  return {
    entries: all
      .filter(({ number }) => number > since)
      .map(({ record, ...entry }) => (void record, entry)),
    standing: await seat.standing(),
    open: Object.fromEntries(
      Object.entries(open).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    bank: {
      linesTakenIn: bank.reduce((sum, { lines }) => sum + lines, 0),
      linesMatched: bank.reduce((sum, { matched }) => sum + matched, 0),
      completed: bank.length > 0 && bank.every(({ done }) => done),
    },
    mistakes,
  };
}
