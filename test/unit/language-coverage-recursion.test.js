"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const language_conformance_ledger_js_1 = require("../helpers/language-conformance-ledger.js");
const language_coverage_decisions_js_1 = require("../helpers/language-coverage-decisions.js");
const language_coverage_regenerate_js_1 = require("../helpers/language-coverage-regenerate.js");
const language_coverage_reference_walk_js_1 = require("../helpers/language-coverage-reference-walk.js");
const language_coverage_walk_js_1 = require("../helpers/language-coverage-walk.js");
/**
 * COVERAGE-RECURSION-1: the language-coverage walk is finite and exact for a
 * recursive definition, and identical to the walk it replaces everywhere
 * else. The rule is stated at `walkClosedAxes`.
 */
const FIXTURE_ROOT = 'test/fixtures/language-coverage-recursion';
const SPECIFICATIONS = [
    'authoredLanguage',
    'loweredStorage',
];
function obligationIds(specification, axes) {
    return axes
        .flatMap((axis) => axis.values.map((value) => `${specification}:${axis.axis}=${(0, language_coverage_walk_js_1.stableStringify)(value)}`))
        .sort();
}
function underAny(prefixes) {
    return (axis) => prefixes.some((prefix) => axis === prefix ||
        axis.startsWith(`${prefix}.`) ||
        axis.startsWith(`${prefix}[`));
}
/**
 * The obligations outside every recursive definition, derived by the new
 * walk and by the reference (pre-packet) walk with those definitions pruned.
 */
function outsideRecursion(root) {
    const { checker, roots } = (0, language_conformance_ledger_js_1.languageCoverageRootTypes)((0, node_path_1.resolve)(root));
    return SPECIFICATIONS.map((specification) => {
        const walked = (0, language_coverage_walk_js_1.walkClosedAxes)(checker, roots[specification], specification);
        const targets = [
            ...new Set(walked.recursion.map((position) => position.targetAxis)),
        ];
        const recursive = underAny(targets);
        // The types the reference walk finds where it is pruned, by axis.
        const prunedTypes = new Map();
        const reference = (0, language_coverage_reference_walk_js_1.referenceClosedAxes)(checker, roots[specification], specification, recursive, (axis, type) => {
            prunedTypes.set(axis, [...(prunedTypes.get(axis) ?? []), type]);
        }).filter((axis) => !recursive(axis.axis));
        return {
            // Each region pruned from the comparison (an outermost recursive
            // definition) must be a real cycle by a test that shares nothing with
            // the new walk's re-entry rule.
            falselyRecursive: targets.filter((target) => !targets.some((outer) => outer !== target && underAny([outer])(target)) &&
                !(prunedTypes.get(target) ?? []).some((type) => (0, language_coverage_reference_walk_js_1.someMemberReachesItself)(checker, type))),
            reference: obligationIds(specification, reference),
            specification,
            walked: obligationIds(specification, walked.axes.filter((axis) => !recursive(axis.axis))),
        };
    });
}
const digest = (ids) => (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(ids)).digest('hex');
(0, node_test_1.default)('outside every recursive definition the walk derives exactly the reference walk', () => {
    // Measured on the parent of the UNIVERSAL-CALCULATIONS-1 merge (0d8bf627e),
    // where the reference walk still finishes unpruned: 3,651 authored and 269
    // lowered obligations, identical sets (see the packet record). Here the
    // same comparison runs on the current language every time.
    for (const { falselyRecursive, reference, specification, walked, } of outsideRecursion('.')) {
        strict_1.default.ok(walked.length > 0, `${specification}: nothing outside recursion`);
        strict_1.default.deepEqual(falselyRecursive, [], `${specification}: credited as recursive without a cycle`);
        strict_1.default.equal(digest(walked), digest(reference), `${specification}: the non-recursive obligation set moved: ${JSON.stringify({
            added: walked.filter((id) => !reference.includes(id)).slice(0, 5),
            dropped: reference.filter((id) => !walked.includes(id)).slice(0, 5),
        })}`);
    }
});
function fixtureLedger() {
    return (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)((0, node_path_1.resolve)(FIXTURE_ROOT));
}
(0, node_test_1.default)('a recursive language owes each term kind once per position, and every position is decided', () => {
    const ledger = fixtureLedger();
    const decided = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(FIXTURE_ROOT, 'decided-obligations.json'), 'utf8')).obligations;
    const derived = ledger.obligations.map((obligation) => obligation.id);
    strict_1.default.deepEqual({
        undecided: derived.filter((id) => !decided.includes(id)),
        vanished: decided.filter((id) => !derived.includes(id)),
    }, { undecided: [], vanished: [] }, 'the fixture language owes an obligation no decision names, or a decided one vanished');
    strict_1.default.equal(new Set(derived).size, derived.length);
    // Root position, every parent kind and slot, the optional slot, the
    // mutually recursive condition, and its own self-recursion.
    for (const axis of [
        '$.calculations[].expression.kind',
        '$.calculations[].expression.$operandOf(add).left.$term',
        '$.calculations[].expression.$operandOf(round).operand.$term',
        '$.calculations[].expression.$operandOf(conditional).fallback.$term',
        '$.calculations[].expression.when.kind',
        '$.calculations[].expression.when.$operandOf(compare).right.$term',
        '$.calculations[].expression.when.$operandOf(any).terms[].$term',
    ]) {
        strict_1.default.ok(ledger.axes.some((entry) => entry.axis === axis), `missing position ${axis}`);
    }
});
(0, node_test_1.default)('a union whose member holds a sibling member is not recursion: walked as before', () => {
    for (const { falselyRecursive, reference, specification, walked, } of outsideRecursion(FIXTURE_ROOT)) {
        strict_1.default.deepEqual(falselyRecursive, [], specification);
        strict_1.default.deepEqual(walked, reference, specification);
    }
    const ledger = fixtureLedger();
    strict_1.default.ok(ledger.axes.some((axis) => axis.axis === '$.shapes[].inner.target'), 'the sibling slot was credited as recursion instead of walked');
    strict_1.default.ok(!(ledger.recursion ?? []).some((position) => position.axis.startsWith('$.shapes')));
});
(0, node_test_1.default)('observation reads a recursive term at every depth through its positions', () => {
    const ledger = fixtureLedger();
    const literal = (value) => ({ kind: 'literal', value });
    const deep = {
        calculations: [
            {
                expression: {
                    kind: 'round',
                    rounding: 'floor',
                    operand: {
                        kind: 'add',
                        left: literal('1'),
                        right: {
                            kind: 'conditional',
                            when: {
                                kind: 'all',
                                terms: [
                                    {
                                        kind: 'compare',
                                        operator: 'lessThan',
                                        left: literal('1'),
                                        right: {
                                            kind: 'round',
                                            rounding: 'halfEven',
                                            operand: literal('2'),
                                        },
                                    },
                                ],
                            },
                            then: literal('3'),
                            else: literal('4'),
                        },
                    },
                },
            },
        ],
        mode: 'draft',
        shapes: [],
    };
    const observed = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: [deep],
        storageTargets: [{ archiveBehavior: 'restrict' }],
    });
    const at = (axis, value) => `authoredLanguage:$.calculations[].expression${axis}=${JSON.stringify(value)}`;
    for (const id of [
        at('.kind', 'round'),
        at('.$operandOf(round).operand.$term', 'add'),
        at('.$operandOf(add).right.$term', 'conditional'),
        at('.when.$operandOf(all).terms[].$term', 'compare'),
        at('.when.$operandOf(compare).right.$term', 'round'),
        // A natural axis below the definition reads its nested instances too:
        // the halfEven rounding stands three levels down.
        at('.rounding', 'halfEven'),
        at('.when.operator', 'lessThan'),
    ]) {
        strict_1.default.ok(observed.has(id), `not observed: ${id}`);
    }
    for (const id of [
        at('.$operandOf(add).left.$term', 'add'),
        at('.when.$operandOf(any).terms[].$term', 'compare'),
        at('.$operandOf(conditional).fallback.$term', 'literal'),
    ]) {
        strict_1.default.ok(!observed.has(id), `observed without an instance: ${id}`);
    }
});
(0, node_test_1.default)('every obligation kind the language derives is named by a reviewed decision', () => {
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)((0, node_path_1.resolve)('.'));
    const reviewed = new Set((0, language_coverage_decisions_js_1.readReviewedCoverageDecisions)((0, node_path_1.resolve)('.')).obligationKinds);
    const undecided = (0, language_coverage_regenerate_js_1.languageCoverageObligationKinds)(ledger).filter((kind) => !reviewed.has(kind));
    strict_1.default.deepEqual(undecided, [], `obligation kinds no decision names: ${undecided.join(', ')}`);
    strict_1.default.ok((ledger.recursion ?? []).length > 0, 'the language has recursive definitions');
});
