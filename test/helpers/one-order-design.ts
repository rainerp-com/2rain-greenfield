/**
 * BATCH-285: one order on which every way to a bill meets. Its work is agreed
 * line by line; one line rests on something bought for it, so that what the
 * supplier charged is billed on; its ground is charged by the day, but not while the order is
 * struck off; an extra agreed beside it has a price and a bill of its own;
 * and its tent goes out only when it is paid. A note of the outfitter that is
 * dearer than agreed waits for a yes; money paid to the outfitter ahead says for
 * which order, and is no payment of the customer. All of it by the forms of
 * Customize, over the company of `going-out-design.ts`. The words are of this
 * test only; no code knows one of them.
 */
import assert from 'node:assert/strict';

import type { BillRules } from '../../packages/canonical-model/src/bill-rules.js';
import {
  draftSettlement,
  pricePlan,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { guardMoveTargets } from '../../packages/customization/src/guard-move.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { paidRule, STAGES } from './going-out-design.js';
import { BILL, EXTRA, HIRE_STEPS, JOB } from './money-asks-design.js';
import { entity, field, N, relation, ZONE, type Json } from './proof-names.js';
import { rulesOf } from './stage-bills-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const WORK = `${JOB}_lines`;
export const REQUEST = 'custom_requests';
export const WISH = `${REQUEST}_lines`;
export const NOTE = 'custom_outfitter_notes';
export const PAID_OUT = 'custom_outfitter_payments';
export const AHEAD = 'custom_paid_ahead';
export const CHECKER = 'checker';
export const GROUND_RATE = 'Ground rate';

const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const counted = [
  { label: 'Count', type: 'decimal', scale: 3 },
  { label: 'Measure', type: 'text' },
];
const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };

/** 20 % on what it cost, by the supplier's own bill where nobody typed it. */
const DEARER: BillRules = {
  difference: {
    expectedFieldId: field(`${WORK}_guessed`),
    actualFieldId: field(`${WORK}_turned_out`),
    bought: { relationId: relation(`${WORK}_asked_for_as`) },
    percent: '20',
  },
};
const dated = (['starts_at', 'ends_at'] as const).map((name) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(JOB) },
  fieldId: field(`${JOB}_${name}`),
  label: name === 'starts_at' ? 'Starts at' : 'Ends at',
  required: true,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
}));
/** 100.00 for each day, billed at the end. */
const groundRate = pricePlan({
  name: GROUND_RATE,
  unit: 'day',
  schedule: 'end',
  currency: 'CAD',
});

export const ONE_ORDER_STEPS: readonly Step[] = [
  ...HIRE_STEPS,
  {
    name: 'What a line of work was guessed at, and what it turned out',
    draft: () =>
      set([
        ...['Guessed', 'Turned out'].map((label) => ({
          kind: 'addField',
          entity: entity(WORK),
          field: money(label),
        })),
        { kind: 'declareJournalCostObject', entityId: entity(JOB) },
        recordType('Requests', [named, currency]),
        {
          kind: 'addLineTable',
          entity: entity(REQUEST),
          label: 'Wishes',
          fields: [
            { label: 'Wish', type: 'text', required: true },
            ...counted,
            { label: 'Worth', type: 'decimal', scale: 2 },
            money('Agreed'),
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(REQUEST),
          initial: 'Sent',
          states: [
            { label: 'Sent', role: 'inProgress' },
            { label: 'Ended', role: 'success' },
          ],
          transitions: [{ label: 'End', from: 'Sent', to: 'Ended' }],
        },
      ]),
  },
  {
    name: 'Which wish is for which line of work',
    draft: () =>
      set([
        link(entity(WISH), 'For the job', entity(JOB), false),
        link(entity(WORK), 'Asked for as', entity(WISH), false),
      ]),
  },
  {
    name: 'What the outfitter bills',
    draft: () => {
      const patches = [
        ...(openDocument(
          entity(NOTE),
          'Outfitter notes',
          entity('party'),
          'ON',
          'debit',
          'payable',
        ) as unknown as Json[]),
      ];
      const posting = patches.pop()!;
      return set([
        ...patches,
        ...counted.map((one) => ({
          kind: 'addField',
          entity: entity(`${NOTE}_lines`),
          field: one,
        })),
        link(entity(`${NOTE}_lines`), 'Job', entity(JOB), false),
        link(entity(`${NOTE}_lines`), 'Wish', entity(WISH), false),
        { ...posting, costObjectLink: relation(`${NOTE}_lines_job`) },
      ]);
    },
  },
  {
    name: 'What is wished for a job counts until its note comes',
    draft: () => ({
      kind: 'declareOrderedCost',
      entity: entity(JOB),
      link: relation(`${WISH}_for_the_job`),
      amountField: field(`${WISH}_worth`),
      stages: [`${N}state.${REQUEST}_sent`],
      quantityField: field(`${WISH}_count`),
      unitField: field(`${WISH}_measure`),
      billedQuantities: [field(`${NOTE}_lines_count`)],
      billedUnits: [field(`${NOTE}_lines_measure`)],
    }),
  },
  rulesOf('Bill the job', DEARER),
  {
    name: 'A note more than 10 % above what was agreed waits for a yes',
    draft: () => ({
      kind: 'requireApproval',
      entity: entity(NOTE),
      action: 'Issue',
    }),
  },
  {
    name: 'Who gives that yes',
    draft: () => ({
      kind: 'saveStaffRole',
      role: {
        roleKey: CHECKER,
        label: 'Checker',
        applicationPermissions: [
          'legal_entity_read',
          'party_read',
          `${NOTE}_read`,
          `${NOTE}_lines_read`,
          `${REQUEST}_read`,
          `${WISH}_read`,
          `${NOTE}_approve_issue`,
        ].map((one) => `${N}permission.${one}`),
      },
    }),
  },
  {
    name: 'The limit of its lines',
    draft: () => ({
      kind: 'requireApproval',
      entity: entity(NOTE),
      action: 'Issue',
      lines: {
        relationId: relation(`${NOTE}_lines_parent`),
        checks: [
          {
            fieldId: field(`${NOTE}_lines_amount`),
            through: [relation(`${NOTE}_lines_wish`)],
            againstFieldId: field(`${WISH}_agreed`),
            percent: '10',
          },
        ],
        approver: { kind: 'role', roleKey: CHECKER },
      },
    }),
  },
  {
    name: 'What the outfitter is paid',
    draft: (authored) =>
      draftSettlement(authored, 'Outfitter payments', {
        target: entity(NOTE),
        applicationLabel: 'Outfitter payment uses',
        prefix: 'OP',
      }),
  },
  {
    name: 'And paid before its note comes',
    draft: (authored) => {
      const made = draftCustomerCreditRefund(authored as never, 'Paid ahead', {
        credit: entity(PAID_OUT),
        applicationLabel: 'Paid ahead uses',
        prefix: 'PA',
        standsOn: 'northstar.ledger:role.prepaid_expense',
      });
      assert.equal(made.status, 'drafted', JSON.stringify(made));
      return (made as { change: unknown }).change;
    },
  },
  {
    // An ordinary link of the company's own, by the very words that name the
    // record a customer's money is held for.
    name: 'Money paid ahead says for which job',
    draft: () => link(entity(AHEAD), 'Held for', entity(JOB), false),
  },
  {
    name: 'The days of a job on its ground',
    draft: () => set(dated),
  },
  {
    name: 'What the ground costs, by the day',
    draft: () =>
      set([
        {
          kind: 'addRatePlanVersion',
          schemaVersion: 'v6',
          ratePlan: groundRate,
        },
        {
          kind: 'bindRatePlan',
          schemaVersion: 'v6',
          plan: { id: groundRate.id, version: '1' },
          billedType: entity(JOB),
          roles: {
            customer: relation(`${JOB}_customer`),
            currency: field(`${JOB}_currency`),
            start: field(`${JOB}_starts_at`),
            end: field(`${JOB}_ends_at`),
            zone: ZONE,
          },
          source: { kind: 'agreedInterval' },
          drafts: {
            documentType: entity(BILL),
            wordsField: field(`${BILL}_lines_item`),
          },
        },
      ]),
  },
  STAGES,
  {
    name: 'A job is struck off, and taken up again',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [{ label: 'Struck off' }],
      transitions: [
        {
          label: 'Strike off',
          from: 'Draft',
          to: 'Struck off',
          cancels: true,
        },
        { label: 'Take up again', from: 'Struck off', to: 'Draft' },
      ],
    }),
  },
  {
    name: 'Make ready waits for the money, with every kind ticked on offer',
    draft: (authored) =>
      paidRule(JOB, 'Make ready', {
        through: 'Let go unpaid',
        held: guardMoveTargets(authored as never)
          .find(({ entityId }) => entityId === entity(JOB))!
          .billsPaid!.held.map(({ entityId }) => entityId),
      }).draft(authored),
  },
  // Here nothing that is held is ticked.
  paidRule(JOB, 'Settle', { atOut: false }),
  paidRule(EXTRA, 'Go', { share: '50' }),
];
