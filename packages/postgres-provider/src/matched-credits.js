// Take all receipt locks together, after resolving the complete saved line
// set. No quantity, account or expected price comes from a client request.
export async function lockMatchedCredits(client, company, sources) {
    const { rows } = await client.query(`SELECT movement_id,clearing_account_id,trim_scale(open_quantity)::text AS units,
            open_minor::text AS cents
       FROM north_star_internal.bill_lock_receipts($1,$2,$3)`, [company, sources[0].currency, sources.map((s) => s.movementId)]);
    return rows;
}
// Resolve each split against the database allocation engine independently.
// Comparing totals alone loses residual cents that moved between bill lines.
export async function verifyMatchedCredits(client, credits, sources, match) {
    const byMovement = new Map(credits.map((row) => [row.movement_id, row]));
    const groups = new Map();
    for (const source of sources) {
        if (byMovement.get(source.movementId)?.clearing_account_id !==
            source.clearingAccountId)
            throw new Error('MATCH_CREDIT_CHANGED');
        groups.set(source.movementId, []);
    }
    if (groups.size !== credits.length)
        throw new Error('MATCH_CREDIT_CHANGED');
    for (const line of match.lines) {
        const group = line.clearingMovementId && groups.get(line.clearingMovementId);
        if (!group)
            throw new Error('MATCH_CREDIT_CHANGED');
        group.push({ id: line.lineId, quantity: line.quantity });
    }
    const input = credits.map((c) => ({
        movement: c.movement_id,
        units: c.units,
        cents: c.cents,
        lines: groups.get(c.movement_id),
    }));
    const { rows } = await client.query(`SELECT credit.movement,share.bill_line_id,share.clearing_minor::text AS amount
      FROM jsonb_to_recordset($1::jsonb) AS credit(movement uuid, units numeric, cents bigint, lines jsonb)
      CROSS JOIN LATERAL north_star_internal.bill_clearing_relief(
        credit.units,credit.cents,credit.lines) share`, [JSON.stringify(input)]);
    const remaining = new Map(match.lines.map((line) => [line.lineId, line]));
    for (const row of rows) {
        const line = remaining.get(row.bill_line_id);
        if (!line ||
            row.movement !== line.clearingMovementId ||
            row.amount !== String(line.expectedMinor))
            throw new Error('MATCH_CREDIT_CHANGED');
        remaining.delete(row.bill_line_id);
    }
    if (remaining.size)
        throw new Error('MATCH_CREDIT_CHANGED');
}
