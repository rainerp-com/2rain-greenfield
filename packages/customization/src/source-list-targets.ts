/**
 * SMART-LIST-1: what Customize offers for lists whose rows an engine gives:
 * the ones there are, and one new list for each source of the design. It knows
 * no engine; the form and the assistant draft the same member from it.
 */
import { createHash } from 'node:crypto';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  listable,
  type EngineCatalogue,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { engineColumnValues } from '../../canonical-model/src/list-conditions.js';
import type { SurfaceList } from '../../canonical-model/src/schemas.js';
import {
  hasSource,
  knownForAll,
  offeredSourceColumns,
  sourceTitleColumn,
} from '../../canonical-model/src/source-list.js';
import {
  tickedTypeOf,
  tickedTypes,
  type TickedType,
} from '../../canonical-model/src/tick-actions.js';
import type { LayoutDefinition } from '../../canonical-model/src/layout.js';
import { stepOptions } from '../../canonical-model/src/popup-actions.js';
import { buttonOffers } from '../../canonical-model/src/step-catalog.js';
import { popupCommand, popupOptionId } from './popup-revision.js';
import { tickedButtonMember } from './ticked-button.js';
import { sourcePageQuery } from './apply/list-view.js';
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
      ...(view.tells && { tells: view.tells }),
      ...(view.file && { file: view.file }),
    }));
  return views.length ? { views } : {};
}

/** A form gives a new button a random number. These offers are read once and
 * shared by everybody, and the same design offers the same: here the number
 * comes from the button and from how many its page has had. */
const offeredButton = <
  B extends { readonly actionId: string; readonly revisionId: string },
>(
  button: B,
  had: number,
): B => {
  const content = { ...button, actionId: '', revisionId: '' };
  const number = (of: string) =>
    createHash('sha256')
      .update(canonicalize([of, content, had]))
      .digest('hex')
      // A number made from content: version 8 of RFC 9562.
      .replace(/^(.{8})(.{4})(.{3})(.{3})(.{12}).*$/u, '$1-$2-8$3-8$4-$5');
  return {
    ...button,
    actionId: button.actionId.slice(0, -36) + number('button'),
    revisionId: number('revision'),
  };
};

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
  let types: ReadonlyMap<string, TickedType> | undefined;
  let offers: ReturnType<typeof buttonOffers> | undefined;
  const design = definition as unknown as LayoutDefinition;
  /** TICK-ACT-1: the buttons a ready list comes with, on the page it will be. */
  const buttonsOf = (
    source: ProvidedSource,
    { label, buttons = [] }: NonNullable<ProvidedSource['ready']>[number],
  ) => {
    if (!buttons.length) return [];
    const surface = sourceListSurfaceId(definition.package.namespace, label);
    const slotOf = (slot: string) =>
      `${surface.replace(':surface.', ':slot.')}_${slot}`;
    const stands = source.columns.find(
      ({ columnId }) => columnId === source.standsFor?.columnId,
    )?.value;
    const type =
      stands?.kind === 'record'
        ? tickedTypeOf((types ??= tickedTypes(definition)), {
            entityIds: stands.typeIds,
            sourceId: source.sourceId,
          })
        : undefined;
    const had = definition.surfaces.flatMap((one) =>
      one.surfaceId === surface && Array.isArray(one.popupActions)
        ? (one.popupActions as unknown[])
        : [],
    ).length;
    return buttons.flatMap(
      ({ label: button, does, together, asksOnce, asksInRow }) => {
        if (together === undefined) {
          // Above the list: its page stands over the first list of its rights.
          const option = stepOptions(
            design,
            {
              surfaceId: surface,
              surfaceRole: 'list',
              label,
              dataSource: {
                targetId: sourcePageQuery(source, design.queries as never),
              },
              slots: [{ slot: 'title', slotId: slotOf('title') }],
              // Beside its rows, where the act is on a row of the source.
              list: { source: { sourceId: source.sourceId } },
            },
            (offers ??= buttonOffers(design)),
            false,
          ).find(({ engine }) => engine?.kind === does);
          return option
            ? [
                offeredButton(
                  popupCommand([option], {
                    option: popupOptionId(option),
                    label: button,
                    inputs: option.fields.map(({ id }) => ({
                      binding: id,
                      source: 'entry',
                    })),
                  }),
                  had,
                ),
              ]
            : [];
        }
        const entry = type?.entries.find(({ kind }) => kind === does);
        return type && entry?.ticked.together.includes(together)
          ? [
              offeredButton(
                tickedButtonMember(
                  {
                    surface,
                    page: label,
                    slot: slotOf('bulk_actions'),
                    type,
                    existing: [],
                  },
                  {
                    label: button,
                    ticked: {
                      action: entry.operationId,
                      together,
                      askOnce: [...(asksOnce ?? [])],
                      askInRow: [...(asksInRow ?? [])],
                    },
                  },
                ),
                had,
              ),
            ]
          : [];
      },
    );
  };
  const over = new Set(
    definition.surfaces.flatMap(({ lifecycle, list }) =>
      lifecycle !== 'retired' && hasSource(list) ? [list.source.sourceId] : [],
    ),
  );
  const made = listable(sources).map((source): ListTarget => {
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
        ...(over.has(source.sourceId) && { made: true as const }),
        ...(source.reaches && {
          reaches: { days: source.reaches.days, most: source.reaches.most },
        }),
        ...(source.ready && {
          ready: source.ready.map(({ label, views, buttons }) => ({
            label,
            patches: [
              ...views.map((view, index) => ({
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
                ...(view.tells && { tells: view.tells }),
              })),
              ...buttonsOf(source, {
                label,
                views,
                ...(buttons && { buttons }),
              }),
            ],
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
