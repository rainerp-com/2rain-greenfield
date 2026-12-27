/**
 * SMART-LIST-1: what Customize offers for lists whose rows an engine gives:
 * the ones there are, and one new list for each source of the design. It knows
 * no engine; the form and the assistant draft the same member from it.
 */
import type {
  EngineCatalogue,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { engineColumnValues } from '../../canonical-model/src/list-conditions.js';
import type { SurfaceList } from '../../canonical-model/src/schemas.js';
import {
  hasSource,
  knownForAll,
  offeredSourceColumns,
  sourceTitleColumn,
} from '../../canonical-model/src/source-list.js';
import { sourceListSurfaceId } from './apply/source-list-id.js';
import type { CustomizationTargets, SavedViewTarget } from './targets.js';

type Surface = Readonly<Record<string, unknown>>;
type ListTarget = CustomizationTargets['lists'][number];

/** The saved views of a list, as its form shows them again. */
export function savedViewTargets(surface: Surface): {
  views?: readonly SavedViewTarget[];
} {
  const list = surface.list as SurfaceList | undefined;
  const views = (list?.views ?? [])
    .filter((view) => view.layout)
    .map((view): SavedViewTarget => ({
      viewId: view.viewId,
      label: view.label,
      columns: view.layout!.columns,
      sort: view.layout!.sort,
      filters: view.filters,
      ...(view.linked && { linked: view.linked }),
      ...(view.conditions && { conditions: view.conditions.where }),
      ...(view.totals && { totals: view.totals }),
    }));
  return views.length ? { views } : {};
}

const viewOver = (
  source: ProvidedSource,
  columns: readonly {
    readonly columnId: string;
    readonly label: string;
    readonly title: boolean;
  }[],
): NonNullable<ListTarget['savedView']> => {
  const declared = new Map(source.columns.map((one) => [one.columnId, one]));
  return {
    columns: columns.flatMap((column) => {
      const of = declared.get(column.columnId);
      return of
        ? [
            {
              ...column,
              sortable: knownForAll(of),
              ...(of.adds && { adds: true as const }),
            },
          ]
        : [];
    }),
    filters: [],
    compared: engineColumnValues(source.columns.filter(knownForAll)),
    ofCompany: true,
  };
};

export function sourceListTargets(
  definition: {
    readonly package: { readonly namespace: string };
    readonly surfaces: readonly Surface[];
  },
  { sources }: EngineCatalogue,
): readonly ListTarget[] {
  const there = definition.surfaces.flatMap((surface): ListTarget[] => {
    if (surface.lifecycle === 'retired' || !hasSource(surface.list)) return [];
    const list = surface.list as unknown as SurfaceList;
    const source = sources.get(surface.list.source.sourceId);
    const columns = [...list.columns].sort((a, b) => a.orderKey - b.orderKey);
    const shown = new Set<string>(columns.map(({ field }) => field));
    return [
      {
        surfaceId: String(surface.surfaceId),
        label: String(surface.label),
        columns: [
          ...columns.map(({ field, label }) => ({ fieldId: field, label })),
          ...(source ? offeredSourceColumns(source) : [])
            .filter(({ columnId }) => !shown.has(columnId))
            .map(({ columnId, label }) => ({
              fieldId: columnId,
              label,
              hidden: true as const,
            })),
        ],
        ofSource: {
          row: source?.row ?? 'Nothing gives its rows any more.',
          ...(source?.reaches && {
            reaches: {
              days: list.source?.days ?? source.reaches.days,
              most: source.reaches.most,
            },
          }),
        },
        ...savedViewTargets(surface),
        ...(source && {
          savedView: viewOver(
            source,
            columns.map(({ columnId, label, role }) => ({
              columnId,
              label,
              title: role === 'title',
            })),
          ),
        }),
      },
    ];
  });
  const made = [...sources.values()].map((source): ListTarget => {
    const title = sourceTitleColumn(source);
    const columns = offeredSourceColumns(source);
    return {
      surfaceId: source.sourceId,
      label: `New list: ${source.label}`,
      // There is nothing to arrange before it is made.
      columns: [],
      ofSource: {
        row: source.row,
        isNew: true,
        ...(source.reaches && {
          reaches: { days: source.reaches.days, most: source.reaches.most },
        }),
        ...(source.ready && {
          ready: source.ready.map(({ label, views }) => ({
            label,
            patches: views.map((view, index) => ({
              kind: 'saveListView',
              surface:
                index === 0
                  ? source.sourceId
                  : sourceListSurfaceId(definition.package.namespace, label),
              ...(index === 0 && { listLabel: label }),
              label: view.label,
              columns: view.columns,
              sort: view.sort ?? [],
              filters: [],
              ...(view.conditions && { conditions: view.conditions }),
              ...(view.totals && { totals: view.totals }),
            })),
          })),
        }),
      },
      savedView: viewOver(
        source,
        columns.map(({ columnId, label }) => ({
          columnId,
          label,
          title: columnId === title,
        })),
      ),
    };
  });
  return [...there, ...made];
}
