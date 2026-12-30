/**
 * MOVE-IN-1: a business that buys, stocks and sells (the shipped starter) and
 * whose owner added "Open bills at the start day" to its customer invoices and
 * its supplier bills. The words of the trade are this test's only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { moveInDesign, NS } from './move-in-design.js';
import { initialOf } from './three-in-one-setup.js';
import { pageText } from './visible-text.js';

export { BILL, INVOICE, NS } from './move-in-design.js';
export const START = '2026-01-15';
export const DAY_BEFORE = '2026-01-14';

const attribute = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, 'u')
    .exec(tag)?.[1]
    ?.replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
/** What the button that says yes would send, unchanged. */
export const formOf = (html: string): Record<string, string> => {
  const form =
    [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
      .map(([one]) => one)
      .find((one) => one.includes('name="confirmToken"')) ?? '';
  return Object.fromEntries(
    [...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
      const name = attribute(tag, 'name');
      return name ? [[name, attribute(tag, 'value') ?? '']] : [];
    }),
  );
};
/** The column of what is left to pay, as the design names it. */
export const LEFT = 'asked.outstanding';
/** Rows pasted on the page of a list, all in one currency. */
export const pastedBills = (
  rows: readonly (readonly string[])[],
  total = '',
): Record<string, string> => ({
  importAction: 'paste',
  pasted: rows.map((r) => r.join('\t')).join('\r\n'),
  [`currency:${LEFT}`]: 'CAD',
  [`total:${LEFT}`]: total,
});
export interface BillsPage {
  readonly status: number;
  readonly html: string;
  readonly text: string;
}

export async function moveInWorld(
  connection: Readonly<Record<string, unknown>>,
  pool: Pool,
  tenantSlug: string,
  /** BATCH-272: the same business with more changes of its owner's. */
  design = moveInDesign(),
  /** Design data that no change kind writes. */
  place?: Parameters<typeof initialOf>[1],
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const app = await startComposedApplication({
    compiledApplication: initialOf(design, place).compiled,
    port: 0,
    tenantSlug,
    databaseUrl,
  });
  const world = worldOver(app.runtime, tenantSlug, databaseUrl, tenantSlug);
  const { rows } = await pool.query<{ t: string; e: string }>(
    'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
  );
  const scope = [rows[0]!.t, rows[0]!.e] as const;
  const party = async (
    number: string,
    name: string,
    recordId: string = randomUUID(),
  ) => {
    const result = await world.invoke('party_create', {
      recordId,
      relations: {},
      values: {
        [`${NS}field.party_number`]: number,
        [`${NS}field.party_name`]: name,
      },
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const books = async (company: string = COMPANY, start = START) => {
    await pool.query(
      `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start=EXCLUDED.books_start`,
      [...scope, company, start],
    );
    await pool.query(
      'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [...scope, company],
    );
    for (const [code, kind] of [
      ['1000', 'cash'],
      ['1050', 'undeposited_funds'],
      ['1100', 'receivable'],
      ['2000', 'payable'],
      ['3900', 'opening_balance'],
      ['4000', 'revenue'],
    ] as const)
      await pool.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
        [...scope, company, code, `northstar.ledger:role.${kind}`],
      );
  };
  const url = (local: string, open = true, company: string = COMPANY) => {
    const at = new URL('/', app.baseUrl);
    at.searchParams.set('surface', `${NS}surface.${local}_list`);
    at.searchParams.set(
      `${NS}parameter.${local}_list_legal_entity_scope`,
      company,
    );
    if (!open) return at;
    const page = new URL('/', app.baseUrl);
    page.searchParams.set('importFile', `${NS}surface.${local}_list`);
    page.searchParams.set('importCompany', company);
    return page;
  };
  const answer = async (
    at: URL,
    body?: Record<string, string>,
    actor = 'manager',
  ): Promise<BillsPage> => {
    const response = await fetch(at, {
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: at.origin }),
      },
      ...(body && {
        method: 'POST',
        redirect: 'manual' as const,
        body: new URLSearchParams(body),
      }),
    });
    const html = await response.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return { status: response.status, html: main, text: pageText(main) };
  };
  /** One account's debits less credits, in cents. */
  const net = async (company: string = COMPANY) =>
    Object.fromEntries(
      (
        await pool.query<{ code: string; net: string }>(
          `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0`,
          [company],
        )
      ).rows.map((r) => [r.code, Number(r.net)]),
    );
  const without = async (
    permissionId: string,
    check: () => Promise<void>,
  ): Promise<void> => {
    const set = (to: string) =>
      pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`,
        [permissionId],
      );
    assert.ok((await set('clock_timestamp()')).rowCount, permissionId);
    try {
      await check();
    } finally {
      await set('NULL');
    }
  };
  return {
    app,
    world,
    pool,
    scope,
    party,
    books,
    net,
    list: (local: string, actor?: string) =>
      answer(url(local, false), undefined, actor),
    open: (local: string, actor?: string, company?: string) =>
      answer(url(local, true, company), undefined, actor),
    /** The page of one record. */
    record: (local: string, recordId: string) => {
      const at = new URL('/', app.baseUrl);
      at.searchParams.set('surface', `${NS}surface.${local}_detail`);
      at.searchParams.set('record', recordId);
      at.searchParams.set(
        `${NS}parameter.${local}_get_legal_entity_scope`,
        COMPANY,
      );
      return answer(at);
    },
    /** Paste rows and have them checked. */
    read: (
      local: string,
      rows: readonly (readonly string[])[],
      total = '',
      actor?: string,
      more: Readonly<Record<string, string>> = {},
    ) => answer(url(local), { ...pastedBills(rows, total), ...more }, actor),
    /** Press the button of what a check shows. */
    confirm: (
      local: string,
      review: BillsPage,
      change: Readonly<Record<string, string>> = {},
      actor?: string,
    ) => {
      assert.match(review.html, /confirmToken/u, review.text);
      return answer(url(local), { ...formOf(review.html), ...change }, actor);
    },
    /** Take back one import of a list. */
    takeBack: (local: string, done: BillsPage) =>
      answer(url(local), {
        importAction: 'takeBack',
        importId: /name="importId" value="([^"]+)"/u.exec(done.html)?.[1] ?? '',
      }),
    /** “Who owes us” as of today. */
    owed: () =>
      answer(
        new URL(`/?openAccounts=receivable&company=${COMPANY}`, app.baseUrl),
      ),
    /** One right, taken from everybody meanwhile. */
    without,
    withoutIssue(
      local: string,
      check: () => Promise<void>,
      action: 'issue' | 'void' = 'issue',
    ) {
      const { permissionId } = (
        moveInDesign().authored.operations as {
          operationId: string;
          permission?: { targetId: string };
          permissionId?: string;
        }[]
      )
        .filter(
          (o) => o.operationId === `${NS}operation.${local}_action_${action}`,
        )
        .map((o) => ({
          permissionId: o.permission?.targetId ?? o.permissionId,
        }))[0]!;
      return without(permissionId!, check);
    },
    close: () => app.close(),
  };
}
