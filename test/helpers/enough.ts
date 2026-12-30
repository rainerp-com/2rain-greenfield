import {
  BESIDE_SOURCE,
  MADE_PLAN_SOURCE,
  TO_ORDER_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import { BUYING, EXPECTED } from './buying-orders.js';
import { NEEDED_ON, PLANNING_DAYS, withoutPlan } from './made-plan.js';
import {
  changed,
  entity,
  field,
  ORDER,
  relation,
  type Json,
} from './part-for-record-designs.js';
import { readyList } from './source-lists.js';

/**
 * BUY-ENOUGH-1: a company that says what is enough. Its pack size, smallest
 * order and spare amount are fields it added to its items; what a supplier sells
 * in stands on a record type of its own, "Kiln terms", which no code names.
 */
export const TERMS = 'custom_kiln_terms';
export const itemField = (local: string) => field(`custom_item_${local}`);
export const ENOUGH = Object.freeze({
  ...BUYING,
  expected: EXPECTED,
  supplierSmallest: field(`${TERMS}_at_least`),
  supplierPack: field(`${TERMS}_comes_in`),
  pack: itemField('sold_by'),
  spare: itemField('always_there'),
  usedDays: '30',
  neededOn: NEEDED_ON,
});
const number = (label: string) => ({
  kind: 'addField',
  entity: entity('item'),
  field: { label, type: 'decimal', scale: 2 },
});
const STEPS: readonly unknown[] = [
  number('Sold by'),
  number('Always there'),
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Kiln terms',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'At least', type: 'decimal', scale: 2 },
          { label: 'Comes in', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: entity(TERMS),
        label: 'Thing',
        target: entity('item'),
      },
      {
        kind: 'addLink',
        entity: entity(TERMS),
        label: 'Seller',
        target: entity('party'),
      },
    ],
  },
];
export const TERM_LINKS = Object.freeze({
  thing: relation(`${TERMS}_thing`),
  seller: relation(`${TERMS}_seller`),
});
/** The fields and the record type, and orders from the list without them. */
export const beforeEnough = (application?: unknown): Json =>
  STEPS.reduce<Json>(changed, withoutPlan(application));
/** What a company makes that wants a refusal: a rule of its own, on the lines of
 * its orders, over the very number. */
const v = { schemaVersion: 'v6' };
const requested = field(`${ORDER}_lines_requested`);
export const WHOLE_PACK = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    ...v,
    ruleId: 'northstar.app:rule.custom_whole_pack',
    targetId: entity(`${ORDER}_lines`),
    boundOperationIds: ['create', 'update'].map(
      (verb) => `northstar.app:operation.${ORDER}_lines_${verb}`,
    ),
    trigger: { kind: 'afterDefaultsOrChangedFields', ...v },
    absence: { kind: 'validationThreeValued', ...v },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Order one pack or more.',
    fieldAnchors: [requested],
    predicate: {
      ...v,
      kind: 'comparison',
      operator: 'greaterThanOrEqual',
      left: { ...v, kind: 'field', fieldId: requested, select: 'value' },
      right: {
        ...v,
        kind: 'path',
        relationIds: [relation(`${ORDER}_lines_product`)],
        fieldId: itemField('sold_by'),
      },
    },
  },
};
/** Orders whose lines are in any unit: slips that take stock in any unit bring
 * the lists of units and conversions. Nothing that is made is planned yet. */
export function enoughInUnits(): Json {
  const before = beforeEnough();
  const units = draftLinkedDocument(
    before,
    entity('location'),
    'Loose slips',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Taken',
      reference: { label: 'Product', target: entity('item') },
      stock: 'withCost',
      enteredUnits: true,
    },
  );
  const design = [units, ENOUGH].reduce<Json>(changed, before);
  return changed(design, readyList(TO_ORDER_SOURCE)(design));
}
/** With it, the plan for made parts, and the three ready lists. */
export function withEnough(application?: unknown): Json {
  const design = [ENOUGH, PLANNING_DAYS, WHOLE_PACK].reduce<Json>(
    changed,
    beforeEnough(application),
  );
  return [TO_ORDER_SOURCE, MADE_PLAN_SOURCE, BESIDE_SOURCE].reduce<Json>(
    (now, source) => changed(now, readyList(source)(now)),
    design,
  );
}
