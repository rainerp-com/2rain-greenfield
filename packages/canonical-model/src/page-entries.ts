import type { EngineCatalogue } from './engine-sources.js';
import { readsRollups } from './line-totals.js';
import { linkedColumnId } from './record-sources.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

/**
 * RECORD-PARTS-1: what a part can show beside the sources of the engines: the
 * record's own facts, the figures engines declare of it, and the rows of its
 * lines or of the records that link to it, read by the same list everybody
 * reads them by. They are named like a source (`page:...`), so that a part, its
 * form, the assistant and the words for the approver know one kind of entry.
 */
export const PAGE_FACTS = 'page:facts';
export const PAGE_FIGURES = 'page:figures';
const ROWS = /^page:(lines|linked)\/([^/]+)\/([^/]+)$/u;
/** The most rows one entry shows; it says when there are more. */
export const PAGE_ROWS = 50;
/** TOTALS-LINE-1: the lines are the record itself, so more of them stand. */
export const PAGE_LINES = 200;
export const pageRowsShown = (kind: 'lines' | 'linked'): number =>
  kind === 'lines' ? PAGE_LINES : PAGE_ROWS;

export interface PageRows {
  readonly source: string;
  /** Lines live in the record; linked records name it. */
  readonly kind: 'lines' | 'linked';
  readonly relationId: string;
  /** The list they are read by. */
  readonly queryId: string;
}
export function pageRowsOf(source: string): PageRows | null {
  const [, kind, relationId, queryId] = ROWS.exec(source) ?? [];
  return kind && relationId && queryId
    ? { source, kind: kind as PageRows['kind'], relationId, queryId }
    : null;
}
export const isPageEntry = (source: string) =>
  source === PAGE_FACTS || source === PAGE_FIGURES || ROWS.test(source);

export interface PageEntryOffered {
  readonly sourceId: string;
  readonly label: string;
  readonly row: string;
  readonly columns: readonly {
    readonly columnId: string;
    readonly label: string;
    /** TOTALS-LINE-1: a total, of the row or of the record it links to. */
    readonly total?: true;
  }[];
}
const grouped = (all: readonly Json[], by: (one: Json) => string) => {
  const found = new Map<string, Json[]>();
  for (const one of all)
    found.set(by(one), [...(found.get(by(one)) ?? []), one]);
  return found;
};

/** What each record type of a design offers of its own; the design is walked
 * once, however many types and pages it has. */
export function pageEntries(
  definition: unknown,
  { figuresOf }: Pick<EngineCatalogue, 'figuresOf'>,
  /** What the pages call a link; its label stands on them, not on the link.
   * Handed in by who asks (`relationLabels` of Customize). */
  linkCalled: (relationId: string) => string,
): (typeId: string) => readonly PageEntryOffered[] {
  const fields = grouped(rows(definition, 'fields').filter(active), (field) =>
    target(field.entity),
  );
  const types = new Map(
    rows(definition, 'entities').map((one) => [String(one.entityId), one]),
  );
  const stages = new Map(
    rows(definition, 'stateMachines')
      .filter(active)
      .map((machine) => [target(machine.entity), stateFieldIdOf(machine)]),
  );
  const inward = grouped(
    rows(definition, 'relations').filter(
      (one) => active(one) && one.cardinality !== 'manyToMany',
    ),
    (relation) => target(relation.targetEntity),
  );
  const lists = new Map(
    rows(definition, 'queries')
      .filter(({ queryType }) => queryType === 'list')
      .map((query) => [String(query.queryId), query]),
  );
  /** The list a type is read by: the one its own page of all of them uses, else
   * the one the lines of a record are read by. */
  const listOf = new Map<string, string>();
  for (const surface of rows(definition, 'surfaces').filter(active)) {
    const children = rows(surface.composition, 'children').map(({ query }) =>
      target(query),
    );
    for (const queryId of [
      ...(surface.surfaceRole === 'list' ? [target(surface.dataSource)] : []),
      ...children,
    ]) {
      const typeId = target(lists.get(queryId)?.sourceEntity);
      if (typeId && !listOf.has(typeId)) listOf.set(typeId, queryId);
    }
  }
  const columnsOf = (typeId: string, read?: ReadonlySet<string>) => [
    ...(stages.has(typeId)
      ? [{ columnId: stages.get(typeId)!, label: 'Status' }]
      : []),
    ...(fields.get(typeId) ?? []).flatMap((field) => {
      const columnId = String(field.fieldId);
      return columnId === stages.get(typeId) || (read && !read.has(columnId))
        ? []
        : [{ columnId, label: String(field.label) }];
    }),
  ];
  // TOTALS-LINE-1: the totals a type's own page is read with, by the type.
  const totalled = new Set(
    rows(definition, 'queries').flatMap((query) =>
      readsRollups({
        queryType: String(query.queryType),
        lifecycle: String(query.lifecycle ?? 'active'),
        tier: String(query.tier),
        ...(query.readModel !== undefined && { readModel: query.readModel }),
      })
        ? [target(query.sourceEntity)]
        : [],
    ),
  );
  const totals = grouped(
    ['rollups', 'derivedTotals'].flatMap((name) => rows(definition, name)),
    (total) => String(total.entityId),
  );
  const outward = grouped(
    rows(definition, 'relations').filter(
      (one) =>
        active(one) &&
        one.cardinality !== 'manyToMany' &&
        one.ownership !== 'parentScopedChild',
    ),
    (relation) => target(relation.sourceEntity),
  );
  const totalsOf = (typeId: string) =>
    totalled.has(typeId) ? (totals.get(typeId) ?? []) : [];
  /** Of each row, and of the record a link of the row names. */
  const totalColumns = (typeId: string) => [
    ...totalsOf(typeId).map((total) => ({
      columnId: String(total.fieldId),
      label: String(total.label),
      total: true as const,
    })),
    ...(outward.get(typeId) ?? []).flatMap((relation) =>
      totalsOf(target(relation.targetEntity)).map((total) => ({
        columnId: linkedColumnId(
          [String(relation.relationId)],
          String(total.fieldId),
        ),
        label: `${linkCalled(String(relation.relationId))}: ${String(total.label)}`,
        total: true as const,
      })),
    ),
  ];
  return (typeId) => {
    const facts = columnsOf(typeId);
    const figures = figuresOf.get(typeId) ?? [];
    const links = inward.get(typeId) ?? [];
    return [
      ...(facts.length
        ? [
            {
              sourceId: PAGE_FACTS,
              label: 'Facts of this record',
              row: 'What is saved on the record itself.',
              columns: facts,
            },
          ]
        : []),
      ...(figures.length
        ? [
            {
              sourceId: PAGE_FIGURES,
              label: 'Figures of this record',
              row: 'What is worked out about the record, each time it is opened.',
              columns: figures.map(({ figureId, label }) => ({
                columnId: figureId,
                label,
              })),
            },
          ]
        : []),
      ...links.flatMap((relation): PageEntryOffered[] => {
        const from = target(relation.sourceEntity);
        const type = types.get(from);
        const queryId = listOf.get(from);
        if (!active(type) || !queryId) return [];
        const read = new Set(
          rows(lists.get(queryId), 'selections').map(({ field }) =>
            target(field),
          ),
        );
        const columns = [...columnsOf(from, read), ...totalColumns(from)];
        const lines = relation.ownership === 'parentScopedChild';
        const several =
          links.filter((one) => target(one.sourceEntity) === from).length > 1;
        const name = String(type.label);
        const link = linkCalled(String(relation.relationId));
        return columns.length
          ? [
              {
                sourceId: `page:${lines ? 'lines' : 'linked'}/${String(relation.relationId)}/${queryId}`,
                label: several ? `${name}: ${link}` : name,
                row: lines
                  ? 'One line of this record.'
                  : `One record that names this one as its “${link}”.`,
                columns,
              },
            ]
          : [];
      }),
    ];
  };
}
