"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GAP DISCOVERY (HANDYMAN-AUDIT-1, 2026-12-10): a handyman / appliance repair
 * business (customer calls or books online; a job with the customer's address and
 * appliance; technician scheduling by skill and area; travel; diagnosis; an
 * estimate the customer approves; parts from the van or ordered; return visit;
 * labour by time clock; photos; customer signature; invoice and payment on site;
 * warranty and callback jobs at no charge; maintenance plans; reminders and
 * reviews; parts sold over the counter) builds it ENTIRELY through Customize,
 * from `origin/main`. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: each step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path (`applyCustomizationPatches`
 * with the publish-time link check); a step marked `compile` also runs the real
 * compiler IN PROCESS (no isolated worker: that one is at its 90 s product limit).
 * A refusal is asserted with its CURRENT text, so the packet that closes it flips
 * one assertion here and one row in docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md.
 * A step that only works by hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it). A RECORD, not a feature test; probes for
 * kinds that do not exist use plausible names only to read the parser's answer.
 *
 * In-process compile: the compiler admits tenant-authored input only under a
 * declared isolated-compile attestation. `ATTESTATION` below declares the caps
 * for this test's own fixed, repository-owned input (never tenant input); it is
 * test-only and the production gate (`customization-sandbox-boundary.test.ts`,
 * which scans `apps/` and `packages/`) is untouched.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const handyman_discovery_steps_js_1 = require("../helpers/handyman-discovery-steps.js");
const refusalText = (r) => `${r.code}: ${r.message}`;
function run(step, authored, chain) {
    let input;
    try {
        input = step.build(authored, chain);
    }
    catch (error) {
        // A drafter helper that refuses in words is a refusal at the owner's screen.
        return { outcome: 'refused', text: error.message };
    }
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status === 'unsupported')
        return { outcome: 'unsupported', text: parsed.message };
    if (parsed.status === 'invalid')
        return { outcome: 'invalid', text: parsed.issues.join(' | ') };
    const applied = (0, index_js_1.applyCustomizationPatches)(handyman_discovery_steps_js_1.base, [...chain, parsed.patch], undefined, true);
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
(0, node_test_1.default)('a handyman / appliance repair business, built step by step through Customize', async (t) => {
    let authored = handyman_discovery_steps_js_1.base;
    const chain = [];
    for (const step of handyman_discovery_steps_js_1.STEPS) {
        const idKey = step.id.split(' ')[0];
        if ((process.env.HANDY_SKIP ?? '').split(',').includes(idKey))
            continue;
        await t.test(step.id, () => {
            const result = run(step, authored, chain);
            if (process.env.HANDY_DUMP)
                (0, node_fs_1.appendFileSync)(process.env.HANDY_DUMP, `#### ${step.id}\n   ${result.outcome} | ${result.text}\n`);
            if (process.env.HANDY_DUMP && step.text === 'DUMMY')
                return;
            strict_1.default.equal(result.outcome, step.expect, `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`);
            strict_1.default.equal(result.text, step.text, `${step.id}: refusal text changed`);
            const kind = step.kind.startsWith('none exists')
                ? ''
                : step.kind.split(/[ (]/u)[0];
            strict_1.default.equal(kind !== '' && (0, index_js_1.isDrafterKind)(kind), step.registered ?? step.drafter, `${step.id}: drafter coverage of ${kind || 'a missing kind'} changed`);
            let compileFailed = false;
            if (result.outcome === 'accepted' && step.compile) {
                const got = (0, handyman_discovery_steps_js_1.compileHere)([...chain, result.patch]);
                if (process.env.HANDY_DUMP)
                    (0, node_fs_1.appendFileSync)(process.env.HANDY_DUMP, `   compile: ${got.slice(0, 600)}\n`);
                compileFailed = got !== 'compiled';
                if (step.compile === 'compiled')
                    strict_1.default.equal(got, 'compiled', step.id);
                else
                    strict_1.default.ok(got.includes(step.compile), `${step.id}: ${got.slice(0, 600)}`);
            }
            if (result.outcome === 'accepted' &&
                step.keep !== false &&
                !compileFailed) {
                authored = result.next;
                chain.push(result.patch);
            }
        });
    }
    await t.test('H15 why: the Job list shows 16 columns (the cap), and the Technician link, made after the others, is not one of them', () => {
        const surface = authored.surfaces.find((x) => x.surfaceId === `${handyman_discovery_steps_js_1.NS}:surface.custom_job_list`);
        const columns = (surface?.list).columns.map((c) => c.field);
        strict_1.default.equal(columns.length, 16, 'LIST_COLUMN_DISPLAY_LIMIT');
        strict_1.default.ok(!columns.includes((0, handyman_discovery_steps_js_1.rel)('job_technician')));
    });
    await t.test('H43 reminders and review requests: the AI drafter can write a workflow (date and move triggers) but the one member that sends anything emails a document after a person’s yes', () => {
        strict_1.default.ok((0, index_js_1.isDrafterKind)('saveWorkflow'));
        const sends = index_js_1.CUSTOMIZATION_PATCH_KINDS.filter((kind) => /message|notif|sms|email|remind|review|send/iu.test(kind));
        strict_1.default.deepEqual(sends, 
        // SEND-MAIL-1, H43/H44 looked at again: it sends a document and the
        // reminder of an unpaid one, never a booking reminder, a review request
        // or a message per type. Those are still missing.
        ['declareDocumentEmail'], 'a member that sends a customer message now exists: re-run H43/H44');
        strict_1.default.ok(handyman_discovery_steps_js_1.base.workflows === undefined || Array.isArray(handyman_discovery_steps_js_1.base.workflows));
    });
    await t.test('everything accepted compiles together (in process)', () => {
        strict_1.default.equal((0, handyman_discovery_steps_js_1.compileHere)(chain), 'compiled');
    });
    await t.test('COMPILE-PERF-2: the whole chain compiles in the isolated worker to the same bytes on the fast and the reference path', () => (0, compile_step_identity_js_1.assertSameAsReferencePath)({
        acknowledgement: handyman_discovery_steps_js_1.acknowledgement,
        base: handyman_discovery_steps_js_1.base,
        chain,
        startAt: chain.length - 1,
        tip: (0, index_js_1.serializeRelease)(handyman_discovery_steps_js_1.tip),
    }));
    await t.test('COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path', async () => {
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)({
            acknowledgement: handyman_discovery_steps_js_1.acknowledgement,
            base: handyman_discovery_steps_js_1.base,
            chain,
            tip: (0, index_js_1.serializeRelease)(handyman_discovery_steps_js_1.tip),
        });
    });
});
