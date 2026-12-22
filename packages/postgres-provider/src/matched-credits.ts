import type { MatchResult } from '@north-star/canonical-model';
import type { PoolClient } from 'pg';

export interface Credit {
  readonly movement_id: string;
  readonly clearing_account_id: string;
  readonly units: string;
  readonly cents: string;
}

interface Origin {
  readonly movementId: string;
  readonly clearingAccountId: string;
  readonly currency: string;
}

// Take all receipt locks together, after resolving the complete saved line
// set. No quantity, account or expected price comes from a client request.
export async function lockMatchedCredits(
  client: PoolClient,
  company: string,
  sources: readonly Origin[],
) {
  const { rows } = await client.query<Credit>(
    `SELECT movement_id,clearing_account_id,trim_scale(open_quantity)::text AS units,
            open_minor::text AS cents
       FROM north_star_internal.bill_lock_receipts($1,$2,$3)`,
    [company, sources[0]!.currency, sources.map((s) => s.movementId)],
  );
  return rows;
}

// Resolve each split against the database allocation engine independently.
// Comparing totals alone loses residual cents that moved between bill lines.
export async function verifyMatchedCredits(
  client: PoolClient,
  credits: readonly Credit[],
  sources: readonly Origin[],
  match: Extract<MatchResult, { ok: true }>,
) {
  const byMovement = new Map(credits.map((row) => [row.movement_id, row]));
  const groups = new Map<string, { id: string; quantity: string }[]>();
  for (const source of sources) {
    if (
      byMovement.get(source.movementId)?.clearing_account_id !==
      source.clearingAccountId
    )
      throw new Error('MATCH_CREDIT_CHANGED');
    groups.set(source.movementId, []);
  }
  if (groups.size !== credits.length) throw new Error('MATCH_CREDIT_CHANGED');
  for (const line of match.lines) {
    const group =
      line.clearingMovementId && groups.get(line.clearingMovementId);
    if (!group) throw new Error('MATCH_CREDIT_CHANGED');
    group.push({ id: line.lineId, quantity: line.quantity });
  }
  const input = credits.map((c) => ({
    movement: c.movement_id,
    units: c.units,
    cents: c.cents,
    lines: groups.get(c.movement_id),
  }));
  const { rows } = await client.query<{
    movement: string;
    bill_line_id: string;
    amount: string;
  }>(
    `SELECT credit.movement,share.bill_line_id,share.clearing_minor::text AS amount
      FROM jsonb_to_recordset($1::jsonb) AS credit(movement uuid, units numeric, cents bigint, lines jsonb)
      CROSS JOIN LATERAL north_star_internal.bill_clearing_relief(
        credit.units,credit.cents,credit.lines) share`,
    [JSON.stringify(input)],
  );
  const remaining = new Map(match.lines.map((line) => [line.lineId, line]));
  for (const row of rows) {
    const line = remaining.get(row.bill_line_id);
    if (
      !line ||
      row.movement !== line.clearingMovementId ||
      row.amount !== String(line.expectedMinor)
    )
      throw new Error('MATCH_CREDIT_CHANGED');
    remaining.delete(row.bill_line_id);
  }
  if (remaining.size) throw new Error('MATCH_CREDIT_CHANGED');
}
