import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';

// Private, read-only void plan for an issued stock-linked supplier bill.
// Every input is a stored, immutable row: the issue claim and its posting
// disposition, the original issue journal, every settlement for the bill
// (0174) and the receipt entitlements those settlements name (0146). The
// plan never reads current prices, role mappings, bindings or open balances.
// It writes nothing, consumes no grant, and is not a posting authority. A
// poster must recompute it in its own transaction and match the digest.

// Two different "original entries" appear here. The issue entry is the bill's
// own journal (the void claim's original_entry_id). The receipt entry is the
// stock receipt journal that created the clearing credit an issue relieved.

export interface IssueClaimRow {
  readonly claimId: string;
  readonly companyId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly reasonCode: string;
  readonly grantId: string;
  readonly releaseId: string;
  readonly originalEntryId: string | null;
  readonly inputsDigest: string;
}

export interface PostDispositionRow {
  readonly companyId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly reasonCode: string;
  readonly grantId: string;
  readonly entryId: string | null;
  readonly currencyCode: string;
  readonly notPosted: string | null;
}

export interface IssueJournalLine {
  readonly lineNumber: number;
  readonly accountId: string;
  readonly roleId: string;
  readonly qualifier: string | null;
  readonly side: 'D' | 'C';
  readonly amountMinor: string;
  readonly dimensionSetId: string | null;
}

export interface IssueJournalEntry {
  readonly entryId: string;
  readonly companyId: string;
  readonly currencyCode: string;
  readonly entryKind: string;
  readonly reasonCode: string | null;
  readonly sourceTypeId: string | null;
  readonly recordId: string | null;
  readonly ruleId: string | null;
  readonly ruleVersion: number | null;
  readonly inputsDigest: string;
  readonly lines: readonly IssueJournalLine[];
}

export interface SettlementRow {
  readonly settlementId: string;
  readonly companyId: string;
  readonly claimId: string;
  readonly movementId: string;
  readonly billLineId: string;
  readonly currencyCode: string;
  readonly quantity: string;
  readonly clearingMinor: string;
  readonly lineCostMinor: string;
  readonly priceVarianceMinor: string;
  readonly taxVarianceMinor: string;
  readonly reversalOf: string | null;
}

export interface ReceiptEntitlementRow {
  readonly movementId: string;
  readonly companyId: string;
  readonly currencyCode: string;
  readonly clearingAccountId: string;
  readonly receiptEntryId: string;
  readonly receiptLineNumber: number;
}

export interface ReversalHistory {
  readonly target: {
    readonly companyId: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly currencyCode: string;
  };
  /** Every bill claim stored for the record, issue and void. */
  readonly claims: readonly IssueClaimRow[];
  /** Every posting disposition stored for the record, issue and void. */
  readonly dispositions: readonly PostDispositionRow[];
  /** The journal entry the issue disposition names. */
  readonly journal: IssueJournalEntry;
  /** Every settlement row stored under any claim for the record. */
  readonly settlements: readonly SettlementRow[];
  /** The entitlements for the movements those settlements name. */
  readonly entitlements: readonly ReceiptEntitlementRow[];
  readonly expectedDigest?: string;
}

const MAX = 9223372036854775807n;
const INTEGER = /^-?(0|[1-9][0-9]*)$/u;
// Stored numeric(…,18) quantities, as trim_scale or plain text.
const DECIMAL = /^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/u;

function fail(code: string): never {
  throw new Error(`RECEIPT_REVERSAL_${code}`);
}

function minor(value: string, code: string) {
  if (typeof value !== 'string' || !INTEGER.test(value)) fail(code);
  const parsed = BigInt(value);
  if (parsed > MAX || parsed < -MAX) fail(code);
  return parsed;
}

function positiveQuantity(value: string) {
  if (
    typeof value !== 'string' ||
    !DECIMAL.test(value) ||
    value.startsWith('-')
  )
    fail('SETTLEMENT_INVALID');
  if (!/[1-9]/u.test(value)) fail('SETTLEMENT_INVALID');
  return value;
}

function unique<T>(rows: readonly T[], key: (row: T) => string, code: string) {
  const seen = new Map<string, T>();
  for (const row of rows) {
    const k = key(row);
    if (seen.has(k)) fail(code);
    seen.set(k, row);
  }
  return seen;
}

export function planReceiptIssueReversal(history: ReversalHistory) {
  const { target } = history;
  const { companyId, entityId, recordId, currencyCode } = target;
  const sameRecord = (row: { entityId: string; recordId: string }) =>
    row.entityId === entityId && row.recordId === recordId;

  // Identity: exactly one posted issue, and no void of any kind on record.
  if (
    !history.claims.every(sameRecord) ||
    !history.dispositions.every(sameRecord)
  )
    fail('IDENTITY_CHANGED');
  if (
    history.claims.some((c) => c.reasonCode !== 'openItem.issue') ||
    history.dispositions.some((d) => d.reasonCode !== 'openItem.issue') ||
    history.settlements.some((s) => s.reversalOf !== null)
  )
    fail('ALREADY_REVERSED');
  if (history.claims.length !== 1 || history.dispositions.length !== 1)
    fail('ISSUE_REQUIRED');
  const [claim] = history.claims as [IssueClaimRow];
  const [disposition] = history.dispositions as [PostDispositionRow];
  if (claim.companyId !== companyId || claim.originalEntryId !== null)
    fail('IDENTITY_CHANGED');
  if (
    disposition.companyId !== companyId ||
    disposition.grantId !== claim.grantId ||
    disposition.currencyCode !== currencyCode
  )
    fail('DISPOSITION_MISMATCH');
  if (disposition.entryId === null || disposition.notPosted !== null)
    fail('POSTING_REQUIRED');

  // The issue journal itself, bound to this claim and disposition.
  const { journal } = history;
  if (
    journal.entryId !== disposition.entryId ||
    journal.companyId !== companyId ||
    journal.currencyCode !== currencyCode ||
    journal.entryKind !== 'posting' ||
    journal.reasonCode !== 'openItem.issue' ||
    journal.sourceTypeId !== entityId ||
    journal.recordId !== recordId ||
    journal.inputsDigest !== claim.inputsDigest
  )
    fail('JOURNAL_MISMATCH');
  if (!journal.lines.length) fail('JOURNAL_MISMATCH');
  unique(journal.lines, (l) => String(l.lineNumber), 'JOURNAL_MISMATCH');
  const ordered = [...journal.lines].sort(
    (a, b) => a.lineNumber - b.lineNumber,
  );
  let debits = 0n;
  let credits = 0n;
  const debitBy = new Map<string, bigint>();
  const creditBy = new Map<string, bigint>();
  for (const line of ordered) {
    if (!Number.isSafeInteger(line.lineNumber) || line.lineNumber < 1)
      fail('JOURNAL_MISMATCH');
    const amount = minor(line.amountMinor, 'JOURNAL_MISMATCH');
    if (amount <= 0n) fail('JOURNAL_MISMATCH');
    const side =
      line.side === 'D'
        ? debitBy
        : line.side === 'C'
          ? creditBy
          : fail('JOURNAL_MISMATCH');
    side.set(line.accountId, (side.get(line.accountId) ?? 0n) + amount);
    if (line.side === 'D') debits += amount;
    else credits += amount;
  }
  if (debits !== credits || debits > MAX) fail('JOURNAL_UNBALANCED');

  // Settlements: one live, exact row per bill line, all under this claim.
  if (!history.settlements.length) fail('SETTLEMENTS_INCOMPLETE');
  unique(history.settlements, (s) => s.settlementId, 'SETTLEMENT_DUPLICATE');
  unique(history.settlements, (s) => s.billLineId, 'SETTLEMENT_DUPLICATE');
  const entitlements = unique(
    history.entitlements,
    (e) => e.movementId,
    'ENTITLEMENT_DUPLICATE',
  );
  unique(
    history.entitlements,
    (e) => `${e.receiptEntryId}/${e.receiptLineNumber}`,
    'ENTITLEMENT_DUPLICATE',
  );
  const used = new Set<string>();
  const clearedBy = new Map<string, bigint>();
  let netCost = 0n;
  const allocations = history.settlements.map((s) => {
    if (s.claimId !== claim.claimId || s.companyId !== companyId)
      fail('SETTLEMENTS_MIXED');
    if (s.currencyCode !== currencyCode) fail('CURRENCY_CHANGED');
    const quantity = positiveQuantity(s.quantity);
    const clearing = minor(s.clearingMinor, 'SETTLEMENT_INVALID');
    const cost = minor(s.lineCostMinor, 'SETTLEMENT_INVALID');
    const price = minor(s.priceVarianceMinor, 'SETTLEMENT_INVALID');
    const tax = minor(s.taxVarianceMinor, 'SETTLEMENT_INVALID');
    if (
      cost !== clearing + price + tax ||
      clearing < 0n ||
      tax < 0n ||
      cost < tax
    )
      fail('SETTLEMENT_INVALID');
    // The issue path has no variance account. A varied line cannot be undone
    // by this plan, and must not be netted into an exact one.
    if (price !== 0n || tax !== 0n) fail('EXACT_REQUIRED');
    const credit = entitlements.get(s.movementId);
    if (!credit) fail('ENTITLEMENT_UNAVAILABLE');
    if (credit.companyId !== companyId || credit.currencyCode !== currencyCode)
      fail('ENTITLEMENT_UNAVAILABLE');
    used.add(s.movementId);
    clearedBy.set(
      credit.clearingAccountId,
      (clearedBy.get(credit.clearingAccountId) ?? 0n) + clearing,
    );
    netCost += cost;
    return {
      reversalOf: s.settlementId,
      billLineId: s.billLineId,
      movementId: s.movementId,
      currencyCode: s.currencyCode,
      clearingAccountId: credit.clearingAccountId,
      receiptEntryId: credit.receiptEntryId,
      receiptLineNumber: credit.receiptLineNumber,
      quantity: `-${quantity}`,
      clearingMinor: String(-clearing),
      lineCostMinor: String(-cost),
      priceVarianceMinor: String(-price),
      taxVarianceMinor: String(-tax),
    };
  });
  if (used.size !== entitlements.size) fail('ENTITLEMENT_UNAVAILABLE');

  // The journal must be exactly the stored settlements: a clearing debit per
  // receipt clearing account and one payable credit for the net cost.
  if (
    debitBy.size !== clearedBy.size ||
    [...clearedBy].some(([account, cents]) => debitBy.get(account) !== cents)
  )
    fail('CLEARING_CHANGED');
  if (
    creditBy.size !== 1 ||
    credits !== netCost ||
    [...creditBy.keys()].some((account) => debitBy.has(account))
  )
    fail('PAYABLE_CHANGED');

  allocations.sort((a, b) =>
    a.billLineId < b.billLineId ? -1 : a.billLineId > b.billLineId ? 1 : 0,
  );
  const plan = {
    companyId,
    entityId,
    recordId,
    currencyCode,
    issueClaimId: claim.claimId,
    issueGrantId: claim.grantId,
    issueReleaseId: claim.releaseId,
    issueEntryId: journal.entryId,
    ruleId: journal.ruleId,
    ruleVersion: journal.ruleVersion,
    netCostMinor: String(netCost),
    legs: ordered.map((line) => ({
      originalLine: line.lineNumber,
      accountId: line.accountId,
      roleId: line.roleId,
      qualifier: line.qualifier,
      dimensionSetId: line.dimensionSetId,
      side: line.side === 'D' ? ('C' as const) : ('D' as const),
      amountMinor: line.amountMinor,
    })),
    allocations,
  };
  const reversalDigest = createHash('sha256')
    .update(canonicalize({ version: 'receiptIssueReversal/v1', plan }))
    .digest('hex');
  if (
    history.expectedDigest !== undefined &&
    history.expectedDigest !== reversalDigest
  )
    fail('PLAN_STALE');
  return { ...plan, reversalDigest };
}
