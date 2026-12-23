/**
 * MANY-MAKERS-1 test fixture: a work order with a second table of costs
 * beside its Lines, both billed onto one invoice type by two buttons. Test
 * cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as customization from '../../packages/customization/src/index.js';
import { DOCGEN_BILL, docgenBillTypes } from './docgen-fixture.js';

const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;

export const COSTS = {
  table: `${NS}entity.custom_work_order_costs`,
  parent: `${NS}relation.custom_work_order_costs_parent`,
  operation: `${NS}operation.custom_work_order_invoice_from_work_order_costs_generate`,
  press: 'custom_work_order_invoice_from_work_order_costs_generate',
} as const;

/** The work order's second table: what was spent on it, each with an amount. */
export const costsTable = () => ({
  kind: 'addLineTable',
  entity: b.order,
  label: 'Costs',
  fields: [
    { label: 'What', type: 'text' },
    {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
});

/** "Bill costs": the second button, onto the same type of invoice. */
export const billCosts = (
  overrides: Record<string, unknown> = {},
  lines: Record<string, unknown> = {},
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Bill costs',
  source: b.order,
  target: {
    kind: 'bill',
    document: b.invoice,
    counterparty: b.orderClient,
    currency: { fieldId: f('work_order_currency') },
    lines: {
      kind: 'relation',
      relation: COSTS.parent,
      amount: f('work_order_costs_amount'),
      role: { roleId: 'northstar.ledger:role.revenue' },
      taxCode: { code: 'TEST-GST' },
      copy: [{ from: f('work_order_costs_what'), to: f('invoice_lines_item') }],
      lock: 'notIssued',
      ...lines,
    },
    earned: { kind: 'pressDay' },
  },
  ...overrides,
});

/** The hours of a work order: 3 at 90.00 is 270.00, worked out by the line. */
export const HOURS = {
  table: `${NS}entity.custom_work_order_hours`,
  parent: `${NS}relation.custom_work_order_hours_parent`,
} as const;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const hoursTable = () => [
  // An amount a line works out reads a currency nobody changes afterwards.
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: b.order,
    value: { kind: 'createOnly', fieldId: f('work_order_currency') },
  },
  {
    kind: 'addLineTable',
    entity: b.order,
    label: 'Hours',
    fields: [
      { label: 'Work', type: 'text' },
      { label: 'Worked', type: 'decimal', scale: 2 },
      { label: 'Rate', ...money },
      { label: 'Amount', ...money },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: HOURS.table,
    value: {
      kind: 'derived',
      fieldId: f('work_order_hours_amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: f('work_order_hours_worked') },
        right: { kind: 'field', fieldId: f('work_order_hours_rate') },
      },
    },
  },
];

export const bill = (
  label: string,
  table: string,
  words: string,
  kind = 'invoice',
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: b.order,
  target: {
    kind: 'bill',
    document: `${NS}entity.custom_${kind}`,
    counterparty: b.orderClient,
    currency: { fieldId: f('work_order_currency') },
    lines: {
      kind: 'relation',
      relation: `${NS}relation.custom_work_order_${table}_parent`,
      amount: f(`work_order_${table}_amount`),
      copy: [
        {
          from: f(`work_order_${table}_${words}`),
          to: f(`${kind}_lines_item`),
        },
      ],
    },
    earned: { kind: 'pressDay' },
  },
});

/** The request a work order raises, twice: from its hours and its costs. */
export const REQUEST = {
  entity: `${NS}entity.custom_supply_request`,
  lines: `${NS}entity.custom_supply_request_lines`,
  backLink: `${NS}relation.custom_supply_request_work_order`,
} as const;
const requestTypes = () => [
  {
    kind: 'addRecordType',
    label: 'Supply request',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: REQUEST.entity,
    label: 'Work order',
    target: b.order,
    required: false,
  },
  {
    kind: 'addLineTable',
    entity: REQUEST.entity,
    label: 'Lines',
    fields: [{ label: 'What', type: 'text' }],
  },
];
export const raiseRequest = (
  label: string,
  table: 'hours' | 'costs',
  words: string,
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: b.order,
  target: {
    kind: 'create',
    entity: REQUEST.entity,
    backLink: REQUEST.backLink,
    header: [{ from: f('work_order_name'), to: f('supply_request_name') }],
    lines: {
      from: `${NS}relation.custom_work_order_${table}_parent`,
      to: `${NS}relation.custom_supply_request_lines_parent`,
      map: [
        {
          from: f(`work_order_${table}_${words}`),
          to: f('supply_request_lines_what'),
        },
      ],
    },
    repeat: 'once',
  },
});

/** A second type of invoice, the first one's design under another name. */
const finalInvoice = () =>
  JSON.parse(
    JSON.stringify(
      docgenBillTypes().patches.filter(
        (patch) =>
          (patch as { entity?: string }).entity === b.invoice ||
          (patch as { label?: string }).label === 'Invoice',
      ),
    )
      .replaceAll('custom_invoice', 'custom_final_invoice')
      .replaceAll('"Invoice"', '"Final invoice"')
      .replaceAll('"FN"', '"FF"'),
  ) as Record<string, unknown>[];

export const LINKED = {
  project: `${NS}entity.custom_project`,
  phase: `${NS}entity.custom_phase`,
  phaseProject: `${NS}relation.custom_phase_project`,
  job: `${NS}entity.custom_job`,
  jobPhase: `${NS}relation.custom_job_phase`,
  jobProject: `${NS}relation.custom_job_project`,
  approved: `${NS}state.custom_phase_approved`,
  operation: `${NS}operation.custom_project_job_generate`,
} as const;
/** A project, its phases with tasks, and the job made for a phase. */
export const linkedTypes = () => [
  {
    kind: 'addRecordType',
    label: 'Project',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Site', type: 'text' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Phase',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Scope', type: 'text' },
    ],
  },
  {
    kind: 'addLink',
    entity: LINKED.phase,
    label: 'Project',
    target: LINKED.project,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: LINKED.phase,
    initial: 'Planned',
    states: [{ label: 'Planned' }, { label: 'Approved' }, { label: 'Dropped' }],
    transitions: [
      { label: 'Approve', from: 'Planned', to: 'Approved' },
      { label: 'Drop', from: 'Approved', to: 'Dropped' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: LINKED.phase,
    label: 'Tasks',
    fields: [{ label: 'What', type: 'text' }],
  },
  {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Site', type: 'text' },
    ],
  },
  {
    kind: 'addLink',
    entity: LINKED.job,
    label: 'Phase',
    target: LINKED.phase,
    required: false,
  },
  {
    kind: 'addLink',
    entity: LINKED.job,
    label: 'Project',
    target: LINKED.project,
    required: false,
  },
  {
    kind: 'addLineTable',
    entity: LINKED.job,
    label: 'Steps',
    fields: [{ label: 'What', type: 'text' }],
  },
];
/** "Make jobs" on a project: one for each approved phase that has none. */
export const makeJobs = (
  target: Record<string, unknown> = {},
  more: Record<string, unknown> = {},
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make jobs',
  source: LINKED.project,
  target: {
    kind: 'create',
    entity: LINKED.job,
    backLink: LINKED.jobPhase,
    header: [
      { from: f('phase_name'), to: f('job_name') },
      { from: f('project_site'), to: f('job_site') },
      { from: LINKED.phaseProject, to: LINKED.jobProject },
    ],
    perLinked: { link: LINKED.phaseProject, states: [LINKED.approved] },
    repeat: 'once',
    ...target,
  },
  ...more,
});
/** The button on a phase itself, which copies its tasks. */
export const makeJob = (): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make job',
  source: LINKED.phase,
  target: {
    kind: 'create',
    entity: LINKED.job,
    backLink: LINKED.jobPhase,
    header: [{ from: f('phase_name'), to: f('job_name') }],
    lines: {
      from: `${NS}relation.custom_phase_lines_parent`,
      to: `${NS}relation.custom_job_lines_parent`,
      map: [{ from: f('phase_lines_what'), to: f('job_lines_what') }],
    },
    repeat: 'once',
  },
});

/** The IDs in the order the buttons are added: the second carries its table. */
export const PRESS = {
  hours: 'custom_work_order_invoice_generate',
  costs: COSTS.press,
  finalHours: 'custom_work_order_final_invoice_generate',
  requestHours: 'custom_work_order_supply_request_generate',
  requestCosts:
    'custom_work_order_supply_request_from_work_order_costs_generate',
} as const;

/** Everything `many-makers.test.ts` presses, in the order it is designed. */
export const manyMakersDesign = (): Record<string, unknown>[] => [
  {
    kind: 'changeSet',
    patches: [
      ...docgenBillTypes().patches,
      ...finalInvoice(),
      ...[b.invoice, `${NS}entity.custom_final_invoice`].map((entity) => ({
        kind: 'declareOpenItemPosting',
        entity,
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
      })),
    ],
  },
  { kind: 'changeSet', patches: [...hoursTable(), costsTable()] },
  { kind: 'changeSet', patches: requestTypes() },
  bill('Bill hours', 'hours', 'work'),
  bill('Bill costs', 'costs', 'what'),
  // A design from before a line's second button was refused.
  bill('Bill hours at the end', 'hours', 'work', 'final_invoice'),
  raiseRequest('Request help', 'hours', 'work'),
  raiseRequest('Request goods', 'costs', 'what'),
];

type Json = Record<string, unknown>;
/** The design as the service records it, each change against the last. */
export function designed(
  members: readonly Json[],
  from: Json = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json,
): Json {
  let authored = from;
  for (const member of members) {
    const outcome = customization.applyCustomizationPatches(authored, [
      customization.preparePatchForRecording(
        customization.CustomizationPatchSchema.parse(member),
        authored as never,
      ),
    ]);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    authored = outcome.authored as Json;
  }
  return authored;
}
