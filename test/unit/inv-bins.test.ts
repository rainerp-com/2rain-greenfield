/**
 * INV-BINS-1 (INV-VALUATION P8, B7): bins inside a warehouse. The
 * warehouse-of read P12 reuses, the stock-by-bin query beside the posted stock
 * List's (which stays as it is), the default bin per item and warehouse, and
 * the put-away Task over the existing transfer. PostgreSQL behaviour:
 * `test/postgres/inv-bins.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { catalogModuleDefinition } from '../../packages/domain/src/catalog/definition.js';
import {
  STOCK_BIN_OUTPUTS,
  STOCK_BIN_READ_MODEL_BINDING,
} from '../../packages/domain/src/inventory/bins.js';
import {
  containmentIndex,
  LocationContainmentLoopError,
  warehouseOf,
  warehouseTypeId,
  type LocationContainment,
} from '../../packages/postgres-provider/src/warehouse-of.js';

type Row = Record<string, unknown>;
const ns = 'northstar.app';
const warehouseType = warehouseTypeId(ns);
const storage = `${ns}:option.location_type_storage`;
const store = `${ns}:option.store`;

const at = (
  recordId: string,
  typeId: string,
  parentId: string | null = null,
): LocationContainment => ({ recordId, typeId, parentId });

test('INV-BINS-1: the warehouse of a location is the nearest warehouse on its chain, itself first', () => {
  const index = containmentIndex([
    at('WH', warehouseType),
    at('A1', storage, 'WH'),
    at('A1-S1', storage, 'A1'),
    // A warehouse inside a yard is still its own warehouse.
    at('YARD', `${ns}:option.location_type_yard`),
    at('WH-2', warehouseType, 'YARD'),
    at('B1', storage, 'WH-2'),
    // No warehouse on the chain: the outermost location.
    at('STORE', store),
    at('SHELF', storage, 'STORE'),
    // A containing location that is not given (unreadable) ends the chain.
    at('ORPHAN', storage, 'GONE'),
    // A warehouse standing alone, with no bins: its own.
    at('LONE', warehouseType),
  ]);
  const of = (id: string) => warehouseOf(id, index, warehouseType);
  assert.equal(of('WH'), 'WH');
  assert.equal(of('A1'), 'WH');
  assert.equal(of('A1-S1'), 'WH');
  const nearest = 'the warehouse of a location is not the nearest on its chain';
  assert.equal(of('B1'), 'WH-2', nearest);
  assert.equal(of('WH-2'), 'WH-2', nearest);
  assert.equal(of('YARD'), 'YARD');
  assert.equal(of('SHELF'), 'STORE');
  assert.equal(of('ORPHAN'), 'ORPHAN');
  assert.equal(of('LONE'), 'LONE');
  // Record ids compare without case; the stored spelling is returned.
  assert.equal(of('a1-s1'), 'WH');
  // Unknown: no answer, never a guess.
  assert.equal(of('NOWHERE'), null);
});

test('INV-BINS-1: a containment loop in what the read is given is refused, never followed', () => {
  const index = containmentIndex([
    at('X', storage, 'Y'),
    at('Y', storage, 'X'),
  ]);
  assert.throws(
    () => warehouseOf('X', index, warehouseType),
    LocationContainmentLoopError,
  );
});

test('INV-BINS-1: stock by bin is a read-model copy of the posted stock List; the List itself is unchanged', () => {
  const app = composedApplicationDefinition();
  const queries = app.queries as Row[];
  const query = (local: string) =>
    queries.find((value) => value.queryId === `${ns}:query.${local}`);
  const source = query('posted_stock_balance_list')!;
  const bins = query('posted_stock_bin_list')!;
  assert.ok(bins, 'the stock-by-bin query is declared');
  // The posted stock List reads stored rows only, as before.
  assert.equal(source.readModel, undefined);
  // The copy selects, scopes and pages exactly as the List does.
  const renamed = JSON.parse(
    JSON.stringify(source)
      .replaceAll('posted_stock_balance_list', 'posted_stock_bin_list')
      .replaceAll(
        'selection.posted_stock_balance_list_',
        'selection.posted_stock_bin_list_',
      ),
  ) as Row;
  const { readModel, ...rest } = bins;
  assert.deepEqual(rest, renamed);
  const model = readModel as {
    binding: string;
    capability: { targetId: string };
    queries: Record<string, { targetId: string }>;
    resultFields: Record<string, string>;
  };
  assert.equal(model.binding, STOCK_BIN_READ_MODEL_BINDING);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(model.queries).map(([key, value]) => [
        key,
        value.targetId,
      ]),
    ),
    {
      stock: `${ns}:query.posted_stock_balance_list`,
      locations: `${ns}:query.location_list`,
      defaults: `${ns}:query.item_default_bin_list`,
    },
  );
  assert.deepEqual(Object.keys(model.resultFields), [...STOCK_BIN_OUTPUTS]);
});

test('INV-BINS-1: a default bin belongs to its item, holds two location ids and adds no stock dimension', () => {
  const app = composedApplicationDefinition();
  const fields = (app.fields as Row[]).filter(
    (field) =>
      (field.entity as { targetId: string }).targetId ===
      `${ns}:entity.item_default_bin`,
  );
  assert.deepEqual(
    fields.map((field) => [field.fieldId, field.presence, field.businessKey]),
    [
      [`${ns}:field.item_default_bin_warehouse_id`, 'required', undefined],
      [`${ns}:field.item_default_bin_bin_id`, 'required', undefined],
    ],
  );
  const relation = (app.relations as Row[]).find(
    (value) => value.relationId === `${ns}:relation.item_default_bin_item`,
  )!;
  assert.deepEqual(
    [
      relation.ownership,
      relation.required,
      (relation.targetEntity as { targetId: string }).targetId,
    ],
    ['parentScopedChild', true, `${ns}:entity.item`],
  );
  // The standalone Catalog harness compiles what it always has.
  const standalone = catalogModuleDefinition();
  assert.equal(JSON.stringify(standalone).includes('item_default_bin'), false);
  // No stock dimension, no movement field: bins are locations (ADR-0069).
  const movement = (app.fields as Row[]).filter((field) =>
    (field.entity as { targetId: string }).targetId.endsWith(
      ':entity.inventory_movement',
    ),
  );
  assert.equal(
    movement.some((field) => String(field.fieldId).includes('bin')),
    false,
  );
});

test('INV-BINS-1: the item page keeps what it had and puts away only through the transfer document and its own Post', () => {
  const app = composedApplicationDefinition();
  const page = (app.surfaces as Row[]).find(
    (surface) => surface.surfaceId === `${ns}:surface.item_detail`,
  )!;
  const composition = page.composition as {
    children: Row[];
    actions: {
      actionId: string;
      conditions: Row[];
      steps: { operation: { targetId: string } }[];
    }[];
  };
  assert.deepEqual(
    composition.children.map((child) => child.datasetId),
    [
      `${ns}:dataset.item_stock`,
      `${ns}:dataset.item_movements`,
      `${ns}:dataset.item_aliases`,
      `${ns}:dataset.item_bin_stock`,
      `${ns}:dataset.item_default_bins`,
    ],
  );
  const putAway = composition.actions.find(
    (action) => action.actionId === `${ns}:action.item_put_away`,
  )!;
  assert.deepEqual(
    putAway.steps.map((step) => step.operation.targetId),
    [
      `${ns}:operation.inventory_transaction_create`,
      `${ns}:operation.inventory_transaction_update`,
      `${ns}:operation.inventory_transaction_line_create`,
      `${ns}:operation.inventory_transaction_post`,
    ],
  );
  // Offered only where the read names a bin to put away to.
  assert.deepEqual(putAway.conditions, [
    {
      value: { source: 'selected', field: `${ns}:metric.put_away_bin` },
      operator: 'notEquals',
      compare: null,
    },
  ]);
  // No new posting path: every operation INV-BINS-1 declares is a plain
  // record operation of the default bin.
  const added = (app.operations as Row[]).filter((operation) =>
    String(operation.operationId).includes('item_default_bin'),
  );
  assert.equal(added.length, 4);
  for (const operation of added)
    assert.notEqual(
      (operation.effect as { kind: string }).kind,
      'registeredCapabilityEffect',
    );
});
