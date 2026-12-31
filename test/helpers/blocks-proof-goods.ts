/**
 * BLOCKS-PROOF-1 (a) to (e): a company that hires out and sells pumps, set up
 * through Customize alone, over the hires, checks and repairs of
 * `sell-home-steps.ts`. Drafts only, no database. Every word is a test case
 * only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftLinkedStep,
  lineBillingKey,
  lineBillingTargets,
  linkedStepTargets,
} from '../../packages/customization/src/index.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import {
  formula,
  hours,
  named,
  offeredOn,
  stages,
  total,
  waits,
} from './blocks-proof-parts.js';
import {
  CHECK,
  INVOICE,
  PUMP,
  REPAIR,
  SLOT,
} from './proof-hire-stock-steps.js';
import { N, entity, field, relation } from './proof-names.js';
import { doesOn } from './lost-unit-design.js';
import { SELL_STEPS } from './sell-home-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';
import { before, rule as whenThen } from './when-then-steps.js';

export const COUPLING = 'custom_couplings';
export const ORDER = 'custom_orders';
export const THING = `${ORDER}_lines`;
export const MOVE = 'custom_moves';
export const GOODS = `${MOVE}_lines`;
export const SALE = 'custom_sales';
export const CHECK_PART = `${CHECK}_parts`;
export const GIVEN_UP = `${REPAIR}_given_up`;
export const CHECK_WORK = `${CHECK}_work_done`;

/** "At most 0" of a total, asked before one action. */
export const noneBefore = (
  type: string,
  action: string,
  of: string,
  message: string,
): Step => ({
  name: `${action} on ${type} only without ${of}`,
  draft: (authored) =>
    literalValidationDraft(offeredOn(authored, type), {
      fieldId: field(`${type}_${of}`),
      check: 'maximum',
      limit: '0',
      message,
      action: `${N}operation.${type}_action_${action}`,
    }),
});

/** (a) A line names the thing it may not go out without, from the thing. */
export const PARTNER_STEPS: readonly Step[] = [
  {
    name: 'Orders whose lines may go with another line',
    draft: () =>
      set([
        // Items name a coupling: "A link on Item is optional and points to a
        // record type you built.", so an item cannot name another item.
        {
          kind: 'addRecordType',
          label: 'Couplings',
          companyOwnership: 'tenantShared',
          fields: [named],
        },
        ...['Needs one', 'Is one'].map((label) =>
          link(entity('item'), label, entity(COUPLING), false),
        ),
        {
          kind: 'addField',
          entity: entity('item'),
          field: { label: 'Not by itself', type: 'yesNo' },
        },
        recordType('Orders', [named]),
        link(entity(ORDER), 'Taken from', entity('location')),
        {
          kind: 'addLineTable',
          entity: entity(ORDER),
          label: 'Things',
          fields: [
            { label: 'What', type: 'text', required: true },
            hours('Quantity', { required: true }),
            { label: 'Not by itself', type: 'yesNo' },
            hours('Of the other'),
          ],
        },
        link(entity(THING), 'Thing', entity('item')),
        ...['Needs one', 'Is one'].map((label) =>
          link(entity(THING), label, entity(COUPLING), false),
        ),
        link(entity(THING), 'Goes with', entity(THING), false),
        stages(ORDER, ['Draft', 'Going out'], [['Send', 'Draft', 'Going out']]),
        // A rule on two links stands on an action, so the lines have one.
        stages(THING, ['Wanted', 'Dropped'], [['Drop', 'Wanted', 'Dropped']]),
      ]),
  },
  ...['needs_one', 'is_one'].map((one): Step => ({
    name: `A line says of its thing: ${one}`,
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(THING),
      fieldId: relation(`${THING}_${one}`),
      from: `${relation(`${THING}_thing`)} ${relation(`custom_item_${one}`)}`,
    }),
  })),
  {
    name: 'The things leave the stock',
    draft: () => ({
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: entity(ORDER),
      lines: relation(`${THING}_parent`),
      noun: 'things',
      item: relation(`${THING}_thing`),
      quantity: field(`${THING}_quantity`),
      location: { on: 'header', link: relation(`${ORDER}_taken_from`) },
      take: { when: 'button', inStates: [`${N}state.${ORDER}_going_out`] },
      costing: 'quantityOnly',
    }),
  },
  // "Goes with" cannot be asked for in a rule at a save (`PARTNER_AT_SAVE`), so
  // the lines that still need another are counted, and asked before Send.
  {
    name: 'A line says that its thing may not go by itself',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(THING),
      fieldId: field(`${THING}_not_by_itself`),
      from: `${relation(`${THING}_thing`)} ${field('custom_item_not_by_itself')}`,
    }),
  },
  formula(
    THING,
    'Of the other',
    '=[Goes with].[Quantity]',
    `${THING}_of_the_other`,
  ),
  {
    name: 'How many things still need another',
    draft: () =>
      total(ORDER, 'Still alone', `${THING}_parent`, null, {
        where: [
          {
            fieldId: field(`${THING}_not_by_itself`),
            operator: 'equal',
            value: 'true',
          },
          { fieldId: field(`${THING}_of_the_other`), operator: 'absent' },
        ],
      }),
  },
  noneBefore(
    ORDER,
    'send',
    'still_alone',
    'A thing on this order may not go out by itself: name the line it goes with.',
  ),
  waits(THING, 'Drop', {
    kind: 'linksAgree',
    link: relation(`${THING}_goes_with`),
    theirs: relation(`${THING}_is_one`),
    own: relation(`${THING}_needs_one`),
    saves: true,
  }),
];

const extend = (
  type: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string, true?])[],
) => {
  const { transitions } = stages(type, ['', ''], moves);
  return {
    kind: 'extendLifecycle',
    entity: entity(type),
    states: states.map((label) => ({ label })),
    transitions,
  };
};
const alsoMoves = (
  type: string,
  action: string,
  link: string,
  operation: string,
) => ({
  kind: 'addLinkedStep',
  entity: entity(type),
  action,
  link: relation(`${type}_${link}`),
  operation: `${N}operation.${operation}`,
});
/** (c) A check a return opened is called off only while nothing was done. The
 * hours are typed: of clocked ones a rule may not ask (`NOT_CLOCKED`). */
export const RETURN_STEPS: readonly Step[] = [
  {
    name: 'A return can be put right',
    draft: (authored) =>
      draftSlotCorrections(slotCorrectionsTargets(authored), {
        action: 'allowCorrections',
        slotId: SLOT,
      }),
  },
  {
    name: 'A check has parts, hours, and can be called off',
    draft: () =>
      set([
        {
          kind: 'addLineTable',
          entity: entity(CHECK),
          label: 'Parts',
          fields: [{ label: 'Part', type: 'text', required: true }],
        },
        {
          kind: 'addLineTable',
          entity: entity(CHECK),
          label: 'Work done',
          fields: [
            { label: 'Work', type: 'text', required: true },
            hours('Hours', { required: true }),
          ],
        },
        total(CHECK, 'Parts used', `${CHECK_PART}_parent`, null),
        total(
          CHECK,
          'Time spent',
          `${CHECK_WORK}_parent`,
          field(`${CHECK_WORK}_hours`),
        ),
        extend(
          CHECK,
          ['Called off'],
          [['Call off', 'Being checked', 'Called off', true]],
        ),
        alsoMoves(CHECK, 'Call off', 'pump', `${PUMP}_action_release`),
      ]),
  },
  noneBefore(
    CHECK,
    'call_off',
    'time_spent',
    'Somebody worked on this check: it is not called off.',
  ),
  noneBefore(
    CHECK,
    'call_off',
    'parts_used',
    'Parts were used on this check: it is not called off.',
  ),
];

/** Lines that say what leaves the stock, how many and from where: they give the
 * actions of the record the steps that take it, and that put it back. */
const leaves = (
  type: string,
  lines: string,
  noun: string,
  /** Where it is taken; and the stage its taking back leads to, for only in
   * these it can be put back. */
  stages: readonly string[],
): Step => ({
  name: `The ${noun} of ${type} leave the stock`,
  draft: () => ({
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: entity(type),
    lines: relation(`${lines}_parent`),
    noun,
    item: relation(`${lines}_thing`),
    quantity: field(`${lines}_quantity`),
    location: { on: 'line', link: relation(`${lines}_from`) },
    take: {
      when: 'button',
      inStates: stages.map((stage) => `${N}state.${type}_${stage}`),
    },
    costing: 'quantityOnly',
  }),
});
const stockOf = (lines: string) => [
  link(entity(lines), 'Thing', entity('item'), false),
  link(entity(lines), 'From', entity('location'), false),
];

/** (d) A used pump is sold, billed by an action of the sale, and taken back
 * only from the stage before that one. An action that moves another record is
 * not taken back in one press, so the pump is set aside by an action of its
 * own, and the hand-over moves the stock alone. */
export const SALE_STEPS: readonly Step[] = [
  {
    name: 'Sales of used pumps',
    draft: () =>
      set([
        recordType('Sales', [
          named,
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(SALE), 'Customer', entity('party')),
        link(entity(SALE), 'Pump', entity(PUMP), false),
        {
          kind: 'addLineTable',
          entity: entity(SALE),
          label: 'Prices',
          fields: [
            { label: 'What', type: 'text', required: true },
            hours('Quantity', { required: true }),
            {
              label: 'Amount',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
              required: true,
            },
          ],
        },
        ...stockOf(`${SALE}_lines`),
        stages(
          SALE,
          ['Agreed', 'Set aside', 'Handed over', 'Billed'],
          [
            ['Set it aside', 'Agreed', 'Set aside'],
            ['Let it go', 'Set aside', 'Agreed'],
            ['Hand over', 'Set aside', 'Handed over'],
            ['Bill it', 'Handed over', 'Billed'],
            // Back to the stage it came from: only there "Take back" is offered.
            ['Take back', 'Handed over', 'Set aside'],
          ],
        ),
        alsoMoves(SALE, 'Set it aside', 'pump', `${PUMP}_action_sell`),
        alsoMoves(
          SALE,
          'Let it go',
          'pump',
          `${PUMP}_action_take_the_sale_back`,
        ),
      ]),
  },
  leaves(SALE, `${SALE}_lines`, 'pumps', ['set_aside', 'handed_over']),
  doesOn(entity(SALE))('Hand over', 'Take pumps from stock'),
  doesOn(entity(SALE))('Hand over', 'Take from stock'),
  doesOn(entity(SALE))('Take back', 'Take back Hand over'),
  {
    name: 'The prices of a billed sale go on an invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === entity(SALE) &&
          one.document === entity(INVOICE) &&
          !one.share,
      );
      assert.equal(offers.length, 1, 'one way to bill a sale');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill prices',
        {},
        undefined,
        [`${N}state.${SALE}_billed`],
      ).member;
    },
  },
  {
    name: 'Bill it makes the invoice',
    draft: (authored) => {
      const [made] = (authored.operations as { operationId: string }[]).filter(
        ({ operationId }) =>
          operationId.startsWith(`${N}operation.${SALE}_`) &&
          operationId.endsWith('_generate'),
      );
      return draftLinkedStep(linkedStepTargets(authored), {
        kind: 'addLinkedStep',
        entity: entity(SALE),
        action: 'Bill it',
        operation: made!.operationId,
      });
    },
  },
];

/** (e) A repair that is not worth it: why, and the pump leaves the fleet. */
export const GIVE_UP_STEPS: readonly Step[] = [
  {
    name: 'A repair says why it is given up',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(REPAIR),
          field: { label: 'Why not worth it', type: 'text' },
        },
        { ...extend(REPAIR, [], []), editableIn: ['Pump is in'] },
        {
          kind: 'addLineTable',
          entity: entity(REPAIR),
          label: 'Given up',
          fields: [
            { label: 'What', type: 'text', required: true },
            hours('Quantity', { required: true }),
          ],
        },
        ...stockOf(GIVEN_UP),
      ]),
  },
  leaves(REPAIR, GIVEN_UP, 'pumps', ['beyond_repair']),
  doesOn(entity(REPAIR))('Give up', 'Take pumps from stock'),
  doesOn(entity(REPAIR))('Give up', 'Take from stock'),
  // Taken by Customize, and refused at every press: "Give up" also moves the
  // pump. So nothing is put back by halves.
  doesOn(entity(REPAIR))('Try again', 'Take back Give up'),
  waits(REPAIR, 'Give up', {
    kind: 'textGiven',
    field: field(`${REPAIR}_why_not_worth_it`),
  }),
];

/** (b) A move between two places: sent, received, and checked line by line.
 * The stock goes by two transfers a person posts, which the job names. */
export const MOVE_STEPS: readonly Step[] = [
  {
    name: 'Moves between two places',
    draft: () =>
      set([
        recordType('Moves', [named]),
        ...['From', 'To'].map((label) =>
          link(entity(MOVE), label, entity('location')),
        ),
        ...['Sent by', 'Received by'].map((label) =>
          link(entity(MOVE), label, entity('inventory_transaction'), false),
        ),
        {
          kind: 'addLineTable',
          entity: entity(MOVE),
          label: 'Goods',
          fields: [
            { label: 'What', type: 'text', required: true },
            hours('Quantity', { required: true }),
            { label: 'On arrival', type: 'choice', options: ['Good', 'Short'] },
            { label: 'Remark', type: 'text' },
          ],
        },
        link(entity(GOODS), 'Thing', entity('item')),
        stages(
          MOVE,
          ['Planned', 'On its way', 'Arrived', 'Checked'],
          [
            ['Send', 'Planned', 'On its way'],
            ['Receive', 'On its way', 'Arrived'],
            ['Check', 'Arrived', 'Checked'],
          ],
        ),
        {
          kind: 'extendLifecycle',
          entity: entity(MOVE),
          states: [],
          transitions: [],
          editableIn: ['On its way', 'Arrived'],
        },
      ]),
  },
  // An edit form changes no link of a saved record; this block does.
  {
    name: 'The transfers are named on the job later',
    draft: () => ({
      kind: 'declareLinkLater',
      entity: entity(MOVE),
      links: ['sent_by', 'received_by'].map((one) =>
        relation(`${MOVE}_${one}`),
      ),
      change: 'yes',
    }),
  },
  before(MOVE, 'Send', ['“Sent by” is filled in']),
  before(MOVE, 'Receive', ['“Received by” is filled in']),
  waits(MOVE, 'Check', {
    kind: 'linesIn',
    lines: relation(`${GOODS}_parent`),
    field: field(`${GOODS}_on_arrival`),
    answers: ['Good', 'Short'],
  }),
];
/** What goes out and between places: a company without hires. */
export const GOODS_STEPS: readonly Step[] = [...PARTNER_STEPS, ...MOVE_STEPS];
/** What is hired out, sold and repaired. */
export const HIRE_STEPS: readonly Step[] = [
  ...SELL_STEPS,
  ...RETURN_STEPS,
  ...SALE_STEPS,
  ...GIVE_UP_STEPS,
];

/** (a) The rule asked for first, at the save of a line. The draft is taken; it
 * is refused when it goes live. */
export const PARTNER_AT_SAVE: Step = whenThen(
  THING,
  ['“Goes with” is filled in'],
  ['“Needs one” is filled in'],
  'This thing may not go out by itself: name the line it goes with.',
);
