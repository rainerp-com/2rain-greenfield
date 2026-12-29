/**
 * OUTSIDE-1: the small copies of pictures that people outside may see
 * (migration `outside_pictures`). SQL says which there should be and takes away
 * the others; the points of a picture are worked on here, between two calls and
 * in no transaction, by a process of its own (`small-picture.ts`).
 */
import type { Pool } from 'pg';

import { smallPictureOf } from './small-picture.js';

interface Due {
  readonly tenant: string;
  readonly environment: string;
  readonly company: string;
  readonly record: string;
  readonly field: string;
  readonly original: string;
  readonly bytes: Buffer;
}

/**
 * Staff worker, as the login that cleans up for it: takes away each copy that
 * nobody may see any more, and makes one that is missing. True while there may
 * be more to make. Killed in the middle nothing is written down, so that very
 * picture is due again.
 */
export async function makeOutsidePicture(
  workflowWorker: Pick<Pool, 'query'>,
  signal?: AbortSignal,
  make: typeof smallPictureOf = smallPictureOf,
): Promise<boolean> {
  const { rows } = await workflowWorker.query<Due>(
    'SELECT * FROM platform.outside_picture_due()',
  );
  const [due] = rows;
  if (!due) return false;
  const made = await make(due.bytes, signal);
  await workflowWorker.query(
    'SELECT platform.outside_picture_keep($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      due.tenant,
      due.environment,
      due.company,
      due.record,
      due.field,
      due.original,
      'copy' in made ? made.copy : null,
      'why' in made ? made.why : null,
    ],
  );
  return true;
}
