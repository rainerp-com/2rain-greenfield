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
import { stockBinReadModel } from '../../packages/postgres-provider/src/stock-bin-read-model.js';
import {
  containmentIndex,
  LocationContainmentLoopError,
  warehouseOf,
  warehouseTypeId,
  type LocationContainment,
} from '../../packages/postgres-provider/src/warehouse-of.js';

import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_RESULT_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import { governedProjection } from '../helpers/governed-storage-target.js';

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
      location: `${ns}:query.location_get`,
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

/**
 * The stock-by-bin read model over a stub gateway: the governed head's query
 * catalog, a warehouse WH with bins A1 (archived, still holding stock) and B2
 * (the default bin), and a policy that can deny any one dependency.
 */
async function binRead(
  options: {
    deny?: string;
    gone?: string;
    archive?: string;
    many?: number;
    catalog?: (queries: Row[]) => void;
  } = {},
) {
  const projection = await governedProjection<{ queries: Row[] }>(
    REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
  );
  const payload = structuredClone(projection.payload);
  options.catalog?.(payload.queries);
  const view = {
    release: { releaseId: 'release', contentHash: 'c'.repeat(64) },
    projections: {
      query: {
        familyId: REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
        payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
        payload,
      },
    },
  } as never;
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    `${ns}:query.posted_stock_bin_list`,
  ) as Parameters<typeof stockBinReadModel>[0]['definition'];
  const scope = definition.legalEntityScope!.operand.parameterId;
  const company = 'c0000000-0000-4000-8000-00000000000a';
  const ids = {
    item: 'a0000000-0000-4000-8000-000000000001',
    wh: 'b0000000-0000-4000-8000-000000000001',
    a1: 'b0000000-0000-4000-8000-000000000002',
    b2: 'b0000000-0000-4000-8000-000000000003',
  };
  const f = (local: string) => `${ns}:field.${local}`;
  const dto = (recordId: string, values: Row, extra: Row = {}) =>
    ({
      archived: false,
      entityId: `${ns}:entity.x`,
      recordId,
      revision: 1,
      values,
      ...extra,
    }) as unknown as SemanticRecordDto;
  const balance = (id: string, location: string, quantity: string) =>
    dto(id, {
      [f('posted_stock_balance_item_id')]: ids.item,
      [f('posted_stock_balance_location_id')]: location,
      [f('posted_stock_balance_unit_id')]: 'EA',
      [f('posted_stock_balance_posted_quantity')]: quantity,
    });
  const balances = options.many
    ? Array.from({ length: options.many }, (_, index) =>
        balance(
          `d1000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
          ids.wh,
          '1',
        ),
      )
    : [
        balance('d0000000-0000-4000-8000-000000000001', ids.wh, '6.75'),
        balance('d0000000-0000-4000-8000-000000000002', ids.a1, '3.25'),
      ];
  const locations: Record<string, [string | null, string, boolean]> = {
    [ids.wh]: [null, warehouseType, false],
    [ids.a1]: [ids.wh, storage, true],
    [ids.b2]: [ids.wh, storage, options.archive === ids.b2],
  };
  const parent = `${ns}:relation.location_parent`;
  const reads: string[] = [];
  const gateway = {
    invoke: async (
      _view: unknown,
      request: { queryId: string; arguments: Row },
    ) => {
      const local = request.queryId.split('.').at(-1)!;
      reads.push(local);
      if (options.deny === local)
        throw new SemanticQueryPolicyDeniedError(request.queryId, view);
      const args = request.arguments;
      if (local === 'location_get') {
        const id = args.recordId as string;
        const found = locations[id];
        const visible =
          found && id !== options.gone && (!found[2] || args.includeArchived);
        return {
          outcome: visible ? 'exact' : 'not-found',
          records: visible
            ? [
                dto(
                  id,
                  { [f('location_type')]: found[1] },
                  {
                    archived: found[2],
                    relationLabels: {
                      [parent]: { recordId: found[0], label: null },
                    },
                  },
                ),
              ]
            : [],
        };
      }
      const list = args.list as Row;
      const all =
        local === 'posted_stock_balance_list'
          ? args[
              registeredSemanticQueryFromPinnedView(view, request.queryId)!
                .legalEntityScope!.operand.parameterId
            ] === company
            ? balances
            : []
          : local === 'item_default_bin_list'
            ? [
                dto('e0000000-0000-4000-8000-000000000001', {
                  [f('item_default_bin_warehouse_id')]: ids.wh,
                  [f('item_default_bin_bin_id')]: ids.b2,
                }),
              ]
            : (() => {
                throw new Error(`unexpected read ${local}`);
              })();
      // Pages of 100, as the shared list returns them.
      const offset = list.cursor === null ? 0 : Number(list.cursor);
      const records = all.slice(offset, offset + 100);
      const hasMore = offset + records.length < all.length;
      return {
        outcome: 'exact',
        records,
        listCoverage: {
          schemaVersion: SHARED_LIST_RESULT_VERSION,
          effectivePageSize: 100,
          hasMore,
          includeArchived: false,
          matchMode: 'substring',
          nextCursor: hasMore ? String(offset + records.length) : null,
          pageOffset: offset,
          parentScope: list.parentScope ?? null,
          ...(list.fieldFilters ? { fieldFilters: list.fieldFilters } : {}),
          projectedSearchValueCount: 0,
          returnedCount: records.length,
          totalCount: all.length,
        },
      };
    },
  } as never;
  const result = await stockBinReadModel({
    view,
    definition,
    arguments: { [scope]: company },
    result: { outcome: 'exact', records: balances } as never,
    gateway,
  });
  const out = (name: string) => definition.readModel!.resultFields[name]!;
  const named = Object.fromEntries(
    Object.entries(ids).map(([name, id]) => [id, name]),
  );
  return {
    reads,
    rows: result.records.map((row) =>
      Object.fromEntries(
        [
          ['location', f('posted_stock_balance_location_id')],
          ...STOCK_BIN_OUTPUTS.map((name) => [name, out(name)]),
        ].map(([name, id]) => {
          const value = row.values[id!];
          return [
            name,
            typeof value === 'string' ? (named[value] ?? value) : value,
          ];
        }),
      ),
    ),
  };
}

test('INV-BINS-1: stock at an archived bin is still in its warehouse; a location the read cannot place makes the whole-warehouse figure unknown, never smaller', async () => {
  const { rows, reads } = await binRead();
  assert.deepEqual(
    rows,
    [
      {
        location: 'wh',
        stock_warehouse: 'wh',
        stock_bin: null,
        warehouse_on_hand: '10',
        default_bin: 'b2',
        put_away_bin: 'b2',
      },
      {
        location: 'a1',
        stock_warehouse: 'wh',
        stock_bin: 'a1',
        warehouse_on_hand: '10',
        default_bin: 'b2',
        put_away_bin: 'b2',
      },
    ],
    'stock at an archived bin was dropped from its warehouse',
  );
  // Only the item's own locations are read, each by id: never a location list.
  assert.deepEqual(reads.filter((read) => read.startsWith('location')).sort(), [
    'location_get',
    'location_get',
    'location_get',
  ]);
  const lost = await binRead({ gone: 'b0000000-0000-4000-8000-000000000002' });
  assert.deepEqual(
    lost.rows.map((row) => [row.location, row.warehouse_on_hand]),
    [
      ['wh', null],
      ['a1', null],
    ],
    'a balance the read could not place was left out of its warehouse',
  );
  // An archived bin is still a place stock is in, but never a default bin:
  // a posting into it is refused.
  const archived = await binRead({
    archive: 'b0000000-0000-4000-8000-000000000003',
  });
  assert.deepEqual(
    archived.rows.map((row) => [row.default_bin, row.put_away_bin]),
    [
      [null, null],
      [null, null],
    ],
  );
});

test('INV-BINS-1: a withheld location, stock or default-bin read states no figure and offers no put-away', async () => {
  const expected = {
    location_get: {
      stock_warehouse: null,
      stock_bin: null,
      warehouse_on_hand: null,
      default_bin: null,
      put_away_bin: null,
    },
    posted_stock_balance_list: {
      stock_warehouse: 'wh',
      stock_bin: null,
      warehouse_on_hand: null,
      default_bin: 'b2',
      put_away_bin: 'b2',
    },
    item_default_bin_list: {
      stock_warehouse: 'wh',
      stock_bin: null,
      warehouse_on_hand: '10',
      default_bin: null,
      put_away_bin: null,
    },
  };
  for (const [deny, row] of Object.entries(expected)) {
    const { rows } = await binRead({ deny });
    assert.deepEqual(
      rows[0],
      { location: 'wh', ...row },
      `a withheld ${deny} read stated a figure`,
    );
  }
});

test("INV-BINS-1: a stock dependency that does not take the page's company is refused, never read across companies", async () => {
  await assert.rejects(
    binRead({
      catalog: (queries) => {
        const bins = queries.find(
          (query) => query.queryId === `${ns}:query.posted_stock_bin_list`,
        ) as { readModel: { queries: Record<string, { targetId: string }> } };
        // The default-bin list takes no company.
        bins.readModel.queries.stock!.targetId = `${ns}:query.item_default_bin_list`;
      },
    }),
    /Invalid stock bin read-model dependency/u,
    'an unscoped stock dependency was read',
  );
});

test('INV-BINS-1: an item in thousands of bins is read whole, page by page, and reads only its own locations', async () => {
  const { rows, reads } = await binRead({ many: 5_250 });
  assert.equal(rows.length, 5_250);
  assert.deepEqual(
    [...new Set(rows.map((row) => row.warehouse_on_hand))],
    ['5250'],
  );
  assert.equal(
    reads.filter((read) => read === 'posted_stock_balance_list').length,
    53,
  );
  // One warehouse, its default bin: two locations read, by id.
  assert.deepEqual(
    reads.filter((read) => read.startsWith('location')),
    ['location_get', 'location_get'],
  );
});
