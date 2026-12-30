const version = 'v6';
const normalizationProfileVersion = 'northstar.normalization/v6';
export const CATALOG_NAMESPACE = 'northstar.catalog';
const reference = (kind, targetId) => ({
    kind,
    schemaVersion: version,
    targetId,
});
function ids(namespace) {
    return {
        contentCapabilityId: `${namespace}:capability.standard_surface_content`,
        entityIds: {
            item: `${namespace}:entity.item`,
            // Another number or code the item is known by (CATALOG-EXTRAS).
            itemAlias: `${namespace}:entity.item_alias`,
            taxCode: `${namespace}:entity.tax_code`,
            // Price lists (SALES-EXTRAS): a list's prices per item and quantity
            // break, and the customers it is assigned to.
            priceList: `${namespace}:entity.price_list`,
            priceListEntry: `${namespace}:entity.price_list_entry`,
            priceListAssignment: `${namespace}:entity.price_list_assignment`,
        },
        fieldIds: {
            aliasKind: `${namespace}:field.item_alias_kind`,
            aliasValue: `${namespace}:field.item_alias_value`,
            baseUnit: `${namespace}:field.item_base_unit`,
            description: `${namespace}:field.item_description`,
            // Whether the item is kept in stock, and whether its reorder point is
            // its own or the company's percentage of its reorder-up-to level
            // (CATALOG-EXTRAS).
            inventoryPolicy: `${namespace}:field.item_inventory_policy`,
            // LOT-SERIAL-1 (ADR-0016 v2): how the item's stock carries a tracking
            // number -- not at all, per batch (a lot), or per unit (quantity one).
            tracking: `${namespace}:field.item_tracking`,
            // What the planner reads (BOM-6a): calendar days from ordering to
            // receiving, and the party record id a buy is drafted to first.
            leadTimeDays: `${namespace}:field.item_lead_time_days`,
            name: `${namespace}:field.item_name`,
            // Where to keep it and how much (REPLENISHMENT): the reorder point the
            // worklists judge projected stock against, the level a suggestion
            // restores, the location it is usually received into and its standard
            // cost per order currency, which a purchase line starts from.
            preferredLocationId: `${namespace}:field.item_preferred_location_id`,
            preferredSupplierId: `${namespace}:field.item_preferred_supplier_id`,
            // Selling prices in each order currency (owner ruling B).
            priceCad: `${namespace}:field.item_price_cad`,
            priceEur: `${namespace}:field.item_price_eur`,
            priceUsd: `${namespace}:field.item_price_usd`,
            reorderPoint: `${namespace}:field.item_reorder_point`,
            reorderRule: `${namespace}:field.item_reorder_rule`,
            reorderUpTo: `${namespace}:field.item_reorder_up_to`,
            sku: `${namespace}:field.item_sku`,
            standardCostCad: `${namespace}:field.item_standard_cost_cad`,
            standardCostEur: `${namespace}:field.item_standard_cost_eur`,
            standardCostUsd: `${namespace}:field.item_standard_cost_usd`,
            taxCode: `${namespace}:field.tax_code_code`,
            taxName: `${namespace}:field.tax_code_name`,
            taxRatePercent: `${namespace}:field.tax_code_rate_percent`,
            priceListCode: `${namespace}:field.price_list_code`,
            priceListName: `${namespace}:field.price_list_name`,
            priceListCurrency: `${namespace}:field.price_list_currency`,
            priceListPriority: `${namespace}:field.price_list_priority`,
            priceListStatus: `${namespace}:field.price_list_status`,
            entryItemId: `${namespace}:field.price_list_entry_item_id`,
            entryMinimumQuantity: `${namespace}:field.price_list_entry_minimum_quantity`,
            entryUnitPrice: `${namespace}:field.price_list_entry_unit_price`,
            assignmentPartyId: `${namespace}:field.price_list_assignment_party_id`,
        },
        moduleId: `${namespace}:module.catalog`,
        namespace,
        optionIds: {
            aliasAlternateSku: `${namespace}:option.item_alias_kind_alternate_sku`,
            aliasBarcode: `${namespace}:option.item_alias_kind_barcode`,
            aliasMergedSku: `${namespace}:option.item_alias_kind_merged_sku`,
            aliasSupplierCode: `${namespace}:option.item_alias_kind_supplier_code`,
            nonStocked: `${namespace}:option.item_inventory_policy_non_stocked`,
            reorderCompany: `${namespace}:option.item_reorder_rule_company`,
            reorderManual: `${namespace}:option.item_reorder_rule_manual`,
            stocked: `${namespace}:option.item_inventory_policy_stocked`,
            trackingNone: `${namespace}:option.item_tracking_none`,
            trackingBatch: `${namespace}:option.item_tracking_batch`,
            trackingUnit: `${namespace}:option.item_tracking_unit`,
        },
        packageId: `${namespace}:package.catalog`,
        relationIds: {
            aliasItem: `${namespace}:relation.item_alias_item`,
            entryPriceList: `${namespace}:relation.price_list_entry_price_list`,
            assignmentPriceList: `${namespace}:relation.price_list_assignment_price_list`,
        },
    };
}
const { contentCapabilityId, entityIds, fieldIds, moduleId } = ids(CATALOG_NAMESPACE);
/**
 * The complete Catalog module is definition data. Compiler projections and the
 * generic platform press own storage, queries, operations, surfaces, agent
 * discovery, reporting, policy, verification, and runtime execution.
 */
export function catalogModuleDefinition(namespace = CATALOG_NAMESPACE, options = {}) {
    const definitionIds = ids(namespace);
    const { contentCapabilityId, entityIds, fieldIds, moduleId, optionIds, packageId, relationIds, } = definitionIds;
    const prices = options.sellingPrices === true;
    const replenishment = options.replenishment === true;
    const extras = options.catalogExtras === true;
    const planning = options.planning === true;
    if (planning && !(replenishment && extras)) {
        // The planning read selects the reorder levels and rule beside its own
        // fields; without them it would read a narrower item than it names.
        throw new Error('catalog planning fields need the replenishment and extras options');
    }
    const withExtras = (values) => extras ? values : [];
    const priceFields = [
        [fieldIds.priceCad, 'Price (CAD)', 50],
        [fieldIds.priceUsd, 'Price (USD)', 60],
        [fieldIds.priceEur, 'Price (EUR)', 70],
    ];
    // Quantities in the item's base unit, and a cost in each order currency.
    const replenishmentDecimals = [
        [fieldIds.reorderPoint, 'Reorder point', 80],
        [fieldIds.reorderUpTo, 'Reorder up to', 90],
        [fieldIds.standardCostCad, 'Standard cost (CAD)', 110],
        [fieldIds.standardCostUsd, 'Standard cost (USD)', 120],
        [fieldIds.standardCostEur, 'Standard cost (EUR)', 130],
    ];
    const itemFields = [
        fieldIds.sku,
        fieldIds.name,
        fieldIds.description,
        fieldIds.baseUnit,
        ...(prices ? priceFields.map(([fieldId]) => fieldId) : []),
        ...(replenishment
            ? [
                fieldIds.reorderPoint,
                fieldIds.reorderUpTo,
                fieldIds.preferredLocationId,
                fieldIds.standardCostCad,
                fieldIds.standardCostUsd,
                fieldIds.standardCostEur,
            ]
            : []),
        ...withExtras([
            fieldIds.inventoryPolicy,
            fieldIds.reorderRule,
            fieldIds.tracking,
        ]),
    ];
    // Everything the planner needs of an item in one read: its levels, its
    // rule, its lead time and its preferred supplier (BOM-6a). A list of its
    // own, so no current get, list, search or resolve -- and no screen --
    // gains a column. Not a get: the item's one get is what Customize offers
    // as the item's detail read (a booking class refuses two).
    const planningFields = [
        fieldIds.sku,
        fieldIds.name,
        fieldIds.baseUnit,
        fieldIds.inventoryPolicy,
        fieldIds.reorderPoint,
        fieldIds.reorderUpTo,
        fieldIds.reorderRule,
        fieldIds.leadTimeDays,
        fieldIds.preferredSupplierId,
    ];
    const when = (values) => prices ? values : [];
    const taxCodeFields = [
        fieldIds.taxCode,
        fieldIds.taxName,
        fieldIds.taxRatePercent,
    ];
    const aliasFields = [fieldIds.aliasValue, fieldIds.aliasKind];
    const priceListFields = [
        fieldIds.priceListCode,
        fieldIds.priceListName,
        fieldIds.priceListCurrency,
        fieldIds.priceListPriority,
        fieldIds.priceListStatus,
    ];
    const effectiveDates = (local, entity) => ['from', 'to'].map((end, i) => ({
        fieldId: `${namespace}:field.${local}_valid_${end}`,
        ...decimalField(entity, `${namespace}:field.${local}_valid_${end}`, `Valid ${end}`, 40 + 10 * i),
        fieldType: {
            kind: 'dateFieldType',
            schemaVersion: version,
            calendar: 'iso8601',
            timezoneSemantics: 'calendarDate',
        },
    }));
    const entryDates = effectiveDates('price_list_entry', entityIds.priceListEntry);
    const assignmentDates = effectiveDates('price_list_assignment', entityIds.priceListAssignment);
    const entryFields = [
        ...entryDates.map((f) => f.fieldId),
        fieldIds.entryItemId,
        fieldIds.entryMinimumQuantity,
        fieldIds.entryUnitPrice,
    ];
    const assignmentFields = [
        fieldIds.assignmentPartyId,
        ...assignmentDates.map((f) => f.fieldId),
    ];
    // Price lists (SALES-EXTRAS), each with its prices and its customers.
    // INTEGRATION: 40-60, after CATALOG-EXTRAS' item alias at 30.
    const priceListEntities = [
        ['price_list', 'Price list', entityIds.priceList, 40],
        ['price_list_entry', 'Price list price', entityIds.priceListEntry, 50],
        [
            'price_list_assignment',
            'Price list customer',
            entityIds.priceListAssignment,
            60,
        ],
    ];
    return {
        assertions: [
            conformanceAssertion(definitionIds, 'item', `${namespace}:query.item_get`),
            ...when([
                conformanceAssertion(definitionIds, 'tax_code', `${namespace}:query.tax_code_get`),
                ...priceListEntities.map(([local]) => conformanceAssertion(definitionIds, local, `${namespace}:query.${local}_get`)),
            ]),
            ...withExtras([
                conformanceAssertion(definitionIds, 'item_alias', `${namespace}:query.item_alias_get`),
            ]),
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
            entity(definitionIds, 'item', 'Item', entityIds.item, 10),
            ...when([
                entity(definitionIds, 'tax_code', 'Tax code', entityIds.taxCode, 20),
                ...priceListEntities.map(([local, label, entityId, orderKey]) => entity(definitionIds, local, label, entityId, orderKey)),
            ]),
            ...withExtras([
                entity(definitionIds, 'item_alias', 'Item alias', entityIds.itemAlias, 30),
            ]),
        ],
        fields: [
            textField({
                businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
                entityId: entityIds.item,
                fieldId: fieldIds.sku,
                label: 'SKU',
                maximumLength: 40,
                orderKey: 10,
                presence: 'required',
                searchable: true,
            }),
            textField({
                entityId: entityIds.item,
                fieldId: fieldIds.name,
                label: 'Item name',
                maximumLength: 240,
                orderKey: 20,
                presence: 'required',
                searchable: true,
            }),
            textField({
                classification: 'internal',
                entityId: entityIds.item,
                fieldId: fieldIds.description,
                label: 'Description',
                maximumLength: 500,
                orderKey: 30,
                presence: 'optional',
                searchable: true,
            }),
            textField({
                entityId: entityIds.item,
                fieldId: fieldIds.baseUnit,
                label: 'Base unit',
                maximumLength: 32,
                orderKey: 40,
                presence: 'required',
                searchable: false,
            }),
            ...(prices
                ? priceFields.map(([fieldId, label, orderKey]) => decimalField(entityIds.item, fieldId, label, orderKey))
                : []),
            ...(replenishment
                ? [
                    ...replenishmentDecimals.map(([fieldId, label, orderKey]) => decimalField(entityIds.item, fieldId, label, orderKey)),
                    // A location's record id, chosen on the item form from the
                    // location list and shown by its name on the item page.
                    textField({
                        entityId: entityIds.item,
                        fieldId: fieldIds.preferredLocationId,
                        label: 'Preferred location',
                        maximumLength: 80,
                        orderKey: 100,
                        presence: 'optional',
                        searchable: false,
                    }),
                ]
                : []),
            ...(planning
                ? [
                    // Whole calendar days; unset is unstated (the planner orders by
                    // the due date itself and says so), never zero.
                    {
                        ...decimalField(entityIds.item, fieldIds.leadTimeDays, 'Lead time (days)', 160),
                        fieldType: {
                            kind: 'integerFieldType',
                            representation: 'canonicalString',
                            schemaVersion: version,
                        },
                    },
                    // A party's record id, as the preferred location holds a
                    // location's, declared a party reference for the assistant
                    // (record-references.ts): the planner drafts a buy to it first, else to the
                    // last supplier.
                    textField({
                        entityId: entityIds.item,
                        fieldId: fieldIds.preferredSupplierId,
                        label: 'Preferred supplier',
                        maximumLength: 80,
                        orderKey: 170,
                        presence: 'optional',
                        searchable: false,
                    }),
                ]
                : []),
            ...withExtras([
                // A non-stocked item is bought or sold as needed, never kept: the
                // stock Lists never judge it short or due. Unset reads as stocked.
                enumField(entityIds.item, fieldIds.inventoryPolicy, 'Inventory policy', 140, [
                    [optionIds.stocked, 'Stocked'],
                    [optionIds.nonStocked, 'Non-stocked'],
                ], optionIds.stocked),
                // LOT-SERIAL-1: the posting kernel reads this under the item lock and
                // requires (batch, unit) or refuses (none) a tracking number on every
                // movement of the item. Unset reads as not tracked.
                enumField(entityIds.item, fieldIds.tracking, 'Tracking', 175, [
                    [optionIds.trackingNone, 'Not tracked'],
                    [optionIds.trackingBatch, 'By batch'],
                    [optionIds.trackingUnit, 'By unit'],
                ], optionIds.trackingNone),
                // Manual keeps the item's own reorder point; the company rule takes
                // the company's percentage of its reorder-up-to level instead, worked
                // out whenever a List is read in that company -- nothing is rewritten.
                enumField(entityIds.item, fieldIds.reorderRule, 'Reorder rule', 150, [
                    [optionIds.reorderManual, 'Manual'],
                    [optionIds.reorderCompany, 'Company rule'],
                ], optionIds.reorderManual),
                // Unique across the business, as a SKU is: a scan or a search that
                // names it finds one item.
                textField({
                    businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
                    entityId: entityIds.itemAlias,
                    fieldId: fieldIds.aliasValue,
                    label: 'Alias',
                    maximumLength: 80,
                    orderKey: 10,
                    presence: 'required',
                    searchable: true,
                }),
                enumField(entityIds.itemAlias, fieldIds.aliasKind, 'Kind', 20, [
                    [optionIds.aliasAlternateSku, 'Alternate SKU'],
                    [optionIds.aliasBarcode, 'Barcode'],
                    [optionIds.aliasSupplierCode, 'Supplier code'],
                    // The SKU of a duplicate merged into this item.
                    [optionIds.aliasMergedSku, 'Merged SKU'],
                ]),
            ]),
            // A tax code's rate; a line or charge freezes it when choosing the code.
            ...when([
                textField({
                    businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
                    entityId: entityIds.taxCode,
                    fieldId: fieldIds.taxCode,
                    label: 'Tax code',
                    maximumLength: 20,
                    orderKey: 10,
                    presence: 'required',
                    searchable: true,
                }),
                textField({
                    entityId: entityIds.taxCode,
                    fieldId: fieldIds.taxName,
                    label: 'Name',
                    maximumLength: 120,
                    orderKey: 20,
                    presence: 'required',
                    searchable: true,
                }),
                {
                    ...decimalField(entityIds.taxCode, fieldIds.taxRatePercent, 'Rate %', 30),
                    requiresAssistantConfirmation: true,
                    defaultSemantics: 'none',
                    presence: 'required',
                },
                // A price list (SALES-EXTRAS): its code and name, the one currency
                // its prices are in, its rank among a customer's lists (highest
                // first) and whether it prices anything at all.
                textField({
                    businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
                    entityId: entityIds.priceList,
                    fieldId: fieldIds.priceListCode,
                    label: 'Price list code',
                    maximumLength: 20,
                    orderKey: 10,
                    presence: 'required',
                    searchable: true,
                }),
                textField({
                    entityId: entityIds.priceList,
                    fieldId: fieldIds.priceListName,
                    label: 'Name',
                    maximumLength: 120,
                    orderKey: 20,
                    presence: 'required',
                    searchable: true,
                }),
                ...entryDates,
                ...assignmentDates,
                {
                    ...textField({
                        entityId: entityIds.priceList,
                        fieldId: fieldIds.priceListCurrency,
                        label: 'Currency',
                        maximumLength: 3,
                        orderKey: 30,
                        presence: 'required',
                        searchable: true,
                    }),
                    collation: 'binary',
                },
                {
                    ...decimalField(entityIds.priceList, fieldIds.priceListPriority, 'Priority', 40),
                    defaultSemantics: 'none',
                    fieldType: {
                        kind: 'integerFieldType',
                        representation: 'canonicalString',
                        schemaVersion: version,
                    },
                    presence: 'required',
                },
                requiredEnumField(definitionIds, entityIds.priceList, fieldIds.priceListStatus, 'Status', 50, [
                    ['price_list_status_active', 'Active'],
                    ['price_list_status_inactive', 'Inactive'],
                ]),
                // One price of an item, from a minimum quantity up (a quantity
                // break); the item is the record a sales line chooses.
                textField({
                    entityId: entityIds.priceListEntry,
                    fieldId: fieldIds.entryItemId,
                    label: 'Item',
                    maximumLength: 80,
                    orderKey: 10,
                    presence: 'required',
                    searchable: true,
                }),
                {
                    ...decimalField(entityIds.priceListEntry, fieldIds.entryMinimumQuantity, 'Minimum quantity', 20),
                    defaultSemantics: 'none',
                    presence: 'required',
                },
                {
                    ...decimalField(entityIds.priceListEntry, fieldIds.entryUnitPrice, 'Unit price', 30),
                    defaultSemantics: 'none',
                    presence: 'required',
                },
                // A customer the list prices for.
                textField({
                    entityId: entityIds.priceListAssignment,
                    fieldId: fieldIds.assignmentPartyId,
                    label: 'Customer',
                    maximumLength: 80,
                    orderKey: 10,
                    presence: 'required',
                    searchable: true,
                }),
            ]),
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
                label: 'Catalog',
                moduleId,
                orderKey: 10,
                ownerPackageId: packageId,
                schemaVersion: version,
            },
        ],
        normalizationProfileVersion,
        operations: [
            ...entityOperations(definitionIds, 'item', entityIds.item),
            ...when(entityOperations(definitionIds, 'tax_code', entityIds.taxCode)),
            ...withExtras(entityOperations(definitionIds, 'item_alias', entityIds.itemAlias)),
            ...when(priceListEntities.flatMap(([local, , entityId]) => entityOperations(definitionIds, local, entityId))),
        ],
        package: {
            kind: 'packageDefinition',
            namespace,
            packageId,
            provenance: 'firstParty',
            schemaVersion: version,
            version: '1.0.0',
        },
        permissions: [
            ...entityPermissions(definitionIds, 'item', entityIds.item),
            ...when(entityPermissions(definitionIds, 'tax_code', entityIds.taxCode)),
            ...withExtras(entityPermissions(definitionIds, 'item_alias', entityIds.itemAlias)),
            ...when(priceListEntities.flatMap(([local, , entityId]) => entityPermissions(definitionIds, local, entityId))),
        ],
        queries: [
            ...entityQueries(definitionIds, 'item', entityIds.item, itemFields, [
                {
                    authority: 'identifier',
                    fieldId: fieldIds.sku,
                    localId: 'sku',
                },
                { authority: 'advisory', fieldId: fieldIds.name, localId: 'name' },
            ]),
            ...(planning
                ? [planningQuery(definitionIds, entityIds.item, planningFields)]
                : []),
            ...when(entityQueries(definitionIds, 'tax_code', entityIds.taxCode, taxCodeFields, [
                {
                    authority: 'identifier',
                    fieldId: fieldIds.taxCode,
                    localId: 'code',
                },
            ])),
            ...withExtras(entityQueries(definitionIds, 'item_alias', entityIds.itemAlias, aliasFields, [
                {
                    authority: 'identifier',
                    fieldId: fieldIds.aliasValue,
                    localId: 'value',
                },
            ])),
            ...when([
                ...entityQueries(definitionIds, 'price_list', entityIds.priceList, priceListFields, [
                    {
                        authority: 'identifier',
                        fieldId: fieldIds.priceListCode,
                        localId: 'code',
                    },
                    {
                        authority: 'advisory',
                        fieldId: fieldIds.priceListName,
                        localId: 'name',
                    },
                ]),
                ...entityQueries(definitionIds, 'price_list_entry', entityIds.priceListEntry, entryFields, [
                    {
                        authority: 'advisory',
                        fieldId: fieldIds.entryItemId,
                        localId: 'item',
                    },
                ]),
                ...entityQueries(definitionIds, 'price_list_assignment', entityIds.priceListAssignment, assignmentFields, [
                    {
                        authority: 'advisory',
                        fieldId: fieldIds.assignmentPartyId,
                        localId: 'party',
                    },
                ]),
            ]),
        ],
        // An alias belongs to its item. `restrict`: an item is archived only once
        // it names no active alias, so an alias never leads to an archived item,
        // and no alias is added to an archived one.
        relations: [
            ...withExtras([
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
                    relationId: relationIds.aliasItem,
                    required: true,
                    schemaVersion: version,
                    sourceEntity: reference('entityReference', entityIds.itemAlias),
                    targetEntity: reference('entityReference', entityIds.item),
                },
            ]),
            ...when([
                ownedRelation(definitionIds.relationIds.entryPriceList, entityIds.priceListEntry, entityIds.priceList, 10),
                ownedRelation(definitionIds.relationIds.assignmentPriceList, entityIds.priceListAssignment, entityIds.priceList, 20),
            ]),
        ],
        schemaVersion: version,
        stateMachines: [],
        storageMappings: [
            storageMapping(definitionIds, 'item', entityIds.item),
            ...when([storageMapping(definitionIds, 'tax_code', entityIds.taxCode)]),
            ...withExtras([
                storageMapping(definitionIds, 'item_alias', entityIds.itemAlias),
            ]),
            ...when(priceListEntities.map(([local, , entityId]) => storageMapping(definitionIds, local, entityId))),
        ],
        surfaces: [
            ...entitySurfaces(definitionIds, 'item', 'Item'),
            ...when(entitySurfaces(definitionIds, 'tax_code', 'Tax code')),
            ...withExtras(entitySurfaces(definitionIds, 'item_alias', 'Item alias')),
            ...when(priceListEntities.flatMap(([local, label]) => entitySurfaces(definitionIds, local, label))),
        ],
    };
}
export const CATALOG_IDS = Object.freeze({
    contentCapabilityId,
    entityIds,
    fieldIds,
    moduleId,
    namespace: CATALOG_NAMESPACE,
});
/**
 * An enumeration of the item's, or its alias's. With a default option it is
 * optional and an unset value is stored as that option; without one it is
 * required.
 */
function enumField(entityId, fieldId, label, orderKey, options, defaultOptionId) {
    return {
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: defaultOptionId ? 'declaredDefault' : 'none',
        ...(defaultOptionId
            ? {
                defaultValue: {
                    kind: 'textValue',
                    schemaVersion: version,
                    value: defaultOptionId,
                },
            }
            : {}),
        entity: reference('entityReference', entityId),
        fieldId,
        fieldType: {
            kind: 'enumFieldType',
            options: options.map(([optionId, optionLabel], index) => ({
                kind: 'enumOption',
                label: optionLabel,
                optionId,
                orderKey: (index + 1) * 10,
                schemaVersion: version,
            })),
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label,
        orderKey,
        presence: defaultOptionId ? 'optional' : 'required',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    };
}
function entity(ids, local, label, entityId, orderKey) {
    return {
        entityId,
        kind: 'entityDefinition',
        label,
        module: reference('moduleReference', ids.moduleId),
        orderKey,
        schemaVersion: version,
        storage: reference('storageMappingReference', `${ids.namespace}:storage.${local}`),
    };
}
/** An optional exact decimal, such as a price. */
function decimalField(entityId, fieldId, label, orderKey) {
    return {
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: reference('entityReference', entityId),
        fieldId,
        fieldType: {
            kind: 'exactDecimalFieldType',
            precision: 38,
            representation: 'canonicalString',
            scale: 18,
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label,
        orderKey,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    };
}
/** A required enumeration, such as a price list's currency or status. */
function requiredEnumField(ids, entityId, fieldId, label, orderKey, options) {
    return {
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'none',
        entity: reference('entityReference', entityId),
        fieldId,
        fieldType: {
            kind: 'enumFieldType',
            options: options.map(([local, optionLabel], index) => ({
                kind: 'enumOption',
                label: optionLabel,
                optionId: `${ids.namespace}:option.${local}`,
                orderKey: (index + 1) * 10,
                schemaVersion: version,
            })),
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label,
        orderKey,
        presence: 'required',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    };
}
/** A child owned by its parent record, such as a price list's prices. */
function ownedRelation(relationId, sourceEntityId, targetEntityId, orderKey) {
    return {
        archiveBehavior: 'restrict',
        cardinality: 'manyToOne',
        foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: version,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey,
        ownership: 'parentScopedChild',
        relationId,
        required: true,
        schemaVersion: version,
        sourceEntity: reference('entityReference', sourceEntityId),
        targetEntity: reference('entityReference', targetEntityId),
    };
}
function textField(input) {
    return {
        ...(input.businessKey ? { businessKey: input.businessKey } : {}),
        classification: input.classification ?? 'internal',
        collation: 'unicodeCaseInsensitive',
        defaultSemantics: input.presence === 'optional' ? 'nullable' : 'none',
        entity: reference('entityReference', input.entityId),
        fieldId: input.fieldId,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: input.maximumLength,
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label: input.label,
        orderKey: input.orderKey,
        presence: input.presence,
        reportable: true,
        schemaVersion: version,
        searchable: input.searchable,
    };
}
function entityQueries(ids, local, entityId, selectedFieldIds, resolveKeys) {
    return ['get', 'list', 'search', 'resolve'].map((queryType) => ({
        kind: 'queryDefinition',
        maximumResultCount: queryType === 'get' ? 1 : 100,
        module: reference('moduleReference', ids.moduleId),
        permission: reference('permissionReference', `${ids.namespace}:permission.${local}_read`),
        queryId: `${ids.namespace}:query.${local}_${queryType}`,
        queryType,
        ...(queryType === 'resolve'
            ? {
                resolveMatchKeys: resolveKeys.map((key, index) => ({
                    authority: key.authority,
                    field: reference('fieldReference', key.fieldId),
                    kind: 'resolveMatchKey',
                    matchKeyId: `${ids.namespace}:resolve-key.${local}_${key.localId}`,
                    orderKey: (index + 1) * 10,
                    schemaVersion: version,
                })),
            }
            : {}),
        schemaVersion: version,
        selections: selectedFieldIds.map((fieldId, index) => ({
            field: reference('fieldReference', fieldId),
            kind: 'querySelection',
            orderKey: (index + 1) * 10,
            schemaVersion: version,
            selectionId: `${ids.namespace}:selection.${local}_${queryType}_${String(index + 1)}`,
        })),
        sourceEntity: reference('entityReference', entityId),
        tier: 'q0',
    }));
}
/** The item's planning read (BOM-6a): items, with the planner's fields. */
function planningQuery(ids, entityId, selectedFieldIds) {
    return {
        kind: 'queryDefinition',
        maximumResultCount: 100,
        module: reference('moduleReference', ids.moduleId),
        permission: reference('permissionReference', `${ids.namespace}:permission.item_read`),
        queryId: `${ids.namespace}:query.item_planning_list`,
        queryType: 'list',
        schemaVersion: version,
        selections: selectedFieldIds.map((fieldId, index) => ({
            field: reference('fieldReference', fieldId),
            kind: 'querySelection',
            orderKey: (index + 1) * 10,
            schemaVersion: version,
            selectionId: `${ids.namespace}:selection.item_planning_list_${String(index + 1)}`,
        })),
        sourceEntity: reference('entityReference', entityId),
        tier: 'q0',
    };
}
function entityOperations(ids, local, entityId) {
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
        module: reference('moduleReference', ids.moduleId),
        operationId: `${ids.namespace}:operation.${local}_${action}`,
        permission: reference('permissionReference', `${ids.namespace}:permission.${local}_${action}`),
        readBack: reference('queryReference', `${ids.namespace}:query.${local}_get`),
        schemaVersion: version,
        tier: 'o0',
    }));
}
function entityPermissions(ids, local, entityId) {
    return ['create', 'read', 'update', 'archive', 'restore'].map((action) => ({
        action,
        kind: 'permissionDefinition',
        label: `${local} ${action}`,
        permissionId: `${ids.namespace}:permission.${local}_${action}`,
        resource: reference('entityReference', entityId),
        schemaVersion: version,
    }));
}
function entitySurfaces(ids, local, label) {
    return [
        ['list', 'list', ['title', 'dataGrid', 'bulkActions'], 'list'],
        [
            'detail',
            'record',
            ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
            'record',
        ],
        [
            'form',
            'record',
            ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
            'form',
        ],
    ].map(([suffix, archetype, slots, surfaceRole]) => ({
        archetype,
        dataSource: reference('queryReference', `${ids.namespace}:query.${local}_${surfaceRole === 'list' ? 'list' : 'get'}`),
        kind: 'surfaceDefinition',
        label: `${label} ${suffix}`,
        module: reference('moduleReference', ids.moduleId),
        schemaVersion: version,
        slots: slots.map((slot, index) => ({
            content: reference('opaqueSurfaceContentReference', ids.contentCapabilityId),
            kind: 'surfaceSlot',
            orderKey: (index + 1) * 10,
            schemaVersion: version,
            slot,
            slotId: `${ids.namespace}:slot.${local}_${suffix}_${slot.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`)}`,
        })),
        statusRoles: [],
        surfaceId: `${ids.namespace}:surface.${local}_${suffix}`,
        surfaceRole,
    }));
}
function storageMapping(ids, local, entityId) {
    return {
        entity: reference('entityReference', entityId),
        kind: 'storageMappingDefinition',
        schemaVersion: version,
        storageClass: 'dedicatedTable',
        storageMappingId: `${ids.namespace}:storage.${local}`,
    };
}
function conformanceAssertion(ids, local, queryId) {
    return {
        assertionId: `${ids.namespace}:assertion.${local}_walking_slice`,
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
