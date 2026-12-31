/**
 * MADE-PLAN-1: what the page "Plan for made parts" reads beside the Buying
 * worklist's own figures: the days open lines are needed, the records that make
 * something and have not finished, and the parts lists. The arithmetic is
 * `canonical-model/src/made-plan.ts`; the press is `buying-orders.ts`, whose
 * keys and marks hold "never twice" for both.
 *
 * It reads with the signed-in person's own rights: one kind of record they may
 * not read, and there is no plan, for something would be missing without a word.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  exactDecimal,
  exactUnits,
  inOwnUnit,
} from '../../canonical-model/src/buying-orders.js';
import {
  itemFlowsOf,
  type ItemFlowRead,
} from '../../canonical-model/src/item-flow.js';
import { lineStockPosition } from '../../canonical-model/src/line-stock.js';
import {
  madePlanOf,
  makingLists,
  type MadePlan,
  type MadePlanRead,
  type PlanList,
  type PlanMake,
  type PlanNeed,
} from '../../canonical-model/src/made-plan.js';
import { neededOnOf } from '../../canonical-model/src/enough.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { askingStagesIn } from './first-stage.js';
import {
  frozenLineStockBindings,
  linePartsSql,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import { readLinesOf, slipLinesOf } from './line-stock-hold.js';
import { fieldOf, getOf, queryOf } from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';
import { unitCode, unitFactors } from './unit-factors-read.js';

type Row = Record<string, unknown>;
type Queries = Pick<
  SemanticQueryGateway,
  | 'invoke'
  | 'previewEligibility'
  | 'previewOwnRecordsOnly'
  | 'previewWithheldFields'
>;

/** Lines of one kind read for one plan. More are never left out in silence. */
const MOST_LINES = 20_000;
const tooMany = (what: string) =>
  `This company has more than ${String(MOST_LINES)} ${what}, more than one plan reads. Close or archive what is finished.`;

/** Where the records that make something are stored, and their stages. */
export interface MakingShape extends MadePlan {
  readonly entityId: string;
  readonly lineEntityId: string;
  readonly open: ReadonlySet<string>;
  /** The stage a new one starts in, as the design names it. */
  readonly before: ReadonlySet<string>;
  /** Goods it finished stand in stock already and are counted. */
  readonly finishes: boolean;
}
export function makingShape(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): MakingShape | null {
  const plan = madePlanOf(view.projections.surface.payload);
  const parent =
    plan &&
    target.relations.find((r) => r.relationId === plan.flow.parentRelationId);
  if (!plan || !parent) return null;
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  return {
    ...plan,
    neededOn: neededOnOf(view.projections.surface.payload),
    open: new Set(
      askingStagesIn(view, target, parent.targetEntityId, plan.flow.states),
    ),
    before: new Set(plan.draft === undefined ? [] : [plan.draft]),
    entityId: parent.targetEntityId,
    lineEntityId: parent.sourceEntityId,
    finishes: (operations ?? []).some((o) => {
      const block = o.documentPosting as Row | undefined;
      return (
        o.lifecycle !== 'retired' &&
        block?.gathers !== undefined &&
        target.relations.find(
          (r) => r.relationId === (block.roles as Row).costObject,
        )?.targetEntityId === parent.targetEntityId
      );
    }),
  };
}

const live = (storage: LineStockStorage, alias: string, company: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
        AND ${alias}.environment_id = north_star_internal.trusted_environment_id()
        AND ${alias}.${company}`;

interface Making {
  readonly id: string;
  readonly name: string | null;
  readonly item: string;
  readonly quantity: string;
  readonly day: string | null;
  readonly state: string;
  readonly finished: string;
}
/** The records on the way to be made, or being made, of these items or any. */
export async function makingOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  shape: MakingShape,
  company: string,
  itemIds: readonly string[] | null,
): Promise<Making[]> {
  const storage = new LineStockStorage(target);
  const h = storage.entity(shape.entityId);
  const state = `h.${storage.column(h, shape.flow.stateFieldId)}::text`;
  const { rows } = await client.query<Making>(
    `SELECT m.*, trim_scale(${shape.finishes ? `(SELECT f.finished FROM north_star_internal.stock_finished_by($1::uuid, $3::text, ARRAY[m.id::uuid]) f)` : '0::numeric'})::text AS finished
       FROM (SELECT h.${storage.id(h)}::text AS id,
                    h.${storage.column(h, shape.name)}::text AS name,
                    h.${storage.relation(h, shape.makes)}::text AS item,
                    trim_scale(h.${storage.column(h, shape.quantity)}::numeric)::text AS quantity,
                    ${shape.due ? `h.${storage.column(h, shape.due)}::text` : 'NULL::text'} AS day,
                    ${state} AS state
               FROM ${storage.table(h)} h
              WHERE ${live(storage, 'h', `${storage.company(h)} = $1::uuid`)}
                AND h.${storage.archived(h)} IS NULL
                AND ${state} = ANY($2::text[])
                AND h.${storage.relation(h, shape.makes)} IS NOT NULL
                AND h.${storage.column(h, shape.quantity)} > 0
                AND $3::text IS NOT NULL
                AND ($4::uuid[] IS NULL OR h.${storage.relation(h, shape.makes)} = ANY($4::uuid[]))
              ORDER BY 1
              LIMIT ${String(MOST_LINES + 1)}) m`,
    [company, [...shape.before, ...shape.open], shape.entityId, itemIds],
  );
  return rows;
}

/** One word for what is being made of an item, whoever started it. */
export async function makingMarks(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  shape: MakingShape,
  company: string,
  itemIds: readonly string[],
): Promise<(itemId: string) => string> {
  const rows = await makingOf(client, target, shape, company, itemIds);
  return (itemId) =>
    createHash('sha256')
      .update(
        JSON.stringify(
          rows
            .filter((r) => r.item === itemId)
            .map((r) => [r.id, r.quantity, r.finished, r.state]),
        ),
      )
      .digest('hex')
      .slice(0, 32);
}

interface Line {
  readonly line: string;
  readonly host: string;
  readonly host_name: string | null;
  readonly state: string;
  readonly item: string;
  readonly quantity: string | null;
  readonly settled: string;
  readonly unit: string | null;
  readonly day: string | null;
}
interface Demand {
  readonly flow: ItemFlowRead;
  readonly entityId: string;
  readonly lineEntityId: string;
  readonly states: readonly string[];
}

const hasColumn = (
  target: StorageTargetPayloadV1,
  entityId: string,
  fieldId: string | undefined,
) =>
  fieldId !== undefined &&
  !!target.entities
    .find((e) => e.entityId === entityId)
    ?.columns.some((c) => c.canonicalFieldId === fieldId);

/** The field that holds the unit of a line: only where the design says so.
 * Without one a line is in its item's own unit, as taking it counts. */
const unitNamedBy = (catalog: unknown, demand: Demand) =>
  frozenLineStockBindings(catalog).find(
    ({ binding: { host } }) =>
      host.entity === demand.entityId &&
      host.lineEntity === demand.lineEntityId,
  )?.binding.host.unit;

async function linesOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  demand: Demand,
  company: string,
  neededOn: string | undefined,
  unit: string | undefined,
): Promise<Line[]> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(demand.lineEntityId);
  const host = storage.entity(demand.entityId);
  const { flow } = demand;
  const measure = hasColumn(target, demand.lineEntityId, unit)
    ? `l.${storage.column(line, unit!)}::text`
    : 'NULL::text';
  const name = fieldOf(demand.entityId, 'name');
  const day = hasColumn(target, demand.lineEntityId, neededOn)
    ? `l.${storage.column(line, neededOn!)}::text`
    : hasColumn(target, demand.entityId, neededOn)
      ? `h.${storage.column(host, neededOn!)}::text`
      : 'NULL::text';
  const state = `h.${storage.column(host, flow.stateFieldId)}::text`;
  const { rows } = await client.query<Line>(
    `SELECT l.${storage.id(line)}::text AS line, h.${storage.id(host)}::text AS host,
            ${hasColumn(target, demand.entityId, name) ? `h.${storage.column(host, name)}::text` : 'NULL::text'} AS host_name,
            ${state} AS state,
            l.${storage.relation(line, flow.itemRelationId)}::text AS item,
            trim_scale(greatest(l.${storage.column(line, flow.quantityFieldId)}::numeric, 0))::text AS quantity,
            ${flow.settledFieldId ? `trim_scale(greatest(coalesce(l.${storage.column(line, flow.settledFieldId)}::numeric, 0), 0))::text` : `'0'`} AS settled,
            nullif(trim(${measure}), '') AS unit,
            ${day} AS day
       FROM ${storage.table(line)} l
       JOIN ${storage.table(host)} h
         ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
        AND h.${storage.company(host)} = l.${storage.company(line)}
        AND h.${storage.id(host)} = l.${storage.relation(line, flow.parentRelationId)}
      WHERE ${live(storage, 'l', `${storage.company(line)} = $1::uuid`)}
        AND l.${storage.archived(line)} IS NULL
        AND h.${storage.archived(host)} IS NULL
        AND l.${storage.relation(line, flow.itemRelationId)} IS NOT NULL
        AND NOT ${linePartsSql(storage, demand.lineEntityId, 'l')}
        AND ${state} = ANY($2::text[])
      ORDER BY 1
      LIMIT ${String(MOST_LINES + 1)}`,
    [company, demand.states],
  );
  return rows;
}

/** What of each of these lines is still to be taken. */
export async function takenOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  operationId: string,
  company: string,
  hostIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const bound = frozenLineStockBindings(catalog).find(
    (b) => b.operationId === operationId,
  );
  if (!bound) throw new Error(`made plan is missing ${operationId}`);
  if (!hostIds.length) return new Map();
  const storage = new LineStockStorage(target);
  const lines = await readLinesOf(
    client,
    target,
    storage,
    bound.binding,
    company,
    { hostIds },
  );
  const slips = await slipLinesOf(
    client,
    target,
    storage,
    catalog,
    operationId,
    bound.binding,
    lineStockMachines(catalog, operationId, bound.binding),
    hostIds,
    company,
  );
  const { lines: standing } = lineStockPosition(
    lines.map((l) => ({
      lineId: l.id,
      lineNumber: Number(l.number),
      itemId: l.item,
      stocked: l.stocked,
      direct: l.direct,
      quantity: l.quantity,
    })),
    slips.filter((s) => s.slipState === 'taken'),
  );
  return new Map(standing.map((s) => [s.lineId, s.outstanding]));
}

async function listsOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  company: string,
): Promise<PlanList[] | { readonly refused: string }> {
  const storage = new LineStockStorage(target);
  const found: PlanList[] = [];
  for (const { binding } of makingLists(view.projections.operation.payload)) {
    const list = storage.entity(binding.entity);
    const line = storage.entity(binding.lineEntity);
    const flag = (alias: 's' | 'l', of: typeof list, id: string | undefined) =>
      id ? `${alias}.${storage.column(of, id)}` : 'NULL::boolean';
    const heads = await client.query<{
      id: string;
      name: string | null;
      makes: string | null;
      batch: string | null;
      marked: boolean | null;
    }>(
      `SELECT s.${storage.id(list)}::text AS id, s.${storage.column(list, binding.title)}::text AS name,
              s.${storage.relation(list, binding.makes!)}::text AS makes,
              ${binding.batch ? `s.${storage.column(list, binding.batch)}::text` : 'NULL::text'} AS batch,
              ${flag('s', list, binding.isDefault)} AS marked
         FROM ${storage.table(list)} s
        WHERE ${live(storage, 's', `${storage.company(list)} = $1::uuid`)}
          AND s.${storage.archived(list)} IS NULL
        ORDER BY 1 LIMIT ${String(MOST_LINES + 1)}`,
      [company],
    );
    const lines = await client.query<{
      list: string;
      item: string | null;
      child: string | null;
      quantity: string | null;
      inside: boolean | null;
    }>(
      `SELECT l.${storage.relation(line, binding.lines)}::text AS list,
              l.${storage.relation(line, binding.item!)}::text AS item,
              l.${storage.relation(line, binding.child)}::text AS child,
              l.${storage.column(line, binding.quantity)}::text AS quantity,
              ${flag('l', line, binding.explode)} AS inside
         FROM ${storage.table(line)} l
        WHERE ${live(storage, 'l', `${storage.company(line)} = $1::uuid`)}
          AND l.${storage.archived(line)} IS NULL
        ORDER BY l.${storage.id(line)} LIMIT ${String(MOST_LINES + 1)}`,
      [company],
    );
    if (heads.rows.length > MOST_LINES || lines.rows.length > MOST_LINES)
      return { refused: tooMany('lines of parts lists') };
    const byList = Map.groupBy(lines.rows, (l) => l.list);
    for (const s of heads.rows)
      found.push({
        listId: s.id,
        name: s.name?.trim() || 'A parts list',
        makes: s.makes,
        batch: s.batch,
        isDefault: binding.isDefault ? s.marked === true : null,
        lines: (byList.get(s.id) ?? []).map((l) => ({
          itemId: l.item,
          childId: l.child,
          quantity: l.quantity,
          // As the parts list itself opens: only a plain "no" keeps it shut.
          inside: l.inside !== false,
        })),
      });
  }
  return found;
}

/** Every record type whose lines are promised. */
const demandsOf = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): Demand[] =>
  itemFlowsOf(view.projections.surface.payload).flatMap((flow) => {
    const parent = target.relations.find(
      (r) => r.relationId === flow.parentRelationId,
    );
    return flow.direction === 'demand' && parent
      ? [
          {
            flow,
            entityId: parent.targetEntityId,
            lineEntityId: parent.sourceEntityId,
            states: flow.states,
          },
        ]
      : [];
  });
/** Whether a person may read every record of these types. */
async function mayReadAll(
  queries: Queries,
  view: RequestRuntimeView,
  company: string,
  types: ReadonlySet<string>,
): Promise<boolean> {
  for (const type of types)
    for (const queryId of [getOf(type), queryOf(type)])
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
          'eligible' ||
        // Of a part of the records only, the plan would be short.
        (await queries.previewOwnRecordsOnly(view, queryId, [company]))
      )
        return false;
  return true;
}
/** Whether anything a refusal of the plan can speak of is hidden from a person:
 * the name of a parts list, or what it is worked out from. */
async function hiddenOfLists(
  queries: Queries,
  view: RequestRuntimeView,
  company: string,
): Promise<boolean> {
  for (const { binding } of makingLists(view.projections.operation.payload)) {
    const spoken = new Set<string | undefined>(Object.values(binding));
    for (const type of [binding.entity, binding.lineEntity])
      for (const id of await queries.previewWithheldFields(
        view as never,
        queryOf(type),
        [company],
      ))
        if (spoken.has(id)) return true;
  }
  return false;
}
/** The open lines of these types, each with what is still promised of it. */
async function promisedOf(
  client: PoolClient,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  demands: readonly Demand[],
  company: string,
  neededOn: string | undefined,
): Promise<{ demand: Demand; lines: Line[] }[]> {
  const catalog = view.projections.operation.payload;
  const promised: { demand: Demand; lines: Line[] }[] = [];
  for (const demand of demands) {
    const lines = await linesOf(
      client,
      target,
      {
        ...demand,
        states: askingStagesIn(view, target, demand.entityId, demand.states),
      },
      company,
      neededOn,
      unitNamedBy(catalog, demand),
    );
    const { settledStockOperationId } = demand.flow;
    const owed = settledStockOperationId
      ? await takenOf(
          client,
          target,
          catalog,
          settledStockOperationId,
          company,
          [...new Set(lines.map((l) => l.host))],
        )
      : null;
    promised.push({
      demand,
      lines: lines.map((l) => ({
        ...l,
        quantity: owed ? (owed.get(l.line) ?? '0') : left(l),
      })),
    });
  }
  return promised;
}

/**
 * BUY-ENOUGH-1: when what is promised is needed, where no plan for made parts is
 * asked for. A line in another unit counts as the stock lists count it: its day
 * is known, and its quantity never makes more than they promise.
 */
export async function readPromised(
  pool: Pool,
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  itemType: string,
  neededOn: string | undefined,
  units: ReadonlyMap<string, string>,
): Promise<readonly PlanNeed[] | 'withheld' | { readonly refused: string }> {
  if (neededOn === undefined) return [];
  const demands = demandsOf(view, target);
  if (
    !(await mayReadAll(
      queries,
      view,
      company,
      new Set(demands.flatMap((d) => [d.entityId, d.lineEntityId])),
    ))
  )
    return 'withheld';
  const lines = (
    await moduleRead(pool, view, (client) =>
      promisedOf(client, view, target, demands, company, neededOn),
    )
  ).map((one) => one.lines);
  if (lines.some((one) => one.length > MOST_LINES))
    return { refused: tooMany('open lines') };
  const wanted = lines.flat().filter((l) => units.has(l.item));
  const factorOf = await unitFactors(
    pool,
    queries,
    view,
    target,
    company,
    itemType,
    [...new Set(wanted.filter((l) => l.unit !== null).map((l) => l.item))],
  );
  return wanted.flatMap((l) => {
    const base = units.get(l.item)!;
    const quantity = l.quantity ?? '0';
    const factor =
      l.unit === null || unitCode(l.unit) === unitCode(base)
        ? undefined
        : factorOf(l.item, l.unit, base);
    const counted =
      factor === undefined ? quantity : factor && inOwnUnit(quantity, factor);
    return counted === null || counted === '0'
      ? []
      : [{ itemId: l.item, quantity: counted, day: l.day }];
  });
}

/** Everything the plan is worked out from, beside the worklist's figures. */
export async function readMadePlan(
  pool: Pool,
  queries: Queries,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  shape: MakingShape,
  company: string,
  /** Each item's own unit, as the worklist shows it. */
  units: ReadonlyMap<string, string>,
): Promise<MadePlanRead> {
  const demands = demandsOf(view, target);
  const types = new Set([
    shape.entityId,
    shape.lineEntityId,
    ...demands.flatMap((d) => [d.entityId, d.lineEntityId]),
    ...makingLists(view.projections.operation.payload).flatMap(
      ({ binding }) => [binding.entity, binding.lineEntity],
    ),
  ]);
  if (!(await mayReadAll(queries, view, company, types))) return 'withheld';
  const catalog = view.projections.operation.payload;
  const own = demands.find((d) => d.flow.figureId === shape.flow.figureId)!;
  const read = await moduleRead(pool, view, async (client) => {
    const making = await makingOf(client, target, shape, company, null);
    // Lines of drafts are no promise yet, and need their parts all the same.
    const drafts = await linesOf(
      client,
      target,
      { ...own, states: [...shape.before] },
      company,
      undefined,
      unitNamedBy(catalog, own),
    );
    const promised = await promisedOf(
      client,
      view,
      target,
      demands,
      company,
      shape.neededOn,
    );
    return {
      making,
      drafts,
      promised,
      lists: await listsOf(client, target, view, company),
    };
  });
  if ('refused' in read.lists) return read.lists;
  if (
    [read.making, read.drafts, ...read.promised.map((p) => p.lines)].some(
      (rows) => rows.length > MOST_LINES,
    )
  )
    return { refused: tooMany('open lines') };

  const entered = [...read.drafts, ...read.promised.flatMap((p) => p.lines)]
    .filter((l) => l.unit !== null)
    .map((l) => l.item);
  const itemType = target.relations.find(
    (r) => r.relationId === shape.makes,
  )!.targetEntityId;
  const factorOf = await unitFactors(
    pool,
    queries,
    view,
    target,
    company,
    itemType,
    [...new Set(entered)],
  );
  const uncounted = new Map<string, string>();
  const promisedMore = new Map<string, string>();
  /** The line in the item's own unit; null, and named, when nobody can say. */
  const counted = (l: Line): string | null => {
    const quantity = l.quantity ?? '0';
    const base = units.get(l.item) ?? '';
    if (
      l.unit === null ||
      quantity === '0' ||
      unitCode(l.unit) === unitCode(base)
    )
      return quantity;
    const factor = factorOf(l.item, l.unit, base);
    const inOwn = factor && inOwnUnit(quantity, factor);
    if (inOwn === null)
      uncounted.set(
        l.item,
        `${quantity} ${l.unit} on ${l.host_name ?? 'an open record'}`,
      );
    return inOwn;
  };
  const startOf = new Map<string, { item: string; day: string | null }>(
    read.making.map((m) => [m.id, { item: m.item, day: m.day }]),
  );
  const needs: PlanNeed[] = [];
  for (const { demand, lines } of read.promised)
    for (const l of lines) {
      const quantity = counted(l);
      if (quantity === null || quantity === '0') continue;
      if (quantity !== l.quantity)
        promisedMore.set(
          l.item,
          exactDecimal(
            exactUnits(promisedMore.get(l.item) ?? '0') +
              exactUnits(quantity) -
              exactUnits(l.quantity!),
          ),
        );
      const parent =
        demand === own || demand.entityId === shape.entityId
          ? startOf.get(l.host)
          : undefined;
      needs.push({
        itemId: l.item,
        quantity,
        day: parent ? parent.day : l.day,
        // Its parts are needed when the making starts, not when it is ready.
        ...(parent && { makes: parent.item }),
      });
    }
  const withLines = new Set(
    read.promised
      .filter((p) => p.demand.entityId === shape.entityId)
      .flatMap((p) => p.lines.map((l) => l.host)),
  );
  const draftLines = Map.groupBy(read.drafts, (l) => l.host);
  const makes: (PlanMake & { recordId: string; name: string })[] = [];
  for (const m of read.making) {
    const rest = exactUnits(m.quantity) - exactUnits(m.finished);
    if (rest <= 0n) continue;
    const draft = shape.before.has(m.state);
    const lines = draftLines.get(m.id) ?? [];
    makes.push({
      recordId: m.id,
      name: m.name ?? 'A record',
      itemId: m.item,
      left: exactDecimal(rest),
      draft,
      day: m.day,
      parts: draft
        ? lines.length
          ? lines.flatMap((l) => {
              const quantity = counted(l);
              return quantity === null
                ? []
                : [{ itemId: l.item, quantity, line: l.line }];
            })
          : 'fromList'
        : withLines.has(m.id)
          ? 'promised'
          : 'fromList',
    });
  }
  return {
    needs,
    makes,
    lists: read.lists,
    uncounted,
    promisedMore,
    unsaid: await hiddenOfLists(queries, view, company),
  };
}
const left = (l: Line) => {
  const rest = exactUnits(l.quantity ?? '0') - exactUnits(l.settled);
  return exactDecimal(rest > 0n ? rest : 0n);
};
