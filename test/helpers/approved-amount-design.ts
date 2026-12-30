/**
 * APPROVED-AMOUNT-1: one company with estimates (an amount that is typed) and
 * visits (a fee worked out as hours by a rate they link to), both approved by
 * amount: above 500.00 a lead, above 999.99 the owner too. A visit can also be
 * done by its trip, whose own action moves it. The whole design is compiled once
 * and installed as one release, so the world stands in about two minutes.
 *
 * Disclosed fixture setup: as approve-by-amount-world.ts: staff accounts are
 * rows; people get their roles by the owner's signed decision.
 */
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  BILLABLE,
  billableTypes,
  collectBillable,
} from './billable-fixture.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { changed } from './part-for-record-designs.js';

/** Written here: the unit test reads this file and stands up no database. */
const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.${local}`;
export const field = (local: string) => `${NS}:field.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
export const EST = 'custom_estimate';
export const VISIT = 'custom_visit';
export const TRIP = 'custom_trip';
export const ORDER = 'custom_order';
export const PO = 'purchase_order';
export const RATE = 'custom_rate';
export const KEPT = 'MODULE_APPROVED_AMOUNT_KEPT';
const lead = { kind: 'role', roleKey: 'lead' };
const steps = [
  { above: '500.00', approver: lead },
  { above: '999.99', approver: { kind: 'owner' } },
];
/** Draft, Approved, Sent; Reopen leads back from Approved only. */
const lifecycle = (of: string) => ({
  kind: 'declareLifecycle',
  entity: entity(of),
  initial: 'Draft',
  states: ['Draft', 'Approved', 'Sent'].map((label) => ({ label })),
  transitions: [
    { label: 'Approve', from: 'Draft', to: 'Approved' },
    { label: 'Reopen', from: 'Approved', to: 'Draft' },
    { label: 'Send', from: 'Approved', to: 'Sent' },
  ],
});
const sendAt = (of: string, asks: string) => ({
  kind: 'extendLifecycle',
  entity: entity(of),
  states: [],
  transitions: [
    { label: 'Send at', from: 'Approved', to: 'Sent', asks: [field(asks)] },
  ],
});
const recordType = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(target),
});
const approval = (of: string, amount?: string) => ({
  kind: 'requireApproval',
  entity: entity(of),
  action: 'Approve',
  ...(amount ? { amount: { fieldId: field(amount) }, steps } : {}),
});
const may = (local: string) => `${NS}:permission.${local}`;

/** Applied in order, each as one change. */
export const design: readonly (readonly object[])[] = [
  [
    recordType('Estimate', [
      { label: 'Amount', ...cad },
      { label: 'Words', type: 'text' },
    ]),
    recordType('Rate', [{ label: 'Per hour', ...cad }]),
    recordType('Visit', [
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Fee', ...cad },
      { label: 'Words', type: 'text' },
    ]),
    recordType('Trip', []),
    recordType('Order', [{ label: 'Price', ...cad }]),
    link(VISIT, 'Rate', RATE),
    link(TRIP, 'Visit', VISIT),
    link(ORDER, 'Estimate', EST),
    link(ORDER, 'Purchase', PO),
  ],
  [
    lifecycle(EST),
    lifecycle(VISIT),
    {
      ...lifecycle(TRIP),
      states: ['Draft', 'Sent'].map((label) => ({ label })),
      transitions: [{ label: 'Finish', from: 'Draft', to: 'Sent' }],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(VISIT),
      value: {
        kind: 'derived',
        fieldId: field(`${VISIT}_fee`),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: field(`${VISIT}_hours`) },
          right: {
            kind: 'path',
            relationIds: [relation(`${VISIT}_rate`)],
            fieldId: field(`${RATE}_per_hour`),
          },
        },
      },
    },
  ],
  [
    sendAt(EST, `${EST}_amount`),
    sendAt(VISIT, `${VISIT}_hours`),
    {
      kind: 'addLinkedStep',
      entity: entity(TRIP),
      action: 'Finish',
      link: relation(`${TRIP}_visit`),
      operation: `${NS}:operation.${VISIT}_action_send`,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make order',
      source: entity(EST),
      target: {
        kind: 'create',
        entity: entity(ORDER),
        backLink: relation(`${ORDER}_estimate`),
        header: [
          { from: field(`${EST}_name`), to: field(`${ORDER}_name`) },
          { from: field(`${EST}_amount`), to: field(`${ORDER}_price`) },
        ],
        repeat: 'once',
      },
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make delivery',
      source: entity(PO),
      target: {
        kind: 'create',
        entity: entity(ORDER),
        backLink: relation(`${ORDER}_purchase`),
        header: [
          {
            from: field(`${PO}_supplier_reference`),
            to: field(`${ORDER}_name`),
          },
        ],
        repeat: 'eachPress',
      },
    },
    approval(EST),
    approval(VISIT),
    { kind: 'requireApproval', entity: entity(PO), action: 'Release order' },
  ],
  [
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'lead',
        label: 'Lead',
        applicationPermissions: [
          ...[EST, VISIT].flatMap((of) => [
            may(`${of}_approve_approve`),
            may(`${of}_read`),
          ]),
          may('purchase_order_approve_release_order'),
          may('purchase_order_read'),
          may('purchase_order_line_read'),
          may(`${RATE}_read`),
          may('legal_entity_read'),
        ],
      },
    },
  ],
  [
    approval(EST, `${EST}_amount`),
    approval(VISIT, `${VISIT}_fee`),
    {
      kind: 'requireApproval',
      entity: entity(PO),
      action: 'Release order',
      amount: { currencyCode: 'CAD' },
      steps,
    },
  ],
];

/** Time entries and jobs with lines, approved by amount and billed on invoices:
 * a time entry by Collect, the lines of a job by a bill button. */
export const JOB = 'custom_job';
export const TIME = 'custom_time_entry';
export const LINE = `${JOB}_lines`;
export const billing: readonly (readonly object[])[] = [
  ...billableTypes().map(({ patches }) => patches),
  [
    {
      kind: 'addField',
      entity: BILLABLE.time,
      field: { label: 'Fee', type: 'decimal', scale: 2 },
    },
    recordType('Job', [{ label: 'Currency', type: 'currency' }]),
    link(JOB, 'Client', 'custom_client'),
  ],
  [
    lifecycle(JOB),
    {
      kind: 'addLineTable',
      entity: entity(JOB),
      label: 'Lines',
      fields: [
        { label: 'Item', type: 'text' },
        { label: 'Price', ...cad, required: true },
      ],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: BILLABLE.time,
      value: {
        kind: 'derived',
        fieldId: BILLABLE.field('time_entry_fee'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: BILLABLE.field('time_entry_hours') },
          right: { kind: 'field', fieldId: BILLABLE.field('time_entry_rate') },
        },
      },
    },
  ],
  [
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(JOB),
      value: {
        kind: 'total',
        label: 'Total',
        relationId: relation(`${LINE}_parent`),
        operator: 'sum',
        aggregandFieldId: field(`${LINE}_price`),
      },
    },
    collectBillable(),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Bill lines',
      source: entity(JOB),
      target: {
        kind: 'bill',
        document: BILLABLE.invoice,
        counterparty: relation(`${JOB}_client`),
        currency: { code: 'CAD' },
        lines: {
          kind: 'relation',
          relation: relation(`${LINE}_parent`),
          amount: field(`${LINE}_price`),
          role: { roleId: 'northstar.ledger:role.revenue' },
        },
        earned: { kind: 'pressDay' },
      },
    },
    approval(JOB),
    approval(TIME),
  ],
  [
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'lead',
        label: 'Lead',
        applicationPermissions: [
          ...[JOB, TIME].flatMap((of) => [
            may(`${of}_approve_approve`),
            may(`${of}_read`),
          ]),
          may(`${LINE}_read`),
          may('legal_entity_read'),
        ],
      },
    },
  ],
  [approval(JOB, `${JOB}_total`), approval(TIME, `${TIME}_fee`)],
];

/** What a change says of the order only the frozen design has. */
const ofOldOrder = (change: object) =>
  /purchase_order[_"]|_purchase"/u.test(JSON.stringify(change));
const hasOldOrder = () =>
  (firstPartyAuthored as { entities: { entityId: string }[] }).entities.some(
    ({ entityId }) => entityId === entity(PO),
  );
/** A role keeps its other rights. */
const withoutOldRights = (change: object): object => {
  const { role } = change as {
    role?: { applicationPermissions: readonly string[] };
  };
  return role
    ? {
        ...change,
        role: {
          ...role,
          applicationPermissions: role.applicationPermissions.filter(
            (right) => !right.includes(`.${PO}`),
          ),
        },
      }
    : change;
};

/** A design applied to the shipped application, as the one release installed. */
export function approvedAmountRelease(asked = design) {
  const changes = hasOldOrder()
    ? asked
    : asked.map((patches) =>
        patches.map(withoutOldRights).filter((change) => !ofOldOrder(change)),
      );
  const authored = changes.reduce<Record<string, unknown>>(
    (now, patches) =>
      changed(
        now,
        patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
      ),
    firstPartyAuthored as Record<string, unknown>,
  );
  authored.package = (firstPartyAuthored as Record<string, unknown>).package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}
