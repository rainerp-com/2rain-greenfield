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
 * CHANGE-KIND-SCAFFOLD-1: scripts/new-change-kind.mjs still finds every
 * insertion anchor (a dry run writes nothing), names a kind consistently,
 * refuses a name that is not a change kind, and decides nothing a gate
 * checks: it writes no eval-case exception, no repairable expectation and
 * no "AI may repair" default, and its scaffold is unfinished by the
 * descriptor gate's own test.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
// @ts-expect-error -- a plain ES module script without type declarations.
const generator = __importStar(require("../../scripts/new-change-kind.mjs"));
const { descriptorFile, insertions, names, nextSteps } = generator;
const run = (...args) => (0, node_child_process_1.spawnSync)(process.execPath, ['scripts/new-change-kind.mjs', ...args], {
    encoding: 'utf8',
});
(0, node_test_1.default)('a dry run finds every insertion anchor and writes nothing', () => {
    const result = run('declareExampleThing', '--title', 'Example thing', '--dry-run');
    strict_1.default.equal(result.status, 0, result.stderr);
    const creates = result.stdout.match(/^ {2}create /gmu) ?? [];
    const edits = result.stdout.match(/^ {2}edit {3}/gmu) ?? [];
    strict_1.default.equal(creates.length, 4, result.stdout);
    strict_1.default.equal(edits.length, 6, result.stdout);
    strict_1.default.match(result.stdout, /CUSTOMIZE_EXAMPLE_THING_INVALID/u);
    const status = (0, node_child_process_1.spawnSync)('git', ['status', '--porcelain', '--', '.'], {
        encoding: 'utf8',
    }).stdout;
    strict_1.default.doesNotMatch(status, /example-thing/u);
});
(0, node_test_1.default)('a kind is named consistently', () => {
    strict_1.default.deepEqual(names('declareRecordTag', 'Record tag'), {
        kind: 'declareRecordTag',
        pascal: 'RecordTag',
        camel: 'recordTag',
        slug: 'declare-record-tag',
        title: 'Record tag',
        code: 'CUSTOMIZE_RECORD_TAG_INVALID',
        descriptor: 'recordTagKind',
        targetKey: 'recordTagOffers',
    });
});
(0, node_test_1.default)('a name that is not a change kind is refused', () => {
    const result = run('recordTag', '--dry-run');
    strict_1.default.notEqual(result.status, 0);
    strict_1.default.match(result.stderr, /add<Thing> or declare<Thing>/u);
});
/** The only files the generator may edit: type authority and coverage rows. */
const MAY_EDIT = new Set([
    'packages/customization/src/change-kinds/index.ts',
    'packages/customization/src/patch.ts',
    'packages/customization/src/apply/shared.ts',
    'packages/customization/src/targets.ts',
    'test/unit/customization-upgrade.test.ts',
    'docs/execution/audits/AI-COVERAGE.md',
]);
(0, node_test_1.default)('the generator writes no gate waiver: no eval-case exception, no repairable expectation', () => {
    const n = names('declareRecordTag', 'Record tag');
    const steps = insertions(n, 'DECLARE-RECORD-TAG-1');
    const edited = [...new Set(steps.map((step) => step.file))];
    strict_1.default.deepEqual(edited.filter((file) => !MAY_EDIT.has(file)), [], 'the generator edits a gate (an eval-case exception or EXPECTED_REPAIRABLE is a decision a person makes)');
    for (const step of steps)
        strict_1.default.doesNotMatch(`${step.text ?? ''}${step.replace ?? ''}`, /EVAL_CASE_EXCEPTIONS|since: '|CUSTOMIZE_RECORD_TAG_INVALID: (true|false)/u);
    const next = nextSteps(n);
    strict_1.default.match(next, /EXPECTED_REPAIRABLE/u);
    strict_1.default.match(next, /EVAL_CASE_EXCEPTIONS/u);
});
(0, node_test_1.default)('the scaffold does not let the AI drafter repair by default', () => {
    const text = descriptorFile(names('declareRecordTag', 'Record tag'));
    strict_1.default.match(text, /\n {4}repairable: false,\n/u);
    strict_1.default.doesNotMatch(text, /repairable: true/u);
});
(0, node_test_1.default)('the scaffold is unfinished by the descriptor gate until a person finishes it', () => {
    const text = descriptorFile(names('declareRecordTag', 'Record tag'));
    strict_1.default.match(text, /apply: unfinishedApply\(/u);
    strict_1.default.match(text, /guidance:\s+'TODO: /u);
    strict_1.default.match(text, /TODO: state every refusal apply produces\./u);
});
