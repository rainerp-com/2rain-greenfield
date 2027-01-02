/**
 * CARD-1: a record type of a company whose records go into the books when they are booked,
 * and can be turned back: the papers of a purchase that post by themselves. No line of the
 * program knows such a type. Names and amounts are invented.
 */
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import type { CardWorld } from './card-lines-world.js';
import { NS, type Json } from './monthly-books-world.js';

export const role = (name: string) => `northstar.ledger:role.${name}`;

/** A type whose records post their amount when they are booked, and turn it back. */
export const posting = (label: string, type: string, owed: string): Json[] => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Bought on', type: 'date', required: true },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
        required: true,
      },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${type}`,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Booked' }],
    transitions: [
      { label: 'Book', from: 'Open', to: 'Booked' },
      { label: 'Turn back', from: 'Booked', to: 'Open' },
    ],
  },
  {
    kind: 'addPostingRule',
    switchedOn: true,
    schemaVersion: 'v6',
    entity: `${NS}:entity.${type}`,
    postStep: `${NS}:transition.${type}_book`,
    reverseStep: `${NS}:transition.${type}_turn_back`,
    dateField: `${NS}:field.${type}_bought_on`,
    currencyField: `${NS}:field.${type}_currency`,
    legs: (
      [
        ['cost', 'debit', 'expense'],
        ['owed', 'credit', owed],
      ] as const
    ).map(([legId, side, kind]) => ({
      legId,
      side,
      roleId: role(kind),
      scope: 'header',
      amount: { kind: 'field', fieldId: `${NS}:field.${type}_amount` },
    })),
  },
];
/** Which account a kind of the company's own rules posts on. */
export async function bindAccounts(
  w: CardWorld,
  all: readonly (readonly [kind: string, code: string])[],
) {
  for (const [kind, code] of all)
    await w.asOwner(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
               SELECT p.tenant_id,p.environment_id,$1,$2,$3 FROM platform.active_release_pointers p WHERE p.release_id=$4`,
      [COMPANY, role(kind), w.accounts.get(`${COMPANY} ${code}`), w.releaseId],
    );
}
/** Makes records of such types, and moves them. */
export function postingPapers(w: CardWorld, on: string) {
  const revisions = new Map<string, number>();
  const step = async (type: string, id: string, does: string) => {
    await w.g.done(`${type}_action_${does}`, {
      recordId: id,
      expectedRevision: revisions.get(id)!,
    });
    revisions.set(id, revisions.get(id)! + 1);
  };
  /** A record that posts, booked; its entry has the number that is told. */
  const paper = async (
    type: string,
    name: string,
    amount: string,
    book = true,
  ) => {
    const recordId = randomUUID();
    await w.g.done(`${type}_create`, {
      recordId,
      legalEntityId: COMPANY,
      relations: {},
      values: {
        [`${NS}:field.${type}_name`]: name,
        [`${NS}:field.${type}_currency`]: 'CAD',
        [`${NS}:field.${type}_bought_on`]: on,
        [`${NS}:field.${type}_amount`]: amount,
      },
    });
    revisions.set(recordId, 1);
    if (book) await step(type, recordId, 'book');
    return recordId;
  };
  return { step, paper, revisions };
}
