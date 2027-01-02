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
