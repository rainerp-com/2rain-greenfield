export const PUT_BACK_QUANTITY = 'putBack:';
export const PUT_BACK_PLACE = 'putBackPlace:';
/** What was typed, or what the page filled in. */
export const linePutBackChoice = (ask, submission) => ({
    told: ask.told,
    rows: ask.rows.map((row) => ({
        slipLineId: row.slipLineId,
        quantity: (submission[`${PUT_BACK_QUANTITY}${row.slipLineId}`] ?? '').trim() || '0',
        place: submission[`${PUT_BACK_PLACE}${row.slipLineId}`]?.trim() || null,
    })),
});
