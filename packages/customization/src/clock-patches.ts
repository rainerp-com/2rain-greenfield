import { z } from 'zod';
import { draftId } from './change-kinds/draft-ids.js';

/**
 * CLOCK-FIX-1: the persisted members, and the drafter inputs as they are.
 * Alone here, so the list of all members (`patch.ts`) needs nothing of what
 * applies them.
 */
export const TimeCorrectionsPatch = z.strictObject({
  kind: z.literal('declareTimeCorrections'),
  entity: draftId,
  /** Where the credit for time corrected after it was invoiced is drafted. */
  credit: draftId.optional(),
});

export const DayClockPatch = z.strictObject({
  kind: z.literal('declareDayClock'),
  entity: draftId,
});
