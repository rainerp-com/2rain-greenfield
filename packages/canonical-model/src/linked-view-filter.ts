/**
 * SMALL-GAPS-271: a saved view that keeps or leaves out rows by the stage or a
 * choice of the record one of its links names ("open tasks, without those of
 * jobs still in Draft"). The condition stands in the list's one statement, so
 * the page, the count on its tab, a card that counts the view and the CSV
 * cannot differ. A row whose link is empty, or names a record that is not the
 * reader's own, is told nothing about: `except` keeps it, the other drops it.
 */

/** An older reader would show the whole list under the view's name. */
export const LINKED_VIEW_SURFACE_READER = 227;
/** How many such conditions one view holds. */
export const MAXIMUM_LINKED_FILTERS = 2;
/** How many stages or choices one condition names. */
export const MAXIMUM_LINKED_VALUES = 8;

export interface LinkedViewFilter {
  /** A link of the listed record type that the list shows as a column. */
  readonly relation: string;
  /** The stage or a choice of the record it names. */
  readonly field: string;
  readonly values: readonly string[];
  /** Leave these out; without it only these are kept. */
  readonly except?: true | undefined;
}

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const target = (value: unknown): string =>
  isRow(value) ? String(value.targetId ?? '') : '';
const rows = (value: unknown): readonly Row[] =>
  Array.isArray(value) ? value.filter(isRow) : [];

/** Whether a saved view reads the records its rows link to. */
export const readsLinkedRecords = (view: {
  readonly linked?: readonly unknown[] | undefined;
}): boolean => (view.linked?.length ?? 0) > 0;

/** Whether any List of these surfaces has such a view. */
export const surfacesReadLinkedRecords = (
  surfaces: readonly unknown[],
): boolean =>
  rows(surfaces).some(
    ({ list }) => isRow(list) && rows(list.views).some(readsLinkedRecords),
  );

/** The list query that shows the linked record's name in the link's column. */
export function linkedListQueryId(
  columns: readonly {
    readonly field: string;
    readonly relation?: unknown;
    readonly reference?:
      { readonly query: { readonly targetId: string } } | undefined;
  }[],
  relationId: string,
): string | null {
  return (
    columns.find((column) => column.field === relationId && column.relation)
      ?.reference?.query.targetId ?? null
  );
}

/** Why a view's condition cannot stand on this list; null when it can. */
export function linkedViewProblem(
  model: {
    readonly fields: readonly unknown[];
    readonly relations: readonly unknown[];
    readonly queries: readonly unknown[];
  },
  listedEntityId: string,
  columns: Parameters<typeof linkedListQueryId>[0],
  { relation, field, values }: LinkedViewFilter,
): string | null {
  const link = rows(model.relations).find((r) => r.relationId === relation);
  const queryId = linkedListQueryId(columns, relation);
  if (
    !link ||
    link.cardinality !== 'manyToOne' ||
    target(link.sourceEntity) !== listedEntityId ||
    queryId === null
  )
    return 'a view reads a linked record only through a link its List shows as a column';
  const type = rows(model.fields).find(
    (f) =>
      f.fieldId === field && target(f.entity) === target(link.targetEntity),
  )?.fieldType;
  const options = isRow(type) ? rows(type.options) : [];
  if (!isRow(type) || type.kind !== 'enumFieldType')
    return 'a view compares the stage or a choice of the linked record';
  if (
    new Set(values).size !== values.length ||
    values.some((value) => !options.some((o) => o.optionId === value))
  )
    return 'a view compares distinct stages or choices the linked record has';
  const query = rows(model.queries).find((q) => q.queryId === queryId);
  if (!rows(query?.selections).some((s) => target(s.field) === field))
    return "a view compares a value the linked record's own list reads";
  return null;
}

const either = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;

/** The condition in words, the same on the list, the form and the approval. */
export function linkedFilterWords(
  link: string,
  field: string,
  values: readonly string[],
  except: boolean,
): string {
  return except
    ? `leaves out records whose ${link} has ${field} ${either(values)}`
    : `keeps only records whose ${link} has ${field} ${either(values)}`;
}
/** What a row without a link does, and who may open the view. */
export const linkedFilterMeaning = (link: string, except: boolean): string =>
  `One without a ${link} ${except ? 'stays' : 'is left out'}. Who may not see the ${link} records cannot open this view.`;
