/**
 * AI-JOIN-1: an order that a company made itself in Customize, for the tests of
 * the AI that placed a built-in one before those went: a supplier, a day, a
 * currency and a reference, lines of so many pieces at a price, what they come
 * to, and "Place order", which only changes its stage. No code knows these
 * words.
 */
import { randomUUID } from 'node:crypto';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { NS, type AgentWorld } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { rentalApplication } from './line-totals-fixture.js';
import { booksAuthored, type Json } from './monthly-books-designs.js';

export const ORDER_TYPE = 'custom_barrel_order';
export const LINE_TYPE = `${ORDER_TYPE}_lines`;
export const ORDER = `${NS}:entity.${ORDER_TYPE}`;
export const ORDER_LABEL = 'Barrel order';
export const PLACE = `${ORDER_TYPE}_action_place_order`;
export const PLACE_ORDER = `${NS}:operation.${PLACE}`;
export const ORDER_TOTAL = `${NS}:field.${ORDER_TYPE}_total`;
const line = (field: string) => `${NS}:field.${LINE_TYPE}_${field}`;
const CAD = { kind: 'fixed', code: 'CAD' };

export const barrelOrders = [
  {
    kind: 'addRecordType',
    label: ORDER_LABEL,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Reference', type: 'text' },
      { label: 'Day', type: 'date', required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: ORDER,
    label: 'Supplier',
    target: `${NS}:entity.party`,
  },
  {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Pieces', type: 'decimal', scale: 0, required: true },
      { label: 'Unit price', type: 'money', currency: CAD, required: true },
      { label: 'Amount', type: 'money', currency: CAD },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${NS}:entity.${LINE_TYPE}`,
    value: {
      kind: 'derived',
      fieldId: line('amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: line('pieces') },
        right: { kind: 'field', fieldId: line('unit_price') },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: `${NS}:relation.${LINE_TYPE}_parent`,
      operator: 'sum',
      aggregandFieldId: line('amount'),
    },
  },
  {
    kind: 'declareLifecycle',
    entity: ORDER,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Placed' }],
    transitions: [{ label: 'Place order', from: 'Draft', to: 'Placed' }],
  },
] as const;

/** The shipped application with those orders, for a world to start with. */
export function applicationWithBarrelOrders() {
  const authored = booksAuthored(barrelOrders as unknown as readonly Json[]);
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

/** The same as the next version of the shipped application, for a world that
 * runs on that one already. */
export function releaseWithBarrelOrders() {
  const authored = booksAuthored(barrelOrders as unknown as readonly Json[]);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

/** A draft of one, with a line for each price. */
export async function barrelOrder(
  world: AgentWorld,
  supplier: string,
  lines: readonly { readonly pieces: string; readonly price: string }[],
): Promise<string> {
  const { recordId } = await world.create(
    ORDER_TYPE,
    {
      reference: 'Made up',
      day: new Date().toISOString().slice(0, 10),
    },
    { supplier },
    randomUUID(),
  );
  for (const [index, { pieces, price }] of lines.entries())
    await barrelLine(world, recordId, String(index + 1), pieces, price);
  return recordId;
}
export const barrelLine = (
  world: AgentWorld,
  order: string,
  number: string,
  pieces: string,
  price: string,
) =>
  world.create(
    LINE_TYPE,
    { line_number: number, what: 'Oak barrel', pieces, unit_price: price },
    { parent: order },
  );
