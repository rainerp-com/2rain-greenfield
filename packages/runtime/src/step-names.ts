import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView } from './semantic-query-gateway.js';

/**
 * LOST-SAYS-1: every step of a list has a name of its own. One that presses a
 * button has the button's; one that has none, because the list itself sets a
 * field or adds a line, is called by what it does.
 */
export function stepName(
  view: Pick<RequestRuntimeView, 'projections'>,
  step: Pick<
    CompiledLinkedStep,
    'operationId' | 'targetEntityId' | 'setField' | 'addLine'
  >,
): string {
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly label?: unknown;
    }[];
  };
  const label = operations?.find(
    ({ operationId }) => operationId === step.operationId,
  )?.label;
  if (typeof label === 'string' && label) return label;
  const type = typeName(view, step.targetEntityId);
  if (step.addLine) return `Add a line${type ? ` to ${type}` : ''}`;
  if (step.setField)
    return `Set ${fieldName(view, step.setField.fieldId) ?? 'a field'}${type ? ` on ${type}` : ''}`;
  return type ? `Change ${type}` : 'Change a record';
}

interface NamedSurface {
  readonly label?: unknown;
  readonly dataSourceQueryId?: unknown;
  readonly list?: unknown;
}
const surfacesOf = (view: Pick<RequestRuntimeView, 'projections'>) =>
  (
    view.projections.surface.payload as {
      readonly surfaces?: readonly NamedSurface[];
    }
  ).surfaces ?? [];

/** What the pages of a record type are called: "Losses". */
function typeName(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): string | null {
  const page = surfacesOf(view).find(
    ({ dataSourceQueryId, list }) =>
      // “Issued papers” is no name of the papers' record type.
      !hasSource(list) &&
      typeof dataSourceQueryId === 'string' &&
      registeredSemanticQueryFromPinnedView(view as never, dataSourceQueryId)
        ?.sourceEntityId === entityId,
  );
  return typeof page?.label === 'string'
    ? page.label.replace(/\s+(?:detail|form|list)$/iu, '')
    : null;
}

function fieldName(
  view: Pick<RequestRuntimeView, 'projections'>,
  fieldId: string,
): string | null {
  const find = (value: unknown): string | null => {
    if (!value || typeof value !== 'object') return null;
    const { fieldId: id, field, label } = value as Record<string, unknown>;
    if ((id === fieldId || field === fieldId) && typeof label === 'string')
      return label;
    for (const one of Object.values(value)) {
      const found = find(one);
      if (found) return found;
    }
    return null;
  };
  return find(surfacesOf(view));
}
