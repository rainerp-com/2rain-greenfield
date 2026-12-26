/**
 * SELL-HOME-1: the pumps of `proof-hire-stock-steps.ts`, which can also be sold
 * and written off, each only while it is free. Drafts only, no database.
 */
import {
  bookingRuleTargets,
  draftResourceBlock,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { CHECK, CHECK_STEPS, PUMP, REPAIR } from './proof-hire-stock-steps.js';
import { N, entity, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const DEAL = 'custom_deals';
/** "Only what is free and at home", as the form of Customize drafts it. */
export const free = (
  action: string,
  stockLeaves?: 'sale' | 'adjustment',
  otherwise?: 'warn',
  type = PUMP,
) => ({
  kind: 'guardMove',
  entity: entity(type),
  action,
  requires: {
    kind: 'notBooked',
    nobodyHas: true,
    ...(stockLeaves && { stockLeaves }),
  },
  ...(otherwise && { otherwise }),
});
const moves = (from: string, action: string, operation: string): Json => ({
  kind: 'addLinkedStep',
  entity: entity(from),
  action,
  link: relation(`${from}_pump`),
  operation: `${N}operation.${PUMP}_action_${operation}`,
});

export const stages: Step = {
  name: 'A pump can be sold, and written off from where it stands',
  draft: () =>
    set([
      {
        kind: 'extendLifecycle',
        entity: entity(PUMP),
        states: [{ label: 'Sold', role: 'success' }],
        transitions: [
          { label: 'Sell', from: 'Available', to: 'Sold' },
          { label: 'Sell from check', from: 'In check', to: 'Sold' },
          { label: 'Sell from repair', from: 'In repair', to: 'Sold' },
          { label: 'Take the sale back', from: 'Sold', to: 'Available' },
          { label: 'Scrap', from: 'Available', to: 'Written off' },
          { label: 'Scrap from check', from: 'In check', to: 'Written off' },
          { label: 'Scrap from repair', from: 'In repair', to: 'Written off' },
          { label: 'Keep it after all', from: 'Written off', to: 'Available' },
        ],
      },
      // Another record whose button also sells the pump it names, and one that
      // moves it between two stages in which it can be booked: that has nothing.
      recordType('Deals', [{ label: 'Name', type: 'text', required: true }]),
      link(entity(DEAL), 'Pump', entity(PUMP), false),
      {
        kind: 'declareLifecycle',
        entity: entity(DEAL),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
        transitions: [
          { label: 'Hand it over', from: 'Open', to: 'Done' },
          { label: 'Look at it', from: 'Open', to: 'Done' },
        ],
      },
      moves(DEAL, 'Hand it over', 'sell'),
      moves(DEAL, 'Look at it', 'note_a_remark'),
      // A repair that finds nothing worth mending writes its own pump off.
      {
        kind: 'extendLifecycle',
        entity: entity(REPAIR),
        states: [{ label: 'Beyond repair', role: 'blocked' }],
        transitions: [
          { label: 'Give up', from: 'Pump is in', to: 'Beyond repair' },
          { label: 'Try again', from: 'Beyond repair', to: 'Pump is in' },
        ],
      },
      moves(REPAIR, 'Give up', 'scrap_from_repair'),
      {
        kind: 'extendLifecycle',
        entity: entity(CHECK),
        states: [{ label: 'Thrown away', role: 'blocked' }],
        transitions: [
          { label: 'Throw away', from: 'Being checked', to: 'Thrown away' },
        ],
      },
      moves(CHECK, 'Throw away', 'scrap_from_check'),
    ]),
};
/** Sold, like written off, stops bookings: a step into it takes the pump. */
const answer = (type: string, action: string, keeps: boolean) => ({
  entity: entity(type),
  action,
  link: relation(`${type}_pump`),
  keeps,
});
const older: Step = {
  name: 'The older list of stages is taken off',
  draft: (authored) =>
    draftResourceBlock(bookingRuleTargets(authored as never), {
      kind: 'declareResourceBlock',
      resourceBlock: { action: 'retire', resourceEntity: entity(PUMP) },
    }),
};
const soldStops: Step = {
  name: 'A pump that is sold cannot be booked',
  draft: (authored) => {
    const machine = (authored.stateMachines as Json[]).find(
      (one) => (one.entity as Json).targetId === entity(PUMP),
    )!;
    return draftResourceBlock(bookingRuleTargets(authored as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(PUMP),
        fieldId: lifecycleStateField(String(machine.machineId)),
        values: [
          'in_check',
          'in_repair',
          'lost',
          'written_off',
          'on_its_way',
          'sold',
        ].map((state) => `${N}state.${PUMP}_${state}`),
        later: [`${N}state.${PUMP}_in_repair`],
        // The repair keeps the scrap, so it still has it; the check does not.
        steps: [
          answer(REPAIR, 'Give up', true),
          answer(CHECK, 'Throw away', false),
        ],
      },
    });
  },
};
export const SELL_STEPS: readonly Step[] = [
  ...CHECK_STEPS,
  stages,
  older,
  soldStops,
];
export const RULES: readonly Step[] = [
  { name: 'Sold only while free', draft: () => free('Sell', 'sale') },
  {
    name: 'Written off only while free',
    draft: () => free('Scrap', 'adjustment'),
  },
];
