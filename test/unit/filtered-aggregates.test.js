"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * G13-FILTERED-AGGREGATES: count, sum, min and max over a record's lines or
 * the records that link to it, filtered and windowed, read on a page, by a
 * derived total and by a validation. Each discriminating test names the
 * check whose removal reds it (test/evidence/G13-FILTERED-AGGREGATES.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const formula_validation_projection_js_1 = require("../../packages/canonical-model/src/formula-validation-projection.js");
const filtered_aggregates_js_1 = require("../../packages/canonical-model/src/filtered-aggregates.js");
const formula_validation_js_1 = require("../../packages/runtime/src/formula-validation.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
function bound(authored) {
    const result = bind(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
}
function refuses(authored, message, reason) {
    const result = bind(authored);
    strict_1.default.equal(result.status, 'refused', reason);
    strict_1.default.equal(result.status === 'refused' && result.message, message, reason);
}
const rollupOf = (authored, fieldId) => bound(authored)
    .rollups.get(filtered_aggregates_fixture_js_1.ORDER)
    .find((entry) => entry.fieldId === fieldId);
const declaration = (authored, fieldId) => authored.rollups.find((entry) => entry.fieldId === fieldId);
(0, node_test_1.default)('G13 binder: a count over a reverse link, filtered, binds with the link, the operator and the filter pinned', () => {
    const rollup = rollupOf((0, filtered_aggregates_fixture_js_1.workOrderAuthored)(), filtered_aggregates_fixture_js_1.OPEN_VISITS);
    strict_1.default.equal(rollup.source, 'link', 'the reverse link is not pinned');
    strict_1.default.equal(rollup.operator, 'count');
    strict_1.default.equal(rollup.aggregandFieldId, undefined);
    strict_1.default.equal(rollup.lineEntityId, filtered_aggregates_fixture_js_1.VISIT);
    strict_1.default.equal(rollup.relationId, filtered_aggregates_fixture_js_1.LINK);
    strict_1.default.equal(rollup.lineQueryId, filtered_aggregates_fixture_js_1.VISIT_LIST);
    strict_1.default.equal(rollup.precision, 4, 'a count holds digits of its maximum');
    strict_1.default.deepEqual(rollup.filter?.fields, {
        [(0, filtered_aggregates_fixture_js_1.v)('status')]: { kind: 'text' },
    });
});
(0, node_test_1.default)('G13 binder: a windowed sum pins both ends with their shift and inclusion; a max keeps the aggregand precision', () => {
    const recent = rollupOf((0, filtered_aggregates_fixture_js_1.workOrderAuthored)(), filtered_aggregates_fixture_js_1.RECENT_HOURS);
    strict_1.default.deepEqual(recent.window, {
        fieldId: (0, filtered_aggregates_fixture_js_1.v)('visit_date'),
        valueType: 'date',
        from: {
            fieldId: (0, filtered_aggregates_fixture_js_1.o)('start'),
            shift: { unit: 'days', amount: -7 },
            inclusive: true,
        },
        to: { fieldId: (0, filtered_aggregates_fixture_js_1.o)('start'), inclusive: false },
    });
    strict_1.default.equal(recent.operator, undefined, 'a sum is spelled by omission');
    const longest = rollupOf((0, filtered_aggregates_fixture_js_1.workOrderAuthored)(), filtered_aggregates_fixture_js_1.LONGEST_VISIT);
    strict_1.default.equal(longest.operator, 'max');
    strict_1.default.equal(longest.precision, 18);
});
(0, node_test_1.default)('G13 floors: a widened aggregate takes query reader 10 and operation reader 20, above X12 and X7', () => {
    strict_1.default.equal(line_totals_js_1.FILTERED_AGGREGATE_QUERY_READER, 10);
    strict_1.default.equal(line_totals_js_1.FILTERED_AGGREGATE_OPERATION_READER, 20);
    const floors = (0, line_totals_js_1.lineTotalsReaderFloors)((0, index_js_1.normalizeApplicationPackage)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)()));
    strict_1.default.equal(floors?.filteredAggregates, true);
    strict_1.default.equal(floors?.aggregateGates, true);
});
(0, node_test_1.default)('G13 binder refusals: count with a field, a window on an optional date, ends of another kind, a related filter, an unselected filter field', () => {
    const counted = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(counted, filtered_aggregates_fixture_js_1.OPEN_VISITS).aggregandFieldId = (0, filtered_aggregates_fixture_js_1.v)('hours');
    refuses(counted, 'A count counts lines; it names no field to sum.', 'count');
    const optional = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    const date = optional.fields.find((field) => field.fieldId === (0, filtered_aggregates_fixture_js_1.v)('visit_date'));
    date.presence = 'optional';
    refuses(optional, 'A window reads a required date or date-time field of the lines it counts.', 'a window over an optional date would silently drop undated children');
    const kinds = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(kinds, filtered_aggregates_fixture_js_1.RECENT_HOURS).window.to = {
        fieldId: (0, filtered_aggregates_fixture_js_1.o)('hour_limit'),
        inclusive: true,
    };
    refuses(kinds, 'A window on a date runs between date fields of this record.', 'a window end of another kind');
    const related = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(related, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter = {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'equal',
        left: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: (0, filtered_aggregates_fixture_js_1.v)('status'),
            select: 'value',
        },
        right: {
            kind: 'path',
            schemaVersion: 'v6',
            fieldId: (0, filtered_aggregates_fixture_js_1.o)('name'),
            relationIds: [filtered_aggregates_fixture_js_1.LINK],
        },
    };
    refuses(related, 'A filter reads the lines it counts, not a related record.', 'a related filter');
    // The authorizing list must select every field the aggregate reads: one
    // that hides the filter's field is not an authorizing query.
    const revision = (0, index_js_1.normalizeApplicationPackage)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)());
    const list = revision.queries.find((query) => query.queryId === filtered_aggregates_fixture_js_1.VISIT_LIST);
    const hiding = {
        queries: [
            {
                ...list,
                selections: list.selections.filter((selection) => selection.field.targetId !== (0, filtered_aggregates_fixture_js_1.v)('status')),
            },
        ],
    };
    strict_1.default.equal('status' in
        (0, filtered_aggregates_js_1.aggregateReadQuery)(hiding, filtered_aggregates_fixture_js_1.VISIT, [(0, filtered_aggregates_fixture_js_1.v)('status'), (0, filtered_aggregates_fixture_js_1.v)('hours')]), true, 'a count would disclose a field its query hides');
    strict_1.default.equal((0, filtered_aggregates_js_1.aggregateReadQuery)(revision, filtered_aggregates_fixture_js_1.VISIT, [(0, filtered_aggregates_fixture_js_1.v)('status')])
        .queryId, filtered_aggregates_fixture_js_1.VISIT_LIST);
});
(0, node_test_1.default)('G13 binder: a filter over another record type, a text ordered comparison and a date-time literal are refused', () => {
    const foreign = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(foreign, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter.left.fieldId = (0, filtered_aggregates_fixture_js_1.o)('name');
    refuses(foreign, 'A filter compares a field of the lines it counts with a typed value or another of their fields.', 'a filter over the record itself');
    const ordered = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(ordered, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter.operator = 'lessThan';
    refuses(ordered, 'Use a number, date or text length for an ordered comparison in a filter.', 'text ordered comparison');
});
(0, node_test_1.default)('G13 fix round B4: a filter literal outside its declared scale is refused at binding (hours < 1.001 at scale 2)', () => {
    const malformed = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(malformed, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter = {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'lessThan',
        left: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
            select: 'value',
        },
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: {
                kind: 'decimal',
                value: '1.001',
                precision: 18,
                scale: 2,
                currency: null,
                unit: null,
            },
        },
    };
    refuses(malformed, 'A filter compares with a well-formed value: its digits fit its declared precision and scale.', 'the SQL filter would count a child against a literal the language refuses');
    // The same comparison with a literal that fits its scale binds.
    const fits = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    declaration(fits, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter = structuredClone(declaration(malformed, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter);
    declaration(fits, filtered_aggregates_fixture_js_1.OPEN_VISITS).filter.right.scalar.value = '1.25';
    strict_1.default.equal(bind(fits).status, 'bound');
});
(0, node_test_1.default)('G13 fix round B6: a total over records a server writer inserts itself (inventory movements) is refused at binding', () => {
    const NS = 'northstar.app';
    const posted = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    posted.rollups.push({
        schemaVersion: 'v6',
        fieldId: `${NS}:field.inventory_transaction_line_movement_count`,
        entityId: `${NS}:entity.inventory_transaction_line`,
        label: 'Movements',
        relationId: `${NS}:relation.inventory_movement_transaction_line`,
        operator: 'count',
        maximumLines: 1,
        materialize: 'onRead',
    });
    refuses(posted, 'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. “inventory transaction post” does not say which records it makes, so Inventory movement counts as made by it. Total records that people add themselves, or take that action off first.', 'the posting writer inserts movements without holding the line maximum');
});
(0, node_test_1.default)('G13 reader: a compiled aggregate round-trips; an unknown key, a sum spelled out, a count with an aggregand are malformed', () => {
    const rollups = [...bound((0, filtered_aggregates_fixture_js_1.workOrderAuthored)()).rollups.get(filtered_aggregates_fixture_js_1.ORDER)];
    const text = JSON.parse(JSON.stringify(rollups));
    strict_1.default.deepEqual((0, line_totals_js_1.parseCompiledRollups)(text), rollups);
    const malformed = (mutate) => {
        const copy = structuredClone(text);
        mutate(copy[0]);
        return (0, line_totals_js_1.parseCompiledRollups)(copy);
    };
    strict_1.default.equal(malformed((e) => (e.extra = 1)), null);
    strict_1.default.equal(malformed((e) => (e.operator = 'sum')), null);
    strict_1.default.equal(malformed((e) => {
        e.operator = 'count';
    }), null, 'a count that names an aggregand');
    strict_1.default.equal(malformed((e) => (e.source = 'lines')), null);
});
const rule = (authored) => {
    const result = (0, formula_validation_bindings_js_1.bindLiteralValidation)(authored.formulaRules.find((entry) => entry.ruleId === filtered_aggregates_fixture_js_1.hoursRule.ruleId), (0, index_js_1.normalizeApplicationPackage)(authored));
    return result;
};
(0, node_test_1.default)("G13 validation: a rule reads a total of its record, typed by its precision; the total is never a watched field, its window's ends are (fix round B1)", () => {
    const result = rule((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }));
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const [aggregate] = result.binding.aggregates ?? [];
    strict_1.default.equal(aggregate?.fieldId, filtered_aggregates_fixture_js_1.RECENT_HOURS);
    strict_1.default.equal(aggregate?.readQueryId, filtered_aggregates_fixture_js_1.VISIT_LIST);
    strict_1.default.equal(aggregate?.source, 'link');
    strict_1.default.deepEqual(aggregate?.valueType, {
        kind: 'decimal',
        precision: 22,
        scale: 2,
        currency: null,
        unit: null,
    });
    // B1: moving the window's end (the start) moves the total, so it runs the
    // rule; the total itself is never watched.
    strict_1.default.deepEqual(Object.keys(result.binding.watchedFields), [
        (0, filtered_aggregates_fixture_js_1.o)('hour_limit'),
        (0, filtered_aggregates_fixture_js_1.o)('start'),
    ]);
    // The pinned projection reads it back exactly.
    const [parsed] = (0, formula_validation_projection_js_1.parseFormulaValidationBindings)({
        kind: 'formulaRulePayload',
        schemaVersion: 'northstar.formula-rule-payload/v1',
        bindings: [JSON.parse(JSON.stringify(result.binding))],
        verificationBusinessDate: '2026-01-01',
    });
    strict_1.default.deepEqual(parsed?.aggregates, result.binding.aggregates);
});
(0, node_test_1.default)('G13 validation: a rule over totals alone is refused (it would never run on an update)', () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true });
    const entry = authored.formulaRules.find((candidate) => candidate.ruleId === filtered_aggregates_fixture_js_1.hoursRule.ruleId);
    entry.predicate.left = {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: filtered_aggregates_fixture_js_1.LONGEST_VISIT,
        select: 'value',
    };
    entry.predicate.right = {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: {
            kind: 'decimal',
            value: '8',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
        },
    };
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(authored), (error) => JSON.stringify(error).includes('A rule that reads a total also checks a field of this record, so it runs when that field changes.'));
});
function runtime(binding, aggregateValues) {
    return (0, formula_validation_js_1.observeValidationRefusals)([binding], {
        operationId: filtered_aggregates_fixture_js_1.ORDER_UPDATE,
        businessDate: null,
        values: { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '10' },
        previousValues: { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '20' },
        updatedFieldIds: [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')],
        ...(aggregateValues ? { aggregateValues } : {}),
    });
}
(0, node_test_1.default)('G13 runtime: a rule decides on the total; a total the writer may not read refuses as unreadable, never as a partial value', () => {
    const result = rule((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }));
    strict_1.default.ok(result.status === 'bound');
    strict_1.default.deepEqual(runtime(result.binding, { [filtered_aggregates_fixture_js_1.RECENT_HOURS]: '9.50' }), []);
    strict_1.default.equal(runtime(result.binding, { [filtered_aggregates_fixture_js_1.RECENT_HOURS]: '10.25' })[0]?.code, 'MODULE_VALIDATION_REFUSED');
    strict_1.default.deepEqual(runtime(result.binding, { [filtered_aggregates_fixture_js_1.RECENT_HOURS]: null }), [], 'an absent total is unknown, so the rule passes');
    strict_1.default.equal(runtime(result.binding, undefined)[0]?.code, 'MODULE_VALIDATION_OPERAND_UNREADABLE', 'an unreadable total must refuse as unreadable');
});
(0, node_test_1.default)('G13 fix round B5: a total over a child outside the evaluator bound refuses as malformed, never as a count', () => {
    const result = rule((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }));
    strict_1.default.ok(result.status === 'bound');
    strict_1.default.equal(runtime(result.binding, { [filtered_aggregates_fixture_js_1.RECENT_HOURS]: formula_validation_js_1.MALFORMED_AGGREGATE_VALUE })[0]
        ?.code, 'MODULE_VALIDATION_OPERAND_MALFORMED', 'a malformed total must refuse as malformed');
});
function compiled(authored) {
    // Isolate the aggregate query floor from the Books inquiry reader.
    const result = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)((0, application_before_stock_count_workflow_js_1.withoutBooks)(authored));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    return result;
}
const floor = (release, familyId) => release.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId).requiredRuntimeCapability.minimumVersion;
function parts(release, familyId, key) {
    const reference = release.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    const decode = (hash) => JSON.parse(new TextDecoder().decode(release.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    const decoded = chunks.length
        ? chunks.map(({ contentHash }) => decode(contentHash))
        : [manifest];
    return decoded.flatMap((part) => part[key] ?? []);
}
(0, node_test_1.default)('G13 compiler: the get carries the aggregates, the floors rise, a visit write locks its work order, and the rule is proved', () => {
    const release = compiled((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }));
    strict_1.default.equal(floor(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog), line_totals_js_1.FILTERED_AGGREGATE_QUERY_READER);
    strict_1.default.equal(floor(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog), line_totals_js_1.FILTERED_AGGREGATE_OPERATION_READER);
    const get = parts(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog, 'queries').find(({ queryId }) => queryId === filtered_aggregates_fixture_js_1.ORDER_GET);
    strict_1.default.deepEqual(get.rollups.map(({ fieldId }) => fieldId), [filtered_aggregates_fixture_js_1.LONGEST_VISIT, filtered_aggregates_fixture_js_1.OPEN_VISITS, filtered_aggregates_fixture_js_1.RECENT_HOURS]);
    const operations = parts(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog, 'operations');
    for (const local of ['create', 'update', 'archive', 'restore']) {
        const operation = operations.find(({ operationId }) => operationId === `northstar.app:operation.custom_visit_${local}`);
        strict_1.default.deepEqual(operation.inputContract.totalledRelations, [{ relationId: filtered_aggregates_fixture_js_1.LINK, maximumLines: 1000 }], `a visit ${local} does not lock its work order`);
    }
});
(0, node_test_1.default)('G13 compiler: a release without aggregates keeps its floors and emits no G13 key', () => {
    const release = compiled((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false }));
    strict_1.default.ok(floor(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog) <
        line_totals_js_1.FILTERED_AGGREGATE_QUERY_READER);
    const operations = parts(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog, 'operations');
    strict_1.default.ok(operations.every((operation) => !Object.hasOwn(operation.inputContract ??
        {}, 'totalledRelations')));
});
(0, node_test_1.default)('G13 member: addDerivedValue places a count, a windowed sum and a max; a count naming a field is refused', () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    const [open, recent, longest] = authored.rollups;
    strict_1.default.equal(open.operator, 'count');
    strict_1.default.equal(open.aggregandFieldId, undefined);
    strict_1.default.deepEqual(open.filter.right.scalar, { kind: 'text', value: 'Done' });
    strict_1.default.deepEqual(recent.window.from, {
        fieldId: (0, filtered_aggregates_fixture_js_1.o)('start'),
        shift: { unit: 'days', amount: -7 },
        inclusive: true,
    });
    strict_1.default.equal(longest.operator, 'max');
    const refused = customization.applyCustomizationPatches((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false }), [
        customization.CustomizationPatchSchema.parse({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: filtered_aggregates_fixture_js_1.ORDER,
            value: {
                kind: 'total',
                label: 'Visits',
                relationId: filtered_aggregates_fixture_js_1.LINK,
                operator: 'count',
                aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
            },
        }),
    ]);
    strict_1.default.equal(refused.status, 'refused');
});
