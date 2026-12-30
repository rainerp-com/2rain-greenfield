import { isItemEntity, isMovementEntity } from './item-costs.js';
import { active } from './record-fact.js';
export function numberedParts(part) {
    const live = (id) => (one) => active(one) ? [String(one[id])] : [];
    const types = part('entities').flatMap(live('entityId'));
    const fields = new Set(part('fields').flatMap(live('fieldId')));
    return types.filter(isMovementEntity).flatMap((entityId) => {
        const [namespace, local] = entityId.split(':entity.');
        const ofEntityId = types.find((one) => isItemEntity(one) && one.startsWith(`${namespace}:`));
        const own = `${namespace}:field.${local}`;
        const numberFieldId = `${own}_tracking_number`;
        return ofEntityId && fields.has(numberFieldId)
            ? [
                {
                    entityId,
                    ofEntityId,
                    recordFieldId: `${own}_item_id`,
                    numberFieldId,
                },
            ]
            : [];
    });
}
