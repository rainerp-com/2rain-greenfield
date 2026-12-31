import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { issueAccountGuidance } from '../../apps/web/src/ledger-refusals.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { UNIT, UNIT_LINK } from './ledger-cost-object-fixture.js';
import {
  applicationFromFixture,
  CREDIT,
  CREDIT_LINES,
  NOTE,
  NOTE_LINES,
  openItemAuthored,
} from './open-item-fixture.js';
import { withEphemeralPostgres } from './postgres.js';

/**
 * JOB-MARK-1: bills (or invoices) whose lines name a record that collects costs
 * AND run over months. Every issue, run, early end, undo and void goes through
 * the gateway as a person confirms it; archiving a record is a storage step.
 */
const NS = 'northstar.app:';
export const RUN = `${NS}operation.bookkeeping_recognition_run`;
export const REVERSE = `${NS}operation.bookkeeping_recognition_reverse`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const role = (name: string) => `northstar.ledger:role.${name}`;
const note = (suffix: string) => `${NS}field.custom_fee_note_${suffix}`;
const credit = (suffix: string) => `${NS}field.custom_credit_note_${suffix}`;

export interface JobLine {
  readonly amount: string;
  readonly job?: string;
  readonly from?: string;
  readonly months?: number;
  /** BATCH-272: its tax code, where the bill has tax. */
  readonly code?: string;
  /** SHOP-RESULT-1A: the account kind of the line, and its other links. */
  readonly role?: string;
  readonly links?: Readonly<Record<string, string>>;
  /** Fields a test added to the line, by their IDs. */
  readonly values?: Readonly<Record<string, string>>;
}

function application(side: 'bill' | 'invoice', printedTax?: number) {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    ...(side === 'bill'
      ? {
          payable: true,
          spreadCosts: 'prepaid_expense' as const,
          ...(printedTax !== undefined && {
            tax: 'payable' as const,
            printedTax,
          }),
        }
      : {
          recognition: 'periods' as const,
          ...(printedTax !== undefined && { tax: 'receivable' as const }),
        }),
    extraPatches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope: 'line',
        relationId: UNIT_LINK,
        operationId: `${NS}operation.bookkeeping_draft_post`,
      },
      { kind: 'addLink', entity: NOTE_LINES, label: 'Unit', target: UNIT },
      { kind: 'addLink', entity: CREDIT_LINES, label: 'Unit', target: UNIT },
    ],
  });
  for (const rule of authored.openItemPostings as {
    openItemEntityId: string;
    counterRole: Record<string, unknown>;
  }[])
    if (rule.openItemEntityId === NOTE || rule.openItemEntityId === CREDIT)
      rule.counterRole = {
        ...rule.counterRole,
        costObjectLink: `${NS}relation.custom_${rule.openItemEntityId === NOTE ? 'fee' : 'credit'}_note_lines_unit`,
      };
  return applicationFromFixture({ authored, bindings });
}

export async function withJobMonths(
  tenantSlug: string,
  side: 'bill' | 'invoice',
  body: (world: Awaited<ReturnType<typeof build>>['steps']) => Promise<void>,
  /** BATCH-272: bills with tax, as the supplier prints it within so many cents.
   * An invoice prints none: 0 turns its tax on. */
  printedTax?: number,
  /** SHOP-RESULT-1A: another design with the same papers. */
  compiled = application(side, printedTax),
  options?: Parameters<typeof withEphemeralPostgres>[2],
) {
  await withEphemeralPostgres(
    tenantSlug,
    async ({ connection: c, pool }) => {
      const { app, steps } = await build(tenantSlug, side, c, pool, compiled);
      try {
        await body(steps);
      } finally {
        await app.close();
      }
    },
    options,
  );
}

type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

async function build(
  tenantSlug: string,
  side: 'bill' | 'invoice',
  c: Database['connection'],
  pool: Database['pool'],
  compiledApplication: ReturnType<typeof application>,
) {
  const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
  const app = await createComposedApplicationRuntime({
    capabilityOperationExecutorFactories: [
      INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
      RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
      ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
      ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
    ],
    compiledApplication,
    databaseUrl,
    tenantSlug,
    migrationsDirectory,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    // A list over an engine asks the plan of the storage, as a served app has it.
    documents: {},
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  const world = worldOver(app, String(c.database), databaseUrl, tenantSlug);
  const scope = Object.values(
    (
      await pool.query<{ t: string; e: string }>(
        'SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
        [tenantSlug],
      )
    ).rows[0]!,
  );
  const ok = async (pending: ReturnType<typeof world.invoke>) => {
    const result = await pending;
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  /** Statements as the database itself sees the tenant. */
  const trusted = async <R extends object>(
    statements: readonly (readonly [string, readonly unknown[]])[],
  ): Promise<R[]> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope,
      );
      let rows: R[] = [];
      for (const [text, values] of statements)
        ({ rows } = await client.query<R>(text, [...values]));
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** What a person reads of a refusal, or 'admitted'. */
  const said = (work: Promise<unknown>) =>
    work.then(
      () => 'admitted',
      (error: unknown) =>
        plainRefusalSentence(error) ??
        issueAccountGuidance(error) ??
        `${(error as Error).message} ${String((error as { subjectId?: string }).subjectId)}`,
    );

  const principal = await app.entry.run(MANAGER, (view) =>
    Promise.resolve(String(view.principalId)),
  );
  let codes = 0;
  const company = async () => {
    const id = randomUUID();
    codes += 1;
    await ok(
      world.invoke('legal_entity_create', {
        recordId: id,
        relations: {},
        values: {
          [`${NS}field.legal_entity_name`]: `Jobs ${String(codes)}`,
          [`${NS}field.legal_entity_code`]: `JOB${String(codes)}`,
          [`${NS}field.legal_entity_is_default`]: false,
          [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
      }),
    );
    await trusted([
      ['SELECT north_star_internal.ledger_provision_company($1)', [id]],
      [
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [id, '2000-01-01'],
      ],
    ]);
    for (const [code, kind] of side === 'bill'
      ? ([
          ['1400', 'prepaid_expense'],
          ['1500', 'fixed_asset'],
          ['2000', 'payable'],
          ['6000', 'expense'],
          ['6900', 'other_expense'],
        ] as const)
      : ([
          ['1100', 'receivable'],
          ['2400', 'deferred_revenue'],
          ['4000', 'revenue'],
          ['4100', 'other_income'],
        ] as const))
      await pool.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$5)',
        [...scope, id, code, role(kind)],
      );
    return id;
  };
  const party = randomUUID();
  await ok(
    world.invoke('custom_account_create', {
      recordId: party,
      values: { [`${NS}field.custom_account_name`]: 'Party' },
      relations: {},
    }),
  );
  const job = async (owner: string, name: string) => {
    const recordId = randomUUID();
    await ok(
      world.invoke('custom_unit_create', {
        recordId,
        legalEntityId: owner,
        values: { [`${NS}field.custom_unit_name`]: name },
        relations: {},
      }),
    );
    return recordId;
  };
  const unitTable = async () => {
    const [found] = await trusted<{ tbl: string; col: string }>([
      [
        `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
           jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
             'northstar.compiler:projection-family.storage-target')->'entities') s
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
        [...scope, UNIT],
      ],
    ]);
    return found!;
  };
  const archive = async (id: string) => {
    const { tbl, col } = await unitTable();
    await pool.query(
      `UPDATE north_star_module.${escapeIdentifier(tbl)} SET ${escapeIdentifier(col)}=now() WHERE record_id=$1`,
      [id],
    );
  };
  const document = async (
    type: 'fee_note' | 'credit_note',
    owner: string,
    day: string,
    lines: readonly JobLine[],
    invoice?: string,
    printed?: string,
    links: Readonly<Record<string, string>> = {},
    /** Fields a test added to the paper, by their IDs. */
    values: Readonly<Record<string, string>> = {},
  ) => {
    const field = type === 'fee_note' ? note : credit;
    const recordId = randomUUID();
    await ok(
      world.invoke(`custom_${type}_create`, {
        recordId,
        legalEntityId: owner,
        values: {
          [field('name')]: 'Paper',
          [field('currency')]: 'CAD',
          [field('document_date')]: day,
          ...(printed && { [field('tax_as_printed')]: printed }),
          ...values,
        },
        relations: {
          [`${NS}relation.custom_${type}_account`]: party,
          ...(invoice && {
            [`${NS}relation.custom_credit_note_credits_invoice`]: invoice,
          }),
          ...links,
        },
      }),
    );
    const ids: { recordId: string; revision: number }[] = [];
    for (const line of lines) {
      const id = randomUUID();
      await ok(
        world.invoke(`custom_${type}_lines_create`, {
          recordId: id,
          legalEntityId: owner,
          values: {
            [field('lines_line_number')]: String(ids.length + 1),
            [field('lines_amount')]: line.amount,
            [field('lines_item')]:
              type === 'credit_note' && !line.role
                ? 'Credit'
                : role(line.role ?? (side === 'bill' ? 'expense' : 'revenue')),
            ...(line.code && { [field('lines_tax_code')]: line.code }),
            ...(line.from && { [field('lines_recognize_from')]: line.from }),
            ...(line.months !== undefined && {
              [field('lines_recognition_periods')]: String(line.months),
            }),
            ...line.values,
          },
          relations: {
            [`${NS}relation.custom_${type}_lines_parent`]: recordId,
            ...(line.job && {
              [`${NS}relation.custom_${type}_lines_unit`]: line.job,
            }),
            ...line.links,
          },
        }),
      );
      ids.push({ recordId: id, revision: 1 });
    }
    const issueOperation = `custom_${type}_action_issue`;
    const preview = () =>
      previewPosting(pool, world, issueOperation, recordId, owner);
    return {
      recordId,
      lineIds: ids.map((line) => line.recordId),
      preview,
      review: () =>
        app.entry.run(MANAGER, (view) =>
          app.operationGateway
            .prepareIssueConfirmation(
              view,
              `${NS}operation.${issueOperation}`,
              recordId,
              owner,
            )
            .then(({ review }) => review),
        ),
      issue: async (total: string) =>
        ok(
          world.invoke(issueOperation, {
            recordId,
            expectedRevision: 1,
            arguments: {
              total,
              postingDigest: (await preview()).postingDigest,
              lineSetDigest: openItemLineSetDigest(ids),
            },
          }),
        ),
      /** MONEY-ASKS-1: `said` is the reason and the answer; none by a step. */
      void: (said: Readonly<Record<string, string>> = {}) =>
        ok(
          world.invoke(`custom_${type}_action_void`, {
            recordId,
            expectedRevision: 2,
            arguments: said,
          }),
        ),
    };
  };
  /** The page's review of a run, an early end or an undo, and its yes. */
  const press = async (operationId: string, owner: string, ends?: string) =>
    app.entry.run(MANAGER, async (view) => {
      const { review, grant } =
        await app.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          owner,
          owner,
          undefined,
          undefined,
          true,
          ends,
        );
      const result = await app.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          idempotencyKey: randomUUID(),
          confirmationGrant: grant,
        },
        app.operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(result.outcome, 'succeeded');
      return review;
    });
  const NET = `sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)`;
  const FROM = `FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
     JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
     LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
       (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)`;
  const figures = async (sql: string, values: readonly unknown[]) =>
    Object.fromEntries(
      (
        await pool.query<{ name: string; net: string }>(sql, [
          ...scope,
          ...values,
        ])
      ).rows.map((r) => [r.name, Number(r.net)]),
    );
  /** Net debit in cents per account and job; `-` where a line names none. */
  const books = (owner: string, names: Readonly<Record<string, string>> = {}) =>
    figures(
      `SELECT a.account_code||' '||coalesce($4::jsonb->>(s.members->0->>'recordId'),'-') AS name, ${NET}::text AS net ${FROM}
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1 HAVING ${NET}<>0 ORDER BY 1`,
      [
        owner,
        JSON.stringify(
          Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k])),
        ),
      ],
    );
  /** Net debit in cents of one job, by month. */
  const byMonth = (owner: string, record: string) =>
    figures(
      `SELECT to_char(x.accounting_date,'YYYY-MM') AS name, ${NET}::text AS net ${FROM}
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND s.members->0->>'recordId'=$4
        GROUP BY 1 HAVING ${NET}<>0 ORDER BY 1`,
      [owner, record],
    );
  return {
    app,
    steps: {
      app,
      databaseUrl,
      world,
      pool,
      scope,
      principal,
      party,
      said,
      trusted,
      company,
      job,
      archive,
      unitTable,
      document,
      press,
      runAll: async (owner: string, times: number) => {
        for (let n = 0; n < times; n += 1) await press(RUN, owner);
      },
      books,
      byMonth,
    },
  };
}
