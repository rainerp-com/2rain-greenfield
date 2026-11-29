import { stockId as id, type Declaration } from './stock-projection-schema.js';
import { z } from 'zod';
import engine from '../contracts/stock-position.v1.json' with { type: 'json' };
import { canonicalize } from './canonicalize.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import type {
  V6AuthoredApplicationPackage,
  CanonicalId,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';

export const STOCK_PROJECTION_QUERY_READER = 10;
export function hasStockProjection(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('stockDemands' in value || 'stockSupplies' in value)
  );
}
export function normalizedStockSources(sources: Declaration[]) {
  return sources
    .map((s) => ({ ...s, openStates: [...s.openStates].sort() }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
// Engine roles are stable IDs in the composed release namespace. No source
// entity or link is inferred from a label, suffix, or from another document.
export function stockEngineRoles(ns: string) {
  function qualify<K extends string>(
    row: Record<K, string>,
  ): Record<K, string> {
    return Object.fromEntries(
      Object.entries<string>(row).map(([role, local]) => [
        role,
        ns + ':' + local,
      ]),
    ) as Record<K, string>;
  }
  return {
    items: qualify(engine.items),
    locations: qualify(engine.locations),
    balances: qualify(engine.balances),
    holds: qualify(engine.holds),
    remaining: qualify(engine.remaining),
  };
}
export const stockQueryId = (ns: string) => ns + ':query.stock_projection';
export const stockMetric = (ns: string, key: string) =>
  ns + ':metric.stock_projection_' + key;
export const stockMeasures = [
  'onHand',
  'reserved',
  'incoming',
  'demand',
  'projected',
  'shortage',
] as const;
export function stockField(ns: string, key: string) {
  return stockMetric(
    ns,
    key.replace(/[A-Z]/gu, (c) => '_' + c.toLowerCase()),
  );
}

/** Computed columns offered to declared lists, compositions and query discovery. */
export function stockOutputIds(
  definition: unknown,
  namespace: string,
  queryId: string,
) {
  return hasStockProjection(definition) && queryId === stockQueryId(namespace)
    ? [...stockMeasures, 'lines'].map((key) => stockField(namespace, key))
    : [];
}
// Normalization supplies literal true for an omitted authored filter.
function unfilteredList(filter: unknown) {
  return inspectPredicateForExecution(filter).reason === 'literal-true';
}
/** Materialize a normal list query, so views can reference its ID during normalization. */
export function declareStockQuery(def: V6AuthoredApplicationPackage) {
  const ns = def.package.namespace;
  const registry = stockEngineRoles(ns);
  const queries = def.queries.toSorted((a, b) =>
    a.queryId < b.queryId ? -1 : a.queryId > b.queryId ? 1 : 0,
  );
  const anchor = queries.find(
    (q) =>
      q.queryId !== stockQueryId(ns) &&
      (q.lifecycle === undefined || q.lifecycle === 'active') &&
      q.sourceEntity.targetId === registry.balances.entity &&
      q.queryType === 'list' &&
      (q.filter === undefined || unfilteredList(q.filter)) &&
      [registry.balances.item, registry.balances.location].every((id) =>
        q.selections.some((s) => s.field.targetId === id),
      ) &&
      q.tier === 'q0' &&
      !q.readModel &&
      q.legalEntityScope?.cardinality === 'exactlyOne',
  );
  const entry = queries.find(
    (q) =>
      (q.lifecycle === undefined || q.lifecycle === 'active') &&
      q.sourceEntity.targetId === registry.items.entity &&
      q.queryType === 'list' &&
      (q.filter === undefined || unfilteredList(q.filter)) &&
      !q.legalEntityScope &&
      q.tier === 'q0' &&
      !q.readModel,
  );
  if (!anchor || anchor.queryType !== 'list' || !entry) return;
  const parameterId = (ns +
    ':parameter.stock_projection_legal_entity_scope') as CanonicalId;
  const queryId = stockQueryId(ns) as CanonicalId;
  const query = {
    kind: anchor.kind,
    schemaVersion: anchor.schemaVersion,
    module: anchor.module,
    sourceEntity: anchor.sourceEntity,
    queryId,
    queryType: 'list' as const,
    tier: 'q0' as const,
    permission: entry.permission,
    maximumResultCount: anchor.maximumResultCount,
    parameters: [
      {
        kind: 'queryParameterDefinition' as const,
        schemaVersion: 'v6' as const,
        orderKey: 10,
        parameterId,
      },
    ],
    legalEntityScope: {
      ...anchor.legalEntityScope!,
      operand: { ...anchor.legalEntityScope!.operand, parameterId },
    },
    selections: anchor.selections
      .filter((s) =>
        [registry.balances.item, registry.balances.location].includes(
          s.field.targetId,
        ),
      )
      .sort((a, b) => (a.field.targetId < b.field.targetId ? -1 : 1))
      .map((s, i) => ({
        ...s,
        selectionId: (ns +
          ':selection.stock_projection_' +
          String(i)) as CanonicalId,
      })),
  };
  if (!def.queries.some((q) => q.queryId === queryId)) def.queries.push(query);
}

const sourceSchema = z.strictObject({
  entityId: id,
  queryId: id,
  fieldIds: z.array(id),
  relationIds: z.array(id),
  company: z.boolean(),
});
const lineSchema = z.strictObject({
  kind: z.enum(['demand', 'incoming']),
  id,
  line: id,
  header: id,
  parent: id.nullable(),
  item: id,
  location: id,
  headerLocation: z.boolean(),
  unit: id,
  quantity: id,
  date: id.nullable(),
  state: id,
  openStates: z.array(id).min(1),
});
export const StockProjectionSchema = z.strictObject({
  namespace: z.string(),
  sources: z.array(sourceSchema),
  lines: z.array(lineSchema).min(1),
  description: z.string(),
});
export type StockProjection = z.infer<typeof StockProjectionSchema>;
export type StockSource = StockProjection['sources'][number];
type Binding =
  | { plan: StockProjection | null; problem?: never }
  | { problem: string; plan?: never };

export function bindStockProjection(
  def: VersionedNormalizedApplicationPackage,
): Binding {
  if (def.languageVersion !== 'v6' || !hasStockProjection(def))
    return { plan: null };
  const ns = def.package.namespace,
    registry = stockEngineRoles(ns);
  const projectionId = stockQueryId(ns);
  const projection = def.queries.find((q) => q.queryId === projectionId);
  if (
    !def.capabilityRequirements.some(
      (c) =>
        c.capabilityId === engine.capabilityId &&
        c.supportStatus === 'supported',
    ) ||
    projection?.queryType !== 'list' ||
    projection.tier !== 'q0' ||
    projection.lifecycle !== 'active' ||
    projection.readModel ||
    projection.sourceEntity.targetId !== registry.balances.entity ||
    projection.legalEntityScope?.cardinality !== 'exactlyOne' ||
    inspectPredicateForExecution(projection.filter).outcome !== 'accepted'
  )
    return {
      problem:
        'The projection requires its registered engine and a direct one-company list.',
    };
  const queries = def.queries;
  const sources: StockSource[] = [];
  const lines: StockProjection['lines'] = [];
  // Each role set retains its own permission, including two declarations of
  // the same type that use different fields.
  function source(
    entityId: string,
    fieldIds: string[],
    relationIds: string[],
    company: boolean,
  ) {
    const query = queries.find(
      (q) =>
        q.queryId !== projectionId &&
        q.sourceEntity.targetId === entityId &&
        q.queryType === 'list' &&
        q.lifecycle === 'active' &&
        !q.readModel &&
        q.tier === 'q0' &&
        (company
          ? q.legalEntityScope?.cardinality === 'exactlyOne'
          : !q.legalEntityScope) &&
        unfilteredList(q.filter) &&
        fieldIds.every((f) => q.selections.some((s) => s.field.targetId === f)),
    );
    if (!query) return false;
    const prior = sources.find(
      (s) => s.entityId === entityId && s.queryId === query.queryId,
    );
    if (prior) {
      prior.fieldIds = [...new Set([...prior.fieldIds, ...fieldIds])].sort();
      prior.relationIds = [
        ...new Set([...prior.relationIds, ...relationIds]),
      ].sort();
    } else
      sources.push({
        entityId,
        queryId: query.queryId,
        fieldIds: [...fieldIds].sort(),
        relationIds: [...relationIds].sort(),
        company,
      });
    return true;
  }
  const { items, locations, balances, holds, remaining } = registry;
  if (
    !source(items.entity, [items.unit], [], false) ||
    !source(locations.entity, [locations.status], [], false) ||
    !source(
      balances.entity,
      [balances.item, balances.location, balances.unit, balances.quantity],
      [],
      true,
    ) ||
    !source(
      holds.entity,
      [holds.item, holds.location, holds.unit, holds.state],
      [],
      true,
    ) ||
    !source(
      remaining.entity,
      [remaining.quantity, remaining.unit],
      [remaining.hold],
      true,
    )
  )
    return {
      problem: 'The engine stock roles require unfiltered direct source lists.',
    };
  const relation = (rid: string) =>
    def.relations.find(
      (r) =>
        r.relationId === rid &&
        r.lifecycle === 'active' &&
        r.cardinality === 'manyToOne',
    );
  const seen = new Set<string>();
  for (const [kind, declarations] of [
    ['demand', def.stockDemands],
    ['incoming', def.stockSupplies],
  ] as const) {
    for (const d of declarations ?? []) {
      const parent = 'lineRelation' in d ? relation(d.lineRelation) : undefined;
      if (
        'lineRelation' in d &&
        (!parent ||
          parent.ownership !== 'parentScopedChild' ||
          !parent.required)
      )
        return { problem: 'Choose a required parent-scoped line relation.' };
      const line = 'entity' in d ? d.entity : parent!.sourceEntity.targetId;
      if (
        kind === 'demand' &&
        def.relations.some(
          (r) =>
            r.lifecycle === 'active' &&
            r.sourceEntity.targetId === holds.entity &&
            r.targetEntity.targetId === line,
        )
      )
        return {
          problem: 'Demand lines that can own holds require own-hold netting.',
        };
      const header = parent?.targetEntity.targetId ?? line;
      const machine = def.stateMachines.find(
        (m) => m.entity.targetId === header && m.lifecycle === 'active',
      );
      if (
        !machine ||
        !d.openStates.every((s) => machine.states.some((v) => v.stateId === s))
      )
        return {
          problem: 'Open states must belong to the stored header lifecycle.',
        };
      if (
        seen.has(d.id) ||
        lines.some(
          (l) =>
            l.line === line &&
            (l.parent !== (parent?.relationId ?? null) ||
              l.openStates.some((s) => d.openStates.includes(s))),
        )
      )
        return {
          problem:
            'Overlapping stock declarations could count one typed line twice.',
        };
      seen.add(d.id);
      const item = relation(d.itemLink),
        location = relation(d.locationLink);
      if (
        item?.sourceEntity.targetId !== line ||
        item.targetEntity.targetId !== items.entity ||
        !location ||
        ![line, header].includes(location.sourceEntity.targetId) ||
        location.targetEntity.targetId !== locations.entity
      )
        return {
          problem: 'Choose links to the registered item and location families.',
        };
      const field = (fid: string) =>
        def.fields.find(
          (f) =>
            f.fieldId === fid &&
            f.entity.targetId === line &&
            f.lifecycle === 'active',
        )?.fieldType.kind;
      const logical = (fid: string) =>
        def.logicalFields?.find((f) => f.fieldId === fid)?.logicalType;
      if (
        !['integerFieldType', 'exactDecimalFieldType'].includes(
          field(d.openQuantityField) ?? '',
        ) ||
        logical(d.openQuantityField) === 'money' ||
        def.entities.some((e) =>
          e.reportSource?.amounts?.some(
            (a) => a.fieldId === d.openQuantityField,
          ),
        ) ||
        field(d.unitField) !== 'textFieldType' ||
        (logical(d.unitField) && logical(d.unitField) !== 'text') ||
        (d.neededBy && field(d.neededBy) !== 'dateFieldType')
      )
        return {
          problem:
            'Choose an exact number, a base unit text role and an optional civil date.',
        };
      const headerLocation = location.sourceEntity.targetId !== line;
      const state = machine.stateField.fieldId;
      if (
        !source(
          line,
          [
            d.openQuantityField,
            d.unitField,
            ...(d.neededBy ? [d.neededBy] : []),
            ...(!parent ? [state] : []),
          ],
          [
            d.itemLink,
            ...(!headerLocation ? [d.locationLink] : []),
            ...(parent ? [parent.relationId] : []),
          ],
          true,
        ) ||
        (parent &&
          !source(
            header,
            [state],
            headerLocation ? [d.locationLink] : [],
            true,
          ))
      )
        return {
          problem:
            'Each stock source requires an unfiltered company-scoped direct list selecting its roles.',
        };
      lines.push({
        kind,
        id: d.id,
        line,
        header,
        parent: parent?.relationId ?? null,
        item: d.itemLink,
        location: d.locationLink,
        headerLocation,
        unit: d.unitField,
        quantity: d.openQuantityField,
        date: d.neededBy ?? null,
        state,
        openStates: d.openStates,
      });
    }
  }
  return {
    plan: {
      namespace: ns,
      sources,
      lines,
      description:
        'Current open quantities. Partial completion may overstate demand until the open quantity is updated.',
    },
  };
}
export function stockCatalogMatches(
  def: VersionedNormalizedApplicationPackage,
  catalog: unknown,
) {
  const bound = bindStockProjection(def);
  const rows =
    (
      catalog as
        | { queries?: { queryId: string; stockProjection?: unknown }[] }
        | undefined
    )?.queries ?? [];
  if (!Array.isArray(rows)) return false;
  const actual = rows.filter((q) => q.stockProjection !== undefined);
  if (!bound.plan) return !bound.problem && actual.length === 0;
  const projectionId = stockQueryId(bound.plan.namespace);
  if (
    actual.length !== 1 ||
    actual[0]!.queryId !== projectionId ||
    canonicalize(actual[0]!.stockProjection) !== canonicalize(bound.plan)
  )
    return false;
  // A hash-consistent substituted permission or scope must not authorize the
  // rows behind an otherwise unchanged position.
  const inputs = new Set([
    projectionId,
    ...bound.plan.sources.map((s) => s.queryId),
  ]);
  return [...inputs].every((id) => {
    const expected = def.queries.find((q) => q.queryId === id);
    const pinned = rows.find((q) => q.queryId === id) as
      Record<string, unknown> | undefined;
    return (
      expected &&
      pinned &&
      expected.queryType === 'list' &&
      pinned.queryType === 'list' &&
      pinned.tier === 'q0' &&
      pinned.lifecycle === 'active' &&
      !pinned.readModel &&
      pinned.sourceEntityId === expected.sourceEntity.targetId &&
      pinned.permissionId === expected.permission.targetId &&
      canonicalize(pinned.filter) === canonicalize(expected.filter) &&
      canonicalize(pinned.legalEntityScope ?? null) ===
        canonicalize(
          ('legalEntityScope' in expected && expected.legalEntityScope) || null,
        )
    );
  });
}
