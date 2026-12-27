/** BUDGET-CHARTS-1: the served application with a budget type and books. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

import { RecordInquirySchema } from '../../packages/runtime/src/record-inquiry.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { budgetField, budgetRelease, NS } from './company-budget-fixture.js';
import { rolesOf } from './item-cost-people.js';
import { withOrderEntryFixture } from './order-entry-fixture.js';

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
export type Actor = 'buyer' | 'manager';
/** Account code, side, whole cents and, for one kind, what the line names. */
export type Line = readonly [
  string,
  'D' | 'C',
  number,
  { dimensionId: string; entityId: string; recordId: string }?,
];
const ACCOUNTS = [
  ['1000', 'cash'],
  ['4000', 'revenue'],
  ['4100', 'revenue'],
  ['6000', 'expense'],
] as const;

export async function withBudgetWorld(
  run: (w: Awaited<ReturnType<typeof worldOf>>) => Promise<void>,
  release = budgetRelease(),
) {
  await withOrderEntryFixture(
    async (f) => {
      const client = await f.pool.connect();
      try {
        await run(await worldOf(f, client));
      } finally {
        client.release();
      }
    },
    'demo',
    0,
    0,
    release,
  );
}

async function worldOf(f: Fixture, client: PoolClient) {
  const { app, pool } = f;
  const { tenantId, environmentId } = app.runtime.identity;
  const at = [tenantId, environmentId];
  const as = <T>(
    actor: Actor,
    read: Parameters<typeof app.runtime.entry.run<T>>[1],
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      read,
    );
  const principals = {
    buyer: await as('buyer', (view) => view.principalId),
    manager: await as('manager', (view) => view.principalId),
  };
  await client.query(
    "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
    [...at, principals.manager],
  );
  await seedBusinessCalendar(client, {
    tenantId,
    timeZone: 'UTC',
    boundary: '00:00',
  });
  const { rows } = await client.query<{ release_id: string }>(
    'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
    at,
  );
  const released = rows[0]!.release_id;
  /** The right to read posted books, by a role of its own each time. */
  const readsBooks = async (actor: Actor) => {
    const role = randomUUID();
    await client.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
      [...at, role, `books-${role}`],
    );
    await client.query(
      "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
      [...at, role],
    );
    await client.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
      [...at, principals[actor], role, f.scope],
    );
  };
  await readsBooks('manager');
  await client.query(
    'SELECT north_star_internal.ledger_provision_company($1)',
    [f.scope],
  );
  await client.query(
    "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
    [f.scope],
  );
  const account: Record<string, string> = {};
  const addAccount = async (code: string, kind: string) => {
    account[code] = randomUUID();
    await client.query(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [
        f.scope,
        account[code],
        code,
        'northstar.ledger:role.' + kind,
        `${kind} ${code}`,
      ],
    );
  };
  for (const [code, kind] of ACCOUNTS) await addAccount(code, kind);
  const budgetOf = async (
    parts: {
      readonly account?: string;
      readonly month?: string;
      readonly amount?: string;
    },
    actor: Actor = 'manager',
  ) => {
    const result = await f.invoke(
      'custom_budget_row_create',
      {
        recordId: randomUUID(),
        legalEntityId: f.scope,
        values: Object.fromEntries(
          Object.entries({
            account: null,
            month: null,
            amount: null,
            ...parts,
          }).map(([name, value]) => [budgetField(name), value]),
        ),
        relations: {},
      },
      randomUUID(),
      actor,
    );
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  return {
    f,
    client,
    principals,
    readsBooks,
    /** One more account of the company, by its code and its kind. */
    addAccount,
    account,
    released,
    /** Whole cents, on a day. */
    post: (day: string, lines: readonly Line[]) =>
      client.query(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
        [
          released,
          f.scope,
          JSON.stringify({ civil: day }),
          JSON.stringify(
            lines.map(([code, side, amount, mark]) => ({
              accountId: account[code],
              side,
              amount,
              ...(mark && { dimensions: [mark] }),
            })),
          ),
          { operationReceiptId: randomUUID(), entryOrdinal: 1 },
        ],
      ),
    budget: (
      account: string,
      month: string,
      amount: string,
      actor: Actor = 'manager',
    ) => budgetOf({ account, month, amount }, actor),
    /** A row that may lack a part, where the type lets it. */
    budgetOf,
    archive: async (row: { recordId: string; revision: number }) => {
      const result = await f.invoke(
        'custom_budget_row_archive',
        { recordId: row.recordId, expectedRevision: row.revision },
        randomUUID(),
        'manager',
      );
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    },
    /** One released statement as the person reads it, or null when hidden. */
    statement: (
      inquiry: Record<string, string>,
      actor: Actor = 'manager',
      local = 'bookkeeping_income_statement',
    ) =>
      as(actor, async (view) => {
        const result = await app.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.${local}`,
          arguments: {
            recordId: f.scope,
            [`${NS}:parameter.${local}_legal_entity_scope`]: f.scope,
            inquiry,
          },
        });
        return result.outcome === 'exact'
          ? RecordInquirySchema.parse(
              result.records[0]!.values[`${NS}:metric.${local}`],
            )
          : null;
      }),
    denials: async () =>
      Number(
        (
          await pool.query<{ n: string }>(
            "SELECT count(*) n FROM platform.trust_action_invocations WHERE outcome='DENIED'",
          )
        ).rows[0]!.n,
      ),
    rolesFor: (actor: Actor) =>
      rolesOf(pool, app.runtime.identity, principals[actor]),
  };
}
