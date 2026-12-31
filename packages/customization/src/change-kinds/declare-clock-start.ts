import { z } from 'zod';
import {
  clockOperations,
  clockStartHosts,
  selfPricedBy,
  type ClockStartHost,
} from '../../../canonical-model/src/clock-starts.js';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyClockStart } from '../apply/declare-clock-start.js';
import { copyEngineButtons } from '../apply/engine-buttons.js';
import { isTenantId } from '../apply/shared.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** Where the owner can say how a clock starts. */
export interface ClockStartOffer {
  readonly entityId: string;
  readonly label: string;
  /** `day`: it starts with the first clock on a job. `work`: a person names
   * one of its records while clocking in on what it belongs to. */
  readonly sort: 'day' | 'work';
  /** The record the named work belongs to. */
  readonly of?: string;
  readonly fields: readonly { readonly id: string; readonly label: string }[];
  /** The field chosen now. */
  readonly now?: string;
}

/** CLOCKS-1: the persisted member ; the model emits it without what
 * is written for it. It states the whole choice of one type; without a field it is off. */
export const ClockStartPatch = z.strictObject({
  kind: z.literal('declareClockStart'),
  entity: draftId,
  wordsField: draftId.optional(),
  jobAtEnd: z.enum(['ends', 'asks']).optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
/** The drafter input: all of it but what is written for it. */
const ClockStartDraft = ClockStartPatch.omit({ buttons: true });

export function clockStartOffers(
  definition: Readonly<Record<string, unknown>>,
): ClockStartOffer[] {
  return clockStartHosts(definition)
    .filter(
      (host: ClockStartHost) =>
        isTenantId(host.entityId) &&
        // Named work must stay without a price until somebody gives one.
        (!host.parent ||
          selfPricedBy(definition, host.entityId, host.parent.relationId) ===
            null),
    )
    .map(({ entityId, label, sort, parent, fields }) => {
      const now = clockOperations(definition).find(
        ({ clock }) =>
          clock.entityId === entityId && (clock.named ?? clock.startsWithJob),
      )?.clock;
      const chosen = now?.named?.textFieldId ?? now?.startsWithJob?.nameFieldId;
      return {
        entityId,
        label,
        sort,
        fields,
        ...(parent && { of: parent.label }),
        ...(chosen && { now: chosen }),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const clockStartKind = defineChangeKind({
  kind: 'declareClockStart',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_CLOCK_START_INVALID',
    repairable: true,
    rules: [
      'declareClockStart names a listed record type and, as wordsField, one of its listed fields. With sort "day" jobAtEnd is stated too, "ends" or "asks"; with sort "work" it is left out. Without wordsField the choice is taken off again. It is refused when it changes nothing, and when another day type starts with the first job already.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'clockStartOffers', offers: clockStartOffers },
  // Named work: the record it belongs to gets the button.
  brings: (patch, design) => {
    const named = clockOperations(design).find(
      ({ clock }) => clock.named && clock.entityId === patch.entity,
    )?.clock.named;
    return named
      ? {
          entityId: named.parentEntityId,
          acts: [{ action: 'clockInNamed' }],
        }
      : null;
  },
  apply: (authored, patch) => {
    const refused = applyClockStart(authored, patch);
    if (!refused) copyEngineButtons(authored, patch.buttons);
    return refused;
  },
  drafter: {
    input: ClockStartDraft,
    guidance:
      'Use declareClockStart for two wishes about how a clock starts. (1) "Clocking in on a job starts the day": the listed type with sort "day"; wordsField takes the name of the person and the day; jobAtEnd says what End the day does with a clock that still runs on a job: "ends" ends it at the same moment, "asks" asks the person first. It needs the day clock (declareDayClock) first. (2) "People can clock in on a job and just say what they do": the listed type with sort "work", the one whose records belong to the job; wordsField takes the words the person types. A record with that text is made on the job, without a price, and the clock starts on it; nothing charges it until somebody gives it a price. Leave wordsField out to take a choice off. Publishing gives nobody a right: who has no right to add such a record cannot clock in that way.',
    examples: [
      {
        kind: 'declareClockStart',
        entity: 'northstar.app:entity.custom_example',
        wordsField: 'northstar.app:field.custom_example_name',
        jobAtEnd: 'asks',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `How a clock starts on “${label}”` : 'How a clock starts',
    fields: [
      {
        name: 'wordsField',
        label:
          'The field that takes the words: the person and the day, or what the person says they do (none chosen: this is taken off)',
        control: 'select',
        options: (offer) =>
          (offer as ClockStartOffer).fields.map((field) => ({
            value: field.id,
            label: field.label,
          })),
      },
      {
        name: 'jobAtEnd',
        label: 'When somebody ends the day while clocked in on a job',
        control: 'select',
        options: (offer) =>
          (offer as ClockStartOffer).sort === 'day'
            ? [
                {
                  value: 'ends',
                  label: 'End that clock too, at the same time',
                },
                { value: 'asks', label: 'Ask them first' },
              ]
            : [],
      },
    ],
    offerInput: (offer) => ({ entity: (offer as ClockStartOffer).entityId }),
    offerLabel: (offer) => {
      const { label, sort, of, now, fields } = offer as ClockStartOffer;
      const chosen = fields.find((field) => field.id === now)?.label;
      return `${
        sort === 'day'
          ? `${label}: the day starts with the first clock on a job`
          : `${label}: a person says what they do on a ${of!}, and one is made`
      }${chosen ? ` (now: ${chosen})` : ''}`;
    },
    listed: true,
  },
});
