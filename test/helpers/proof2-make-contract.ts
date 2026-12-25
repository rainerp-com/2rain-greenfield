/**
 * PROOF-2, SCENARIOS-MAKE.md: work agreed with a customer in sections, each
 * billed up to a percent with its share of a deposit, extras asked and
 * answered, and work orders made from the sections. Every change is drafted by
 * the functions of Customize's forms. Nothing here is known to the program
 * (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  shareBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { N, ZONE, entity, field, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const DEAL = 'custom_projects';
export const SECTION = 'custom_sections';
export const WORK = 'custom_work_orders';
export const PRICE = `${SECTION}_lines`;
export const SECTION_TASK = `${SECTION}_tasks`;
export const WORK_TASK = `${WORK}_lines`;
export const BILL = 'custom_bill';
export const PAYMENT = 'custom_payments';
export const HELD = 'custom_deposits_held';
export const QUOTE_PAPER = `${N}template.custom_quote_paper`;
const named = { label: 'Name', type: 'text', required: true };
const fixed = { kind: 'fixed', code: 'CAD' };
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const state = (type: string, ...labels: readonly string[]) =>
  labels.map(
    (one) => `${N}state.${type}_${one.toLowerCase().replaceAll(' ', '_')}`,
  );
type Move = readonly [label: string, from: string, to: string, cancels?: true];
const stages = (
  type: string,
  labels: readonly (readonly [string, string?, true?])[],
  moves: readonly Move[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: labels[0]![0],
  states: labels.map(([label, role, locked]) => ({
    label,
    ...(role && { role }),
    ...(locked && { locked }),
  })),
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
const editable = (type: string, editableIn: readonly string[]) => ({
  kind: 'extendLifecycle',
  entity: entity(type),
  states: [],
  transitions: [],
  editableIn,
});
const waits = (type: string, action: string, requires: object): Step => ({
  name: `${type} ${action} waits: ${JSON.stringify(requires).slice(0, 90)}`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(type),
    action,
    requires,
  }),
});
const total = (
  type: string,
  label: string,
  through: string,
  of: string,
  more: object = {},
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'total',
    label,
    relationId: relation(through),
    operator: 'sum',
    aggregandFieldId: field(of),
    ...more,
  },
});
const tasks = (type: string, label: string, more: readonly object[] = []) => ({
  kind: 'addLineTable',
  entity: entity(type),
  label,
  fields: [
    { label: 'Task', type: 'text', required: true },
    { label: 'Planned', type: 'decimal', scale: 2 },
    { label: 'Person', type: 'text' },
    { label: 'Note', type: 'text' },
    ...more,
  ],
});
const LIVE_WORK = ['New', 'In progress', 'Finished'];
export const COUNTED = [
  'Part of the job',
  'Approved',
  'Ready',
  'In work',
  'Done',
  'Billed',
];

export const CONTRACT_STEPS: readonly Step[] = [
  {
    name: 'Projects',
    draft: () =>
      set([
        recordType('Projects', [
          named,
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Total on paper', type: 'money', currency: fixed },
        ]),
        link(entity(DEAL), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(DEAL),
          label: 'On paper',
          fields: [
            { label: 'Section', type: 'text', required: true },
            { label: 'Price', type: 'money', currency: fixed },
          ],
        },
        stages(
          DEAL,
          [
            ['Quote'],
            ['Agreed', 'inProgress'],
            ['Closed', 'success'],
            ['Cancelled', 'blocked'],
          ],
          [
            ['Agree', 'Quote', 'Agreed'],
            ['Back to quote', 'Agreed', 'Quote'],
            ['Close', 'Agreed', 'Closed'],
            ['Reopen', 'Closed', 'Agreed'],
            ['Cancel', 'Quote', 'Cancelled', true],
          ],
        ),
      ]),
  },
  {
    name: 'Sections with their price and their tasks',
    draft: () =>
      set([
        recordType('Sections', [
          named,
          { label: 'Currency', type: 'currency', required: true },
          // Added up on the project. An amount billed in shares is in the
          // record's own currency and is not added up over two steps ("A total
          // of totals adds fixed-currency amounts only."), so it is typed twice.
          { label: 'Price', type: 'decimal', scale: 2, required: true },
          { label: 'Answer', type: 'text' },
        ]),
        link(entity(SECTION), 'Project', entity(DEAL)),
        link(entity(SECTION), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(SECTION),
          label: 'Billing',
          fields: [
            { label: 'Work', type: 'text' },
            {
              label: 'Agreed',
              type: 'money',
              currency: stored,
              required: true,
            },
            { label: 'Deposit', type: 'money', currency: stored },
          ],
        },
        tasks(SECTION, 'Tasks'),
        stages(
          SECTION,
          [
            ['New'],
            ['Part of the job', 'success'],
            ['Waiting', 'attention'],
            ['Approved', 'success'],
            ['Declined', 'blocked'],
            ['Ready', 'attention'],
            ['In work', 'inProgress'],
            ['Done', 'success'],
            ['Billed', 'success'],
          ],
          [
            ['Include', 'New', 'Part of the job'],
            ['Ask', 'New', 'Waiting'],
            ['Approve', 'Waiting', 'Approved'],
            ['Back to waiting', 'Approved', 'Waiting'],
            ['Decline', 'Waiting', 'Declined'],
            ['Drop', 'Approved', 'Declined'],
            ['Ask again', 'Declined', 'Waiting'],
            ['Start work', 'Part of the job', 'In work'],
            ['Start the extra', 'Approved', 'In work'],
            ['Take back the start', 'In work', 'Part of the job'],
            ['Finish', 'In work', 'Done'],
            ['Ready to start', 'Part of the job', 'Ready'],
            ['Start what is ready', 'Ready', 'In work'],
            ['Work again', 'Done', 'In work'],
            ['All billed', 'Done', 'Billed'],
            ['Bill again', 'Billed', 'Done'],
          ],
        ),
        editable(SECTION, ['New', 'Part of the job', 'Waiting', 'Approved']),
      ]),
  },
  {
    name: 'What a project comes to',
    draft: () =>
      total(DEAL, 'Agreed price', `${SECTION}_project`, `${SECTION}_price`, {
        stages: COUNTED,
      }),
  },
  {
    name: 'Work orders',
    draft: () =>
      set([
        recordType('Work orders', [named, { label: 'Reason', type: 'text' }]),
        link(entity(WORK), 'Section', entity(SECTION), false),
        link(entity(WORK), 'Project', entity(DEAL), false),
        // A step moves a record of another type only, so what follows a
        // section is named on its work order.
        link(entity(WORK), 'Next', entity(SECTION), false),
        tasks(WORK, 'Tasks', [
          { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
        ]),
        // One work order may hold the tasks of two sections.
        link(entity(WORK_TASK), 'Section', entity(SECTION), false),
        stages(
          WORK,
          [
            ['New'],
            ['In progress', 'inProgress'],
            ['Finished', 'success'],
            ['Cancelled', 'blocked'],
          ],
          [
            ['Start', 'New', 'In progress'],
            ['Finish', 'In progress', 'Finished'],
            ['Finish before the next', 'In progress', 'Finished'],
            ['Cancel', 'New', 'Cancelled', true],
            ['Stop', 'In progress', 'Cancelled', true],
            ['Reopen', 'Finished', 'In progress'],
          ],
        ),
        editable(WORK, ['New', 'In progress']),
      ]),
  },
  {
    name: 'A press makes the work order of every section',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make work orders',
      source: entity(DEAL),
      gate: { states: state(DEAL, 'Agreed') },
      target: {
        kind: 'create',
        entity: entity(WORK),
        backLink: relation(`${WORK}_section`),
        header: [
          { from: field(`${SECTION}_name`), to: field(`${WORK}_name`) },
          {
            from: relation(`${SECTION}_project`),
            to: relation(`${WORK}_project`),
          },
        ],
        perLinked: {
          link: relation(`${SECTION}_project`),
          states: state(SECTION, 'Part of the job', 'Approved'),
        },
        repeat: 'once',
      },
    }),
  },
  {
    name: 'A press on one section makes its work order with its tasks',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make work order',
      source: entity(SECTION),
      gate: { states: state(SECTION, 'Part of the job', 'Approved', 'Ready') },
      target: {
        kind: 'create',
        entity: entity(WORK),
        backLink: relation(`${WORK}_section`),
        header: [
          { from: field(`${SECTION}_name`), to: field(`${WORK}_name`) },
          {
            from: relation(`${SECTION}_project`),
            to: relation(`${WORK}_project`),
          },
        ],
        lines: {
          from: relation(`${SECTION_TASK}_parent`),
          to: relation(`${WORK_TASK}_parent`),
          map: ['task', 'planned', 'person', 'note'].map((one) => ({
            from: field(`${SECTION_TASK}_${one}`),
            to: field(`${WORK_TASK}_${one}`),
          })),
        },
        repeat: 'once',
      },
    }),
  },
  {
    name: 'People clock in on a task of a work order',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(WORK_TASK) }),
  },
  {
    name: 'Bills',
    draft: () =>
      set(
        openDocument(
          entity(BILL),
          'Bill',
          entity('party'),
          'B',
        ) as unknown as unknown[],
      ),
  },
  {
    name: 'A section is billed up to a percent, less its deposit',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(SECTION) &&
          one.document === entity(BILL) &&
          one.amount === field(`${PRICE}_agreed`) &&
          one.share?.deposit === field(`${PRICE}_deposit`),
      );
      assert.equal(offers.length, 1, 'one way to bill a section in shares');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill up to',
        {},
        undefined,
        state(SECTION, 'In work', 'Done'),
      ).member;
    },
  },
  {
    name: 'Payments',
    draft: (authored) =>
      draftSettlement(authored, 'Payments', {
        target: entity(BILL),
        applicationLabel: 'Payment uses',
        prefix: 'P',
      }),
  },
  {
    name: 'Deposits held for a project',
    draft: (authored) => {
      const made = draftCustomerCreditRefund(authored, 'Deposits held', {
        credit: entity(PAYMENT),
        applicationLabel: 'Deposit uses',
        prefix: 'D',
        heldFor: entity(DEAL),
      });
      assert.equal(made.status, 'drafted', JSON.stringify(made));
      return (made as { change: unknown }).change;
    },
  },
  waits(SECTION, 'Include', {
    kind: 'linkedIn',
    link: relation(`${SECTION}_project`),
    states: ['Quote'],
  }),
  waits(SECTION, 'Approve', {
    kind: 'textGiven',
    field: field(`${SECTION}_answer`),
  }),
  // Asked of both ways into "In work".
  waits(SECTION, 'Start work', {
    kind: 'linkedHereIn',
    link: relation(`${WORK}_section`),
    states: LIVE_WORK,
  }),
  ...['Drop', 'Take back the start'].map((action) =>
    waits(SECTION, action, {
      kind: 'linkedHereIn',
      link: relation(`${WORK}_section`),
      states: ['Cancelled'],
      whenNone: 'allow',
    }),
  ),
  waits(DEAL, 'Close', {
    kind: 'linkedHereIn',
    link: relation(`${SECTION}_project`),
    states: ['Billed', 'Declined'],
  }),
  waits(DEAL, 'Back to quote', {
    kind: 'linkedHereIn',
    link: relation(`${WORK}_project`),
    states: ['Cancelled'],
    whenNone: 'allow',
  }),
  waits(DEAL, 'Back to quote', {
    kind: 'linkedHereIn',
    link: relation(`${HELD}_held_for`),
    states: ['Void'],
    whenNone: 'allow',
  }),
  waits(WORK, 'Finish', {
    kind: 'linesIn',
    lines: relation(`${WORK_TASK}_parent`),
    field: field(`${WORK_TASK}_status`),
    answers: ['Done'],
  }),
  ...['Cancel', 'Stop'].map((action) =>
    waits(WORK, action, { kind: 'textGiven', field: field(`${WORK}_reason`) }),
  ),
  // What follows a finished section becomes ready; a person starts it.
  {
    name: 'A finished work order makes the next section ready',
    draft: () => ({
      kind: 'addLinkedStep',
      entity: entity(WORK),
      action: 'Finish before the next',
      link: relation(`${WORK}_next`),
      operation: `${N}operation.${SECTION}_action_ready_to_start`,
    }),
  },
  {
    name: 'What was agreed stays',
    draft: () => ({
      kind: 'declareKeptWhile',
      entity: entity(SECTION),
      link: relation(`${SECTION}_project`),
      linkedStates: state(DEAL, 'Agreed', 'Closed'),
      states: state(SECTION, ...COUNTED),
      actions: ['approve', 'back_to_waiting', 'drop'].map(
        (one) => `${N}transition.${SECTION}_${one}`,
      ),
    }),
  },
  {
    name: 'A quote on paper',
    draft: () => paper(QUOTE_PAPER),
  },
];
/** Refused in words while a button makes the tasks of a work order. */
export const workHours: Step = {
  name: 'Hours of a task and of its work order',
  draft: () =>
    set([
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(WORK_TASK),
        value: {
          kind: 'total',
          label: 'Hours',
          source: { kind: 'timeEntries' },
          operator: 'sum',
          scale: 2,
        },
      },
      total(WORK, 'Hours', `${WORK_TASK}_parent`, `${WORK_TASK}_hours`),
    ]),
};
/**
 * The customer's paper. It prints what is stored on the record and on its own
 * lines, so a person types both again; `more` asks for the figure the project
 * works out, or for the sections themselves, and is refused.
 */
export const paper = (templateId: string, more: readonly object[] = []) => ({
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId,
  revisionId: templateId.replace(':template.', ':revision.') + '_1',
  previousRevisionId: null,
  entityId: entity(DEAL),
  label: 'Quote',
  documentKind: 'quote',
  headerQueryId: `${N}query.${DEAL}_get`,
  identityFieldId: field(`${DEAL}_name`),
  currencyFieldId: null,
  format: {
    locale: 'en-CA',
    timeZone: ZONE,
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [
    { kind: 'heading', text: 'Quote' },
    { kind: 'field', label: 'Project', fieldId: field(`${DEAL}_name`) },
    { kind: 'field', label: 'Total', fieldId: field(`${DEAL}_total_on_paper`) },
    {
      kind: 'table',
      label: 'Sections',
      queryId: `${N}query.${DEAL}_lines_list`,
      parentRelationId: relation(`${DEAL}_lines_parent`),
      currencyFieldId: null,
      columns: [
        { fieldId: field(`${DEAL}_lines_section`), label: 'Section' },
        { fieldId: field(`${DEAL}_lines_price`), label: 'Price' },
      ],
    },
    ...more,
  ],
  pageNumbers: true,
});
/** What the paper of scenario 10 would print by itself. */
export const WORKED_OUT = {
  total: {
    kind: 'field',
    label: 'Total',
    fieldId: field(`${DEAL}_agreed_price`),
  },
  sections: {
    kind: 'table',
    label: 'Sections',
    queryId: `${N}query.${SECTION}_list`,
    parentRelationId: relation(`${SECTION}_project`),
    currencyFieldId: null,
    columns: [{ fieldId: field(`${SECTION}_name`), label: 'Section' }],
  },
};

/** 35: a section joins its job only within the customer's credit limit, or by a
 * second move with a reason. */
const LIMIT_STEPS: readonly Step[] = [
  {
    name: 'Why a section goes over the limit',
    draft: () => ({
      kind: 'addField',
      entity: entity(SECTION),
      field: { label: 'Why over the limit', type: 'text' },
    }),
  },
  {
    name: 'A section let through over the limit',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(SECTION),
      states: [],
      transitions: [
        {
          label: 'Include over the limit',
          from: 'New',
          to: 'Part of the job',
        },
      ],
    }),
  },
];
const WITHIN_LIMIT = waits(SECTION, 'Include', {
  kind: 'creditLimit',
  customer: relation(`${SECTION}_customer`),
  limit: field('party_credit_limit'),
  amount: {
    field: field(`${PRICE}_agreed`),
    lines: relation(`${PRICE}_parent`),
  },
  agreed: COUNTED,
  letThrough: {
    action: 'Include over the limit',
    reason: field(`${SECTION}_why_over_the_limit`),
  },
});
/** The second move stands before the older rules of "Include", which then hold
 * for both. */
export const LIMITED_STEPS: readonly Step[] = [
  ...CONTRACT_STEPS.flatMap((step) =>
    step.name === 'Sections with their price and their tasks'
      ? [step, ...LIMIT_STEPS]
      : [step],
  ),
  WITHIN_LIMIT,
];
