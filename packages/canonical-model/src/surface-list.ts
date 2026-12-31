import { isNumbered, layoutColumns } from './file-layout.js';
import type {
  SurfaceComposition,
  SurfaceList,
  SurfaceListFigures,
  SurfaceListSupply,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import {
  CanonicalModelError,
  compareCodeUnits,
  diagnostic,
} from './diagnostics.js';
import {
  ITEM_FLOW_LISTS,
  itemFlowFigureIds,
  itemFlowsOf,
  stockSettlementRead,
} from './item-flow.js';
import { expectedProblem } from './expected-design.js';
import {
  BUYING_ORDER_LIST,
  buyingOrdersOf,
  type BuyingOrdersDeclaration,
} from './buying-orders.js';
import { linkedViewProblem } from './linked-view-filter.js';
import { figureColumnProblem, figuresInList } from './figure-columns.js';
import { sourceListProblem } from './source-list.js';
import { tellsProblem } from './notice-source.js';
import {
  comparedFieldIds,
  listConditionProblem,
  listConditionValues,
  ofTheDesign,
} from './list-conditions.js';
import type { EnoughDeclaration } from './enough.js';
import {
  madePlanOf,
  makingLists,
  type MadePlanDeclaration,
} from './made-plan.js';
import { searchChildProblem } from './picker-eligibility.js';
import { BILLING_QUOTE_CAPABILITY } from './billing.js';
import { readsRollups } from './line-totals.js';
import {
  CONTEXT_OPERAND_IDS,
  isViewerOperand,
} from './surface-presentation-schema.js';

/**
 * A declared List is cross-reference checked against the surface's own list
 * query. Every column, view, filter and sort names a field that query selects,
 * or a label read through another declared list query, so the runtime only ever
 * turns a declaration into gateway arguments it re-authorizes. Anything the
 * runtime could not honour is refused here rather than ignored later.
 */
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * LIST-FILTERS (rung 94): whether a declared List needs the list-filter reader.
 * A saved view needs it when it binds the viewer to a link column of the list,
 * or pins a value that none of the List's declared filters offers. Written over
 * the stored JSON shape so the compiler and the release repository ask the same
 * question of the same bytes.
 */
export function listNeedsListFilterReader(list: unknown): boolean {
  if (!isObject(list) || !Array.isArray(list.views)) return false;
  const columns = Array.isArray(list.columns) ? list.columns : [];
  const declared = Array.isArray(list.filters) ? list.filters : [];
  const offered = (field: unknown, value: unknown) =>
    declared.some(
      (filter) =>
        isObject(filter) &&
        filter.field === field &&
        Array.isArray(filter.options) &&
        filter.options.some(
          (option) => isObject(option) && option.value === value,
        ),
    );
  return list.views.some(
    (view) =>
      isObject(view) &&
      Array.isArray(view.filters) &&
      view.filters.some((filter) => {
        if (!isObject(filter) || typeof filter.value !== 'string') return false;
        if (isViewerOperand(filter.value))
          return columns.some(
            (column) =>
              isObject(column) &&
              column.field === filter.field &&
              column.relation === true,
          );
        // Standard views have always been allowed undeclared pins; only a
        // saved (layout) view needs the reader for one.
        return isObject(view.layout) && !offered(filter.field, filter.value);
      }),
  );
}

/**
 * RUNNING-CHARGE (rung RUNNING_CHARGE_SURFACE_READER): whether a declared List
 * shows a running charge column. Over the stored JSON shape, so the compiler
 * and the release repository ask the same question of the same bytes.
 */
export function listNeedsRunningChargeReader(list: unknown): boolean {
  return (
    isObject(list) &&
    Array.isArray(list.columns) &&
    list.columns.some((column) => isObject(column) && isObject(column.charge))
  );
}

/** TOTALS-SHOWN-1: a declared List shows a total of its records. */
export function listShowsTotals(list: unknown): boolean {
  return (
    isObject(list) &&
    Array.isArray(list.columns) &&
    list.columns.some((column) => isObject(column) && isObject(column.total))
  );
}

/**
 * TOTALS-SHOWN-1 (rung SHOWN_TOTAL_SURFACE_READER): whether any surface shows
 * a total in a List or under a dataset. Over the stored JSON shape, so the
 * compiler and the release repository ask the same question.
 */
export function surfacesShowTotals(surfaces: readonly unknown[]): boolean {
  return surfaces.some(
    (surface) =>
      isObject(surface) &&
      (listShowsTotals(surface.list) ||
        (isObject(surface.composition) &&
          Array.isArray(surface.composition.children) &&
          surface.composition.children.some(
            (child) => isObject(child) && Array.isArray(child.totals),
          ))),
  );
}

/** The most rows a page of a List with a total shows: one read a row. */
export const LIST_TOTAL_PAGE_LIMIT = 25;

/** The totals and derived totals a record type's own get answers with. */
export function totalFieldsOf(
  model: VersionedNormalizedApplicationPackage,
  entityId: string,
): ReadonlySet<string> {
  const { rollups = [], derivedTotals = [] } = model as {
    readonly rollups?: readonly { entityId: string; fieldId: string }[];
    readonly derivedTotals?: readonly { entityId: string; fieldId: string }[];
  };
  return new Set(
    [...rollups, ...derivedTotals].flatMap((total) =>
      total.entityId === entityId ? [String(total.fieldId)] : [],
    ),
  );
}

/**
 * A total column reads its List's own record type, through an active direct
 * `get` under that query's own policy, once per row shown. It exists only
 * after paging: never sorted, filtered, formatted or labelled like a field.
 */
function shownTotalProblem(
  model: VersionedNormalizedApplicationPackage,
  listQuery: VersionedNormalizedApplicationPackage['queries'][number],
  list: SurfaceList,
  column: SurfaceList['columns'][number],
  fail: (id: string, reason: string) => never,
): void {
  const get = model.queries.find(
    (q) => String(q.queryId) === column.total!.query.targetId,
  );
  const entityId = String(listQuery.sourceEntity.targetId);
  if (
    !get ||
    !readsRollups(get) ||
    get.sourceEntity.targetId !== entityId ||
    !totalFieldsOf(model, entityId).has(column.field)
  )
    fail(
      column.columnId,
      "a total column reads a total of the List's record type through that type's own get",
    );
  if (
    column.relation ||
    column.sortable ||
    column.role !== 'value' ||
    column.format ||
    column.reference ||
    column.statusRoles ||
    column.overdue
  )
    fail(column.columnId, 'a total column is an unsorted plain value');
  if (list.pageSize > LIST_TOTAL_PAGE_LIMIT)
    fail(
      column.columnId,
      `a List with a total column shows at most ${String(LIST_TOTAL_PAGE_LIMIT)} rows a page`,
    );
}

/** The most rows a page that shows the charge so far has: each costs a read. */
export const RUNNING_CHARGE_PAGE_LIMIT = 25;

/**
 * A running charge column reads one bound rate plan's quote query for each
 * row on the page: an active `get` of the List's own record type whose read
 * model is the billing quote, named by a plan's bindings. The cell is that
 * query's explanation, shown as money, never sorted, filtered or counted (it
 * exists only after paging), and the page is capped so the reads stay bounded.
 */
function runningChargeProblem(
  model: VersionedNormalizedApplicationPackage,
  listQuery: VersionedNormalizedApplicationPackage['queries'][number],
  list: SurfaceList,
  column: SurfaceList['columns'][number],
  fail: (id: string, reason: string) => never,
): void {
  const queryId = column.charge!.query.targetId;
  const quote = model.queries.find((q) => String(q.queryId) === queryId);
  const readModel = quote && 'readModel' in quote ? quote.readModel : undefined;
  const plans =
    'billingPlans' in model && Array.isArray(model.billingPlans)
      ? (model.billingPlans as readonly {
          readonly bindings?: {
            readonly quoteQueryId?: string;
            readonly drafts?: unknown;
          };
        }[])
      : [];
  const bound = plans.some(
    (plan) =>
      plan.bindings?.quoteQueryId === queryId &&
      plan.bindings.drafts !== undefined,
  );
  if (
    !quote ||
    quote.queryType !== 'get' ||
    quote.lifecycle !== 'active' ||
    quote.sourceEntity.targetId !== listQuery.sourceEntity.targetId ||
    readModel?.capability.targetId !== BILLING_QUOTE_CAPABILITY ||
    readModel.resultFields.explanation !== column.field ||
    !bound
  )
    fail(
      column.columnId,
      "a running charge column reads the quote of a price rule that drafts charges for the List's record type",
    );
  if (
    column.relation ||
    column.sortable ||
    column.role !== 'value' ||
    column.format !== 'money' ||
    column.reference ||
    column.statusRoles ||
    column.overdue
  )
    fail(column.columnId, 'a running charge column is an unsorted money value');
  if (list.pageSize > RUNNING_CHARGE_PAGE_LIMIT)
    fail(
      column.columnId,
      `a List with a running charge column shows at most ${String(RUNNING_CHARGE_PAGE_LIMIT)} rows a page`,
    );
}

/** A to-one reference link from `source` to the entity declaring the account link. */
function isViewerLink(
  relation: VersionedNormalizedApplicationPackage['relations'][number],
  source: string,
  model: VersionedNormalizedApplicationPackage,
): boolean {
  return (
    String(relation.sourceEntity.targetId) === source &&
    relation.cardinality === 'manyToOne' &&
    model.entities.some(
      (entity) =>
        'accountLinkTarget' in entity &&
        entity.accountLinkTarget &&
        String(entity.entityId) === String(relation.targetEntity.targetId),
    )
  );
}

/** BUY-FROM-LIST-1: why the orders a List makes cannot hold, or null. */
function buyingOrdersProblem(
  model: VersionedNormalizedApplicationPackage,
  surfaceId: string,
  into: BuyingOrdersDeclaration,
): string | null {
  const flow = buyingOrdersOf(model)?.flow;
  if (!surfaceId.endsWith(`:surface.${BUYING_ORDER_LIST}`) || !flow)
    return 'orders are made from the Buying worklist, into lines that count there as on order';
  const relation = (id: string) =>
    model.relations.find(
      (r) => r.relationId === id && r.lifecycle === 'active',
    );
  const parent = relation(flow.parentRelationId);
  const order = parent?.targetEntity.targetId;
  const line = parent?.sourceEntity.targetId;
  const linked = (id: string, sources: readonly unknown[]) => {
    const found = relation(id);
    return (
      found?.cardinality === 'manyToOne' &&
      found.ownership === 'reference' &&
      sources.includes(found.sourceEntity.targetId)
    );
  };
  if (!linked(into.supplier, [order]))
    return 'the supplier of an order made from a List is a link of that order';
  if (into.place !== undefined && !linked(into.place, [order, line]))
    return 'the place of an order made from a List is a link of it or its lines';
  const held = (
    id: string | undefined,
    sources: readonly unknown[],
    kind: string,
  ) =>
    id === undefined ||
    model.fields.some(
      (f) =>
        f.fieldId === id &&
        f.lifecycle === 'active' &&
        sources.includes(f.entity.targetId) &&
        f.fieldType.kind === kind,
    );
  return held(into.name, [order], 'textFieldType') &&
    held(into.currency, [order], 'textFieldType') &&
    held(into.expected, [order, line], 'dateFieldType') &&
    held(into.lineNumber, [line], 'integerFieldType') &&
    held(into.description, [line], 'textFieldType') &&
    held(into.unit, [line], 'textFieldType') &&
    held(into.price, [line], 'exactDecimalFieldType') &&
    held(into.amount, [line], 'exactDecimalFieldType')
    ? into.enough
      ? enoughProblem(
          model,
          into.enough,
          relation(flow.itemRelationId)?.targetEntity.targetId,
          relation(into.supplier)?.targetEntity.targetId,
        )
      : null
    : 'an order made from a List fills active fields of that order and its lines';
}

/** BUY-ENOUGH-1: why what is enough of an item cannot be read, or null. */
function enoughProblem(
  model: VersionedNormalizedApplicationPackage,
  { sizes = [], spare, neededOn }: EnoughDeclaration,
  item: string | undefined,
  supplier: string | undefined,
): string | null {
  const field = (id: string) =>
    model.fields.find((f) => f.fieldId === id && f.lifecycle === 'active');
  const links = (id: string, from: string, to: string | undefined) =>
    model.relations.some(
      (r) =>
        r.relationId === id &&
        r.lifecycle === 'active' &&
        r.cardinality === 'manyToOne' &&
        r.ownership === 'reference' &&
        r.sourceEntity.targetId === from &&
        r.targetEntity.targetId === to,
    );
  const places = [
    ...sizes.map((one) => ({
      fields: [one.smallest, one.pack].filter((id) => id !== undefined),
      ...one,
    })),
    ...(spare
      ? [{ fields: [spare.field], item: spare.item, supplier: undefined }]
      : []),
  ];
  for (const place of places) {
    const found = place.fields.map(field);
    const on = found[0]?.entity.targetId;
    if (
      on === undefined ||
      found.some(
        (f) =>
          f?.entity.targetId !== on ||
          !['exactDecimalFieldType', 'integerFieldType'].includes(
            f.fieldType.kind,
          ),
      ) ||
      (place.item === undefined
        ? on !== item || place.supplier !== undefined
        : !links(place.item, on, item)) ||
      (place.supplier !== undefined && !links(place.supplier, on, supplier))
    )
      return 'a smallest order, a pack size and a spare amount are numbers of the item, or of a record type that links to it and to a supplier';
  }
  const dated = itemFlowsOf(model).flatMap((f) => {
    const own =
      f.direction === 'demand' &&
      model.relations.find((r) => r.relationId === f.parentRelationId);
    return own ? [own.sourceEntity.targetId, own.targetEntity.targetId] : [];
  });
  const day = neededOn === undefined ? null : field(neededOn);
  return day === null ||
    (day?.fieldType.kind === 'dateFieldType' &&
      dated.includes(day.entity.targetId))
    ? null
    : 'the day an order needs its goods is a date of a record whose lines are promised';
}

/** MADE-PLAN-1: why the plan of a List cannot hold, or null. */
function madePlanProblem(
  model: VersionedNormalizedApplicationPackage,
  surfaceId: string,
  plan: MadePlanDeclaration,
): string | null {
  const flow = madePlanOf(model)?.flow;
  if (
    !surfaceId.endsWith(`:surface.${BUYING_ORDER_LIST}`) ||
    !flow ||
    !buyingOrdersOf(model) ||
    !makingLists(model).length
  )
    return 'a plan for made parts stands on the Buying worklist, beside the orders it makes, with parts lists that say what they make and records whose lines are promised there';
  const relation = (id: string) =>
    model.relations.find(
      (r) => r.relationId === id && r.lifecycle === 'active',
    );
  const parent = relation(flow.parentRelationId);
  const record = parent?.targetEntity.targetId;
  const line = parent?.sourceEntity.targetId;
  const linked = (id: string | undefined, target: (id: string) => boolean) => {
    const found = id === undefined ? null : relation(id);
    return (
      found === null ||
      (found?.cardinality === 'manyToOne' &&
        found.ownership === 'reference' &&
        found.sourceEntity.targetId === record &&
        target(found.targetEntity.targetId))
    );
  };
  if (
    !linked(plan.makes, (id) => id.endsWith(':entity.item')) ||
    !linked(plan.place, (id) => id.endsWith(':entity.location')) ||
    !linked(plan.partsList, (id) =>
      makingLists(model).some(({ binding }) => binding.entity === id),
    )
  )
    return 'a record that makes something links to its item, its place and its parts list itself';
  const held = (
    id: string | undefined,
    sources: readonly unknown[] | null,
    ...kinds: string[]
  ) =>
    id === undefined ||
    model.fields.some(
      (f) =>
        f.fieldId === id &&
        f.lifecycle === 'active' &&
        (sources === null || sources.includes(f.entity.targetId)) &&
        kinds.includes(f.fieldType.kind),
    );
  const starts = model.stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === record,
  )?.initialState.targetId;
  if (
    plan.draft !== (flow.states.includes(String(starts)) ? undefined : starts)
  )
    return 'a plan for made parts names the stage a new record starts in, unless its lines are promised there';
  const dated = itemFlowsOf(model).flatMap((f) => {
    const own = f.direction === 'demand' && relation(f.parentRelationId);
    return own ? [own.sourceEntity.targetId, own.targetEntity.targetId] : [];
  });
  return held(
    plan.quantity,
    [record],
    'exactDecimalFieldType',
    'integerFieldType',
  ) &&
    held(plan.name, [record], 'textFieldType') &&
    held(plan.due, [record], 'dateFieldType') &&
    held(plan.neededOn, dated, 'dateFieldType') &&
    held(plan.lineNumber, [line], 'integerFieldType') &&
    held(plan.description, [line], 'textFieldType') &&
    held(plan.unit, [line], 'textFieldType')
    ? null
    : 'a plan for made parts fills and reads active fields of its records and their lines';
}

export function validateSurfaceLists(
  model: VersionedNormalizedApplicationPackage,
): void {
  const queries = new Map(
    model.queries.map((query) => [String(query.queryId), query]),
  );
  const fields = new Map(
    model.fields.map((field) => [String(field.fieldId), field]),
  );
  const relations = new Map(
    model.relations.map((relation) => [String(relation.relationId), relation]),
  );
  const fail = (id: string, reason: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.surfaces.list',
        reason,
        'declare columns, views, filters and sorts over fields the list query selects',
        id,
      ),
    ]);
  };
  const unique = (values: readonly string[], id: string, what: string) => {
    if (new Set(values).size !== values.length)
      fail(id, `list ${what} must be unique`);
  };
  for (const query of model.queries)
    if (
      'exportMaximumResultCount' in query &&
      query.exportMaximumResultCount !== undefined &&
      query.queryType !== 'list'
    )
      fail(String(query.queryId), 'only a list query declares an export limit');
  for (const surface of model.surfaces) {
    if (!('list' in surface) || !surface.list) continue;
    const list: SurfaceList = surface.list;
    const id = String(surface.surfaceId);
    if (surface.archetype !== 'list' || surface.surfaceRole !== 'list')
      fail(id, 'a list declaration belongs to a List surface');
    const query = queries.get(String(surface.dataSource.targetId));
    if (!query || query.queryType !== 'list' || query.lifecycle !== 'active')
      return fail(id, 'a declared List reads an active list query');
    if (list.source) {
      const problem = sourceListProblem(list);
      if (problem) fail(problem.subject, problem.rule);
      unique(
        [...list.columns, ...list.views].map((one) =>
          'viewId' in one ? one.viewId : one.columnId,
        ),
        id,
        'column and view ids',
      );
      continue;
    }
    const selected = new Set(
      query.selections.map((selection) => String(selection.field.targetId)),
    );
    if (list.pageSize > query.maximumResultCount)
      fail(id, 'list page size exceeds the query maximum result count');
    const slots = new Set(surface.slots.map((slot) => slot.slot));
    if (list.views.length > 0 !== slots.has('savedViews'))
      fail(id, 'saved views and the savedViews slot are declared together');

    unique(
      list.columns.map((column) => column.columnId),
      id,
      'column ids',
    );
    if (list.columns.filter((column) => column.role === 'title').length !== 1)
      fail(id, 'a declared List has exactly one title column');
    const columns = new Map<string, SurfaceList['columns'][number]>(
      list.columns.map((column) => [column.columnId, column]),
    );
    // The supply's figures are progress figures too: computed by the same
    // statement, shown as they are and never sorted (SUPPLY-WARNINGS).
    const progressOutputs = new Set<string>(
      list.progress
        ? [
            ...Object.values(list.progress.outputs),
            ...Object.values(list.progress.supply?.outputs ?? {}),
          ]
        : [],
    );
    // Figures computed by the list statement, by id: sums and totals are
    // exact decimals, a band names a range by value, a latest is a record id.
    const figureKinds = new Map<string, 'band' | 'latest' | 'number'>([
      ...(list.figures?.sums ?? []).map(
        (sum) => [sum.figureId, 'number'] as const,
      ),
      ...(list.figures?.choices ?? []).map(
        (choice) => [choice.figureId, 'number'] as const,
      ),
      ...(list.figures?.totals ?? []).map(
        (total) => [total.figureId, 'number'] as const,
      ),
      ...(list.figures?.bands ?? []).map(
        (band) => [band.figureId, 'band'] as const,
      ),
      ...(list.figures?.latest ?? []).map(
        (latest) => [latest.figureId, 'latest'] as const,
      ),
    ]);
    const bandValues = new Map<string, ReadonlySet<string>>(
      (list.figures?.bands ?? []).map((band) => [
        band.figureId,
        new Set([
          ...band.cases.map((entry) => entry.value),
          band.otherwise.value,
        ]),
      ]),
    );
    // A read model's figures, such as an order's total, are computed from the
    // page the list statement returned, so they exist only after paging.
    const readModelOutputs = new Set<string>(
      'readModel' in query && query.readModel
        ? Object.values(query.readModel.resultFields)
        : [],
    );
    unique(
      list.columns
        .filter((column) => column.relation)
        .map((column) => column.field),
      id,
      'relation columns',
    );
    unique(
      list.columns.flatMap((column) =>
        column.charge ? [column.charge.query.targetId] : [],
      ),
      id,
      'running charge columns',
    );
    if (figuresInList(list).size) {
      const problem = figureColumnProblem(
        list,
        'legalEntityScope' in query &&
          query.legalEntityScope?.cardinality === 'exactlyOne',
      );
      if (problem) fail(problem.subject, problem.rule);
    }
    for (const column of list.columns) {
      if (column.charge) {
        runningChargeProblem(model, query, list, column, fail);
        continue;
      }
      if (column.figure) continue;
      if (column.total) {
        shownTotalProblem(model, query, list, column, fail);
        continue;
      }
      if (column.relation) {
        const relation = relations.get(column.field);
        const labelQuery =
          column.reference && queries.get(column.reference.query.targetId);
        if (
          !relation ||
          relation.sourceEntity.targetId !== query.sourceEntity.targetId ||
          relation.ownership !== 'reference' ||
          relation.lifecycle !== 'active' ||
          relation.joinEligibility !== 'query' ||
          column.role !== 'value' ||
          column.format ||
          column.statusRoles ||
          column.overdue ||
          !labelQuery ||
          labelQuery.queryType !== 'list' ||
          labelQuery.tier !== 'q0' ||
          labelQuery.lifecycle !== 'active' ||
          labelQuery.sourceEntity.targetId !== relation.targetEntity.targetId ||
          !labelQuery.selections.some(
            (selection) =>
              selection.field.targetId ===
              column.reference!.labelField.targetId,
          )
        )
          fail(
            column.columnId,
            'a relation column reads its active relation target through its declared List',
          );
        continue;
      }
      const figure = figureKinds.get(column.field);
      if (figure) {
        // Computed in the statement: shown as it is, never sorted, formatted
        // or labelled like a field. A band reads as its row's status.
        if (
          column.sortable ||
          column.format ||
          column.reference ||
          column.overdue ||
          (figure === 'band'
            ? column.role !== 'status' ||
              !(column.statusRoles ?? []).every((entry) =>
                bandValues.get(column.field)?.has(entry.value),
              )
            : column.role !== 'value' || column.statusRoles)
        )
          fail(
            column.columnId,
            'a figure column is an unsorted value and a band column its status',
          );
        if (column.statusRoles)
          unique(
            column.statusRoles.map((entry) => entry.value),
            column.columnId,
            'status role values',
          );
        continue;
      }
      if (progressOutputs.has(column.field)) {
        // A progress figure exists only in the list statement's answer: it is
        // shown as it is, and never sorted, labelled or formatted like a field.
        if (
          column.sortable ||
          column.role !== 'value' ||
          column.format ||
          column.reference ||
          column.statusRoles ||
          column.overdue
        )
          fail(column.columnId, 'a progress column is an unsorted plain value');
        continue;
      }
      if (readModelOutputs.has(column.field)) {
        // Shown -- as money when declared -- and never sorted, filtered,
        // searched or counted: nothing before the page can read it. A view,
        // filter or sort naming it is refused below as an unselected field.
        if (
          column.sortable ||
          column.role !== 'value' ||
          (column.format !== undefined && column.format !== 'money') ||
          column.reference ||
          column.statusRoles ||
          column.overdue
        )
          fail(
            column.columnId,
            'a read-model column is an unsorted value, plain or money',
          );
        continue;
      }
      if (!selected.has(column.field))
        fail(column.columnId, 'list columns read fields the query selects');
      if (
        column.format === 'date' &&
        !['dateFieldType', 'dateTimeFieldType'].includes(
          fields.get(column.field)?.fieldType.kind ?? '',
        )
      )
        fail(column.columnId, 'a date column reads a date or date-time field');
      if (
        column.format === 'money' &&
        fields.get(column.field)?.fieldType.kind !== 'exactDecimalFieldType'
      )
        fail(column.columnId, 'a money column reads an exact decimal field');
      if (column.format && column.reference)
        fail(column.columnId, 'a reference label is shown as its label');
      if (column.statusRoles && column.role !== 'status')
        fail(column.columnId, 'status roles belong to a status column');
      if (column.statusRoles)
        unique(
          column.statusRoles.map((entry) => entry.value),
          column.columnId,
          'status role values',
        );
      if (!column.reference) continue;
      if (column.role === 'status')
        fail(column.columnId, 'a status column reads its own stored value');
      const source = fields.get(column.field);
      if (!source || source.fieldType.kind !== 'textFieldType')
        fail(column.columnId, 'a reference label reads a text record id');
      const target = queries.get(column.reference.query.targetId);
      if (
        !target ||
        target.queryType !== 'list' ||
        target.lifecycle !== 'active' ||
        target.tier !== 'q0' ||
        ('legalEntityScope' in target && target.legalEntityScope) ||
        !target.selections.some(
          (selection) =>
            selection.field.targetId === column.reference?.labelField.targetId,
        )
      )
        fail(
          column.columnId,
          'a reference label reads a selected field of an active unscoped q0 list query',
        );
    }

    unique(
      list.defaultSort.map((sort) => sort.columnId),
      id,
      'default sort columns',
    );
    for (const sort of list.defaultSort)
      if (!columns.get(sort.columnId)?.sortable)
        fail(sort.columnId, 'default sort names a sortable column');

    const filterable = (field: string, value: string, subject: string) => {
      // LIST-FILTERS: "mine" compares a LINK of this list's record type to the
      // person looking. The link is a relation, not a selected field; it must
      // run from this record type to the one entity that declares the account
      // link target, and only the linked-record operand can mean it.
      const link = relations.get(field);
      if (link && isViewerOperand(value)) {
        if (value !== CONTEXT_OPERAND_IDS.currentRecord)
          fail(subject, 'a link is compared to the linked record only');
        if (
          !list.columns.some(
            (column) => column.field === field && column.relation === true,
          )
        )
          fail(subject, 'a viewer-bound link is a column of the List');
        if (!isViewerLink(link, String(query.sourceEntity.targetId), model))
          fail(
            subject,
            'a viewer-bound link runs from this record type to the account-link entity',
          );
        return;
      }
      if (!selected.has(field))
        fail(subject, 'list views and filters read fields the query selects');
      // X6 W5: the server binds a viewer operand to the signed-in person. It
      // only fits a text field that can hold a person or record identifier.
      if (isViewerOperand(value)) {
        if (fields.get(field)?.fieldType.kind !== 'textFieldType')
          fail(
            subject,
            'a viewer-bound filter compares a text field that holds an identifier',
          );
        if (
          value === CONTEXT_OPERAND_IDS.currentRecord &&
          !model.entities.some(
            (entity) =>
              'accountLinkTarget' in entity && entity.accountLinkTarget,
          )
        )
          fail(subject, 'a linked-record filter needs a declared link target');
        return;
      }
      if (
        list.columns.some(
          (column) => column.field === field && column.reference,
        )
      )
        fail(
          subject,
          'list views and filters compare stored values, not labels',
        );
      const declared = fields.get(field);
      if (
        declared?.fieldType.kind === 'enumFieldType' &&
        !declared.fieldType.options.some((option) => option.optionId === value)
      )
        fail(subject, 'an enumeration filter value is one of its options');
    };
    unique(
      list.views.map((view) => view.viewId),
      id,
      'view ids',
    );
    const savedViewCount = list.views.filter((view) => view.layout).length;
    if (savedViewCount > 8 || list.views.length - savedViewCount > 8)
      fail(
        id,
        'a List allows up to eight saved views and eight standard views',
      );
    const declaredFilters = new Map(
      list.filters.map((filter) => [filter.field, filter]),
    );
    for (const view of list.views) {
      unique(
        view.filters.map((filter) => filter.field),
        view.viewId,
        'view filter fields',
      );
      for (const filter of view.filters)
        filterable(filter.field, filter.value, view.viewId);
      for (const linked of view.linked ?? []) {
        const problem = linkedViewProblem(
          model,
          String(query.sourceEntity.targetId),
          list.columns,
          linked,
        );
        if (problem) fail(view.viewId, problem);
      }
      unique(
        (view.linked ?? []).map((l) => `${l.relation} ${l.field}`),
        view.viewId,
        'conditions on a linked record',
      );
      const telling = tellsProblem(view, false);
      if (telling) fail(view.viewId, telling);
      if (view.linked && !view.layout)
        fail(view.viewId, 'only a saved view reads a linked record');
      if (view.conditions) {
        if (!view.layout)
          fail(view.viewId, 'only a saved view compares values');
        const listed = String(query.sourceEntity.targetId);
        // What goes by a value of an engine was judged when it was drafted:
        // what is declared today is no part of a stored design.
        const own = ofTheDesign(view.conditions);
        const problem =
          own &&
          listConditionProblem(
            listConditionValues(model, listed, list.columns),
            own,
            {
              rowLabel: String(
                model.entities.find((entity) => entity.entityId === listed)
                  ?.label ?? listed,
              ),
              ofCompany:
                'legalEntityScope' in query &&
                query.legalEntityScope !== undefined,
            },
          );
        if (problem) fail(view.viewId, problem);
        if (
          comparedFieldIds(view.conditions).some(
            (field) => !selected.has(field),
          )
        )
          fail(view.viewId, 'a view compares values its query selects');
      }
      if (view.layout) {
        if (view.open || view.before || view.band || view.supply)
          fail(
            view.viewId,
            'a saved view uses declared filters without a derived view condition',
          );
        const visible = new Set(view.layout.columns);
        unique(view.layout.columns, view.viewId, 'view columns');
        if (
          view.layout.columns.some((columnId) => !columns.has(columnId)) ||
          !view.layout.columns.some(
            (columnId) => columns.get(columnId)?.role === 'title',
          )
        )
          fail(
            view.viewId,
            "a saved view uses the List's columns and keeps its title",
          );
        unique(
          view.layout.sort.map(({ columnId }) => {
            const column = columns.get(columnId);
            return column?.reference ? columnId : (column?.field ?? columnId);
          }),
          view.viewId,
          'view sort fields',
        );
        if (
          view.layout.sort.some(
            (sort) =>
              !visible.has(sort.columnId) ||
              !columns.get(sort.columnId)?.sortable,
          )
        )
          fail(
            view.viewId,
            'a saved view sorts by one of its sortable columns',
          );
        if (
          view.filters.some(
            (filter) =>
              !isViewerOperand(filter.value) &&
              !declaredFilters
                .get(filter.field)
                ?.options.some((option) => option.value === filter.value) &&
              // LIST-FILTERS (rung 94): a choice or status value may be pinned
              // without a declared dropdown; `filterable` has already refused a
              // value that is not one of the field's options.
              fields.get(filter.field)?.fieldType.kind !== 'enumFieldType',
          )
        )
          fail(
            view.viewId,
            'a saved view pins values from the declared List filters or a choice of its own field',
          );
        // The web sends a view's pins plus every unpinned declared filter, and
        // the gateway takes at most four exact filters.
        const pinned = new Set(view.filters.map((filter) => filter.field));
        if (
          view.filters.filter((filter) => !isViewerOperand(filter.value))
            .length +
            list.filters.filter((filter) => !pinned.has(filter.field)).length >
          4
        )
          fail(
            view.viewId,
            'a saved view and the list filters together use at most four exact filters',
          );
      }
      if (view.open && !list.progress)
        fail(view.viewId, "an open view needs the List's declared progress");
      if (view.supply && !list.progress?.supply)
        fail(view.viewId, "a supply view needs the List's declared supply");
      if (view.band) {
        const values = bandValues.get(view.band.figure);
        unique(view.band.values, view.viewId, 'view band values');
        if (!values || !view.band.values.every((value) => values.has(value)))
          fail(
            view.viewId,
            "a view keeps values of one of the List's band figures",
          );
      }
      if (view.before) {
        // Compared in SQL against an instant: a calendar date or a UTC
        // instant, never a text-stored offset time.
        const compared = fields.get(view.before.field)?.fieldType;
        if (
          !selected.has(view.before.field) ||
          !(
            compared?.kind === 'dateFieldType' ||
            (compared?.kind === 'dateTimeFieldType' &&
              compared.timezoneSemantics === 'utcInstant')
          )
        )
          fail(
            view.viewId,
            'a before view compares a selected date or UTC instant field',
          );
      }
    }
    for (const column of list.columns) {
      if (!column.overdue) continue;
      // One declaration drives both the tab and the marker: the named view
      // keeps rows before today on the very date this column shows.
      const marked = list.views.find(
        (view) => view.viewId === column.overdue?.view,
      );
      if (column.format !== 'date' || marked?.before?.field !== column.field)
        fail(
          column.columnId,
          'an overdue marker names a view that keeps rows before today on its own date',
        );
    }
    // What the progress supply and the figures join by compiled identity: list
    // queries the gateway authorizes per request, fields they select, and the
    // relations between their entities.
    const selects = (
      source: { selections: readonly { field: { targetId: string } }[] },
      fieldId: string,
    ) =>
      source.selections.some(
        (selection) => String(selection.field.targetId) === fieldId,
      );
    const read = (targetId: string, subject = 'list figures read') => {
      const source = queries.get(targetId);
      if (
        !source ||
        source.queryType !== 'list' ||
        source.lifecycle !== 'active' ||
        source.tier !== 'q0' ||
        ('readModel' in source && source.readModel)
      )
        return fail(
          id,
          `${subject} active q0 list queries without a read model`,
        );
      // The executor reads these rows within the List's own companies, so a
      // company-scoped read needs a company-scoped List to be issued under.
      if (
        'legalEntityScope' in source &&
        source.legalEntityScope &&
        !('legalEntityScope' in query && query.legalEntityScope)
      )
        fail(id, `${subject} company rows only under a company List`);
      return source;
    };
    const decimal = (
      source: { selections: readonly { field: { targetId: string } }[] },
      fieldId: string,
      what = 'a figure sums',
    ) => {
      if (
        !selects(source, fieldId) ||
        fields.get(fieldId)?.fieldType.kind !== 'exactDecimalFieldType'
      )
        fail(id, `${what} an exact decimal its query selects`);
    };
    const parentOf = (
      rows: ReturnType<typeof read>,
      within: NonNullable<SurfaceListFigures['sums'][number]['within']>,
      subject?: string,
    ) => {
      const parent = read(within.query.targetId, subject);
      if ('relation' in within) {
        const relation = relations.get(within.relation);
        if (
          !relation ||
          relation.lifecycle !== 'active' ||
          relation.sourceEntity.targetId !== rows.sourceEntity.targetId ||
          relation.targetEntity.targetId !== parent.sourceEntity.targetId
        )
          fail(id, "a figure's parent is its rows' parent through a relation");
      } else {
        // The record whose id the rows hold as text, as a stock balance
        // holds its location: a record id is 36 characters.
        const reference = fields.get(within.reference);
        if (
          !selects(rows, within.reference) ||
          reference?.entity.targetId !== rows.sourceEntity.targetId ||
          reference.fieldType.kind !== 'textFieldType' ||
          reference.fieldType.maximumLength < 36
        )
          fail(
            id,
            "a figure's parent is the record whose id its rows hold in a text field their query selects",
          );
      }
      unique(within.values, id, 'figure parent values');
      const state = fields.get(within.field);
      if (
        !selects(parent, within.field) ||
        (state?.fieldType.kind === 'enumFieldType' &&
          !within.values.every((value) =>
            state.fieldType.kind === 'enumFieldType'
              ? state.fieldType.options.some(
                  (option) => option.optionId === value,
                )
              : false,
          ))
      )
        fail(
          id,
          "a figure's parent values are values of a field its parent query selects",
        );
      return parent;
    };
    // The supply (SUPPLY-WARNINGS) joins the progress lines to what covers
    // them and to their item's free stock, by compiled identity only: list
    // queries the gateway authorizes per request, the fields they select and
    // the relations between their entities. Anything else is refused here.
    const validateSupply = (
      supply: SurfaceListSupply,
      lines: ReturnType<typeof read>,
    ) => {
      const reads = (targetId: string) => read(targetId, 'list supply reads');
      const covering = reads(supply.coverage.query.targetId);
      const toLine = relations.get(supply.coverage.relation);
      if (
        !toLine ||
        toLine.lifecycle !== 'active' ||
        toLine.sourceEntity.targetId !== covering.sourceEntity.targetId ||
        toLine.targetEntity.targetId !== lines.sourceEntity.targetId
      )
        fail(
          id,
          "list supply coverage rows point at the List's lines through a relation",
        );
      const holding = reads(supply.coverage.related.query.targetId);
      const toCovering = relations.get(supply.coverage.related.relation);
      if (
        !toCovering ||
        toCovering.lifecycle !== 'active' ||
        toCovering.sourceEntity.targetId !== holding.sourceEntity.targetId ||
        toCovering.targetEntity.targetId !== covering.sourceEntity.targetId
      )
        fail(
          id,
          'list supply coverage holds what related rows pointing at it hold',
        );
      decimal(holding, supply.coverage.related.quantity, 'list supply adds');
      // A line names what it asks for by its record id: 36 characters.
      const item = fields.get(supply.item);
      if (
        !selects(lines, supply.item) ||
        item?.entity.targetId !== lines.sourceEntity.targetId ||
        item.fieldType.kind !== 'textFieldType' ||
        item.fieldType.maximumLength < 36
      )
        fail(
          id,
          "list supply names a line's item by a text field the lines' query selects",
        );
      for (const sum of [...supply.free.plus, ...supply.free.minus]) {
        const rows = reads(sum.rows.query.targetId);
        const match = fields.get(sum.rows.match);
        if (
          !selects(rows, sum.rows.match) ||
          match?.entity.targetId !== rows.sourceEntity.targetId ||
          match.fieldType.kind !== 'textFieldType' ||
          match.fieldType.maximumLength < 36
        )
          fail(
            id,
            "a supply sum's rows hold the item's id in a text field their query selects",
          );
        // `rows` adds a quantity, `related` related rows, `remaining` both.
        if (
          (sum.rows.quantity !== undefined) !== (sum.sum !== 'related') ||
          (sum.related !== undefined) !== (sum.sum !== 'rows')
        )
          fail(id, 'a supply sum names exactly the parts it adds up');
        if (sum.rows.quantity !== undefined)
          decimal(rows, sum.rows.quantity, 'list supply adds');
        if (sum.within) parentOf(rows, sum.within, 'list supply reads');
        if (sum.related) {
          const pointing = reads(sum.related.query.targetId);
          const relation = relations.get(sum.related.relation);
          if (
            !relation ||
            relation.lifecycle !== 'active' ||
            relation.sourceEntity.targetId !== pointing.sourceEntity.targetId ||
            relation.targetEntity.targetId !== rows.sourceEntity.targetId
          )
            fail(
              id,
              "a supply sum's related rows point at its rows through a relation",
            );
          decimal(pointing, sum.related.quantity, 'list supply adds');
        }
      }
      if (supply.shortIn) {
        unique(supply.shortIn.values, id, 'supply short values');
        for (const value of supply.shortIn.values)
          filterable(supply.shortIn.field, value, id);
      }
      // Omitted supply serves every view that keeps neither covered nor short
      // rows; a List whose every view keeps them would serve nothing at all.
      if (
        supply.whenDenied === 'omit' &&
        list.views.length > 0 &&
        list.views.every((view) => view.supply)
      )
        fail(
          id,
          'a List that omits denied supply keeps a view that does not need it',
        );
    };
    if (list.progress) {
      const progress = list.progress;
      const source = (entry: typeof progress.lines) => {
        const summed = queries.get(entry.query.targetId);
        if (
          !summed ||
          summed.queryType !== 'list' ||
          summed.lifecycle !== 'active' ||
          summed.tier !== 'q0'
        )
          return fail(id, 'list progress reads an active q0 list query');
        if (
          !summed.selections.some(
            (selection) => selection.field.targetId === entry.quantity,
          ) ||
          fields.get(entry.quantity)?.fieldType.kind !== 'exactDecimalFieldType'
        )
          fail(id, 'list progress sums an exact decimal its query selects');
        // The executor joins these rows within the List's own companies, so a
        // company-scoped read needs a company-scoped List to be issued under.
        if (
          'legalEntityScope' in summed &&
          summed.legalEntityScope &&
          !('legalEntityScope' in query && query.legalEntityScope)
        )
          fail(
            id,
            'list progress reads company rows only under a company List',
          );
        return summed;
      };
      const lines = source(progress.lines);
      const done = source(progress.done);
      const toLines = relations.get(progress.lines.relation);
      if (
        !toLines ||
        toLines.lifecycle !== 'active' ||
        toLines.ownership !== 'parentScopedChild' ||
        toLines.sourceEntity.targetId !== lines.sourceEntity.targetId ||
        toLines.targetEntity.targetId !== query.sourceEntity.targetId
      )
        fail(
          id,
          "list progress lines are the List's children through a parentScopedChild relation",
        );
      const toDone = relations.get(progress.done.relation);
      if (
        !toDone ||
        toDone.lifecycle !== 'active' ||
        toDone.sourceEntity.targetId !== done.sourceEntity.targetId ||
        toDone.targetEntity.targetId !== lines.sourceEntity.targetId
      )
        fail(
          id,
          'list progress done rows point at its lines through a relation',
        );
      unique(
        [
          ...Object.values(progress.outputs),
          ...Object.values(progress.supply?.outputs ?? {}),
        ],
        id,
        'progress outputs',
      );
      if (
        [...progressOutputs].some(
          (output) => fields.has(output) || columns.has(output),
        )
      )
        fail(id, 'list progress outputs name no field or column');
      // A read model writes its figures into the same row values, after the
      // statement: one of them would silently replace a summed figure.
      if ([...progressOutputs].some((output) => readModelOutputs.has(output)))
        fail(id, 'list progress outputs name no read-model figure');
      if (progress.openIn) {
        unique(progress.openIn.values, id, 'progress open values');
        for (const value of progress.openIn.values)
          filterable(progress.openIn.field, value, id);
      }
      // Omitted figures serve every view that does not keep open rows; a List
      // whose every view keeps them would serve nothing at all.
      if (
        progress.whenDenied === 'omit' &&
        list.views.length > 0 &&
        list.views.every((view) => view.open)
      )
        fail(
          id,
          'a List that omits denied progress keeps a view that does not need it',
        );
      if (progress.supply) validateSupply(progress.supply, lines);
    }
    // Every figure names what the statement joins by compiled identity: list
    // queries the gateway authorizes per request, fields they select, and the
    // relations between their entities. Anything else is refused here.
    const validateFigures = (figures: SurfaceListFigures) => {
      if (list.progress)
        fail(id, 'a List declares progress or figures, not both');
      const declared = [...figureKinds.keys()];
      unique(
        [
          ...figures.sums.map((entry) => entry.figureId),
          ...(figures.choices ?? []).map((entry) => entry.figureId),
          ...(figures.totals ?? []).map((entry) => entry.figureId),
          ...(figures.bands ?? []).map((entry) => entry.figureId),
          ...(figures.latest ?? []).map((entry) => entry.figureId),
        ],
        id,
        'figure ids',
      );
      if (
        declared.some(
          (figure) =>
            fields.has(figure) ||
            columns.has(figure) ||
            readModelOutputs.has(figure) ||
            progressOutputs.has(figure),
        )
      )
        fail(id, 'list figures name no field, column or other output');
      const matched = (rows: {
        query: { targetId: string };
        match: string;
        relation?: true | undefined;
      }) => {
        const source = read(rows.query.targetId);
        // BOM-5: the rows' many-to-one link to the listed entity, compared
        // as the listed record's identity.
        if (rows.relation) {
          const link = relations.get(rows.match);
          if (
            !link ||
            link.lifecycle !== 'active' ||
            link.ownership !== 'reference' ||
            link.cardinality !== 'manyToOne' ||
            link.sourceEntity.targetId !== source.sourceEntity.targetId ||
            link.targetEntity.targetId !== query.sourceEntity.targetId
          )
            fail(
              id,
              "a figure's rows link to the listed record through a many-to-one relation of theirs",
            );
          return source;
        }
        const match = fields.get(rows.match);
        // A record id is 36 characters; a shorter field could not hold one.
        if (
          !selects(source, rows.match) ||
          match?.entity.targetId !== source.sourceEntity.targetId ||
          match.fieldType.kind !== 'textFieldType' ||
          match.fieldType.maximumLength < 36
        )
          fail(
            id,
            "a figure's rows hold the listed record's id in a text field their query selects",
          );
        return source;
      };
      const numbers = new Set<string>();
      for (const sum of figures.sums) {
        const rows = matched(sum.rows);
        // `rows` adds a quantity, `related` related rows, `remaining` both.
        // BOM-5: a settled number of the row's own takes the place of
        // related rows in `remaining`.
        const quantity = sum.sum !== 'related';
        const related =
          sum.sum !== 'rows' &&
          sum.settled === undefined &&
          sum.settledStock === undefined;
        if (
          (sum.rows.quantity !== undefined) !== quantity ||
          (sum.related !== undefined) !== related ||
          (sum.settled !== undefined && sum.sum !== 'remaining')
        )
          fail(id, 'a figure names exactly the parts its sum adds up');
        // A tenant line's number may be whole (BOM-5); a first-party row's
        // quantity stays an exact decimal.
        const number = (fieldId: string) => {
          if (
            !sum.rows.relation ||
            fields.get(fieldId)?.fieldType.kind !== 'integerFieldType' ||
            !selects(rows, fieldId)
          )
            decimal(rows, fieldId);
        };
        if (sum.rows.quantity !== undefined) number(sum.rows.quantity);
        if (sum.settled !== undefined) number(sum.settled);
        if (sum.settledStock !== undefined) {
          const pick = stockSettlementRead(model, sum.settledStock);
          if (
            !pick ||
            sum.sum !== 'remaining' ||
            sum.settled !== undefined ||
            !sum.rows.relation ||
            !sum.within ||
            !('relation' in sum.within) ||
            sum.within.relation !== pick.hostParentRelationId ||
            pick.hostLineEntityId !== rows.sourceEntity.targetId ||
            pick.hostItemRelationId !== sum.rows.match ||
            pick.hostQuantityFieldId !== sum.rows.quantity
          )
            return fail(
              id,
              'a stock remainder follows its own lines, parent, item and quantity',
            );
          // An incoming movement can only settle a supply sum. A hand
          // edited definition must not subtract the receipt from demand.
          if (pick.direction === 'supply') {
            const listId = ITEM_FLOW_LISTS.find((name) =>
              id.endsWith(':surface.' + name),
            );
            if (!listId)
              return fail(id, 'a receipt settles a stock planning list');
            const ids = itemFlowFigureIds(id.split(':')[0]!, listId);
            const inTotal = (totalId: string, side: 'plus' | 'minus') =>
              figures.totals
                ?.find((total) => total.figureId === totalId)
                ?.[side].filter(
                  (operand) =>
                    'figure' in operand && operand.figure === sum.figureId,
                ).length ?? 0;
            if (
              inTotal(ids.onOrder, 'plus') !== 1 ||
              inTotal(ids.onOrder, 'minus') !== 0 ||
              inTotal(ids.committed, 'plus') !== 0 ||
              inTotal(ids.committed, 'minus') !== 0
            )
              return fail(id, 'a receipt can only reduce On order');
          }
          for (const [queryId, entityId, fieldId] of [
            [pick.lineQueryId, pick.lineEntityId, pick.lineQuantityFieldId],
            [pick.slipQueryId, pick.slipEntityId, pick.slipStateFieldId],
            ...(pick.direction === 'demand'
              ? [
                  [
                    pick.returnQueryId,
                    pick.returnEntityId,
                    pick.returnStateFieldId,
                  ] as const,
                  ...(pick.returnLine
                    ? [
                        [
                          pick.returnLine.queryId,
                          pick.returnLine.entityId,
                          pick.returnLine.quantityFieldId,
                        ] as const,
                      ]
                    : []),
                ]
              : [pick.sentBack, pick.takenBack].flatMap((back) =>
                  back
                    ? [
                        [
                          back.queryId,
                          back.entityId,
                          back.stateFieldId,
                        ] as const,
                        [
                          back.lineQueryId,
                          back.lineEntityId,
                          back.quantityFieldId,
                        ] as const,
                      ]
                    : [],
                )),
          ] as const) {
            const source = read(queryId);
            if (
              source.sourceEntity.targetId !== entityId ||
              !selects(source, fieldId) ||
              !('legalEntityScope' in source && source.legalEntityScope) ||
              source.filter.kind !== 'booleanPredicate' ||
              source.filter.value !== true
            )
              fail(
                id,
                'a stock remainder reads the company-scoped slip, its lines and returns',
              );
          }
        }
        if (sum.within) parentOf(rows, sum.within);
        if (sum.related) {
          const pointing = read(sum.related.query.targetId);
          const relation = relations.get(sum.related.relation);
          if (
            !relation ||
            relation.lifecycle !== 'active' ||
            relation.sourceEntity.targetId !== pointing.sourceEntity.targetId ||
            relation.targetEntity.targetId !== rows.sourceEntity.targetId
          )
            fail(
              id,
              "a figure's related rows point at its rows through a relation",
            );
          decimal(pointing, sum.related.quantity);
        }
        numbers.add(sum.figureId);
      }
      const listedDecimal = (fieldId: string) =>
        selected.has(fieldId) &&
        fields.get(fieldId)?.fieldType.kind === 'exactDecimalFieldType';
      // An enumeration of the listed row's own, and options of it.
      const listedOptions = (
        fieldId: string,
        values: readonly string[],
        what: string,
      ) => {
        const type = fields.get(fieldId)?.fieldType;
        unique(values, id, `${what} values`);
        if (
          !selected.has(fieldId) ||
          type?.kind !== 'enumFieldType' ||
          !values.every((value) =>
            type.options.some((option) => option.optionId === value),
          )
        )
          fail(
            id,
            `a ${what} names options of an enumeration the List selects`,
          );
      };
      // CATALOG-EXTRAS: per row, the first case holding the row's own value
      // of an enumeration, else the otherwise; a missing value leaves the
      // figure unstated. A percentage reads the List's one company -- the
      // legal entity it is read in -- through an unscoped list of companies;
      // the executor holds that list to the legal-entity master.
      for (const choice of figures.choices ?? []) {
        listedOptions(
          choice.by,
          choice.cases.flatMap((entry) => entry.values),
          'choice',
        );
        const taken = (
          value: NonNullable<
            SurfaceListFigures['choices']
          >[number]['otherwise'],
        ) => {
          if (!value) return;
          const operand = 'percent' in value ? value.percent.of : value;
          if (
            'figure' in operand
              ? !numbers.has(operand.figure)
              : !listedDecimal(operand.field)
          )
            fail(
              id,
              'a choice takes figures declared before it or exact decimals the List selects',
            );
          if (!('percent' in value)) return;
          const company = queries.get(value.percent.company.query.targetId);
          if (!('legalEntityScope' in query && query.legalEntityScope))
            fail(
              id,
              "a company's percentage is read only under a company List",
            );
          if (
            !company ||
            company.queryType !== 'list' ||
            company.lifecycle !== 'active' ||
            company.tier !== 'q0' ||
            ('legalEntityScope' in company && company.legalEntityScope) ||
            ('readModel' in company && company.readModel) ||
            !selects(company, value.percent.company.field) ||
            fields.get(value.percent.company.field)?.fieldType.kind !==
              'exactDecimalFieldType'
          )
            fail(
              id,
              "a company's percentage is an exact decimal of an active unscoped q0 list query",
            );
        };
        for (const entry of choice.cases) taken(entry.value);
        taken(choice.otherwise);
        numbers.add(choice.figureId);
      }
      for (const total of figures.totals ?? []) {
        for (const operand of [...total.plus, ...total.minus])
          if (
            'figure' in operand
              ? !numbers.has(operand.figure)
              : !listedDecimal(operand.field)
          )
            fail(
              id,
              'a total adds figures declared before it or exact decimals the List selects',
            );
        numbers.add(total.figureId);
      }
      for (const band of figures.bands ?? []) {
        if (!numbers.has(band.of))
          fail(id, 'a band names the range of a sum or a total');
        for (const entry of band.cases) {
          const threshold = entry.below ?? entry.atMost;
          // Exactly one test: a comparison, or the row's own enumeration.
          if (
            [entry.below, entry.atMost, entry.when].filter(
              (value) => value !== undefined,
            ).length !== 1 ||
            (threshold &&
              'field' in threshold &&
              !listedDecimal(threshold.field))
          )
            fail(
              id,
              'a band case compares with one fixed decimal or exact decimal the List selects',
            );
          if (
            threshold &&
            'figure' in threshold &&
            !numbers.has(threshold.figure)
          )
            fail(id, 'a band case compares with a figure declared before it');
          if (entry.when)
            listedOptions(entry.when.field, entry.when.values, 'band case');
        }
        unique(
          [...band.cases.map((entry) => entry.value), band.otherwise.value],
          id,
          'band values',
        );
      }
      for (const latest of figures.latest ?? []) {
        const rows = matched(latest.rows);
        const parent = parentOf(rows, latest.within);
        const by = fields.get(latest.by)?.fieldType;
        if (
          !selects(parent, latest.by) ||
          !(
            by?.kind === 'dateFieldType' ||
            (by?.kind === 'dateTimeFieldType' &&
              by.timezoneSemantics === 'utcInstant')
          ) ||
          !selects(parent, latest.value) ||
          fields.get(latest.value)?.fieldType.kind !== 'textFieldType'
        )
          fail(
            id,
            'a latest figure orders its parents by a date and reads a record id their query selects',
          );
        // Joined on the record id alone, with no company, as a label is.
        const label = queries.get(latest.label.query.targetId);
        if (
          !label ||
          label.queryType !== 'list' ||
          label.lifecycle !== 'active' ||
          label.tier !== 'q0' ||
          ('legalEntityScope' in label && label.legalEntityScope) ||
          !selects(label, latest.label.field)
        )
          fail(
            id,
            'a latest label reads a selected field of an active unscoped q0 list query',
          );
      }
    };
    if (list.figures) validateFigures(list.figures);
    if (list.ordersInto) {
      const problem = buyingOrdersProblem(model, id, list.ordersInto);
      if (problem) fail(id, problem);
    }
    if (list.madePlan) {
      const problem = madePlanProblem(model, id, list.madePlan);
      if (problem) fail(id, problem);
    }
    if (list.expected) {
      const problem = expectedProblem(model, id, list.expected);
      if (problem) fail(id, problem);
    }
    // CATALOG-EXTRAS: a search that also finds a row through its children,
    // each through its own relation once.
    if (list.searchChildren) {
      unique(
        list.searchChildren.map((child) => child.relation),
        id,
        'search children relations',
      );
      for (const child of list.searchChildren) {
        const problem = searchChildProblem(
          model,
          {
            queryId: child.query.targetId,
            relationId: child.relation,
            fieldId: child.field,
          },
          String(query.sourceEntity.targetId),
        );
        if (problem) fail(id, problem);
      }
    }
    if (list.rowActions) {
      unique(
        list.rowActions.map((action) => action.actionId),
        id,
        'row action ids',
      );
      // The page a row links to: the record surfaces over the List's records.
      // A section is a dataset of every one of them, so the link lands where
      // it says whichever page the runtime opens.
      const records = model.surfaces.filter(
        (candidate) =>
          candidate.surfaceRole === 'record' &&
          candidate.lifecycle === 'active' &&
          queries.get(String(candidate.dataSource.targetId))?.sourceEntity
            .targetId === query.sourceEntity.targetId,
      );
      if (records.length === 0)
        fail(id, "list row actions link to the record page of the List's rows");
      const ordered = [...list.rowActions].sort(
        (left, right) =>
          left.orderKey - right.orderKey ||
          compareCodeUnits(left.actionId, right.actionId),
      );
      for (const [index, action] of ordered.entries()) {
        if (!action.when) {
          // The first action whose condition holds is the row's: nothing
          // after an unconditional one could ever be shown.
          if (index < ordered.length - 1)
            fail(
              action.actionId,
              'an unconditional row action is the last one',
            );
        } else {
          const filters = action.when.filters ?? [];
          if (
            filters.length === 0 &&
            !action.when.open &&
            action.when.supply === undefined
          )
            fail(
              action.actionId,
              'a row action condition names a filter, open or supply',
            );
          unique(
            filters.map((filter) => filter.field),
            action.actionId,
            'row action filter fields',
          );
          for (const filter of filters)
            filterable(filter.field, filter.value, action.actionId);
          if (action.when.open && !list.progress)
            fail(
              action.actionId,
              "a row action's open condition needs the List's declared progress",
            );
          if (action.when.supply && !list.progress?.supply)
            fail(
              action.actionId,
              "a row action's supply condition needs the List's declared supply",
            );
        }
        if (
          action.section !== undefined &&
          !records.every((record) =>
            (
              ('composition' in record ? record.composition : undefined) as
                SurfaceComposition | undefined
            )?.children.some((child) => child.datasetId === action.section),
          )
        )
          fail(
            action.actionId,
            "a row action's section is a dataset of the List's record page",
          );
      }
    }
    // The gateway accepts at most four exact filters per request: the busiest
    // view's filters plus every declared filter must fit, or some would drop.
    if (
      Math.max(
        0,
        ...list.views.map((view) => (view.layout ? 0 : view.filters.length)),
      ) +
        list.filters.length >
      4
    )
      fail(id, 'a view and the list filters together use at most four fields');
    const viewFields = new Set(
      list.views.flatMap((view) =>
        view.layout ? [] : view.filters.map((filter) => filter.field),
      ),
    );
    unique(
      list.filters.map((filter) => filter.filterId),
      id,
      'filter ids',
    );
    unique(
      list.filters.map((filter) => filter.field),
      id,
      'filter fields',
    );
    for (const filter of list.filters) {
      if (viewFields.has(filter.field))
        fail(filter.filterId, 'a filter field is not also a view field');
      unique(
        filter.options.map((option) => option.value),
        filter.filterId,
        'filter option values',
      );
      for (const option of filter.options)
        filterable(filter.field, option.value, filter.filterId);
    }
    // PAY-FILE-1: a file writes what its own view shows.
    for (const view of list.views) {
      if (!view.file) continue;
      const shown =
        view.layout?.columns ?? list.columns.map(({ columnId }) => columnId);
      if (
        view.file.layout &&
        layoutColumns(view.file.layout).some(
          (one) => !(shown as readonly string[]).includes(one),
        )
      )
        fail(view.viewId, 'a file writes only columns that its view shows');
      if (view.file.layout && isNumbered(view.file.layout) && !view.file.once)
        fail(view.viewId, 'a file with a number is one that is kept');
      if (view.file.once && list.source)
        fail(
          view.viewId,
          'only a file of records can keep each of them to one',
        );
    }
    if (
      (list.export || list.views.some((view) => view.file)) &&
      !(
        'exportMaximumResultCount' in query &&
        query.exportMaximumResultCount !== undefined
      )
    )
      fail(id, 'a list export requires the query to declare its export limit');
  }
}
