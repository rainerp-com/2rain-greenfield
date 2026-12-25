/**
 * BATCH-270: the pieces of this batch on one application. Machines hide their
 * purchase price from the role "Technician", which sees only its own jobs and
 * deals; jobs and visits are numbered; a deal stops at its customer's credit
 * limit; machines and customers list their changes. Test words only:
 * no runtime code knows them.
 */
import {
  entity,
  field,
  hide,
  installed,
  JOB,
  MACHINE,
  ownJobs,
  PRICE,
  relation,
  VISIT,
} from './role-reads-fixture.js';

export const DEAL = 'custom_deals';
export const PHASE = `${DEAL}_lines`;
export const RULE = 'custom_supply_rules';
export const RATING = field('custom_party_rating');
export const SUPPLY = relation('custom_party_supply_rule');
export const JOB_NUMBER = field(`${JOB}_job_number`);
export const VISIT_NUMBER = field(`${VISIT}_visit_number`);
export const WHY = field(`${DEAL}_why`);

const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const type = (label: string, more: object = {}, fields: object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
  ...more,
});
const numbered = (on: string, label: string, prefix: string) => ({
  kind: 'declareNumbering',
  entity: entity(on),
  label,
  prefix,
  start: '0101',
  earlier: 'inOrder',
});
const shows = (on: string) => ({
  kind: 'declareChangeHistory',
  entity: entity(on),
  show: true,
});

export const joinedChanges: readonly unknown[] = [
  {
    kind: 'changeSet',
    patches: [
      type('Supply rules', { companyOwnership: 'tenantShared' }),
      {
        kind: 'addField',
        entity: entity('party'),
        field: { label: 'Rating', type: 'text' },
      },
      type('Deals', {}, [{ label: 'Why', type: 'text' }]),
    ],
  },
  {
    kind: 'changeSet',
    patches: [
      link('party', 'Supply rule', RULE),
      link(DEAL, 'Seller', 'party'),
      link(DEAL, 'Customer', 'party'),
      {
        kind: 'addLineTable',
        entity: entity(DEAL),
        label: 'Phases',
        fields: [
          { label: 'Phase', type: 'text', required: true },
          {
            label: 'Price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(DEAL),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Agreed' }],
        transitions: [
          { label: 'Agree', from: 'Open', to: 'Agreed' },
          { label: 'Agree anyway', from: 'Open', to: 'Agreed' },
        ],
      },
    ],
  },
  {
    kind: 'guardMove',
    entity: entity(DEAL),
    action: 'Agree',
    requires: {
      kind: 'creditLimit',
      customer: relation(`${DEAL}_customer`),
      limit: field('party_credit_limit'),
      amount: {
        field: field(`${PHASE}_price`),
        lines: relation(`${PHASE}_parent`),
      },
      agreed: ['Agreed'],
      letThrough: { action: 'Agree anyway', reason: WHY },
    },
  },
  numbered(JOB, 'Job number', 'J'),
  numbered(VISIT, 'Visit number', 'VI'),
  shows(MACHINE),
  shows('party'),
  hide(MACHINE, PRICE),
  hide(VISIT, VISIT_NUMBER),
  hide('party', RATING),
  ownJobs,
  { ...hide(DEAL), ownBy: relation(`${DEAL}_seller`) },
];

type Row = Record<string, unknown>;
/** Design data no change kind writes yet: a link of a saved record changes. */
const setsSupplyRule = (authored: Row): Row => {
  const operations = authored.operations as Row[];
  const update = operations.find(
    (one) => one.operationId === 'northstar.app:operation.party_update',
  )!;
  return {
    ...authored,
    operations: [
      ...operations,
      {
        ...update,
        operationId: 'northstar.app:operation.party_set_supply_rule',
        label: 'Set the supply rule',
        confirmation: 'humanRequired',
        effect: {
          ...(update.effect as Row),
          kind: 'setRelationEffect',
          relationId: SUPPLY,
        },
      },
    ],
  };
};
export const joinedRelease = () => installed(setsSupplyRule, joinedChanges);
