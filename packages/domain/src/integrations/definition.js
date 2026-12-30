const version = 'v6';
const normalizationProfileVersion = 'northstar.normalization/v6';
export const INTEGRATION_HUB_NAMESPACE = 'northstar.integration_hub';
function ids(namespace) {
    return {
        moduleId: `${namespace}:module.integration_hub`,
        packageId: `${namespace}:package.integration_hub`,
    };
}
const standardSurfaceCapability = (namespace) => ({
    capabilityId: `${namespace}:capability.standard_surface_content`,
    capabilityVersion: 1,
    declaredEffects: ['read'],
    kind: 'capabilityRequirement',
    requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
    ],
    schemaVersion: version,
    supportStatus: 'supported',
});
/**
 * INT-1a (INTEGRATIONS design read, amendment 2): the one Connections module
 * every connection screen and operation is declared in. Mounted empty: it
 * declares no entity, operation, query or surface, so it adds no destination
 * and changes nothing a business sees. INT-2 (Needs attention), INT-3
 * (mappings), INT-5 and INT-9a (connect) and INT-10 (subscriptions) add theirs
 * here, one at a time. Its storage is the platform's connection block
 * (migrations 0150 and 0151), reached through SECURITY DEFINER functions, never
 * a module table; the module's local names stay out of generic code (the name
 * law), which speaks only of connections.
 */
export function integrationHubModuleDefinition(namespace) {
    const definitionIds = ids(namespace);
    return {
        assertions: [],
        capabilityRequirements: [standardSurfaceCapability(namespace)],
        entities: [],
        fields: [],
        hashAlgorithm: 'sha256',
        impactAnalyses: [],
        kind: 'applicationPackageRevision',
        languageVersion: version,
        modules: [
            {
                composition: {
                    kind: 'compositionSeam',
                    schemaVersion: version,
                    status: 'unsupported',
                },
                kind: 'moduleDefinition',
                label: 'Connections',
                moduleId: definitionIds.moduleId,
                orderKey: 10,
                ownerPackageId: definitionIds.packageId,
                schemaVersion: version,
            },
        ],
        normalizationProfileVersion,
        operations: [],
        package: {
            kind: 'packageDefinition',
            namespace,
            packageId: definitionIds.packageId,
            provenance: 'firstParty',
            schemaVersion: version,
            version: '1.0.0',
        },
        permissions: [],
        queries: [],
        relations: [],
        schemaVersion: version,
        stateMachines: [],
        storageMappings: [],
        surfaces: [],
    };
}
export const INTEGRATION_HUB_IDS = Object.freeze(ids(INTEGRATION_HUB_NAMESPACE));
