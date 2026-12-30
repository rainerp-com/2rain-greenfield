/** The tick of a kind of held money: this, then the kind. */
export const HELD_TICK = 'held:';
/** What was chosen, or null when it is not on offer. */
export function billsPaidSubmission(target, form) {
    if (form.requires !== 'billsPaid' || !target.billsPaid)
        return null;
    const through = target.moves.find((move) => move.operationId === form.letThrough);
    const share = typeof form.share === 'string' ? form.share.trim() : '';
    // By the kind itself, never by its place in the list, which another change
    // may have moved since; one that is gone is refused in words by the change.
    const held = Object.keys(form).flatMap((name) => name.startsWith(HELD_TICK) && form[name] === 'yes'
        ? [name.slice(HELD_TICK.length)]
        : []);
    return {
        kind: 'billsPaid',
        ...(share && share !== '100' ? { share } : {}),
        ...(held.length ? { held } : {}),
        ...(target.billsPaid.goesOut && form.atOut === 'yes'
            ? { atOut: true }
            : {}),
        // Without a text for the reason the change itself says what is missing.
        ...(through
            ? {
                letThrough: {
                    action: through.label,
                    reason: typeof form.reason === 'string' && form.reason
                        ? form.reason
                        : 'none',
                },
            }
            : {}),
    };
}
