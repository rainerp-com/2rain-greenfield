import { z } from 'zod';
import { applyDayClock, dayClockHosts } from '../apply/declare-day-clock.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that could carry the clock of a person's whole day. */
export interface DayClockOffer {
  readonly entityId: string;
  readonly label: string;
}

/** CLOCK-FIX-1. The persisted member, and the drafter input as it is. */
export const DayClockPatch = z.strictObject({
  kind: z.literal('declareDayClock'),
  entity: draftId,
});

export function dayClockOffers(
  definition: Readonly<Record<string, unknown>>,
): DayClockOffer[] {
  return dayClockHosts(definition)
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const dayClockKind = defineChangeKind({
  kind: 'declareDayClock',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_DAY_CLOCK_INVALID',
    repairable: true,
    rules: [
      'declareDayClock names a listed record type: one built in Customize, owned by one company, that is not a line and has no time entries yet. It is offered once another record type has time entries. It cannot be taken back or turned into time entries of a job.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'dayClockOffers', offers: dayClockOffers },
  apply: (authored, patch, { previous }) =>
    applyDayClock(authored, patch, previous),
  drafter: {
    input: DayClockPatch,
    guidance:
      'Use declareDayClock when an owner wants people to clock their whole day beside their time on jobs ("when did they arrive and leave", "how much of the day is on no job"). It puts Start the day, End the day and a Time list on a record type for that, for example “Work day” (add it first with addRecordType when there is none, then draft this change once it is live). A person can have one day and one job running at the same time. The day is never the hours of a job: it cannot be billed, costed or totalled. My time then shows each day, its time on jobs and its time on no job. For time on jobs use addTimeEntries.',
    examples: [
      {
        kind: 'declareDayClock',
        entity: 'northstar.app:entity.custom_example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Clock the whole day on “${label}”` : 'Clock the whole day',
    fields: [],
    offerInput: (offer) => ({ entity: (offer as DayClockOffer).entityId }),
    offerLabel: (offer) => (offer as DayClockOffer).label,
    listed: true,
  },
});
