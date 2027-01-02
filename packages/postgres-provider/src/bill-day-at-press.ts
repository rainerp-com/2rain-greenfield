import type { PoolClient } from 'pg';

import { datedAtPress } from '../../canonical-model/src/bill-making.js';
import type { DocumentGenerationBillTarget } from '../../canonical-model/src/document-generation-schema.js';

/** PICK-1: the day a new draft has at once, as its company counts days; nothing
 * where somebody types it, and then nothing is asked of the database either. */
export async function billDayAtPress(
  client: PoolClient,
  bill: DocumentGenerationBillTarget,
  company: string,
  at: string,
): Promise<string | undefined> {
  if (!datedAtPress(bill)) return undefined;
  const { rows } = await client.query<{ day: string }>(
    'SELECT platform.billing_draft_day($1,$2)::text AS day',
    [company, at],
  );
  return rows[0]!.day;
}

/** A chosen press owns one instant and (when needed) one company day, even
 * when several customers receive different drafts in the same transaction.
 * Without the choice, use the existing live clock and ask no calendar. */
export function billPressClock(
  client: PoolClient,
  bill: DocumentGenerationBillTarget,
  company: string,
  currentInstant: () => string,
) {
  const instant = datedAtPress(bill) ? currentInstant() : undefined;
  let day: Promise<string | undefined> | undefined;
  return {
    chosen: instant !== undefined,
    now: () => instant ?? currentInstant(),
    day: () =>
      instant === undefined
        ? billDayAtPress(client, bill, company, currentInstant())
        : (day ??= billDayAtPress(client, bill, company, instant)),
  };
}

export type BillPressClock = ReturnType<typeof billPressClock>;
