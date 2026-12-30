export function approvedMoveOf(definition) {
    const effect = definition?.effect;
    if (effect?.kind === 'transitionStateEffect')
        return effect.approval
            ? {
                approval: effect.approval,
                byEngine: false,
                entityId: effect.entity.targetId,
                stateFieldId: effect.stateFieldId,
                fromStateId: effect.fromStateId,
                transitionId: effect.transition.targetId,
            }
            : undefined;
    return effect?.kind === 'registeredCapabilityEffect' &&
        effect.approval &&
        effect.approvedMove
        ? { approval: effect.approval, byEngine: true, ...effect.approvedMove }
        : undefined;
}
