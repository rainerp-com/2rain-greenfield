import assert from 'node:assert/strict';
import test from 'node:test';

import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { catalogModuleDefinition } from '../../packages/domain/src/catalog/definition.js';

/**
 * BOM-6a: an item's lead time and preferred supplier are stored on the item
 * and read through one planning read only. Every current screen, picker and
 * List reads the item through its get, list, search and resolve, so none of
 * them gains the two fields until the Planning block reads them.
 */
const ns = 'northstar.app';
const LEAD_TIME = `${ns}:field.item_lead_time_days`;
const SUPPLIER = `${ns}:field.item_preferred_supplier_id`;
const PLANNING_READ = `${ns}:query.item_planning_list`;

type Row = Record<string, unknown>;
const app = composedApplicationDefinition() as unknown as {
  fields: Row[];
  formulaRules: Row[];
  queries: Row[];
};
const targetOf = (value: unknown) => (value as { targetId: string }).targetId;
const selected = (query: Row) =>
  ((query.selections as Row[] | undefined) ?? []).map((selection) =>
    targetOf(selection.field),
  );

test('only the planning read selects the lead time and the preferred supplier; no other part of the app names them', () => {
  const readers = app.queries
    .filter((query) =>
      selected(query).some((id) => id === LEAD_TIME || id === SUPPLIER),
    )
    .map((query) => query.queryId);
  assert.deepEqual(
    readers,
    [PLANNING_READ],
    'a query other than the planning read selects a planning field: a current screen, picker or List would show it',
  );
  // Nothing else in the authored app (surfaces, Lists, workspaces, Tasks,
  // defaults) names either field: two field definitions and two selections.
  // (the lead time's own validation rule names it too: its own test below)
  const text = JSON.stringify({ ...app, formulaRules: [] });
  for (const id of [LEAD_TIME, SUPPLIER])
    assert.equal(
      text.split(`"${id}"`).length - 1,
      2,
      `${id} is named outside its definition and the planning read`,
    );
});

test('the planning read lists items under the item read permission, with every planning field', () => {
  const read = app.queries.find((query) => query.queryId === PLANNING_READ)!;
  const get = app.queries.find(
    (query) => query.queryId === `${ns}:query.item_get`,
  )!;
  // A list, not a second get: Customize offers an item's one get as its
  // detail read and refuses two.
  assert.equal(read.queryType, 'list');
  // The item's detail reads stay exactly one: item_get (a read model such
  // as inventory_value_get is never offered).
  assert.deepEqual(
    app.queries
      .filter(
        (query) =>
          query.queryType === 'get' &&
          !query.readModel &&
          targetOf(query.sourceEntity) === `${ns}:entity.item`,
      )
      .map((query) => query.queryId),
    [`${ns}:query.item_get`],
  );
  assert.equal(read.tier, 'q0');
  assert.equal(read.maximumResultCount, 100);
  assert.equal(targetOf(read.sourceEntity), `${ns}:entity.item`);
  assert.equal(
    targetOf(read.permission),
    targetOf(get.permission),
    'the planning read is guarded by another permission than the item read',
  );
  assert.deepEqual(
    selected(read).map((id) => id.replace(`${ns}:field.`, '')),
    [
      'item_sku',
      'item_name',
      'item_base_unit',
      'item_inventory_policy',
      'item_reorder_point',
      'item_reorder_up_to',
      'item_reorder_rule',
      'item_lead_time_days',
      'item_preferred_supplier_id',
    ],
  );
});

test('lead time is whole days and supplier a record id, both optional and unset when unset, never zero', () => {
  const field = (id: string) => app.fields.find((f) => f.fieldId === id)!;
  const lead = field(LEAD_TIME);
  assert.equal(lead.label, 'Lead time (days)');
  assert.equal((lead.fieldType as Row).kind, 'integerFieldType');
  assert.equal(lead.presence, 'optional');
  assert.equal(lead.defaultSemantics, 'nullable');
  assert.equal(Object.hasOwn(lead, 'defaultValue'), false);
  const supplier = field(SUPPLIER);
  assert.equal(supplier.label, 'Preferred supplier');
  assert.equal((supplier.fieldType as Row).kind, 'textFieldType');
  assert.equal((supplier.fieldType as Row).maximumLength, 80);
  assert.equal(supplier.presence, 'optional');
  assert.equal(supplier.defaultSemantics, 'nullable');
  assert.equal(Object.hasOwn(supplier, 'defaultValue'), false);
  assert.equal(targetOf(lead.entity), `${ns}:entity.item`);
  assert.equal(targetOf(supplier.entity), `${ns}:entity.item`);
});

test('the standalone Catalog mounts neither field, and planning without the reorder levels is refused', () => {
  const plain = JSON.stringify(catalogModuleDefinition());
  assert.ok(!plain.includes('item_lead_time_days'));
  assert.ok(!plain.includes('item_preferred_supplier_id'));
  assert.ok(!plain.includes('item_planning_list'));
  assert.throws(
    () => catalogModuleDefinition(undefined, { planning: true }),
    /catalog planning fields need the replenishment and extras options/u,
  );
});

test('a negative lead time is refused by name on item create and update; the supplier is a declared Party reference', async () => {
  const rule = app.formulaRules.find(
    (candidate) =>
      candidate.ruleId === `${ns}:validation.item_lead_time_not_negative`,
  )!;
  assert.ok(rule, 'the lead time rule is declared');
  assert.equal(rule.message, 'Lead time cannot be negative.');
  assert.equal(rule.effect, 'refuse');
  assert.equal(rule.targetId, `${ns}:entity.item`);
  assert.deepEqual(rule.boundOperationIds, [
    `${ns}:operation.item_create`,
    `${ns}:operation.item_update`,
  ]);
  assert.deepEqual(rule.fieldAnchors, [LEAD_TIME]);
  const predicate = rule.predicate as Row;
  assert.equal(predicate.operator, 'greaterThanOrEqual');
  assert.deepEqual((predicate.right as Row).scalar, {
    kind: 'integer',
    value: '0',
  });
  const { referenceTargets } =
    await import('../../packages/domain/src/app/record-references.js');
  assert.equal(referenceTargets.get(SUPPLIER), `${ns}:entity.party`);
  assert.equal(
    (catalogModuleDefinition() as unknown as Row).formulaRules,
    undefined,
    'the standalone Catalog declares no rule',
  );
});
