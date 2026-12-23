import { namesField } from '../../../packages/canonical-model/src/item-costs.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  shownInsteadOf,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';

/**
 * COST-HIDDEN-1: a page over records of which the person may not see some
 * fields (an item's standard costs). The query gateway withholds the figures
 * whatever a page asks; this leaves out what would ask for them -- columns,
 * filters, saved lists, sort orders, form fields -- so the rest of the page
 * works, and names them once.
 */
type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a list entry stands for: the field or column it is about. */
const subjectOf = (value: Json): readonly unknown[] => [
  value.field,
  value.fieldId,
  value.binding,
  value.id,
  value.columnId,
];

function without(value: unknown, dropped: ReadonlySet<string>): unknown {
  if (Array.isArray(value))
    return value
      .filter((entry: unknown) =>
        typeof entry === 'string'
          ? !dropped.has(entry)
          : !isObject(entry) ||
            !subjectOf(entry).some(
              (id) => typeof id === 'string' && dropped.has(id),
            ),
      )
      .map((entry) => without(entry, dropped));
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          without(entry, dropped),
        ]),
      )
    : value;
}

/** Every column of the page that shows one of the fields. */
function columnsOf(
  value: unknown,
  fields: ReadonlySet<string>,
  found: Set<string> = new Set(),
): Set<string> {
  if (Array.isArray(value))
    value.forEach((entry) => columnsOf(entry, fields, found));
  else if (isObject(value)) {
    if (
      typeof value.columnId === 'string' &&
      typeof value.field === 'string' &&
      fields.has(value.field)
    )
      found.add(value.columnId);
    Object.values(value).forEach((entry) => columnsOf(entry, fields, found));
  }
  return found;
}

export function surfaceWithoutFields(
  surface: CompiledSurfaceDefinition,
  hidden: ReadonlySet<string>,
): CompiledSurfaceDefinition {
  if (!namesField(surface, hidden)) return surface;
  const { list, composition, popupActions } = surface;
  const dropped = new Set([...hidden, ...columnsOf(surface, hidden)]);
  // Never left with a part missing: a saved list that is narrowed by a
  // hidden field, and an action that changes one, go whole.
  const whole = (value: unknown) => !namesField(value, hidden);
  const views = list?.views.filter(
    ({ filters, before, layout }) =>
      whole([filters, before ?? null]) &&
      (!layout || layout.columns.some((column) => !dropped.has(column))),
  );
  const shown = Object.freeze({
    ...(without(
      {
        ...surface,
        ...(list ? { list: { ...list, views } } : {}),
        ...(composition
          ? {
              composition: {
                ...composition,
                actions: composition.actions.filter(whole),
              },
            }
          : {}),
        ...(popupActions ? { popupActions: popupActions.filter(whole) } : {}),
      },
      dropped,
    ) as CompiledSurfaceDefinition),
    withheldFieldIds: Object.freeze(
      [...hidden].filter((fieldId) => namesField(surface, new Set([fieldId]))),
    ),
  });
  return shownInsteadOf(surface, shown);
}

/**
 * The selected page as this person sees it. A form keeps every field for a
 * new record, whose figures the person types; for a stored one a hidden
 * field is not offered, so saving never clears a figure nobody showed.
 */
export async function withoutWithheldFields<
  T extends { readonly selected: CompiledSurfaceDefinition },
>(
  view: RequestRuntimeView,
  gateway: Partial<Pick<SemanticQueryGateway, 'previewWithheldFields'>>,
  selection: T,
  stored: boolean,
): Promise<T> {
  const { selected } = selection;
  if (selected.surfaceRole === 'form' && !stored) return selection;
  // Advisory: the read decides again, and withholds.
  const hidden = await gateway
    .previewWithheldFields?.(view, selected.dataSourceQueryId)
    .catch(() => null);
  return hidden?.size
    ? { ...selection, selected: surfaceWithoutFields(selected, hidden) }
    : selection;
}
