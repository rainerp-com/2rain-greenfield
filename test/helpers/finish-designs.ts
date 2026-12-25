import assert from 'node:assert/strict';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { finishedGoodsIds } from '../../packages/customization/src/finished-goods-draft.js';
import { stockCostsIds } from '../../packages/customization/src/apply/declare-stock-costs.js';
import { OUTSIDE, withBills } from './part-for-record-bills.js';
import {
  changed,
  entity,
  field,
  JOB,
  relation,
  withOrderingFor,
  type Json,
} from './part-for-record-designs.js';

/**
 * MAKE-STOCK-1: jobs that make something: parts taken from stock at cost, a
 * bill for work done outside that names the job, and the two documents that
 * put what was made into stock and take it out again. Names are test cases.
 */
export const CHOICE = {
  label: 'Finished goods',
  undoLabel: 'Finish undone',
  item: relation(`${JOB}_makes`),
  quantity: field(`${JOB}_how_many`),
  addCost: stockCostsIds(entity(OUTSIDE), 'add').operationId,
};
export const FINISHED = 'custom_finished_goods';
export const UNDONE = 'custom_finish_undone';
export const IDS = finishedGoodsIds('northstar.app', CHOICE);

/** A job that says what it makes and how many. */
export const makingJobs = (base: Json): Json =>
  [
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
  ].reduce<Json>((release, patch) => changed(release, patch), base);

/** Jobs that take parts at cost and are billed outside work; no goods made. */
export const stockCostBase = (application?: unknown): Json =>
  changed(withBills(withOrderingFor(false, application)), {
    kind: 'declareStockCosts',
    entity: entity(OUTSIDE),
  });
/** The same, where a job says what it makes. */
export const finishBase = (application?: unknown): Json =>
  makingJobs(stockCostBase(application));

/** The box in Customize, on such a design. */
export const finishChange = (costed: Json) => {
  const change = draftRecordAdditions(costed, entity(JOB), {
    finishedGoods: {
      label: CHOICE.label,
      undoLabel: CHOICE.undoLabel,
      makes: { item: CHOICE.item, quantity: CHOICE.quantity },
    },
  });
  assert.ok(change, 'finished goods are not offered');
  return change;
};

export const finishDesign = (application?: unknown): Json => {
  const costed = finishBase(application);
  return changed(costed, finishChange(costed));
};
