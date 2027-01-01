import { ofStore, onLive, type StoredDifference } from '../live-edits.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** CHANGE-1: what was worked out when it was drafted is put on that very
 * design, and on no other. What holds saved values is put away behind it
 * (`candidate.ts`). */
export function applyLiveChange(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLiveChange' }>,
): Outcome | null {
  const difference =
    patch.difference && ofStore(patch.difference as StoredDifference);
  const design = difference && onLive(authored, difference);
  if (!design)
    return refusal(
      'CUSTOMIZE_LIVE_CHANGE_INVALID',
      patch.difference
        ? 'The application changed since this was worked out. Make the change again.'
        : 'Which change this is about was not looked up. It is drafted by itself, on the live design.',
    );
  for (const table of Object.keys(authored))
    if (!(table in design)) delete authored[table];
  Object.assign(authored, design);
  return null;
}
