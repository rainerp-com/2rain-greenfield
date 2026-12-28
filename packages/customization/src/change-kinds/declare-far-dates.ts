import { z } from 'zod';
import {
  FAR_DATE_DAYS,
  farDatesIn,
  MOST_FAR_DATE_DAYS,
} from '../../../canonical-model/src/far-dates.js';
import { applyFarDates } from '../apply/declare-far-dates.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type, and the distance its company named for it. */
export interface FarDatesOffer {
  readonly entityId: string;
  readonly label: string;
  readonly days: number | null;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const FarDatesPatch = z.strictObject({
  kind: z.literal('declareFarDates'),
  entity: draftId,
  /** Left out: a year again. */
  days: z
    .string()
    .regex(/^[1-9]\d{0,4}$/u)
    .optional(),
});

type Row = Record<string, unknown>;
const entitiesOf = (def: Readonly<Row>) =>
  (def.entities ?? []) as readonly Row[];
export function farDatesOffers(definition: Readonly<Row>): FarDatesOffer[] {
  const named = new Map(
    farDatesIn(definition).map((one) => [one.entityId, one.days]),
  );
  return entitiesOf(definition)
    .filter((entity) => entity.lifecycle === 'active')
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      days: named.get(String(entity.entityId)) ?? null,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the approver reads for each distance that is named, moved or gone. */
export function farDatesSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const days = (def: Readonly<Row>, id: string) =>
    farDatesIn(def).find((one) => one.entityId === id)?.days;
  const ids = [
    ...new Set([...farDatesIn(from), ...farDatesIn(to)].map((r) => r.entityId)),
  ];
  return ids
    .filter((id) => days(from, id) !== days(to, id))
    .map((id) => {
      const label = String(
        entitiesOf(to).find((e) => e.entityId === id)?.label ?? id,
      );
      const [was, now] = [days(from, id), days(to, id)];
      const say = (n: number | undefined) =>
        n === undefined
          ? `a year (${String(FAR_DATE_DAYS)} days)`
          : `${String(n)} days`;
      return `A form of “${label}” that asks for a date says so before the yes when the date is more than ${say(now)} ahead; before, after ${say(was)}. It only warns: the person can go on. Nothing that is saved changes.`;
    });
}

/** GOING-OUT-1 descriptor: one schema for the form and the drafter. */
export const farDatesKind = defineChangeKind({
  kind: 'declareFarDates',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_FAR_DATES_INVALID',
    repairable: true,
    rules: [
      `declareFarDates names a listed record type and days, a whole number from 1 to ${String(MOST_FAR_DATE_DAYS)} written as text; without days the record type goes back to a year. It is refused when it changes nothing.`,
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'farDatesOffers', offers: farDatesOffers },
  apply: applyFarDates,
  drafter: {
    input: FarDatesPatch,
    guidance:
      'Use declareFarDates when the owner says how far ahead a date on the forms of a record type may lie before it is probably a typing mistake ("warn us when somebody books more than 90 days ahead", "our contracts run for five years, do not ask about that"). Every form already warns after a year; days names another distance for one record type, and leaving days out goes back to a year. It is a warning that a person can pass, never a refusal: when a date must not be allowed at all, use addValidation. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareFarDates',
        entity: 'northstar.app:entity.custom_example',
        days: '90',
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Dates far away: “${label}”` : 'Dates far away',
    fields: [
      {
        name: 'days',
        label:
          'Say so when a date is more than this many days ahead (empty: a year)',
        control: 'text',
        maxLength: 5,
        now: (offer) => {
          const { days } = offer as FarDatesOffer;
          return days === null ? '' : String(days);
        },
      },
    ],
    offerInput: (offer) => ({ entity: (offer as FarDatesOffer).entityId }),
    offerLabel: (offer) => {
      const { label, days } = offer as FarDatesOffer;
      return `${label}${days === null ? '' : ` (${String(days)} days now)`}`;
    },
    listed: true,
  },
});
