import type { EngineCatalogue } from './engine-sources.js';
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
        const columns = columnsOf(from, read);
        const lines = relation.ownership === 'parentScopedChild';
        const several =
          links.filter((one) => target(one.sourceEntity) === from).length > 1;
        const name = String(type.label);
        const link = String(relation.label);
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
