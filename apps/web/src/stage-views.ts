/**
 * APP-QUALITY-1: the chips over a list where the design says nothing of views.
 * They are the stages its record page draws, each with how many stand there.
 * Read from the compiled pages and written nowhere: the first view a company
 * saves takes their place.
 */
import { orderedColumns } from './list-declaration.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';

/** More chips than this no longer stand on one line. */
const MOST_STAGES = 6;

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

export function withStageViews(
  surfaces: readonly CompiledSurfaceDefinition[],
  entityOf: (queryId: string) => string,
): readonly CompiledSurfaceDefinition[] {
  const stagesOf = new Map<string, readonly Stage[]>();
  for (const page of surfaces) {
    if (page.surfaceRole !== 'record' || page.lifecycle === 'retired') continue;
    const entity = entityOf(page.dataSourceQueryId);
    const stages = drawnStages(page);
    if (entity && stages.length > 1 && !stagesOf.has(entity))
      stagesOf.set(entity, stages);
  }
  return surfaces.map((surface) => {
    const { list } = surface;
    if (
      surface.surfaceRole !== 'list' ||
      !list ||
      list.source ||
      list.views.length > 0
    )
      return surface;
    const stages = stagesOf.get(entityOf(surface.dataSourceQueryId)) ?? [];
    if (!list.columns.some(({ field }) => field === stages[0]?.field))
      return surface;
    const layout = {
      columns: orderedColumns(list).map(({ columnId }) => columnId),
      sort: [],
    };
    const id = surface.surfaceId.replace(':surface.', ':list_view.');
    const title = surface.slots.find(({ slot }) => slot === 'title');
    if (!title) return surface;
    return Object.freeze({
      ...surface,
      slots: Object.freeze(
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
        views: Object.freeze([
          {
            viewId: `${id}_all`,
            label: 'All',
            orderKey: 10,
            filters: [],
            layout,
          },
          ...stages
            .slice(0, MOST_STAGES)
            .map(({ field, label, value }, index) => ({
              viewId: `${id}_stage_${String(index + 1)}`,
              label,
              orderKey: 20 + index,
              filters: [{ field, value }],
              layout,
            })),
        ]),
      }) as unknown as typeof list,
    });
  });
}
