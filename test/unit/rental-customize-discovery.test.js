"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GAP DISCOVERY (owner ruling 2026-12-06): the rental + repair walkthrough
 * authored ENTIRELY through Customize. Starting from the first-party authored
 * package (the base every Customize test uses), each step an owner would take
 * is run through the real parser (`parseCustomizationPatch`), the real apply
 * path (`applyCustomizationPatches`) and, for everything accepted together,
 * the real isolated compile (`compileInSandbox`).
 *
 * This is a RECORD, not a feature test. An accepted step is asserted accepted;
 * a step the platform cannot author is asserted refused with its CURRENT
 * refusal text. When a packet adds a member, the matching assertion flips and
 * this file and docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md are updated
 * together. Probes for kinds that do not exist use plausible names only to read
 * the parser's "unsupported" answer; they are not planned member names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const discovery_step_js_1 = require("../helpers/discovery-step.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const html_js_1 = require("../../apps/web/src/html.js");
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const rental_discovery_steps_js_1 = require("../helpers/rental-discovery-steps.js");
const refusalText = (r) => `${r.code}: ${r.message}`;
function run(step, authored, chain) {
    const input = step.build(authored, chain);
    if (input.kind === 'drafterRefused')
        return {
            outcome: 'refused',
            text: String(input.message),
        };
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    if (parsed.status === 'unsupported')
        return { outcome: 'unsupported', text: parsed.message };
    if (parsed.status === 'invalid')
        return { outcome: 'invalid', text: parsed.issues.join(' | ') };
    // The publish path replays the chain and checks the last change's links
    // (`checkLinksOnLastChange`), so a later link is refused as it is in the app.
    const applied = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...chain, parsed.patch], undefined, true);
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
(0, node_test_1.default)('the rental + repair walkthrough, built step by step through Customize', async (t) => {
    let authored = rental_discovery_steps_js_1.base;
    const chain = [];
    /** Accepted probes not applied to the tenant, by step ID prefix. */
    const probes = new Map();
    for (const step of rental_discovery_steps_js_1.STEPS) {
        await t.test(step.id, async () => {
            const result = run(step, authored, chain);
            strict_1.default.equal(result.outcome, step.expect, `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`);
            strict_1.default.equal(result.text, step.text, `${step.id}: refusal text changed`);
            // The drafter proposes exactly the kinds in its registry (two-stage
            // drafter, ai-draft-kinds.ts); a step with no kind cannot be proposed.
            const kind = step.kind.startsWith('none exists')
                ? ''
                : step.kind.split(/[ (]/u)[0];
            (0, discovery_step_js_1.checkDiscoveryStep)(t, step, kind, kind !== '' && (0, index_js_2.isDrafterKind)(kind));
            if (step.id.startsWith('S36b ')) {
                const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored));
                strict_1.default.deepEqual(targets.lineBilling, (0, index_js_2.customizationTargets)(authored).lineBilling, 'Live billing catalog differs from authored choices');
                const mapping = targets.lineBilling?.find((t) => t.source === (0, rental_discovery_steps_js_1.ent)('repair_order') &&
                    t.document === (0, rental_discovery_steps_js_1.ent)('invoice') &&
                    t.customer === (0, rental_discovery_steps_js_1.rel)('repair_order_customer') &&
                    t.amount === (0, rental_discovery_steps_js_1.fld)('repair_order_lines_amount'));
                strict_1.default.ok(mapping, 'Repair amount was not offered for billing');
                const drafted = [];
                const service = {
                    targets: () => Promise.resolve(targets),
                    status: () => Promise.resolve({
                        activeChain: [],
                        activeFence: 1,
                        upgrades: [],
                        upgradeRefusal: null,
                        activeReleaseId: 'r',
                        patches: [],
                        rollbackAvailable: false,
                    }),
                    draft: (input) => {
                        drafted.push(input);
                        return Promise.resolve({
                            status: 'drafted',
                            canonicalDiffDigest: 'c'.repeat(64),
                            patchId: '11111111-1111-4111-8111-111111111111',
                            releaseId: 'r',
                            releaseRoot: 'b'.repeat(64),
                            renderedDigest: 'd'.repeat(64),
                            renderedDiff: 'drafted',
                            revisionId: 'v',
                            reused: false,
                        });
                    },
                };
                const url = 'http://local/?customize';
                const overview = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null);
                strict_1.default.match(overview.html, /Bill lines on an invoice/u, 'Missing owner billing form');
                const billMapping = (0, index_js_2.lineBillingKey)(mapping);
                strict_1.default.ok(overview.html.includes((0, html_js_1.escapeHtml)(billMapping)), 'Unselectable billing rule');
                const submit = (key) => (0, customize_screen_js_1.renderCustomizeScreen)(service, url, {
                    action: 'draft',
                    kind: 'declareDocumentGeneration',
                    billMapping: key,
                    // INVOICE-WORDS-1: the walkthrough's rule was chosen without words.
                    billWords: 'none',
                    label: 'Bill repair lines',
                });
                await submit((0, index_js_2.lineBillingKey)({ ...mapping, amount: (0, rental_discovery_steps_js_1.fld)('repair_order_lines_qty') }));
                strict_1.default.equal(drafted.length, 0, 'Accepted an unlisted billing amount');
                const page = await submit(billMapping);
                strict_1.default.equal(page.statusCode, 200, page.html.slice(-300));
                strict_1.default.match(page.html, /separate invoice for this record/u);
                strict_1.default.deepEqual(drafted, [result.patch], 'Owner form must draft the exact compiled invoice rule');
            }
            if (result.outcome === 'accepted' && step.keep !== false) {
                authored = result.next;
                chain.push(result.patch);
            }
            else if (result.outcome === 'accepted')
                probes.set(step.id.split(' ')[0], result.patch);
        });
    }
    await t.test('first-party prerequisites the walkthrough relies on', () => {
        // X6-W2: the party already carries a Worker role, so a technician is a
        // party, not a tenant record type; the account link itself is made by the
        // identity process (S15), never by Customize.
        const roleKind = rental_discovery_steps_js_1.base.fields.find((f) => f.fieldId === `${rental_discovery_steps_js_1.NS}:field.party_role_kind`);
        const labels = roleKind.fieldType.options.map((o) => o.label);
        strict_1.default.ok(labels.includes('Worker'), 'party role Worker is gone');
        // The base has no booking operation of its own: only the class
        // declarations (S11, S12) and the truck role (S13) create them.
        strict_1.default.ok(!JSON.stringify(rental_discovery_steps_js_1.base).includes('"booking"'), 'the base now declares a booking binding');
    });
    let whole;
    // COMPILE-PERF-2: the whole chain compiles from the tip in one request
    // (an empty cache); each probe then compiles only its own new steps on top
    // of the cached chain, as the service's step cache does.
    const steps = (0, index_js_2.createSandboxStepCache)(256);
    await t.test('everything accepted compiles in the isolated worker', async () => {
        const result = await (0, index_js_2.compileInSandboxWithStepCache)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: rental_discovery_steps_js_1.base,
            chain,
            tip: (0, index_js_2.serializeRelease)(rental_discovery_steps_js_1.tip),
        }, steps);
        whole = result;
        strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
    });
    await t.test('LINKED-STEP-S2: the Return linked step (unit check-in) compiles beside the Hand over step', async () => {
        // A probe in its own compile, so the shared chain (and every other
        // probe's compile) stays the size it was before slice 2.
        const result = await (0, index_js_2.compileInSandboxWithStepCache)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: rental_discovery_steps_js_1.base,
            chain: [...chain, probes.get('S42')],
            tip: (0, index_js_2.serializeRelease)(rental_discovery_steps_js_1.tip),
        }, steps);
        strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
    });
    await t.test('BILLING-BINDINGS: the quote binding compiles; Generate charges onto the invoice made in an earlier change compiles, its Name relaxed in place', async () => {
        const compile = (probe) => (0, index_js_2.compileInSandboxWithStepCache)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: rental_discovery_steps_js_1.base,
            // Exercise return and invoice drafting on one release, alongside
            // the inspection, repair order and confirmed parts withdrawal.
            chain: [
                ...chain,
                ...(probe === 'S22' ? [probes.get('S42')] : []),
                probes.get(probe),
            ],
            tip: (0, index_js_2.serializeRelease)(rental_discovery_steps_js_1.tip),
        }, steps);
        const quote = await compile('S18');
        strict_1.default.equal(quote.status, 'compiled', JSON.stringify(quote.status === 'compiled' ? '' : quote).slice(0, 2000));
        // S19 created the invoice in its own change, so it is live by S22.
        // BILLING-BINDINGS-1B: making its Name optional is planned as one
        // `relaxNotNull` (DROP NOT NULL; stored names are kept), not refused.
        const drafts = await compile('S22');
        strict_1.default.equal(drafts.status, 'compiled', JSON.stringify(drafts.status === 'compiled' ? '' : drafts).slice(0, 2000));
    });
    await t.test('COMPILE-PERF-1: the last step of the whole walkthrough compiles to identical bytes on the reference path', async () => {
        // The reference path is the pre-COMPILE-PERF-1 composition (no native
        // canonicalize, no normalize or canonical-text cache, the original
        // derivation check, no shared artifact entries), switched on in the
        // isolated worker's own environment only.
        strict_1.default.equal(whole?.status, 'compiled');
        const steps = whole.status === 'compiled' ? whole.steps : [];
        strict_1.default.equal(steps.length, chain.length);
        const reference = await (0, index_js_2.compileInSandbox)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: rental_discovery_steps_js_1.base,
            chain,
            startAt: chain.length - 1,
            tip: steps.at(-2).release,
        }, {
            launch: (path, execArgv, environment) => (0, node_child_process_1.fork)(path, [], {
                env: { ...environment, NORTH_STAR_COMPILE_REFERENCE_PATH: '1' },
                execArgv: [...execArgv],
                serialization: 'advanced',
                stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
            }),
        });
        strict_1.default.equal(reference.status, 'compiled');
        const [step] = reference.status === 'compiled' ? reference.steps : [];
        strict_1.default.equal(JSON.stringify(step.release), JSON.stringify(steps.at(-1).release), 'the release bytes differ between the reference and the fast path');
        strict_1.default.deepEqual(step, steps.at(-1));
    });
    await t.test('COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path', async () => {
        strict_1.default.equal(whole?.status, 'compiled');
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)({ acknowledgement: rental_discovery_steps_js_1.acknowledgement, base: rental_discovery_steps_js_1.base, chain, tip: (0, index_js_2.serializeRelease)(rental_discovery_steps_js_1.tip) }, whole.status === 'compiled' ? whole.steps : undefined);
    });
});
(0, node_test_1.default)('invoice picker and approval distinguish customer links beyond the list columns', () => {
    const labels = [
        'Agent',
        'Insurer',
        'Receiver',
        'Supervisor',
        'Bill to',
        'Ship to',
    ];
    const setup = rental_discovery_steps_js_1.STEPS.filter((s) => /^S(19|20|21) /u.test(s.id)).map((s) => index_js_2.CustomizationPatchSchema.parse(s.build(rental_discovery_steps_js_1.base, [])));
    const input = index_js_2.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [
            (0, rental_discovery_steps_js_1.record)('Repair', [
                { label: 'Currency', type: 'currency' },
                ...Array.from({ length: 14 }, (_, i) => ({
                    label: 'Note ' + String(i + 1),
                    type: 'text',
                })),
            ]),
            {
                kind: 'addLineTable',
                entity: (0, rental_discovery_steps_js_1.ent)('repair'),
                label: 'Lines',
                fields: [
                    { label: 'Part', type: 'text' },
                    { label: 'Amount', ...rental_discovery_steps_js_1.money },
                ],
            },
            ...labels.map((label) => ({
                kind: 'addLink',
                entity: (0, rental_discovery_steps_js_1.ent)('repair'),
                label,
                target: rental_discovery_steps_js_1.PARTY,
                required: false,
            })),
        ],
    });
    const ready = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...setup, input]);
    strict_1.default.equal(ready.status, 'applied');
    const from = (0, index_js_1.normalizeApplicationPackage)(ready.authored);
    const targets = (0, index_js_2.customizationTargets)(from).lineBilling ?? [];
    const colliding = JSON.parse(JSON.stringify(from).replaceAll('"Ship to"', '"Bill to"'));
    const remaining = (0, index_js_2.customizationTargets)(colliding).lineBilling ?? [];
    strict_1.default.ok(remaining.some((t) => t.customer === (0, rental_discovery_steps_js_1.rel)('repair_agent')), 'Unrelated customer choice was hidden');
    strict_1.default.ok(!remaining.some((t) => [(0, rental_discovery_steps_js_1.rel)('repair_bill_to'), (0, rental_discovery_steps_js_1.rel)('repair_ship_to')].includes(t.customer)), 'Indistinguishable customers were listed');
    for (const label of ['Bill to', 'Ship to']) {
        const id = (0, rental_discovery_steps_js_1.rel)('repair_' + label.toLowerCase().replace(' ', '_'));
        const choice = targets.find((t) => t.customer === id);
        strict_1.default.ok(choice, 'Missing customer option ' + label);
        strict_1.default.ok(choice.description.includes(label), 'Billing picker lost the customer link label');
        const { member } = (0, index_js_2.draftLineBilling)(targets, (0, index_js_2.lineBillingKey)(choice), 'Bill repair');
        const applied = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, [...setup, input, member]);
        strict_1.default.equal(applied.status, 'applied');
        const review = (0, index_js_2.renderReleaseDiff)({
            diff: { changes: [] },
            from: from,
            to: (0, index_js_1.normalizeApplicationPackage)(applied.authored),
            storage: [],
        }).text;
        strict_1.default.ok(review.includes('for its “' + label + '”'), 'Billing approval lost the customer link label');
    }
});
(0, node_test_1.default)('one billing picker handles project milestones and freight charges in the same workspace', () => {
    const setup = rental_discovery_steps_js_1.STEPS.filter((s) => /^S(19|20|21) /u.test(s.id)).map((s) => index_js_2.CustomizationPatchSchema.parse(JSON.parse(JSON.stringify(s.build(rental_discovery_steps_js_1.base, []))
        .replaceAll('custom_invoice', 'custom_fee_note')
        .replaceAll('"Invoice"', '"Fee note"'))));
    const sources = [
        ['Project', 'Milestones', 'Client', 'Fee'],
        ['Consignment', 'Charges', 'Shipper', 'Freight'],
    ];
    const declarations = sources.map(([label, lines, customer, amount]) => index_js_2.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [
            (0, rental_discovery_steps_js_1.record)(label, [{ label: 'Settlement', type: 'currency' }]),
            {
                kind: 'addLink',
                entity: (0, rental_discovery_steps_js_1.ent)(label.toLowerCase()),
                label: customer,
                target: rental_discovery_steps_js_1.PARTY,
                required: true,
            },
            {
                kind: 'addLineTable',
                entity: (0, rental_discovery_steps_js_1.ent)(label.toLowerCase()),
                label: lines,
                fields: [
                    { label: 'Description', type: 'text' },
                    {
                        label: amount,
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Settlement' },
                    },
                ],
            },
        ],
    }));
    const chain = [...setup, ...declarations];
    for (const [label, lines, customer, amount] of sources) {
        const ready = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, chain);
        strict_1.default.equal(ready.status, 'applied');
        const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(ready.authored))
            .lineBilling ?? [];
        const source = label.toLowerCase();
        const table = source + '_lines';
        const chosen = targets.find((t) => t.source === (0, rental_discovery_steps_js_1.ent)(source) && t.document === (0, rental_discovery_steps_js_1.ent)('fee_note'));
        strict_1.default.ok(chosen, 'Missing billing choice for ' + label);
        strict_1.default.equal(chosen.customer, (0, rental_discovery_steps_js_1.rel)(source + '_' + customer.toLowerCase()));
        strict_1.default.equal(chosen.amount, (0, rental_discovery_steps_js_1.fld)(table + '_' + amount.toLowerCase()));
        strict_1.default.equal(chosen.lines, (0, rental_discovery_steps_js_1.rel)(table + '_parent'));
        strict_1.default.deepEqual(chosen.currency, { fieldId: (0, rental_discovery_steps_js_1.fld)(source + '_settlement') });
        const { member } = (0, index_js_2.draftLineBilling)(targets, (0, index_js_2.lineBillingKey)(chosen), 'Bill ' + lines);
        chain.push(member);
    }
    const both = (0, index_js_2.applyCustomizationPatches)(rental_discovery_steps_js_1.base, chain, undefined, true);
    strict_1.default.equal(both.status, 'applied');
});
