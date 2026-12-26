import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { liveStagesOf, stageFieldOf } from '../../runtime/src/bill-stages.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

/** The stage a record starts in, as its storage fills the field: the default
 * of the stage column, which 0308 reads too. Undefined where there is none. */
export function firstStageOf(
  entity: StorageTargetPayloadV1['entities'][number] | undefined,
  stateFieldId: string | undefined,
): string | undefined {
  const filled = entity?.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === stateFieldId,
  )?.defaultValue as { readonly value?: unknown } | string | null | undefined;
  const first = typeof filled === 'object' ? filled?.value : filled;
  return typeof first === 'string' ? first : undefined;
}

/** `liveStagesOf` where the storage is at hand, so the first stage is known. */
export const liveStagesIn = (
  view: Pick<RequestRuntimeView, 'projections'>,
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly string[] | null =>
  liveStagesOf(
    view,
    entityId,
    firstStageOf(
      storage.entities.find((entity) => entity.entityId === entityId),
      stageFieldOf(view, entityId),
    ),
  );
