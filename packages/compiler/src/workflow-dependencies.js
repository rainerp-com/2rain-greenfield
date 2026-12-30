/**
 * Conservative closure for the generated create effect. Tier B can depend on
 * any first-party storage, including through declared relations and owned rows.
 * Keep the entire first-party side in the set while some packs lack field-level
 * dependency contracts. Capability writers also seed the closure explicitly.
 */
export function workflowTierBDependencies(storage, capabilityOperationIds) {
    const dependencies = new Set();
    const queue = [];
    const edges = new Map();
    function include(id) {
        if (dependencies.has(id))
            return;
        dependencies.add(id);
        queue.push(id);
    }
    for (const entity of storage.entities) {
        edges.set(entity.entityId, []);
        if (!/^[^:]+:entity\.custom_/.test(entity.entityId) ||
            entity.factStorage ||
            entity.periodLock ||
            entity.legalEntityMaster ||
            entity.consumerWriterRoots.writerOperationIds.some((id) => capabilityOperationIds.has(id)))
            include(entity.entityId);
    }
    for (const relation of storage.relations) {
        edges.get(relation.sourceEntityId).push(relation.targetEntityId);
        if (relation.ownership === 'parentScopedChild')
            edges.get(relation.targetEntityId).push(relation.sourceEntityId);
    }
    for (const id of queue) {
        for (const dependency of edges.get(id))
            include(dependency);
    }
    return dependencies;
}
