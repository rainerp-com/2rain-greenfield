/**
 * SMALL-GAPS-275: two trades whose records name a customer twice. A workshop:
 * a Job names a Customer and a Machine, and the Machine names its Customer; an
 * Estimate makes a Job by a button. A hire firm: a Rental names a Customer and
 * a Contract, and the Contract names its Customer. Test words only (rule 17).
 */
import { N, entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const MACHINE = 'custom_machines';
export const JOB = 'custom_jobs';
export const ESTIMATE = 'custom_estimates';
export const CONTRACT = 'custom_contracts';
export const RENTAL = 'custom_rentals';
const name = { label: 'Name', type: 'text', required: true };
const text = (label: string) => ({ label, type: 'text' });

const stages = (
  type: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string])[],
): Json => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: states[0],
  // No stage carries a mark: nothing here reads a meaning into one (Rule J).
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** The link in between, what that one names, and what the record names. */
export const pair = (type: string, through: string, over: string) => ({
  link: relation(`${type}_${over}`),
  theirs: relation(`${through}_customer`),
  own: relation(`${type}_customer`),
});
export const guard = (type: string, action: string, requires: object) => ({
  kind: 'guardMove',
  entity: entity(type),
  action,
  requires,
});

export const WORKSHOP: Step = {
  name: 'Machines, estimates and jobs',
  draft: () =>
    set([
      recordType('Machines', [name]),
      link(entity(MACHINE), 'Customer', entity('party'), false),
      stages(
        MACHINE,
        ['In use', 'Scrapped'],
        [['Scrap', 'In use', 'Scrapped']],
      ),
      recordType('Estimates', [name]),
      link(entity(ESTIMATE), 'Customer', entity('party'), false),
      link(entity(ESTIMATE), 'Machine', entity(MACHINE), false),
      recordType('Jobs', [name, text('Notes')]),
      link(entity(JOB), 'Customer', entity('party'), false),
      link(entity(JOB), 'Machine', entity(MACHINE), false),
      link(entity(JOB), 'Estimate', entity(ESTIMATE), false),
      stages(
        JOB,
        ['Draft', 'Agreed', 'Closed'],
        [
          ['Agree', 'Draft', 'Agreed'],
          ['Back to draft', 'Agreed', 'Draft'],
          ['Close', 'Agreed', 'Closed'],
        ],
      ),
    ]),
};
export const MAKE_JOB: Step = {
  name: 'An estimate makes a job',
  draft: () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make job',
    source: entity(ESTIMATE),
    target: {
      kind: 'create',
      entity: entity(JOB),
      backLink: relation(`${JOB}_estimate`),
      header: [
        { from: field(`${ESTIMATE}_name`), to: field(`${JOB}_name`) },
        ...['customer', 'machine'].map((one) => ({
          from: relation(`${ESTIMATE}_${one}`),
          to: relation(`${JOB}_${one}`),
        })),
      ],
      repeat: 'eachPress',
    },
  }),
};
export const HIRE: Step = {
  name: 'Contracts and rentals',
  draft: () =>
    set([
      recordType('Contracts', [name]),
      link(entity(CONTRACT), 'Customer', entity('party')),
      recordType('Rentals', [name, text('Notes')]),
      link(entity(RENTAL), 'Customer', entity('party')),
      link(entity(RENTAL), 'Contract', entity(CONTRACT), false),
      stages(
        RENTAL,
        ['Quote', 'Agreed'],
        [
          ['Agree', 'Quote', 'Agreed'],
          ['Back to quote', 'Agreed', 'Quote'],
        ],
      ),
    ]),
};
export const THEIRS: Step = {
  name: 'A job is for the customer of its machine, at every save',
  draft: () =>
    guard(JOB, 'Agree', {
      kind: 'linksAgree',
      ...pair(JOB, MACHINE, 'machine'),
      saves: true,
    }),
};
/** The hire firm asks only when it agrees: a quote may still differ. */
export const CONTRACT_THEIRS: Step = {
  name: 'A rental is for the customer of its contract, when it is agreed',
  draft: () =>
    guard(RENTAL, 'Agree', {
      kind: 'linksAgree',
      ...pair(RENTAL, CONTRACT, 'contract'),
    }),
};
/** The hire firm asks whether the contract is still there, the workshop whether
 * its customer still has an active Customer role. */
export const STILL_THERE: readonly Step[] = [
  {
    name: 'A contract may be archived while old rentals name it',
    draft: () => ({
      kind: 'declareKeptLinks',
      entity: entity(CONTRACT),
      links: [relation(`${RENTAL}_contract`)],
    }),
  },
  {
    name: 'The contract of a rental is still there',
    draft: () =>
      guard(RENTAL, 'Agree', {
        kind: 'linkedActive',
        link: relation(`${RENTAL}_contract`),
      }),
  },
  {
    name: 'The customer of a job is still active',
    draft: () =>
      guard(JOB, 'Agree', {
        kind: 'linkedActive',
        link: relation(`${JOB}_customer`),
        line: {
          lines: relation('party_role_party'),
          answers: [
            { field: field('party_role_kind'), answer: 'Customer' },
            { field: field('party_role_status'), answer: 'Active' },
          ],
        },
      }),
  },
];
