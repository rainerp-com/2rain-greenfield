export function emptyApplicationDefinition(source) {
    const definition = structuredClone(source);
    // The bootstrap has no fields, storage mappings or operations to price.
    delete definition.resolvedValues;
    delete definition.catalogPricing;
    for (const family of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        definition[family] = [];
    }
    return definition;
}
