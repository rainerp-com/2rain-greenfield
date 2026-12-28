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
  begins: `${P}:fit.f2_begins`,
  holds: `${P}:fit.f3_holds`,
  nearly: `${P}:fit.f4_nearly`,
} as const;

export const findPartId = (entityId: string) =>
  `${P}:part.${entityId.split(':entity.')[1] ?? 'type'}`;

/** Each type that has a list and a page of its own, with that list's query. */
export function typesToFind(revision: unknown): readonly {
  readonly entityId: string;
  readonly label: string;
  readonly queryId: string;
  /** Its list is of one company at a time. */
  readonly scoped: boolean;
}[] {
  const queries = new Map(
    rows(revision, 'queries')
      .filter((query) => active(query))
      .map((query) => [String(query.queryId), query]),
  );
  const entityOf = (surface: Json) => {
    const query = queries.get(target(surface.dataSource));
    return query && target(query.sourceEntity);
  };
  const surfaces = rows(revision, 'surfaces').filter(
    (surface) => surface.lifecycle !== 'retired',
  );
  const pages = new Set(
    surfaces.flatMap((surface) =>
      surface.surfaceRole === 'record' ? [entityOf(surface)] : [],
    ),
  );
  return rows(revision, 'entities')
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      if (!active(entity) || !pages.has(entityId)) return [];
      const lists = surfaces.flatMap((surface) => {
        const queryId = target(surface.dataSource);
        const query = queries.get(queryId);
        const list = surface.list as { readonly source?: unknown } | undefined;
        return surface.surfaceRole === 'list' &&
          list &&
          !list.source &&
          entityOf(surface) === entityId &&
          query?.queryType === 'list' &&
          !query.readModel
          ? [queryId]
          : [];
      });
      const own = `${entityId.replace(':entity.', ':query.')}_list`;
      const queryId = lists.includes(own) ? own : lists[0];
      return queryId
        ? [
            {
              entityId,
              label: String(entity.label ?? entityId),
              queryId,
              scoped:
                (
                  queries.get(queryId)!.legalEntityScope as
                    { readonly cardinality?: unknown } | undefined
                )?.cardinality === 'exactlyOne',
            },
          ]
        : [];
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
