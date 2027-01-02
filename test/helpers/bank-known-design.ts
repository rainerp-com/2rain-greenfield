/**
 * BANK-MATCH-1: "Harbour takings", a type a company made, whose own posting rule books what was
 * taken into the bank; and "Tide trips", that a trip's takings link to: a trip is closed only
 * when the bank showed their money. No line of the program knows either.
 */
import { NS, type Json } from './monthly-books-designs.js';
import { PAID } from './write-off-designs.js';

export const TAKINGS = 'custom_harbour_takings';
export const takingsField = (local: string) =>
  `${NS}:field.${TAKINGS}_${local}`;
const entity = `${NS}:entity.${TAKINGS}`;
export const TRIPS = 'custom_tide_trips';
const trips = `${NS}:entity.${TRIPS}`;
export const TRIP_OF = `${NS}:relation.${TAKINGS}_trip`;
const role = (name: string) => `northstar.ledger:role.${name}`;
const amount = { kind: 'field', fieldId: takingsField('amount') };

export const takingsType: Json = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Tide trips',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: trips,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed' }],
      transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
    },
    {
      kind: 'addRecordType',
      label: 'Harbour takings',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Taken on', type: 'date', required: true },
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
      entity,
      initial: 'Counted',
      states: [{ label: 'Counted' }, { label: 'Banked' }, { label: 'Lost' }],
      transitions: [
        { label: 'Bank it', from: 'Counted', to: 'Banked' },
        { label: 'Take it back', from: 'Banked', to: 'Counted' },
        // Nothing leads back from here, so it never books again.
        { label: 'Give it up', from: 'Counted', to: 'Lost' },
      ],
    },
    { kind: 'addLink', entity, label: 'Trip', target: trips },
  ],
};
/** The rule, on the steps a design gave this type. */
export const takingsRule = (authored: Json): Json => {
  const machine = (authored.stateMachines as Json[]).find(
    (one) => (one.entity as Json).targetId === entity,
  )!;
  const step = (label: string) =>
    (machine.transitions as Json[]).find((one) => one.label === label)!
      .transitionId;
  return {
    kind: 'addPostingRule',
    switchedOn: true,
    schemaVersion: 'v6',
    entity,
    postStep: step('Bank it'),
    reverseStep: step('Take it back'),
    dateField: takingsField('taken_on'),
    currencyField: takingsField('currency'),
    legs: [
      {
        legId: 'in',
        side: 'debit',
        roleId: role('cash'),
        scope: 'header',
        amount,
      },
      {
        legId: 'sold',
        side: 'credit',
        roleId: role('revenue'),
        scope: 'header',
        amount,
      },
    ],
  };
};
/** "Tide orders", closed only when the bank showed the payments that link to one. */
export const ORDERS = 'custom_tide_orders';
const orders = `${NS}:entity.${ORDERS}`;
export const ORDER_OF = `${NS}:relation.${PAID}_order`;
export const ordersType: Json = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Tide orders',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: orders,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed' }],
      transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.${PAID}`,
      label: 'Order',
      target: orders,
    },
  ],
};
export const orderWaitsForTheBank: Json = {
  kind: 'guardMove',
  entity: orders,
  action: 'Close',
  requires: { kind: 'bankMatched', link: ORDER_OF },
};
export const waitsForTheBank: Json = {
  kind: 'guardMove',
  entity: trips,
  action: 'Close',
  requires: { kind: 'bankMatched', link: TRIP_OF },
};
