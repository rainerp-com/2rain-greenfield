import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
const MAX = 9223372036854775807n;
const INTEGER = /^-?(0|[1-9][0-9]*)$/u;
// Stored numeric(…,18) quantities, as trim_scale or plain text.
const DECIMAL = /^-?(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/u;
function fail(code) {
    throw new Error(`RECEIPT_REVERSAL_${code}`);
}
function minor(value, code) {
    if (typeof value !== 'string' || !INTEGER.test(value))
        fail(code);
    const parsed = BigInt(value);
    if (parsed > MAX || parsed < -MAX)
        fail(code);
    return parsed;
}
function positiveQuantity(value) {
    if (typeof value !== 'string' ||
        !DECIMAL.test(value) ||
        value.startsWith('-'))
        fail('SETTLEMENT_INVALID');
    if (!/[1-9]/u.test(value))
        fail('SETTLEMENT_INVALID');
    return value;
}
function unique(rows, key, code) {
    const seen = new Map();
    for (const row of rows) {
        const k = key(row);
        if (seen.has(k))
            fail(code);
        seen.set(k, row);
    }
    return seen;
}
export function planReceiptIssueReversal(history) {
    const { target } = history;
    const { companyId, entityId, recordId, currencyCode } = target;
    const sameRecord = (row) => row.entityId === entityId && row.recordId === recordId;
    // Identity: exactly one posted issue, and no void of any kind on record.
    if (!history.claims.every(sameRecord) ||
        !history.dispositions.every(sameRecord))
        fail('IDENTITY_CHANGED');
    if (history.claims.some((c) => c.reasonCode !== 'openItem.issue') ||
        history.dispositions.some((d) => d.reasonCode !== 'openItem.issue') ||
        history.settlements.some((s) => s.reversalOf !== null))
        fail('ALREADY_REVERSED');
    if (history.claims.length !== 1 || history.dispositions.length !== 1)
        fail('ISSUE_REQUIRED');
    const [claim] = history.claims;
    const [disposition] = history.dispositions;
    if (claim.companyId !== companyId || claim.originalEntryId !== null)
        fail('IDENTITY_CHANGED');
    if (disposition.companyId !== companyId ||
        disposition.grantId !== claim.grantId ||
        disposition.currencyCode !== currencyCode)
        fail('DISPOSITION_MISMATCH');
    if (disposition.entryId === null || disposition.notPosted !== null)
        fail('POSTING_REQUIRED');
    // The issue journal itself, bound to this claim and disposition.
    const { journal } = history;
    if (journal.entryId !== disposition.entryId ||
        journal.companyId !== companyId ||
        journal.currencyCode !== currencyCode ||
        journal.entryKind !== 'posting' ||
        journal.reasonCode !== 'openItem.issue' ||
        journal.sourceTypeId !== entityId ||
        journal.recordId !== recordId ||
        journal.inputsDigest !== claim.inputsDigest)
        fail('JOURNAL_MISMATCH');
    if (!journal.lines.length)
        fail('JOURNAL_MISMATCH');
    unique(journal.lines, (l) => String(l.lineNumber), 'JOURNAL_MISMATCH');
    const ordered = [...journal.lines].sort((a, b) => a.lineNumber - b.lineNumber);
    let debits = 0n;
    let credits = 0n;
    const debitBy = new Map();
    const creditBy = new Map();
    for (const line of ordered) {
        if (!Number.isSafeInteger(line.lineNumber) || line.lineNumber < 1)
            fail('JOURNAL_MISMATCH');
        const amount = minor(line.amountMinor, 'JOURNAL_MISMATCH');
        if (amount <= 0n)
            fail('JOURNAL_MISMATCH');
        const side = line.side === 'D'
            ? debitBy
            : line.side === 'C'
                ? creditBy
                : fail('JOURNAL_MISMATCH');
        side.set(line.accountId, (side.get(line.accountId) ?? 0n) + amount);
        if (line.side === 'D')
            debits += amount;
        else
            credits += amount;
    }
    if (debits !== credits || debits > MAX)
        fail('JOURNAL_UNBALANCED');
    // Settlements: one live, exact row per bill line, all under this claim.
    if (!history.settlements.length)
        fail('SETTLEMENTS_INCOMPLETE');
    unique(history.settlements, (s) => s.settlementId, 'SETTLEMENT_DUPLICATE');
    unique(history.settlements, (s) => s.billLineId, 'SETTLEMENT_DUPLICATE');
    const entitlements = unique(history.entitlements, (e) => e.movementId, 'ENTITLEMENT_DUPLICATE');
    unique(history.entitlements, (e) => `${e.receiptEntryId}/${e.receiptLineNumber}`, 'ENTITLEMENT_DUPLICATE');
    const used = new Set();
    const clearedBy = new Map();
    let netCost = 0n;
    const allocations = history.settlements.map((s) => {
        if (s.claimId !== claim.claimId || s.companyId !== companyId)
            fail('SETTLEMENTS_MIXED');
        if (s.currencyCode !== currencyCode)
            fail('CURRENCY_CHANGED');
        const quantity = positiveQuantity(s.quantity);
        const clearing = minor(s.clearingMinor, 'SETTLEMENT_INVALID');
        const cost = minor(s.lineCostMinor, 'SETTLEMENT_INVALID');
        const price = minor(s.priceVarianceMinor, 'SETTLEMENT_INVALID');
        const tax = minor(s.taxVarianceMinor, 'SETTLEMENT_INVALID');
        if (cost !== clearing + price + tax ||
            clearing < 0n ||
            tax < 0n ||
            cost < tax)
            fail('SETTLEMENT_INVALID');
        // The issue path has no variance account. A varied line cannot be undone
        // by this plan, and must not be netted into an exact one.
        if (price !== 0n || tax !== 0n)
            fail('EXACT_REQUIRED');
        const credit = entitlements.get(s.movementId);
        if (!credit)
            fail('ENTITLEMENT_UNAVAILABLE');
        if (credit.companyId !== companyId || credit.currencyCode !== currencyCode)
            fail('ENTITLEMENT_UNAVAILABLE');
        used.add(s.movementId);
        clearedBy.set(credit.clearingAccountId, (clearedBy.get(credit.clearingAccountId) ?? 0n) + clearing);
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
    if (used.size !== entitlements.size)
        fail('ENTITLEMENT_UNAVAILABLE');
    // The journal must be exactly the stored settlements: a clearing debit per
    // receipt clearing account and one payable credit for the net cost.
    if (debitBy.size !== clearedBy.size ||
        [...clearedBy].some(([account, cents]) => debitBy.get(account) !== cents))
        fail('CLEARING_CHANGED');
    if (creditBy.size !== 1 ||
        credits !== netCost ||
        [...creditBy.keys()].some((account) => debitBy.has(account)))
        fail('PAYABLE_CHANGED');
    allocations.sort((a, b) => a.billLineId < b.billLineId ? -1 : a.billLineId > b.billLineId ? 1 : 0);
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
            side: line.side === 'D' ? 'C' : 'D',
            amountMinor: line.amountMinor,
        })),
        allocations,
    };
    const reversalDigest = createHash('sha256')
        .update(canonicalize({ version: 'receiptIssueReversal/v1', plan }))
        .digest('hex');
    if (history.expectedDigest !== undefined &&
        history.expectedDigest !== reversalDigest)
        fail('PLAN_STALE');
    return { ...plan, reversalDigest };
}
