/**
 * Stock holds (BUILT-IN-OUT-1): goods kept for a record until they are taken
 * or let go, and what each hold still keeps. They belong to stock and name no
 * document: a hold says which record and line it is for, whatever record type
 * a company built. The hold engine alone writes them.
 *
 * The capability and read-model names are older than this home and are stored
 * in releases, so they stay.
 */
const version = 'v6';
export const STOCK_HOLD_CAPABILITY_ID = 'northstar.sales:capability.fulfillment';
export const STOCK_HOLD_CAPABILITY_VERSION = 1;
/** An item's stock by location, less what holds still keep there. */
export const ITEM_STOCK_BINDING = 'northstar.sales:read_model.stock';
/** What a customer's page reads for its credit (`party/credit.ts`). */
export const CUSTOMER_FIGURES_CAPABILITY_ID = 'northstar.sales:capability.commercial';
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: version,
    targetId,
});
const text = (maximumLength) => ({
    kind: 'textFieldType',
    maximumLength,
    schemaVersion: version,
});
const decimal = () => ({
    kind: 'exactDecimalFieldType',
    precision: 38,
    representation: 'canonicalString',
    scale: 18,
    schemaVersion: version,
});
const STATES = [
    'draft',
    'active',
    'partially_consumed',
    'consumed',
    'released',
];
export function stockHoldDefinition(namespace) {
    const id = (kind, local) => `${namespace}:${kind}.${local}`;
    const stock = ref('moduleReference', id('module', 'inventory'));
    const holds = [
        {
            local: 'reservation',
            label: 'Reservation',
            orderKey: 90,
            resolvedBy: 'number',
            fields: [
                [
                    'number',
                    'Reservation number',
                    text(60),
                    { searchable: true, businessKey: true },
                ],
                [
                    'state',
                    'State',
                    {
                        kind: 'enumFieldType',
                        schemaVersion: version,
                        options: STATES.map((state, index) => ({
                            kind: 'enumOption',
                            label: state.replaceAll('_', ' '),
                            optionId: id('option', `reservation_state_${state}`),
                            orderKey: (index + 1) * 10,
                            schemaVersion: version,
                        })),
                    },
                ],
                ['item_id', 'Item', text(80), { searchable: true }],
                ['location_id', 'Location', text(80), { searchable: true }],
                ['quantity', 'Quantity', decimal()],
                ['unit_id', 'Base unit', text(32), { searchable: true }],
                ['reason', 'Release reason', text(1000), { optional: true }],
                ['held_for_record', 'Held for record', text(80), { optional: true }],
                ['held_for_line', 'Held for line', text(80), { optional: true }],
                [
                    'tracking_number',
                    'Lot or serial number',
                    text(80),
                    { optional: true },
                ],
            ],
        },
        {
            local: 'reservation_balance',
            label: 'Reservation coverage',
            orderKey: 100,
            resolvedBy: 'unit_id',
            fields: [
                ['remaining_quantity', 'Reserved quantity', decimal()],
                ['unit_id', 'Base unit', text(32), { searchable: true }],
            ],
        },
    ];
    const draft = {
        field: ref('fieldReference', id('field', 'reservation_state')),
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: version,
        value: {
            kind: 'textValue',
            schemaVersion: version,
            value: id('option', 'reservation_state_draft'),
        },
    };
    const operation = (local, action, more) => ({
        kind: 'operationDefinition',
        module: stock,
        operationId: id('operation', `${local}_${action}`),
        permission: ref('permissionReference', id('permission', `${local}_${action}`)),
        readBack: ref('queryReference', id('query', `${local}_get`)),
        schemaVersion: version,
        ...more,
    });
    const permission = (local, action, name = action) => ({
        action,
        kind: 'permissionDefinition',
        label: `${local} ${name}`,
        permissionId: id('permission', `${local}_${name}`),
        resource: ref('entityReference', id('entity', local)),
        schemaVersion: version,
    });
    return {
        assertions: holds.map(({ local }) => ({
            assertionId: id('assertion', `${local}_walking_slice`),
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
                query: ref('queryReference', id('query', `${local}_get`)),
                schemaVersion: version,
            },
            kind: 'assertionDefinition',
            schemaVersion: version,
        })),
        capabilityRequirements: [
            [STOCK_HOLD_CAPABILITY_ID, ['appendFact']],
            [CUSTOMER_FIGURES_CAPABILITY_ID, ['read']],
        ].map(([capabilityId, declaredEffects]) => ({
            capabilityId,
            capabilityVersion: STOCK_HOLD_CAPABILITY_VERSION,
            declaredEffects,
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
        })),
        entities: holds.map(({ local, label, orderKey }) => ({
            entityId: id('entity', local),
            kind: 'entityDefinition',
            label,
            module: stock,
            orderKey,
            schemaVersion: version,
            storage: ref('storageMappingReference', id('storage', local)),
        })),
        fields: holds.flatMap(({ local, fields }) => fields.map(([name, label, fieldType, options = {}], index) => ({
            ...(options.businessKey
                ? { businessKey: 'tenantEnvironmentCaseInsensitiveUnique' }
                : {}),
            classification: 'internal',
            collation: 'binary',
            defaultSemantics: options.optional ? 'nullable' : 'none',
            entity: ref('entityReference', id('entity', local)),
            fieldId: id('field', `${local}_${name}`),
            fieldType,
            kind: 'fieldDefinition',
            label,
            orderKey: (index + 1) * 10,
            presence: options.optional ? 'optional' : 'required',
            reportable: true,
            schemaVersion: version,
            searchable: options.searchable ?? false,
        }))),
        operations: [
            ...[
                ['create', 'createRecordEffect'],
                ['update', 'updateRecordEffect'],
                ['archive', 'archiveRecordEffect'],
                ['restore', 'restoreRecordEffect'],
            ].map(([action, kind]) => operation('reservation', action, {
                confirmation: action === 'archive' ? 'humanRequired' : 'none',
                effect: {
                    entity: ref('entityReference', id('entity', 'reservation')),
                    kind,
                    schemaVersion: version,
                },
                precondition: draft,
                tier: 'o0',
            })),
            ...['reserve', 'release'].map((action) => operation('reservation', action, {
                confirmation: 'humanRequired',
                effect: {
                    capability: ref('capabilityReference', STOCK_HOLD_CAPABILITY_ID),
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: version,
                },
                tier: 'o1',
            })),
        ],
        permissions: [
            ...['create', 'read', 'update', 'archive', 'restore'].map((action) => permission('reservation', action)),
            permission('reservation_balance', 'read'),
            permission('reservation', 'transition', 'reserve'),
            permission('reservation', 'transition', 'release'),
        ],
        queries: holds.flatMap(({ local, fields, resolvedBy }) => ['get', 'list', 'search', 'resolve'].map((queryType) => {
            const name = `${local}_${queryType}`;
            const parameterId = id('parameter', `${name}_legal_entity_scope`);
            return {
                kind: 'queryDefinition',
                legalEntityScope: {
                    cardinality: 'exactlyOne',
                    kind: 'queryLegalEntityScope',
                    operand: {
                        kind: 'queryParameterReference',
                        parameterId,
                        schemaVersion: version,
                    },
                    schemaVersion: version,
                },
                parameters: [
                    {
                        kind: 'queryParameterDefinition',
                        orderKey: 10,
                        parameterId,
                        schemaVersion: version,
                    },
                ],
                maximumResultCount: queryType === 'get' ? 1 : 100,
                module: stock,
                permission: ref('permissionReference', id('permission', `${local}_read`)),
                queryId: id('query', name),
                queryType,
                ...(queryType === 'resolve'
                    ? {
                        resolveMatchKeys: [
                            {
                                authority: 'identifier',
                                field: ref('fieldReference', id('field', `${local}_${resolvedBy}`)),
                                kind: 'resolveMatchKey',
                                matchKeyId: `${namespace}:resolve-key.${local}`,
                                orderKey: 10,
                                schemaVersion: version,
                            },
                        ],
                    }
                    : {}),
                schemaVersion: version,
                selections: fields.map(([field], index) => ({
                    field: ref('fieldReference', id('field', `${local}_${field}`)),
                    kind: 'querySelection',
                    orderKey: (index + 1) * 10,
                    schemaVersion: version,
                    selectionId: id('selection', `${name}_${String(index + 1)}`),
                })),
                sourceEntity: ref('entityReference', id('entity', local)),
                tier: 'q0',
            };
        })),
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
                ownership: 'reference',
                relationId: id('relation', 'reservation_balance_reservation'),
                required: true,
                schemaVersion: version,
                sourceEntity: ref('entityReference', id('entity', 'reservation_balance')),
                targetEntity: ref('entityReference', id('entity', 'reservation')),
            },
        ],
        stateMachines: [],
        storageMappings: holds.map(({ local }) => ({
            entity: ref('entityReference', id('entity', local)),
            kind: 'storageMappingDefinition',
            schemaVersion: version,
            storageClass: 'dedicatedTable',
            storageMappingId: id('storage', local),
        })),
        surfaces: holds.flatMap(({ local, label }) => [
            ['list', 'list', 'list', ['title', 'dataGrid', 'bulkActions']],
            [
                'detail',
                'record',
                'record',
                ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
            ],
            // What a hold still keeps is worked out, never typed.
            ...(local === 'reservation'
                ? [
                    [
                        'form',
                        'record',
                        'form',
                        [
                            'breadcrumb',
                            'titleStatus',
                            'commandBar',
                            'keyFacts',
                            'sections',
                        ],
                    ],
                ]
                : []),
        ].map(([suffix, archetype, surfaceRole, slots]) => ({
            archetype,
            dataSource: ref('queryReference', id('query', `${local}_${surfaceRole === 'list' ? 'list' : 'get'}`)),
            kind: 'surfaceDefinition',
            label: `${label} ${suffix}`,
            module: stock,
            schemaVersion: version,
            slots: slots.map((slot, index) => ({
                content: ref('opaqueSurfaceContentReference', id('capability', 'standard_surface_content')),
                kind: 'surfaceSlot',
                orderKey: (index + 1) * 10,
                schemaVersion: version,
                slot,
                slotId: id('slot', `${local}_${suffix}_${slot.replace(/[A-Z]/gu, (one) => `_${one.toLowerCase()}`)}`),
            })),
            statusRoles: [],
            surfaceId: id('surface', `${local}_${suffix}`),
            surfaceRole,
        }))),
    };
}
/** Stock with its holds: what the product mounts as its stock module. */
export function withStockHolds(definition, namespace) {
    const holds = stockHoldDefinition(namespace);
    return {
        ...definition,
        ...Object.fromEntries(Object.entries(holds).map(([name, rows]) => [
            name,
            [...(definition[name] ?? []), ...rows],
        ])),
    };
}
/**
 * The reads of stock less its holds, each a plain copy of a declared query
 * under the same permission: a read model reads only plain queries.
 */
export function stockHoldQueries(namespace, queries) {
    const query = (name) => `${namespace}:query.${name}`;
    const clone = (source, name) => {
        const found = queries.find((one) => one.queryId === query(source));
        if (!found)
            throw new Error(`Missing query ${source}`);
        return JSON.parse(JSON.stringify(found)
            .replaceAll(query(source), query(name))
            .replaceAll(`selection.${source}_`, `selection.${name}_`)
            .replaceAll(`parameter.${source}_`, `parameter.${name}_`));
    };
    // Only stock at a usable location is available (LOCATIONS), where a
    // location says whether it is.
    const usable = queries.some((one) => one.queryId === query('location_get') &&
        one.selections.some(({ field }) => field.targetId === `${namespace}:field.location_status`));
    return [
        clone('reservation_list', 'workspace_stock_reservations'),
        {
            ...clone('posted_stock_balance_list', 'item_stock_positions'),
            readModel: {
                capability: ref('capabilityReference', STOCK_HOLD_CAPABILITY_ID),
                binding: ITEM_STOCK_BINDING,
                queries: Object.fromEntries(Object.entries({
                    stockReservations: 'workspace_stock_reservations',
                    balances: 'reservation_balance_get',
                    ...(usable ? { locations: 'location_get' } : {}),
                }).map(([key, name]) => [key, ref('queryReference', query(name))])),
                resultFields: {
                    reserved: `${namespace}:metric.reserved`,
                    available: `${namespace}:metric.available`,
                },
            },
        },
    ];
}
