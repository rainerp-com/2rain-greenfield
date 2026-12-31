/**
 * PARTS-2, reads: the pages of a release without those of a part that is not
 * there. One place, before anything of a page is drawn: a page that is not there
 * is a page that nobody knows, in the menu, on a first page, behind a link and at
 * its address. No page, part or trade is known here.
 */
import { reportQueryId } from '../../../packages/canonical-model/src/declared-report.js';
import { hasParts, isAway } from '../../../packages/runtime/src/part-reads.js';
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
