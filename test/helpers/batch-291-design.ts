/**
 * BATCH-291: one company of its own types that uses what the batch joins. It
 * sells in "Client orders", buys in "Orders" and gets goods in "Arrivals", each
 * a record type it made itself. At six in the morning a clock starts its own
 * workflow for every order that is still a draft, and it writes down what that
 * order comes to; the order waits for the yard and, above 20.00, for the books.
 * No code names one of these types. No database is needed here.
 */
import { randomUUID } from 'node:crypto';

import { hireRelease } from './company-rule-fixture.js';
import { withEnough } from './enough.js';
import {
  changed,
  entity,
  field,
  ns,
  ORDER,
  relation,
} from './part-for-record-designs.js';
import { COMPANY, J } from './workflow-clock-designs.js';
import { flowRelease, type FlowMade } from './workflow-flow-world.js';

const v6 = { schemaVersion: 'v6' } as const;
export const YARD = 'yard';
export const BOOKS = 'books';
export const OPEN = `${ns}operation.${ORDER}_action_open`;
export const TOTAL = field(`${ORDER}_total`);
const may = (local: string) => `${ns}permission.${local}`;
const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: [
      may(`${ORDER}_action_open`),
      may(`${ORDER}_approve_open`),
      may(`${ORDER}_read`),
      may(`${ORDER}_lines_read`),
      may('legal_entity_read'),
    ].sort(),
  },
});
const DRAFTS = `${ns}list_view.custom_${ORDER}_list_still_a_draft`;
const CHANGES: readonly unknown[] = [
  // A place names its cost place, by a link that sounds like "lies in".
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Cost places',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: entity('location'),
        label: 'Parent',
        target: entity('custom_cost_places'),
      },
    ],
  },
  {
    kind: 'saveListView',
    surface: `${ns}surface.${ORDER}_list`,
    label: 'Still a draft',
    columns: [`${ns}list_column.${ORDER}_list_name`],
    sort: [],
    filters: [
      {
        field: `${ns}derived_state_field.machine.${ORDER}`,
        value: 'Draft',
      },
    ],
  },
  {
    kind: 'addDerivedValue',
    ...v6,
    entity: entity(ORDER),
    value: { kind: 'createOnly', fieldId: field(`${ORDER}_currency`) },
  },
  {
    kind: 'addDerivedValue',
    ...v6,
    entity: entity(ORDER),
    value: {
      kind: 'total',
      label: 'Total',
      relationId: relation(`${ORDER}_lines_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${ORDER}_lines_amount`),
    },
  },
  { kind: 'requireApproval', entity: entity(ORDER), action: 'Open' },
  role(YARD, 'Yard'),
  role(BOOKS, 'Books'),
  {
    kind: 'requireApproval',
    entity: entity(ORDER),
    action: 'Open',
    inOrder: {
      steps: [
        { approver: { kind: 'role', roleKey: YARD } },
        {
          approver: { kind: 'role', roleKey: BOOKS },
          when: {
            kind: 'comparison',
            ...v6,
            operator: 'greaterThan',
            left: { kind: 'field', ...v6, fieldId: TOTAL, select: 'value' },
            right: {
              kind: 'literal',
              ...v6,
              scalar: {
                kind: 'decimal',
                value: '20',
                precision: 38,
                scale: 18,
                currency: 'CAD',
                unit: null,
              },
            },
          },
        },
      ],
    },
  },
];

/** The company's design, on the application as it ships. */
export function oneCompany(more: readonly unknown[] = []) {
  const authored = CHANGES.reduce<Record<string, unknown>>(
    changed,
    withEnough(flowRelease(more).authored),
  );
  return { authored, compiled: hireRelease(authored) };
}

const TALLY = `${ns}operation.custom_tally_create`;
const READ = `${ns}query.${ORDER}_get`;
const COMPANY_OF = `${ns}parameter.${ORDER}_get_legal_entity_scope`;
const [NAME, DAY, FOUND] = ['name', 'counted_for', 'found'].map((one) =>
  field(`custom_tally_${one}`),
) as [string, string, string];
/** For each order that is still a draft, once: what it comes to. */
export function countDrafts(): FlowMade {
  const [eventId, order] = [randomUUID(), randomUUID()];
  const day = '2027-01-04';
  return {
    workflowId: 'count-drafts',
    trigger: {
      kind: 'clock',
      triggerVersion: 'v1',
      each: { recordTypeId: entity(ORDER), viewId: DRAFTS, again: 'once' },
    },
    grants: {
      operations: [TALLY],
      queries: [`${ns}query.${ORDER}_list`, READ],
    },
    body: `
      const order = sdk.query(${J(READ)}, { recordId: event.recordId, ${J(COMPANY_OF)}: event.legalEntityId }).records[0]!;
      sdk.operation(${J(TALLY)}, { recordId: event.eventId, legalEntityId: event.legalEntityId,
        values: { ${J(NAME)}: event.recordId, ${J(DAY)}: event.day, ${J(FOUND)}: String(order.values[${J(TOTAL)}]) } });
    `,
    fixtures: [
      {
        event: {
          type: 'clock',
          eventId,
          clockId: randomUUID(),
          day,
          dueAt: '2027-01-04T13:00:00.000Z',
          late: 'false',
          recordTypeId: entity(ORDER),
          recordId: order,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: READ,
              input: { recordId: order, [COMPANY_OF]: COMPANY },
            },
            result: {
              outcome: 'exact',
              records: [{ recordId: order, values: { [TOTAL]: '28.00' } }],
            },
          },
          {
            call: {
              kind: 'operation',
              id: TALLY,
              input: {
                recordId: eventId,
                legalEntityId: COMPANY,
                values: { [NAME]: order, [DAY]: day, [FOUND]: '28.00' },
              },
            },
            result: { outcome: 'succeeded', readBack: null },
          },
        ],
      },
    ],
  };
}
