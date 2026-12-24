/**
 * CREDIT-AHEAD-1 on PostgreSQL: hires billed 28 days ahead at 100.00 a day,
 * 400.00 a week or 1,000.00 for 28 days, with a waiver of 12 %, onto an
 * invoice whose lines a credit note can take back. Hires are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { escapeIdentifier } from 'pg';

import { BillingPlansSchema } from '../../packages/canonical-model/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  AHEAD,
  AHEAD_PLAN,
  AHEAD_RATES,
  BRINGS_INVOICE,
} from './credit-ahead-plan.js';
import { hireInvoices, publishedEarlier } from './hire-invoices.js';
import {
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
  type Hires,
  type HiresOptions,
} from './rate-hires.js';

export { AHEAD, BRINGS_INVOICE };
const NS = 'northstar.app:';
export const AGREED = '2026-05-04T10:00';
type Books = Awaited<ReturnType<typeof hireInvoices>>;
type Hire = Pick<Awaited<ReturnType<Hires['hire']>>, 'recordId' | 'post'>;
const CREDIT = 'custom_hire_credit';
const PRESS = {
  compositionAction: `${NS}action.custom_hires_hire_credit_unused_generate`,
};

/** Where the record type of a link is stored. */
async function storedAt(pool: Hires['pool'], relationId: string) {
  const {
    rows: [at],
  } = await pool.query<{ table: string; column: string; company: string }>(
    `SELECT e->>'physicalTableName' AS table, r#>>'{relationColumn,physicalName}' AS column,
            e#>>'{legalEntity,column}' AS company
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links l USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links k USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs b ON b.content_hash = k.chunk_hash AND b.artifact_kind = 'projectionChunk'
      CROSS JOIN LATERAL (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb AS plan) x
      CROSS JOIN LATERAL jsonb_array_elements(x.plan->'relations') r
      CROSS JOIN LATERAL jsonb_array_elements(x.plan->'entities') e
      WHERE l.projection_family_id = 'northstar.compiler:projection-family.storage-target'
        AND r->>'relationId' = $1 AND e->>'entityId' = r->>'sourceEntityId'`,
    [relationId],
  );
  assert.ok(at, 'no stored link ' + relationId);
  return {
    table: `north_star_module.${escapeIdentifier(at.table)}`,
    column: escapeIdentifier(at.column),
    company: escapeIdentifier(at.company),
  };
}
/** One stored link of these records (null: of every live one), by record. */
async function storedLinks(
  pool: Hires['pool'],
  relationId: string,
  records: readonly string[] | null,
): Promise<ReadonlyMap<string, string>> {
  const { table, column } = await storedAt(pool, relationId);
  const { rows } = await pool.query<{ id: string; link: string }>(
    `SELECT record_id::text AS id, ${column}::text AS link FROM ${table}
      WHERE archived_at IS NULL AND ($1::uuid[] IS NULL OR record_id = ANY($1))`,
    [records],
  );
  return new Map(rows.map(({ id, link }) => [id, link]));
}

/** What a person does with a hire billed ahead, and what stands afterwards. */
function aheadSteps({ pool, world, hire, customer }: Hires, books: Books) {
  let parties = 0;
  const seen = async (on: Hire) => {
    const task = await on.post(PRESS);
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec(task.html)?.[1];
    if (!taskToken) return { shown: words(task.html), taskToken: undefined };
    const { html } = await on.post({
      ...PRESS,
      taskToken,
      taskStage: 'prepare',
    });
    return {
      shown: words(html),
      taskToken,
      preparedId: /name="preparedId" value="([^"]+)"/u.exec(html)?.[1],
    };
  };
  /** The button's review, and its Confirm. */
  const review = async (on: Hire) => {
    const { shown, taskToken, preparedId } = await seen(on);
    assert.ok(taskToken && preparedId, `not offered: ${shown.slice(-1500)}`);
    const confirm = async () =>
      words(
        (
          await on.post({
            ...PRESS,
            taskToken,
            preparedId,
            taskStage: 'confirm',
          })
        ).html,
      );
    return { shown, confirm };
  };
  /** The button's live credit lines of one hire: [invoice line, cents]. */
  const drafted = async (on: Hire) => {
    const { rows } = await pool.query<{ line: string; credit: string }>(
      `SELECT line_id::text AS line, item_id::text AS credit FROM platform.open_item_supplied_lines
        WHERE supply_key LIKE '["$unused",%' AND supply_key::jsonb->>2=$1 AND released_at IS NULL ORDER BY supplied_at, line_id`,
      [on.recordId],
    );
    // The link as the credit line itself stores it.
    const stored = await storedLinks(
      pool,
      `${NS}relation.${CREDIT}_lines_invoice_line`,
      rows.map(({ line }) => line),
    );
    const found = await Promise.all(
      rows.map(async ({ line, credit }) => {
        const row = await world.read(CREDIT + '_lines', line);
        return {
          line,
          credit,
          invoiceLine: stored.get(line) ?? '',
          cents: Math.round(
            Number(row.values[`${NS}field.${CREDIT}_lines_amount`]) * 100,
          ),
        };
      }),
    );
    return found;
  };
  const amounts = async (on: Hire) =>
    (await drafted(on)).map((line) => line.cents).sort((a, b) => b - a);
  const balance = async (type: string, id: string) =>
    Number((await world.read(type, id)).values[`${NS}field.${type}_balance`]);
  const useOn = async (
    type: string,
    source: string,
    invoice: string,
    amount: number,
  ) =>
    books.invoke(type.replace('custom_', 'custom_use_') + '_create', {
      recordId: source,
      expectedRevision: await books.revision(type, source),
      arguments: {
        lines: [
          {
            applicationId: randomUUID(),
            target: invoice,
            amount: String(amount),
          },
        ],
      },
    });
  /** Issue of one draft of the button: the newest, or the one of `invoice`. */
  const issueOnly = async (on: Hire, invoiceLines?: readonly string[]) => {
    const lines = await drafted(on);
    const credit = (
      invoiceLines
        ? lines.find((line) => invoiceLines.includes(line.invoiceLine))
        : lines.at(-1)
    )!.credit;
    const own = lines.filter((line) => line.credit === credit);
    const total = own.reduce((sum, line) => sum + line.cents, 0) / 100;
    await books.issueAll(
      credit,
      own.map((line) => line.line),
      null,
      String(total),
      CREDIT,
    );
    return { credit, total };
  };
  /** The same, used on its invoice as far as that owes anything: the two
   * operations its page confirms in one press. */
  const issueUsed = async (
    on: Hire,
    invoice: string,
    invoiceLines?: readonly string[],
  ) => {
    const { credit, total } = await issueOnly(on, invoiceLines);
    const owed = await balance('custom_hire_invoice', invoice);
    if (owed) await useOn(CREDIT, credit, invoice, Math.min(total, owed));
    return credit;
  };
  type Billed = Hire & Pick<Awaited<ReturnType<Hires['hire']>>, 'lines'>;
  const issueCredit = (on: Hire & { readonly invoice: string }) =>
    issueUsed(on, on.invoice);
  return {
    seen,
    review,
    drafted,
    amounts,
    issueCredit,
    issueOnly,
    /** The draft of one of the hire's invoices, issued and used on it. */
    issueFor: async (on: Billed, invoice: string) =>
      issueUsed(
        on,
        invoice,
        (await on.lines(invoice)).map(({ line }) => line),
      ),
    /** The invoices the button's credits name, each once. */
    creditedInvoices: async (on: Billed) => {
      const billed = await on.lines();
      return [
        ...new Set(
          (await drafted(on)).map(
            ({ invoiceLine }) =>
              billed.find(({ line }) => line === invoiceLine)!.invoice,
          ),
        ),
      ].sort();
    },
    balance,
    /** Billed ahead, each invoice issued once its 28 days had passed, and only
     * then said to have come back after `back` days. */
    late: async (
      type: HireRule,
      back: number,
      party?: string,
      {
        periods = 1,
        swapped,
      }: {
        readonly periods?: number;
        /** The day another one went out for the first. */
        readonly swapped?: number;
      } = {},
    ) => {
      const customerId =
        party ?? (await customer(`Hire customer ${String(++parties)}`));
      const on = await hire(type, AGREED, 90, customerId);
      const returned = await on.out(null);
      if (swapped !== undefined) await returned.exchange(swapped * DAY);
      const invoices: string[] = [];
      for (let period = 0; period < periods; period += 1) {
        const from = Math.max(period * 28, swapped ?? 0) * DAY;
        await on.elapsed(from + 2 * HOUR);
        await on.generate();
        const lines = (await on.lines()).filter(
          ({ invoice }) => !invoices.includes(invoice),
        );
        const { invoice } = lines[0]!;
        invoices.push(invoice);
        await on.elapsed((period + 1) * 28 * DAY + HOUR);
        const total = lines.reduce((sum, line) => sum + Number(line.cents), 0);
        await books.issueAll(
          invoice,
          lines.map((line) => line.line),
          ['2026-06-01', '2026-06-29'][period]!,
          String(total / 100),
        );
      }
      const lines = await on.lines();
      const moved = { at: periods * 28 + 1 };
      await returned(moved.at * DAY);
      /** The recorded return, corrected to so many days after the hand-over. */
      const correct = async (days: number) => {
        await on.correct({
          end: (days - moved.at) * DAY,
          ...(swapped !== undefined && { last: true as const }),
        });
        moved.at = days;
        await on.elapsed((periods * 28 + 12) * DAY);
      };
      await correct(back);
      const line = (cents: string) => lines.find((l) => l.cents === cents)!;
      return {
        ...on,
        customerId,
        invoice: invoices[0]!,
        invoices,
        time: line('100000'),
        fee: line('12000'),
        correct,
      };
    },
    /** Takes a draft credit off again: its lines, then itself. */
    removeDraft: async (on: Hire) => {
      const lines = await drafted(on);
      const { credit } = lines[0]!;
      for (const [type, id] of [
        ...lines.map((line) => [CREDIT + '_lines', line.line] as const),
        [CREDIT, credit] as const,
      ])
        await books.invoke(type + '_archive', {
          recordId: id,
          expectedRevision: await books.revision(type, id),
        });
    },
    /** Voids a credit that is used nowhere. */
    voidUnused: async (credit: string) =>
      books.invoke(CREDIT + '_action_void', {
        recordId: credit,
        expectedRevision: await books.revision(CREDIT, credit),
        arguments: {},
      }),
    /** Takes a credit off its invoice again, then voids it. */
    voidCredit: async (credit: string) => {
      const link = `${NS}relation.custom_use_hire_credit_credit`;
      const uses = await storedLinks(pool, link, null);
      const applicationIds = [...uses].flatMap(([id, to]) =>
        to === credit ? [id] : [],
      );
      await books.invoke('custom_use_hire_credit_archive', {
        recordId: credit,
        expectedRevision: await books.revision(CREDIT, credit),
        arguments: { applicationIds },
      });
      await books.invoke(CREDIT + '_action_void', {
        recordId: credit,
        expectedRevision: await books.revision(CREDIT, credit),
        arguments: {},
      });
    },
    /** Fixture state: nobody holds this right any more. */
    withdrawRight: async (permission: string) => {
      const { rowCount } = await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
          WHERE permission_id=$1 AND revoked_at IS NULL`,
        [`${NS}permission.${permission}`],
      );
      assert.ok(rowCount, `nobody held ${permission}`);
    },
    /** Fixture state no action makes: the invoice belongs to a second company. */
    toOtherCompany: async (invoice: string) => {
      const { table, company } = await storedAt(
        pool,
        `${NS}relation.custom_hire_invoice_customer`,
      );
      const client = await pool.connect();
      try {
        await client.query('SET session_replication_role = replica');
        const { rowCount } = await client.query(
          `UPDATE ${table} SET ${company}=gen_random_uuid() WHERE record_id=$1`,
          [invoice],
        );
        assert.equal(rowCount, 1);
        await client.query('RESET session_replication_role');
      } finally {
        client.release();
      }
    },
    /** Something of the customer's, issued and used on the invoice. */
    use: async (
      type: 'custom_hire_payment' | 'custom_goodwill',
      party: string,
      invoice: string,
      amount: string,
    ) => {
      const id = randomUUID();
      const field = (name: string) => `${NS}field.${type}_${name}`;
      const goodwill = type === 'custom_goodwill';
      await books.invoke(type + '_create', {
        recordId: id,
        legalEntityId: COMPANY,
        values: {
          [field('name')]: 'By hand',
          [field('currency')]: 'CAD',
          [field('document_date')]: '2026-06-02',
          ...(!goodwill && { [field('amount')]: amount }),
        },
        relations: { [`${NS}relation.${type}_customer`]: party },
      });
      const lines: string[] = [];
      if (goodwill) {
        lines.push(randomUUID());
        await books.invoke(type + '_lines_create', {
          recordId: lines[0],
          legalEntityId: COMPANY,
          values: {
            [field('lines_amount')]: amount,
            [field('lines_line_number')]: '1',
          },
          relations: { [`${NS}relation.${type}_lines_parent`]: id },
        });
      }
      await books.issueAll(id, lines, null, amount, type);
      await useOn(type, id, invoice, Number(amount));
      return id;
    },
  };
}
export interface AheadWorld extends ReturnType<typeof aheadSteps> {
  readonly hires: Hires;
  readonly books: Books;
  /** Publishes the prices again, for a rule made again. */
  readonly publish: (version: string) => Promise<void>;
}
export const withAheadHires = (
  name: string,
  type: HireRule,
  run: (world: AheadWorld) => Promise<void>,
  options: HiresOptions = {},
) =>
  withHires(
    name,
    [BRINGS_INVOICE, type],
    false,
    async (hires) => {
      const { pool, world, hire, app } = hires;
      const publish = async (version = 'a') => {
        const plan = await app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            Promise.resolve(
              BillingPlansSchema.parse(
                (view.projections.surface.payload as { billingPlans: unknown })
                  .billingPlans,
              ).find((p) => p.id === AHEAD_PLAN)!,
            ),
        );
        // Prices are published through the rule's own action, on a hire's page.
        const { recordId } = await hire(type, AGREED, 90);
        const succeeded = (result: { outcome: string }) =>
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const revision = async () =>
          (await world.read(type.local, recordId)).revision;
        succeeded(
          await world.invoke(`${type.local}_update`, {
            recordId,
            expectedRevision: await revision(),
            patch: {
              [`${NS}field.${type.local}_billing_proposal`]: JSON.stringify({
                schemaVersion: 'northstar.billing-rate-table/v1',
                version,
                currency: 'CAD',
                selector: { kind: 'base' },
                planDigest: compileRatePlan(plan).digest,
                effectiveFrom: '2020-01-01T00:00:00.000Z',
                values: AHEAD_RATES,
              }),
            },
          }),
        );
        succeeded(
          await world.invoke(`${type.local}_billing_publish`, {
            recordId,
            expectedRevision: await revision(),
          }),
        );
        await publishedEarlier({ pool });
      };
      await publish();
      const books = await hireInvoices({ app, pool, world });
      await pool.query(
        "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'1050','northstar.ledger:role.undeposited_funds',true,'1050')",
        books.scope,
      );
      await run({ hires, books, publish, ...aheadSteps(hires, books) });
    },
    { onTestClock: true, credits: true, ...options },
  );
