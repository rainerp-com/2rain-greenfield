import { z } from 'zod';
import { applyStartingValue } from '../apply/declare-starting-value.js';
import {
  startingValueOffers,
  type StartingValueOffer,
} from '../starting-value-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

const joined = (parts: number) =>
  z
    .string()
    .max(560)
    .regex(new RegExp(`^\\S+(?: \\S+){${String(parts - 1)}}$`, 'u'))
    .meta({ description: 'A listed value, exactly as it is listed' });

/**
 * The persisted member, and the drafter input. A field has one such rule:
 * naming the field again changes it, `remove` takes it off.
 */
export const StartingValuePatch = z.strictObject({
  kind: z.literal('declareStartingValue'),
  entity: draftId,
  fieldId: draftId,
  /** "link field" of the offer's sources. */
  from: joined(2).optional(),
  /** "record type, up to, percentage" of the offer's mark-ups. */
  markUp: joined(3).optional(),
  /** "link field": the higher of the two; the same link as `from`. */
  atLeast: joined(2).optional(),
  /** "link field": where `from` gives nothing. */
  otherwise: joined(2).optional(),
  otherwiseAmount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/u)
    .optional(),
  remove: z.literal('yes').optional(),
});

const offered = (offer: unknown) => offer as StartingValueOffer;
const sources = (offer: unknown) => offered(offer).sources;
const amounts = (offer: unknown) =>
  offered(offer).amount ? offered(offer).sources : [];

/** LOOKUP-KEEP-1 descriptor: one schema for the form and the drafter. */
export const startingValueKind = defineChangeKind({
  kind: 'declareStartingValue',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_STARTING_VALUE_INVALID',
    repairable: true,
    rules: [
      'declareStartingValue names a listed field of a record type you built and, in from, one of its listed sources exactly as listed (a link and a field of the linked record). Both hold the same kind of value; money is in the same one currency on both sides and nothing is converted. atLeast is a source of the same link. Give otherwise (a listed source) or otherwiseAmount (a plain number), never both. markUp is one of the listed mark-ups of the field. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'startingValueOffers', offers: startingValueOffers },
  apply: (authored, patch, context) =>
    applyStartingValue(authored, patch, (into, entity, field) =>
      context.addField(
        into,
        { kind: 'addField', entity, field },
        context.previous,
      ),
    ),
  drafter: {
    input: StartingValuePatch,
    guidance:
      'Use declareStartingValue when a field should be filled in from the linked record but a person may change it ("a new job starts at the customer’s hourly price", "the delivery charge starts as the one of the site", "the selling price is the cost plus our mark-up"). The value is looked up when the record is saved with the field empty and then stays: a later change of the linked record changes no saved record. Use addDerivedValue instead when nobody may type over it. `from` is a listed source of the field. `otherwise` or `otherwiseAmount` says what it is when the linked record has none (the company’s own price). For a mark-up by bands, first add a record type with an optional money field for the upper limit and a decimal field for the percentage; it is then listed under markUps, and `atLeast` may name the list price on the same linked record. The company fills the bands in as records; leave the limit of the last one empty. Two fields that show what was looked up and where it came from are added by itself. Naming the same field again changes the rule; `remove: "yes"` takes it off and keeps all values. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_jobs',
        fieldId: 'northstar.app:field.custom_example_jobs_hourly_price',
        from: 'northstar.app:relation.custom_example_jobs_customer northstar.app:field.custom_party_hourly_price',
        otherwiseAmount: '95.00',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `What a field starts as: “${label}”`,
    fields: [
      {
        name: 'from',
        label: 'It starts as',
        control: 'select',
        options: sources,
      },
      {
        name: 'markUp',
        label: 'plus the mark-up from your own table',
        control: 'select',
        options: (offer) => offered(offer).markUps,
      },
      {
        name: 'atLeast',
        label: 'but at least (of the same linked record)',
        control: 'select',
        options: amounts,
      },
      {
        name: 'otherwise',
        label: 'Where there is none, it starts as',
        control: 'select',
        options: sources,
      },
      {
        name: 'otherwiseAmount',
        label: 'or as this set amount',
        control: 'text',
        maxLength: 19,
      },
      {
        name: 'remove',
        label: 'Take the rule off instead (all values stay)',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => ({
      entity: offered(offer).entityId,
      fieldId: offered(offer).fieldId,
    }),
    offerLabel: (offer) => {
      const { label, now } = offered(offer);
      return now ? `${label} (now: ${now})` : label;
    },
    listed: true,
  },
});
