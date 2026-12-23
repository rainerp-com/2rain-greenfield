/**
 * COST-HIDDEN-1: which fields tell what an item costs, what a query is
 * without them, and what a page leaves out. The definition is the released
 * application.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  ITEM_COST_RESULT,
  normalizeApplicationPackage,
  standardCostFieldIds,
} from '../../packages/canonical-model/src/index.js';
import { VALUATION_ITEM_BINDING } from '../../packages/domain/src/inventory/valuation.js';
import { queryWithoutFields } from '../../packages/runtime/src/item-costs.js';
import type { RegisteredSemanticQueryDefinition } from '../../packages/runtime/src/semantic-query-gateway.js';
import { surfaceWithoutFields } from '../../apps/web/src/withheld-fields.js';
import type { CompiledSurfaceDefinition } from '../../apps/web/src/surface-contract.js';

const ns = 'northstar.app';
const ITEM = `${ns}:entity.item`;
const f = (name: string) => `${ns}:field.item_${name}`;
const costs = new Set(standardCostFieldIds(ITEM));
const definition = normalizeApplicationPackage(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
);

test('the released standard costs are the withheld ones, and the right is the one of “Inventory value”', () => {
  assert.deepEqual(
    [...costs].sort(),
    definition.fields
      .filter((field) => /standard cost/iu.test(String(field.label)))
      .map((field) => String(field.fieldId))
      .sort(),
  );
  assert.equal(costs.size, 3);
  assert.deepEqual(standardCostFieldIds(`${ns}:entity.custom_item`), []);
  // The right is found by what the query states: exactly the valuation's.
  assert.deepEqual(
    definition.queries.flatMap((query) => {
      const { readModel, queryType } = query as {
        readonly queryType?: unknown;
        readonly readModel?: {
          readonly binding: string;
          readonly resultFields: object;
        };
      };
      return queryType === 'get' &&
        readModel &&
        ITEM_COST_RESULT in readModel.resultFields
        ? [[String(query.queryId), readModel.binding]]
        : [];
    }),
    [[`${ns}:query.inventory_value_get`, VALUATION_ITEM_BINDING]],
  );
});

const query = (more: Record<string, unknown>) =>
  ({
    filter: { kind: 'booleanPredicate', schemaVersion: 'v6', value: true },
    lifecycle: 'active',
    maximumResultCount: 10,
    permissionId: `${ns}:permission.item_read`,
    queryId: `${ns}:query.item_list`,
    queryType: 'list',
    selections: [f('sku'), f('standard_cost_cad')].map((fieldId, orderKey) => ({
      fieldId,
      orderKey,
      selectionId: `${ns}:selection.s${String(orderKey)}`,
    })),
    sourceEntityId: ITEM,
    tier: 'q0',
    ...more,
  }) as unknown as RegisteredSemanticQueryDefinition;

test('a query loses the costs it reads, and one that only a cost defines is not asked', () => {
  const shown = queryWithoutFields(
    query({
      listSumFields: [f('standard_cost_cad'), f('price_cad')],
      resolveMatchKeys: [
        { fieldId: f('standard_cost_usd') },
        { fieldId: f('sku') },
      ],
    }),
    costs,
  );
  assert.ok(shown && shown.queryType !== 'aggregate');
  assert.doesNotMatch(JSON.stringify(shown), /standard_cost/u);
  assert.deepEqual(shown.listSumFields, [f('price_cad')]);
  // Which records it holds would tell the figure.
  assert.equal(
    queryWithoutFields(
      query({ filter: { kind: 'x', fieldId: f('standard_cost_eur') } }),
      costs,
    ),
    null,
  );
  // A total of it is the figure.
  assert.equal(
    queryWithoutFields(
      query({
        queryType: 'aggregate',
        aggregate: { fieldId: f('standard_cost_cad') },
      }),
      costs,
    ),
    null,
  );
  // A query the change does not concern is the very same one.
  const other = query({ selections: [] });
  assert.equal(queryWithoutFields(other, costs), other);
});

test('a page loses the columns, orders, filters and saved lists that ask for a cost', () => {
  const column = (name: string) => ({
    columnId: `${ns}:list_column.${name}`,
    field: f(name),
    label: name,
  });
  const view = (name: string, more: Record<string, unknown> = {}) => ({
    viewId: name,
    label: name,
    filters: [],
    ...more,
  });
  const byCost = {
    columnId: column('standard_cost_cad').columnId,
    direction: 'ascending',
  };
  const surface = {
    surfaceId: 's',
    fieldIds: [f('sku'), f('standard_cost_cad')],
    list: {
      columns: [column('sku'), column('standard_cost_cad')],
      defaultSort: [byCost],
      filters: [{ filterId: 'c', field: f('standard_cost_cad') }],
      views: [
        view('all'),
        view('dear', {
          filters: [{ field: f('standard_cost_cad'), value: '100' }],
        }),
        view('mixed', {
          layout: {
            columns: [column('sku').columnId, byCost.columnId],
            sort: [byCost],
          },
        }),
        view('only', { layout: { columns: [byCost.columnId], sort: [] } }),
      ],
    },
  } as unknown as CompiledSurfaceDefinition;
  const shown = surfaceWithoutFields(surface, costs);
  assert.deepEqual(shown.withheldFieldIds, [f('standard_cost_cad')]);
  const { withheldFieldIds: _named, ...rest } = shown;
  void _named;
  assert.doesNotMatch(JSON.stringify(rest), /standard_cost/u);
  // A list narrowed by the cost is gone, never shown without its filter.
  assert.deepEqual(
    shown.list!.views.map(({ label }) => label),
    ['all', 'mixed'],
  );
  const plain = { ...surface, fieldIds: [], list: undefined };
  assert.equal(
    surfaceWithoutFields(plain as unknown as CompiledSurfaceDefinition, costs),
    plain,
  );
});
