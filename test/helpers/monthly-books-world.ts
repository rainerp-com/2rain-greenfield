/**
 * BOOKS-MONTH-1: a company with books, an app that added the parts of a normal
 * month, and its pages as a person meets them: every press sends the fields of
 * the page's own form. Accounts and names are test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Pool } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const DRAFT = `${NS}:entity.bookkeeping_draft`;
export const repeats = (show = true): Json => ({
  kind: 'declareMonthlyBooks',
  part: 'repeatingJournal',
  entity: DRAFT,
  show,
});
export const baseAuthored = (): Json =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
export function booksChain(chain: readonly Json[], from = baseAuthored()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function booksAuthored(chain: readonly Json[]): Json {
  const applied = booksChain(chain);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { ...(applied.authored as Json), package: baseAuthored().package };
}

export const ACCOUNTS = [
  ['1000', 'cash', 'Till'],
  ['1010', 'cash', 'Bank'],
  ['1050', 'undeposited_funds', 'Undeposited funds'],
  ['1100', 'receivable', 'Accounts receivable'],
  ['2000', 'payable', 'Accounts payable'],
  ['2500', 'loan', 'Loan'],
  ['3000', 'owner_equity', 'Owner'],
  ['4000', 'revenue', 'Sales'],
  ['6000', 'expense', 'Rent'],
  ['6100', 'bank_fees', 'Bank fees'],
] as const;

/** The first day of the month `months` from this one, in UTC. */
export function firstOf(months: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1))
    .toISOString()
    .slice(0, 10);
}
export const today = () => new Date().toISOString().slice(0, 10);

export interface Page {
  readonly status: number;
  readonly html: string;
  readonly text: string;
  /** What the first form of the page would send now. */
  readonly fields: Readonly<Record<string, string>>;
}
const plain = (html: string) =>
  html
    .replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/\s+/gu, ' ');
const attribute = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
function fieldsOf(html: string): Record<string, string> {
  const form = /<form method="post">[\s\S]*?<\/form>/u.exec(html)?.[0] ?? '';
  const found: Record<string, string> = {};
  for (const [tag] of form.matchAll(/<input[^>]*>/gu)) {
    const name = attribute(tag, 'name');
    if (
      name &&
      (attribute(tag, 'type') !== 'checkbox' || / checked/u.test(tag))
    )
      found[name] = attribute(tag, 'value') ?? '';
  }
  for (const [select] of form.matchAll(/<select[\s\S]*?<\/select>/gu))
    found[attribute(select, 'name')!] =
      / value="([^"]*)" selected/u.exec(select)?.[1] ?? '';
  return found;
}

export async function withMonthlyBooks(
  slug: string,
  chain: readonly Json[],
  run: (w: Awaited<ReturnType<typeof worldOf>>) => Promise<void>,
) {
  const authored = booksAuthored(chain);
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        compiledApplication,
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      try {
        await run(await worldOf(app, pool, slug, databaseUrl));
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

type Lines = readonly (readonly [
  account: string,
  side: 'D' | 'C',
  amount: string,
])[];

async function worldOf(
  app: Awaited<ReturnType<typeof startComposedApplication>>,
  pool: Pool,
  slug: string,
  databaseUrl: string,
) {
  const world = worldOver(app.runtime, slug, databaseUrl, slug);
  const { tenantId, environmentId } = app.runtime.identity;
  await seedBusinessCalendar(pool, {
    tenantId,
    timeZone: 'UTC',
    boundary: '00:00',
  });
  /** Statements of the books' owner, in this tenant. */
  const asOwner = async <T extends object>(
    sql: string,
    values: readonly unknown[] = [],
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [tenantId, environmentId],
      );
      const { rows } = await client.query<T>(sql, [...values]);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const accounts = new Map<string, string>();
  const openBooks = async (company: string, start = firstOf(-8)) => {
    await asOwner('SELECT north_star_internal.ledger_provision_company($1)', [
      company,
    ]);
    await asOwner('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
      company,
      start,
    ]);
    for (const [code, kind, label] of ACCOUNTS) {
      const id = randomUUID();
      accounts.set(`${company} ${code}`, id);
      await asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [company, id, code, `northstar.ledger:role.${kind}`, label],
      );
    }
  };
  await openBooks(COMPANY);
  const { rows } = await pool.query<{
    plan: StorageTargetPayloadV1;
    id: string;
  }>(
    `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan, release_id AS id
       FROM platform.active_release_pointers WHERE tenant_id = $1`,
    [tenantId],
  );
  const storage = rows[0]!.plan;
  const table = (entityId: string) => {
    const entity = storage.entities.find((e) => e.entityId === entityId)!;
    const column = (id: string) =>
      `"${
        entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
        entity.derivedStateFields?.find((d) => d.fieldId === id)
          ?.physicalName ??
        storage.relations.find((r) => r.relationId === id)?.relationColumn
          .physicalName
      }"`;
    return { name: `north_star_module."${entity.physicalTableName}"`, column };
  };

  const listUrl = (
    entity: string,
    rest: Readonly<Record<string, string>> = {},
    company: string = COMPANY,
  ) =>
    `${app.baseUrl}/?${new URLSearchParams({
      surface: `${NS}:surface.${entity}_list`,
      [`${NS}:parameter.${entity}_list_legal_entity_scope`]: company,
      ...rest,
    }).toString()}`;
  const recordUrl = (
    entity: string,
    recordId: string,
    rest: Readonly<Record<string, string>> = {},
    company: string = COMPANY,
  ) =>
    `${app.baseUrl}/?${new URLSearchParams({
      surface: `${NS}:surface.${entity}_detail`,
      record: recordId,
      [`${NS}:parameter.${entity}_get_legal_entity_scope`]: company,
      ...rest,
    }).toString()}`;
  /** A page, or a press of its form; a press that sends elsewhere is followed. */
  const visit = async (
    at: string,
    body?: Readonly<Record<string, string>>,
    actor = 'manager',
  ): Promise<Page> => {
    const response = await fetch(at, {
      headers: {
        cookie: `northstar-demo-actor=${actor}`,
        ...(body && { origin: new URL(at).origin }),
      },
      ...(body && {
        method: 'POST',
        redirect: 'manual' as const,
        body: new URLSearchParams(body),
      }),
    });
    const next = response.headers.get('location');
    if (response.status === 303 && next)
      return visit(new URL(next, at).toString(), undefined, actor);
    const html = await response.text();
    const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
    return {
      status: response.status,
      html: main,
      text: plain(main),
      fields: fieldsOf(main),
    };
  };

  return {
    app,
    pool,
    world,
    tenantId,
    environmentId,
    releaseId: rows[0]!.id,
    asOwner,
    openBooks,
    storage,
    table,
    listUrl,
    recordUrl,
    visit,
    closeThrough: (day: string | null, company: string = COMPANY) =>
      setClosedThroughAsOwner(
        pool,
        'UPDATE platform.ledger_companies SET closed_through=$4 WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
        [tenantId, environmentId, company, day],
      ),
    /** A journal draft typed on its own form. */
    async journal(
      date: string,
      memo: string,
      lines: Lines,
      company: string = COMPANY,
    ) {
      const recordId = randomUUID();
      const made = async (local: string, input: Json) => {
        const done = await world.invoke(local, input as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      await made('bookkeeping_draft_create', {
        recordId,
        legalEntityId: company,
        relations: {},
        values: {
          [`${NS}:field.bookkeeping_draft_kind`]: `${NS}:option.bookkeeping_draft_kind_manual`,
          [`${NS}:field.bookkeeping_draft_currency`]: 'CAD',
          [`${NS}:field.bookkeeping_draft_date`]: date,
          [`${NS}:field.bookkeeping_draft_memo`]: memo,
        },
      });
      for (const [at, [account, side, amount]] of lines.entries())
        await made('bookkeeping_draft_line_create', {
          recordId: randomUUID(),
          legalEntityId: company,
          relations: {
            [`${NS}:relation.bookkeeping_draft_line_draft`]: recordId,
          },
          values: {
            [`${NS}:field.bookkeeping_draft_line_number`]: String(at + 1),
            [`${NS}:field.bookkeeping_draft_line_account_code`]: account,
            [`${NS}:field.bookkeeping_draft_line_side`]: `${NS}:option.bookkeeping_draft_line_side_${side === 'D' ? 'debit' : 'credit'}`,
            [`${NS}:field.bookkeeping_draft_line_amount`]: amount,
          },
        });
      return recordId;
    },
    /** Every live draft with this memo: its day, state and lines, by day. */
    async drafts(memo: string, company: string = COMPANY) {
      const head = table(DRAFT);
      const line = table(`${DRAFT}_line`);
      const f = (local: string) => `${NS}:field.bookkeeping_draft_${local}`;
      const { rows: found } = await pool.query<{
        id: string;
        day: string;
        state: string;
        lines: string[];
      }>(
        `SELECT h.record_id AS id, h.${head.column(f('date'))}::text AS day,
                split_part(h.${head.column(`${NS}:derived_state_field.machine.bookkeeping_draft_lifecycle`)}, 'draft_state_', 2) AS state,
                (SELECT array_agg(l.${line.column(f('line_account_code'))} || ' ' || upper(left(split_part(l.${line.column(f('line_side'))}, '_side_', 2), 1)) || ' ' || trim_scale(l.${line.column(f('line_amount'))})
                    ORDER BY l.${line.column(f('line_number'))}) FROM ${line.name} l
                  WHERE l.${line.column(`${NS}:relation.bookkeeping_draft_line_draft`)} = h.record_id) AS lines
           FROM ${head.name} h
          WHERE h.legal_entity_id = $1 AND h.${head.column(f('memo'))} = $2 AND h.archived_at IS NULL ORDER BY 2`,
        [company, memo],
      );
      return found;
    },
    accounts,
  };
}
export type MonthlyBooksWorld = Awaited<ReturnType<typeof worldOf>>;
