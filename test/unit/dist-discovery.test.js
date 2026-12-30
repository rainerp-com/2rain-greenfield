"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GAP DISCOVERY (DIST-AUDIT-1, 2026-12-10): a wholesale distributor (plumbing
 * and electrical supplies) buys and sells inventory, through big contracts and
 * through cash and card counter sales, using ONLY Customize: the screen forms
 * and the AI drafter. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: every step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path
 * (`applyCustomizationPatches`, publish-time link check on). A refused step is
 * asserted with its CURRENT exact text, so the packet that closes it flips one
 * assertion here and one row in docs/execution/audits/DIST-CUSTOMIZE-GAPS.md.
 * A step that only works as hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it).
 *
 * Compiles run IN PROCESS (`compileCustomizationCandidate`), never in the
 * isolated worker (that worker is at its 90 s product limit). The in-process
 * call passes a sandbox attestation shaped like the worker's; this is a test
 * record, not a product path. Much of distribution is FIRST-PARTY on main
 * (purchase order, receipt, sale order, shipment, inventory posting, price
 * lists, stock counts); a `has` step asserts the owner's screen and operation
 * exist in the shipped release, and the patch steps record what the owner can
 * ADAPT. Probes for kinds that do not exist use plausible names only to read
 * the parser's "unsupported" answer.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const dist_discovery_steps_js_1 = require("../helpers/dist-discovery-steps.js");
const refusalText = (r) => `${r.code}: ${r.message}`;
function hasAll(ids) {
    const pool = new Set();
    for (const key of [
        'entities',
        'operations',
        'surfaces',
        'fields',
        'relations',
    ])
        for (const row of dist_discovery_steps_js_1.base[key])
            for (const v of Object.values(row))
                if (typeof v === 'string' && v.startsWith(`${dist_discovery_steps_js_1.NS}:`))
                    pool.add(v);
    return { missing: ids.filter((id) => !pool.has(`${dist_discovery_steps_js_1.NS}:${id}`)) };
}
function run(step, authored, chain) {
    if (step.has) {
        const { missing } = hasAll(step.has);
        return missing.length
            ? {
                outcome: 'missing',
                text: `not in the shipped release: ${missing.join(', ')}`,
            }
            : { outcome: 'shipped', text: '' };
    }
    const input = step.build(authored);
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status === 'unsupported')
        return { outcome: 'unsupported', text: parsed.message };
    if (parsed.status === 'invalid')
        return { outcome: 'invalid', text: parsed.issues.join(' | ') };
    const applied = (0, index_js_1.applyCustomizationPatches)(dist_discovery_steps_js_1.base, [...chain, parsed.patch], undefined, true);
    if (applied.status === 'applied')
        return {
            outcome: 'accepted',
            text: '',
            next: applied.authored,
            patch: parsed.patch,
        };
    if (applied.status === 'refused')
        return { outcome: 'refused', text: refusalText(applied) };
    return { outcome: 'unsupported', text: applied.message };
}
function compileInProcess(chain) {
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: dist_discovery_steps_js_1.acknowledgement,
        base: dist_discovery_steps_js_1.base,
        chain,
        parent: dist_discovery_steps_js_1.tip,
        sandbox: dist_discovery_steps_js_1.IN_PROCESS,
    });
    return result.status === 'compiled' ? 'compiled' : JSON.stringify(result);
}
(0, node_test_1.default)('a wholesale distributor, built step by step through Customize', async (t) => {
    let authored = dist_discovery_steps_js_1.base;
    const chain = [];
    for (const step of dist_discovery_steps_js_1.STEPS) {
        const idKey = step.id.split(' ')[0];
        if ((process.env.DIST_SKIP ?? '').split(',').includes(idKey))
            continue;
        await t.test(step.id, () => {
            const result = run(step, authored, chain);
            let compiled = '';
            if (result.outcome === 'accepted' &&
                (step.compile || process.env.DIST_DUMP)) {
                compiled = compileInProcess([...chain, result.patch]);
            }
            if (process.env.DIST_DUMP)
                (0, node_fs_1.appendFileSync)(process.env.DIST_DUMP, `${JSON.stringify({ id: idKey, outcome: result.outcome, text: result.text, compile: compiled.slice(0, 600), drafter: step.kind === 'has' ? null : kindDrafter(step) })}\n`);
            strict_1.default.equal(result.outcome, step.expect, `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`);
            strict_1.default.equal(result.text, step.text, `${step.id}: refusal text changed`);
            if (step.kind !== 'has')
                strict_1.default.equal(kindDrafter(step), step.registered ?? step.drafter, `${step.id}: drafter coverage of ${kindName(step)} changed`);
            if (step.compile)
                strict_1.default.ok(compiled === step.compile || compiled.includes(step.compile), `${step.id}: ${compiled.slice(0, 600)}`);
            if (result.outcome === 'accepted' &&
                step.keep !== false &&
                (!step.compile || compiled === 'compiled')) {
                authored = result.next;
                chain.push(result.patch);
            }
        });
    }
    await t.test('everything accepted compiles together, in process', () => {
        strict_1.default.equal(compileInProcess(chain), 'compiled');
    });
    await t.test('COMPILE-PERF-2: the whole chain compiles in the isolated worker to the same bytes on the fast and the reference path', () => (0, compile_step_identity_js_1.assertSameAsReferencePath)({
        acknowledgement: dist_discovery_steps_js_1.acknowledgement,
        base: dist_discovery_steps_js_1.base,
        chain,
        startAt: chain.length - 1,
        tip: (0, index_js_1.serializeRelease)(dist_discovery_steps_js_1.tip),
    }));
    await t.test('COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path', async () => {
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)({
            acknowledgement: dist_discovery_steps_js_1.acknowledgement,
            base: dist_discovery_steps_js_1.base,
            chain,
            tip: (0, index_js_1.serializeRelease)(dist_discovery_steps_js_1.tip),
        });
    });
});
function kindName(step) {
    return step.kind.startsWith('none exists')
        ? ''
        : step.kind.split(/[ (]/u)[0];
}
function kindDrafter(step) {
    const kind = kindName(step);
    return kind !== '' && (0, index_js_1.isDrafterKind)(kind);
}
