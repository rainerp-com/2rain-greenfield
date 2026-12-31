import { z } from 'zod';
import { TIMES_A_YEAR } from '../../../canonical-model/src/expected-need.js';
import type { BuyingOrderChoice } from '../apply/declare-buying-orders.js';
import {
  applyExpectedNeed,
  expectedNeedHosts,
  type ExpectedNeedHost,
} from '../apply/declare-expected-need.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that can hold expected numbers. */
export type ExpectedNeedOffer = ExpectedNeedHost;

/** The persisted member, and the drafter input (the model emits it as is). */
export const ExpectedNeedPatch = z.strictObject({
  kind: z.literal('declareExpectedNeed'),
  entity: draftId,
  expecting: z.enum(['fromPast', 'no']),
  every: z.enum(['week', 'month']).optional(),
  ahead: z
    .string()
    .regex(/^[1-9]\d?$/u)
    .refine((times) => Number(times) <= TIMES_A_YEAR.week)
    .optional(),
  thing: draftId.optional(),
  day: draftId.optional(),
  likely: draftId.optional(),
  low: draftId.optional(),
  high: draftId.optional(),
  reason: draftId.optional(),
  until: draftId.optional(),
  madeBy: draftId.optional(),
  past: draftId.optional(),
  pastAmount: draftId.optional(),
  pastDay: draftId.optional(),
  pastNot: z.array(draftId).min(1).max(50).optional(),
  eats: z.array(draftId).min(1).max(4).optional(),
  eatsNot: z.array(draftId).min(1).max(50).optional(),
  standsFor: z.enum(['orders', 'everything']).optional(),
  // Not `plan`: another change has an object under that name.
  triedIn: draftId.optional(),
});

export const expectedNeedOffers = (
  definition: Readonly<Record<string, unknown>>,
): ExpectedNeedOffer[] =>
  expectedNeedHosts(definition).sort((left, right) =>
    left.label.localeCompare(right.label),
  );
type Listed = Exclude<
  keyof ExpectedNeedHost,
  'entityId' | 'label' | 'expecting'
>;
const pick =
  (key: Listed) =>
  (offer: unknown): readonly BuyingOrderChoice[] =>
    (offer as ExpectedNeedOffer)[key];
const select = (name: string, label: string, key: Listed) => ({
  name,
  label,
  control: 'select' as const,
  options: pick(key),
});

/** DEMAND-1 descriptor: one schema for the form and the drafter. */
export const expectedNeedKind = defineChangeKind({
  kind: 'declareExpectedNeed',
  upgrade: true,
  // The buying plan counts it.
  takenOff: { holds: ['stock'] },
  refusal: {
    code: 'CUSTOMIZE_EXPECTED_NEED_INVALID',
    repairable: false,
    rules: [
      'Choose a listed record type: one you built that links to a thing and has a day, a number and a text beside its name. thing, day, likely and madeBy are its own; past, pastAmount and pastDay belong to one listed record type that links to the same kind of thing. Each part stands in a field of its own. A kind of thing has one record type of expected numbers, and week or month does not change later. Everything else that must be filled in on it refuses the change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'expectedNeedOffers', offers: expectedNeedOffers },
  apply: applyExpectedNeed,
  drafter: {
    input: ExpectedNeedPatch,
    guidance:
      'See what is likely to come of each thing, by week or month, from any list of the past. The buying plan counts it. expecting fromPast adds it for a listed record type of expected numbers; expecting no takes it off. thing is its link to the thing, day the date a number begins, likely the number; low, high, reason and until (the last day a person’s number holds) where listed; madeBy a text the button fills with the method. past is the link of the record type the past is read from, with pastAmount, pastDay and in pastNot the stages that do not count: name drafts and cancelled ones. eats names the listed orders the numbers stand for, eatsNot their drafts and cancelled stages; standsFor is orders for what customers order, everything when what goes into made parts is in them too. triedIn is its link to a record type of plans, for “what if we win the job”: a number with one is only tried. A missing record type is added first (addRecordType with a link, addField). It orders nothing: a person keeps numbers by a button, and adds no permission.',
    examples: [
      {
        kind: 'declareExpectedNeed',
        entity: 'northstar.app:entity.custom_example',
        expecting: 'fromPast',
        every: 'month',
        thing: 'northstar.app:relation.custom_example_thing',
        day: 'northstar.app:field.custom_example_from',
        likely: 'northstar.app:field.custom_example_likely',
        madeBy: 'northstar.app:field.custom_example_made_by',
        past: 'northstar.app:relation.custom_past_thing',
        pastAmount: 'northstar.app:field.custom_past_amount',
        pastDay: 'northstar.app:field.custom_past_day',
        standsFor: 'orders',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `“${label}” holds what is likely to come`,
    fields: [
      {
        name: 'expecting',
        label: 'What is likely to come',
        control: 'select',
        required: true,
        options: (offer) => [
          {
            value: 'fromPast',
            label: 'These hold it, worked out from the past',
          },
          ...((offer as ExpectedNeedOffer).expecting
            ? [{ value: 'no', label: 'No longer hold it here' }]
            : []),
        ],
      },
      {
        name: 'every',
        label: 'One number for each',
        control: 'select',
        options: () => [
          { value: 'week', label: 'Week, from Monday' },
          { value: 'month', label: 'Month' },
        ],
      },
      {
        name: 'ahead',
        label: 'How many weeks or months ahead (at most a year)',
        control: 'text',
        maxLength: 2,
      },
      select('thing', 'The thing it is about', 'things'),
      select('day', 'The day it begins', 'days'),
      select('until', 'The last day a person’s number holds', 'days'),
      select('likely', 'Likely', 'numbers'),
      select('low', 'Low', 'numbers'),
      select('high', 'High', 'numbers'),
      select('reason', 'Reason', 'texts'),
      select('madeBy', 'How it was made (the button fills it)', 'texts'),
      select('past', 'Read the past from', 'pasts'),
      select('pastAmount', 'Its number', 'pastAmounts'),
      select('pastDay', 'Its day', 'pastDays'),
      {
        name: 'pastNot',
        label: 'Stages that do not count, such as drafts and cancelled ones',
        control: 'checkboxes',
        options: pick('pastStages'),
        shown: (offer) => (offer as ExpectedNeedOffer).pastStages.length > 0,
      },
      {
        name: 'eats',
        label:
          'Orders these numbers stand for: they use up what was expected. Where one is made from another, tick only one of the two',
        control: 'checkboxes',
        options: pick('orders'),
        shown: (offer) => (offer as ExpectedNeedOffer).orders.length > 0,
      },
      {
        name: 'eatsNot',
        label: 'Stages of those orders that do not count',
        control: 'checkboxes',
        options: pick('orderStages'),
        shown: (offer) => (offer as ExpectedNeedOffer).orderStages.length > 0,
      },
      {
        name: 'standsFor',
        label: 'What the numbers stand for',
        control: 'select',
        options: () => [
          {
            value: 'orders',
            label: 'What customers order: needs of made parts come on top',
          },
          {
            value: 'everything',
            label: 'Everything that goes out, also into made parts',
          },
        ],
      },
      {
        ...select('triedIn', 'The plan a number is only tried in', 'plans'),
        shown: (offer: unknown) =>
          (offer as ExpectedNeedOffer).plans.length > 0,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as ExpectedNeedOffer).entityId }),
    offerLabel: (offer) => {
      const { label, expecting } = offer as ExpectedNeedOffer;
      return `${label}${expecting ? ' (now holds it)' : ''}`;
    },
    listed: true,
  },
});
