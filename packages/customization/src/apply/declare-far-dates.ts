import {
  farDatesIn,
  MOST_FAR_DATE_DAYS,
} from '../../../canonical-model/src/far-dates.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** GOING-OUT-1: one distance in `farDates`, named, changed or taken off. No
 * permission, action, field or stored value is written. */
export function applyFarDates(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFarDates' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FAR_DATES_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || entity.lifecycle === 'retired')
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const all = farDatesIn(authored);
  const now = all.find((one) => one.entityId === patch.entity)?.days;
  const days = patch.days === undefined ? undefined : Number(patch.days);
  if (days !== undefined && days > MOST_FAR_DATE_DAYS)
    return refuse(
      `Name at most ${String(MOST_FAR_DATE_DAYS)} days for “${type}”.`,
    );
  if (days === now)
    return refuse(
      now === undefined
        ? `“${type}” has no distance of its own; a date is far away after a year.`
        : `“${type}” already says so after ${String(now)} days.`,
    );
  const next = [
    ...all.filter((one) => one.entityId !== patch.entity),
    ...(days === undefined ? [] : [{ entityId: patch.entity, days }]),
  ];
  if (next.length) authored.farDates = next as never;
  else delete authored.farDates;
  return null;
}
