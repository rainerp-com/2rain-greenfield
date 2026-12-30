/**
 * TOGETHER-1: three companies of one owner, with a pair's accounts, own entries
 * and a list that places their accounts, all invented by the tests.
 */
import { randomUUID } from 'node:crypto';

import { today, type OwnBillsWorld } from './own-company-bills-world.js';
import { booksReportUrl, reportRows } from './source-report-designs.js';
import { PLACES, placesField } from './together-designs.js';

type Json = Record<string, unknown>;

/** The world with three companies: two of them trade, one keeps to itself. */
export async function harbour(w: OwnBillsWorld, { paint = false } = {}) {
  const isle = randomUUID();
  await w.company(isle, 'Isle Nobody Names');
  await w.openBooks(isle);
  const account = async (
    company: string,
    code: string,
    kind: string,
    label: string,
  ) => {
    const id = randomUUID();
    w.accounts.set(`${company} ${code}`, id);
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [company, id, code, `northstar.ledger:role.${kind}`, label],
    );
  };
  for (const company of [w.shop, w.rental, isle]) {
    await account(company, '1910', 'other_current_asset', 'Owed by partner');
    await account(
      company,
      '2510',
      'other_current_liability',
      'Owed to partner',
    );
  }
  await account(w.rental, '4500', 'revenue', 'Quay fees');
  // A bill finds its account by itself only where there is one of its kind.
  if (paint) await account(w.rental, '6500', 'expense', 'Paint');
  const entry = (
    company: string,
    lines: readonly (readonly [string, 'D' | 'C', number])[],
    currency = 'CAD',
  ) =>
    w.asOwner(
      `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$6,$4,$5,NULL)`,
      [
        w.releaseId,
        company,
        JSON.stringify({ civil: today() }),
        JSON.stringify(
          lines.map(([code, side, amount]) => ({
            accountId: w.accounts.get(`${company} ${code}`),
            side,
            amount,
          })),
        ),
        { operationReceiptId: randomUUID(), entryOrdinal: 1 },
        currency,
      ],
    );
  const codes = new Map(
    (
      await w.pool.query<{ id: string; code: string }>(
        `SELECT record_id::text AS id,${w.table(w.id('entity', 'legal_entity')).column(w.id('field', 'legal_entity_code'))} AS code
           FROM ${w.table(w.id('entity', 'legal_entity')).name}`,
      )
    ).rows.map((row) => [row.id, row.code]),
  );
  /** The company's own press: which of its accounts stand for the other one. */
  const pair = async (one: string, other: string) => {
    const { rows } = await w.pool.query<{ revision: number }>(
      `SELECT revision::int AS revision FROM ${w.table(w.id('entity', 'legal_entity')).name} WHERE record_id=$1`,
      [one],
    );
    await w.succeeded('bookkeeping_intercompany_designate', {
      recordId: one,
      expectedRevision: rows[0]!.revision,
      arguments: {
        counterpartyCode: codes.get(other)!,
        dueFromCode: '1910',
        dueToCode: '2510',
      },
    });
  };
  const place = async (company: string, number: string, line: string) => {
    const recordId = randomUUID();
    await w.succeeded(`${PLACES}_create`, {
      recordId,
      legalEntityId: company,
      values: {
        [placesField('number')]: number,
        [placesField('stands_on')]: line,
      },
      relations: {},
    });
    return recordId;
  };
  const read = async (
    report: Json,
    time = { from: `${today().slice(0, 4)}-01-01`, through: today() },
  ) => {
    const page = await w.visit(
      booksReportUrl(w.app.baseUrl, report, w.shop, time),
    );
    return { ...page, rows: reportRows(page.html) };
  };
  return { isle, account, entry, pair, place, read };
}
