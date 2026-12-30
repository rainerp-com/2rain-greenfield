"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const first_party_chain_js_1 = require("../../packages/domain/src/app/first-party-chain.js");
const definition_js_1 = require("../../packages/domain/src/location/definition.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_3 = require("../../packages/compiler/src/index.js");
const index_js_4 = require("../../packages/domain/src/location/index.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const compiler_js_1 = require("../fixtures/g2/location/compiler.js");
(0, node_test_1.default)('Location definition compiles into every walking-slice projection with lifecycle but no inventory', () => {
    const first = (0, compiler_js_1.compileLocationFixture)();
    const second = (0, compiler_js_1.compileLocationFixture)();
    strict_1.default.equal(first.compiled.releaseRoot, second.compiled.releaseRoot);
    strict_1.default.deepEqual(first.compiled.bundle.releaseManifest, second.compiled.bundle.releaseManifest);
    const definition = (0, index_js_4.locationModuleDefinition)();
    strict_1.default.equal(definition.entities.length, 1);
    strict_1.default.equal(definition.fields.length, 3);
    strict_1.default.equal(definition.queries.length, 4);
    strict_1.default.equal(definition.operations.length, 4);
    strict_1.default.equal(definition.surfaces.length, 3);
    strict_1.default.equal(definition.assertions.length, 1);
    strict_1.default.deepEqual(definition.relations, []);
    strict_1.default.deepEqual(new Set(definition.queries.map((query) => query.queryType)), new Set(['get', 'list', 'search', 'resolve']));
    strict_1.default.deepEqual(definition.queries
        .find((query) => query.queryId === `${index_js_4.LOCATION_IDS.namespace}:query.location_resolve`)
        ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.field.targetId,
    })), [
        { authority: 'identifier', fieldId: index_js_4.LOCATION_IDS.fieldIds.code },
        { authority: 'advisory', fieldId: index_js_4.LOCATION_IDS.fieldIds.name },
    ]);
    strict_1.default.deepEqual(definition.fields.map((field) => field.fieldId), [
        index_js_4.LOCATION_IDS.fieldIds.code,
        index_js_4.LOCATION_IDS.fieldIds.name,
        index_js_4.LOCATION_IDS.fieldIds.locationType,
    ]);
    const locationType = definition.fields.find((field) => field.fieldId === index_js_4.LOCATION_IDS.fieldIds.locationType);
    strict_1.default.ok(locationType, 'Location type descriptor is absent');
    strict_1.default.equal(locationType.label, 'Location type');
    strict_1.default.equal(locationType.presence, 'required');
    strict_1.default.equal(locationType.fieldType.kind, 'enumFieldType');
    // `schemaVersion` is derived from the definition under test, not written by
    // hand: node-version purity means every node in this package carries the
    // package's own version, so the fact under test is that these options are
    // NODES OF THIS PACKAGE -- which a literal states only by coincidence.
    strict_1.default.deepEqual(locationType.fieldType.options, [
        {
            kind: 'enumOption',
            label: 'Warehouse',
            optionId: `${index_js_4.LOCATION_IDS.namespace}:option.warehouse`,
            orderKey: 10,
            schemaVersion: definition.languageVersion,
        },
        {
            kind: 'enumOption',
            label: 'Store',
            optionId: `${index_js_4.LOCATION_IDS.namespace}:option.store`,
            orderKey: 20,
            schemaVersion: definition.languageVersion,
        },
    ]);
    strict_1.default.deepEqual(definition.capabilityRequirements, [
        {
            capabilityId: index_js_4.LOCATION_IDS.contentCapabilityId,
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
            schemaVersion: definition.languageVersion,
            supportStatus: 'supported',
        },
    ]);
    strict_1.default.doesNotMatch(JSON.stringify(definition), /hierarch|parent[_ -]?location|location[_ -]?tree/i);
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
        index_js_3.PROJECTION_FAMILY_IDS.storageTarget,
        index_js_3.PROJECTION_FAMILY_IDS.storageTransition,
        index_js_3.PROJECTION_FAMILY_IDS.queryCatalog,
        index_js_3.PROJECTION_FAMILY_IDS.operationCatalog,
        index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest,
        index_js_3.PROJECTION_FAMILY_IDS.agentDiscovery,
        index_js_3.PROJECTION_FAMILY_IDS.reporting,
        index_js_3.PROJECTION_FAMILY_IDS.verificationPlan,
    ]) {
        strict_1.default.equal(familyIds.has(familyId), true, familyId);
    }
    const transition = (0, compiler_js_1.projectionPayload)(first.compiled, index_js_3.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.ok(transition.elements.length > 0);
    strict_1.default.equal(transition.elements.some((element) => /delete|drop|truncate|destroy/i.test(element.kind)), false);
});
(0, node_test_1.default)('Location projections carry one location DTO field identity to query, surface, agent, and read-back', () => {
    const { compiled } = (0, compiler_js_1.compileLocationFixture)();
    const expectedFields = [
        index_js_4.LOCATION_IDS.fieldIds.code,
        index_js_4.LOCATION_IDS.fieldIds.name,
        index_js_4.LOCATION_IDS.fieldIds.locationType,
    ];
    const query = (0, compiler_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog);
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.agentDiscovery);
    const surfaces = (0, compiler_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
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
        strict_1.default.equal(operation.readBackQueryId, `${index_js_4.LOCATION_IDS.namespace}:query.location_get`);
    }
});
(0, node_test_1.default)('Location name resolution primitives are deterministic and never choose a weak advisory name', () => {
    strict_1.default.equal((0, resolve_by_name_js_1.normalizeResolverText)('  NORTH-Dock__01 '), 'north dock 01');
    strict_1.default.ok((0, resolve_by_name_js_1.resolverTextSimilarity)('North Warehous', 'North Warehouse') > 0.8);
    const records = [
        dto('00000000-0000-4000-8000-000000000002', 'North Warehouse'),
        dto('00000000-0000-4000-8000-000000000001', 'North Warehouses'),
    ];
    const first = (0, resolve_by_name_js_1.rankResolverCandidates)('North Warehous', records, [index_js_4.LOCATION_IDS.fieldIds.name], 0.7);
    const second = (0, resolve_by_name_js_1.rankResolverCandidates)('North Warehous', [...records].reverse(), [index_js_4.LOCATION_IDS.fieldIds.name], 0.7);
    strict_1.default.deepEqual(first, second);
    strict_1.default.equal(first.length, 2);
});
function dto(recordId, name) {
    return {
        archived: false,
        entityId: index_js_4.LOCATION_IDS.entityIds.location,
        recordId,
        revision: 1,
        values: { [index_js_4.LOCATION_IDS.fieldIds.name]: name },
    };
}
(0, node_test_1.default)('LOCATIONS: the product mounts Location with an inventory status, the reason and time it changed and the widened types; the harness keeps its Location', () => {
    const ns = index_js_4.LOCATION_IDS.namespace;
    const plain = (0, index_js_4.locationModuleDefinition)();
    const product = (0, index_js_4.locationModuleDefinition)(ns, {
        inventoryStatus: true,
    });
    const type = (definition) => definition.fields
        .find((value) => value.fieldId === index_js_4.LOCATION_IDS.fieldIds.locationType)
        .fieldType.options.map((option) => option.optionId);
    // The harness compiles the Location it always has.
    strict_1.default.deepEqual(plain.fields.map((value) => value.fieldId), [
        index_js_4.LOCATION_IDS.fieldIds.code,
        index_js_4.LOCATION_IDS.fieldIds.name,
        index_js_4.LOCATION_IDS.fieldIds.locationType,
    ]);
    strict_1.default.deepEqual(type(plain), [
        `${ns}:option.warehouse`,
        `${ns}:option.store`,
    ]);
    // The product adds three fields and appends seven types.
    strict_1.default.deepEqual(product.fields.map((value) => value.fieldId), [
        index_js_4.LOCATION_IDS.fieldIds.code,
        index_js_4.LOCATION_IDS.fieldIds.name,
        index_js_4.LOCATION_IDS.fieldIds.locationType,
        index_js_4.LOCATION_IDS.fieldIds.status,
        index_js_4.LOCATION_IDS.fieldIds.statusReason,
        index_js_4.LOCATION_IDS.fieldIds.statusChangedAt,
    ]);
    strict_1.default.deepEqual(type(product), [
        'warehouse',
        'store',
        'location_type_storage',
        'location_type_receiving',
        'location_type_shipping',
        'location_type_quarantine',
        'location_type_in_transit',
        'location_type_scrap',
        'location_type_yard',
    ].map((local) => `${ns}:option.${local}`));
    const status = product.fields.find((value) => value.fieldId === index_js_4.LOCATION_IDS.fieldIds.status);
    strict_1.default.equal(status.presence, 'optional');
    strict_1.default.equal(status.defaultSemantics, 'declaredDefault');
    strict_1.default.equal(status.defaultValue?.value, index_js_4.LOCATION_IDS.statusOptionIds.usable);
    strict_1.default.deepEqual(status.fieldType.options.map((option) => option.optionId), Object.values({
        usable: index_js_4.LOCATION_IDS.statusOptionIds.usable,
        quarantine: index_js_4.LOCATION_IDS.statusOptionIds.quarantine,
        damaged: index_js_4.LOCATION_IDS.statusOptionIds.damaged,
        inTransit: index_js_4.LOCATION_IDS.statusOptionIds.inTransit,
        returnPending: index_js_4.LOCATION_IDS.statusOptionIds.returnPending,
    }));
    // Every query reads them; all three are optional, so a create need not
    // state them.
    for (const query of product.queries)
        strict_1.default.equal(query.selections.length, 6, query.queryId);
    for (const fieldId of [
        index_js_4.LOCATION_IDS.fieldIds.status,
        index_js_4.LOCATION_IDS.fieldIds.statusReason,
        index_js_4.LOCATION_IDS.fieldIds.statusChangedAt,
    ])
        strict_1.default.equal(product.fields.find((value) => value.fieldId === fieldId).presence, 'optional');
});
(0, node_test_1.default)('LOCATIONS slice 2: the product mounts Location with an optional parent location, chosen at creation; the harness has no relation', () => {
    const ns = index_js_4.LOCATION_IDS.namespace;
    const plain = (0, index_js_4.locationModuleDefinition)();
    const product = (0, index_js_4.locationModuleDefinition)(ns, {
        hierarchy: true,
        inventoryStatus: true,
    });
    strict_1.default.deepEqual(plain.relations, []);
    strict_1.default.deepEqual(product.relations.map((relation) => [
        relation.relationId,
        relation.sourceEntity.targetId,
        relation.targetEntity.targetId,
        relation.required,
        relation.ownership,
        relation.archiveBehavior,
    ]), [
        [
            `${ns}:relation.location_parent`,
            index_js_4.LOCATION_IDS.entityIds.location,
            index_js_4.LOCATION_IDS.entityIds.location,
            // A top-level warehouse names none.
            false,
            'reference',
            // A location holding others cannot be archived first.
            'restrict',
        ],
    ]);
});
(0, node_test_1.default)('PKG-CHAIN-1 regenerates the released app byte for byte and preserves owner extensions', () => {
    const file = (0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8');
    const prior = JSON.parse(file);
    const built = (0, builder_js_1.composedApplicationDefinition)();
    strict_1.default.equal(JSON.stringify(built) + '\n' === file, true, 'composed authored bytes changed');
    strict_1.default.deepEqual((0, index_js_2.customizationTargets)(built), (0, index_js_2.customizationTargets)(prior));
    const extend = (base) => (0, index_js_2.applyCustomizationPatches)(base, [
        {
            kind: 'addField',
            entity: 'northstar.app:entity.location',
            field: { label: 'Receiving note', type: 'text' },
        },
    ]);
    const current = extend(built);
    strict_1.default.equal(current.status, 'applied');
    strict_1.default.deepEqual(current, extend(prior));
    // The two extensions above run the same Customize code. Pin the original
    // Location in isolation, so an unrelated application change can never move
    // this comparison. All three values come from the old generators at 9d51dad6e.
    const digest = (value) => (0, node_crypto_1.createHash)('sha256').update((0, index_js_1.canonicalize)(value)).digest('hex');
    strict_1.default.equal(digest((0, index_js_4.locationModuleDefinition)()), 'b5902102e8b69f8458a13e6c8c0bc9efa30bf3631feae59baa2ed040f2744034');
    const product = (0, index_js_4.locationModuleDefinition)('northstar.app', {
        hierarchy: true,
        inventoryStatus: true,
    });
    strict_1.default.equal(digest(product), 'bd6a3ae8be8622a8b00c33dbb106e2767fcf5cc0e706e5075fdd8bdd778fe2b3', 'the published Location definition changed');
    const extended = extend(product);
    strict_1.default.equal(extended.status, 'applied');
    strict_1.default.equal(digest(extended.authored), '9cc8249d8b136ec94d38078c89c3e2410e5d2b43fe5d328207ba063fe627075c', 'the historical Location extension changed');
});
(0, node_test_1.default)('PKG-CHAIN-1 source members share owner syntax and cannot claim tenant ids', () => {
    const ns = index_js_4.LOCATION_IDS.namespace;
    const source = (0, definition_js_1.firstPartyLocation)(ns, {
        inventoryStatus: true,
        hierarchy: true,
    });
    for (const step of source.members) {
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(step).status, 'parsed');
        for (const extra of [
            { provenance: 'firstParty' },
            { origin: 'firstParty' },
            { placement: source.placement },
        ])
            strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...step, ...extra }).status, 'invalid');
    }
    const [record, ...rest] = source.members;
    strict_1.default.throws(() => (0, first_party_chain_js_1.applyFirstPartyChain)(ns, {
        ...source,
        members: [
            record,
            ...rest.filter((step) => step.kind !== 'addField' || step.field.label !== 'Status reason'),
        ],
    }), /Published field count/);
    const placement = [...source.placement];
    const type = placement[2];
    placement[2] = {
        ...type,
        optionIds: [ns + ':option.custom_warehouse', ...type.optionIds.slice(1)],
    };
    strict_1.default.throws(() => (0, first_party_chain_js_1.applyFirstPartyChain)(ns, { ...source, placement }), /FIRST_PARTY_NAMESPACE/, 'a package minted a tenant option');
    strict_1.default.throws(() => (0, first_party_chain_js_1.applyFirstPartyChain)(ns, { ...source, local: 'custom_location' }), /FIRST_PARTY_NAMESPACE/);
    for (const fieldId of [
        ns + ':field.custom_code',
        'another.app:field.location_code',
        ns + ':field.location_!',
    ]) {
        strict_1.default.throws(() => (0, first_party_chain_js_1.applyFirstPartyChain)(ns, {
            ...source,
            placement: [{ fieldId }, ...source.placement.slice(1)],
        }), /FIRST_PARTY_NAMESPACE/);
    }
    strict_1.default.throws(() => (0, first_party_chain_js_1.applyFirstPartyChain)(ns, {
        ...source,
        placement: [
            source.placement[0],
            source.placement[0],
            ...source.placement.slice(2),
        ],
    }), /Duplicate package id/);
    const changed = (0, first_party_chain_js_1.applyFirstPartyChain)(ns, {
        ...source,
        members: [
            record,
            ...rest.map((step) => step.kind === 'addField' && step.field.label === 'Status reason'
                ? {
                    ...step,
                    field: { ...step.field, label: 'Reason for this change' },
                }
                : step),
        ],
    });
    strict_1.default.equal(changed.fields.find((f) => f.fieldId === index_js_4.LOCATION_IDS.fieldIds.statusReason)
        ?.label, 'Reason for this change');
});
(0, node_test_1.default)('PKG-CHAIN-1 the same record member can be authored by an owner only in the custom namespace', () => {
    const base = (0, builder_js_1.composedApplicationDefinition)();
    const [member] = (0, definition_js_1.firstPartyLocation)('northstar.app', {}).members;
    const record = { ...member, label: 'Depot' };
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({
        ...record,
        entityId: 'northstar.app:entity.location',
    }).status, 'invalid', 'a record specified a reserved entity id');
    const result = (0, index_js_2.applyCustomizationPatches)(base, [record]);
    strict_1.default.equal(result.status, 'applied');
    const entityId = 'northstar.app:entity.custom_depot';
    const fields = result.authored.fields.filter((f) => f.entity.targetId === entityId);
    strict_1.default.deepEqual(fields.map((f) => f.label), member.fields.map((f) => f.label));
    strict_1.default.ok(fields.every((f) => f.fieldId.startsWith('northstar.app:field.custom_depot_')));
    // EXT-FIELDS-1: an owner may link the shared built-in location to a shared
    // record type of their own. The link is the owner's too: it takes a custom ID
    // beside the module's own "parent", and leaves every module member as it was.
    const link = {
        kind: 'addLink',
        entity: 'northstar.app:entity.location',
        target: entityId,
        label: 'Parent',
    };
    const linked = (0, index_js_2.applyCustomizationPatches)(result.authored, [link]);
    strict_1.default.equal(linked.status, 'applied', JSON.stringify(linked));
    const relations = (definition) => definition.relations;
    const before = relations(result.authored);
    strict_1.default.ok(before.some((r) => r.relationId === 'northstar.app:relation.location_parent'));
    const added = relations(linked.authored).filter((r) => !before.some((b) => b.relationId === r.relationId));
    strict_1.default.deepEqual(added.map((r) => r.relationId), ['northstar.app:relation.custom_location_parent']);
    for (const r of before)
        strict_1.default.deepEqual(relations(linked.authored).find((l) => l.relationId === r.relationId), r);
    // A link that belongs to one company, or that is required, stays refused.
    strict_1.default.notEqual((0, index_js_2.applyCustomizationPatches)(result.authored, [{ ...link, required: true }])
        .status, 'applied');
    const companyDepot = (0, index_js_2.applyCustomizationPatches)(base, [
        { ...record, companyOwnership: 'entityOwned' },
    ]);
    strict_1.default.equal(companyDepot.status, 'applied');
    strict_1.default.notEqual((0, index_js_2.applyCustomizationPatches)(companyDepot.authored, [link]).status, 'applied');
});
