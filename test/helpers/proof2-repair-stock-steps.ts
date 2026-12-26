/**
 * PROOF-2, SCENARIOS-REPAIR.md: the jobs of `proof-jobs.ts` with what the
 * stock and finishing scenarios ask for beside them: parts are held when a job
 * opens and ordered for its lines, tasks and a checklist stand before
 * Complete, a job is closed early or opened again with a reason, other costs
 * have a list of their own, and another shop's bill names its job. Every
 * change is drafted by the function of its Customize form (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftLinkedStep,
  draftRecordAdditions,
  lineBillingKey,
  lineBillingTargets,
  linkedStepTargets,
} from '../../packages/customization/src/index.js';
import { deriveGenerationIds } from '../../packages/customization/src/document-generation.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { BILL, JOB, JOB_STEPS } from './proof-jobs.js';
import { N, entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const TASK = 'custom_job_tasks';
export const CHECK = `${JOB}_checklist`;
export const COST = `${JOB}_other_costs`;
export const ORDER = 'custom_purchase_orders';
export const ARRIVAL = 'custom_goods_receipts';
export const OUTSIDE = 'custom_outside_bill';
export const CLOSED = 'Closed';

const guard = (
  type: string,
  action: string,
  requires: Json,
  message?: string,
): Step => ({
  name: `${type} ${action} waits: ${String(requires.kind)}`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(type),
    action,
    requires,
    ...(message && { message }),
  }),
});

const held: Step = {
  name: 'An open job holds its parts',
  draft: () => ({
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Closed early', role: 'success' }],
    transitions: [
      { label: 'Close anyway', from: 'Completed', to: 'Closed early' },
      { label: 'Open again', from: 'Closed early', to: 'Open' },
      { label: 'Back to draft', from: 'Open', to: 'Draft' },
    ],
    editableIn: ['Completed'],
    stock: {
      lines: relation(`${JOB}_lines_parent`),
      moves: [
        { action: 'Open', does: 'holds' },
        { action: 'Open again', does: 'holds' },
        { action: 'Close', does: 'releases' },
        { action: 'Close completed', does: 'releases' },
        { action: 'Close anyway', does: 'releases' },
        { action: 'Cancel', does: 'releases' },
        { action: 'Back to draft', does: 'releases' },
      ],
      takeIn: ['Open'],
    },
  }),
};
const reason: Step = {
  name: 'A job says why it was closed early or opened again',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(JOB),
        field: { label: 'Reason', type: 'text' },
      },
      {
        kind: 'addField',
        entity: entity(BILL),
        field: { label: 'Why void', type: 'text' },
      },
    ]),
};
export const ordered: Step = {
  name: 'Parts are ordered for a line of a job',
  draft: (authored) => {
    const made = draftRecordAdditions(authored, entity(JOB), {
      orderedOn: { recordType: entity(ORDER), expected: true },
    });
    assert.ok(made, 'the box is not offered');
    return made;
  },
};
const tasks: Step = {
  name: 'Tasks and a checklist',
  draft: () =>
    set([
      recordType('Job tasks', [
        { label: 'Name', type: 'text', required: true },
      ]),
      link(entity(TASK), 'Job', entity(JOB)),
      {
        kind: 'declareLifecycle',
        entity: entity(TASK),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
        transitions: [
          { label: 'Finish', from: 'Open', to: 'Done' },
          { label: 'Open again', from: 'Done', to: 'Open' },
        ],
      },
      {
        kind: 'addLineTable',
        entity: entity(JOB),
        label: 'Checklist',
        fields: [
          { label: 'Question', type: 'text', required: true },
          { label: 'Answer', type: 'choice', options: ['Good', 'Bad'] },
        ],
      },
    ]),
};
const outside: Step = {
  name: 'The bill of another shop names its job',
  draft: () => {
    const patches = [
      ...(openDocument(
        entity(OUTSIDE),
        'Outside bill',
        entity('party'),
        'OB',
        'debit',
        'payable',
      ) as unknown as Json[]),
    ];
    const posting = patches.pop()!;
    return set([
      ...patches,
      link(entity(`${OUTSIDE}_lines`), 'Job', entity(JOB), false),
      { ...posting, costObjectLink: relation(`${OUTSIDE}_lines_job`) },
    ]);
  },
};
/** S23: typed and clocked hours, side by side and together. */
export const hours: Step = {
  name: 'The hours of a job, typed and clocked',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(JOB),
        field: { label: 'Typed hours', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(JOB),
        value: {
          kind: 'total',
          label: 'Clocked hours',
          source: { kind: 'timeEntries' },
          operator: 'sum',
          scale: 4,
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(JOB),
        value: {
          kind: 'derivedTotal',
          label: 'Hours in all',
          expression: {
            kind: 'arithmetic',
            operator: 'add',
            left: { kind: 'field', fieldId: field(`${JOB}_typed_hours`) },
            right: { kind: 'value', label: 'Clocked hours' },
          },
          absentAs: [{ fieldId: field(`${JOB}_typed_hours`), value: '0' }],
          scale: 4,
        },
      },
    ]),
};
export const TAXED = 'custom_taxed_bill';
/** S15: another kind of invoice, whose lines name a tax code. */
export const taxed: Step = {
  name: 'A taxed bill',
  draft: () =>
    set([...openDocument(entity(TAXED), 'Taxed bill', entity('party'), 'TB')]),
};
export const withTax: Step = {
  name: 'Its tax',
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: entity(TAXED),
  }),
};
/** S37: 14 days to pay, from the day on the invoice. */
export const due: Step = {
  name: 'An invoice says when it is due',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(BILL),
        field: { label: 'Due on', type: 'date' },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(BILL),
        value: {
          kind: 'derived',
          fieldId: field(`${BILL}_due_on`),
          expression: {
            kind: 'shift',
            unit: 'days',
            from: { kind: 'field', fieldId: field(`${BILL}_document_date`) },
            amount: { kind: 'decimalLiteral', value: '14' },
          },
        },
      },
    ]),
};
export const costList: Step = {
  name: 'A job has a list of other costs',
  draft: () => ({
    kind: 'addLineTable',
    entity: entity(JOB),
    label: 'Other costs',
    fields: [
      { label: 'Cost', type: 'text', required: true },
      { label: 'Paid', type: 'decimal', scale: 2, required: true },
      {
        label: 'Sold at',
        type: 'money',
        currency: { kind: 'stored', fieldId: field(`${JOB}_currency`) },
        required: true,
      },
      { label: 'Billed on', type: 'date' },
    ],
  }),
};
/** MARKUP-1: what a cost is sold at is worked out. Each kind of line is a list
 * of its own, with its own percentage and its own button: travel and freight
 * at 30 %, work another shop does at 20 %. That work costs what it was ordered
 * at, and stands on the job from the order on. */
export const WORK = `${JOB}_outside_work`;
const inJobs = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldId: field(`${JOB}_currency`) },
});
const soldAt = (list: string, percent: string): Step => ({
  name: `${list} is sold at its cost plus ${percent} %`,
  draft: () => ({
    kind: 'declareStartingValue',
    entity: entity(list),
    fieldId: field(`${list}_sold_at`),
    from: `this ${field(`${list}_paid`)}`,
    percent,
  }),
});
const pricedCosts: readonly Step[] = [
  {
    name: 'The currency of a job is fixed when it is made',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(JOB),
      value: { kind: 'createOnly', fieldId: field(`${JOB}_currency`) },
    }),
  },
  {
    name: 'A job has a list of other costs and one of outside work',
    draft: () =>
      set([
        {
          kind: 'addLineTable',
          entity: entity(JOB),
          label: 'Other costs',
          fields: [
            { label: 'Cost', type: 'text', required: true },
            inJobs('Paid'),
            inJobs('Sold at'),
          ],
        },
        {
          kind: 'addLineTable',
          entity: entity(JOB),
          label: 'Outside work',
          fields: [
            { label: 'Work', type: 'text', required: true },
            inJobs('Paid'),
            inJobs('Sold at'),
          ],
        },
        link(entity(WORK), 'Ordered as', entity(`${ORDER}_lines`), false),
        link(entity(`${ORDER}_lines`), 'For the job', entity(JOB), false),
      ]),
  },
  {
    name: 'Ordered work costs what it was ordered at',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(WORK),
      fieldId: field(`${WORK}_paid`),
      from: `${relation(`${WORK}_ordered_as`)} ${field(`${ORDER}_lines_amount`)}`,
    }),
  },
  soldAt(COST, '30'),
  soldAt(WORK, '20'),
];
const orderedCounts: Step = {
  name: 'What is ordered for a job counts until its bill comes',
  draft: () =>
    set([
      link(
        entity(`${OUTSIDE}_lines`),
        'Ordered as',
        entity(`${ORDER}_lines`),
        false,
      ),
      {
        kind: 'declareOrderedCost',
        entity: entity(JOB),
        link: relation(`${ORDER}_lines_for_the_job`),
        amountField: field(`${ORDER}_lines_amount`),
        stages: [`${N}state.${ORDER}_open`],
      },
    ]),
};
export const billsOnComplete: Step = {
  name: 'One action completes and drafts the invoice',
  draft: (authored) =>
    draftLinkedStep(linkedStepTargets(authored), {
      kind: 'addLinkedStep',
      entity: entity(JOB),
      action: 'Complete',
      operation: `${N}operation.${JOB}_job_invoice_generate`,
    }),
};
/** S14: another list of a job billed by a button of its own. */
const billsList = (label: string, amount?: string): Step => ({
  name: `${label}, onto the same invoice`,
  draft: (authored) => {
    const offers = lineBillingTargets(authored).filter(
      (one) =>
        one.source === entity(JOB) &&
        one.document === entity(BILL) &&
        (amount === undefined || one.amount === amount),
    );
    assert.ok(
      offers.length,
      `no way to bill other costs: ${JSON.stringify(lineBillingTargets(authored).map((o) => [o.source, o.document, o.amount]))}`,
    );
    const { member } = draftLineBilling(
      offers,
      lineBillingKey(offers[0]!),
      label,
      {},
      undefined,
      // Only while the job is worked on or done: never a Draft one.
      ['open', 'completed'].map((one) => `${N}state.${JOB}_${one}`),
    );
    // Its IDs are given beside the first button's, as Save gives them.
    const taken = new Set(
      (authored.operations as { operationId: string }[]).map(
        ({ operationId }) => operationId,
      ),
    );
    return {
      ...member,
      ids: deriveGenerationIds(member as never, (id) => taken.has(id)),
    };
  },
});
export const otherCosts = billsList('Bill costs');
export const voidReason = guard(BILL, 'Void', {
  kind: 'textGiven',
  field: field(`${BILL}_why_void`),
});
/** Its button comes before the one for clocked time: the other way round it is
 * refused ("Jobs already has a button that creates a Job invoice."). */
/** Charges, payments and deposits are PROOF-1's; without them the company is
 * installed in half the time. */
const KEPT = JOB_STEPS.filter(
  ({ name }) =>
    ![
      'Charges',
      'An invoice says from when to when it collects',
      'Collect charges',
      'Payments',
      'Deposits held',
      'Money given back',
    ].includes(name),
);
const completed = KEPT.find(({ name }) => /^A job is completed/u.test(name))!;
const billsTime = KEPT.findIndex(({ name }) => name === 'Bill time');
export const STOCK_JOB_STEPS: readonly Step[] = [
  ...KEPT.slice(0, billsTime),
  completed,
  ...pricedCosts,
  billsList('Bill costs', field(`${COST}_sold_at`)),
  billsList('Bill outside work', field(`${WORK}_sold_at`)),
  ...KEPT.slice(billsTime).filter((step) => step !== completed),
  held,
  reason,
  tasks,
  outside,
  orderedCounts,
  {
    name: 'What the parts of a job are planned to cost',
    draft: () => ({
      kind: 'declareCostPlan',
      entity: entity(JOB),
      keeping: 'whenOpened',
      stage: `${N}state.${JOB}_open`,
    }),
  },
  ...['Close anyway', 'Reopen'].map((action) =>
    guard(JOB, action, {
      kind: 'textGiven',
      field: field(`${JOB}_reason`),
    }),
  ),
  guard(JOB, 'Close anyway', { kind: 'clocksStopped' }),
  guard(JOB, 'Complete', {
    kind: 'linkedHereIn',
    link: relation(`${TASK}_job`),
    states: ['Done'],
    whenNone: 'allow',
    stays: true,
  }),
  guard(JOB, 'Complete', {
    kind: 'linesIn',
    lines: relation(`${CHECK}_parent`),
    field: field(`${CHECK}_answer`),
    answers: ['Good'],
    whenNone: 'allow',
  }),
];
