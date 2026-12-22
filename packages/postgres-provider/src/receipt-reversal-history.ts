import type { PoolClient } from 'pg';
import {
  planReceiptIssueReversal,
  type IssueClaimRow,
  type IssueJournalEntry,
  type IssueJournalLine,
  type PostDispositionRow,
  type ReceiptEntitlementRow,
  type ReversalHistory,
  type SettlementRow,
} from './receipt-issue-reversal.js';

// Private read of the stored history a bill void is planned from. The caller
// owns authorization, the transaction and the record and receipt locks; this
// reads in that transaction and changes nothing. One statement gives one
// snapshot. Every table is scoped to the trusted tenant and environment and
// the given company, and each set is read on its own (no inner join can drop
// a row). Settlements are read by claim AND by reversal_of, so an undo row
// under any other claim still surfaces as a previous void.

export interface ReversalTarget {
  readonly companyId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly currencyCode: string;
}

export const RECEIPT_REVERSAL_HISTORY_SQL = `WITH ctx AS MATERIALIZED (
  SELECT north_star_internal.trusted_tenant_id() AS t,
         north_star_internal.trusted_environment_id() AS e
), claims AS MATERIALIZED (
  SELECT c.* FROM platform.bill_clearing_claims c, ctx
  WHERE (c.tenant_id,c.environment_id,c.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND (c.entity_id,c.record_id)=($2::text,$3::uuid)
), dispositions AS MATERIALIZED (
  SELECT d.* FROM platform.open_item_post_dispositions d, ctx
  WHERE (d.tenant_id,d.environment_id,d.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND (d.entity_id,d.record_id)=($2::text,$3::uuid)
), issued AS MATERIALIZED (
  SELECT DISTINCT entry_id FROM dispositions
  WHERE reason_code='openItem.issue' AND entry_id IS NOT NULL
), entries AS MATERIALIZED (
  SELECT x.* FROM platform.ledger_entries x, ctx
  WHERE (x.tenant_id,x.environment_id,x.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND x.entry_id IN (SELECT entry_id FROM issued)
), lines AS MATERIALIZED (
  SELECT l.* FROM platform.ledger_lines l, ctx
  WHERE (l.tenant_id,l.environment_id,l.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND l.entry_id IN (SELECT entry_id FROM issued)
), voided AS MATERIALIZED (
  SELECT v.entry_id FROM platform.ledger_entries v, ctx
  WHERE (v.tenant_id,v.environment_id,v.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND (v.source_type_id,v.record_id,v.reason_code)=($2::text,$3::uuid,'openItem.void')
), settlements AS MATERIALIZED (
  SELECT s.* FROM platform.bill_clearing_settlements s, ctx
  WHERE (s.tenant_id,s.environment_id,s.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND (s.claim_id IN (SELECT claim_id FROM claims)
      OR s.reversal_of IN (
        SELECT o.settlement_id FROM platform.bill_clearing_settlements o, ctx
        WHERE (o.tenant_id,o.environment_id,o.company_id)=(ctx.t,ctx.e,$1::uuid)
          AND o.claim_id IN (SELECT claim_id FROM claims)))
), entitlements AS MATERIALIZED (
  SELECT r.* FROM platform.stock_clearing_entitlements r, ctx
  WHERE (r.tenant_id,r.environment_id,r.company_id)=(ctx.t,ctx.e,$1::uuid)
    AND r.movement_id IN (SELECT movement_id FROM settlements)
)
SELECT current_setting('transaction_isolation') AS isolation,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'claimId',c.claim_id::text,'companyId',c.company_id::text,'entityId',c.entity_id,
     'recordId',c.record_id::text,'reasonCode',c.reason_code,'grantId',c.grant_id::text,
     'releaseId',c.release_id::text,'originalEntryId',c.original_entry_id::text,
     'inputsDigest',c.inputs_digest) ORDER BY c.claim_id),'[]'::jsonb) FROM claims c) AS claims,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'companyId',d.company_id::text,'entityId',d.entity_id,'recordId',d.record_id::text,
     'reasonCode',d.reason_code,'grantId',d.grant_id::text,'entryId',d.entry_id::text,
     'currencyCode',d.currency_code,'notPosted',d.not_posted) ORDER BY d.reason_code,d.grant_id),
     '[]'::jsonb) FROM dispositions d) AS dispositions,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'entryId',x.entry_id::text,'companyId',x.company_id::text,'currencyCode',x.currency_code,
     'entryKind',x.entry_kind,'reasonCode',x.reason_code,'sourceTypeId',x.source_type_id,
     'recordId',x.record_id::text,'ruleId',x.rule_id,'ruleVersion',x.rule_version,
     'inputsDigest',x.inputs_digest) ORDER BY x.entry_id),'[]'::jsonb) FROM entries x) AS entries,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'entryId',l.entry_id::text,'lineNumber',l.line_number,'accountId',l.account_id::text,
     'roleId',l.role_id,'qualifier',l.qualifier,'side',l.side,'amountMinor',l.amount::text,
     'dimensionSetId',l.dimension_set_id::text,'currencyCode',l.currency_code)
     ORDER BY l.entry_id,l.line_number),'[]'::jsonb) FROM lines l) AS lines,
  (SELECT count(*) FROM voided)::int AS voided,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'settlementId',s.settlement_id::text,'companyId',s.company_id::text,'claimId',s.claim_id::text,
     'movementId',s.movement_id::text,'billLineId',s.bill_line_id::text,
     'currencyCode',s.currency_code,'quantity',trim_scale(s.quantity)::text,
     'clearingMinor',s.clearing_minor::text,'lineCostMinor',s.line_cost_minor::text,
     'priceVarianceMinor',s.price_variance_minor::text,'taxVarianceMinor',s.tax_variance_minor::text,
     'reversalOf',s.reversal_of::text) ORDER BY s.settlement_id),'[]'::jsonb) FROM settlements s) AS settlements,
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'movementId',r.movement_id::text,'companyId',r.company_id::text,
     'currencyCode',r.currency_code,'clearingAccountId',r.clearing_account_id::text,
     'receiptEntryId',r.original_entry_id::text,'receiptLineNumber',r.original_line_number)
     ORDER BY r.movement_id),'[]'::jsonb) FROM entitlements r) AS entitlements`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function fail(code: string): never {
  throw new Error(`RECEIPT_REVERSAL_HISTORY_${code}`);
}

type Raw = Record<string, unknown>;

// No defaults: an absent or mistyped column refuses rather than coerces.
function text(row: Raw, key: string): string {
  const value = row[key];
  if (typeof value !== 'string' || value === '') fail('INVALID');
  return value;
}
function maybe(row: Raw, key: string): string | null {
  if (!(key in row)) fail('INVALID');
  return row[key] === null ? null : text(row, key);
}
function integer(row: Raw, key: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    fail('INVALID');
  return value;
}
function maybeInteger(row: Raw, key: string): number | null {
  if (!(key in row)) fail('INVALID');
  return row[key] === null ? null : integer(row, key);
}
function rows(value: unknown): Raw[] {
  if (
    !Array.isArray(value) ||
    value.some((r) => typeof r !== 'object' || r === null || Array.isArray(r))
  )
    fail('INVALID');
  return value as Raw[];
}

interface HistoryRow {
  isolation: unknown;
  claims: unknown;
  dispositions: unknown;
  entries: unknown;
  lines: unknown;
  voided: unknown;
  settlements: unknown;
  entitlements: unknown;
}

export function readReversalHistory(
  target: ReversalTarget,
  result: readonly HistoryRow[],
): ReversalHistory {
  if (result.length !== 1) fail('INVALID');
  const [row] = result as [HistoryRow];
  // A transaction snapshot older than the caller's lock wait cannot see a
  // void that committed meanwhile (the same rule as 0176).
  if (row.isolation !== 'read committed') fail('FRESH_READ_REQUIRED');
  if (row.voided !== 0) fail('ALREADY_REVERSED');

  const claims: IssueClaimRow[] = rows(row.claims).map((c) => ({
    claimId: text(c, 'claimId'),
    companyId: text(c, 'companyId'),
    entityId: text(c, 'entityId'),
    recordId: text(c, 'recordId'),
    reasonCode: text(c, 'reasonCode'),
    grantId: text(c, 'grantId'),
    releaseId: text(c, 'releaseId'),
    originalEntryId: maybe(c, 'originalEntryId'),
    inputsDigest: text(c, 'inputsDigest'),
  }));
  const dispositions: PostDispositionRow[] = rows(row.dispositions).map(
    (d) => ({
      companyId: text(d, 'companyId'),
      entityId: text(d, 'entityId'),
      recordId: text(d, 'recordId'),
      reasonCode: text(d, 'reasonCode'),
      grantId: text(d, 'grantId'),
      entryId: maybe(d, 'entryId'),
      currencyCode: text(d, 'currencyCode'),
      notPosted: maybe(d, 'notPosted'),
    }),
  );
  if (
    claims.some((c) => c.reasonCode !== 'openItem.issue') ||
    dispositions.some((d) => d.reasonCode !== 'openItem.issue')
  )
    fail('ALREADY_REVERSED');
  if (!claims.length || !dispositions.length) fail('ISSUE_MISSING');
  if (claims.length !== 1 || dispositions.length !== 1) fail('AMBIGUOUS');

  // The one issue journal, and every one of its lines in this company.
  const entries = rows(row.entries);
  if (!entries.length) fail('POSTING_MISSING');
  if (entries.length !== 1) fail('AMBIGUOUS');
  const [entry] = entries as [Raw];
  const entryId = text(entry, 'entryId');
  const currencyCode = text(entry, 'currencyCode');
  const lines: IssueJournalLine[] = rows(row.lines).map((l) => {
    if (
      text(l, 'entryId') !== entryId ||
      text(l, 'currencyCode') !== currencyCode
    )
      fail('AMBIGUOUS');
    const side = text(l, 'side');
    if (side !== 'D' && side !== 'C') fail('INVALID');
    return {
      lineNumber: integer(l, 'lineNumber'),
      accountId: text(l, 'accountId'),
      roleId: text(l, 'roleId'),
      qualifier: maybe(l, 'qualifier'),
      side,
      amountMinor: text(l, 'amountMinor'),
      dimensionSetId: maybe(l, 'dimensionSetId'),
    };
  });
  if (!lines.length) fail('POSTING_MISSING');
  const journal: IssueJournalEntry = {
    entryId,
    companyId: text(entry, 'companyId'),
    currencyCode,
    entryKind: text(entry, 'entryKind'),
    reasonCode: maybe(entry, 'reasonCode'),
    sourceTypeId: maybe(entry, 'sourceTypeId'),
    recordId: maybe(entry, 'recordId'),
    ruleId: maybe(entry, 'ruleId'),
    ruleVersion: maybeInteger(entry, 'ruleVersion'),
    inputsDigest: text(entry, 'inputsDigest'),
    lines,
  };

  const settlements: SettlementRow[] = rows(row.settlements).map((s) => ({
    settlementId: text(s, 'settlementId'),
    companyId: text(s, 'companyId'),
    claimId: text(s, 'claimId'),
    movementId: text(s, 'movementId'),
    billLineId: text(s, 'billLineId'),
    currencyCode: text(s, 'currencyCode'),
    quantity: text(s, 'quantity'),
    clearingMinor: text(s, 'clearingMinor'),
    lineCostMinor: text(s, 'lineCostMinor'),
    priceVarianceMinor: text(s, 'priceVarianceMinor'),
    taxVarianceMinor: text(s, 'taxVarianceMinor'),
    reversalOf: maybe(s, 'reversalOf'),
  }));
  if (settlements.some((s) => s.reversalOf !== null)) fail('ALREADY_REVERSED');
  if (!settlements.length) fail('SETTLEMENTS_MISSING');
  const entitlements: ReceiptEntitlementRow[] = rows(row.entitlements).map(
    (r) => ({
      movementId: text(r, 'movementId'),
      companyId: text(r, 'companyId'),
      currencyCode: text(r, 'currencyCode'),
      clearingAccountId: text(r, 'clearingAccountId'),
      receiptEntryId: text(r, 'receiptEntryId'),
      receiptLineNumber: integer(r, 'receiptLineNumber'),
    }),
  );
  const movements = new Set(settlements.map((s) => s.movementId));
  if (
    entitlements.length !== movements.size ||
    entitlements.some((r) => !movements.delete(r.movementId))
  )
    fail('ENTITLEMENT_MISSING');

  return { target, claims, dispositions, journal, settlements, entitlements };
}

/**
 * Reads the stored history inside the caller's locked transaction and returns
 * the exact void plan. No row is written and no authority is consumed.
 */
export async function planStoredReceiptReversal(
  client: PoolClient,
  target: ReversalTarget,
  expectedDigest?: string,
) {
  if (
    !UUID.test(target.companyId) ||
    !UUID.test(target.recordId) ||
    !target.entityId ||
    !target.currencyCode
  )
    fail('INVALID');
  const { rows: result } = await client.query<HistoryRow>(
    RECEIPT_REVERSAL_HISTORY_SQL,
    [target.companyId, target.entityId, target.recordId],
  );
  const history = readReversalHistory(target, result);
  return planReceiptIssueReversal(
    expectedDigest === undefined ? history : { ...history, expectedDigest },
  );
}
