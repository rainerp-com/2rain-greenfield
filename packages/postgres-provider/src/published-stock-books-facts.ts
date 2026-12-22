import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { CompanyBooksFacts } from '../../customization/src/published-posting-requirements.js';

/**
 * BUILDER-BOOKS-FACTS-1: reads one coherent set of `CompanyBooksFacts` for
 * the owner's account setup planner. Internal, read-only, unmounted.
 *
 * The caller owns everything around the read: the transaction, the trusted
 * tenant and environment settings, the principal's authorization for the
 * company's books, and the release it has verified. This helper adds no
 * authority: it runs one SELECT under the caller's own role and scope.
 *
 * Semantics, exactly as the existing SQL stores them:
 * - enrolment: `platform.stock_accounting_companies` asset and clearing
 *   accounts (written only by `stock_enrol_company`, 0104/0170);
 * - cost of sales: `platform.stock_cost_of_sales_accounts` (written only by
 *   `stock_designate_cost_of_sales`, 0164);
 * - enabled operations: `platform.stock_document_routes` rows for the verified
 *   release only. A person's setup writes one (`stock_enable_document_books`,
 *   0165/0169); the go-live switch continues it when the next release leaves
 *   the action as it was (`stock_routes_carry`). A route of another release
 *   never counts for this one;
 * - accounts: the `platform.ledger_accounts` rows of this company that the
 *   mapping names, with their kind role and active flag as stored;
 * - currencies: `platform.ledger_currencies`, the codes a journal entry may
 *   carry (`ledger_entries.currency_code` references it).
 *
 * Tenant and environment come only from `trusted_tenant_id()` and
 * `trusted_environment_id()`, never from a parameter. One statement gives
 * one snapshot, so the facts are coherent.
 *
 * WHO CAN READ. None of these five tables grants any privilege to
 * `north_star_runtime`, `north_star_module_runtime` or
 * `north_star_approval_issuer`, and the four company tables force row-level
 * security with no policy for them (`db/schema.snapshot.json`). Today only
 * the owner connection the ledger setup already uses can run this read, as
 * `reviewReceiptIssue` does. Under any other role the database refuses it,
 * and this helper answers `unavailable` with that refusal. It never retries
 * another way.
 */

export interface StockBooksFactsAsk {
  readonly companyId: string;
  /** The release the caller has verified; routes are read for it only. */
  readonly releaseId: string;
}

export type StockBooksFactsRead =
  | { readonly kind: 'facts'; readonly facts: CompanyBooksFacts }
  | {
      readonly kind: 'unavailable';
      readonly reason: 'noTrustedScope' | 'restricted' | 'malformed';
      /** The database's own refusal, when it refused. */
      readonly restriction?: string;
      readonly nextConnection: string;
    };

export const STOCK_BOOKS_FACTS_SQL = `
WITH scope AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
), enrol AS MATERIALIZED (
  SELECT s.asset_account, s.clearing_account
    FROM platform.stock_accounting_companies s, scope
   WHERE (s.tenant_id,s.environment_id,s.company_id)=(scope.t,scope.e,$1::uuid)
), cost AS MATERIALIZED (
  SELECT c.cost_account
    FROM platform.stock_cost_of_sales_accounts c, scope
   WHERE (c.tenant_id,c.environment_id,c.company_id)=(scope.t,scope.e,$1::uuid)
)
SELECT (scope.t IS NOT NULL AND scope.e IS NOT NULL) AS scoped,
  (SELECT jsonb_build_object('assetAccountId',asset_account,'clearingAccountId',clearing_account)
     FROM enrol) AS enrolment,
  (SELECT cost_account FROM cost) AS cost_account,
  coalesce((SELECT jsonb_agg(r.operation_id ORDER BY r.operation_id)
     FROM platform.stock_document_routes r
    WHERE (r.tenant_id,r.environment_id,r.company_id,r.release_id)=(scope.t,scope.e,$1::uuid,$2::uuid)),
    '[]'::jsonb) AS routes,
  coalesce((SELECT jsonb_agg(jsonb_build_object('companyId',a.company_id,'accountId',a.account_id,
       'kindRoleId',a.kind_role_id,'active',a.active) ORDER BY a.account_id)
     FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(scope.t,scope.e,$1::uuid)
      AND a.account_id IN (SELECT asset_account FROM enrol UNION SELECT clearing_account FROM enrol
                           UNION SELECT cost_account FROM cost)),
    '[]'::jsonb) AS accounts,
  coalesce((SELECT jsonb_agg(l.currency_code ORDER BY l.currency_code)
     FROM platform.ledger_currencies l), '[]'::jsonb) AS currencies
FROM scope`;

const uuid = z.uuid();
const row = z.strictObject({
  scoped: z.boolean(),
  enrolment: z
    .strictObject({ assetAccountId: uuid, clearingAccountId: uuid })
    .nullable(),
  cost_account: uuid.nullable(),
  routes: z.array(z.string().min(1)),
  accounts: z.array(
    z.strictObject({
      companyId: uuid,
      accountId: uuid,
      kindRoleId: z.string().min(1),
      active: z.boolean(),
    }),
  ),
  currencies: z.array(z.string().regex(/^[A-Z]{3}$/u)),
});

const NEXT =
  'an authorized trusted books-setup read for this company and release; the caller supplies the transaction, scope and authorization';

/** One coherent read of the company's stock books mapping. Never writes. */
export async function readPublishedStockBooksFacts(
  client: PoolClient,
  ask: StockBooksFactsAsk,
): Promise<StockBooksFactsRead> {
  if (
    !uuid.safeParse(ask.companyId).success ||
    !uuid.safeParse(ask.releaseId).success
  )
    return { kind: 'unavailable', reason: 'malformed', nextConnection: NEXT };
  // The database returns ids in lower case; compare in that form.
  const companyId = ask.companyId.toLowerCase();
  const releaseId = ask.releaseId.toLowerCase();
  let raw: unknown;
  try {
    raw = (await client.query(STOCK_BOOKS_FACTS_SQL, [companyId, releaseId]))
      .rows;
  } catch (error) {
    // Only a privilege refusal is an answer. Anything else is the caller's.
    if ((error as { code?: unknown }).code !== '42501') throw error;
    return {
      kind: 'unavailable',
      reason: 'restricted',
      restriction: String((error as { message?: unknown }).message ?? ''),
      nextConnection: NEXT,
    };
  }
  return interpretStockBooksFacts(raw, companyId, releaseId);
}

/**
 * The one row of `STOCK_BOOKS_FACTS_SQL` (or of the authorised read of
 * migration 0193, which returns the same columns) as facts, or the refusal.
 */
export function interpretStockBooksFacts(
  raw: unknown,
  companyId: string,
  releaseId: string,
): StockBooksFactsRead {
  const rows = z.array(row).length(1).safeParse(raw);
  if (!rows.success)
    return { kind: 'unavailable', reason: 'malformed', nextConnection: NEXT };
  const read = rows.data[0]!;
  if (!read.scoped)
    return {
      kind: 'unavailable',
      reason: 'noTrustedScope',
      nextConnection: NEXT,
    };
  // The stored rows can only name this company's accounts; anything else
  // is not a coherent read of this company's mapping.
  const named = new Set(
    [
      read.enrolment?.assetAccountId,
      read.enrolment?.clearingAccountId,
      read.cost_account,
    ].filter((id): id is string => typeof id === 'string'),
  );
  if (
    read.accounts.some(
      (a) => a.companyId !== companyId || !named.has(a.accountId),
    )
  )
    return { kind: 'unavailable', reason: 'malformed', nextConnection: NEXT };
  return {
    kind: 'facts',
    facts: {
      companyId,
      releaseId,
      enrolment: read.enrolment,
      costOfSalesAccountId: read.cost_account,
      enabledOperationIds: read.routes,
      accounts: read.accounts,
      currencies: read.currencies,
    },
  };
}
