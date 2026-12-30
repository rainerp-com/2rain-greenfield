import { LANGUAGE_VERSIONS, NORMALIZATION_PROFILE_VERSIONS, } from '@north-star/canonical-model';
/**
 * Pinned to a literal, deliberately. This fixture's CONTENT is v3-specific --
 * it declares `impactAnalyses` and the aggregate query branch, neither of which
 * exists below v3 -- so its version must come from what it actually is, not
 * from a constant meaning "current".
 *
 * It previously tracked the newest readable version, and cutting v4 silently
 * re-authored it at v4: 32 compiler tests went red, none of them pointing here.
 * Tracking the adopted version instead would only narrow the blast radius,
 * because that constant moves too. Advancing this fixture is a deliberate edit.
 */
export const FIXTURE_LANGUAGE_VERSION = LANGUAGE_VERSIONS.v3;
export const FIXTURE_NORMALIZATION_PROFILE_VERSION = NORMALIZATION_PROFILE_VERSIONS.v3;
const version = FIXTURE_LANGUAGE_VERSION;
const namespace = 'northstar.modulefixture';
const reference = (kind, targetId) => ({
    kind,
    schemaVersion: version,
    targetId,
});
const entityIds = {
    child: `${namespace}:entity.master_role`,
    parent: `${namespace}:entity.master`,
};
const fieldIds = {
    childRole: `${namespace}:field.master_role_kind`,
    parentAmount: `${namespace}:field.master_amount`,
    parentName: `${namespace}:field.master_name`,
    parentNumber: `${namespace}:field.master_number`,
    parentNotes: `${namespace}:field.master_notes`,
    parentTier: `${namespace}:field.master_tier`,
    parentLocalTime: `${namespace}:field.master_local_time`,
    parentUtcInstant: `${namespace}:field.master_utc_instant`,
};
const optionIds = {
    buyer: `${namespace}:option.buyer`,
    owner: `${namespace}:option.owner`,
    premium: `${namespace}:option.premium`,
    standard: `${namespace}:option.standard`,
};
const moduleId = `${namespace}:module.master`;
const contentCapabilityId = `${namespace}:capability.standard_surface_content`;
export function ordinaryModuleV1() {
    const queries = [
        ...entityQueries('master', entityIds.parent, fieldIds.parentName, fieldIds.parentNumber),
        ...entityQueries('master_role', entityIds.child, fieldIds.childRole),
    ];
    const operations = [
        ...entityOperations('master', entityIds.parent),
        ...entityOperations('master_role', entityIds.child),
    ];
    return {
        assertions: [
            assertion('master', `${namespace}:query.master_get`),
            assertion('master_role', `${namespace}:query.master_role_get`),
        ],
        capabilityRequirements: [
            {
                capabilityId: contentCapabilityId,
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
            },
        ],
        entities: [
            {
                entityId: entityIds.parent,
                kind: 'entityDefinition',
                label: 'Master',
                module: reference('moduleReference', moduleId),
                orderKey: 10,
                schemaVersion: version,
                storage: reference('storageMappingReference', `${namespace}:storage.master`),
            },
            {
                entityId: entityIds.child,
                kind: 'entityDefinition',
                label: 'Master role',
                module: reference('moduleReference', moduleId),
                orderKey: 20,
                schemaVersion: version,
                storage: reference('storageMappingReference', `${namespace}:storage.master_role`),
            },
        ],
        fields: [
            {
                businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
                classification: 'internal',
                collation: 'unicodeCaseInsensitive',
                defaultSemantics: 'none',
                entity: reference('entityReference', entityIds.parent),
                fieldId: fieldIds.parentNumber,
                fieldType: {
                    kind: 'textFieldType',
                    maximumLength: 40,
                    schemaVersion: version,
                },
                kind: 'fieldDefinition',
                label: 'Number',
                orderKey: 10,
                presence: 'required',
                reportable: true,
                schemaVersion: version,
                searchable: true,
            },
            {
                classification: 'internal',
                collation: 'unicodeCaseInsensitive',
                defaultSemantics: 'none',
                entity: reference('entityReference', entityIds.parent),
                fieldId: fieldIds.parentName,
                fieldType: {
                    kind: 'textFieldType',
                    maximumLength: 240,
                    schemaVersion: version,
                },
                kind: 'fieldDefinition',
                label: 'Name',
                orderKey: 20,
                presence: 'required',
                reportable: true,
                schemaVersion: version,
                searchable: true,
            },
            {
                classification: 'internal',
                collation: 'binary',
                defaultSemantics: 'none',
                entity: reference('entityReference', entityIds.child),
                fieldId: fieldIds.childRole,
                fieldType: {
                    kind: 'enumFieldType',
                    options: [
                        {
                            kind: 'enumOption',
                            label: 'Owner',
                            optionId: optionIds.owner,
                            orderKey: 10,
                            schemaVersion: version,
                        },
                        {
                            kind: 'enumOption',
                            label: 'Buyer',
                            optionId: optionIds.buyer,
                            orderKey: 20,
                            schemaVersion: version,
                        },
                    ],
                    schemaVersion: version,
                },
                kind: 'fieldDefinition',
                label: 'Role',
                orderKey: 10,
                presence: 'required',
                reportable: true,
                schemaVersion: version,
                searchable: true,
            },
        ],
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
                label: 'Ordinary master module',
                moduleId,
                orderKey: 10,
                ownerPackageId: `${namespace}:package.fixture`,
                schemaVersion: version,
            },
        ],
        normalizationProfileVersion: FIXTURE_NORMALIZATION_PROFILE_VERSION,
        operations,
        package: {
            kind: 'packageDefinition',
            namespace,
            packageId: `${namespace}:package.fixture`,
            provenance: 'firstParty',
            schemaVersion: version,
            version: '1.0.0',
        },
        permissions: [
            ...entityPermissions('master', entityIds.parent),
            ...entityPermissions('master_role', entityIds.child),
        ],
        queries,
        relations: [
            {
                archiveBehavior: 'restrict',
                cardinality: 'manyToOne',
                foreignKeyActions: {
                    onDelete: 'restrict',
                    onUpdate: 'restrict',
                    schemaVersion: version,
                },
                joinEligibility: 'query',
                kind: 'relationDefinition',
                orderKey: 10,
                ownership: 'parentScopedChild',
                relationId: `${namespace}:relation.master_role_parent`,
                required: true,
                schemaVersion: version,
                sourceEntity: reference('entityReference', entityIds.child),
                targetEntity: reference('entityReference', entityIds.parent),
            },
        ],
        schemaVersion: version,
        stateMachines: [],
        storageMappings: [
            storageMapping('master', entityIds.parent),
            storageMapping('master_role', entityIds.child),
        ],
        surfaces: [...entitySurfaces('master'), ...entitySurfaces('master_role')],
    };
}
export function ordinaryModuleV2() {
    const definition = structuredClone(ordinaryModuleV1());
    definition.package.version = '1.1.0';
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityIds.parent),
        fieldId: fieldIds.parentAmount,
        fieldType: {
            kind: 'exactDecimalFieldType',
            precision: 5,
            representation: 'canonicalString',
            scale: 2,
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label: 'Amount',
        orderKey: 70,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityIds.parent),
        fieldId: fieldIds.parentNotes,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: 500,
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label: 'Notes',
        orderKey: 30,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityIds.parent),
        fieldId: fieldIds.parentTier,
        fieldType: {
            kind: 'enumFieldType',
            options: [
                {
                    kind: 'enumOption',
                    label: 'Standard',
                    optionId: optionIds.standard,
                    orderKey: 10,
                    schemaVersion: version,
                },
                {
                    kind: 'enumOption',
                    label: 'Premium',
                    optionId: optionIds.premium,
                    orderKey: 20,
                    schemaVersion: version,
                },
            ],
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label: 'Tier',
        orderKey: 40,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityIds.parent),
        fieldId: fieldIds.parentLocalTime,
        fieldType: {
            kind: 'timeFieldType',
            precision: 'second',
            schemaVersion: version,
            timezoneSemantics: 'localWallTime',
        },
        kind: 'fieldDefinition',
        label: 'Local time',
        orderKey: 50,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityIds.parent),
        fieldId: fieldIds.parentUtcInstant,
        fieldType: {
            kind: 'dateTimeFieldType',
            precision: 'millisecond',
            schemaVersion: version,
            timezoneSemantics: 'utcInstant',
        },
        kind: 'fieldDefinition',
        label: 'UTC instant',
        orderKey: 60,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    for (const query of definition.queries.filter((entry) => new RegExp(`^${namespace}:query\\.master_(get|list|search|resolve)$`).test(entry.queryId))) {
        query.selections.push({
            field: reference('fieldReference', fieldIds.parentNotes),
            kind: 'querySelection',
            orderKey: 30,
            schemaVersion: version,
            selectionId: `${query.queryId.replace(':query.', ':selection.')}_notes`,
        });
        query.selections.push({
            field: reference('fieldReference', fieldIds.parentLocalTime),
            kind: 'querySelection',
            orderKey: 40,
            schemaVersion: version,
            selectionId: `${query.queryId.replace(':query.', ':selection.')}_local_time`,
        }, {
            field: reference('fieldReference', fieldIds.parentUtcInstant),
            kind: 'querySelection',
            orderKey: 50,
            schemaVersion: version,
            selectionId: `${query.queryId.replace(':query.', ':selection.')}_utc_instant`,
        }, {
            field: reference('fieldReference', fieldIds.parentAmount),
            kind: 'querySelection',
            orderKey: 60,
            schemaVersion: version,
            selectionId: `${query.queryId.replace(':query.', ':selection.')}_amount`,
        });
    }
    return definition;
}
export function ordinaryModuleV1ForNamespace(targetNamespace) {
    if (!/^northstar\.[a-z][a-z0-9]*$/.test(targetNamespace)) {
        throw new TypeError('fixture namespace must be canonical and lowercase');
    }
    return replaceNamespace(ordinaryModuleV1(), targetNamespace);
}
export function ordinaryModuleV2ForNamespace(targetNamespace) {
    if (!/^northstar\.[a-z][a-z0-9]*$/.test(targetNamespace)) {
        throw new TypeError('fixture namespace must be canonical and lowercase');
    }
    return replaceNamespace(ordinaryModuleV2(), targetNamespace);
}
export const FIXTURE_IDS = Object.freeze({
    contentCapabilityId,
    entityIds,
    fieldIds,
    moduleId,
    namespace,
    optionIds,
});
function entityQueries(local, entityId, selectedFieldId, identifierFieldId) {
    return ['get', 'list', 'search', 'resolve'].map((queryType) => {
        const queryId = `${namespace}:query.${local}_${queryType}`;
        return {
            kind: 'queryDefinition',
            maximumResultCount: queryType === 'get' ? 1 : 100,
            module: reference('moduleReference', moduleId),
            permission: reference('permissionReference', `${namespace}:permission.${local}_read`),
            queryId,
            queryType,
            resolveMatchKeys: queryType === 'resolve'
                ? [
                    ...(identifierFieldId
                        ? [
                            {
                                authority: 'identifier',
                                field: reference('fieldReference', identifierFieldId),
                                kind: 'resolveMatchKey',
                                matchKeyId: `${namespace}:resolve-key.${local}_identifier`,
                                orderKey: 10,
                                schemaVersion: version,
                            },
                        ]
                        : []),
                    {
                        authority: 'advisory',
                        field: reference('fieldReference', selectedFieldId),
                        kind: 'resolveMatchKey',
                        matchKeyId: `${namespace}:resolve-key.${local}_advisory`,
                        orderKey: 20,
                        schemaVersion: version,
                    },
                ]
                : [],
            schemaVersion: version,
            selections: [
                {
                    field: reference('fieldReference', selectedFieldId),
                    kind: 'querySelection',
                    orderKey: 10,
                    schemaVersion: version,
                    selectionId: `${namespace}:selection.${local}_${queryType}_primary`,
                },
            ],
            sourceEntity: reference('entityReference', entityId),
            tier: 'q0',
        };
    });
}
function entityOperations(local, entityId) {
    const effects = [
        ['create', 'createRecordEffect'],
        ['update', 'updateRecordEffect'],
        ['archive', 'archiveRecordEffect'],
        ['restore', 'restoreRecordEffect'],
    ];
    return effects.map(([action, kind]) => ({
        confirmation: action === 'archive' ? 'humanRequired' : 'none',
        effect: {
            entity: reference('entityReference', entityId),
            kind,
            schemaVersion: version,
        },
        kind: 'operationDefinition',
        module: reference('moduleReference', moduleId),
        operationId: `${namespace}:operation.${local}_${action}`,
        permission: reference('permissionReference', `${namespace}:permission.${local}_${action}`),
        readBack: reference('queryReference', `${namespace}:query.${local}_get`),
        schemaVersion: version,
        tier: 'o0',
    }));
}
function entityPermissions(local, entityId) {
    return ['create', 'read', 'update', 'archive', 'restore'].map((action) => ({
        action,
        kind: 'permissionDefinition',
        label: `${local} ${action}`,
        permissionId: `${namespace}:permission.${local}_${action}`,
        resource: reference('entityReference', entityId),
        schemaVersion: version,
    }));
}
function entitySurfaces(local) {
    return [
        ['list', 'list', 'dataGrid'],
        ['record', 'record', 'keyFacts'],
        ['form', 'record', 'sections'],
    ].map(([surfaceRole, archetype, slot], index) => ({
        archetype,
        dataSource: reference('queryReference', `${namespace}:query.${local}_${surfaceRole === 'list' ? 'list' : 'get'}`),
        kind: 'surfaceDefinition',
        label: `${local} ${surfaceRole}`,
        module: reference('moduleReference', moduleId),
        schemaVersion: version,
        slots: [
            {
                content: reference('opaqueSurfaceContentReference', contentCapabilityId),
                kind: 'surfaceSlot',
                orderKey: 10,
                schemaVersion: version,
                slot,
                slotId: `${namespace}:slot.${local}_${surfaceRole}_${String(index)}`,
            },
        ],
        statusRoles: [],
        surfaceId: `${namespace}:surface.${local}_${surfaceRole}`,
        surfaceRole,
    }));
}
function storageMapping(local, entityId) {
    return {
        entity: reference('entityReference', entityId),
        kind: 'storageMappingDefinition',
        schemaVersion: version,
        storageClass: 'dedicatedTable',
        storageMappingId: `${namespace}:storage.${local}`,
    };
}
function assertion(local, queryId) {
    return {
        assertionId: `${namespace}:assertion.${local}_conformance`,
        evidenceKinds: [
            'structure',
            'provider',
            'userInterface',
            'agent',
            'migration',
            'recovery',
        ],
        expectedDiagnosticCode: null,
        expectedOutcome: 'succeeds',
        invocation: {
            kind: 'queryInvocation',
            query: reference('queryReference', queryId),
            schemaVersion: version,
        },
        kind: 'assertionDefinition',
        schemaVersion: version,
    };
}
function replaceNamespace(value, targetNamespace) {
    if (typeof value === 'string') {
        return value === namespace
            ? targetNamespace
            : value.startsWith(`${namespace}:`)
                ? `${targetNamespace}${value.slice(namespace.length)}`
                : value;
    }
    if (Array.isArray(value)) {
        return value.map((entry) => replaceNamespace(entry, targetNamespace));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceNamespace(entry, targetNamespace),
        ]));
    }
    return value;
}
