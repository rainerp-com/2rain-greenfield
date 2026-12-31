import { namesOf, onLive, type LiveEdit } from '../live-edits.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** CHANGE-1 (TRIAL, not for release): what was worked out is put on the design.
 * What holds saved values is put away behind it (`candidate.ts`). */
export function applyLiveChange(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLiveChange' }>,
): Outcome | null {
  if (!patch.difference)
    return refusal(
      'CUSTOMIZE_LIVE_CHANGE_INVALID',
      'Which change this is about was not looked up.',
    );
  const { design, later, gone } = onLive(
    authored,
    patch.difference as LiveEdit[],
  );
  const on = later.find((one) => 'was' in one && !('now' in one));
  if (on)
    return refusal(
      'CUSTOMIZE_LIVE_CHANGE_INVALID',
      `A later change stands on what this one takes off (${on.at.map((one) => (typeof one === 'string' ? one : one.one)).join(' ')}). Take that off first, or in the same press.`,
    );
  // What a later change made that names something which is not there any more.
  const naming = namesOf(design, gone);
  if (naming.length)
    return refusal(
      'CUSTOMIZE_LIVE_CHANGE_INVALID',
      `Something else still names what this takes off: ${[...new Set(naming.map(({ row, table }) => String(row.label ?? row.message ?? table)))].slice(0, 5).join(', ')}. Take that off first, or in the same press.`,
    );
  for (const table of Object.keys(authored))
    if (!(table in design)) delete authored[table];
  Object.assign(authored, design);
  return null;
}
