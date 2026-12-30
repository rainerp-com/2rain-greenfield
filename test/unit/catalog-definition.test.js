"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/domain/src/catalog/index.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const compiler_js_1 = require("../fixtures/g2/catalog/compiler.js");
(0, node_test_1.default)('Catalog definition compiles into every walking-slice projection with lifecycle but no inventory', () => {
    const first = (0, compiler_js_1.compileCatalogFixture)();
    const second = (0, compiler_js_1.compileCatalogFixture)();
    strict_1.default.equal(first.compiled.releaseRoot, second.compiled.releaseRoot);
    strict_1.default.deepEqual(first.compiled.bundle.releaseManifest, second.compiled.bundle.releaseManifest);
    const definition = (0, index_js_2.catalogModuleDefinition)();
    strict_1.default.equal(definition.entities.length, 1);
    strict_1.default.equal(definition.fields.length, 4);
    strict_1.default.equal(definition.queries.length, 4);
    strict_1.default.equal(definition.operations.length, 4);
    strict_1.default.equal(definition.surfaces.length, 3);
    strict_1.default.equal(definition.assertions.length, 1);
    strict_1.default.deepEqual(definition.relations, []);
    strict_1.default.deepEqual(new Set(definition.queries.map((query) => query.queryType)), new Set(['get', 'list', 'search', 'resolve']));
    strict_1.default.deepEqual(definition.queries
        .find((query) => query.queryId === `${index_js_2.CATALOG_IDS.namespace}:query.item_resolve`)
        ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.field.targetId,
    })), [
        { authority: 'identifier', fieldId: index_js_2.CATALOG_IDS.fieldIds.sku },
        { authority: 'advisory', fieldId: index_js_2.CATALOG_IDS.fieldIds.name },
    ]);
    strict_1.default.deepEqual(definition.fields.map((field) => field.fieldId), [
        index_js_2.CATALOG_IDS.fieldIds.sku,
        index_js_2.CATALOG_IDS.fieldIds.name,
        index_js_2.CATALOG_IDS.fieldIds.description,
        index_js_2.CATALOG_IDS.fieldIds.baseUnit,
    ]);
    const baseUnit = definition.fields.find((field) => field.fieldId === index_js_2.CATALOG_IDS.fieldIds.baseUnit);
    strict_1.default.ok(baseUnit, 'Catalog base-unit descriptor is absent');
    strict_1.default.equal(baseUnit.label, 'Base unit');
    strict_1.default.equal(baseUnit.presence, 'required');
    strict_1.default.equal(JSON.stringify(definition.fields).match(/on[-_ ]?hand|quantity|stock/giu), null);
    strict_1.default.equal(definition.operations.some((operation) => /delete|purge|destroy/i.test(`${operation.operationId} ${operation.effect.kind}`)), false);
    strict_1.default.deepEqual(definition.operations.map((operation) => operation.effect.kind).sort(), [
        'archiveRecordEffect',
        'createRecordEffect',
        'restoreRecordEffect',
        'updateRecordEffect',
    ]);
    const familyIds = new Set(first.compiled.bundle.releaseManifest.projections.map((projection) => projection.familyId));
    for (const familyId of [
        index_js_1.PROJECTION_FAMILY_IDS.storageTarget,
        index_js_1.PROJECTION_FAMILY_IDS.storageTransition,
        index_js_1.PROJECTION_FAMILY_IDS.queryCatalog,
        index_js_1.PROJECTION_FAMILY_IDS.operationCatalog,
        index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest,
        index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery,
        index_js_1.PROJECTION_FAMILY_IDS.reporting,
        index_js_1.PROJECTION_FAMILY_IDS.verificationPlan,
    ]) {
        strict_1.default.equal(familyIds.has(familyId), true, familyId);
    }
    const transition = (0, compiler_js_1.projectionPayload)(first.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.ok(transition.elements.length > 0);
    strict_1.default.equal(transition.elements.some((element) => /delete|drop|truncate|destroy/i.test(element.kind)), false);
});
(0, node_test_1.default)('Catalog projections carry one item DTO field identity to query, surface, agent, and read-back', () => {
    const { compiled } = (0, compiler_js_1.compileCatalogFixture)();
    const expectedFields = [
        index_js_2.CATALOG_IDS.fieldIds.sku,
        index_js_2.CATALOG_IDS.fieldIds.name,
        index_js_2.CATALOG_IDS.fieldIds.description,
        index_js_2.CATALOG_IDS.fieldIds.baseUnit,
    ];
    const query = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
    const surfaces = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(query.queries.length, 4);
    strict_1.default.equal(agent.queries.length, 4);
    strict_1.default.equal(agent.operations.length, 4);
    strict_1.default.equal(surfaces.surfaces.length, 3);
    for (const queryDefinition of query.queries) {
        strict_1.default.deepEqual(queryDefinition.selections.map((selection) => selection.fieldId), expectedFields);
        strict_1.default.deepEqual(agent.queries.find((entry) => entry.queryId === queryDefinition.queryId)
            ?.fieldIds, expectedFields);
    }
    for (const surface of surfaces.surfaces) {
        strict_1.default.deepEqual(surface.fieldIds, expectedFields);
    }
    for (const operation of agent.operations) {
        strict_1.default.equal(operation.readBackQueryId, `${index_js_2.CATALOG_IDS.namespace}:query.item_get`);
    }
});
(0, node_test_1.default)('Catalog name resolution primitives are deterministic and never choose a weak advisory name', () => {
    strict_1.default.equal((0, resolve_by_name_js_1.normalizeResolverText)('  STEEL-Bolt__M8 '), 'steel bolt m8');
    strict_1.default.ok((0, resolve_by_name_js_1.resolverTextSimilarity)('Galvanized Boltt', 'Galvanized Bolt') > 0.8);
    const records = [
        dto('00000000-0000-4000-8000-000000000002', 'Galvanized Bolt'),
        dto('00000000-0000-4000-8000-000000000001', 'Galvanized Bolts'),
    ];
    const first = (0, resolve_by_name_js_1.rankResolverCandidates)('Galvanized Boltt', records, [index_js_2.CATALOG_IDS.fieldIds.name], 0.7);
    const second = (0, resolve_by_name_js_1.rankResolverCandidates)('Galvanized Boltt', [...records].reverse(), [index_js_2.CATALOG_IDS.fieldIds.name], 0.7);
    strict_1.default.deepEqual(first, second);
    strict_1.default.equal(first.length, 2);
});
function dto(recordId, name) {
    return {
        archived: false,
        entityId: index_js_2.CATALOG_IDS.entityIds.item,
        recordId,
        revision: 1,
        values: { [index_js_2.CATALOG_IDS.fieldIds.name]: name },
    };
}
(0, node_test_1.default)('SALES-EXTRAS: the product Catalog declares price lists with their prices and customers; the standalone Catalog does not', () => {
    const ns = index_js_2.CATALOG_IDS.namespace;
    const product = (0, index_js_2.catalogModuleDefinition)(ns, {
        sellingPrices: true,
    });
    const standalone = (0, index_js_2.catalogModuleDefinition)();
    const local = (entity) => `${ns}:entity.${entity}`;
    strict_1.default.deepEqual(product.entities
        .map((entity) => entity.entityId)
        .filter((id) => id.includes(':entity.price_list')), [
        local('price_list'),
        local('price_list_entry'),
        local('price_list_assignment'),
    ]);
    strict_1.default.equal(standalone.entities.some((entity) => entity.entityId.includes('price_list')), false);
    const kind = (fieldId) => product.fields.find((field) => field.fieldId === `${ns}:field.${fieldId}`)
        ?.fieldType.kind;
    strict_1.default.deepEqual([
        'price_list_code',
        'price_list_currency',
        'price_list_priority',
        'price_list_status',
        'price_list_entry_item_id',
        'price_list_entry_minimum_quantity',
        'price_list_entry_unit_price',
        'price_list_assignment_party_id',
        'price_list_entry_valid_from',
        'price_list_entry_valid_to',
        'price_list_assignment_valid_from',
        'price_list_assignment_valid_to',
    ].map(kind), [
        'textFieldType',
        'textFieldType',
        'integerFieldType',
        'enumFieldType',
        'textFieldType',
        'exactDecimalFieldType',
        'exactDecimalFieldType',
        'textFieldType',
        'dateFieldType',
        'dateFieldType',
        'dateFieldType',
        'dateFieldType',
    ]);
    // A list's prices and customers are owned by it.
    strict_1.default.deepEqual(product.relations.map((relation) => [
        relation.sourceEntity.targetId,
        relation.targetEntity.targetId,
        relation.ownership,
    ]), [
        [local('price_list_entry'), local('price_list'), 'parentScopedChild'],
        [
            local('price_list_assignment'),
            local('price_list'),
            'parentScopedChild',
        ],
    ]);
    strict_1.default.deepEqual(standalone.relations, []);
});
