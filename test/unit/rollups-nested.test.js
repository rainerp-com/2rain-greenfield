"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLLUPS-S1 (docs/design-notes/ROLLUPS.md §4): a total may add a total of
 * the records that link to it, one level deep, on read. The binder admits
 * the project shape and refuses the rest by name; the compiled catalog pins
 * the inner total and raises the query floor; the approval text names it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const rollups_nested_fixture_js_1 = require("../helpers/rollups-nested-fixture.js");
const bound = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
const apply = (authored, patches) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, patches.map((patch) => index_js_2.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const outer = (value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: filtered_aggregates_fixture_js_1.ORDER,
    value: { kind: 'total', label: 'Outer', relationId: filtered_aggregates_fixture_js_1.LINK, ...value },
});
const refusal = (authored) => {
    const result = bound(authored);
    strict_1.default.equal(result.status, 'refused', 'the binder admitted it');
    return result.message;
};
(0, node_test_1.default)('ROLLUPS-S1: a work order adds its visits’ material totals; the inner total is pinned and the floor rises', () => {
    const result = bound((0, rollups_nested_fixture_js_1.projectAuthored)());
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const totals = result.binding.rollups.get(filtered_aggregates_fixture_js_1.ORDER);
    const nested = totals.find((entry) => entry.fieldId === rollups_nested_fixture_js_1.ORDER_MATERIAL_COST);
    strict_1.default.equal(nested.aggregandFieldId, undefined);
    strict_1.default.equal(nested.source, 'link');
    strict_1.default.equal(nested.aggregandTotal?.fieldId, rollups_nested_fixture_js_1.VISIT_MATERIAL_COST);
    strict_1.default.equal(nested.aggregandTotal?.lineEntityId, rollups_nested_fixture_js_1.MATERIALS);
    strict_1.default.equal(nested.aggregandTotal?.relationId, rollups_nested_fixture_js_1.MATERIALS_PARENT);
    strict_1.default.equal(nested.aggregandTotal?.aggregandFieldId, (0, rollups_nested_fixture_js_1.m)('cost'));
    // Inner: cost (18 digits) + 4 for 1000 lines; outer: + 4 for 1000 visits.
    strict_1.default.equal(nested.aggregandTotal?.precision, 22);
    strict_1.default.equal(nested.precision, 26);
    strict_1.default.equal(nested.scale, 2);
    strict_1.default.equal(result.binding.nestedAggregates, true);
    const floors = (0, line_totals_js_1.lineTotalsReaderFloors)((0, index_js_1.normalizeApplicationPackage)((0, rollups_nested_fixture_js_1.projectAuthored)()));
    strict_1.default.equal(floors.nestedAggregates, true);
    strict_1.default.equal((0, line_totals_js_1.lineTotalsReaderFloors)((0, index_js_1.normalizeApplicationPackage)((0, rollups_nested_fixture_js_1.projectAuthored)({ nested: false }))).nestedAggregates, false);
    // The pinned shape round-trips; a twice-nested or field-and-total entry is refused.
    const parsed = (0, line_totals_js_1.parseCompiledRollups)(JSON.parse(JSON.stringify(totals)));
    strict_1.default.deepEqual(parsed, totals);
    const twice = { ...nested, aggregandTotal: nested };
    strict_1.default.equal((0, line_totals_js_1.parseCompiledRollups)([twice]), null);
    strict_1.default.equal((0, line_totals_js_1.parseCompiledRollups)([{ ...nested, aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours') }]), null);
});
function compiled(authored) {
    // Isolate the aggregate query floor from the Books inquiry reader.
    const result = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)((0, application_before_stock_count_workflow_js_1.withoutBooks)(authored));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    return result;
}
const queryFloor = (release) => release.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog).requiredRuntimeCapability.minimumVersion;
function queries(release) {
    const reference = release.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const decode = (hash) => JSON.parse(new TextDecoder().decode(release.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    return (chunks.length
        ? chunks.map(({ contentHash }) => decode(contentHash))
        : [manifest]).flatMap((part) => part.queries ?? []);
}
(0, node_test_1.default)('ROLLUPS-S1: the compiled get pins the total of totals and takes the nested query reader', () => {
    const release = compiled((0, rollups_nested_fixture_js_1.projectAuthored)());
    strict_1.default.equal(queryFloor(release), index_js_1.NESTED_AGGREGATE_QUERY_READER, 'a total of totals did not raise the query floor');
    const get = queries(release).find(({ queryId }) => queryId === filtered_aggregates_fixture_js_1.ORDER_GET);
    const pinned = get.rollups.find(({ fieldId }) => fieldId === rollups_nested_fixture_js_1.ORDER_MATERIAL_COST);
    strict_1.default.equal(pinned?.aggregandTotal?.fieldId, rollups_nested_fixture_js_1.VISIT_MATERIAL_COST);
    // Without the total of totals the floor stays below the nested rung.
    strict_1.default.ok(queryFloor(compiled((0, rollups_nested_fixture_js_1.projectAuthored)({ nested: false }))) <
        index_js_1.NESTED_AGGREGATE_QUERY_READER);
});
(0, node_test_1.default)('ROLLUPS-S1: refusals by name', () => {
    const base = (0, rollups_nested_fixture_js_1.projectAuthored)({ nested: false });
    // A total of the record's OWN total, not of the records it counts.
    const own = apply(base, [rollups_nested_fixture_js_1.nestedPatches[1]]);
    strict_1.default.equal(refusal(apply(own, [outer({ aggregandFieldId: rollups_nested_fixture_js_1.ORDER_PLANNED_HOURS })])), 'A total of totals reads a total of the records it counts.');
    // A windowed inner total: its ends are the visit's own dates, which no
    // list authorizing the order's total selects.
    const windowed = apply(base, [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: filtered_aggregates_fixture_js_1.VISIT,
            value: {
                kind: 'total',
                label: 'Recent material',
                relationId: rollups_nested_fixture_js_1.MATERIALS_PARENT,
                aggregandFieldId: (0, rollups_nested_fixture_js_1.m)('cost'),
                window: {
                    fieldId: (0, rollups_nested_fixture_js_1.m)('used_on'),
                    from: { fieldId: (0, filtered_aggregates_fixture_js_1.v)('visit_date'), inclusive: true },
                },
            },
        },
    ]);
    strict_1.default.equal(refusal(apply(windowed, [outer({ aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('recent_material') })])), 'A total of totals reads an inner total without a date window.', 'a total of windowed totals was admitted');
    // A validation cannot read a total of totals.
    const nested = (0, rollups_nested_fixture_js_1.projectAuthored)();
    const message = (0, formula_validation_bindings_js_1.bindValidationAggregate)((0, index_js_1.normalizeApplicationPackage)(nested), filtered_aggregates_fixture_js_1.ORDER, rollups_nested_fixture_js_1.ORDER_MATERIAL_COST);
    strict_1.default.equal(message, 'A rule cannot read a total of totals yet: compare it on the page instead.', 'a rule read a total of totals');
    // A line table on a line table is refused in words.
    const lineOnLine = (0, index_js_2.applyCustomizationPatches)(base, [
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'addLineTable',
            entity: rollups_nested_fixture_js_1.MATERIALS,
            label: 'Pieces',
            fields: [{ label: 'Piece', type: 'text', required: true }],
        }),
    ]);
    strict_1.default.match(JSON.stringify(lineOnLine), /A line table cannot have its own line table: make it a record type that links here/u);
});
(0, node_test_1.default)('ROLLUPS-S1: the total of totals binds whatever order its IDs sort in', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, rollups_nested_fixture_js_1.projectAuthored)());
    const rollups = normalized
        .rollups;
    for (const order of [rollups, [...rollups].reverse()]) {
        const result = (0, line_totals_js_1.bindLineTotals)({ ...normalized, rollups: order });
        strict_1.default.equal(result.status, 'bound', `the binder depended on the declaration order: ${JSON.stringify(result)}`);
    }
});
(0, node_test_1.default)('ROLLUPS-S1: the approver reads the total of totals in words', () => {
    const from = (0, rollups_nested_fixture_js_1.projectAuthored)({ nested: false });
    const to = (0, rollups_nested_fixture_js_1.projectAuthored)();
    const text = JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: from,
        storage: [],
        to: to,
    }));
    strict_1.default.ok(text.includes('as the sum of “Material cost” over the live Visit records that link to it'), text.slice(0, 2000));
});
(0, node_test_1.default)('ROLLUPS-S1 fix 1: a total of totals over a self-link binds, compiles, and the reader parses what the binder wrote', () => {
    const authored = (0, rollups_nested_fixture_js_1.projectAuthored)({
        nested: false,
        extra: (0, rollups_nested_fixture_js_1.selfLinkPatches)(),
    });
    const result = bound(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const totals = result.binding.rollups.get(filtered_aggregates_fixture_js_1.ORDER);
    const nested = totals.find((entry) => entry.fieldId === rollups_nested_fixture_js_1.ORDER_SUB_HOURS);
    strict_1.default.equal(nested.aggregandTotal?.fieldId, rollups_nested_fixture_js_1.VISIT_SUB_HOURS);
    strict_1.default.equal(nested.aggregandTotal?.lineEntityId, nested.lineEntityId);
    // Binder -> reader: the pinned shape parses whole.
    const parsed = (0, line_totals_js_1.parseCompiledRollups)(JSON.parse(JSON.stringify(totals)));
    strict_1.default.deepEqual(parsed, totals, 'the reader refused what the binder bound');
    // Compile -> catalog: the pinned get carries it, and it parses.
    const get = queries(compiled(authored)).find(({ queryId }) => queryId === filtered_aggregates_fixture_js_1.ORDER_GET);
    const pinned = get.rollups;
    strict_1.default.ok((0, line_totals_js_1.parseCompiledRollups)(pinned) !== null, 'the catalog is refused');
    strict_1.default.equal(pinned.find(({ fieldId }) => fieldId === rollups_nested_fixture_js_1.ORDER_SUB_HOURS)?.aggregandTotal
        ?.fieldId, rollups_nested_fixture_js_1.VISIT_SUB_HOURS);
});
(0, node_test_1.default)('ROLLUPS-S1 fix 1: a total of totals past the line ceiling is refused in words', () => {
    const message = refusal((0, rollups_nested_fixture_js_1.projectAuthored)({
        nested: false,
        extra: (0, rollups_nested_fixture_js_1.selfLinkPatches)(100_000),
    }));
    strict_1.default.match(message, /A total of totals may read at most 1000000 lines in all/u);
});
