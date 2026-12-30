"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Q1_AGGREGATE_PARITY_CASES = exports.Q1_CORPUS_FIELD_IDS = void 0;
exports.loadPredicateParityCorpus = loadPredicateParityCorpus;
exports.loadPredicateScenarios = loadPredicateScenarios;
exports.evaluatePredicateCase = evaluatePredicateCase;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
exports.Q1_CORPUS_FIELD_IDS = Object.freeze({
    binaryText: 'northstar.party:field.party_contact_summary',
    exactDecimal: 'northstar.party:field.party_q1_decimal',
    foldedText: 'northstar.party:field.party_q1_folded',
});
exports.Q1_AGGREGATE_PARITY_CASES = Object.freeze([
    Object.freeze({
        caseId: 'required-exact-decimal-non-empty',
        elements: Object.freeze(['1.25', '-0.25', '999999999999999999.000001']),
        expected: '1000000000000000000.000001',
        field: Object.freeze({
            fieldId: 'northstar.q1:field.aggregate_exact_decimal',
            kind: 'exactDecimalFieldType',
            precision: 24,
            scale: 6,
        }),
    }),
    Object.freeze({
        caseId: 'required-quantity-empty',
        elements: Object.freeze([]),
        expected: '0',
        field: Object.freeze({
            fieldId: 'northstar.q1:field.aggregate_quantity',
            kind: 'quantityFieldType',
            precision: 20,
            scale: 6,
        }),
    }),
]);
const corpusPath = (0, node_path_1.resolve)('test/fixtures/q1/predicate-parity-corpus.v1.json');
const scenariosPath = (0, node_path_1.resolve)('test/fixtures/q1/predicate-scenarios.v1.json');
function loadPredicateParityCorpus() {
    const input = parseJson(corpusPath);
    assertRecord(input, 'corpus');
    strict_1.default.equal(input.schemaVersion, 'northstar.q1-predicate-parity-corpus/v1');
    assertRecord(input.authoring, 'authoring');
    strict_1.default.deepEqual(input.authoring, {
        generator: 'model-assisted',
        judgement: 'deterministic-ir-versus-postgresql',
        runtimeUse: 'forbidden',
    });
    strict_1.default.ok(Array.isArray(input.cases));
    strict_1.default.ok(Array.isArray(input.rows));
    const caseIds = new Set();
    const cases = input.cases.map((candidate, index) => {
        assertRecord(candidate, `cases[${String(index)}]`);
        strict_1.default.ok(candidate.axis === 'absentValues' ||
            candidate.axis === 'exactDecimalOrdering' ||
            candidate.axis === 'unicodeCaseFold');
        const axis = candidate.axis;
        const caseId = requiredString(candidate.caseId, 'caseId');
        strict_1.default.equal(caseIds.has(caseId), false);
        caseIds.add(caseId);
        const predicate = index_js_1.PredicateExpressionSchema.parse(candidate.predicate);
        return Object.freeze({
            axis,
            caseId,
            predicate: Object.freeze(predicate),
        });
    });
    const recordIds = new Set();
    const rows = input.rows.map((candidate, index) => {
        assertRecord(candidate, `rows[${String(index)}]`);
        const label = requiredString(candidate.label, 'label');
        const recordId = requiredString(candidate.recordId, 'recordId');
        strict_1.default.equal(recordIds.has(recordId), false);
        recordIds.add(recordId);
        assertRecord(candidate.values, `rows[${String(index)}].values`);
        for (const value of Object.values(candidate.values)) {
            strict_1.default.equal(typeof value, 'string');
        }
        return Object.freeze({
            label,
            recordId,
            values: Object.freeze({ ...candidate.values }),
        });
    });
    strict_1.default.ok(cases.length > 0, 'the committed parity corpus reads zero cases');
    strict_1.default.ok(rows.length > 0, 'the committed parity corpus reads zero rows');
    strict_1.default.deepEqual([...new Set(cases.map((candidate) => candidate.axis))].sort(), ['absentValues', 'exactDecimalOrdering', 'unicodeCaseFold']);
    return Object.freeze({
        cases: Object.freeze(cases),
        rows: Object.freeze(rows),
        schemaVersion: 'northstar.q1-predicate-parity-corpus/v1',
    });
}
function loadPredicateScenarios() {
    const input = parseJson(scenariosPath);
    assertRecord(input, 'scenarios');
    strict_1.default.equal(input.schemaVersion, 'northstar.q1-predicate-scenarios/v1');
    assertRecord(input.authoring, 'authoring');
    strict_1.default.deepEqual(input.authoring, {
        approvalSubject: 'behavior-not-implementation',
        generator: 'model-assisted',
        judgement: 'deterministic-kernel-evaluation',
        runtimeUse: 'forbidden',
    });
    strict_1.default.ok(Array.isArray(input.scenarios));
    const scenarioIds = new Set();
    const scenarios = input.scenarios.map((candidate, index) => {
        assertRecord(candidate, `scenarios[${String(index)}]`);
        for (const key of [
            'caseId',
            'given',
            'rowId',
            'scenarioId',
            'then',
            'when',
        ]) {
            strict_1.default.equal(typeof candidate[key], 'string', `${key} must be a string`);
        }
        strict_1.default.equal(typeof candidate.expected, 'boolean');
        strict_1.default.equal(scenarioIds.has(String(candidate.scenarioId)), false);
        scenarioIds.add(String(candidate.scenarioId));
        return Object.freeze(candidate);
    });
    strict_1.default.ok(scenarios.length > 0, 'the committed scenario artifact reads zero scenarios');
    return Object.freeze({
        scenarios: Object.freeze(scenarios),
        schemaVersion: 'northstar.q1-predicate-scenarios/v1',
    });
}
function evaluatePredicateCase(candidate, row) {
    const receipt = (0, index_js_1.inspectPredicateForExecution)(candidate.predicate, {
        bindingPosition: 'queryFilter',
        resolveComparison(comparison) {
            const fieldId = comparison.field.targetId;
            if (!Object.hasOwn(row.values, fieldId)) {
                return { presence: 'absent' };
            }
            const left = row.values[fieldId];
            const order = comparePresentValue(fieldId, left, comparison.value);
            return {
                presence: 'present',
                result: {
                    equals: order === 0,
                    greaterThan: order > 0,
                    lessThan: order < 0,
                    notEquals: order !== 0,
                }[comparison.operator],
            };
        },
    });
    strict_1.default.equal(receipt.outcome, 'evaluated');
    strict_1.default.equal(receipt.position, 'queryFilter');
    return receipt.result;
}
function comparePresentValue(fieldId, left, right) {
    if (fieldId === exports.Q1_CORPUS_FIELD_IDS.exactDecimal) {
        strict_1.default.equal(right.kind, 'exactDecimalValue');
        return compareCanonicalDecimals(left, right.value);
    }
    strict_1.default.equal(right.kind, 'textValue');
    if (fieldId === exports.Q1_CORPUS_FIELD_IDS.foldedText) {
        return compareUtf8((0, index_js_1.unicodeCaseFold)(left), (0, index_js_1.unicodeCaseFold)(right.value));
    }
    strict_1.default.equal(fieldId, exports.Q1_CORPUS_FIELD_IDS.binaryText);
    return compareUtf8(left, right.value);
}
function compareCanonicalDecimals(left, right) {
    const leftParts = decimalParts(left);
    const rightParts = decimalParts(right);
    const scale = Math.max(leftParts.fraction.length, rightParts.fraction.length);
    const leftMagnitude = BigInt(`${leftParts.integer}${leftParts.fraction.padEnd(scale, '0')}`);
    const rightMagnitude = BigInt(`${rightParts.integer}${rightParts.fraction.padEnd(scale, '0')}`);
    const leftValue = leftParts.negative ? -leftMagnitude : leftMagnitude;
    const rightValue = rightParts.negative ? -rightMagnitude : rightMagnitude;
    return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
}
function decimalParts(value) {
    const negative = value.startsWith('-');
    const unsigned = negative ? value.slice(1) : value;
    const [integer, fraction = ''] = unsigned.split('.');
    strict_1.default.ok(integer !== undefined && /^\d+$/u.test(integer));
    strict_1.default.ok(/^\d*$/u.test(fraction));
    return { fraction, integer, negative };
}
function compareUtf8(left, right) {
    return Math.sign(Buffer.compare(Buffer.from(left, 'utf8'), Buffer.from(right, 'utf8')));
}
function parseJson(path) {
    return JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
}
function requiredString(value, label) {
    strict_1.default.equal(typeof value, 'string', `${label} must be a string`);
    return value;
}
function assertRecord(value, label) {
    strict_1.default.ok(typeof value === 'object' && value !== null && !Array.isArray(value), `${label} must be an object`);
}
