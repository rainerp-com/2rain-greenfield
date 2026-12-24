/**
 * PROOF-1, SCENARIOS-REPAIR.md and the work of SCENARIOS-MAKE.md: jobs whose
 * lines take parts from stock at cost, whose people clock time, and whose
 * parts and hours are billed onto one invoice; separate charges are collected
 * onto it too. Every change is drafted by the function of its Customize form.
 *
 * Jobs, parts and charges are a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLinkedDocument,
  draftRecordAdditions,
  draftSettlement,
  draftTimeBilling,
  timeBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  collectTargets,
  draftCollect,
} from '../../packages/customization/src/collect-draft.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { entity, field, relation, N, type Json } from './proof-world.js';
import {
  link,
  recordType,
  set,
  STEPS,
  type Step,
} from './three-in-one-setup.js';

export const JOB = 'custom_jobs';
export const PART_LINE = `${JOB}_lines`;
export const BILL = 'custom_job_invoice';
export const CHARGE = 'custom_charges';
export const RATE = 'custom_billing_rates';
export const CREDIT = 'custom_credit_notes';
const named = { label: 'Name', type: 'text', required: true };

const drafted = <T>(value: T | null, what: string): T => {
  assert.ok(value, `${what}: the form refused these choices`);
  return value;
};
export const JOB_STEPS: readonly Step[] = [
  // Purchase orders and goods receipts, by the shipped starter.
  ...STEPS.slice(0, 2),
  {
    name: 'Jobs',
    draft: (authored) =>
      drafted(
        draftLinkedDocument(
          authored,
          entity('location'),
          'Jobs',
          'exactDecimal',
          {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            columns: [
              { label: 'Price', format: 'money' },
              { label: 'Charge', format: 'money' },
            ],
            headerReference: { target: entity('party'), label: 'Customer' },
            reference: { target: entity('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            partReturns: true,
            recordCost: true,
            timeEntries: true,
            invoice: {
              label: 'Job invoice',
              amountLabel: 'Charge',
              priceLabel: 'Price',
              prefix: 'JI',
            },
          } as never,
        ),
        'Jobs',
      ),
  },
  {
    name: 'Pay rates',
    draft: () => ({
      kind: 'declareLabourCost',
      entity: entity(JOB),
      worker: entity('party'),
    }),
  },
  {
    name: 'What an hour of each person is sold at',
    draft: () =>
      set([
        recordType('Billing rates', [
          named,
          { label: 'Rate per hour', type: 'decimal', scale: 2, required: true },
        ]),
        link(entity(RATE), 'Person', entity('party')),
      ]),
  },
  {
    name: 'Bill time',
    draft: (authored) => {
      const [offer] = timeBillingTargets(authored);
      assert.ok(offer, 'no way to bill the time of a job');
      const rate = offer.rates.find(
        ({ id }) =>
          (JSON.parse(id) as Json).person === relation(`${RATE}_person`),
      );
      assert.ok(rate);
      return draftTimeBilling([offer], 'Bill time', {
        mapping: offer.mapping,
        rate: rate.id,
        rounding: 'exact',
        detail: 'entry',
      } as never);
    },
  },
  {
    name: 'Charges',
    draft: () =>
      set([
        recordType('Charges', [
          named,
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Quantity', type: 'decimal', scale: 2, required: true },
          { label: 'Amount', type: 'decimal', scale: 2, required: true },
          { label: 'Charged on', type: 'date' },
        ]),
        link(entity(CHARGE), 'Customer', entity('party')),
        link(entity(CHARGE), 'Job', entity(JOB), false),
        {
          kind: 'declareLifecycle',
          entity: entity(CHARGE),
          initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Ready', role: 'success' }],
          transitions: [
            { label: 'Make ready', from: 'Draft', to: 'Ready' },
            { label: 'Take back', from: 'Ready', to: 'Draft' },
          ],
        },
      ]),
  },
  {
    name: 'A job is completed, reopened, and changed while it is open',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [{ label: 'Completed', role: 'success' }],
      transitions: [
        { label: 'Complete', from: 'Open', to: 'Completed' },
        { label: 'Reopen', from: 'Completed', to: 'Open' },
        { label: 'Close completed', from: 'Completed', to: 'Closed' },
      ],
      editableIn: ['Open'],
    }),
  },
  ...(
    [
      ['Complete', 'clocksStopped'],
      ['Close completed', 'partsTaken'],
      // JOB-RIGHT-1: no job is cancelled while its parts are out.
      ['Cancel', 'partsBack'],
    ] as const
  ).map(([action, kind]): Step => ({
    name: `${action} waits: ${kind}`,
    draft: () => ({
      kind: 'guardMove',
      entity: entity(JOB),
      action,
      requires: { kind },
    }),
  })),
  {
    name: 'An invoice says from when to when it collects',
    draft: () =>
      set(
        ['Period from', 'Period to'].map((label) => ({
          kind: 'addField',
          entity: entity(BILL),
          field: { label, type: 'date' },
        })),
      ),
  },
  {
    name: 'Collect charges',
    draft: (authored) =>
      draftCollect(collectTargets(authored), 'Collect charges', {
        invoice: entity(BILL),
        period: {
          from: field(`${BILL}_period_from`),
          to: field(`${BILL}_period_to`),
        },
        sources: [
          {
            entity: entity(CHARGE),
            counterparty: relation(`${CHARGE}_customer`),
            currency: { fieldId: field(`${CHARGE}_currency`) },
            states: [`${N}state.${CHARGE}_ready`],
            earned: field(`${CHARGE}_charged_on`),
            quantity: { fieldId: field(`${CHARGE}_quantity`) },
            price: { fieldId: field(`${CHARGE}_amount`) },
          },
        ],
      }),
  },
  {
    name: 'Payments',
    draft: (authored) =>
      drafted(
        draftSettlement(authored, 'Job payments', {
          target: entity(BILL),
          applicationLabel: 'Job payment uses',
          prefix: 'JP',
        }),
        'Payments',
      ),
  },
  ...(
    [
      ['Deposits held', 'Deposit uses', 'HD', entity(JOB)],
      ['Money given back', 'Refund uses', 'RF', undefined],
    ] as const
  ).map(([label, applicationLabel, prefix, heldFor]): Step => ({
    name: label,
    draft: (authored) => {
      const made = draftCustomerCreditRefund(authored, label, {
        credit: entity('custom_job_payments'),
        applicationLabel,
        prefix,
        ...(heldFor && { heldFor }),
      });
      assert.equal(made.status, 'drafted', label);
      return (made as { change: unknown }).change;
    },
  })),
  {
    name: 'Credit notes, line by line',
    draft: (authored) =>
      drafted(
        draftSettlement(authored, 'Credit notes', {
          target: entity(BILL),
          applicationLabel: 'Credit uses',
          prefix: 'CN',
          creditRole: CREDIT_INVOICE_LINES,
        }),
        'Credit notes',
      ),
  },
  {
    name: 'A filled-in credit for billed goods that came back',
    draft: (authored) =>
      drafted(
        draftRecordAdditions(authored, entity(JOB), { returnCredit: true }),
        'Credit for what came back',
      ),
  },
];
