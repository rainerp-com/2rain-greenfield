/**
 * Explain the pre-tax base of a successful delivery-only match, even when
 * held. The matcher already assigned any residual cents to specific lines.
 * Keep those shares and the original book credits together. No current
 * account map, tax election, permission or posting is implied.
 */
export function chargeBaseDistribution(match, receipts) {
    const byMovement = new Map(receipts.map((r) => [r.movementId, r]));
    const totals = new Map();
    const shares = match.lines.map((line) => {
        const receipt = line.clearingMovementId && byMovement.get(line.clearingMovementId);
        if (!receipt)
            throw new Error('MATCH_DELIVERY_UNAVAILABLE');
        const { clearingAccountId } = receipt;
        const relief = line.expectedMinor;
        if (relief > 0n) {
            totals.set(clearingAccountId, (totals.get(clearingAccountId) ?? 0n) + relief);
        }
        return {
            lineId: line.lineId,
            movementId: receipt.movementId,
            entryId: receipt.entryId,
            lineNumber: receipt.lineNumber,
            clearingAccountId,
            clearingMinor: relief,
            priceVarianceMinor: line.varianceMinor,
        };
    });
    const net = match.totalVarianceMinor;
    return {
        shares,
        clearingDebits: [...totals].map(([accountId, amountMinor]) => ({
            accountId,
            amountMinor,
        })),
        priceVariance: net === 0n
            ? null
            : {
                side: net > 0n ? 'D' : 'C',
                amountMinor: net > 0n ? net : -net,
            },
        baseMinor: match.chargedTotalMinor,
    };
}
