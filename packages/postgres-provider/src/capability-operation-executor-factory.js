import { SemanticOperationMediationAuthority, } from '../../runtime/src/semantic-operation-gateway.js';
export function capabilityMediationAuthority(factories, storedGrants) {
    return new SemanticOperationMediationAuthority(new Set(factories
        .filter((factory) => factory.singleUseConfirmation)
        .map((factory) => factory.capabilityId)), storedGrants);
}
export function createRegisteredCapabilityExecutors(factories, requiredCapabilityIds, context) {
    const seen = new Set();
    const executors = [];
    for (const factory of factories) {
        if (seen.has(factory.capabilityId)) {
            throw new TypeError(`capability executor factory is duplicated: ${factory.capabilityId}`);
        }
        seen.add(factory.capabilityId);
        if (!requiredCapabilityIds.has(factory.capabilityId))
            continue;
        const executor = factory.create(context);
        if (executor.capabilityId !== factory.capabilityId) {
            throw new TypeError(`capability executor factory changed its registered identity: ${factory.capabilityId}`);
        }
        executors.push(executor);
    }
    return Object.freeze(executors.toSorted((left, right) => left.capabilityId.localeCompare(right.capabilityId)));
}
/** One projection reader for deciding which exact-ID factories are load-bearing. */
export function registeredCapabilityIdsFromOperationCatalog(value) {
    if (!isRecord(value) || !Array.isArray(value.operations)) {
        throw new TypeError('compiled operation catalog is invalid');
    }
    return new Set(value.operations.flatMap((operation) => isRecord(operation) &&
        isRecord(operation.effect) &&
        operation.effect.kind === 'registeredCapabilityEffect' &&
        isRecord(operation.effect.capability) &&
        typeof operation.effect.capability.targetId === 'string'
        ? [operation.effect.capability.targetId]
        : []));
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/**
 * The engine grants owed to a role that holds `held`: for every active
 * released operation whose effect is a registered capability and whose
 * declared permission the role holds, that capability's `engineGrants`, once
 * per permission. Keyed by capability and declared permission only, so it
 * names no module, entity or operation.
 */
export function capabilityEngineGrants(operations, held, factories, reads) {
    const heldIds = new Set(held.map((binding) => binding.permissionId));
    const owed = new Map();
    const add = (grants) => {
        for (const grant of grants ?? [])
            if (!heldIds.has(grant.permissionId))
                owed.set(grant.permissionId, grant);
    };
    const actions = new Map(factories.map((factory) => [factory.capabilityId, factory.engineGrants]));
    for (const op of operations) {
        if (op.lifecycle !== 'retired' &&
            heldIds.has(op.permission.targetId) &&
            op.effect.kind === 'registeredCapabilityEffect') {
            add(actions.get(op.effect.capability?.targetId ?? ''));
        }
    }
    // Read bindings may reach only the registered reader's grants. A query that
    // merely names a command capability cannot inherit its writer permissions.
    for (const query of reads?.queries ?? []) {
        if (query.lifecycle === 'retired' ||
            !heldIds.has(query.permission.targetId) ||
            !query.readModel)
            continue;
        const grant = reads?.registrations.find((r) => r.capabilityId === query.readModel?.capability.targetId &&
            r.binding === query.readModel.binding);
        add(grant?.engineGrants);
    }
    return [...owed.values()];
}
