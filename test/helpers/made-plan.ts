import { firstPartyAuthored } from './customization-fixture.js';
import { BUYING, EXPECTED, EXPECTED_FIELD } from './buying-orders.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  orderDraft,
  relation,
  type Json,
} from './part-for-record-designs.js';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import { listChange, structureMember } from './structure-fixture.js';

/**
 * MADE-PLAN-1: a business that makes things: customers' orders ("Client orders"),
 * records that make an item from parts ("Jobs"), parts lists inside each other,
 * and orders to suppliers. Built by the Builder's own forms; the names are test
 * cases only. No database is needed here.
 */
export const SALE = 'custom_client_orders';
export const LIST = 'custom_parts_list';
export const DUE = field(`${JOB}_ready_by`);
export const NEEDED_ON = field(`${SALE}_needed_on`);
export const PLANNING = Object.freeze({
  kind: 'declareMadePlan' as const,
  entity: entity(JOB),
  planning: 'fromOrders' as const,
  makes: relation(`${JOB}_makes`),
  quantity: field(`${JOB}_how_many`),
});
export const PLANNING_DAYS = Object.freeze({
  ...PLANNING,
  due: DUE,
  neededOn: NEEDED_ON,
});

/** Part 2: a job keeps what it was planned to cost when it is opened. */
export const KEEPING = Object.freeze({
  kind: 'declareCostPlan' as const,
  entity: entity(JOB),
  keeping: 'whenOpened' as const,
  stage: `${ns}state.${JOB}_open`,
});

const day = (type: string, label: string) => ({
  kind: 'addField',
  entity: entity(type),
  field: { label, type: 'date' },
});
const product = { label: 'Product', target: entity('item') };
const lined =
  (label: string, document: Parameters<typeof draftLinkedDocument>[4]) =>
  (authored: Json) =>
    draftLinkedDocument(
      authored,
      entity('location'),
      label,
      'exactDecimal',
      document,
    );
/** Each change, made on what the changes before it left. */
const STEPS: readonly (unknown | ((authored: Json) => unknown))[] = [
  // Jobs take their parts at cost, so what brings goods in comes first.
  orderDraft,
  lined('Arrivals', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    headerReference: { label: 'Source', target: entity(ORDER) },
    reference: product,
    stock: 'receiveAgainstSupplyWithCost',
  }),
  lined('Jobs', {
    linesLabel: 'Parts',
    valueLabel: 'Needed',
    reference: product,
    stock: 'demandAndTakeWithCost',
    recordCost: true,
  }),
  {
    kind: 'addLink',
    entity: entity(JOB),
    label: 'Makes',
    target: entity('item'),
  },
  {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'How many', type: 'decimal', scale: 2 },
  },
  day(JOB, 'Ready by'),
  EXPECTED_FIELD,
  { ...BUYING, expected: EXPECTED },
  listChange(),
  {
    kind: 'addField',
    entity: entity(LIST),
    field: { label: 'Usual one', type: 'yesNo' },
  },
  structureMember({ isDefault: field(`${LIST}_usual_one`) }),
  { kind: 'addLink', entity: entity(JOB), label: 'List', target: entity(LIST) },
  lined('Client orders', {
    linesLabel: 'Goods',
    valueLabel: 'Sold',
    headerReference: { label: 'Customer', target: entity('party') },
    reference: product,
    stock: 'demand',
  }),
  day(SALE, 'Needed on'),
];
function built(application: unknown) {
  let authored = application as Json;
  const patches: unknown[] = [];
  for (const step of STEPS) {
    const patch = typeof step === 'function' ? step(authored) : step;
    if (!patch)
      throw new Error(`step ${String(patches.length)} drafts nothing`);
    patches.push(patch);
    authored = changed(authored, patch);
  }
  return { authored, patches };
}
/** Everything the plan stands on, without the plan. */
export const withoutPlan = (application: unknown = firstPartyAuthored): Json =>
  built(application).authored;
/** The same, change by change. */
export const planBase = () => built(firstPartyAuthored).patches;
export const withPlan = (application?: unknown): Json =>
  changed(withoutPlan(application), PLANNING_DAYS);
