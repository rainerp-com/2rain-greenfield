/**
 * BILL-ACCOUNT-1: a bill of the office whose lines say their account, in the
 * application a person opens, and small companies that keep 6000 Operating
 * expenses and 6050 Rent, both of the kind Expense. Accounts are put in place at
 * storage level; every issue, void and run is confirmed through the gateway.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { issueAccountGuidance } from '../../apps/web/src/ledger-refusals.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { openItemApplication } from './open-item-fixture.js';
import { withEphemeralPostgres } from './postgres.js';

const NS = 'northstar.app:';
const ISSUE = `${NS}operation.custom_fee_note_action_issue`;
export const CREDIT_ISSUE = `${NS}operation.custom_credit_note_action_issue`;
const role = (name: string) => `northstar.ledger:role.${name}`;
const field = (suffix: string) => `${NS}field.custom_fee_note_${suffix}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const EXPENSE = role('expense');
export const OTHER_EXPENSE = role('other_expense');
export const REVENUE = role('revenue');

export interface Line {
  readonly amount: string;
  readonly account?: string;
  readonly role?: string;
  readonly from?: string;
  readonly until?: string;
  readonly months?: number;
}

export async function saidAccountWorld(
  slug: string,
  run: (world: Awaited<ReturnType<typeof bench>>) => Promise<void>,
  /** A bill with costs over months; a customer's invoice with income over
   * months and its credit note; a bill without months; or one with machines. */
  kind: 'spread' | 'sold' | 'plain' | 'machines' = 'spread',
): Promise<void> {
  await withEphemeralPostgres(slug, async ({ connection: c, pool }) => {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const app = await createComposedApplicationRuntime({
      capabilityOperationExecutorFactories: [
        INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
        RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
        ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
        ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
      ],
      compiledApplication: openItemApplication({
        posting: true,
        ...(kind === 'sold'
          ? { recognition: 'endDate' as const }
          : {
              payable: true as const,
              ...(kind === 'machines' && { machines: true as const }),
              ...(kind === 'spread' && {
                spreadCosts: 'prepaid_expense' as const,
              }),
            }),
        lineAccounts: true,
      }),
      databaseUrl,
      tenantSlug: slug,
      migrationsDirectory,
      inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
      localDemoIdentity: true,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    });
    try {
      await run(
        await bench(
          app,
          pool,
          String(c.database),
          databaseUrl,
          slug,
          kind === 'sold',
        ),
      );
    } finally {
      await app.close();
    }
  });
}

async function bench(
  app: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0]['pool'],
  database: string,
  databaseUrl: string,
  slug: string,
  sold: boolean,
) {
  const world = worldOver(app, database, databaseUrl, slug);
  const scope = Object.values(
    (
      await pool.query<{ t: string; e: string }>(
        'SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
        [slug],
      )
    ).rows[0]!,
  );
  const ok = async (pending: ReturnType<typeof world.invoke>) => {
    const result = await pending;
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const said = (work: Promise<unknown>) =>
    work.then(
      () => 'admitted',
      (error: unknown) =>
        plainRefusalSentence(error) ??
        issueAccountGuidance(error) ??
        (error as Error).message,
    );
  /** Statements as the database itself sees the tenant. */
  const trusted = async <R extends object>(
    ...statements: readonly (readonly [string, readonly unknown[]])[]
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope,
      );
      let rows: R[] = [];
      for (const [sql, values] of statements)
        ({ rows } = await client.query<R>(sql, [...values]));
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const account = async (
    owner: string,
    code: string,
    kind: string,
    label: string,
    active = true,
  ) => {
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6,$7)',
      [...scope, owner, code, role(kind), active, label],
    );
  };
  const change = async (
    owner: string,
    code: string,
    set: string,
    to: unknown,
  ) => {
    const { rowCount } = await pool.query(
      `UPDATE platform.ledger_accounts SET ${set}=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
      [...scope, owner, code, to],
    );
    assert.equal(rowCount, 1);
  };
  const supplier = randomUUID();
  await ok(
    world.invoke('custom_account_create', {
      recordId: supplier,
      values: { [`${NS}field.custom_account_name`]: 'Supplier' },
      relations: {},
    }),
  );
  let codes = 0;
  /** A review, and the yes to exactly what it showed. */
  const prepared = async (
    operationId: string,
    record: string,
    owner: string,
    ends?: string,
  ) =>
    app.entry.run(MANAGER, async (view) => {
      const { review, grant } =
        await app.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          record,
          owner,
          undefined,
          undefined,
          true,
          ends,
        );
      return {
        review,
        confirm: () =>
          app.entry.run(MANAGER, (later) =>
            app.operationGateway.invoke(
              later,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                idempotencyKey: randomUUID(),
                confirmationGrant: grant,
              },
              app.operationMediation.issueInvocation(later, 'UI'),
            ),
          ),
      };
    });
  const press = async (operation: string, owner: string, ends?: string) => {
    const { confirm } = await prepared(
      `${NS}operation.bookkeeping_recognition_${operation}`,
      owner,
      owner,
      ends,
    );
    assert.equal((await confirm()).outcome, 'succeeded');
  };
  return {
    app,
    supplier,
    pool,
    ok,
    said,
    account,
    /** 6000, 6050 unless `rent` is false, 6900, 1400 and 2000. */
    company: async ({ rent = true } = {}) => {
      const id = randomUUID();
      await ok(
        world.invoke('legal_entity_create', {
          recordId: id,
          relations: {},
          values: {
            [`${NS}field.legal_entity_name`]: `Office ${++codes}`,
            [`${NS}field.legal_entity_code`]: `OFF${codes}`,
            [`${NS}field.legal_entity_is_default`]: false,
            [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
          },
        }),
      );
      await trusted(
        ['SELECT north_star_internal.ledger_provision_company($1)', [id]],
        [
          'SELECT north_star_internal.ledger_set_books_start($1,$2)',
          [id, '2000-01-01'],
        ],
      );
      if (sold) {
        await account(id, '1100', 'receivable', 'Receivables');
        await account(id, '2400', 'deferred_revenue', 'Deferred income');
        await account(id, '4000', 'revenue', 'Sales');
        await account(id, '4010', 'revenue', 'Hire');
        await account(id, '4500', 'other_income', 'Other income');
        return id;
      }
      await account(id, '1400', 'prepaid_expense', 'Prepaid expenses');
      await account(id, '2000', 'payable', 'Payables');
      await account(id, '6000', 'expense', 'Operating expenses');
      if (rent) await account(id, '6050', 'expense', 'Rent');
      await account(id, '6900', 'other_expense', 'Other expenses');
      return id;
    },
    /** Closes the books through a day, as the ledger's own function does. */
    close: (owner: string, day: string) =>
      trusted(
        [
          `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
             event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
           VALUES ($1,$2,'northstar.ledger','closedThrough',$3,1,'close','period',NULL,$4,0,0,gen_random_uuid(),gen_random_uuid())`,
          [...scope, owner, day],
        ],
        [
          'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
          [owner, day],
        ],
      ),
    active: (owner: string, code: string, to: boolean) =>
      change(owner, code, 'active', to),
    renumber: (owner: string, code: string, to: string) =>
      change(owner, code, 'account_code', to),
    /** The account the company's map names for a kind. */
    assign: (owner: string, kind: string, code: string) =>
      pool.query(
        `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_code,kind_role_id)=($1,$2,$3,$4,$5)`,
        [...scope, owner, code, role(kind)],
      ),
    /** Two accounts kept for dealings with another company. */
    setAside: (owner: string, other: string, from: string, to: string) =>
      pool.query(
        `INSERT INTO platform.ledger_intercompany_accounts(tenant_id,environment_id,company_id,counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
         SELECT $1,$2,$3,$4,(SELECT account_id FROM platform.ledger_accounts WHERE (company_id,account_code)=($3,$5)),
                (SELECT account_id FROM platform.ledger_accounts WHERE (company_id,account_code)=($3,$6)),gen_random_uuid(),(SELECT invocation_id FROM platform.trust_action_invocations LIMIT 1)`,
        [...scope, owner, other, from, to],
      ),
    bill: async (
      owner: string,
      day: string,
      lines: readonly Line[],
      currency = 'CAD',
    ) => {
      const recordId = randomUUID();
      await ok(
        world.invoke('custom_fee_note_create', {
          recordId,
          legalEntityId: owner,
          values: {
            [field('name')]: 'Office',
            [field('currency')]: currency,
            [field('document_date')]: day,
          },
          relations: { [`${NS}relation.custom_fee_note_account`]: supplier },
        }),
      );
      for (const [at, line] of lines.entries())
        await ok(
          world.invoke('custom_fee_note_lines_create', {
            recordId: randomUUID(),
            legalEntityId: owner,
            values: {
              [field('lines_line_number')]: String(at + 1),
              [field('lines_amount')]: line.amount,
              // '': the person chose no kind.
              [field('lines_item')]:
                line.role === ''
                  ? null
                  : (line.role ?? (sold ? REVENUE : EXPENSE)),
              ...(line.account && {
                [field('lines_account_number')]: line.account,
              }),
              ...(line.from && { [field('lines_recognize_from')]: line.from }),
              ...(line.until && {
                [field('lines_recognize_until')]: line.until,
              }),
              ...(line.months !== undefined && {
                [field('lines_recognition_periods')]: String(line.months),
              }),
            },
            relations: {
              [`${NS}relation.custom_fee_note_lines_parent`]: recordId,
            },
          }),
        );
      const review = () => prepared(ISSUE, recordId, owner);
      return {
        recordId,
        review: async () => (await review()).review,
        reviewed: async () => (await review()).confirm,
        issue: async (total: string) => {
          const { review: shown, confirm } = await review();
          assert.equal(
            (shown.input.arguments as { total: string }).total.replace(
              /\.?0+$/u,
              '',
            ),
            total,
          );
          return confirm();
        },
        void: () =>
          world.invoke('custom_fee_note_action_void', {
            recordId,
            expectedRevision: 2,
            arguments: {},
          }),
      };
    },
    /** A credit note for an invoice, which it names, or for none (`null`): of
     * one amount, or of a line for each amount and account. */
    credit: async (
      owner: string,
      day: string,
      invoice: string | null,
      taken: string | readonly (readonly [amount: string, code: string])[],
      code?: string,
    ) => {
      const credit = `${NS}field.custom_credit_note_`;
      const recordId = randomUUID();
      await ok(
        world.invoke('custom_credit_note_create', {
          recordId,
          legalEntityId: owner,
          values: {
            [`${credit}name`]: 'Credit',
            [`${credit}currency`]: 'CAD',
            [`${credit}document_date`]: day,
          },
          relations: {
            [`${NS}relation.custom_credit_note_account`]: supplier,
            ...(invoice && {
              [`${NS}relation.custom_credit_note_credits_invoice`]: invoice,
            }),
          },
        }),
      );
      const rows = typeof taken === 'string' ? [[taken, code] as const] : taken;
      for (const [at, [amount, account]] of rows.entries())
        await ok(
          world.invoke('custom_credit_note_lines_create', {
            recordId: randomUUID(),
            legalEntityId: owner,
            values: {
              [`${credit}lines_line_number`]: String(at + 1),
              [`${credit}lines_amount`]: amount,
              [`${credit}lines_item`]: 'Credit',
              ...(account && { [`${credit}lines_account_number`]: account }),
            },
            relations: {
              [`${NS}relation.custom_credit_note_lines_parent`]: recordId,
            },
          }),
        );
      const review = () => prepared(CREDIT_ISSUE, recordId, owner);
      return {
        recordId,
        review,
        issue: async () => (await review()).confirm(),
        void: () =>
          world.invoke('custom_credit_note_action_void', {
            recordId,
            expectedRevision: 2,
            arguments: {},
          }),
      };
    },
    /** Books month after month until nothing is due any more. */
    runAll: async (owner: string) => {
      for (let n = 0; n < 24; n += 1)
        if ((await said(press('run', owner))) !== 'admitted') return;
      assert.fail('a month is due for ever');
    },
    run: (owner: string, ends?: string) => press('run', owner, ends),
    reverse: (owner: string) => press('reverse', owner),
    /** The plan of a draft, and the plan of it in a design without the part. */
    plans: async (owner: string, record: string, issue = ISSUE) => {
      const [row] = await trusted<{ plans: unknown[] }>([
        `WITH now AS (
           SELECT north_star_internal.open_item_post_binding(p.release_id,$1,'northstar.openitem:capability.open_item_issue') AS binding,
                  north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') AS storage
             FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($2,$3))
         SELECT jsonb_agg(north_star_internal.open_item_post_plan(b,$4,$5,
             north_star_internal.open_item_post_facts(b,storage,$5,$4),'[]') ORDER BY n) AS plans
           FROM now, unnest(ARRAY[binding,binding #- '{item,posting,counterRole,lineAccountFieldId}']) WITH ORDINALITY x(b,n)`,
        [issue, ...scope, owner, record],
      ]);
      return row!.plans;
    },
    /** What becomes of a yes while somebody saves a line of that bill: the line
     * is held, the header not yet, as the save takes them. */
    whileSaving: async (
      record: string,
      confirm: () => Promise<{ readonly outcome: string }>,
    ) => {
      const lines = physicalNameFor(
        'table',
        `${NS}entity.custom_fee_note_lines`,
      );
      const header = physicalNameFor('table', `${NS}entity.custom_fee_note`);
      const parent = physicalNameFor(
        'column',
        `${NS}relation.custom_fee_note_lines_parent/target-record-id`,
      );
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const held = await client.query(
          `SELECT FROM north_star_module.${lines} WHERE ${parent}=$1 FOR NO KEY UPDATE`,
          [record],
        );
        assert.ok(held.rowCount, 'no line was held');
        let over = false;
        const done = confirm().then(
          ({ outcome }) => outcome,
          (error: unknown) => (error as Error).message,
        );
        const waits = async () => {
          while (!over) {
            const { rows } = await client.query<{ n: number }>(
              "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()",
            );
            if (rows[0]!.n > 0) return 'waits for the line';
            await new Promise((go) => setTimeout(go, 25));
          }
          return done;
        };
        const seen = await Promise.race([done, waits()]);
        over = true;
        await client.query(
          `SELECT FROM north_star_module.${header} WHERE record_id=$1 FOR SHARE`,
          [record],
        );
        await client.query('ROLLBACK');
        await done;
        return seen;
      } finally {
        client.release();
      }
    },
    /** Net debit of each account, in cents; one that is even is left out. */
    byAccount: async (owner: string) =>
      Object.fromEntries(
        (
          await pool.query<{ code: string; net: string }>(
            `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
               FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
              GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0`,
            [...scope, owner],
          )
        ).rows.map((row) => [row.code, Number(row.net)]),
      ),
    entries: async (owner: string) =>
      (
        await pool.query<{ n: number }>(
          'SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE company_id=$1',
          [owner],
        )
      ).rows[0]!.n,
    kept: async (owner: string) =>
      (
        await pool.query<{ n: number }>(
          'SELECT count(*)::integer AS n FROM platform.open_item_line_accounts WHERE company_id=$1',
          [owner],
        )
      ).rows[0]!.n,
    offers: (owner: string) =>
      app.entry.run(MANAGER, (view) =>
        app.operationGateway.lineAccountOffers(
          view,
          `${NS}entity.custom_fee_note_lines`,
          owner,
        ),
      ),
    /** What a person who may issue is asked on the page of a draft. */
    asked: (owner: string, recordId: string) =>
      app.entry.run(MANAGER, (view) =>
        app.operationGateway.lineAccountsToChoose(
          view,
          { entityId: `${NS}entity.custom_fee_note`, recordId },
          owner,
        ),
      ),
    /** What the database answers for the manager, and for a stranger. */
    listed: (owner: string) =>
      app.entry.run(MANAGER, async (view) => {
        const ask = async (principal: string) =>
          (
            await trusted<{ choices: readonly { code: string }[] | null }>(
              [
                "SELECT set_config('north_star.principal_id',$1,true)",
                [principal],
              ],
              ['SET LOCAL ROLE north_star_runtime', []],
              [
                'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
                [view.release.releaseId, ISSUE, owner],
              ],
            )
          )[0]!.choices;
        return [await ask(view.principalId), await ask(randomUUID())] as const;
      }),
    /** The first day of the month `n` months from this one. */
    month: (n: number) => {
      const now = new Date();
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1))
        .toISOString()
        .slice(0, 10);
    },
  };
}
