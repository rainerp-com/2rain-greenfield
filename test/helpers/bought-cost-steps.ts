/**
 * LAST-RULES-1: a company nobody has heard of. It leads expeditions; what an
 * expedition needs is written down as errands, some of them are asked of
 * suppliers as wishes on a request, and the client is billed for the errands.
 * Every type is made here by the forms of Customize; no code knows a word of it.
 */
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  draftReadyStages,
  readyButtons,
} from '../../packages/customization/src/ready-to-bill-draft.js';
import type { BillRules } from '../../packages/canonical-model/src/bill-rules.js';
import { moveChange } from './lines-move-change.js';
import { entity, field, N, relation, type Json } from './proof-names.js';
import { rulesOf, whenReached } from './stage-bills-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const TRIP = 'custom_expeditions';
/** The first list of a type is its lines, whatever its owner calls it. */
export const ERRAND = `${TRIP}_lines`;
export const REQUEST = 'custom_requests';
export const WISH = `${REQUEST}_lines`;
export const NOTE = 'custom_outfitter_notes';
export const BACK = 'custom_outfitter_credits';
export const BILL = 'custom_client_bills';
export const GIVEN = 'custom_client_credits';
export const CHARGE = 'Charge errands';
export const FIXED = `${N}option.${ERRAND}_sort_fixed_sum`;
const named = { label: 'Name', type: 'text', required: true };
const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const counted = [
  { label: 'Count', type: 'decimal', scale: 3 },
  { label: 'Measure', type: 'text' },
];
const stages = (
  type: string,
  labels: readonly (readonly [string, string?])[],
  moves: readonly (readonly [string, string, string])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: labels[0]![0],
  states: labels.map(([label, role]) => ({ label, ...(role && { role }) })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** A supplier's paper whose lines cost an expedition and name something. */
const paper = (
  type: string,
  label: string,
  side: 'debit' | 'credit',
  more: readonly (readonly [string, string])[],
): Step => ({
  name: label,
  draft: () => {
    const patches = [
      ...(openDocument(
        entity(type),
        label,
        entity('party'),
        side === 'debit' ? 'ON' : 'OC',
        side,
        'payable',
        ...(side === 'credit'
          ? (['northstar.ledger:role.expense'] as const)
          : []),
      ) as unknown as Json[]),
    ];
    const posting = patches.pop()!;
    return set([
      ...patches,
      ...counted.map((one) => ({
        kind: 'addField',
        entity: entity(`${type}_lines`),
        field: one,
      })),
      link(entity(`${type}_lines`), 'Expedition', entity(TRIP), false),
      ...more.map(([name, target]) =>
        link(entity(`${type}_lines`), name, entity(target), false),
      ),
      { ...posting, costObjectLink: relation(`${type}_lines_expedition`) },
    ]);
  },
});

export const TRIP_BEFORE: readonly Step[] = [
  {
    name: 'Expeditions and their errands',
    draft: () =>
      set([
        recordType('Expeditions', [
          named,
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(TRIP), 'Client', entity('party')),
        { kind: 'declareJournalCostObject', entityId: entity(TRIP) },
        {
          kind: 'addLineTable',
          entity: entity(TRIP),
          label: 'Errands',
          fields: [
            { label: 'Errand', type: 'text', required: true },
            {
              label: 'Sort',
              type: 'choice',
              options: ['Plain', 'Fixed sum'],
            },
            money('Guessed'),
            money('Turned out'),
            money('Charged'),
          ],
        },
        stages(
          TRIP,
          [
            ['Under way', 'inProgress'],
            ['Home', 'success'],
          ],
          [
            ['Come home', 'Under way', 'Home'],
            ['Go again', 'Home', 'Under way'],
          ],
        ),
      ]),
  },
  {
    name: 'Requests and their wishes',
    draft: () =>
      set([
        recordType('Requests', [
          named,
          { label: 'Currency', type: 'currency', required: true },
        ]),
        {
          kind: 'addLineTable',
          entity: entity(REQUEST),
          label: 'Wishes',
          fields: [
            { label: 'Wish', type: 'text', required: true },
            ...counted,
            { label: 'Worth', type: 'decimal', scale: 2 },
          ],
        },
        stages(
          REQUEST,
          [
            ['Sent', 'inProgress'],
            ['Ended', 'success'],
          ],
          [
            ['End', 'Sent', 'Ended'],
            ['Send again', 'Ended', 'Sent'],
          ],
        ),
      ]),
  },
  {
    name: 'Which wish is for which errand',
    draft: () =>
      set([
        link(entity(WISH), 'For the trip', entity(TRIP), false),
        link(entity(WISH), 'For the errand', entity(ERRAND), false),
        link(entity(ERRAND), 'Asked for as', entity(WISH), false),
      ]),
  },
  paper(NOTE, 'Outfitter notes', 'debit', [['Wish', WISH]]),
  paper(BACK, 'Outfitter credits', 'credit', [['Note line', `${NOTE}_lines`]]),
  {
    name: 'Client bills',
    draft: () =>
      set(openDocument(entity(BILL), 'Client bills', entity('party'), 'CB')),
  },
  {
    name: 'What is wished for a trip counts until its note comes',
    draft: () => ({
      kind: 'declareOrderedCost',
      entity: entity(TRIP),
      link: relation(`${WISH}_for_the_trip`),
      amountField: field(`${WISH}_worth`),
      stages: [`${N}state.${REQUEST}_sent`],
      quantityField: field(`${WISH}_count`),
      unitField: field(`${WISH}_measure`),
      billedQuantities: [
        field(`${NOTE}_lines_count`),
        field(`${BACK}_lines_count`),
      ],
      billedUnits: [
        field(`${NOTE}_lines_measure`),
        field(`${BACK}_lines_measure`),
      ],
    }),
  },
  {
    name: 'Errands are billed to the client',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === entity(TRIP) &&
          one.document === entity(BILL) &&
          one.amount === field(`${ERRAND}_charged`),
      );
      assert.ok(offers.length, 'no way to bill an errand');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), CHARGE)
        .member;
    },
  },
];
/** What the lines are: the figure of a person, and with it the supplier's. */
export const tripRules = (by?: string): BillRules => ({
  marks: { fieldId: field(`${ERRAND}_sort`), agreed: [FIXED] },
  difference: {
    expectedFieldId: field(`${ERRAND}_guessed`),
    actualFieldId: field(`${ERRAND}_turned_out`),
    ...(by && { bought: { relationId: relation(by) } }),
    percent: '20',
  },
});
export const BY_ERRAND = `${ERRAND}_asked_for_as`;
export const BY_WISH = `${WISH}_for_the_errand`;
export const tripSteps = (by?: string): readonly Step[] => [
  ...TRIP_BEFORE,
  rulesOf(CHARGE, tripRules(by)),
  {
    name: 'What a client gets back, line by line',
    draft: (authored) => {
      const made = draftSettlement(authored, 'Client credits', {
        target: entity(BILL),
        applicationLabel: 'Client credit uses',
        prefix: 'CC',
        creditRole: CREDIT_INVOICE_LINES,
      });
      assert.ok(made, 'the form refused these choices');
      return made;
    },
  },
  {
    name: 'A trip that is home is ready to bill',
    draft: (authored) => {
      const buttons = readyButtons(authored);
      return draftReadyStages(buttons, {
        button: buttons.find(({ label }) => label === CHARGE)!.button,
        states: [`${N}state.${TRIP}_home`],
      });
    },
  },
  whenReached(TRIP, 'Come home'),
  {
    name: 'Errands go to another trip under way',
    draft: (authored) =>
      moveChange(authored, entity(TRIP), relation(`${ERRAND}_parent`), [
        'under_way',
      ]) as never,
  },
];
