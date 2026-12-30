/**
 * SMART-LIST-1: the one place where a change meets what engines declare. It runs
 * once, when the change is drafted, against the design the change stands on:
 * what the catalogue says is judged here, and what the change needs of it is
 * written into the change (`written`). Applying (`list-view.ts`) copies that and
 * asks the design alone, so a stored change gives the same design for good, also
 * after an engine changed a label, gained an entry or lost one.
 */
import {
  bindCondition,
  chargeFigureId,
  conditionReads,
  conditionValuesOf,
  engineCatalogue,
  listable,
  figureAdds,
  figureAsColumn,
  hasSource,
  knownForAll,
  listConditionProblem,
  offeredSourceColumns,
  sourceColumnFormat,
  sourceTitleColumn,
  SOURCE_LIST_COLUMNS,
  type EngineColumnDeclaration,
  type ProvidedFigure,
  type ProvidedSource,
} from '@north-star/canonical-model';
import type {
  CustomizationPatch,
  EngineWritten,
  SingleCustomizationPatch,
} from '../patch.js';
import {
  engineKeepsToPerson,
  WHOM_IT_TELLS,
} from '../../../canonical-model/src/notice-source.js';
import { ADDS, arrangeLayout, saysWhichCompany } from './list-view.js';
import {
  type Json,
  type Outcome,
  list,
  refusal,
  tierBoundary,
} from './shared.js';

type Settling<T> = { readonly patch: T } | { readonly refusal: Outcome };
type Column = NonNullable<EngineWritten['columns']>[number];

const invalid = (message: string) => ({
  refusal: refusal('CUSTOMIZE_LIST_VIEW_INVALID', message),
});
const written = (
  column: EngineColumnDeclaration,
  source?: ProvidedSource,
): Column => {
  const format = sourceColumnFormat(column);
  return {
    columnId: column.columnId,
    label: column.label,
    ...(source &&
      column.columnId === sourceTitleColumn(source) && {
        title: true as const,
      }),
    sortable: knownForAll(column),
    ...(format && { format }),
  };
};
const pageOf = (figures: readonly ProvidedFigure[]) => {
  const page = Math.min(...figures.map(({ limits }) => limits.page ?? 101));
  return page > 100 ? {} : { page };
};
const SHOWN_ALREADY =
  'This list has a column with the charge so far already. Choose that one.';
const isFigure = (id: string) => id.includes(':figure.');

/** What a list is of, and what it shows already. */
function listed(authored: Json, surfaceId: string) {
  const surface = list(authored, 'surfaces').find(
    (one) => one.surfaceId === surfaceId && one.surfaceRole === 'list',
  );
  const query = list(authored, 'queries').find(
    (one) =>
      one.queryId === (surface?.dataSource as Json | undefined)?.targetId,
  );
  return (
    surface &&
    query && {
      surface,
      entityId: String((query.sourceEntity as Json).targetId),
      shown: new Map(
        (
          ((surface.list as Json | undefined)?.columns as Json[] | undefined) ??
          []
        ).map((column) => [String(column.columnId), column]),
      ),
      /** It shows the charge so far in the older spelling. */
      charged: (
        ((surface.list as Json | undefined)?.columns as Json[] | undefined) ??
        []
      ).some(({ charge }) => charge),
      ofCompany: query.legalEntityScope !== undefined,
      sourceId: hasSource(surface.list)
        ? surface.list.source.sourceId
        : undefined,
    }
  );
}

/** A change with what it takes over of an engine; the same object when there is
 * nothing, or when it was settled before. */
export function settleEngineParts(
  authored: Json,
  patch: SingleCustomizationPatch,
): Settling<SingleCustomizationPatch> {
  if (patch.kind === 'arrangeLayout')
    return patch.written ? { patch } : settledLayout(authored, patch);
  if (patch.kind === 'saveListView')
    return patch.written || patch.off
      ? { patch }
      : settledView(authored, patch);
  return { patch };
}

function settledLayout(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'arrangeLayout' }>,
): Settling<SingleCustomizationPatch> {
  const at = listed(authored, patch.surface);
  const missing = [
    ...new Set([
      ...(patch.order ?? []),
      ...(patch.hide ?? []),
      ...(patch.relabel ?? []).map(({ field }) => field),
    ]),
  ].filter((id) => !at?.shown.has(id) && (at?.sourceId || isFigure(id)));
  if (!at || missing.length === 0) return { patch };
  if (at.charged && missing.includes(chargeFigureId(at.entityId)))
    return invalid(SHOWN_ALREADY);
  const catalogue = engineCatalogue(authored);
  if (at.sourceId) {
    const source = catalogue.sources.get(at.sourceId);
    if (!source)
      return invalid(
        'Nothing gives the rows of this list any more. Take the list off.',
      );
    const offered = offeredSourceColumns(source).filter(({ columnId }) =>
      missing.includes(columnId),
    );
    return {
      patch: {
        ...patch,
        written: {
          columns: offered.map((column) => written(column)),
        },
      },
    };
  }
  const figures = (catalogue.figuresOf.get(at.entityId) ?? []).filter(
    ({ figureId }) => missing.includes(figureId),
  );
  return {
    patch: {
      ...patch,
      written: {
        columns: figures.map((figure) => written(figureAsColumn(figure))),
        ...pageOf(
          figures.filter(({ figureId }) => patch.order?.includes(figureId)),
        ),
      },
    },
  };
}

function settledView(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'saveListView' }>,
): Settling<SingleCustomizationPatch> {
  const made = patch.surface.includes(':source.');
  const at = listed(authored, patch.surface);
  const missing = at?.sourceId
    ? []
    : patch.columns.filter((id) => isFigure(id) && !at?.shown.has(id));
  const compares =
    patch.conditions !== undefined &&
    conditionReads(patch.conditions).some(({ kind }) => kind === 'engine');
  if (
    !made &&
    (!at ||
      !(missing.length || compares || patch.totals || patch.days !== undefined))
  )
    return { patch };
  if (
    at &&
    (at.charged || patch.chargeSoFar) &&
    missing.includes(chargeFigureId(at.entityId))
  )
    return invalid(SHOWN_ALREADY);

  // Once for the change: an engine walks the whole design to answer.
  const catalogue = engineCatalogue(authored);
  const sourceId = made ? patch.surface : at!.sourceId;
  const found =
    sourceId === undefined ? undefined : catalogue.sources.get(sourceId);
  // A new list is only over what a list can ask for (`listable`).
  const source =
    made && found && !listable(catalogue.sources).includes(found)
      ? undefined
      : found;
  if (sourceId !== undefined && !source)
    return made
      ? {
          refusal: refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            'Choose an existing list.',
          ),
        }
      : invalid(
          'Nothing gives the rows of this list any more. Take the list off.',
        );
  // FIND-AND-NOTICE-1: whom a view tells, where no link names them.
  if (
    patch.tells !== undefined &&
    !patch.filters.some((filter) => 'viewer' in filter) &&
    !engineKeepsToPerson(patch.conditions, catalogue.figures)
  )
    return invalid(WHOM_IT_TELLS);
  const settled: EngineWritten = {};
  if (
    patch.days !== undefined &&
    (source?.reaches === undefined || patch.days > source.reaches.most)
  )
    return invalid(
      source?.reaches
        ? `“${source.label}” goes back at most ${String(source.reaches.most)} days.`
        : 'This list has no number of days: it shows all there is.',
    );

  if (made) {
    // The query only says in which company the page is.
    const query = [
      ...source!.parts.flatMap(({ rests }) => rests.queryIds),
      ...(source!.companyBy === undefined ? [] : [source!.companyBy]),
    ].find((id) =>
      list(authored, 'queries').some(
        (one) => one.queryId === id && saysWhichCompany(one),
      ),
    );
    if (query === undefined)
      return invalid(
        `“${source!.label}” is not kept for each company, so it cannot be a list of its own.`,
      );
    const offered = offeredSourceColumns(source!);
    const chosen = new Set(patch.columns);
    settled.query = query;
    if (source!.reaches && patch.days === undefined)
      settled.days = source!.reaches.days;
    settled.columns = [
      ...offered.filter(({ columnId }) => chosen.has(columnId)),
      ...offered.filter(({ columnId }) => !chosen.has(columnId)),
    ]
      .slice(0, SOURCE_LIST_COLUMNS)
      .map((column) => written(column, source));
  }
  // A view shows a figure an engine declares of these records; the list then
  // has it as one more column.
  const figures = missing.flatMap((id) => {
    const figure = catalogue.figures.get(id);
    return figure?.ofTypeId === at!.entityId ? [figure] : [];
  });
  if (figures.length) {
    settled.columns = figures.map((figure) => written(figureAsColumn(figure)));
    Object.assign(settled, pageOf(figures));
  }

  if (compares) {
    const over = {
      columns: [],
      ...(sourceId !== undefined && { source: { sourceId } }),
    };
    const shown = at?.sourceId === undefined ? shownList(authored, at) : null;
    if (shown && 'refusal' in shown) return shown;
    const values = conditionValuesOf(
      authored as unknown as Parameters<typeof conditionValuesOf>[0],
      at?.entityId ?? '',
      (shown?.list ?? over) as never,
      catalogue,
      (linked) => tierBoundary(linked) === null,
    );
    const bound = bindCondition(patch.conditions!, values);
    const problem = listConditionProblem(values, bound, {
      rowLabel:
        source?.label ??
        String(
          list(authored, 'entities').find((e) => e.entityId === at?.entityId)
            ?.label ?? at?.surface.label,
        ),
      ofCompany: at?.ofCompany ?? true,
    });
    if (problem !== null) return invalid(problem);
    const ofEngine = new Set(
      conditionReads(patch.conditions!).flatMap((one) =>
        one.kind === 'engine' ? [one.valueId] : [],
      ),
    );
    const currencies = (bound.currencies ?? []).filter(({ of }) =>
      ofEngine.has(of),
    );
    if (currencies.length)
      settled.currencies = currencies.map(({ of, by }) => ({ of, by }));
  }

  if (patch.totals) {
    const adds = (id: string) => {
      if (source)
        return source.columns.some((one) => one.columnId === id && one.adds);
      const figure = catalogue.figures.get(id);
      return figure !== undefined && figureAdds(figure);
    };
    if (!patch.totals.every(adds)) return invalid(ADDS);
  }
  return { patch: { ...patch, written: settled } };
}

/** The list as it is, or as it will be once it is one of its own. */
function shownList(
  authored: Json,
  at: ReturnType<typeof listed>,
): { readonly list: unknown } | { readonly refusal: Outcome } | null {
  if (!at || at.surface.list) return at ? { list: at.surface.list } : null;
  const scratch = structuredClone(authored);
  const surface = String(at.surface.surfaceId);
  const refused = arrangeLayout(scratch, { kind: 'arrangeLayout', surface });
  return refused
    ? { refusal: refused }
    : { list: listed(scratch, surface)!.surface.list };
}

/** The last change with every member settled, as `applyCustomizationPatches`
 * hands it back; the same object when nothing was written. */
export const settledChange = (
  change: CustomizationPatch,
  members: readonly SingleCustomizationPatch[],
): CustomizationPatch => {
  if (change.kind !== 'changeSet') return members[0] ?? change;
  return members.length === change.patches.length &&
    members.some((member, at) => member !== change.patches[at])
    ? { ...change, patches: [...members] as typeof change.patches }
    : change;
};
