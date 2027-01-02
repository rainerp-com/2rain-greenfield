/**
 * APP-QUALITY-1: what a page shows where the design says nothing. Read from
 * the compiled pages and written nowhere, so whatever a company arranges
 * stands instead, and every company has it at once.
 *
 * - The chips over a list of a company's own type are the stages its record
 *   page draws, each with how many stand there. The views a company saves
 *   stand first, and one that keeps a stage takes that stage's place.
 * - Its columns stand in the order a person reads them.
 * - A record page says what one of them is called.
 * - The day of a paper of ours that is posted starts as today.
 */
import { issuedItem } from '../../../packages/canonical-model/src/issued-paper.js';
import type { OpenItemOperationBinding } from '../../../packages/canonical-model/src/open-item.js';

import { orderedColumns } from './list-declaration.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';

/** More chips than this no longer stand on one line. */
const MOST_CHIPS = 8;
/** A record type that a company made, or that a setup made for it. */
const OWN_TYPE = /:entity\.custom_/u;

interface Stage {
  readonly field: string;
  readonly label: string;
  readonly value: string;
}

/** The stages a record page draws, where all go by one stored stage. */
function drawnStages(page: CompiledSurfaceDefinition): readonly Stage[] {
  const steps = page.composition?.presentation?.progression?.steps ?? [];
  const stages = steps.flatMap(({ label, current }): Stage[] => {
    const [only, ...more] = current;
    return only &&
      more.length === 0 &&
      only.operator === 'equals' &&
      only.value.source === 'record' &&
      typeof only.compare === 'string'
      ? [{ field: only.value.field, label, value: only.compare }]
      : [];
  });
  return stages.length === steps.length &&
    new Set(stages.map(({ field }) => field)).size === 1
    ? stages
    : [];
}

/**
 * The columns of a company's own list that nobody put in an order: what it is,
 * whom and what it is for, its facts, where it stands, and then its amounts. In
 * the order they were added a link stood last, and an amount anywhere.
 */
function usualOrder(surface: CompiledSurfaceDefinition) {
  const { columns } = surface.list!;
  const asAdded = columns.every(
    ({ orderKey }, index) =>
      index === 0 || orderKey > columns[index - 1]!.orderKey,
  );
  if (!asAdded) return columns;
  const money = new Set(
    surface.fields
      ?.filter(({ kind }) => kind === 'moneyFieldType')
      .map(({ fieldId }) => fieldId),
  );
  const place = (column: (typeof columns)[number]) =>
    column.role === 'title'
      ? 0
      : column.reference
        ? 1
        : money.has(String(column.field))
          ? 4
          : column.role === 'status'
            ? 3
            : 2;
  return columns
    .map((column) => ({ column, place: place(column) }))
    .sort(
      (one, other) =>
        one.place - other.place || one.column.orderKey - other.column.orderKey,
    )
    .map(({ column }, index) => ({
      ...column,
      orderKey: 10 * (index + 1),
      priority: index,
    }));
}

/** The day of each paper that issuing it posts. */
function paperDays(operations: unknown): ReadonlySet<string> {
  const all = (operations as { readonly operations?: unknown } | null)
    ?.operations;
  return new Set(
    (Array.isArray(all) ? all : []).flatMap((operation: unknown) => {
      const { openItem } = (operation ?? {}) as {
        readonly openItem?: OpenItemOperationBinding;
      };
      const item = issuedItem(openItem);
      // The day of a supplier's paper stands on that paper.
      return item?.posting && item.direction === 'receivable'
        ? [item.posting.documentDateFieldId]
        : [];
    }),
  );
}

/** The pages of a release, with what stands on them where nobody said it. */
export function withPageDefaults(
  drawnSurfaces: readonly CompiledSurfaceDefinition[],
  entityOf: (queryId: string) => string,
  operations: unknown,
): readonly CompiledSurfaceDefinition[] {
  const days = paperDays(operations);
  const surfaces = days.size
    ? drawnSurfaces.map((surface) =>
        surface.surfaceRole === 'form' &&
        surface.fields?.some(({ fieldId }) => days.has(fieldId))
          ? Object.freeze({
              ...surface,
              fields: Object.freeze(
                surface.fields.map((field) =>
                  days.has(field.fieldId)
                    ? Object.freeze({ ...field, startsToday: true as const })
                    : field,
                ),
              ),
            })
          : surface,
      )
    : drawnSurfaces;
  const stagesOf = new Map<string, readonly Stage[]>();
  for (const page of surfaces) {
    if (page.surfaceRole !== 'record' || page.lifecycle === 'retired') continue;
    const entity = entityOf(page.dataSourceQueryId);
    const stages = drawnStages(page);
    if (entity && stages.length > 1 && !stagesOf.has(entity))
      stagesOf.set(entity, stages);
  }
  // The form that makes one is named after one.
  const oneOf = new Map(
    surfaces
      .filter(
        ({ lifecycle, surfaceRole }) =>
          surfaceRole === 'form' && lifecycle !== 'retired',
      )
      .map(({ dataSourceQueryId, label }) => [
        entityOf(dataSourceQueryId),
        label.replace(/ form$/iu, ''),
      ]),
  );
  // “Hold one Fleet units for this Rental orders” was put together from the
  // names of the types; where a type has a word for one, it is said.
  const ones = surfaces
    .filter(
      ({ dataSourceQueryId, list, surfaceRole }) =>
        surfaceRole === 'list' &&
        list &&
        OWN_TYPE.test(entityOf(dataSourceQueryId)),
    )
    .flatMap(({ dataSourceQueryId, label }) => {
      const one = oneOf.get(entityOf(dataSourceQueryId));
      return one && one !== label ? [[label, one] as const] : [];
    });
  const sayOne = (words: string) =>
    ones.reduce(
      (said, [many, one]) =>
        ['one', 'this', 'This', 'the', 'The', 'a', 'Which', 'which'].reduce(
          (text, before) =>
            text.replaceAll(`${before} ${many}`, `${before} ${one}`),
          said,
        ),
      words,
    );
  return surfaces.map((drawn) => {
    if (drawn.surfaceRole === 'record') {
      const entity = entityOf(drawn.dataSourceQueryId);
      const oneLabel = OWN_TYPE.test(entity) ? oneOf.get(entity) : undefined;
      if (!oneLabel) return drawn;
      const { composition } = drawn;
      return Object.freeze({
        ...drawn,
        oneLabel,
        ...(composition && {
          composition: Object.freeze({
            ...composition,
            actions: Object.freeze(
              composition.actions.map((action) =>
                Object.freeze({
                  ...action,
                  label: sayOne(action.label),
                  description: sayOne(action.description),
                  inputs: Object.freeze(
                    action.inputs.map((input) =>
                      Object.freeze({ ...input, label: sayOne(input.label) }),
                    ),
                  ),
                }),
              ),
            ),
          }) as unknown as typeof composition,
        }),
      });
    }
    const own =
      drawn.surfaceRole === 'list' &&
      drawn.list &&
      !drawn.list.source &&
      OWN_TYPE.test(entityOf(drawn.dataSourceQueryId));
    const surface = own
      ? Object.freeze({
          ...drawn,
          list: Object.freeze({
            ...drawn.list!,
            columns: usualOrder(drawn),
          }) as NonNullable<typeof drawn.list>,
        })
      : drawn;
    const { list } = surface;
    if (
      surface.surfaceRole !== 'list' ||
      !list ||
      list.source ||
      // A list that came with views of its own is as it was drawn.
      list.views.some(
        ({ filters, layout }) => layout === undefined && filters.length > 0,
      )
    )
      return surface;
    const stages = stagesOf.get(entityOf(surface.dataSourceQueryId)) ?? [];
    if (!list.columns.some(({ field }) => field === stages[0]?.field))
      return surface;
    const kept = new Set(
      list.views.flatMap(({ conditions, filters }) =>
        filters.length === 1 && !conditions ? [filters[0]!.value] : [],
      ),
    );
    const layout = {
      columns: orderedColumns(list).map(({ columnId }) => columnId),
      sort: [],
    };
    const id = surface.surfaceId.replace(':surface.', ':list_view.');
    const saved = list.views.length
      ? list.views
      : [
          {
            viewId: `${id}_all`,
            label: 'All',
            orderKey: 1,
            filters: [],
            layout,
          },
        ];
    const after = Math.max(...saved.map(({ orderKey }) => orderKey));
    const views = [
      ...saved,
      ...stages
        .map(({ field, label, value }, index) => ({
          viewId: `${id}_stage_${String(index + 1)}`,
          label,
          orderKey: after + 1 + index,
          filters: [{ field, value }],
          layout,
        }))
        .filter(({ filters }) => !kept.has(filters[0]!.value))
        .slice(0, Math.max(0, MOST_CHIPS - saved.length)),
    ];
    const title = surface.slots.find(({ slot }) => slot === 'title');
    if (!title) return surface;
    return Object.freeze({
      ...surface,
      slots: list.views.length
        ? surface.slots
        : Object.freeze(
            [
              ...surface.slots,
              {
                ...title,
                slot: 'savedViews',
                slotId: `${title.slotId}_views`,
                orderKey: title.orderKey + 1,
              },
            ].sort((one, other) => one.orderKey - other.orderKey),
          ),
      list: Object.freeze({
        ...list,
        views: Object.freeze(views),
      }) as unknown as typeof list,
    });
  });
}
