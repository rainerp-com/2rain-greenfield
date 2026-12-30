"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const ledger_dimension_js_1 = require("../../packages/canonical-model/src/ledger-dimension.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const compile = (authored, bindings) => {
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    return compiled;
};
const binding = (authored) => authored.operations.find((o) => o.operationId === 'northstar.app:operation.bookkeeping_draft_post').documentPosting;
(0, node_test_1.default)('a v3 journal compiles its kinds, sources and reader floor', () => {
    const { authored, bindings } = (0, ledger_cost_object_fixture_js_1.manualDimensionsDefinition)();
    const compiled = compile(authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        return;
    const catalog = (0, composed_application_suite_js_1.projectionPayload)(compiled, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    strict_1.default.deepEqual(catalog.ledgerDimensions.kinds.map((k) => [
        k.dimensionId,
        k.entityId,
        k.shared,
    ]), [
        ['class', ledger_cost_object_fixture_js_1.CLASS, false],
        ['department', ledger_cost_object_fixture_js_1.DEPARTMENT, true],
    ]);
    strict_1.default.deepEqual(catalog.ledgerDimensions.sources.map((s) => s.dimensionId), ['class', 'costObject', 'department']);
    // The cost object stays X21's catalog: no second catalog of that kind.
    strict_1.default.deepEqual(catalog.ledgerCostObjects.types.map((t) => t.entityId), [ledger_cost_object_fixture_js_1.UNIT]);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog)?.requiredRuntimeCapability.minimumVersion, Math.max(ledger_dimension_js_1.LEDGER_DIMENSION_QUERY_READER, 19));
});
(0, node_test_1.default)('a v2 cost-object journal compiles without the new member', () => {
    const { authored, bindings } = (0, ledger_cost_object_fixture_js_1.manualRepairDefinition)();
    const compiled = compile(authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        return;
    const catalog = (0, composed_application_suite_js_1.projectionPayload)(compiled, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    strict_1.default.equal('ledgerDimensions' in catalog, false);
});
const refusedFor = (edit) => {
    const { authored, bindings } = (0, ledger_cost_object_fixture_js_1.manualDimensionsDefinition)();
    edit(authored);
    try {
        const compiled = compile(authored, bindings);
        const out = compiled.status === 'compiled'
            ? 'compiled'
            : JSON.stringify(compiled.diagnostics);
        return out;
    }
    catch (error) {
        return String(error.message) + JSON.stringify(error);
    }
};
(0, node_test_1.default)('unsorted, undeclared and mistargeted kinds are refused', () => {
    strict_1.default.match(refusedFor((a) => {
        const d = binding(a).dimensions;
        binding(a).dimensions = [d[1], d[0], d[2]];
    }), /COMPILER_DOCUMENT_POSTING_INVALID/u, 'unsorted kinds compiled');
    strict_1.default.match(refusedFor((a) => {
        a.ledgerDimensions = [{ dimensionId: 'class', entityId: ledger_cost_object_fixture_js_1.CLASS }];
    }), /COMPILER_DOCUMENT_POSTING_INVALID/u, 'undeclared department compiled');
    strict_1.default.match(refusedFor((a) => {
        a.ledgerDimensions[1].entityId = ledger_cost_object_fixture_js_1.CLASS;
    }), /COMPILER_DOCUMENT_POSTING_INVALID/u, 'department bound to the wrong type compiled');
    strict_1.default.match(refusedFor((a) => {
        a.ledgerDimensions = [
            { dimensionId: 'class', entityId: ledger_cost_object_fixture_js_1.CLASS },
            { dimensionId: 'department', entityId: ledger_cost_object_fixture_js_1.DEPARTMENT },
            { dimensionId: 'location', entityId: ledger_cost_object_fixture_js_1.CLASS },
            { dimensionId: 'project', entityId: ledger_cost_object_fixture_js_1.CLASS },
        ];
    }), /CANON_SCHEMA_INVALID.*\$\.ledgerDimensions/u, 'a fifth kind compiled');
    strict_1.default.match(refusedFor((a) => {
        a.ledgerDimensions[0].dimensionId = 'costObject';
    }), /CANON_SCHEMA_INVALID.*ledgerDimensions\[0\]\.dimensionId/u, 'a second cost-object catalog compiled');
    // Two kinds sharing one dimension ID would let the writer check a tag
    // against the other kind's type (ME-3a review, finding 1).
    strict_1.default.match(refusedFor((a) => {
        a.ledgerDimensions = [
            { dimensionId: 'class', entityId: ledger_cost_object_fixture_js_1.UNIT },
            { dimensionId: 'class', entityId: ledger_cost_object_fixture_js_1.CLASS },
            { dimensionId: 'department', entityId: ledger_cost_object_fixture_js_1.DEPARTMENT },
        ];
    }), /CANON_SCHEMA_INVALID.*\$\.ledgerDimensions/u, 'two kinds sharing one dimension ID compiled');
    // A v3 binding without the catalog would refuse every review at runtime
    // (finding 4): it is a compile refusal.
    strict_1.default.match(refusedFor((a) => {
        delete a.ledgerDimensions;
        const d = binding(a).dimensions;
        binding(a).dimensions = d.filter((x) => x.dimensionId === 'costObject');
    }), /COMPILER_DOCUMENT_POSTING_INVALID/u, 'a v3 binding without ledgerDimensions compiled');
    strict_1.default.equal(refusedFor(() => { }), 'compiled', 'the fixture itself must compile');
    strict_1.default.ok(ledger_cost_object_fixture_js_1.DEPARTMENT_LINK);
});
