import { z } from 'zod';
import type { BuyingOrderChoice } from '../apply/declare-buying-orders.js';
import {
  applyMadePlan,
  madePlanHosts,
  type MadePlanHost,
} from '../apply/declare-made-plan.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that can make what open orders need. */
export type MadePlanOffer = MadePlanHost;

/** The persisted member, and the drafter input (the model emits it as is). */
export const MadePlanPatch = z.strictObject({
  kind: z.literal('declareMadePlan'),
  entity: draftId,
  planning: z.enum(['fromOrders', 'no']),
  makes: draftId.optional(),
  quantity: draftId.optional(),
  due: draftId.optional(),
  neededOn: draftId.optional(),
});

export function madePlanOffers(
  definition: Readonly<Record<string, unknown>>,
): MadePlanOffer[] {
  const hosts = madePlanHosts(definition);
  const taken = hosts.some((h) => h.planning);
  return hosts
    .filter(
      (h) =>
        h.items.length > 0 && h.quantities.length > 0 && (h.planning || !taken),
    )
    .sort((left, right) => left.label.localeCompare(right.label));
}
const pick =
  (key: 'items' | 'quantities' | 'dues' | 'days') =>
  (offer: unknown): readonly BuyingOrderChoice[] =>
    (offer as MadePlanOffer)[key];

/** MADE-PLAN-1 descriptor: one schema for the form and the drafter. */
export const madePlanKind = defineChangeKind({
  kind: 'declareMadePlan',
  upgrade: true,
  // What has to be made and bought is worked out from it.
  takenOff: { holds: ['stock'] },
  refusal: {
    code: 'CUSTOMIZE_MADE_PLAN_INVALID',
    repairable: false,
    rules: [
      'The Buying worklist must make orders first (declareBuyingOrders), and a parts list must link to the item it makes. Choose a listed record type: one you built whose lines count as promised. Name its link to the item it makes and the number that says how many; the dates only when they are listed. Everything else that must be filled in on it refuses the change. Only one record type is planned at a time, and it is refused when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'madePlanOffers', offers: madePlanOffers },
  apply: applyMadePlan,
  drafter: {
    input: MadePlanPatch,
    guidance:
      'Use declareMadePlan when an owner who makes things from parts wants to see what all open orders still need. It says what has to be made and bought, through every level of the parts lists, and drafts the work and purchase orders for it. planning fromOrders adds it for a listed record type that makes something; planning no takes it off. makes is its link to the item it makes, quantity the number that says how many, due its own date to be ready, neededOn the date of the orders that need the goods: name the dates when they are listed. It reads until a person confirms; then it makes drafts only, starts, sends and posts nothing and adds no permission. The parts list (declareStructure with makes and item), the record type whose lines count as promised (declareItemFlow, direction demand) and declareBuyingOrders come first.',
    examples: [
      {
        kind: 'declareMadePlan',
        entity: 'northstar.app:entity.custom_example',
        planning: 'fromOrders',
        makes: 'northstar.app:relation.custom_example_makes',
        quantity: 'northstar.app:field.custom_example_how_many',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `“${label}” from the plan for made parts`,
    fields: [
      {
        name: 'planning',
        label: 'Plan for made parts',
        control: 'select',
        required: true,
        options: (offer) => [
          {
            value: 'fromOrders',
            label: 'Show what open orders need, and draft these',
          },
          ...((offer as MadePlanOffer).planning
            ? [{ value: 'no', label: 'No longer plan these' }]
            : []),
        ],
      },
      {
        name: 'makes',
        label: 'The item it makes',
        control: 'select',
        options: pick('items'),
      },
      {
        name: 'quantity',
        label: 'How many it makes',
        control: 'select',
        options: pick('quantities'),
      },
      {
        name: 'due',
        label: 'The day it is to be ready',
        control: 'select',
        options: pick('dues'),
      },
      {
        name: 'neededOn',
        label: 'The day an order needs its goods',
        control: 'select',
        options: pick('days'),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as MadePlanOffer).entityId }),
    offerLabel: (offer) => {
      const { label, planning } = offer as MadePlanOffer;
      return `${label}${planning ? ' (now planned)' : ''}`;
    },
    listed: true,
  },
});
