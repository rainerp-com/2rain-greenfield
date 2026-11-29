import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalize,
  CanonicalIdSchema,
  normalizeApplicationPackage,
  VersionedAuthoredApplicationPackageSchema,
} from '../../packages/canonical-model/src/index.js';
import {
  bindStockProjection,
  stockCatalogMatches,
  stockEngineRoles,
  stockField,
  stockQueryId,
  STOCK_PROJECTION_QUERY_READER,
} from '../../packages/canonical-model/src/stock-projection.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  base,
  compileStock,
  ns,
  ref,
  retained,
  stockFixture,
} from '../helpers/stock-projection-fixture.js';

test('stock declarations compile one ordinary query and verify its source pins', () => {
  const def = stockFixture(),
    bound = bindStockProjection(normalizeApplicationPackage(def));
  assert.ok(bound.plan, bound.problem);
  assert.equal(bound.plan.lines.length, 2);
  assert.ok(bound.plan.lines[0]!.headerLocation);
  // An ordinary authored list can select and display the computed shortage.
  const example = def.surfaces.find((s) => s.list)!;
  const engine = stockEngineRoles(ns);
  const anchor = def.queries.find(
    (q) => q.sourceEntity.targetId === engine.balances.entity,
  )!;
  const surface = {
    kind: example.kind,
    schemaVersion: example.schemaVersion,
    archetype: 'list',
    surfaceRole: 'list',
    module: anchor.module,
    surfaceId: ref('surface.parts_shortage'),
    label: 'Parts shortage',
    dataSource: { ...example.dataSource, targetId: stockQueryId(ns) },
    slots: example.slots
      .filter((slot) => slot.slot !== 'savedViews')
      .map((slot, i) => ({
        ...slot,
        slotId: ref('slot.parts_shortage_' + String(i)),
      })),
    statusRoles: [],
    list: {
      kind: 'surfaceList',
      schemaVersion: 'v6',
      pageSize: 20,
      columns: [
        {
          columnId: ref('list_column.parts_part'),
          label: 'Part',
          orderKey: 10,
          field: engine.balances.item,
          role: 'title',
          priority: 0,
          sortable: true,
        },
        {
          columnId: ref('list_column.parts_shortage'),
          label: 'Shortage',
          orderKey: 20,
          field: stockField(ns, 'shortage'),
          role: 'value',
          priority: 1,
          sortable: false,
        },
      ],
      defaultSort: [
        { columnId: ref('list_column.parts_part'), direction: 'ascending' },
      ],
      views: [],
      filters: [],
    },
  };
  const authored = VersionedAuthoredApplicationPackageSchema.parse({
    ...def,
    surfaces: [...def.surfaces, surface],
  });
  assert.ok(authored.languageVersion === 'v6');
  const result = compileStock(authored);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  const family = result.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  )!;
  assert.equal(
    family.requiredRuntimeCapability.minimumVersion,
    STOCK_PROJECTION_QUERY_READER,
  );
  const payload = result.bundle.artifacts
    .map(
      (a) =>
        JSON.parse(Buffer.from(a.canonicalBytes).toString()) as {
          kind?: string;
          queries?: { queryId: string; stockProjection?: unknown }[];
        },
    )
    .find((a) => a.kind === 'queryCatalogPayload')!;
  const queries = payload.queries!.filter((q) => q.stockProjection);
  assert.equal(queries.length, 1);
  assert.equal(queries[0]!.queryId, stockQueryId(ns));
  assert.ok(stockCatalogMatches(normalizeApplicationPackage(def), payload));
  delete queries[0]!.stockProjection;
  assert.equal(
    stockCatalogMatches(normalizeApplicationPackage(def), payload),
    false,
  );
});
test('overlapping declarations cannot count a typed line twice', () => {
  const def = stockFixture(false);
  def.stockSupplies = [
    { ...def.stockDemands![0]!, id: ref('declaration.duplicate') },
  ];
  const result = compileStock(def);
  assert.equal(
    result.status,
    'failed',
    'overlapping declarations were admitted',
  );
  assert.match(
    JSON.stringify(result.status === 'failed' ? result.diagnostics : []),
    /Overlapping stock declarations/u,
    'overlapping declarations were admitted',
  );
});
test('demand refuses a line targeted by a declared hold relation', () => {
  const def = stockFixture(false);
  const holds = stockEngineRoles(ns).holds.entity;
  const link = def.relations.find((r) => r.sourceEntity.targetId === holds)!;
  const parent = def.relations.find(
    (r) => r.relationId === ref('relation.custom_ticket_lines_parent'),
  )!;
  def.relations.push({
    ...link,
    orderKey: 999,
    relationId: CanonicalIdSchema.parse(ref('relation.fixture_allocation')),
    required: false,
    targetEntity: parent.sourceEntity,
  });
  assert.match(
    bindStockProjection(normalizeApplicationPackage(def)).problem ?? '',
    /require own-hold netting/u,
    'hold-owning demand was admitted',
  );
  def.stockSupplies = def.stockDemands;
  delete def.stockDemands;
  assert.ok(bindStockProjection(normalizeApplicationPackage(def)).plan);

  // The installed engine already points to this line family. Binding rejects
  // it before resolving the demand's quantity and location roles.
  const installed = stockFixture(false);
  installed.stockDemands = [
    {
      ...installed.stockDemands![0]!,
      lineRelation: ref('relation.sales_order_line_order'),
      openStates: [ref('state.sales_order_released')],
    },
  ];
  const result = compileStock(installed);
  assert.ok(result.status === 'failed');
  assert.match(JSON.stringify(result.diagnostics), /require own-hold netting/u);
});
test('a declared source list filter cannot be ignored by a stock read', () => {
  const def = stockFixture(false);
  const source = def.queries.find(
    (q) =>
      q.queryType === 'list' &&
      q.sourceEntity.targetId === ref('entity.custom_ticket_lines'),
  )!;
  source.filter = {
    kind: 'booleanPredicate',
    schemaVersion: 'v6',
    value: false,
  };
  const result = compileStock(def);
  assert.ok(result.status === 'failed', 'a filtered stock source was admitted');
  assert.match(
    JSON.stringify(result.diagnostics),
    /unfiltered company-scoped direct list/u,
  );
});
test('stock declarations refuse wrong role classes, missing roles, lifecycle states and target families', () => {
  for (const [patch, reason] of [
    [
      { openQuantityField: ref('field.custom_ticket_lines_unit') },
      /exact number/u,
    ],
    [{ unitField: ref('field.custom_ticket_lines_open') }, /base unit/u],
    [{ neededBy: ref('field.custom_ticket_lines_open') }, /civil date/u],
    [{ openStates: [ref('state.unknown')] }, /lifecycle/u],
    [
      { itemLink: ref('relation.custom_ticket_lines_parent') },
      /registered item/u,
    ],
    [
      { locationLink: ref('relation.custom_ticket_lines_part') },
      /registered item/u,
    ],
  ] as const) {
    const def = stockFixture(false);
    Object.assign(def.stockDemands![0]!, patch);
    assert.match(
      bindStockProjection(normalizeApplicationPackage(def)).problem ?? '',
      reason,
    );
  }
  const def = stockFixture(false);
  assert.throws(() =>
    normalizeApplicationPackage({
      ...def,
      stockDemands: def.stockDemands!.map(({ unitField, ...rest }) => {
        void unitField;
        return rest;
      }),
    }),
  );
});
test('omitting stock sources preserves the retained definition, catalogs and release digest byte for byte', () => {
  const result = compileStock(
    base,
    retained.applications.at(-2)?.compiled ?? retained.bootstrap.compiled,
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  const expected = retained.applications.at(-1)!;
  assert.equal(
    canonicalize(normalizeApplicationPackage(base)),
    Buffer.from(expected.normalizedDefinitionBytes).toString(),
  );
  assert.ok(
    Buffer.from(result.bundle.releaseManifestBytes).equals(
      Buffer.from(expected.compiled.bundle.releaseManifestBytes),
    ),
    'the retained release manifest changed',
  );
  for (const artifact of result.bundle.artifacts)
    assert.ok(
      Buffer.from(artifact.canonicalBytes).equals(
        Buffer.from(
          expected.compiled.bundle.artifacts.find(
            (a) => a.contentHash === artifact.contentHash,
          )!.canonicalBytes,
        ),
      ),
      artifact.contentHash,
    );
});
