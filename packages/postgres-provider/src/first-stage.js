import { cancelledStagesOf, liveStagesOf, stageFieldOf, } from '../../runtime/src/bill-stages.js';
/** The stage a record starts in, as its storage fills the field: the default
 * of the stage column, which 0308 reads too. Undefined where there is none. */
export function firstStageOf(entity, stateFieldId) {
    const filled = entity?.columns.find(({ canonicalFieldId }) => canonicalFieldId === stateFieldId)?.defaultValue;
    const first = typeof filled === 'object' ? filled?.value : filled;
    return typeof first === 'string' ? first : undefined;
}
/** `liveStagesOf` where the storage is at hand, so the first stage is known. */
export const liveStagesIn = (view, storage, entityId) => liveStagesOf(view, entityId, firstStageOf(storage.entities.find((entity) => entity.entityId === entityId), stageFieldOf(view, entityId)));
/** CANCELLED-ASKS-1: the stages in which lines count toward stock planning
 * (Committed, On order), less the cancelled ones: a stage that leads back out
 * of cancelled joined them by itself, and there nothing is asked for. */
export const askingStagesIn = (view, storage, entityId, stateIds) => {
    const cancelled = cancelledStagesIn(view, storage, entityId);
    return stateIds.filter((state) => !cancelled.includes(state));
};
/** CANCELLED-ASKS-1: `cancelledStagesOf` in the same way: the stages in which a
 * record asks for nothing more. Empty where the design marks none. */
export const cancelledStagesIn = (view, storage, entityId) => cancelledStagesOf(view, entityId, firstStageOf(storage.entities.find((entity) => entity.entityId === entityId), stageFieldOf(view, entityId)));
