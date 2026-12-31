/** What the pages of a release call its fields and its links. */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

type Row = Record<string, unknown>;

export const surfacesOf = (view: Pick<RequestRuntimeView, 'projections'>) =>
  (view.projections.surface.payload as { readonly surfaces?: readonly Row[] })
    .surfaces ?? [];

/** A field's own words, from any list or record page that shows it. */
export function fieldLabel(
  view: Pick<RequestRuntimeView, 'projections'>,
  fieldId: string,
): string | null {
  for (const surface of surfacesOf(view)) {
    const { columns } = (surface.list ?? {}) as { columns?: readonly Row[] };
    const { fields } = (surface.composition ?? {}) as {
      fields?: readonly Row[];
    };
    for (const shown of [...(columns ?? []), ...(fields ?? [])])
      if (shown.field === fieldId && typeof shown.label === 'string')
        return shown.label;
  }
  return null;
}

/** OUTSIDE-1-A2: what a place for files or a signature is called. */
export function documentFieldLabel(
  view: Pick<RequestRuntimeView, 'projections'>,
  fieldId: string,
): string | null {
  const { fields = [] } = (view.projections.documents?.payload ?? {}) as {
    readonly fields?: readonly Row[];
  };
  const label = fields.find((one) => one.fieldId === fieldId)?.label;
  return typeof label === 'string' ? label : null;
}

/** What the pages call a stage or a choice. */
export function optionLabel(
  view: Pick<RequestRuntimeView, 'projections'>,
  optionId: string,
): string | null {
  for (const surface of surfacesOf(view))
    for (const { options } of (surface.fields ?? []) as readonly Row[])
      for (const option of (options ?? []) as readonly Row[])
        if (option.optionId === optionId && typeof option.label === 'string')
          return option.label;
  return null;
}

/** What the pages call a link of a record type. */
export function linkLabel(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  relationId: string,
): string {
  const shown = fieldLabel(view, relationId);
  if (shown) return shown;
  const local = relationId
    .replace(/^.*:relation\./u, '')
    .replace(`${entityId.replace(/^.*:entity\./u, '')}_`, '')
    .replaceAll('_', ' ');
  return local.charAt(0).toUpperCase() + local.slice(1);
}
