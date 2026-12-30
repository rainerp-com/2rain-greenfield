import { z } from 'zod';
import { BroughtButtonSchema } from '../../canonical-model/src/popup-actions.js';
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
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
export const DayClockPatch = z.strictObject({
    kind: z.literal('declareDayClock'),
    entity: draftId,
});
