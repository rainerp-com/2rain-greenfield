/**
 * BATCH-279: CLOCKS-1 with LINK-START-1 and PRICE-LIST-ANY-1 (money). Work a
 * person only names while clocking in is charged by nobody. An item that fills
 * itself in from the job brings a price with it, so such a type cannot have the
 * choice, whichever way the price comes; an item the form only suggests brings
 * none. Jobs and tasks are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clockStartProblem,
  selfPricedBy,
} from '../../packages/canonical-model/src/clock-starts.js';
import { REPAIR_CHOICES, repairBefore } from '../helpers/clocks-fixture.js';
import { applied, TASK } from '../helpers/line-host-fixture.js';
import { readApp } from '../helpers/time-totals-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const TASKS = `${NS}:entity.${TASK}`;
const PARENT = `${NS}:relation.${TASK}_parent`;
const ITEM = `${NS}:relation.${TASK}_item`;
const PRICE = `${NS}:field.${TASK}_price`;
const base = readApp();
const design = applied(applied(base, repairBefore(base)), REPAIR_CHOICES);

/** The job's tasks with a link to an item and a price, and what fills them. */
const withRules = (...rules: Json[]) => {
  const next = structuredClone(design);
  (next.fields as Json[]).push({
    fieldId: PRICE,
    label: 'Price',
    entity: { targetId: TASKS },
    fieldType: { kind: 'exactDecimalFieldType' },
  });
  next.resolvedValues = rules.map((rule) => ({
    kind: 'start',
    entityId: TASKS,
    ...rule,
  }));
  return next;
};
/** Item starts from the job's own item. */
const itemFromJob = {
  fieldId: ITEM,
  relationId: PARENT,
  sourceFieldId: `${NS}:relation.custom_job_item`,
};
const priceFromItem = {
  fieldId: PRICE,
  relationId: ITEM,
  sourceFieldId: `${NS}:field.item_price`,
};
const refused = (next: Json) => {
  assert.equal(selfPricedBy(next, TASKS, PARENT), 'Price');
  assert.match(
    clockStartProblem(next)!.rule,
    /“Price” of Tasks fills itself in, so a Tasks somebody only named would be charged with nobody pricing it/u,
  );
};

test('an item that fills itself in from the job, and a price from that item: refused, in either order', () => {
  refused(withRules(itemFromJob, priceFromItem));
  refused(withRules(priceFromItem, itemFromJob));
  // The price alone waits for an item that a person chooses.
  assert.equal(clockStartProblem(withRules(priceFromItem)), null);
});

test('the same where the price comes from the price lists: refused', () => {
  refused(
    withRules(itemFromJob, {
      ...priceFromItem,
      prices: { source: { kind: 'lists' } },
    }),
  );
});

test('an item that the form only suggests fills nothing in: allowed', () => {
  assert.equal(
    clockStartProblem(
      withRules({ ...itemFromJob, suggest: true }, priceFromItem),
    ),
    null,
  );
});

test('a price whose second place is the job: refused', () => {
  const chosen = `${NS}:relation.${TASK}_machine`;
  const price = {
    fieldId: PRICE,
    relationId: chosen,
    sourceFieldId: `${NS}:field.machine_price`,
  };
  assert.equal(clockStartProblem(withRules(price)), null);
  refused(
    withRules({
      ...price,
      next: [{ relationId: PARENT, fieldId: `${NS}:field.custom_job_price` }],
    }),
  );
});
