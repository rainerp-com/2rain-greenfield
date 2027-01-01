/**
 * BOOKS-MONTH-1: a company with books, an app that added the parts of a normal
 * month, and its pages as a person meets them: every press sends the fields of
 * the page's own form. Accounts and names are test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import {
  startComposedApplication,
  type ComposedApplicationServerOptions,
} from '../../apps/api/src/composition-root.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  booksAuthored,
  DRAFT,
  NS,
  type Json,
} from './monthly-books-designs.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { pageText } from './visible-text.js';

export * from './monthly-books-designs.js';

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
/** The calendar of the books here. Their assistant reads the same one, as it
 * does for whoever signs in: with another zone "today" is two days each evening. */
export const BOOKS_CALENDAR = {
  timeZone: 'UTC',
  businessDayBoundary: '00:00:00',
} as const;
export const today = () => new Date().toISOString().slice(0, 10);

export interface Page {
  readonly status: number;
  readonly html: string;
  readonly text: string;
  /** What the first form of the page would send now. */
  readonly fields: Readonly<Record<string, string>>;
}
const attribute = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
export function fieldsOf(html: string): Record<string, string> {
  // One without an address of its own, or that of the ticked rows.
  const form =
    /<form method="post"(?:>| action="[^"]*"[^>]*>(?=<input type="hidden" name="tickButton"))[\s\S]*?<\/form>/u.exec(
      html,
    )?.[0] ?? '';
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
  run: (w: MonthlyBooksWorld) => Promise<void>,
  {
    authored = booksAuthored(chain),
    booksStart = firstOf(-8),
    ...more
  }: Pick<
    ComposedApplicationServerOptions,
    | 'assistantModel'
    | 'assistantRunsAtOnce'
    | 'formFill'
    | 'documentDemoScanner'
    | 'paymentServices'
  > & {
    /** The same company on another base, as it is before its changes. */
    authored?: ReturnType<typeof booksAuthored>;
    /** The first day of the books, for a company whose papers have fixed days. */
    booksStart?: string;
  } = {},
) {
  const compiledApplication = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      if (more.documentDemoScanner)
        await pool.query(
          `ALTER DATABASE "${String(c.database)}" SET north_star.isolated_document_demo = 'on'`,
        );
      const app = await startComposedApplication({
        compiledApplication,
        databaseUrl,
        port: 0,
        tenantSlug: slug,
        ...more,
      });
      try {
        await run({
          ...(await worldOf(app, pool, slug, databaseUrl, booksStart)),
          compiledApplication,
          databaseUrl,
          /** For a second start on the same database, with another design. */
          connection: { databaseUrl, tenantSlug: slug },
        });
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
  booksStart: string,
) {
  const world = worldOver(app.runtime, slug, databaseUrl, slug);
  const { tenantId, environmentId } = app.runtime.identity;
  await seedBusinessCalendar(pool, {
    tenantId,
    timeZone: BOOKS_CALENDAR.timeZone,
    boundary: BOOKS_CALENDAR.businessDayBoundary,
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
  await openBooks(COMPANY, booksStart);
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
      text: pageText(main),
      fields: fieldsOf(main),
    };
  };

  return {
    databaseUrl,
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
      /** CURRENCY-1: another currency than that of the books. */
      currency = 'CAD',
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
          [`${NS}:field.bookkeeping_draft_currency`]: currency,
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
    async supplier(name: string) {
      const recordId = randomUUID();
      const done = await world.invoke('party_create', {
        recordId,
        relations: {},
        values: {
          [`${NS}:field.party_number`]: name.replaceAll(' ', '-').toUpperCase(),
          [`${NS}:field.party_name`]: name,
        },
      } as never);
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return recordId;
    },
    /** A document of these types, issued into the books on its own form's way. */
    async issue(
      type: string,
      recordId: string,
      account?: string,
      company: string = COMPANY,
      actor = 'manager',
      /** CURRENCY-1: what the bank shows on that account, in its own currency. */
      moved?: string,
    ) {
      const operationId = `${NS}:operation.${type}_action_issue`;
      return app.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        async (view) => {
          const { review, grant } =
            await app.runtime.operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              recordId,
              company,
              undefined,
              account,
              true,
              undefined,
              undefined,
              moved,
            );
          const done = await app.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: review.input,
              idempotencyKey: randomUUID(),
              confirmationGrant: grant,
            },
            app.runtime.operationMediation.issueInvocation(view, 'UI'),
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return review.summary;
        },
      );
    },
    /** An issued supplier bill of one line. */
    async bill(
      supplier: string,
      name: string,
      amount: string,
      date = today(),
      company: string = COMPANY,
      /** BATCH-272: its tax code, where bills have tax. */
      code?: string,
      /** TICK-ACT-1: another type of bill of the same shape. */
      type = 'custom_office_bill',
      /** CURRENCY-1: another currency than that of the books. */
      currency = 'CAD',
    ) {
      const own = (local: string) => `${NS}:field.${type}_${local}`;
      const recordId = randomUUID();
      const made = async (local: string, input: Json) => {
        const done = await world.invoke(local, input as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      await made(`${type}_create`, {
        recordId,
        legalEntityId: company,
        values: {
          [own('name')]: name,
          [own('currency')]: currency,
          [own('document_date')]: date,
        },
        relations: { [`${NS}:relation.${type}_supplier`]: supplier },
      });
      await made(`${type}_lines_create`, {
        recordId: randomUUID(),
        legalEntityId: company,
        values: {
          [own('lines_line_number')]: '1',
          [own('lines_item')]: name,
          [own('lines_amount')]: amount,
          ...(code && { [own('lines_tax_code')]: code }),
        },
        relations: {
          [`${NS}:relation.${type}_lines_parent`]: recordId,
        },
      });
      await this.issue(type, recordId, undefined, company);
      return recordId;
    },
    /** Every document of a type: name, amount, still open, and its state. */
    async documents(entityId: string) {
      const t = table(entityId);
      const local = entityId.slice(entityId.indexOf('.', 12) + 1);
      const f = (name: string) =>
        t.column(`${entityId.replace(':entity.', ':field.')}_${name}`);
      const { rows: found } = await pool.query<{
        id: string;
        name: string;
        total: string | null;
        balance: string | null;
        state: string;
      }>(
        `SELECT record_id AS id, ${f('name')} AS name, trim_scale(${f('total')})::text AS total,
                trim_scale(${f('balance')})::text AS balance,
                ${t.column(`${entityId.replace(':entity.', ':derived_state_field.machine.')}`)} AS state
           FROM ${t.name} ORDER BY 2, 3`,
      );
      // The release's own verification leaves records of every type.
      return found
        .filter((row) => !/^V-[a-p]{64}$/u.test(row.name))
        .map((row) => ({
          ...row,
          state: row.state.split(`${local}_`).at(-1)!,
        }));
    },
    /** What each account stands at, in cents, debit less credit. */
    async books(company: string = COMPANY) {
      const { rows: found } = await pool.query<{ code: string; net: string }>(
        `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
          WHERE l.company_id = $1 GROUP BY 1 ORDER BY 1`,
        [company],
      );
      return Object.fromEntries(found.map((r) => [r.code, r.net]));
    },
    async entries() {
      const { rows: found } = await pool.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM platform.ledger_entries',
      );
      return Number(found[0]!.n);
    },
  };
}
export type MonthlyBooksWorld = Awaited<ReturnType<typeof worldOf>> & {
  /** What the application was started with, for a test that changes it. */
  readonly compiledApplication: ReturnType<typeof rentalApplication>;
  readonly databaseUrl: string;
  readonly connection: {
    readonly databaseUrl: string;
    readonly tenantSlug: string;
  };
};
