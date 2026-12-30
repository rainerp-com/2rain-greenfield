"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINK-SET-LATER S2 (A2): the dependents registry is closed. Every key the
 * language declares whose name says it holds a relation must be a segment of
 * a registered path, or be acknowledged here as deliberately unclassified
 * (a link it names then has no set operation). Adding a relation-bearing key
 * to the language therefore forces a decision in
 * `packages/canonical-model/src/link-set-dependents.ts`. Keys whose name does
 * not say "relation" (`field`, `path`, `sourceLink`) are caught at run time by
 * the structural collector instead: unclassified means not emitted.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const link_set_dependents_js_1 = require("../../packages/canonical-model/src/link-set-dependents.js");
const SOURCE = 'packages/canonical-model/src';
/** Container or helper keys that never hold a relation id themselves. */
const ACKNOWLEDGED = {
    // `relations` is the declaration list and the create-step container.
    relations: 'the relation declarations themselves, and nested step lists',
    lineRelations: 'container of line links; each is registered by its own fieldId path',
};
(0, node_test_1.default)('every relation-bearing key of the language is registered or acknowledged (A2)', () => {
    const files = (0, node_fs_1.readdirSync)(SOURCE).filter((file) => file === 'schemas.ts' || file.endsWith('-schema.ts'));
    strict_1.default.ok(files.length > 5, 'the schema sources were found');
    const keys = new Set();
    for (const file of files)
        for (const match of (0, node_fs_1.readFileSync)((0, node_path_1.join)(SOURCE, file), 'utf8').matchAll(/\b([a-zA-Z]*[rR]elation[a-zA-Z]*)\s*:\s*(?:z\b|canonicalId|CanonicalIdSchema|id\b|\w+Schema|\w+\.)/gu))
            keys.add(match[1]);
    const segments = new Set(Object.keys(link_set_dependents_js_1.LINK_DEPENDENT_REGISTRY).flatMap((path) => path.split('.').map((segment) => segment.replace(/\[\]/gu, ''))));
    const missing = [...keys]
        .filter((key) => !segments.has(key) && !Object.hasOwn(ACKNOWLEDGED, key))
        .sort();
    strict_1.default.deepEqual(missing, [], 'a relation-bearing key is neither classified in LINK_DEPENDENT_REGISTRY nor acknowledged');
    for (const [path, rule] of Object.entries(link_set_dependents_js_1.LINK_DEPENDENT_REGISTRY)) {
        strict_1.default.match(path, /^[a-zA-Z]+(?:\[\])?(?:\.[a-zA-Z]+(?:\[\])?)+$/u, path);
        strict_1.default.ok(rule.reason.length > 10, `${path} carries a reason`);
    }
});
/**
 * S2 review G1 (N2): the set's target-read decision has no catch-all. A policy
 * store fault there cannot be injected from a test world without failing the
 * operation's own authorization first, so the guard is on the method itself:
 * any try/catch in it would turn a fault into "that record isn't available".
 */
(0, node_test_1.default)('the link target read check swallows no fault (N2)', () => {
    const source = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-runtime-interpreter.ts', 'utf8');
    const start = source.indexOf('  async #authorizeLinkTargetRead(');
    strict_1.default.ok(start > 0, 'the target read check was found');
    const end = source.indexOf('\n  async #', start + 1);
    const body = source.slice(start, end > start ? end : undefined);
    strict_1.default.ok(body.includes('authorizeCurrentPolicy'), 'the body was cut right');
    strict_1.default.doesNotMatch(body, /\bcatch\s*[({]|\.catch\(/u, 'N2: the link target read check catches a fault and reports it as a decision');
});
