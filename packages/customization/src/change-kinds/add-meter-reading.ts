import { z } from 'zod';
import { METER_NAME } from '../../../canonical-model/src/due-again-schema.js';
import { applyMeterReading } from '../apply/add-meter-reading.js';
import { dueCatalog, type DueChoice } from '../due-again-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that can carry a reading, with what each part can be. */
export interface MeterReadingOffer {
  readonly entityId: string;
  readonly label: string;
  readonly links: readonly DueChoice[];
  readonly days: readonly DueChoice[];
  readonly numbers: readonly DueChoice[];
  readonly texts: readonly DueChoice[];
  readonly yesNos: readonly DueChoice[];
}

/** The persisted member, and the drafter input: the model emits it as is. */
export const MeterReadingPatch = z.strictObject({
  kind: z.literal('addMeterReading'),
  entity: draftId,
  meter: METER_NAME,
  link: draftId,
  dayField: draftId,
  readingField: draftId,
  reasonField: draftId,
  newMeterField: draftId.optional(),
});
export type MeterReadingPatch = z.infer<typeof MeterReadingPatch>;

export function meterReadingOffers(
  definition: Readonly<Record<string, unknown>>,
): MeterReadingOffer[] {
  const catalog = dueCatalog(definition);
  return [...catalog.types]
    .filter(([id]) => catalog.own(id))
    .map(([entityId, label]) => ({
      entityId,
      label,
      links: catalog.links
        .filter((l) => l.from === entityId && l.to !== entityId)
        .map((l) => ({
          value: l.relationId,
          label:
            l.label === catalog.types.get(l.to)
              ? l.label
              : `${l.label} (${catalog.types.get(l.to)!})`,
        })),
      days: catalog.fields(entityId, 'date'),
      numbers: catalog.fields(entityId, 'number'),
      texts: catalog.fields(entityId, 'text'),
      yesNos: catalog.fields(entityId, 'yesNo'),
    }))
    .filter(
      (offer) =>
        offer.links.length &&
        offer.days.length &&
        offer.numbers.length &&
        offer.texts.length,
    )
    .sort((a, b) => a.label.localeCompare(b.label));
}

const pick =
  (key: 'links' | 'days' | 'numbers' | 'texts' | 'yesNos') =>
  (offer: unknown) =>
    (offer as MeterReadingOffer)[key];

/** SERVICE-DUE-1 descriptor: one schema for the form and the drafter. */
export const meterReadingKind = defineChangeKind({
  kind: 'addMeterReading',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_METER_READING_INVALID',
    repairable: false,
    rules: [
      'A meter reading is a number on a record type you built that belongs to a company, with a date, a text for the reason and a link to the record that has the meter. A record type records a reading of one meter of one linked record once. It is refused when a part is not listed, or when the record type already records that meter.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'meterReadingOffers', offers: meterReadingOffers },
  apply: applyMeterReading,
  drafter: {
    input: MeterReadingPatch,
    guidance:
      "Use addMeterReading when a number on a record is a reading of a meter of what it links to (hours run, distance). The record may be a return, a check, a job, or a small record type for readings alone. `meter` is the meter's name; record types that give the same name for the same linked type read one meter. From then on a reading lower than the one before it is refused unless `reasonField` (a text) says why or `newMeterField` (a yes/no) says the meter is new. A new meter starts anew: its first reading adds no use. Every ID is one listed for that record type. Declare the reading before a declareDue that counts by it. It gives no permission and changes no stored record.",
    examples: [
      {
        kind: 'addMeterReading',
        entity: 'northstar.app:entity.custom_example_check',
        meter: 'Hours',
        link: 'northstar.app:relation.custom_example_check_example',
        dayField: 'northstar.app:field.custom_example_check_day',
        readingField: 'northstar.app:field.custom_example_check_hours',
        reasonField: 'northstar.app:field.custom_example_check_reason',
      },
    ],
  },
  builder: {
    listed: true,
    reviewLabel: () => 'A reading of a meter',
    fields: [
      {
        name: 'meter',
        label: 'Name of the meter, for example Hours',
        control: 'text',
        required: true,
        maxLength: 40,
      },
      {
        name: 'link',
        label: 'The record that has the meter',
        control: 'select',
        required: true,
        options: pick('links'),
      },
      {
        name: 'readingField',
        label: 'The reading',
        control: 'select',
        required: true,
        options: pick('numbers'),
      },
      {
        name: 'dayField',
        label: 'The day it was read',
        control: 'select',
        required: true,
        options: pick('days'),
      },
      {
        name: 'reasonField',
        label: 'Where a person says why a reading is lower',
        control: 'select',
        required: true,
        options: pick('texts'),
      },
      {
        name: 'newMeterField',
        label: 'Yes/no: this is the first reading of a new meter (optional)',
        control: 'select',
        options: pick('yesNos'),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as MeterReadingOffer).entityId }),
    offerLabel: (offer) => (offer as MeterReadingOffer).label,
  },
});
