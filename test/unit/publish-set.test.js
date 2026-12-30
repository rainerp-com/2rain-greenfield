"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-SET-1: one reviewed set holds up to 100 members (one shared cap);
 * a refusal names the member; the preview lists every member's permission,
 * posting, stock and stage effects first and shows one section per member;
 * the combined business publishes in three sets with the same final
 * application as the fifteen-step chain.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const SANDBOX = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
// Composed once, on first use, so a focused test that needs no business
// (the refusal tests) does not compose one.
let memo;
const composedBusiness = () => (memo ??= (0, combined_business_js_1.composeBusinesses)((0, index_js_1.createChainApplier)()));
const membersOf = () => composedBusiness().chain.flatMap((change) => change.kind === 'changeSet' ? [...change.patches] : [change]);
const set = (patches) => index_js_1.CustomizationPatchSchema.parse({ kind: 'changeSet', patches });
const field = (label, entity = 'northstar.app:entity.party') => ({
    kind: 'addField',
    entity,
    field: { label, type: 'text' },
});
(0, node_test_1.default)('one shared cap of 100 members: the schema, the parser and the AI drafter read it', () => {
    strict_1.default.equal(index_js_1.MAX_CUSTOMIZATION_CHANGE_PATCHES, 100);
    const hundred = Array.from({ length: 100 }, (_, i) => field(`Field ${String(i)}`));
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)({ kind: 'changeSet', patches: hundred }).status, 'parsed');
    const over = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [...hundred, field('One too many')],
    });
    strict_1.default.equal(over.status, 'invalid');
    strict_1.default.match(over.issues.join(' '), /100/u);
    const tool = (0, index_js_1.drafterToolSchema)(['changeSet', 'addField']);
    strict_1.default.equal(tool.properties.patches.maxItems, 100);
    const drafter = index_js_1.DRAFTER_KINDS.changeSet.input.safeParse({
        kind: 'changeSet',
        patches: [...hundred, field('x')].map((m) => ({ kind: m.kind })),
    });
    strict_1.default.equal(drafter.success, false, 'the drafter refuses 101 members');
});
(0, node_test_1.default)('a refused member refuses the whole set and is named by index and title', () => {
    const patches = [
        field('Good one'),
        field('Good two'),
        field('Nowhere', 'northstar.app:entity.custom_nowhere'),
        field('After'),
    ];
    const applied = (0, index_js_1.applyCustomizationPatches)(combined_business_js_1.base, [
        set(patches),
    ]);
    strict_1.default.equal(applied.status, 'refused', 'a set with a refused member applies');
    const refused = applied;
    strict_1.default.equal(refused.memberIndex, 2, 'the refusal names the wrong member');
    strict_1.default.equal(refused.memberTitle, 'Adds the field “Nowhere”', 'the refusal names the wrong member');
    // The compile path refuses too: no candidate, so nothing can be published.
    const compiled = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: combined_business_js_1.acknowledgement,
        base: combined_business_js_1.base,
        chain: [set(patches)],
        parent: combined_business_js_1.tip,
        sandbox: SANDBOX,
        changeSetPreview: true,
    });
    strict_1.default.equal(compiled.status, 'refused');
    strict_1.default.equal(compiled.memberIndex, 2, 'the refusal names the wrong member');
});
(0, node_test_1.default)('members a set cannot hold, and malformed members, are named', () => {
    const unsupported = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [field('A'), { kind: 'guardMove' }, field('B')],
    });
    strict_1.default.equal(unsupported.status, 'unsupported');
    strict_1.default.equal(unsupported.memberIndex, 1);
    const invalid = (0, index_js_1.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [
            field('A'),
            field('B'),
            field('C'),
            { ...field('D'), field: { label: 'D', type: 7 } },
        ],
    });
    strict_1.default.equal(invalid.status, 'invalid');
    strict_1.default.equal(invalid.memberIndex, 3);
    strict_1.default.equal(invalid.memberTitle, 'Adds the field “D”');
});
const PREFIX = 40; // the first 40 members hold record types, stages, approval, open items and a ledger posting
let previewMemo;
const previewed = () => (previewMemo ??= (0, index_js_1.compileCustomizationCandidate)({
    acknowledgement: combined_business_js_1.acknowledgement,
    base: combined_business_js_1.base,
    chain: [set(membersOf().slice(0, PREFIX))],
    parent: combined_business_js_1.tip,
    sandbox: SANDBOX,
    changeSetPreview: true,
}));
(0, node_test_1.default)('the preview: one section per member in order, never cut, and the release is unchanged', () => {
    const members = membersOf();
    const withPreview = previewed();
    strict_1.default.equal(withPreview.status, 'compiled');
    const candidate = withPreview;
    const preview = candidate.changeSet;
    strict_1.default.equal(preview.memberCount, PREFIX);
    strict_1.default.deepEqual(preview.members.map((m) => m.memberIndex), Array.from({ length: PREFIX }, (_, i) => i));
    for (const section of preview.members) {
        strict_1.default.ok(section.lines.length > 0, `change ${String(section.memberIndex)} has no lines`);
        strict_1.default.equal(section.title, (0, index_js_1.changeMemberTitle)(members[section.memberIndex]));
        strict_1.default.ok(preview.text.includes(`Change ${String(section.memberIndex + 1)} of ${String(PREFIX)}: ${section.title}`));
        for (const line of section.lines)
            strict_1.default.ok(preview.text.includes(line));
    }
    const plain = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: combined_business_js_1.acknowledgement,
        base: combined_business_js_1.base,
        chain: [set(members.slice(0, PREFIX))],
        parent: combined_business_js_1.tip,
        sandbox: SANDBOX,
    });
    strict_1.default.equal(plain.status, 'compiled');
    strict_1.default.equal(plain.compiled.releaseRoot, candidate.compiled.releaseRoot, 'building the preview changed the release');
    strict_1.default.equal(plain.rendered.text, candidate.rendered.text);
});
(0, node_test_1.default)('every permission and posting effect of every member is listed first', () => {
    const members = membersOf();
    const withPreview = previewed();
    const preview = withPreview.changeSet;
    const listed = (memberIndex, effect) => preview.effects.some((line) => line.memberIndex === memberIndex && line.effect === effect);
    const recordTypes = members
        .slice(0, PREFIX)
        .flatMap((m, i) => (m.kind === 'addRecordType' ? [i] : []));
    strict_1.default.ok(recordTypes.length >= 5);
    for (const index of recordTypes)
        strict_1.default.ok(listed(index, 'permission'), `permission effect missing for change ${String(index + 1)}`);
    const postings = members.slice(0, PREFIX).flatMap((m, i) => 
    // Review: the expectation is a literal list, not the kind table.
    [
        'declareOpenItem',
        'declareOpenItemPosting',
        'declareOpenItemApplication',
        'declareOpenItemCarryIn',
        'declareJournalCostObject',
        'declareDocumentTax',
        'declareDocumentMatch',
    ].includes(m.kind)
        ? [i]
        : []);
    strict_1.default.ok(postings.some((i) => members[i].kind === 'declareOpenItemPosting'));
    for (const index of postings)
        strict_1.default.ok(listed(index, 'posting'), `posting effect missing for change ${String(index + 1)}`);
    // Listed before any member section.
    const effects = preview.text.indexOf('Effects to check first:');
    const first = preview.text.indexOf(`Change 1 of ${String(PREFIX)}:`);
    strict_1.default.ok(effects >= 0 && effects < first);
    for (const line of preview.effects)
        strict_1.default.ok(preview.text
            .slice(effects, first)
            .includes(`Change ${String(line.memberIndex + 1)} (`));
});
(0, node_test_1.default)('a failing scenario names its entity, its operation and the members that touch it', () => {
    const members = membersOf();
    const withPreview = previewed();
    const preview = withPreview.changeSet;
    const site = 'northstar.app:entity.custom_site';
    const touching = (0, index_js_1.membersTouchingEntity)(preview, site);
    const siteType = members.findIndex((m) => m.kind === 'addRecordType' && m.label === 'Site');
    strict_1.default.ok(touching.some((m) => m.memberIndex === siteType));
    strict_1.default.ok(touching.some((m) => members[m.memberIndex].kind === 'addLink'), 'a link added to Site touches Site');
    const sentence = (0, index_js_1.describeScenarioFailure)(preview, {
        scenarioId: 'scenario.x',
        entityId: site,
        operationId: 'northstar.app:operation.custom_site_create',
        message: 'the positive probe failed',
    });
    strict_1.default.match(sentence, /custom_site, operation northstar\.app:operation\.custom_site_create/u);
    strict_1.default.match(sentence, new RegExp(`${String(siteType + 1)} \\(Adds the record type “Site”\\)`, 'u'));
});
(0, node_test_1.default)('editing one member and drafting again keeps the others', () => {
    const members = membersOf();
    const withPreview = previewed();
    const edited = members
        .slice(0, PREFIX)
        .map((m, i) => i === 1 && m.kind === 'addAddressField'
        ? { ...m, label: 'Invoice address' }
        : m);
    const again = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: combined_business_js_1.acknowledgement,
        base: combined_business_js_1.base,
        chain: [set(edited)],
        parent: combined_business_js_1.tip,
        sandbox: SANDBOX,
        changeSetPreview: true,
    });
    strict_1.default.equal(again.status, 'compiled');
    const before = withPreview.changeSet.members;
    const after = again.changeSet.members;
    strict_1.default.equal(after.length, before.length);
    strict_1.default.match(after[1].title, /Invoice address/u);
    strict_1.default.deepEqual(after[0], before[0]);
    for (let i = 2; i < after.length; i++)
        strict_1.default.equal(after[i].title, before[i].title);
});
(0, node_test_1.default)('the combined business: three sets, the same application as the fifteen-step chain', () => {
    const composed = composedBusiness();
    const members = membersOf();
    const fifteen = (0, combined_business_js_1.publishBatches)(composed.chain);
    const sets = (0, combined_business_js_1.publishSets)(composed.chain);
    strict_1.default.equal(fifteen.length, 15);
    // 205 members; a change's own members stay in one set: 100 + 100 + 5.
    strict_1.default.equal(members.length, 205);
    strict_1.default.deepEqual(sets.map((c) => (c.kind === 'changeSet' ? c.patches.length : 1)), [100, 100, 5]);
    const walk = (changes) => {
        let parent = combined_business_js_1.tip;
        const applier = (0, index_js_1.createChainApplier)();
        for (let i = 0; i < changes.length; i++) {
            const result = (0, index_js_1.compileCustomizationCandidate)({
                acknowledgement: combined_business_js_1.acknowledgement,
                base: combined_business_js_1.base,
                chain: changes.slice(0, i + 1),
                parent,
                sandbox: SANDBOX,
                applier,
            });
            strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 400));
            parent = result;
        }
        return parent.compiled;
    };
    const a = walk(fifteen);
    const b = walk(sets);
    strict_1.default.equal(b.bundle.releaseManifest.normalizedDefinitionDigest, a.bundle.releaseManifest.normalizedDefinitionDigest, 'the sets build a different application');
    // The release roots differ in exactly one place: the storage transition
    // projection, which is planned from the parent release (change 14 of the
    // chain, set 2 of the sets). Every other projection is byte-identical.
    const transition = 'northstar.compiler:projection-family.storage-transition';
    const others = (m) => JSON.stringify(m.bundle.releaseManifest.projections.filter((p) => p.familyId !== transition));
    strict_1.default.equal(others(b), others(a));
    const transitions = (m) => m.bundle.releaseManifest.projections.filter((p) => p.familyId === transition);
    strict_1.default.equal(transitions(a).length, 1);
    strict_1.default.equal(transitions(b).length, 1);
    strict_1.default.notEqual(b.releaseRoot, a.releaseRoot);
});
