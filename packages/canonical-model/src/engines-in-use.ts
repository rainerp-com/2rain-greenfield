/**
 * SMART-LIST-1: what the engines of ONE release declare, as far as its lists use
 * it, and the words of the conditions its views go by. It is worked out by the
 * code of today from the release's own design whenever a release is loaded, and
 * stands in neither: a design or a compiled release that held a label of ours
 * could not be compiled to the same bytes again after we changed it.
 */
import { conditionWords } from './condition.js';
import { withChargeAsFigure } from './charge-figure-source.js';
import {
  engineCatalogue,
  type ProvidedFigure,
  type ProvidedSource,
} from './engine-sources.js';
import { figuresInList } from './figure-columns.js';
import { hasCondition } from './list-conditions.js';
import type { SurfaceList } from './schemas.js';
import { conditionValuesOf } from './source-list.js';

export interface EnginesInUse {
  /** Without the lists an engine suggests: those are for Customize. */
  readonly sources: readonly ProvidedSource[];
  readonly figures: readonly ProvidedFigure[];
  /** By surface and view: what the page says of a view that goes by one. */
  readonly conditionWords: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
}

interface Design {
  readonly surfaces?: readonly {
    readonly surfaceId: string;
    readonly lifecycle?: string;
    readonly dataSource?: { readonly targetId?: string };
    readonly list?: SurfaceList;
  }[];
  readonly queries?: readonly {
    readonly queryId: string;
    readonly sourceEntity?: { readonly targetId?: string };
  }[];
}

/** Null for a release none of whose lists uses an engine or a condition. */
export function enginesInUse(definition: unknown): EnginesInUse | null {
  const { surfaces = [], queries = [] } = (definition ?? {}) as Design;
  const lists = surfaces.flatMap(
    ({ surfaceId, lifecycle, dataSource, list }) => {
      if (!list || lifecycle === 'retired') return [];
      const entityId = String(
        queries.find(({ queryId }) => queryId === dataSource?.targetId)
          ?.sourceEntity?.targetId,
      );
      return [
        { surfaceId, entityId, list: withChargeAsFigure(list, () => entityId) },
      ];
    },
  );
  const sources = new Set<string>(
    lists.flatMap(({ list }) => list.source?.sourceId ?? []),
  );
  const figures = new Set<string>(
    lists.flatMap(({ list }): string[] => [...figuresInList(list)]),
  );
  const compared = lists.filter(({ list }) => list.views.some(hasCondition));
  if (!sources.size && !figures.size && !compared.length) return null;
  const catalogue = engineCatalogue(definition);
  return Object.freeze({
    sources: [...catalogue.sources.values()].flatMap((one) => {
      const { ready, ...source } = one;
      void ready;
      return sources.has(source.sourceId) ? [source] : [];
    }),
    figures: [...catalogue.figures.values()].filter(({ figureId }) =>
      figures.has(figureId),
    ),
    conditionWords: Object.fromEntries(
      compared.map(({ surfaceId, entityId, list }) => {
        const values = conditionValuesOf(
          definition as Parameters<typeof conditionValuesOf>[0],
          entityId,
          list,
          catalogue,
        );
        return [
          surfaceId,
          Object.fromEntries(
            list.views.flatMap(({ viewId, conditions }) =>
              conditions
                ? [[viewId, conditionWords(conditions.where, values)]]
                : [],
            ),
          ),
        ];
      }),
    ),
  });
}
