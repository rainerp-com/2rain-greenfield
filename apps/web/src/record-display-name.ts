import type { CompiledSurfaceDefinition } from './surface-contract.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  readCompiledSurfaceDataBinding,
  type CompiledSurfaceDataBinding,
} from './surface-contract.js';

/**
 * A record's display name through the entity's own record read (its get
 * query and declared display field), under the viewer's grants; null when
 * the viewer cannot read it or the type declares no display field.
 */
export async function recordDisplayName(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: { readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'> },
  entityId: string,
  recordId: string,
  company: string,
): Promise<string | null> {
  for (const surface of surfaces) {
    let binding: CompiledSurfaceDataBinding;
    try {
      binding = readCompiledSurfaceDataBinding(view, surface);
    } catch {
      continue;
    }
    const display = binding.displayFieldId;
    if (
      binding.query.queryType !== 'get' ||
      binding.query.sourceEntityId !== entityId ||
      !display
    )
      continue;
    const scope = binding.query.legalEntityScope;
    try {
      const result = await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: binding.query.queryId,
        arguments: {
          includeArchived: false,
          recordId,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      });
      const row = result.records[0];
      const value = row
        ? (row.displayValues?.[display] ?? row.values[display])
        : null;
      return typeof value === 'string' && value.trim() !== '' ? value : null;
    } catch {
      return null;
    }
  }
  return null;
}
