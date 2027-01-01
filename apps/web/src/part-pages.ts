/**
 * PARTS-2, reads: the pages of a release without those of a part that is not
 * there. One place, before anything of a page is drawn: a page that is not there
 * is a page that nobody knows, in the menu, on a first page, behind a link and at
 * its address. No page, part or trade is known here.
 */
import { reportQueryId } from '../../../packages/canonical-model/src/declared-report.js';
import {
  boxesAway,
  hasParts,
  isAway,
} from '../../../packages/runtime/src/part-reads.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { pageRowsOf } from '../../../packages/canonical-model/src/page-entries.js';
import type { RecordPartEntry } from '../../../packages/canonical-model/src/record-parts.js';
import type {
  CompiledNavigationEntry,
  CompiledSurfaceDefinition,
  CompiledSurfaceManifest,
} from './surface-contract.js';

/** Whether a page is in none of these companies, or in none of the person's:
 * itself, or what it reads. */
export const pageAway = (
  view: object,
  surface: CompiledSurfaceDefinition,
  companies: readonly string[],
): boolean =>
  isAway(view, 'pages', surface.surfaceId, companies) ||
  [
    ...(surface.list?.source ? [] : [surface.dataSourceQueryId]),
    ...(surface.list?.source ? [surface.list.source.sourceId] : []),
    ...(surface.report ? [reportQueryId(surface.report.reportId)] : []),
  ].some((id) => isAway(view, 'reads', id, companies));

/**
 * Of these links those that are not there in these companies: a box away, or one
 * that may be left empty and leads to a type of which every list is away. There is
 * nothing to choose, so nothing is asked; one that has to be filled is refused.
 */
export function linksAway(
  view: RequestRuntimeView,
  links: readonly {
    readonly relationId: string;
    readonly required: boolean;
    readonly targetEntityId: string | null;
  }[],
  companies: readonly string[],
): ReadonlySet<string> {
  if (!hasParts(view)) return new Set();
  const boxes = boxesAway(view, companies);
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly queryType: string;
      readonly sourceEntityId: string;
    }[];
  };
  const typeAway = (entityId: string) => {
    const lists = queries.filter(
      (one) => one.queryType === 'list' && one.sourceEntityId === entityId,
    );
    return (
      lists.length > 0 &&
      lists.every(({ queryId }) => isAway(view, 'reads', queryId, companies))
    );
  };
  return new Set(
    links
      .filter(
        ({ relationId, required, targetEntityId }) =>
          boxes.has(relationId) ||
          (!required && targetEntityId !== null && typeAway(targetEntityId)),
      )
      .map(({ relationId }) => relationId),
  );
}

const theirs = new WeakMap<object, CompiledSurfaceManifest>();
/** The pages this person has in any of their companies, and the menu of them. */
export function pagesThere(
  view: object,
  manifest: CompiledSurfaceManifest,
): CompiledSurfaceManifest {
  if (!hasParts(view)) return manifest;
  const known = theirs.get(view);
  if (known) return known;
  const gone = new Set(
    manifest.surfaces
      .filter((surface) => pageAway(view, surface, []))
      .map(({ surfaceId }) => surfaceId),
  );
  const left = <T extends CompiledNavigationEntry>(
    entries: readonly T[],
  ): readonly T[] =>
    entries.flatMap((entry): readonly T[] => {
      if (entry.kind === 'navigationSurface')
        return gone.has(entry.surfaceId) ? [] : [entry];
      const children = left(entry.children);
      return children.length ? [{ ...entry, children }] : [];
    });
  const { navigation } = manifest;
  const shown = Object.freeze({
    ...manifest,
    surfaces: Object.freeze(
      manifest.surfaces.filter(({ surfaceId }) => !gone.has(surfaceId)),
    ),
    navigation: navigation && {
      ...navigation,
      entries: left(navigation.entries),
    },
  });
  theirs.set(view, shown);
  return shown;
}

/**
 * A page that is there, without what of it is not: a section, a column or a part
 * over what the company does not have. Its rows would be refused, and its heading
 * would tell that there is such a thing.
 */
export function pageHere(
  view: object,
  surface: CompiledSurfaceDefinition,
  companies: readonly string[],
): CompiledSurfaceDefinition {
  if (!hasParts(view)) return surface;
  const there = (id: string | undefined) =>
    id === undefined || !isAway(view, 'reads', id, companies);
  const named = <
    T extends {
      readonly reference?:
        { readonly query: { readonly targetId: string } } | undefined;
    },
  >(
    columns: readonly T[],
  ) => columns.filter(({ reference }) => there(reference?.query.targetId));
  const { composition, layouts, list } = surface;
  const children = composition?.children.filter(({ query }) =>
    there(query.targetId),
  );
  const gone = new Set(
    composition?.children.flatMap((child) =>
      children!.includes(child) ? [] : [child.datasetId],
    ),
  );
  const entries = (
    all: readonly RecordPartEntry[],
  ): readonly RecordPartEntry[] =>
    all.flatMap((entry) => {
      if (!there(entry.source) || !there(pageRowsOf(entry.source)?.queryId))
        return [];
      const columns = entry.columns.filter(({ columnId }) => there(columnId));
      return columns.length ? [{ ...entry, columns }] : [];
    });
  return {
    ...surface,
    ...(list && { list: { ...list, columns: named(list.columns) } }),
    ...(composition && {
      composition: {
        ...composition,
        children: children!.map((child) => ({
          ...child,
          columns: named(child.columns),
        })),
        actions: composition.actions.filter(
          ({ datasetId }) => datasetId === undefined || !gone.has(datasetId),
        ),
      },
    }),
    ...(layouts && {
      layouts: layouts.map((layout) => ({
        ...layout,
        body: {
          ...layout.body,
          ...(layout.body.parts && {
            parts: layout.body.parts.map((part) => ({
              ...part,
              entries: entries(part.entries),
            })),
          }),
        },
      })),
    }),
  } as CompiledSurfaceDefinition;
}

/** The companies an address names, whatever the page calls them. */
export const companiesInAddress = (url: URL): readonly string[] => [
  ...new Set(
    [...url.searchParams].flatMap(([name, value]) =>
      value &&
      (name === 'company' ||
        name === 'collectionCompany' ||
        name.endsWith('_legal_entity_scope') ||
        name.endsWith('_legal_entity_id'))
        ? [value]
        : [],
    ),
  ),
];
