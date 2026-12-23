/**
 * TOTALS-SHOWN-1: the one place that puts an added value where people see it.
 * Every change kind that adds a field, a link or a total calls it: a record
 * page that has an arrangement of its own shows only the columns in it, and a
 * list only its own columns, so a value nobody places is stored and unseen.
 */
import {
  LIST_TOTAL_PAGE_LIMIT,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import {
  placeAddedLayoutField,
  reseatAdoptedLayouts,
} from '../layout-revision.js';
import { declareDefaultList, recordComposition } from './editor.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  RECORD_FIELD_DISPLAY_LIMIT,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  version,
} from './shared.js';

/** Where an added value may stand, by the surfaces of its record type. */
export interface Placement {
  readonly fieldId: string;
  /** The arrangements of its record page, and its column there. */
  readonly page?: {
    readonly compositions: readonly Json[];
    readonly column: Json;
  };
  /** The declared list, and its column there. */
  readonly list?: { readonly declared: Json; readonly column: Json };
  /**
   * The record page whose arrangement this change may have declared: every
   * adopted layout of it is seated on the new base first.
   */
  readonly reseat?: Json;
  /** The table of rows it is a column of, on another record's page. */
  readonly rows?: { readonly columns: Json[]; readonly column: Json };
}

/**
 * Place one added value on its record page, in its list and in every layout
 * an owner has adopted. A page or a list that already shows as many values as
 * it can keeps what it has; the answer says where the value now stands.
 */
export function placeAddedField(
  authored: Json,
  { fieldId, page, list: listed, reseat, rows }: Placement,
): { readonly page: boolean; readonly list: boolean } {
  let onPage = false;
  for (const composition of page?.compositions ?? []) {
    const fields = composition.fields as Json[];
    if (fields.length >= RECORD_FIELD_DISPLAY_LIMIT) continue;
    fields.push({ ...page!.column, orderKey: nextOrder(fields) });
    onPage = true;
  }
  let onList = false;
  if (listed) {
    const columns = listed.declared.columns as Json[];
    if (columns.length < LIST_COLUMN_DISPLAY_LIMIT) {
      columns.push({
        ...listed.column,
        orderKey: nextOrder(columns),
        priority: columns.length,
      });
      onList = true;
    }
  }
  if (rows)
    rows.columns.push({ ...rows.column, orderKey: nextOrder(rows.columns) });
  const definition = authored as unknown as LayoutDefinition;
  if (reseat) reseatAdoptedLayouts(definition, reseat);
  placeAddedLayoutField(definition, fieldId);
  return { page: onPage, list: onList };
}

/** The most totals one table of rows carries under it (the schema's bound). */
const TOTALS_UNDER_ROWS_LIMIT = 8;

export type TotalPlace = 'page' | 'list';
type Total = { readonly fieldId: string; readonly label: string };

const rowsOf = (authored: Json, name: string): Json[] =>
  authored[name] === undefined ? [] : list(authored, name);

/** The links whose records a total, or a formula over totals, reads. */
function relationsRead(authored: Json, fieldId: string): ReadonlySet<string> {
  const found = new Set<string>();
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const total = rowsOf(authored, 'rollups').find((r) => r.fieldId === id);
    if (total) {
      if (total.relationId !== undefined) found.add(String(total.relationId));
      return;
    }
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (typeof value === 'object' && value !== null)
        for (const [key, entry] of Object.entries(value))
          if (key === 'fieldId' && typeof entry === 'string') visit(entry);
          else walk(entry);
    };
    walk(
      rowsOf(authored, 'derivedTotals').find((r) => r.fieldId === id)
        ?.expression,
    );
  };
  visit(fieldId);
  return found;
}

/** The record page, list and own read of a record type, as far as it has them. */
export function totalSurfaces(authored: Json, entityId: string) {
  const [namespace] = entityId.split(':');
  const local = localOf(entityId);
  const surface = (role: string) =>
    list(authored, 'surfaces').find(
      (s) => s.surfaceId === `${namespace}:surface.${local}_${role}`,
    );
  const query = (type: string) =>
    list(authored, 'queries').find(
      (q) =>
        q.queryId === `${namespace}:query.${local}_${type}` &&
        q.queryType === type &&
        (q.lifecycle ?? 'active') === 'active' &&
        q.tier === 'q0' &&
        !q.readModel &&
        (q.sourceEntity as Json).targetId === entityId,
    );
  const get = query('get');
  const detail = surface('detail');
  const listing = surface('list');
  return {
    get,
    detail:
      get && (detail?.dataSource as Json | undefined)?.targetId === get.queryId
        ? detail
        : undefined,
    listing: get && listing?.surfaceRole === 'list' ? listing : undefined,
  };
}

/** Where a total stands now. */
export function totalPlaces(
  authored: Json,
  entityId: string,
  fieldId: string,
): readonly TotalPlace[] {
  const { detail, listing } = totalSurfaces(authored, entityId);
  const shows = (declared: Json | undefined, key: string) =>
    ((declared?.[key] ?? []) as Json[]).some((c) => c.field === fieldId);
  return [
    ...(shows(detail?.composition as Json | undefined, 'fields')
      ? ['page' as const]
      : []),
    ...(shows(listing?.list as Json | undefined, 'columns')
      ? ['list' as const]
      : []),
  ];
}

/**
 * Show a total, or a formula over totals, on its record page and in its list
 * through `placeAddedField`. On the page it stands under the table of the rows
 * it adds up when the page has that table, otherwise among the details. The
 * list reads it per row through the record type's own get, so a page of that
 * list is held to LIST_TOTAL_PAGE_LIMIT rows. Returns the places asked for
 * that have no room or do not exist.
 */
export function placeTotal(
  authored: Json,
  entityId: string,
  total: Total,
  places: readonly TotalPlace[],
): readonly TotalPlace[] {
  const { get, detail, listing } = totalSurfaces(authored, entityId);
  const standing = totalPlaces(authored, entityId, total.fieldId);
  const wants = (place: TotalPlace) =>
    places.includes(place) && !standing.includes(place);
  const local = localOf(total.fieldId);
  const namespace = namespaceOf(authored);
  let composition: Json | undefined;
  if (wants('page') && detail)
    composition = recordComposition(authored, detail, entityId);
  let declared: Json | undefined;
  if (wants('list') && listing)
    declared =
      (listing.list as Json | undefined) ??
      declareDefaultList(
        authored,
        listing,
        list(authored, 'queries').find(
          (q) => q.queryId === (listing.dataSource as Json).targetId,
        )!,
        entityId,
      );
  const columnId = `${namespace}:column.${local}`;
  const room =
    composition &&
    (composition.fields as Json[]).length < RECORD_FIELD_DISPLAY_LIMIT;
  if (room) {
    const relations = relationsRead(authored, total.fieldId);
    const under = (composition!.children as Json[]).find(
      (child) =>
        relations.has(
          String((child.parent as Json | undefined)?.relationId ?? ''),
        ) &&
        !(child.presentation as Json | undefined)?.rail &&
        ((child.totals ?? []) as string[]).length < TOTALS_UNDER_ROWS_LIMIT,
    );
    if (under) under.totals = [...((under.totals ?? []) as string[]), columnId];
  }
  const placed = placeAddedField(authored, {
    fieldId: total.fieldId,
    ...(composition && {
      reseat: detail!,
      page: {
        compositions: [composition],
        column: {
          columnId,
          field: total.fieldId,
          label: total.label,
          showWhenEmpty: true,
        },
      },
    }),
    ...(declared && {
      list: {
        declared,
        column: {
          columnId: `${namespace}:list_column.${local}`,
          field: total.fieldId,
          label: total.label,
          role: 'value',
          sortable: false,
          total: {
            query: {
              kind: 'queryReference',
              schemaVersion: version,
              targetId: get!.queryId,
            },
          },
        },
      },
    }),
  });
  if (placed.list)
    declared!.pageSize = Math.min(
      Number(declared!.pageSize),
      LIST_TOTAL_PAGE_LIMIT,
    );
  return places.filter((place) => wants(place) && !placed[place]);
}

/** A total people cannot see somewhere it could stand. */
export interface UnshownTotal {
  readonly entityId: string;
  readonly fieldId: string;
  readonly label: string;
  readonly missing: readonly TotalPlace[];
}

/** Every live total with a place it could be shown and is not. */
export function unshownTotals(definition: Json): readonly UnshownTotal[] {
  return [
    ...rowsOf(definition, 'rollups'),
    ...rowsOf(definition, 'derivedTotals'),
  ].flatMap((total) => {
    const entityId = String(total.entityId);
    const fieldId = String(total.fieldId);
    const { detail, listing } = totalSurfaces(definition, entityId);
    const standing = totalPlaces(definition, entityId, fieldId);
    const missing = [
      ...(detail ? ['page' as const] : []),
      ...(listing ? ['list' as const] : []),
    ].filter((place) => !standing.includes(place));
    return missing.length
      ? [{ entityId, fieldId, label: String(total.label), missing }]
      : [];
  });
}
