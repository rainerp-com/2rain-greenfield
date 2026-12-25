/**
 * PROOF-2, SCENARIOS-REPAIR.md S7 and S12: a second kind of job, "Works",
 * beside the jobs of `proof-jobs.ts`. Its customer may be left empty, as on a
 * machine of our own, and a number on the job makes all of it free: the price
 * of each part and of an hour is multiplied by nothing. Every change is
 * drafted by the function of its Customize form (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineStock,
  draftRecordAdditions,
  draftTimeBilling,
  lineBillingMember,
  lineStockTargets,
  recordAdditionOffers,
  takenBillingTargets,
  timeBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { BILL } from './proof-jobs.js';
import { entity, field, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const OWN = 'custom_works';
export const OWN_LINE = `${OWN}_lines`;
const money = (label: string, more: Json = {}) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
  ...more,
});
const read = (id: string): Json => ({ kind: 'field', fieldId: field(id) });
const times = (left: Json, right: Json): Json => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
const derived = (type: string, to: string, expression: Json, more = {}) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'derived',
    fieldId: field(`${type}_${to}`),
    expression,
    ...more,
  },
});

const works: Step = {
  name: 'Works, for a customer or for ourselves',
  draft: () =>
    set([
      recordType('Works', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'For', type: 'choice', options: ['Customer', 'Ourselves'] },
        // Typed 1 when the customer pays nothing; empty is not free.
        { label: 'Free of charge', type: 'decimal', scale: 0 },
        { label: 'Share charged', type: 'decimal', scale: 0 },
        money('Hour price'),
        money('Hour charged at'),
      ]),
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(OWN),
        value: { kind: 'createOnly', fieldId: field(`${OWN}_currency`) },
      },
      link(entity(OWN), 'Customer', entity('party'), false),
      link(entity(OWN), 'Location', entity('location')),
      {
        kind: 'addLineTable',
        entity: entity(OWN),
        label: 'Works parts',
        fields: [
          { label: 'Description', type: 'text', required: true },
          { label: 'Needed', type: 'decimal', scale: 2, required: true },
          money('Normal price', { required: true }),
          money('Price'),
          money('Charge'),
        ],
      },
      link(entity(OWN_LINE), 'Product', entity('item')),
      derived(
        OWN,
        'share_charged',
        {
          kind: 'arithmetic',
          operator: 'subtract',
          left: { kind: 'decimalLiteral', value: '1' },
          right: read(`${OWN}_free_of_charge`),
        },
        {
          absentAs: [{ fieldId: field(`${OWN}_free_of_charge`), value: '0' }],
        },
      ),
    ]),
};
const priced: Step = {
  name: 'What a part and an hour of it are sold at',
  draft: () =>
    set([
      derived(
        OWN,
        'hour_charged_at',
        times(read(`${OWN}_hour_price`), read(`${OWN}_share_charged`)),
      ),
      derived(
        OWN_LINE,
        'price',
        times(read(`${OWN_LINE}_normal_price`), {
          kind: 'path',
          relationIds: [relation(`${OWN_LINE}_parent`)],
          fieldId: field(`${OWN}_share_charged`),
        }),
      ),
      derived(
        OWN_LINE,
        'charge',
        times(read(`${OWN_LINE}_needed`), read(`${OWN_LINE}_price`)),
      ),
    ]),
};
const adds = (name: string, box: Json): Step => ({
  name,
  draft: (authored) => {
    const made = draftRecordAdditions(authored, entity(OWN), box as never);
    assert.ok(
      made,
      JSON.stringify(recordAdditionOffers(authored, entity(OWN))),
    );
    return made;
  },
});
const takes: Step = {
  name: 'Its parts are taken from stock at their cost',
  draft: (authored) => {
    const targets = lineStockTargets(authored, entity(OWN));
    const [t] = targets;
    assert.ok(t, 'its lines take no stock');
    return draftLineStock(targets, {
      kind: 'declareLineStock',
      lineTable: t.lines,
      item: t.items[0]!.id,
      quantity: t.quantities.find(({ label }) => label === 'Needed')!.id,
      location: { on: 'header', link: t.locations[0]!.id },
      costing: 'withCost',
    });
  },
};
const billsParts: Step = {
  name: 'Bill what the work took',
  draft: (authored) => {
    const [offer] = takenBillingTargets(authored).filter(
      (one) =>
        one.source === entity(OWN) &&
        one.document === entity(BILL) &&
        one.amount === field(`${OWN_LINE}_price`),
    );
    assert.ok(offer, 'no way to bill what the work took');
    return lineBillingMember(offer, 'Bill parts', {
      total: field(`${OWN_LINE}_charge`),
    });
  },
};
const billsTime: Step = {
  name: 'Bill the time of the work',
  draft: (authored) => {
    const offer = timeBillingTargets(authored).find(({ rates }) =>
      rates.some(({ label }) => /Hour charged at/u.test(label)),
    );
    assert.ok(offer, 'no way to bill the time of the work');
    return draftTimeBilling([offer], 'Bill hours', {
      mapping: offer.mapping,
      rate: offer.rates.find(({ label }) => /Hour charged at/u.test(label))!.id,
      rounding: 'exact',
      detail: 'entry',
    } as never);
  },
};
export const OWN_STEPS: readonly Step[] = [
  works,
  priced,
  takes,
  adds('Its cost stands on it, and parts come back', {
    recordCost: true,
    partReturns: true,
  }),
  {
    name: 'People clock in on it',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(OWN) }),
  },
  {
    name: 'What its hours cost',
    draft: () => ({
      kind: 'declareLabourCost',
      entity: entity(OWN),
      worker: entity('party'),
    }),
  },
  billsParts,
  billsTime,
];
