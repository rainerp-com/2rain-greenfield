import { z } from 'zod';
import { applyStartingValue } from '../apply/declare-starting-value.js';
import {
  CHOSEN_BEFORE,
  startingValueOffers,
  THIS_RECORD,
  type StartingValueOffer,
} from '../starting-value-offers.js';
import { TODAY } from '../apply/starting-price.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

const joined = (parts: number, atMost = parts) =>
  z
    .string()
    .max(560)
    .regex(
      new RegExp(
        `^\\S+(?: \\S+){${String(parts - 1)},${String(atMost - 1)}}$`,
        'u',
      ),
    )
    .meta({ description: 'A listed value, exactly as it is listed' });

/**
 * The persisted member, and the drafter input. A field has one such rule:
 * naming the field again changes it, `remove` takes it off.
 */
export const StartingValuePatch = z.strictObject({
  kind: z.literal('declareStartingValue'),
  entity: draftId,
  fieldId: draftId,
  /** "link field" of the offer's sources, "link link field" one link further
   * on; "this field" on the record itself; CHOICE-MEMORY-1: "chosenBefore". */
  from: z.union([joined(2, 3), z.literal(CHOSEN_BEFORE)]).optional(),
  /** With "chosenBefore": what has to be the same, "field" or "link field" of
   * the record a line stands on. */
  same: z.array(joined(1, 2)).max(4).optional(),
  /** With it: the stages in which a record does not count. */
  notIn: z.array(draftId).max(32).optional(),
  /** FIRST-GUESS-1: the date that says when a record was, "field" or "link
   * field": what was brought in is put in order by it. */
  recordDay: joined(1, 2).optional(),
  /** Where nothing was chosen before, the form proposes a guess. */
  guess: z.literal('yes').optional(),
  /** "record type, up to, percentage" of the offer's mark-ups. */
  markUp: joined(3).optional(),
  /** So many percent on top of `from`, or off with a minus; or `markUp`. */
  percent: z
    .string()
    .regex(/^-?(?:0|[1-9]\d{0,3})(?:\.\d{1,4})?$/u)
    .optional(),
  /** "link field": the higher of the two; the same link as `from`. */
  atLeast: joined(2).optional(),
  /** "link field": where `from` gives nothing. */
  otherwise: joined(2, 3).optional(),
  /** The same, where `otherwise` gives nothing either. */
  otherwiseNext: joined(2, 3).optional(),
  otherwiseAmount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/u)
    .optional(),
  /** PRICE-LIST-ANY-1, with a source of prices: the quantity it is for, the
   * link to whose price it is, and a date or "today". */
  quantityField: draftId.optional(),
  whose: draftId.optional(),
  day: z.union([draftId, z.literal(TODAY)]).optional(),
  /** A field of its own that keeps every place of the price: `fieldId` keeps
   * two, and a price of 0.125 would leave it empty. */
  places: z.literal('all').optional(),
  /** With supplier prices: where there is none, the last price paid. */
  lastPrice: z.literal('yes').optional(),
  /** Only a link: the form suggests it and a person saves it. */
  suggest: z.literal('yes').optional(),
  remove: z.literal('yes').optional(),
});

const offered = (offer: unknown) => offer as StartingValueOffer;
const sources = (offer: unknown) => offered(offer).sources;
const prices = (offer: unknown) => offered(offer).prices;
/** What stands on a record: a price of a list is no such source. */
const plain = (offer: unknown) =>
  sources(offer).filter(
    ({ value }) => !prices(offer)?.sources.some((one) => one.value === value),
  );
const amounts = (offer: unknown) => (offered(offer).amount ? plain(offer) : []);

/** LOOKUP-KEEP-1 descriptor: one schema for the form and the drafter. */
export const startingValueKind = defineChangeKind({
  kind: 'declareStartingValue',
  upgrade: true,
  takenOff: {
    holds: ['money'],
    fills: ({ fieldId }) => [fieldId],
    // Only a value looked up on a linked record. No price list,
    // remembered choice, mark-up or replacement of an earlier source.
    keepsAtEnd: (p) =>
      p.from &&
      !p.remove &&
      p.from !== CHOSEN_BEFORE &&
      !p.from.startsWith(`${THIS_RECORD} `) &&
      p.percent === undefined &&
      !p.markUp &&
      !p.quantityField &&
      !p.whose &&
      !p.day &&
      !p.places &&
      !p.lastPrice &&
      !p.suggest
        ? { table: 'resolvedValues', entity: p.entity, field: p.fieldId }
        : null,
  },
  refusal: {
    code: 'CUSTOMIZE_STARTING_VALUE_INVALID',
    repairable: true,
    rules: [
      'declareStartingValue names a listed field or link and, in from, one of its listed sources exactly as listed (a link and a field of the linked record, or two links and a field). A listed one with "closed" cannot start by itself, for the reason given there. otherwiseNext is a listed source too and needs otherwise; the places are asked in the order from, otherwise, otherwiseNext. Both hold the same kind of value; money is in the same one currency on both sides and nothing is converted. atLeast is a source of the same link. Give otherwise (a listed source) or otherwiseAmount (a plain number), never both. markUp is one of the listed mark-ups of the field; percent is a plain number above -100 and not 0; never both. A source that begins with "this" stands on the same record and needs one of the two. Where the record names its own currency there is no otherwise. It is refused when it changes nothing.',
      'A source that begins with priceLists or supplierPrices is a price: it needs quantityField, whose and day (a listed date, or "today"), each exactly as listed under prices, and no markUp, percent, atLeast, otherwise or otherwiseAmount. places "all" adds a field beside it that keeps every decimal place, where keepsPlaces is listed. lastPrice "yes" goes only with supplierPrices and only where lastPaid is listed. The currency its record names must be a required field; from then on it is fixed when a record is made.',
      'from "chosenBefore" needs same: one to four values listed under memory.same, and may have notIn (stages listed under memory.stages), recordDay (one listed under memory.days) and, where memory.guess is listed, guess "yes"; otherwise and otherwiseNext may follow it, nothing else. A field listed with memory.onlySuggest needs suggest "yes".',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'startingValueOffers', offers: startingValueOffers },
  apply: (authored, patch, context) =>
    applyStartingValue(
      authored,
      patch,
      (into, entity, field) =>
        context.addField(
          into,
          { kind: 'addField', entity, field },
          context.previous,
        ),
      context.make,
    ),
  drafter: {
    input: StartingValuePatch,
    guidance:
      'Use declareStartingValue when a field starts from a linked record and may change. The owner says it, for example ("a new job starts at the customer’s hourly price", "the delivery charge starts as the one of the site", "the selling price is the cost plus our mark-up"). The value is looked up when the record is saved with the field empty and then stays: a later change of the linked record changes no saved record. Use addDerivedValue instead when nobody may type over it. It is not for amounts alone: a link ("a contract gets the salesperson of its customer"), a choice, a line of text, an address, a date with a time and a currency start the same way. `from` is a listed source of the field; one with two links is one link further on ("the salesperson of the customer of the job"). `otherwise` or `otherwiseAmount` says what it is when the linked record has none (the company’s own price); `otherwiseNext` is asked where `otherwise` has none either ("from the customer, otherwise from the site, otherwise from the shop"). A field listed with "closed" is given by a person: say why instead of drafting it. A link listed with "onlySuggested" decides something, for the reason given there: draft it with `suggest: "yes"`, and say that the form then suggests it and a person saves it. For a mark-up by bands, first add a record type with an optional money field for the upper limit and a decimal field for the percentage; it is then listed under markUps, and `atLeast` may name the list price on the same linked record. The company fills the bands in as records; leave the limit of the last one empty. For one mark-up without a table give `percent` ("plus 25 percent": "25"; "10 percent less": "-10"). When the cost stands on the record or line itself (what outside work, travel or freight costs there), use the listed source that begins with "this": it needs `percent` or `markUp`; one percentage counts for every line of the list, so work with another mark-up gets a line table of its own with its own rule and its own bill button, or a table by cost; and when the cost is changed later the price stays and the page says what it would be. For the price of an item on a line, use the listed source that begins with priceLists (what a customer pays: by list, date and quantity) or supplierPrices (what a supplier asks; the record type “Supplier prices” is made with it where it is missing) with quantityField, whose and day; it is asked again when the quantity changes and nobody typed over it. A price is never rounded: where the field keeps fewer decimal places than the price has, it stays empty and says so; places "all" starts a new field that keeps them all instead. Two fields that show what was looked up and where it came from are added by itself. For "what we chose last time for the same supplier" use from "chosenBefore" with same: the newest choice of a person on an earlier record with the same values is proposed, on the form always shown before it is saved; recordDay is the date of the record, for old ones brought in from a file; guess "yes" lets the form propose a guess from the words of the record where nothing was chosen yet. Naming the same field again changes the rule; `remove: "yes"` takes it off and keeps all values. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_jobs',
        fieldId: 'northstar.app:field.custom_example_jobs_hourly_price',
        from: 'northstar.app:relation.custom_example_jobs_customer northstar.app:field.custom_party_hourly_price',
        otherwiseAmount: '95.00',
      },
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_jobs_outside_work',
        fieldId: 'northstar.app:field.custom_example_jobs_outside_work_price',
        from: 'this northstar.app:field.custom_example_jobs_outside_work_cost',
        percent: '25',
      },
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_orders_lines',
        fieldId: 'northstar.app:field.custom_example_orders_lines_price',
        from: 'priceLists northstar.app:relation.custom_example_orders_lines_item',
        quantityField:
          'northstar.app:field.custom_example_orders_lines_quantity',
        whose: 'northstar.app:relation.custom_example_orders_customer',
        day: 'today',
      },
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_contracts',
        fieldId: 'northstar.app:relation.custom_example_contracts_salesperson',
        from: 'northstar.app:relation.custom_example_contracts_customer northstar.app:relation.custom_party_salesperson',
      },
      {
        kind: 'declareStartingValue',
        entity: 'northstar.app:entity.custom_example_slips',
        fieldId: 'northstar.app:field.custom_example_slips_reason',
        from: CHOSEN_BEFORE,
        same: ['northstar.app:relation.custom_example_slips_customer'],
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
        options: (offer) => [
          ...sources(offer),
          ...(offered(offer).memory
            ? [
                {
                  value: CHOSEN_BEFORE,
                  label:
                    'what was chosen before, when other fields are the same',
                },
              ]
            : []),
        ],
      },
      {
        name: 'same',
        label: 'What has to be the same (one to four)',
        control: 'checkboxes',
        when: { field: 'from', value: CHOSEN_BEFORE },
        options: (offer) => offered(offer).memory?.same ?? [],
      },
      {
        name: 'notIn',
        label: 'Records in these stages do not count',
        control: 'checkboxes',
        when: { field: 'from', value: CHOSEN_BEFORE },
        options: (offer) => offered(offer).memory?.stages ?? [],
      },
      {
        name: 'recordDay',
        label:
          'Which date says when a record was (for old records brought in from a file)',
        control: 'select',
        when: { field: 'from', value: CHOSEN_BEFORE },
        options: (offer) => offered(offer).memory?.days ?? [],
      },
      {
        name: 'guess',
        label: 'Where nothing was chosen before',
        control: 'select',
        when: { field: 'from', value: CHOSEN_BEFORE },
        options: (offer) =>
          offered(offer).memory?.guess
            ? [
                {
                  value: 'yes',
                  label:
                    'The form proposes a guess from the words of the record, marked as a guess (from 300 values at most)',
                },
              ]
            : [],
      },
      {
        name: 'markUp',
        label: 'plus the mark-up from your own table',
        control: 'select',
        options: (offer) => offered(offer).markUps,
      },
      {
        name: 'percent',
        label:
          'or plus so many percent (less with a minus), the same for every line of this list. Lines with another mark-up need a list of their own, or a table by cost',
        control: 'text',
        maxLength: 10,
      },
      {
        name: 'atLeast',
        label: 'but at least (of the same record it starts from)',
        control: 'select',
        // Of the same linked record, so one link away.
        options: (offer) =>
          amounts(offer).filter(({ value }) => value.split(' ').length === 2),
      },
      {
        name: 'otherwise',
        label: 'Where there is none, it starts as',
        control: 'select',
        options: (offer) =>
          offered(offer).currencyNamed
            ? []
            : plain(offer).filter(
                ({ value }) => !value.startsWith(`${THIS_RECORD} `),
              ),
      },
      {
        name: 'otherwiseNext',
        label: 'and where there is none there either',
        control: 'select',
        options: (offer) =>
          offered(offer).currencyNamed
            ? []
            : sources(offer).filter(
                ({ value }) => !value.startsWith(`${THIS_RECORD} `),
              ),
      },
      {
        name: 'otherwiseAmount',
        label: 'or as this set amount',
        control: 'text',
        maxLength: 19,
      },
      {
        name: 'quantityField',
        label: 'With a price: for which quantity',
        control: 'select',
        options: (offer) => prices(offer)?.quantities ?? [],
      },
      {
        name: 'whose',
        label: 'With a price: whose customer or supplier decides',
        control: 'select',
        options: (offer) => prices(offer)?.parties ?? [],
      },
      {
        name: 'day',
        label: 'With a price: which day counts',
        control: 'select',
        options: (offer) =>
          prices(offer)
            ? [
                ...prices(offer)!.days,
                { value: TODAY, label: 'Today, when the line is saved' },
              ]
            : [],
      },
      {
        name: 'places',
        label:
          'With a price: this field keeps fewer decimal places than a price may have (0.125)',
        control: 'select',
        options: (offer) =>
          prices(offer)?.keepsPlaces === undefined
            ? []
            : [
                {
                  value: 'all',
                  label:
                    'Start a new field beside it that keeps all of them, instead of this one',
                },
              ],
      },
      {
        name: 'lastPrice',
        label: 'With supplier prices: where there is none',
        control: 'select',
        options: (offer) =>
          prices(offer)?.lastPaid
            ? [{ value: 'yes', label: 'The last price paid to that supplier' }]
            : [],
      },
      {
        name: 'suggest',
        label: 'Only suggest it on the form, for a person to save',
        control: 'select',
        options: (offer) =>
          /:relation\./u.test(offered(offer).fieldId) || offered(offer).memory
            ? [{ value: 'yes', label: 'Yes, nothing is filled in by itself' }]
            : [],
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
      // The only way such a link can start.
      ...(offered(offer).onlySuggested ? { suggest: 'yes' } : {}),
    }),
    offerLabel: (offer) => {
      const { label, now, closed, onlySuggested } = offered(offer);
      if (onlySuggested)
        return `${label}${now ? ` (now: ${now})` : ''}: only suggested on the form, because ${onlySuggested}`;
      if (closed)
        return `${label}: does not start by itself, because ${closed}`;
      return now ? `${label} (now: ${now})` : label;
    },
    listed: true,
  },
});
