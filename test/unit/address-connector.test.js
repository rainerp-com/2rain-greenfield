"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const node_crypto_1 = require("node:crypto");
const canonical_model_1 = require("@north-star/canonical-model");
const index_js_1 = require("../../packages/customization/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const address_js_1 = require("../../packages/compiler/src/address.js");
const address_provider_js_1 = require("../../packages/postgres-provider/src/address-provider.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
function patch(local) {
    return {
        kind: 'addAddressField',
        schemaVersion: 'v6',
        entity: 'northstar.app:entity.' + local,
        fieldId: 'northstar.app:field.custom_' + local + '_site',
        label: 'Site',
        required: false,
    };
}
(0, node_test_1.test)('Address patches admit the five office types and a tenant type, and refuse receipt and line records', () => {
    for (const local of ['goods_receipt', 'purchase_order_line']) {
        const parsed = (0, index_js_1.parseCustomizationPatch)(patch(local));
        strict_1.default.equal(parsed.status, 'parsed');
        const result = (0, index_js_1.applyCustomizationPatches)(base, [patch(local)]);
        strict_1.default.ok(result.status === 'refused');
        strict_1.default.equal(result.code, 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET');
    }
    for (const local of [
        'party',
        'item',
        'location',
        'sales_order',
        'purchase_order',
        'custom_job',
    ]) {
        const result = (0, index_js_1.applyCustomizationPatches)(base, [
            ...(local === 'custom_job'
                ? [
                    {
                        kind: 'addRecordType',
                        label: 'Job',
                        fields: [{ label: 'Name', type: 'text' }],
                    },
                ]
                : []),
            patch(local),
        ]);
        strict_1.default.ok(result.status === 'applied');
        const compiled = (0, address_js_1.compileAddressBindings)((0, canonical_model_1.normalizeApplicationPackage)(result.authored));
        strict_1.default.ok(compiled && 'payload' in compiled, JSON.stringify(compiled));
        strict_1.default.equal(compiled.payload.bindings[0]?.fieldId, patch(local).fieldId);
    }
});
(0, node_test_1.test)('CI selects the deterministic fake even when Google and the real demo are explicitly requested', async (t) => {
    const prior = process.env.CI;
    const demo = process.env.NORTH_STAR_CONNECTOR_DEMO;
    process.env.CI = 'true';
    process.env.NORTH_STAR_CONNECTOR_DEMO = '1';
    t.after(() => {
        if (prior === undefined)
            delete process.env.CI;
        else
            process.env.CI = prior;
        if (demo === undefined)
            delete process.env.NORTH_STAR_CONNECTOR_DEMO;
        else
            process.env.NORTH_STAR_CONNECTOR_DEMO = demo;
    });
    const transport = t.mock.method(globalThis, 'fetch', () => {
        throw new Error('unexpected network');
    });
    const selection = (0, address_provider_js_1.addressProvider)({
        tenantId: (0, node_crypto_1.randomUUID)(),
        companyId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
        installationId: (0, node_crypto_1.randomUUID)(),
        account: 'test',
    }, 'google', true, true);
    const pin = await selection.geocode('47 Jasper Street');
    strict_1.default.equal(selection.name, 'fake');
    strict_1.default.deepEqual(await selection.geocode('47 Jasper Street'), pin);
    strict_1.default.match(selection.staticMap(pin) ?? '', /Demo Maps/);
    strict_1.default.equal(transport.mock.callCount(), 0);
});
(0, node_test_1.test)('typed text alone satisfies Address presence and a user pin must be finite and in range', () => {
    const value = {
        schemaVersion: 'northstar.address-value/v1',
        text: '123 Avenue',
    };
    strict_1.default.ok(canonical_model_1.AddressInputSchema.safeParse(value).success);
    for (const extra of [
        { text: ' ' },
        { pin: { kind: 'user', latitude: '90.1', longitude: '0' } },
        { pin: { kind: 'google', latitude: '0', longitude: '0' } },
    ])
        strict_1.default.equal(canonical_model_1.AddressInputSchema.safeParse({ ...value, ...extra }).success, false);
});
(0, node_test_1.test)('retiring a logical Address withdraws its binding and map while retaining every scalar for rollback', () => {
    const add = patch('item');
    const surfaceId = 'northstar.app:surface.item_detail';
    const map = {
        kind: 'addMapPlacement',
        schemaVersion: 'v6',
        fieldId: add.fieldId,
        surfaceId,
        placementId: 'northstar.app:placement.custom_site_map',
        sectionId: surfaceId + '/detail/northstar.app:slot.item_detail_sections/details',
    };
    const result = (0, index_js_1.applyCustomizationPatches)(base, [add, map]);
    strict_1.default.ok(result.status === 'applied');
    const definition = (0, canonical_model_1.normalizeApplicationPackage)(result.authored);
    const serving = (0, address_js_1.compileAddressBindings)(definition);
    strict_1.default.ok(serving && 'payload' in serving);
    strict_1.default.deepEqual(serving.payload.placements.map((p) => p.placementId), [map.placementId]);
    const field = definition.fields.find((f) => f.fieldId === add.fieldId);
    const activeStorage = (0, storage_js_1.lowerStorageTargetV1)(definition);
    const retired = {
        ...definition,
        fields: definition.fields.map((f) => f === field ? { ...f, lifecycle: 'retired' } : f),
    };
    const projection = (0, address_js_1.compileAddressBindings)(retired);
    strict_1.default.ok(projection && 'payload' in projection);
    strict_1.default.deepEqual(projection.payload.retiredFieldIds, [add.fieldId]);
    strict_1.default.deepEqual(projection.payload.bindings, []);
    strict_1.default.deepEqual(projection.payload.placements, []);
    const fieldIds = new Set(canonical_model_1.addressComponents.map((component) => (0, canonical_model_1.addressColumnId)(add.fieldId, component)));
    const columns = (storage) => storage.entities
        .find((entity) => entity.entityId === add.entity)
        .columns.filter((column) => fieldIds.has(column.canonicalFieldId));
    strict_1.default.equal(columns(activeStorage).length, fieldIds.size);
    strict_1.default.deepEqual(columns((0, storage_js_1.lowerStorageTargetV1)(retired, activeStorage)), columns(activeStorage));
});
// The loader's Address agreement, one comparator per test. The PostgreSQL
// request-runtime-view suite proves load() applies it to a persisted release.
const binding = {
    schemaVersion: 'v6',
    fieldId: 'northstar.app:field.custom_item_site',
    entityId: 'northstar.app:entity.item',
    contractVersion: 'northstar.address/v1',
    mappingVersion: 'v1',
    recordQueryId: 'northstar.app:query.item_get',
    editOperationIds: ['northstar.app:operation.item_update'],
    suggestQueryId: 'northstar.app:query.item_address_suggest',
    geocodeOperationId: 'northstar.app:operation.item_address_geocode',
    mapQueryId: 'northstar.app:query.item_address_map',
};
const placement = {
    schemaVersion: 'v6',
    placementId: 'northstar.app:placement.custom_item_map',
    fieldId: binding.fieldId,
    surfaceId: 'northstar.app:surface.item_detail',
    sectionId: 'northstar.app:surface.item_detail/detail/sections/details',
};
const consistent = (placements = []) => ({
    linked: true,
    declared: true,
    consumerPayloads: [0, 1, 2].map(() => ({ addressBindings: [binding] })),
    surfaceFloor: placements.length ? 32 : 31,
    connector: () => ({
        kind: 'connectorPayload',
        schemaVersion: 'northstar.connector-payload/v1',
        bindings: [binding],
        placements,
        layouts: [],
    }),
});
(0, node_test_1.test)('the loader serves a consistent Address release with and without a map placement', () => {
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)(consistent()), null);
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)(consistent([placement])), null);
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)({
        linked: false,
        declared: false,
        consumerPayloads: [{}, {}, {}],
        surfaceFloor: 30,
        connector: () => strict_1.default.fail('an undeclared connector was read'),
    }), null);
});
(0, node_test_1.test)('the loader refuses a connector link without its declaration', () => {
    // Nothing else is wrong: no consumer is bound and the floor is below Address.
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)({
        linked: true,
        declared: false,
        consumerPayloads: [{}, {}, {}],
        surfaceFloor: 30,
        connector: () => strict_1.default.fail('an undeclared connector was read'),
    }), 'Address declarations and consumers disagree.', 'a linked but undeclared connector was served');
});
(0, node_test_1.test)('the loader refuses a map placement below the map reader floor', () => {
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)({ ...consistent([placement]), surfaceFloor: 31 }), 'Address bindings or surface floor are invalid.', 'a map placement was served at the Address field floor');
});
(0, node_test_1.test)('the loader refuses a consumer that pins different Address bindings', () => {
    const release = consistent();
    strict_1.default.equal((0, request_runtime_view_service_js_1.addressProjectionRefusal)({
        ...release,
        consumerPayloads: [
            ...release.consumerPayloads.slice(0, 2),
            {
                addressBindings: [
                    { ...binding, mapQueryId: 'northstar.app:query.item_other_map' },
                ],
            },
        ],
    }), 'Address bindings or surface floor are invalid.', 'a consumer with different Address bindings was served');
});
