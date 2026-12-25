/**
 * CREDIT-LIMIT-2: projects agreed in phases and billed in shares, for a
 * customer type and a limit of the company's own, with a second action into
 * the agreed stage. Projects are a test case only (rule 17).
 */
import {
  CLIENT,
  NS,
  PARENT,
  PROJECT,
  shares,
  types,
} from './billed-shares-fixture.js';
import { DOCGEN_BILL } from './docgen-fixture.js';

const f = DOCGEN_BILL.field;
export const LINE = f('client_credit_line');
export const WHY = f('project_why');

export const OFFER = `${NS}entity.custom_offer`;
export const SMALL = `${NS}entity.custom_small_job`;

/** Everything but the rule. */
export const creditProjects = [
  types(),
  shares(),
  {
    kind: 'addField',
    entity: `${NS}entity.custom_client`,
    field: {
      label: 'Credit line',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  },
  {
    kind: 'addField',
    entity: PROJECT,
    field: { label: 'Why', type: 'text' },
  },
  {
    kind: 'extendLifecycle',
    entity: PROJECT,
    states: [{ label: 'Agreed' }, { label: 'Cancelled' }],
    transitions: [
      { label: 'Agree', from: 'Open', to: 'Agreed' },
      { label: 'Agree over the limit', from: 'Open', to: 'Agreed' },
      { label: 'Back', from: 'Agreed', to: 'Open' },
      { label: 'Cancel', from: 'Agreed', to: 'Cancelled', cancels: true },
    ],
    editableIn: ['Agreed'],
  },
  // Accepting an offer agrees its project, as a step of its own action.
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Offer',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: OFFER,
        label: 'Project',
        target: PROJECT,
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: OFFER,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Accepted' }, { label: 'Waved' }],
        transitions: [
          { label: 'Accept', from: 'Open', to: 'Accepted' },
          { label: 'Wave', from: 'Open', to: 'Waved' },
        ],
      },
    ],
  },
  {
    kind: 'addLinkedStep',
    entity: OFFER,
    action: 'Accept',
    link: `${NS}relation.custom_offer_project`,
    operation: `${NS}operation.custom_project_action_agree`,
  },
  {
    kind: 'addLinkedStep',
    entity: OFFER,
    action: 'Wave',
    link: `${NS}relation.custom_offer_project`,
    operation: `${NS}operation.custom_project_action_agree_over_the_limit`,
  },
  // A second type with an amount of its own, for the same customers.
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Small job',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          {
            label: 'Price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        ],
      },
      {
        kind: 'addLink',
        entity: SMALL,
        label: 'Client',
        target: `${NS}entity.custom_client`,
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: SMALL,
        initial: 'Asked',
        states: [{ label: 'Asked' }, { label: 'Taken on' }],
        transitions: [{ label: 'Take on', from: 'Asked', to: 'Taken on' }],
      },
    ],
  },
];
/** The same limit for the second type. */
export const smallRule = {
  kind: 'guardMove',
  entity: SMALL,
  action: 'Take on',
  requires: {
    kind: 'creditLimit',
    customer: `${NS}relation.custom_small_job_client`,
    limit: LINE,
    amount: { field: `${NS}field.custom_small_job_price` },
    agreed: ['Taken on'],
  },
};
export const projectRule = (more: object = {}) => ({
  kind: 'guardMove',
  entity: PROJECT,
  action: 'Agree',
  requires: {
    kind: 'creditLimit',
    customer: CLIENT,
    limit: LINE,
    amount: { field: f('project_lines_agreed'), lines: PARENT },
    agreed: ['Agreed'],
    letThrough: { action: 'Agree over the limit', reason: WHY },
    ...more,
  },
});

export const VISIT = `${NS}entity.custom_visit`;
/** A rate agreed with a customer (EXT-FIELDS-1): it, and what is worked out
 * from it, is told only to who may read the price lists. */
export const VISIT_RATE = `${NS}field.custom_party_visit_rate`;
export const creditVisits = [
  {
    kind: 'addField',
    entity: `${NS}entity.party`,
    field: {
      label: 'Visit rate',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  },
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          {
            label: 'Price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        ],
      },
      {
        kind: 'addLink',
        entity: VISIT,
        label: 'Account',
        target: `${NS}entity.party`,
        required: true,
      },
      {
        kind: 'declareLifecycle',
        entity: VISIT,
        initial: 'Asked',
        states: [{ label: 'Asked' }, { label: 'Booked' }],
        transitions: [{ label: 'Book', from: 'Asked', to: 'Booked' }],
      },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: VISIT,
    value: {
      kind: 'derived',
      fieldId: `${NS}field.custom_visit_price`,
      expression: {
        kind: 'path',
        relationIds: [`${NS}relation.custom_visit_account`],
        fieldId: VISIT_RATE,
      },
    },
  },
  {
    kind: 'guardMove',
    entity: VISIT,
    action: 'Book',
    requires: {
      kind: 'creditLimit',
      customer: `${NS}relation.custom_visit_account`,
      limit: `${NS}field.party_credit_limit`,
      amount: { field: `${NS}field.custom_visit_price` },
      agreed: ['Booked'],
    },
  },
];

export const GIVE_SMALL = 'custom_small_job_set_client';
type Row = Record<string, unknown>;
/** LINK-SET-LATER: an operation that gives a small job to another customer.
 * No form writes one yet, so it is put on the design by hand. */
export function withGivenSmallJobs(authored: Row): void {
  const operations = authored.operations as Row[];
  const update = {
    ...operations.find(
      (one) => one.operationId === `${NS}operation.custom_small_job_update`,
    )!,
  };
  delete update.precondition;
  const { entity, schemaVersion } = update.effect as Row;
  operations.push({
    ...update,
    operationId: `${NS}operation.${GIVE_SMALL}`,
    confirmation: 'humanRequired',
    effect: {
      entity,
      kind: 'setRelationEffect',
      relationId: `${NS}relation.custom_small_job_client`,
      schemaVersion,
    },
  });
}
