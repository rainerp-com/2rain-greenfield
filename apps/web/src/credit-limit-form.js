/** What was chosen, or null when it is not on offer. */
export function creditLimitSubmission(target, form) {
    const offer = target.creditLimit;
    if (form.requires !== 'creditLimit' || !offer)
        return null;
    const customer = offer.customers.find((one) => one.relationId === form.customer);
    const amount = offer.amounts[Number(form.amount)];
    const agreed = offer.stages.filter((_stage, index) => form[`agreed${String(index)}`] !== undefined);
    const through = target.moves.find((move) => move.operationId === form.letThrough);
    if (!customer || !amount || !agreed.length)
        return null;
    return {
        kind: 'creditLimit',
        customer: customer.relationId,
        limit: String(form.limit),
        amount: {
            field: amount.fieldId,
            ...(amount.relationId ? { lines: amount.relationId } : {}),
        },
        agreed,
        // Without a text for the reason the change itself says what is missing.
        ...(through
            ? {
                letThrough: {
                    action: through.label,
                    reason: String(form.reason ?? '') || 'none',
                },
            }
            : {}),
    };
}
