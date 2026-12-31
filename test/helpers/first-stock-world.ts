/**
 * FIRST-STOCK-1: a company made from nothing, and "Set up stock accounting" as
 * its page does it: what is offered, the review, and the confirmed request.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Person } from './cost-home-world.js';
import { countBooks } from './count-books-world.js';
import { ns } from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import { companyRevision } from './staff-books-start.js';

const OPERATION = `${ns}operation.bookkeeping_stock_setup`;
const ARGUMENTS = [
  'operationId',
  'inventoryAccount',
  'clearingAccount',
  'costOfSalesAccount',
  'permanent',
] as const;
type Typed = Partial<Record<(typeof ARGUMENTS)[number], string>>;
/** The page's task: each argument is what was typed under its own name. */
const ACTION = {
  steps: [
    {
      operation: { targetId: OPERATION },
      bindings: ARGUMENTS.map((name) => ({
        path: ['arguments', name],
        value: { source: 'input', inputId: name },
      })),
    },
  ],
} as never;

export const ACCOUNTS_ONLY = 'Only the accounts, no stock action yet';
export const CHOSEN: Typed = {
  operationId: ACCOUNTS_ONLY,
  inventoryAccount: '1200',
  clearingAccount: '2100',
  costOfSalesAccount: '',
  permanent: 'yes',
};

export async function firstStock(w: PartForRecordWorld, pool: Pool) {
  const [tenantId, environmentId] = w.scope as [string, string];
  for (const [code, role] of [
    ['1200', 'inventory_asset'],
    ['2100', 'accrued_liability'],
    ['3900', 'opening_balance'],
    ['5000', 'cost_of_sales'],
    ['5200', 'stock_differences'],
  ] as const)
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)`,
      [...w.scope, code, `northstar.ledger:role.${role}`],
    );
  const offered = async (who: Person = w.manager) =>
    (
      await w.runtime.entry.run(who, (view) =>
        w.runtime.taskInputReview.suggestions(view, ACTION, COMPANY),
      )
    )?.operationId ?? [];
  /** As the page: what the review resolved stands in for what was typed. */
  const review = async (typed: Typed, who: Person = w.manager) => {
    const shown = await w.runtime.entry.run(who, (view) =>
      w.runtime.taskInputReview.review(view, ACTION, COMPANY, typed as never),
    );
    return shown?.kind === 'reviewed'
      ? {
          ...shown,
          inputs: { ...typed, ...shown.inputs } as Record<string, string>,
        }
      : shown;
  };
  /** The yes to exactly these arguments, whatever a review said of them. */
  const confirm = async (
    args: Readonly<Record<string, string>>,
    who: Person = w.manager,
    company: string = COMPANY,
  ) => {
    const input = {
      recordId: company,
      expectedRevision: await companyRevision(
        pool,
        { tenantId, environmentId },
        COMPANY,
      ),
      arguments: args,
    };
    return w.runtime.entry
      .run(who, (view) =>
        w.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: OPERATION,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              w.runtime.operationMediation.issueConfirmationGrant(
                view,
                OPERATION,
                input,
              ),
          },
          w.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      )
      .then(
        (done) =>
          done.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(done),
        (error: Error) => error.message,
      );
  };
  /** Read, then confirmed: the review and what came of it. */
  const setUp = async (typed: Typed = CHOSEN) => {
    const shown = await review(typed);
    assert.ok(shown?.kind === 'reviewed', JSON.stringify(shown));
    assert.equal(await confirm(shown.inputs), 'succeeded');
    return shown;
  };
  /** The setup of every company there is, as stored. */
  const stored = async () =>
    (
      await pool.query<{ company: string; asset: string; clearing: string }>(
        `SELECT s.company_id::text AS company,a.account_code AS asset,b.account_code AS clearing
           FROM platform.stock_accounting_companies s
           JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(s.company_id,s.asset_account)
           JOIN platform.ledger_accounts b ON (b.company_id,b.account_id)=(s.company_id,s.clearing_account)`,
      )
    ).rows;
  /** The stock and the books say this many cents, and nothing waits. */
  const agree = async (cents: string) => {
    const { rows } = await pool.query<Record<string, string>>(
      `SELECT x.* FROM (SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true) OFFSET 0) s
         CROSS JOIN LATERAL north_star_internal.stock_books_reconcile($3) x`,
      w.scope,
    );
    assert.deepEqual(
      rows.map((r) => [r.fact_minor, r.asset_minor, r.difference]),
      [[cents, cents, '0']],
    );
  };
  const counts = () =>
    countBooks(
      {
        world: w.world,
        runtime: w.runtime,
        manager: w.manager,
        ns,
        location: w.main,
        pool,
      } as unknown as Parameters<typeof countBooks>[0],
      {} as Parameters<typeof countBooks>[1],
    );
  return { offered, review, confirm, setUp, stored, agree, counts };
}
