import type { QueryFilterLoweringPlan } from '@north-star/canonical-model';
import type { AuthorizedStockRead } from '../../runtime/src/semantic-query-gateway.js';
import { createHash } from 'node:crypto';
import { escapeIdentifier, type PoolClient } from 'pg';
import {
  stockEngineRoles,
  stockField,
  stockMeasures,
  type StockProjection,
  type StockSource,
} from '../../canonical-model/src/stock-projection.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  SEMANTIC_QUERY_RESULT_VERSION,
  type SemanticRecordDto,
  type SemanticQueryExecutionRequest,
  type SemanticQueryResultEnvelope,
} from '../../runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  encodeSharedListCursor,
  SHARED_LIST_RESULT_VERSION,
  SharedListContractError,
} from '../../runtime/src/list-behavior/index.js';

type Measure = 'onHand' | 'reserved' | 'incoming' | 'demand';
type Row = Record<string, string | null | undefined>;
type Rows = Map<string, Row>;
type Position = {
  item: string;
  location: string | null;
  unusable: boolean;
  totals: Record<Measure, bigint>;
  withheld: Set<Measure>;
  detail: ImmutableJsonValue[];
};

type RenderFilter = (
  entity: StorageTargetPayloadV1['entities'][number],
  plan: QueryFilterLoweringPlan,
  values: unknown[],
  alias: undefined,
  parameters: Readonly<Record<string, ImmutableJsonValue>>,
) => string;
const restricts = (plan: QueryFilterLoweringPlan) =>
  plan.root.kind !== 'booleanPredicate' || !plan.root.value;

async function sourceRows(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  source: StockSource,
  tenant: string,
  env: string,
  company: string,
  read: AuthorizedStockRead,
  render: RenderFilter,
): Promise<Rows> {
  const entity = storage.entities.find((e) => e.entityId === source.entityId);
  if (!entity || Boolean(entity.legalEntity) !== source.company)
    throw new Error('Stock read scope disagrees with storage.');
  const fields = [...source.fieldIds, ...source.relationIds];
  const columns = fields.map((id, index) => {
    const column = source.fieldIds.includes(id)
      ? entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName
      : storage.relations.find(
          (r) => r.sourceEntityId === source.entityId && r.relationId === id,
        )?.relationColumn.physicalName;
    if (!column) throw new Error('Stock read role is missing from storage.');
    return escapeIdentifier(column) + '::text AS v' + String(index);
  });
  // Templates are pinned physical identifiers. All scope values are bound.
  const scope = entity.legalEntity
    ? ' AND ' + escapeIdentifier(entity.legalEntity.column) + ' = $3'
    : '';
  const values: unknown[] = entity.legalEntity
    ? [tenant, env, company]
    : [tenant, env];
  const predicates = read.filters.map((plan) =>
    render(entity, plan, values, undefined, read.parameters),
  );
  const narrowed = predicates.length
    ? ' AND (' + predicates.join(') AND (') + ')'
    : '';
  const { rows } = await client.query<Row>(
    'SELECT record_id::text AS id, ' +
      columns.join(', ') +
      ' FROM north_star_module.' +
      escapeIdentifier(entity.physicalTableName) +
      ' WHERE tenant_id = $1 AND environment_id = $2 AND archived_at IS NULL' +
      scope +
      narrowed +
      ' ORDER BY record_id',
    values,
  );
  return new Map(
    rows.map((r) => [
      r.id!,
      Object.fromEntries(fields.map((field, i) => [field, r['v' + String(i)]])),
    ]),
  );
}

// Every exact field in v6 has at most eighteen fractional digits.
const scale = 10n ** 18n;
function quantity(input: string | null | undefined) {
  if (!input || !/^-?\d+(?:\.\d{1,18})?$/u.test(input)) return null;
  const [whole, part = ''] = input.replace(/^-/u, '').split('.');
  const unsigned = BigInt(whole!) * scale + BigInt(part.padEnd(18, '0'));
  return input.startsWith('-') ? -unsigned : unsigned;
}
function decimal(n: bigint): string {
  const v = n < 0n ? -n : n;
  const fraction = (v % scale).toString().padStart(18, '0').replace(/0+$/u, '');
  return (
    (n < 0n ? '-' : '') + String(v / scale) + (fraction ? '.' + fraction : '')
  );
}

export async function readStockProjection(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: SemanticQueryExecutionRequest,
  plan: StockProjection,
  company: string,
  render: RenderFilter,
): Promise<SemanticQueryResultEnvelope> {
  const authorized = new Map(
    request.stockReadQueries?.map((read) => [read.queryId, read]),
  );
  const incomplete = new Set<string>();
  const engine = stockEngineRoles(plan.namespace);
  const restrictedEntry = request.filterPlans.some(restricts);
  const allowedPositions = new Set<string>();
  const rows = new Map<string, Rows>();
  for (const source of plan.sources) {
    const grant = authorized.get(source.queryId);
    if (!grant) continue;
    const entryFilter =
      restrictedEntry && source.entityId === engine.balances.entity;
    const read = entryFilter
      ? {
          ...grant,
          filters: [...grant.filters, ...request.filterPlans],
          parameters: { ...grant.parameters, ...request.parameterValues },
        }
      : grant;
    if (read.filters.some(restricts)) incomplete.add(source.entityId);
    const result = await sourceRows(
      client,
      storage,
      source,
      request.context.tenantId,
      request.context.environmentId,
      company,
      read,
      render,
    );
    if (entryFilter)
      for (const r of result.values())
        allowedPositions.add(
          JSON.stringify([
            r[engine.balances.item],
            r[engine.balances.location],
          ]),
        );
    const prior = rows.get(source.entityId);
    if (!prior) rows.set(source.entityId, result);
    else
      for (const [id, row] of prior) {
        const other = result.get(id);
        if (other) Object.assign(row, other);
        else prior.delete(id);
      }
  }
  // Multiple query roles on one type are complete only with every grant.
  for (const source of plan.sources)
    if (!authorized.has(source.queryId)) rows.delete(source.entityId);
  const ns = plan.namespace;
  const { items, locations, balances, holds, remaining } = stockEngineRoles(ns);
  const supplyDeclared = plan.lines.some((l) => l.kind === 'incoming');
  const global = new Set<Measure>();
  const positions = new Map<string, Position>();
  const byItem = new Map<string, Set<Measure>>();
  function add(
    kind: Measure,
    item: string | null | undefined,
    location: string | null | undefined,
    raw: string | null | undefined,
    unit: string | null | undefined,
    detail?: ImmutableJsonValue,
  ) {
    if (!item) {
      global.add(kind);
      return;
    }
    const master = rows.get(items.entity)?.get(item);
    const place = location ? rows.get(locations.entity)?.get(location) : null;
    const missingLocation = !!location && !place;
    const missingMaster = !master || missingLocation;
    // A readable demand line can identify a missing master only when the
    // corresponding master read was complete. Never expose a filtered ID.
    if (
      (missingMaster && kind !== 'demand') ||
      (!master && incomplete.has(items.entity)) ||
      (missingLocation && incomplete.has(locations.entity))
    ) {
      const withheld = byItem.get(item) ?? new Set<Measure>();
      withheld.add(kind);
      byItem.set(item, withheld);
      return;
    }
    const unusable = !!place && place[locations.status] !== locations.usable;
    if (unusable && kind !== 'demand') return;
    const key = JSON.stringify([item, location ?? null]);
    let pos = positions.get(key);
    if (!pos) {
      pos = {
        item,
        location: location ?? null,
        unusable,
        totals: { onHand: 0n, reserved: 0n, incoming: 0n, demand: 0n },
        withheld: new Set(),
        detail: [],
      };
      if (missingMaster) {
        pos.withheld.add('onHand');
        pos.withheld.add('reserved');
        if (supplyDeclared) pos.withheld.add('incoming');
      }
      positions.set(key, pos);
    }
    if (detail !== undefined) pos.detail.push(detail);
    const amount = quantity(raw);
    if (
      amount === null ||
      (kind !== 'onHand' && amount < 0n) ||
      !unit ||
      unit !== master?.[items.unit]
    )
      pos.withheld.add(kind);
    else pos.totals[kind] += amount;
  }
  const masterCoverage = rows.has(items.entity) && rows.has(locations.entity);
  const mastersNarrow =
    incomplete.has(items.entity) || incomplete.has(locations.entity);
  if (mastersNarrow || incomplete.has(balances.entity)) global.add('onHand');
  if (
    mastersNarrow ||
    incomplete.has(holds.entity) ||
    incomplete.has(remaining.entity)
  )
    global.add('reserved');
  const balanceRows = rows.get(balances.entity);
  if (!masterCoverage || !balanceRows) global.add('onHand');
  else
    for (const r of balanceRows.values())
      add(
        'onHand',
        r[balances.item],
        r[balances.location],
        r[balances.quantity],
        r[balances.unit],
      );
  const holdRows = rows.get(holds.entity),
    amounts = rows.get(remaining.entity);
  if (!masterCoverage || !holdRows || !amounts) global.add('reserved');
  else {
    const byHold = new Map<string, Row | null>();
    for (const r of amounts.values()) {
      const id = r[remaining.hold];
      if (!id) {
        global.add('reserved');
        continue;
      }
      byHold.set(id, byHold.has(id) ? null : r);
    }
    for (const [id, h] of holdRows) {
      if (h[holds.state] !== holds.active && h[holds.state] !== holds.partial)
        continue;
      const r = byHold.get(id);
      add(
        'reserved',
        h[holds.item],
        h[holds.location],
        r?.[remaining.quantity],
        r?.[remaining.unit] === h[holds.unit] ? h[holds.unit] : null,
      );
    }
  }
  for (const l of plan.lines) {
    if (mastersNarrow || incomplete.has(l.line) || incomplete.has(l.header))
      global.add(l.kind);
    const children = rows.get(l.line),
      headers = rows.get(l.header);
    if (!masterCoverage || !children || !headers) {
      global.add(l.kind);
      continue;
    }
    for (const [id, r] of children) {
      const headerId = l.parent ? r[l.parent] : id;
      const header = headerId ? headers.get(headerId) : undefined;
      if (!header) {
        global.add(l.kind);
        continue;
      }
      if (!l.openStates.includes(header[l.state] ?? '')) continue;
      add(
        l.kind,
        r[l.item],
        (l.headerLocation ? header : r)[l.location],
        r[l.quantity],
        r[l.unit],
        l.kind === 'demand'
          ? {
              entityId: l.line,
              recordId: id,
              headerEntityId: l.header,
              headerRecordId: headerId!,
              openQuantity: r[l.quantity] ?? null,
              unit: r[l.unit] ?? null,
              ...(l.date ? { neededBy: r[l.date] ?? null } : {}),
            }
          : undefined,
      );
    }
  }
  const fields = (keys: Set<Measure>) =>
    [...keys, ...(keys.size ? ['projected', 'shortage'] : [])]
      .map((k) => stockField(ns, k))
      .sort();
  const records: SemanticRecordDto[] = [];
  for (const [key, p] of positions) {
    if (restrictedEntry && !allowedPositions.has(key)) continue;
    const hidden = new Set([
      ...global,
      ...(byItem.get(p.item) ?? []),
      ...p.withheld,
    ]);
    const absent: Partial<Record<(typeof stockMeasures)[number], string>> = {};
    if (p.unusable) {
      // No supply at this location can cover demand, even if its quantity is hidden.
      for (const measure of ['onHand', 'reserved', 'incoming'] as const) {
        absent[measure] = 'location not usable';
        hidden.delete(measure);
      }
    } else if (p.location === null) {
      for (const measure of ['onHand', 'reserved'] as const) {
        absent[measure] = 'location not assigned';
        hidden.delete(measure);
      }
      absent.projected = absent.shortage = 'location not assigned';
    }
    if (!supplyDeclared) absent.incoming = 'not included';
    const withheldFieldIds = fields(hidden);
    const displayValues: Record<string, string> = {};
    const t = p.totals;
    const projected = t.onHand - t.reserved + t.incoming - t.demand;
    const values: Record<string, ImmutableJsonValue> = {
      [balances.item]: p.item,
      [balances.location]: p.location,
      [stockField(ns, 'lines')]: p.detail,
    };
    for (const field of stockMeasures) {
      const fieldId = stockField(ns, field);
      if (withheldFieldIds.includes(fieldId)) continue;
      const label = absent[field];
      if (label) {
        values[fieldId] = null;
        displayValues[fieldId] = label;
      } else if (field === 'projected') values[fieldId] = decimal(projected);
      else if (field === 'shortage')
        values[fieldId] = decimal(projected < 0n ? -projected : 0n);
      else values[fieldId] = decimal(t[field]);
    }
    const digest = createHash('sha256')
      .update(JSON.stringify([company, key]))
      .digest('hex');
    const recordId = [
      digest.slice(0, 8),
      digest.slice(8, 12),
      '8' + digest.slice(13, 16),
      '8' + digest.slice(17, 20),
      digest.slice(20, 32),
    ].join('-');
    records.push({
      entityId: request.definition.sourceEntityId,
      recordId,
      archived: false,
      revision: 1,
      values,
      ...(Object.keys(displayValues).length ? { displayValues } : {}),
      ...(withheldFieldIds.length ? { withheldFieldIds } : {}),
    });
  }
  const query = request.list?.query,
    queryId = request.definition.queryId;
  const args = request.arguments as Record<string, unknown> | null;
  const bad = () =>
    new SharedListContractError(
      'LIST_INPUT_MALFORMED',
      'Unsupported stock projection list arguments.',
      queryId,
    );
  const allowedArgs = new Set([
    request.definition.legalEntityScope!.operand.parameterId,
    'list',
    'includeArchived',
    'limit',
  ]);
  if (
    !args ||
    Object.keys(args).some((k) => !allowedArgs.has(k)) ||
    args.includeArchived === true ||
    (args.limit !== undefined &&
      (!Number.isSafeInteger(args.limit) || Number(args.limit) < 1))
  )
    throw bad();
  if (
    query &&
    (query.includeArchived ||
      query.parentScope ||
      query.referenceScope ||
      query.progress ||
      query.figures ||
      query.viewCounts ||
      query.beforeFilters ||
      query.relatedFilter ||
      query.referenceLabels ||
      query.relationLabels.length ||
      query.searchChildren ||
      query.sumField ||
      query.outputMode)
  )
    throw bad();
  const selected = records.filter((r) => {
    if (
      query?.fieldFilters?.some((f) => String(r.values[f.fieldId]) !== f.value)
    )
      return false;
    const needle = query?.search.trim().toLowerCase();
    return (
      !needle ||
      [balances.item, balances.location].some((f) => {
        const value = String(r.values[f] ?? '').toLowerCase();
        return query?.matchMode === 'prefix'
          ? value.startsWith(needle)
          : value.includes(needle);
      })
    );
  });
  selected.sort((a, b) => {
    for (const s of query?.sort ?? []) {
      const x = String(a.values[s.fieldId] ?? ''),
        y = String(b.values[s.fieldId] ?? '');
      if (x !== y)
        return (x < y ? -1 : 1) * (s.direction === 'ascending' ? 1 : -1);
    }
    return a.recordId < b.recordId ? -1 : 1;
  });
  const offset = query?.pageOffset ?? 0,
    limit =
      query?.effectivePageSize ??
      Math.min(
        request.definition.maximumResultCount,
        Number(args.limit ?? request.definition.maximumResultCount),
      );
  const page = selected.slice(offset, offset + limit),
    next = offset + page.length,
    more = next < selected.length;
  return {
    kind: 'semanticQueryResult',
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
    outcome: 'exact',
    queryId,
    records: page,
    unsupportedReason: null,
    stockCoverage: {
      incoming: supplyDeclared ? 'included' : 'not included',
      hasMore: more,
      withheldFieldIds: fields(global),
      description: plan.description,
    },
    ...(query
      ? {
          listCoverage: {
            schemaVersion: SHARED_LIST_RESULT_VERSION,
            totalCount: selected.length,
            returnedCount: page.length,
            pageOffset: offset,
            requestedPageSize: query.requestedPageSize,
            effectivePageSize: limit,
            truncatedByMaximum: query.truncatedByMaximum,
            hasMore: more,
            nextCursor: more
              ? encodeSharedListCursor(queryId, query, next)
              : null,
            matchMode: query.matchMode,
            search: query.search,
            sort: query.sort,
            includeArchived: false,
            parentScope: null,
            projectedSearchValueCount: query.search.trim() ? 2 : 0,
            ...(query.fieldFilters ? { fieldFilters: query.fieldFilters } : {}),
          },
        }
      : {}),
  };
}
