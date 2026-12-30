"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.V4_SCOPE_IDS = void 0;
exports.v4ScopedModule = v4ScopedModule;
exports.adoptedScopedModule = adoptedScopedModule;
exports.scopedModuleAt = scopedModuleAt;
exports.v4UnscopedModule = v4UnscopedModule;
exports.legalEntityScope = legalEntityScope;
exports.parameterDefinition = parameterDefinition;
exports.requireQuery = requireQuery;
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const v3_definition_js_1 = require("./v3-definition.js");
exports.V4_SCOPE_IDS = Object.freeze({
    aggregateScopeParameter: `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.aggregate_entity_scope`,
    rowQuery: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_list`,
    rowScopeParameter: `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.row_entity_scope`,
});
/**
 * The v3 aggregate fixture advanced to v4, with the legal-entity operand on
 * both query branches: `exactlyOne` on the aggregate, which is the `onHand`
 * shape, and `nonEmptySet` on an ordinary row query, which is ADR-0015's
 * consolidated-reporting shape.
 */
function v4ScopedModule() {
    const definition = replaceVersion((0, v3_definition_js_1.v3AggregateModule)(), index_js_1.LANGUAGE_VERSIONS.v3, index_js_1.LANGUAGE_VERSIONS.v4);
    definition.normalizationProfileVersion =
        'northstar.normalization/v4';
    const aggregate = requireQuery(definition, v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    aggregate.parameters.push(parameterDefinition(exports.V4_SCOPE_IDS.aggregateScopeParameter, 30));
    aggregate.legalEntityScope = legalEntityScope('exactlyOne', exports.V4_SCOPE_IDS.aggregateScopeParameter);
    const row = requireQuery(definition, exports.V4_SCOPE_IDS.rowQuery);
    row.parameters = [parameterDefinition(exports.V4_SCOPE_IDS.rowScopeParameter, 10)];
    row.legalEntityScope = legalEntityScope('nonEmptySet', exports.V4_SCOPE_IDS.rowScopeParameter);
    return definition;
}
/**
 * The scoped fixture restamped to whatever version the application has
 * ADOPTED. Added by `LANG-ADOPT-v5`.
 *
 * A control that asks "does the unmodified DEFAULT profile still compile a
 * package?" needs a package at the adopted version, because node-version purity
 * refuses any other. Written as `v4ScopedModule()` that control passed only
 * while adoption happened to be v4 -- the coincidence the `LANG-ADOPT` (v4)
 * ledger row recorded as a latent, in its own words: "four fixture compilers
 * still pin the profile and pass only because module and adopted version
 * coincide at v4."
 *
 * The caller must check `languageHasLegalEntityQueryScope(ADOPTED_LANGUAGE_VERSION)`
 * first: this fixture carries a scope operand, which no version before v4
 * declares. Naming that dependency at the call site is deliberate -- deriving
 * from `SUPPORTED_LANGUAGE_VERSIONS` instead would silently admit v3, which is
 * the mistake `5g3-sm-impl` made and an existing forgery control caught.
 */
function adoptedScopedModule() {
    return scopedModuleAt(index_js_1.ADOPTED_LANGUAGE_VERSION, index_js_1.ADOPTED_NORMALIZATION_PROFILE_VERSION);
}
/**
 * The scoped fixture at an arbitrary version, so a control can compare the SAME
 * authored shape either side of a version boundary. The caller owns the pairing
 * of language version and normalization profile, which `CANON_VERSION_MIXED`
 * checks: passing a mismatched pair is refused rather than silently repaired.
 */
function scopedModuleAt(languageVersion, normalizationProfileVersion) {
    const definition = replaceVersion(v4ScopedModule(), index_js_1.LANGUAGE_VERSIONS.v4, languageVersion);
    definition.normalizationProfileVersion = normalizationProfileVersion;
    return definition;
}
/** The same package with no operand anywhere — the version-only control. */
function v4UnscopedModule() {
    return replaceVersion((0, v3_definition_js_1.v3AggregateModule)(), index_js_1.LANGUAGE_VERSIONS.v3, index_js_1.LANGUAGE_VERSIONS.v4);
}
function legalEntityScope(cardinality, parameterId, schemaVersion = index_js_1.LANGUAGE_VERSIONS.v4) {
    return {
        cardinality,
        kind: 'queryLegalEntityScope',
        operand: {
            kind: 'queryParameterReference',
            parameterId,
            schemaVersion,
        },
        schemaVersion,
    };
}
function parameterDefinition(parameterId, orderKey, schemaVersion = index_js_1.LANGUAGE_VERSIONS.v4) {
    return {
        kind: 'queryParameterDefinition',
        orderKey,
        parameterId,
        schemaVersion,
    };
}
function requireQuery(definition, queryId) {
    const query = definition.queries.find((candidate) => candidate.queryId === queryId);
    if (!query)
        throw new Error(`v4 fixture is missing query ${queryId}`);
    return query;
}
function replaceVersion(value, from, to) {
    if (typeof value === 'string')
        return value === from ? to : value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceVersion(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceVersion(entry, from, to),
        ]));
    }
    return value;
}
