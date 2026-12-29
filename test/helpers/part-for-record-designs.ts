import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLinkedDocument,
  draftRecordAdditions,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';

/**
 * PART-FOR-JOB-1: the designs an owner makes with the Builder's own forms:
 * jobs whose parts are taken from stock at cost, orders whose lines count as
 * On order, arrivals matched to them, and the box that lets an order be made
 * for a job. The names are test cases only. No database is needed here.
 */
export const ns = 'northstar.app:';
export const JOB = 'custom_jobs';
export const ORDER = 'custom_orders';
export const ARRIVAL = 'custom_arrivals';
export const entity = (local: string) => `${ns}entity.${local}`;
export const field = (local: string) => `${ns}field.${local}`;
export const relation = (local: string) => `${ns}relation.${local}`;
export const FOR_JOB = `${ORDER}_lines_for_jobs`;
export type Json = Record<string, unknown>;

/** The next release: one Builder change on top of `authored`. */
export function changed(authored: unknown, patch: unknown): Json {
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [preparePatchForRecording(CustomizationPatchSchema.parse(patch))],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
}

/** A day of the company's calendar, `days` from today. */
export const companyDay = (days = 0) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
  });

const product = { label: 'Product', target: entity('item') };

const drafted = (
  authored: unknown,
  label: string,
  document: Parameters<typeof draftLinkedDocument>[4],
) =>
  changed(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      label,
      'exactDecimal',
      document,
    ),
  );

/** Jobs, orders and arrivals, before anything is ordered for a job. */
export function withoutOrderingFor(
  holding = false,
  /** HOLDS-HOME-1: the application they are made on. */
  application: unknown = firstPartyAuthored,
  /** DROP-SHIP-1: the same jobs with more of the form's own choices. */
  more: Partial<Parameters<typeof draftLinkedDocument>[4]> = {},
): Json {
  // COST-HOME-1: without the built-in receipts something must bring goods in at
  // a cost before a job can take them at one: the arrivals come first.
  const first = supplyFirst(application).length > 0;
  const jobs = drafted(first ? withOrders(application) : application, 'Jobs', {
    ...more,
    linesLabel: 'Parts',
    valueLabel: 'Needed',
    headerReference: { label: 'Customer', target: entity('party') },
    reference: product,
    stock: 'demandAndTakeWithCost',
    recordCost: true,
  });
  // This owner lets an open job go back to draft to change its lines.
  const reopened = changed(jobs, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [],
    transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
  });
  // An owner who also holds stock when a job is opened, as before.
  const held = holding
    ? changed(reopened, {
        kind: 'extendLifecycle',
        entity: entity(JOB),
        states: [],
        transitions: [],
        stock: {
          lines: relation(`${JOB}_lines_parent`),
          moves: [
            { action: 'Open', does: 'holds' },
            { action: 'Close', does: 'releases' },
            { action: 'Cancel', does: 'releases' },
          ],
          takeIn: ['Open'],
        },
      })
    : reopened;
  return first ? held : withOrders(held);
}

/** Orders whose lines count as On order, and arrivals matched to them. */
export const withOrders = (authored: unknown): Json =>
  SUPPLY_STEPS.reduce(
    (made, { draft }) => changed(made, draft(made)),
    authored as Json,
  );
/** The arrivals of those orders: what brings goods in at a cost. */
export const arrivalDraft = (authored: unknown) =>
  draftLinkedDocument(
    authored,
    entity('location'),
    'Arrivals',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Arrived',
      headerReference: { label: 'Source', target: entity(ORDER) },
      reference: product,
      stock: 'receiveAgainstSupplyWithCost',
    },
  );
/** The orders by themselves, as the Builder's form drafts them. */
export const orderDraft = (authored: unknown) =>
  draftLinkedDocument(authored, entity('location'), 'Orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    columns: [
      { label: 'Unit', format: 'shortCode' },
      { label: 'Unit rate', format: 'exactDecimal' },
      { label: 'Amount', format: 'money' },
    ],
    headerReference: { label: 'Supplier', target: entity('party') },
    reference: product,
    stock: 'supply',
  });

/** COST-HOME-1: goods come in at a cost before anything takes them at one. */
export const SUPPLY_STEPS = [
  { name: 'Orders', draft: orderDraft },
  { name: 'Arrivals', draft: arrivalDraft },
] as const;
/** The two changes themselves, for a release that is made from its changes. */
export function supplyChanges(application: unknown): readonly Json[] {
  let made = application;
  return SUPPLY_STEPS.map(({ draft }) => {
    const change = draft(made) as unknown as Json;
    made = changed(made, change);
    return change;
  });
}
/** Those two, where the application has nothing of its own that does. */
export const supplyFirst = (application: unknown = firstPartyAuthored) =>
  (application as { entities: Json[] }).entities.some(
    ({ entityId }) => entityId === entity('goods_receipt'),
  )
    ? []
    : SUPPLY_STEPS;

export const SENT = 'custom_sent_back';
export const AGAIN = 'custom_taken_in_again';
/** Goods of an arrival can go back to the supplier, and come in again. */
export function withGoodsBack(authored: Json): Json {
  const change = draftRecordAdditions(authored, entity(ARRIVAL), {
    goodsBack: { label: 'Sent back', againLabel: 'Taken in again' },
  });
  assert.ok(change, 'the arrivals do not offer goods back');
  return changed(authored, change);
}

/** A number on the job that every one of its lines is calculated from. */
export function withCalculatedLines(authored: Json): Json {
  const lines = entity(`${JOB}_lines`);
  return [
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Sets', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addField',
      entity: lines,
      field: { label: 'In all', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: lines,
      value: {
        kind: 'derived',
        fieldId: field(`${JOB}_lines_in_all`),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: field(`${JOB}_lines_needed`) },
          right: {
            kind: 'path',
            relationIds: [relation(`${JOB}_lines_parent`)],
            fieldId: field(`${JOB}_sets`),
          },
        },
      },
    },
  ].reduce<Json>((release, patch) => changed(release, patch), authored);
}

/** The box ticked: an order can be made for a job. */
export function orderingChange(base: Json, record = JOB) {
  const change = draftRecordAdditions(base, entity(record), {
    orderedOn: { recordType: entity(ORDER), expected: true },
  });
  assert.ok(change, 'the box is not offered');
  return change;
}
export function withOrderingFor(
  holding = false,
  application: unknown = firstPartyAuthored,
): Json {
  const base = withoutOrderingFor(holding, application);
  return changed(base, orderingChange(base));
}

/** WAITING-STOCK-1: the owner says that lines wait from this step on. */
export const waitsChange = (step: string | null, record = JOB) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [],
  transitions: [],
  stock: { lines: relation(`${record}_lines_parent`), waitsFrom: step },
});
export const withWaits = (authored: Json, step = 'Draft'): Json =>
  changed(authored, waitsChange(step));
