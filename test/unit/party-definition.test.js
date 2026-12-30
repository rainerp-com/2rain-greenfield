"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
(0, node_test_1.default)('Party definition compiles into every walking-slice projection with no delete', () => {
    const first = (0, compiler_js_1.compilePartyFixture)();
    const second = (0, compiler_js_1.compilePartyFixture)();
    strict_1.default.equal(first.compiled.releaseRoot, second.compiled.releaseRoot);
    strict_1.default.deepEqual(first.compiled.bundle.releaseManifest, second.compiled.bundle.releaseManifest);
    const definition = (0, definition_js_1.partyModuleDefinition)();
    strict_1.default.equal(definition.entities.length, 2);
    strict_1.default.equal(definition.queries.length, 8);
    strict_1.default.equal(definition.operations.length, 8);
    strict_1.default.equal(definition.surfaces.length, 6);
    strict_1.default.equal(definition.assertions.length, 2);
    strict_1.default.equal(definition.relations.length, 1);
    // Derived from the ADOPTED constants rather than written by hand. The check
    // depends on "this module declares the version the application adopted", not
    // on which version that happens to be, so the literal was the defect and the
    // pairing is the fact: a module that moves without the constant, or a
    // constant that moves without the module, fails here.
    strict_1.default.equal(definition.languageVersion, index_js_1.ADOPTED_LANGUAGE_VERSION);
    strict_1.default.equal(definition.normalizationProfileVersion, index_js_1.ADOPTED_NORMALIZATION_PROFILE_VERSION);
    strict_1.default.deepEqual(new Set(definition.queries.map((query) => query.queryType)), new Set(['get', 'list', 'search', 'resolve']));
    strict_1.default.deepEqual(definition.queries
        .find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`)
        ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.field.targetId,
    })), [
        { authority: 'identifier', fieldId: definition_js_1.PARTY_IDS.fieldIds.number },
        { authority: 'advisory', fieldId: definition_js_1.PARTY_IDS.fieldIds.name },
    ]);
    strict_1.default.equal(definition.operations.some((operation) => /delete|purge|destroy/i.test(operation.effect.kind)), false);
    const familyIds = new Set(first.compiled.bundle.releaseManifest.projections.map((projection) => projection.familyId));
    for (const familyId of [
        index_js_2.PROJECTION_FAMILY_IDS.storageTarget,
        index_js_2.PROJECTION_FAMILY_IDS.storageTransition,
        index_js_2.PROJECTION_FAMILY_IDS.queryCatalog,
        index_js_2.PROJECTION_FAMILY_IDS.operationCatalog,
        index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest,
        index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery,
        index_js_2.PROJECTION_FAMILY_IDS.reporting,
        index_js_2.PROJECTION_FAMILY_IDS.verificationPlan,
    ]) {
        strict_1.default.equal(familyIds.has(familyId), true, familyId);
    }
    const transition = (0, compiler_js_1.projectionPayload)(first.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.equal(transition.elements.length > 0, true);
    strict_1.default.equal(transition.elements.some((element) => /delete|drop|truncate|destroy/i.test(element.kind)), false);
});
(0, node_test_1.default)('Party and role queries expose one DTO field identity to UI, query, agent and read-back', () => {
    const { compiled } = (0, compiler_js_1.compilePartyFixture)();
    const query = (0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery);
    const surfaces = (0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    const partyFields = [
        definition_js_1.PARTY_IDS.fieldIds.number,
        definition_js_1.PARTY_IDS.fieldIds.name,
        definition_js_1.PARTY_IDS.fieldIds.contactSummary,
    ];
    strict_1.default.deepEqual(query.queries
        .find((entry) => entry.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`)
        ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.fieldId,
    })), [
        { authority: 'identifier', fieldId: definition_js_1.PARTY_IDS.fieldIds.number },
        { authority: 'advisory', fieldId: definition_js_1.PARTY_IDS.fieldIds.name },
    ]);
    for (const queryDefinition of query.queries.filter((entry) => entry.queryId.includes(':query.party_'))) {
        if (queryDefinition.queryId.includes('party_role_'))
            continue;
        strict_1.default.deepEqual(queryDefinition.selections.map((selection) => selection.fieldId), partyFields);
        strict_1.default.deepEqual(agent.queries.find((entry) => entry.queryId === queryDefinition.queryId)
            ?.fieldIds, partyFields);
    }
    for (const surface of surfaces.surfaces.filter((entry) => !entry.surfaceId.includes('party_role_'))) {
        strict_1.default.deepEqual(surface.fieldIds, partyFields);
    }
    for (const operation of agent.operations.filter((entry) => entry.operationId.includes(':operation.party_') &&
        !entry.operationId.includes('party_role_'))) {
        strict_1.default.equal(operation.readBackQueryId, `${definition_js_1.PARTY_IDS.namespace}:query.party_get`);
    }
});
(0, node_test_1.default)('ported generic text primitives are deterministic and never choose a weak name', () => {
    strict_1.default.equal((0, resolve_by_name_js_1.normalizeResolverText)('  ACME-Réntals__Ltd. '), 'acme rentals ltd');
    strict_1.default.equal((0, resolve_by_name_js_1.resolverTextSimilarity)('Maxmium Constructon', 'Maximum Construction') > 0.8, true);
    const records = [
        dto('00000000-0000-4000-8000-000000000002', 'Maximum Construction'),
        dto('00000000-0000-4000-8000-000000000001', 'Maximum Constructors'),
    ];
    const first = (0, resolve_by_name_js_1.rankResolverCandidates)('Maxmium Constructon', records, [definition_js_1.PARTY_IDS.fieldIds.name], 0.7);
    const second = (0, resolve_by_name_js_1.rankResolverCandidates)('Maxmium Constructon', [...records].reverse(), [definition_js_1.PARTY_IDS.fieldIds.name], 0.7);
    strict_1.default.deepEqual(first, second);
    strict_1.default.equal(first.length, 2);
});
function dto(recordId, name) {
    return {
        archived: false,
        entityId: definition_js_1.PARTY_IDS.entityIds.party,
        recordId,
        revision: 1,
        values: { [definition_js_1.PARTY_IDS.fieldIds.name]: name },
    };
}
(0, node_test_1.default)('SALES-EXTRAS: the product Party carries an optional credit limit and hold; the standalone Party does not', () => {
    const product = (0, definition_js_1.partyModuleDefinition)(definition_js_1.PARTY_IDS.namespace, {
        salesMasterData: true,
    });
    const standalone = (0, definition_js_1.partyModuleDefinition)();
    const credit = [
        [definition_js_1.PARTY_IDS.fieldIds.creditLimit, 'exactDecimalFieldType'],
        [definition_js_1.PARTY_IDS.fieldIds.creditHold, 'booleanFieldType'],
    ];
    for (const [fieldId, kind] of credit) {
        const field = product.fields.find((value) => value.fieldId === fieldId);
        strict_1.default.equal(field?.fieldType.kind, kind, fieldId);
        strict_1.default.equal(field?.presence, 'optional', fieldId);
        strict_1.default.ok(product.queries
            .find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_get`)
            ?.selections.some((selection) => selection.field.targetId === fieldId), `party_get selects ${fieldId}`);
        strict_1.default.equal(standalone.fields.some((value) => value.fieldId === fieldId), false, `the standalone Party has no ${fieldId}`);
    }
});
(0, node_test_1.default)('account links compile only for the declared shared type and refuse an ambiguous target', () => {
    const definition = (0, definition_js_1.partyModuleDefinition)();
    const entities = definition.entities;
    const first = entities[0];
    first.accountLinkTarget = {};
    const compiled = (0, compiler_js_1.compilePartyFixture)(definition);
    const storage = (0, compiler_js_1.projectionPayload)(compiled.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.deepEqual(storage.accountLinkTarget, {
        entityId: first.entityId,
        table: storage.entities.find((e) => e.entityId === first.entityId)
            .physicalTableName,
        id: 'record_id',
        archivedAt: 'archived_at',
    });
    const product = (0, definition_js_1.partyModuleDefinition)(definition_js_1.PARTY_IDS.namespace, {
        salesMasterData: true,
    });
    first.accountLinkTarget = product.entities.find((e) => e.entityId === first.entityId).accountLinkTarget;
    const staged = (0, compiler_js_1.compilePartyFixture)(definition);
    const dormant = (0, compiler_js_1.projectionPayload)(staged.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.equal(dormant.accountLinkTarget?.eligibility?.optionsDeclared, false, 'a release without the qualifying option must refuse retained rows');
    entities[1].accountLinkTarget = {};
    const invalid = (0, index_js_2.compileApplication)((0, compiler_js_1.partyCompilerInput)(definition));
    strict_1.default.equal(invalid.status, 'failed');
    strict_1.default.ok(invalid.diagnostics.some((d) => d.rule === 'An account link requires one active tenant-shared target.'));
});
(0, node_test_1.default)('X6 W2: the worker option is appended behind the sales gate, the older choice is unchanged, and the release widens it once', () => {
    const kinds = (definition) => definition.fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.roleKind).fieldType.options;
    const option = (name) => `${definition_js_1.PARTY_IDS.namespace}:option.${name}`;
    strict_1.default.deepEqual(kinds((0, definition_js_1.partyModuleDefinition)()).map((o) => o.optionId), [option('supplier'), option('customer')], 'the standalone Party gained a role');
    const product = kinds((0, definition_js_1.partyModuleDefinition)(definition_js_1.PARTY_IDS.namespace, { salesMasterData: true }));
    strict_1.default.deepEqual(product.map((o) => o.optionId), ['supplier', 'customer', 'salesperson', 'worker'].map(option), 'the worker option was not appended after the released choices');
    const orderKeys = product.map((o) => o.orderKey);
    strict_1.default.deepEqual(orderKeys, [...orderKeys].sort((a, b) => a - b));
    // The shipped lineage: the entry before W2 and the one W2 adds.
    const release = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const decoded = (entry) => JSON.parse(Buffer.from(entry.normalizedDefinitionBytesBase64, 'base64').toString());
    const app = `northstar.app:option.`;
    const appKinds = (entry) => decoded(entry).fields.find((field) => field.fieldId === 'northstar.app:field.party_role_kind').fieldType.options;
    // LIST-SEARCH-1 re-baselined the lineage to one entry (ADR-0066), so the
    // entry before W2 no longer exists to compare: the head must carry every
    // released choice in order, with the worker option appended last.
    const last = (release.applications ?? [release.application]).at(-1);
    const newerOptions = appKinds(last);
    strict_1.default.deepEqual(newerOptions.map((o) => o.optionId), ['supplier', 'customer', 'salesperson', 'worker'].map((name) => app + name), 'the head release holds the released choices, then the worker option');
    const target = JSON.stringify(last.artifacts.map((artifact) => Buffer.from(artifact.canonicalBytesBase64, 'base64').toString()));
    strict_1.default.match(target, /\\"optionsDeclared\\":true/u);
});
