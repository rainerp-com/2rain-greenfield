/**
 * FIND-AND-NOTICE-1: one search over everything, as rows any list can show. Its
 * list has no rows until somebody types: then each type's own list is asked, as
 * the person who types, and the answers stand together, the best first. It names
 * no type: every one with a list and a page of its own takes part, the types a
 * company made this morning too.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

const P = 'northstar.find';
export const FIND_PROVIDER = P;
export const FIND_SOURCE = `${P}:source.records`;
/** The most answers of one type; a search with more says so. */
export const FIND_OF_TYPE = 50;
export const FIND_LIMIT = 5_000;
export const FIND = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  where: `${P}:column.where`,
  fit: `${P}:column.fit`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const FITS = {
  exact: `${P}:fit.f1_exact`,
  field: `${P}:fit.f1_field`,
  begins: `${P}:fit.f2_begins`,
  holds: `${P}:fit.f3_holds`,
  nearly: `${P}:fit.f4_nearly`,
} as const;

export const findPartId = (entityId: string) =>
  `${P}:part.${entityId.split(':entity.')[1] ?? 'type'}`;

/** What the reading half needs of one type, by its part (`detail`). */
export interface FindType {
  readonly entityId: string;
  /** The field its records are called by. */
  readonly title: string;
  /** What it is told apart by: that field, and those a record is resolved by.
   * Only one of these is exactly the record. */
  readonly keys: readonly string[];
  /** It is a line or another part of a record, so never the thing itself. */
  readonly ofAnother: boolean;
  /** What the person reads beside each text. */
  readonly labels: Readonly<Record<string, string>>;
}

/** Each type that has a list and a page of its own and a text to be found by,
 * with that list's query. */
export function typesToFind(revision: unknown): readonly (FindType & {
  readonly label: string;
  readonly queryId: string;
  /** Its list is of one company at a time. */
  readonly scoped: boolean;
})[] {
  const queries = new Map(
    rows(revision, 'queries')
      .filter((query) => active(query))
      .map((query) => [String(query.queryId), query]),
  );
  const surfaces = rows(revision, 'surfaces').filter((surface) =>
    active(surface),
  );
  const typeOf = (surface: Json) =>
    target(queries.get(target(surface.dataSource))?.sourceEntity);
  const pages = new Set(
    surfaces.flatMap((surface) =>
      surface.surfaceRole === 'record' ? [typeOf(surface)] : [],
    ),
  );
  const parts = new Set(
    rows(revision, 'relations').flatMap((relation) =>
      active(relation) && relation.ownership === 'parentScopedChild'
        ? [target(relation.sourceEntity)]
        : [],
    ),
  );
  const lists = new Map<string, Json[]>();
  for (const surface of surfaces) {
    const query = queries.get(target(surface.dataSource));
    const type = typeOf(surface);
    if (
      surface.surfaceRole === 'list' &&
      !(surface.list as { readonly source?: unknown } | undefined)?.source &&
      query?.queryType === 'list' &&
      // Asked whole, as for every source: a list the design itself cuts is not.
      query.tier === 'q0' &&
      !query.readModel &&
      pages.has(type)
    )
      lists.set(type, [...(lists.get(type) ?? []), surface]);
  }
  const texts = new Map<string, Json[]>();
  for (const field of rows(revision, 'fields'))
    if (
      active(field) &&
      (field.fieldType as { readonly kind?: unknown } | undefined)?.kind ===
        'textFieldType'
    ) {
      const type = target(field.entity);
      texts.set(type, [...(texts.get(type) ?? []), field]);
    }
  return rows(revision, 'entities')
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const own = `${entityId.replace(':entity.', ':query.')}_list`;
      const all = lists.get(entityId) ?? [];
      const surface =
        all.find((one) => target(one.dataSource) === own) ?? all[0];
      if (!active(entity) || !surface) return [];
      const queryId = target(surface.dataSource);
      const query = queries.get(queryId)!;
      const read = new Set(
        rows(query, 'selections').map((one) => target(one.field)),
      );
      const shown = rows(surface.list, 'columns');
      const named = [...(texts.get(entityId) ?? [])]
        .filter((field) => read.has(String(field.fieldId)))
        .sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
      // As its page names it; else its name, its number, its first text.
      const keys = [...queries.values()]
        .filter(
          (one) =>
            one.queryType === 'resolve' &&
            target(one.sourceEntity) === entityId,
        )
        .flatMap((one) => rows(one, 'resolveMatchKeys'));
      const known = (authority: string) =>
        keys
          .filter((key) => key.authority === authority)
          .map((key) => target(key.field))
          .find((field) => read.has(field));
      const title =
        shown.find(({ role }) => role === 'title')?.field ??
        known('advisory') ??
        known('identifier') ??
        named[0]?.fieldId;
      if (typeof title !== 'string' || named.length === 0) return [];
      return [
        {
          entityId,
          title,
          keys: [
            ...new Set([title, ...keys.map((key) => target(key.field))]),
          ].filter((field) => read.has(field)),
          ofAnother: parts.has(entityId),
          labels: Object.fromEntries([
            ...named.map((field) => [
              String(field.fieldId),
              String(field.label),
            ]),
            ...shown.map((column) => [
              String(column.field),
              String(column.label),
            ]),
          ]) as Record<string, string>,
          label: String(entity.label ?? entityId),
          queryId,
          scoped:
            (
              query.legalEntityScope as
                { readonly cardinality?: unknown } | undefined
            )?.cardinality === 'exactlyOne',
        },
      ];
    })
    .sort(
      // The page of a list over a source says its company by its first right.
      (a, b) =>
        Number(b.scoped) - Number(a.scoped) ||
        (a.entityId < b.entityId ? -1 : 1),
    );
}

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = typesToFind(revision);
    if (!types[0]?.scoped) return [];
    const columns: EngineColumnDeclaration[] = [
      {
        columnId: FIND.record,
        label: 'Opens',
        value: {
          kind: 'record',
          typeIds: types.map(({ entityId }) => entityId),
          title: { columnId: FIND.title },
        },
      },
      { columnId: FIND.title, label: 'Record', value: { kind: 'text' } },
      {
        columnId: FIND.type,
        label: 'Kind',
        value: {
          kind: 'choice',
          options: types.map(({ entityId, label }) => ({
            optionId: entityId,
            label,
          })),
        },
      },
      {
        columnId: FIND.where,
        label: 'Found in',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: FIND.fit,
        label: 'How well it fits',
        value: {
          kind: 'choice',
          options: [
            { optionId: FITS.exact, label: 'Exactly' },
            { optionId: FITS.field, label: 'One value is exactly it' },
            { optionId: FITS.begins, label: 'Begins with it' },
            { optionId: FITS.holds, label: 'Has it in it' },
            { optionId: FITS.nearly, label: 'Nearly, one letter differs' },
          ],
        },
      },
    ];
    return [
      {
        sourceId: FIND_SOURCE,
        label: 'Find anything',
        row: 'One record of any kind that the typed words find.',
        columns,
        standsFor: { columnId: FIND.record },
        answersText: true,
        ownStep: true,
        detail: {
          types: Object.fromEntries(
            types.map(({ entityId, title, keys, ofAnother, labels }) => [
              findPartId(entityId),
              { entityId, title, keys, ofAnother, labels } satisfies FindType,
            ]),
          ),
        },
        parts: types.map(({ entityId, label, queryId }) => ({
          partId: findPartId(entityId),
          label,
          rests: { queryIds: [queryId], fieldIds: [] },
        })),
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        order: [
          { columnId: FIND.fit, direction: 'ascending' },
          { columnId: FIND.title, direction: 'ascending' },
        ],
        limits: { rows: FIND_LIMIT },
        ready: [
          {
            label: 'Find anything',
            views: [
              {
                label: 'Everything',
                columns: [FIND.title, FIND.type, FIND.where, FIND.fit],
                sort: [
                  { column: FIND.fit, direction: 'ascending' },
                  { column: FIND.title, direction: 'ascending' },
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});
