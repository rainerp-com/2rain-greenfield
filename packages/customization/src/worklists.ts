/**
 * APP-QUALITY-1: what waits in a company, as views and cards it can keep.
 * Worked out from what its engines do and from no name: a record type that
 * books something for a time has records that go out today, come back today and
 * are past their end; a paper that is owed to the company is not yet paid.
 * Each is an ordinary change a person could make, and is offered once.
 */
import { active, rows, target } from '../../canonical-model/src/record-fact.js';
import { APP_QUALITY_LIMITS } from '../../canonical-model/src/app-quality.js';

import { bookingStatesTargets } from './booking-states.js';
import { applyOne } from './apply.js';
import type { SingleCustomizationPatch } from './patch.js';

type Row = Record<string, unknown>;

const schemaVersion = 'v6' as const;
const field = (fieldId: string) =>
  ({ kind: 'field', schemaVersion, fieldId, select: 'value' }) as const;
const today = (add: number) =>
  ({ kind: 'today', schemaVersion, of: 'day', add }) as const;
const compared = (left: unknown, operator: string, right: unknown) => ({
  kind: 'comparison',
  schemaVersion,
  operator,
  left,
  right,
});
const oneOf = (fieldId: string, values: readonly string[]) => {
  const terms = values.map((value) =>
    compared(field(fieldId), 'equal', {
      kind: 'literal',
      schemaVersion,
      scalar: { kind: 'text', value },
    }),
  );
  return terms.length === 1 ? terms[0]! : { kind: 'any', schemaVersion, terms };
};
const all = (...terms: readonly unknown[]) => ({
  kind: 'all',
  schemaVersion,
  terms,
});

interface Worklist {
  readonly entityId: string;
  readonly label: string;
  readonly where: unknown;
  /** It stands on Today, and so at the head of the menu. */
  readonly card: boolean;
}

/** The start and end a booking takes from its record. */
function periodOf(def: unknown, holds: string): Row | undefined {
  for (const surface of rows(def, 'surfaces').filter(active))
    for (const action of rows(surface.composition, 'actions'))
      if (
        rows(action, 'steps').some((step) => target(step.operation) === holds)
      )
        for (const input of rows(action, 'inputs'))
          if (input.periodFrom) return input.periodFrom as Row;
  return undefined;
}

function worklists(def: Readonly<Record<string, unknown>>): Worklist[] {
  const found: Worklist[] = [];
  const states = bookingStatesTargets(def as never);
  for (const operation of rows(def, 'operations').filter(active)) {
    const booking = operation.booking as Row | undefined;
    if (booking?.operation !== 'hold') continue;
    const period = periodOf(def, String(operation.operationId));
    const live = states.find(({ slotId }) => slotId === booking.slotId);
    if (!period || !live?.current?.length) continue;
    const entityId = String(booking.ownerEntity);
    const agreed = oneOf(live.stateField, live.current);
    const [start, end] = [
      field(String(period.start)),
      field(String(period.end)),
    ];
    const onToday = (when: unknown) =>
      all(
        agreed,
        compared(when, 'greaterThanOrEqual', today(0)),
        compared(when, 'lessThan', today(1)),
      );
    found.push(
      {
        entityId,
        label: 'Going out today',
        where: onToday(start),
        card: true,
      },
      {
        entityId,
        label: 'Coming back today',
        where: onToday(end),
        card: true,
      },
      {
        entityId,
        label: 'Overdue',
        where: all(agreed, compared(end, 'lessThan', today(0))),
        card: false,
      },
    );
  }
  for (const item of rows(def, 'openItems')) {
    const stages = item.states as Row | undefined;
    if (item.direction !== 'receivable' || item.side !== 'debit') continue;
    if (!item.lines || !stages) continue;
    const machine = String(stages.machineId).replace(
      ':',
      ':derived_state_field.',
    );
    found.push({
      entityId: String(item.entityId),
      label: 'Not yet paid',
      where: oneOf(
        machine,
        [stages.open, stages.partiallySettled].filter(Boolean).map(String),
      ),
      card: true,
    });
  }
  return found;
}

/** As many columns as a view holds: a page shows the main ones at first. */
const MOST_COLUMNS = 16;

/**
 * The columns of a paper that is owed, by what each is to the engine: whose it
 * is, its number and day, where it stands, what it comes to and what is open.
 * The steps in between stay a tick away.
 */
function paperColumns(list: unknown, item: Row): Row | undefined {
  const ofField = (fieldId: unknown) =>
    rows(list, 'columns').find((column) => column.field === fieldId);
  const title = rows(list, 'columns').find(({ role }) => role === 'title');
  const status = rows(list, 'columns').find(({ role }) => role === 'status');
  const order = [
    ...new Set(
      [
        title,
        ofField(item.numberFieldId),
        ofField(item.counterpartyRelationId),
        ofField(item.documentDateFieldId),
        status,
        ofField(item.totalFieldId),
        ofField(item.balanceFieldId),
      ].flatMap((column) => (column ? [String(column.field)] : [])),
    ),
  ];
  const hide = [
    item.currencyFieldId,
    item.subtotalFieldId,
    item.appliedFieldId,
  ].flatMap((fieldId) => (ofField(fieldId) ? [String(fieldId)] : []));
  if (order.length <= 3) return undefined;
  const current = [...rows(list, 'columns')]
    .sort((one, two) => Number(one.orderKey) - Number(two.orderKey))
    .map(({ field }) => String(field));
  // It is an offer to arrange the columns, not another identical change
  // each time a setup's suggestions are read.
  if (!hide.length && order.every((field, i) => field === current[i]))
    return undefined;
  return { order, hide };
}

/** The everyday order of a list of the company's own type. It is an offer
 * of an ordinary arrangeLayout, never a renderer guessing that an owner's
 * stored order was unedited. */
function everydayOrder(def: unknown, list: unknown): readonly string[] {
  const fields = new Map(
    rows(def, 'fields').map((field) => [field.fieldId, field]),
  );
  const place = (column: Row) =>
    column.role === 'title'
      ? 0
      : column.reference
        ? 1
        : (fields.get(column.field)?.fieldType as Row | undefined)?.kind ===
            'moneyFieldType'
          ? 4
          : column.role === 'status'
            ? 3
            : 2;
  const current = [...rows(list, 'columns')].sort(
    (one, two) => Number(one.orderKey) - Number(two.orderKey),
  );
  const ordered = [...current].sort(
    (one, two) =>
      place(one) - place(two) || Number(one.orderKey) - Number(two.orderKey),
  );
  return ordered.some((one, i) => one !== current[i])
    ? ordered.map(({ field }) => String(field))
    : [];
}

/** The changes that give a company the worklists it does not have yet. */
export function suggestedWorklists(
  authored: Readonly<Record<string, unknown>>,
): readonly SingleCustomizationPatch[] {
  const changes: SingleCustomizationPatch[] = [];
  let after = structuredClone(authored) as Record<string, unknown>;
  const makeTogether = (offered: readonly unknown[]) => {
    const patches = offered as readonly SingleCustomizationPatch[];
    // Refusal must not leave a half-arranged design, or a compact view with
    // no way to the rest. Try the whole offer on one private draft first.
    const trial = structuredClone(after);
    const accepted: SingleCustomizationPatch[] = [];
    for (const patch of patches) {
      if (applyOne(trial, patch, [...changes, ...accepted])) return false;
      accepted.push(patch);
    }
    after = trial;
    changes.push(...accepted);
    return true;
  };
  const make = (change: unknown) => makeTogether([change]);
  const surfaceOf = (entityId: string) => {
    const queries = new Set(
      rows(after, 'queries')
        .filter((query) => target(query.sourceEntity) === entityId)
        .map(({ queryId }) => String(queryId)),
    );
    return rows(after, 'surfaces').find(
      (surface) =>
        active(surface) &&
        surface.surfaceRole === 'list' &&
        surface.list &&
        queries.has(target(surface.dataSource) ?? ''),
    );
  };
  const papers = new Set(
    rows(authored, 'openItems').map(({ entityId }) => String(entityId)),
  );
  for (const entity of rows(authored, 'entities').filter(active)) {
    const id = String(entity.entityId);
    if (!/:entity\.custom_/u.test(id) || papers.has(id)) continue;
    const surface = surfaceOf(id);
    if (!surface || (surface.list as Row).source || surface.layouts) continue;
    const order = everydayOrder(authored, surface.list);
    if (order.length)
      make({ kind: 'arrangeLayout', surface: surface.surfaceId, order });
  }
  for (const item of rows(authored, 'openItems')) {
    const surface = surfaceOf(String(item.entityId));
    const columns = surface && paperColumns(surface.list, item);
    if (columns)
      make({ kind: 'arrangeLayout', surface: surface.surfaceId, ...columns });
  }
  const priceProposals = new Set(
    rows(authored, 'billingPlans').flatMap((plan) => {
      const bindings = plan.bindings as Row | undefined;
      return typeof bindings?.termsFieldId === 'string'
        ? [bindings.termsFieldId]
        : [];
    }),
  );
  // In a new setup, offer ordinary saved views for wide custom lists.
  // This is an explicit authoring choice, not a renderer trimming an existing
  // list. The first unfiltered view is compact; all columns are one tab away.
  // An existing view of any kind is never replaced.
  for (const entity of rows(authored, 'entities').filter(active)) {
    const id = String(entity.entityId);
    if (!/:entity\.custom_/u.test(id)) continue;
    const surface = surfaceOf(id);
    if (
      !surface ||
      (surface.list as Row).source ||
      rows(surface.list, 'views').length
    )
      continue;
    const columns = [...rows(surface.list, 'columns')].sort(
      (a, b) => Number(a.orderKey) - Number(b.orderKey),
    );
    const publicColumns = columns.filter(
      (column) =>
        column.role === 'title' || !priceProposals.has(String(column.field)),
    );
    if (
      columns.length <= APP_QUALITY_LIMITS.columns &&
      publicColumns.length === columns.length
    )
      continue;
    const rank = (column: Row) =>
      column.role === 'title'
        ? 0
        : column.role === 'status'
          ? 1
          : column.format === 'money' || column.total
            ? 2
            : 3;
    const keep = new Set(
      [...publicColumns]
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, APP_QUALITY_LIMITS.columns),
    );
    const ids = (all: readonly Row[]) =>
      all.map(({ columnId }) => String(columnId));
    makeTogether([
      {
        kind: 'saveListView',
        surface: surface.surfaceId,
        label: 'All',
        columns: ids(columns.filter((column) => keep.has(column))),
        sort: [],
        filters: [],
      },
      {
        kind: 'saveListView',
        surface: surface.surfaceId,
        label: 'All columns',
        columns: ids(columns),
        sort: [],
        filters: [],
      },
    ]);
  }
  for (const { entityId, label, where, card } of worklists(authored)) {
    const surface = surfaceOf(entityId);
    if (!surface) continue;
    const viewOf = () =>
      rows(surfaceOf(entityId)?.list, 'views').find(
        (view) => view.label === label,
      );
    if (viewOf()) continue;
    const columns = rows(surface.list, 'columns')
      .slice(0, MOST_COLUMNS)
      .map(({ columnId }) => columnId);
    const made = make({
      kind: 'saveListView',
      surface: surface.surfaceId,
      label,
      columns,
      sort: [],
      filters: [],
      conditions: where,
    });
    const view = viewOf();
    if (made && card && view)
      make({
        kind: 'addMetricCard',
        surface: surface.surfaceId,
        label,
        view: view.viewId,
      });
  }
  return changes;
}
