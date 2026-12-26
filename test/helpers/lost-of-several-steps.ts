/**
 * LOST-UNIT-2, step 3: one order whose lines each book a unit
 * (`several-units-steps.ts`), one of which can be reported lost on its own
 * line: its booking and its rent end, and what it costs stands with the order,
 * on one bill beside the rent of the others. Drafts only, by Customize's forms.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftPriceRule,
  draftSlotLosses,
  lineBillingKey,
  lineBillingTargets,
  slotLossesTargets,
} from '../../packages/customization/src/index.js';
import { doesOn } from './lost-unit-design.js';
import {
  INVOICE,
  ORDER,
  PUMP,
  SLOT,
  UNIT,
  UNIT_STEPS,
  price,
  priceOf,
} from './several-units-steps.js';
import {
  entity,
  field,
  link,
  recordType,
  relation,
  set,
  type Step,
} from './three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const LOSS = `${ORDER}_losses`;
export const REPORT = `${NS}:operation.${UNIT}_action_report_lost`;
export const UNDO = `${NS}:operation.${UNIT}_action_undo_report_lost`;
const step = doesOn(entity(UNIT));

export const lossesOfSeveral: readonly Step[] = [
  {
    name: 'A pump has a replacement price and can be lost',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(PUMP),
          field: {
            label: 'Replacement price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
        {
          kind: 'declareLifecycle',
          entity: entity(PUMP),
          initial: 'Available',
          states: [
            { label: 'Available', role: 'success' },
            { label: 'Lost', role: 'blocked' },
          ],
          transitions: [
            { label: 'Write off', from: 'Available', to: 'Lost' },
            { label: 'Found', from: 'Lost', to: 'Available' },
          ],
        },
      ]),
  },
  {
    name: 'A unit says when it was lost; the order says what',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(UNIT),
          field: { label: 'Lost on', type: 'date' },
        },
        {
          kind: 'addLineTable',
          entity: entity(ORDER),
          label: 'Losses',
          fields: [
            { label: 'What', type: 'text', required: true },
            {
              label: 'Quantity',
              type: 'exactDecimal',
              precision: 20,
              scale: 2,
              required: true,
            },
            { label: 'Unit', type: 'text', required: true },
            {
              label: 'Charge',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
              required: true,
            },
          ],
        },
        link(entity(LOSS), 'Product', entity('item'), false),
        link(entity(LOSS), 'Location', entity('location'), false),
      ]),
  },
  {
    name: 'What a unit books can be reported lost',
    draft: (authored) =>
      draftSlotLosses(slotLossesTargets(authored), {
        action: 'allowLosses',
        slotId: SLOT,
      }),
  },
  {
    name: 'Report lost, and back, on the unit',
    draft: (authored) => {
      const back = (authored.operations as Row[]).find(
        (op) => op.operationId === `${NS}:operation.${UNIT}_pump_return`,
      )!;
      const right = (back.permission as Row).targetId;
      return {
        kind: 'extendLifecycle',
        entity: entity(UNIT),
        states: [{ label: 'Lost', role: 'attention' }],
        transitions: [
          {
            label: 'Report lost',
            from: 'Agreed',
            to: 'Lost',
            asks: [field(`${UNIT}_lost_on`)],
            right,
          },
          { label: 'Undo report lost', from: 'Lost', to: 'Agreed', right },
        ],
      };
    },
  },
  {
    name: 'Losses leave stock',
    draft: () => ({
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: entity(ORDER),
      lines: relation(`${LOSS}_parent`),
      item: relation(`${LOSS}_product`),
      quantity: field(`${LOSS}_quantity`),
      unit: field(`${LOSS}_unit`),
      location: { on: 'line', link: relation(`${LOSS}_location`) },
      take: {
        when: 'button',
        inStates: [`${NS}:state.${ORDER}_agreed`],
      },
      costing: 'quantityOnly',
    }),
  },
  {
    name: 'Losses are billed onto the order invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (t) => t.source === entity(ORDER) && t.document === entity(INVOICE),
      );
      assert.equal(offers.length, 1, 'one way to bill a loss');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill losses')
        .member;
    },
  },
];
export const reportOneLost: readonly Step[] = [
  step('Report lost', 'End the booking: the Pumps is lost, on Lost on'),
  step('Report lost', 'Write off on the booked Pumps'),
  step('Report lost', 'Add a line to Losses, charged at Replacement price'),
  step('Report lost', 'Take losses from stock', { whenNothing: 'goOn' }),
  step('Report lost', 'Take from stock'),
  step('Report lost', 'Generate charges', { whenNothing: 'goOn' }),
  step('Report lost', 'Bill losses', { whenNothing: 'goOn' }),
  step('Report lost', 'Issue', {}, 'Bill losses'),
  step('Undo report lost', 'Take back Report lost'),
];
/** Something is planned for each unit that is out, for its own day: a check, a
 * collection, a visit. It follows the unit (RECORD-FOLLOWS-1). */
export const VISIT = 'custom_visits';
const visit = (kind: string, local: string) =>
  `${NS}:${kind}.${VISIT}${local && `_${local}`}`;
export const planVisit: readonly Step[] = [
  {
    name: 'A visit is planned for the day a unit stops',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(UNIT),
          field: { label: 'Stops on', type: 'date' },
        },
        recordType('Visits', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Day', type: 'date' },
        ]),
        link(entity(VISIT), 'Unit', entity(UNIT), false),
        {
          kind: 'declareLifecycle',
          entity: entity(VISIT),
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Under way' },
            { label: 'Not needed' },
          ],
          transitions: [
            { label: 'Start', from: 'Planned', to: 'Under way' },
            {
              label: 'Call off',
              from: 'Planned',
              to: 'Not needed',
              cancels: true,
            },
            { label: 'Plan again', from: 'Not needed', to: 'Planned' },
          ],
        },
      ]),
  },
  {
    name: 'Plan visit',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan visit',
      source: entity(UNIT),
      target: {
        kind: 'create',
        entity: entity(VISIT),
        backLink: relation(`${VISIT}_unit`),
        header: [
          { from: field(`${UNIT}_what`), to: field(`${VISIT}_name`) },
          { from: field(`${UNIT}_stops_on`), to: field(`${VISIT}_day`) },
        ],
        repeat: 'once',
      },
    }),
  },
  {
    name: 'The visit follows the unit while it is agreed',
    draft: () => ({
      kind: 'declareFollower',
      entity: entity(UNIT),
      madeBy: `${NS}:operation.${UNIT}_visits_generate`,
      dateFrom: field(`${UNIT}_stops_on`),
      dateTo: field(`${VISIT}_day`),
      stages: [`${NS}:state.${UNIT}_agreed`],
      follows: [visit('state', 'planned')],
      callOff: [visit('operation', 'action_call_off')],
      takeUp: visit('operation', 'action_plan_again'),
    }),
  },
];
export const LOST_OF_SEVERAL: readonly Step[] = [
  ...UNIT_STEPS,
  // Its prices may differ by the pump, so a line can have one of its own.
  {
    ...price,
    draft: (authored) =>
      draftPriceRule(
        authored,
        priceOf({ pricedBy: { item: { slotId: SLOT } } }),
      ),
  },
  ...lossesOfSeveral,
  ...reportOneLost,
  ...planVisit,
];
