"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-SET-1 review fixes (M1 to M4, L1, L2; orchestrator rulings 1 to 3):
 * a member section is never cut at a blank line; the consent step-up keeps
 * its own 16-step limit (signature-slot-consent-plan.test.ts pins it); every
 * change kind has an effect entry and a kind without one is named; the panel
 * never claims a set has no effect; price and customer access is its own
 * class; stock, stage, posting and permission effects are seen in the diff
 * itself, not only through the kind table; refusals found by a check over
 * every member, and the link check, name the member.
 * test/evidence/PUBLISH-SET-1.expected-red.json names the controls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const html_js_1 = require("../../apps/web/src/html.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const id = (suffix) => 'northstar.app:' + suffix;
const SANDBOX = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
const set = (patches) => index_js_2.CustomizationPatchSchema.parse({ kind: 'changeSet', patches });
const field = (label, entity = 'northstar.app:entity.party') => ({
    kind: 'addField',
    entity,
    field: { label, type: 'text' },
});
/** The preview of `patches` as one set on `authored`, through the applier hook. */
function previewOn(authored, patches) {
    const change = set(patches);
    const builder = (0, index_js_2.changeSetPreviewBuilder)(change.patches, (0, index_js_1.normalizeApplicationPackage)(authored));
    const applied = (0, index_js_2.applyCustomizationPatches)(authored, [change], undefined, false, undefined, undefined, builder.add);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return builder.finish();
}
// ---- M1: a consent with two paragraphs is shown whole --------------------
const FIRST = 'By typing my name I agree to the attached document.';
const SECOND = 'I also accept the damage waiver printed on its second page, in full.';
function signedRecordBase() {
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (change) => {
        const result = (0, index_js_2.applyCustomizationPatches)(authored, [
            index_js_2.CustomizationPatchSchema.parse(change),
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        authored = result.authored;
    };
    apply({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Job sheet',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: id('entity.custom_job_sheet'),
                target: id('entity.party'),
                recipientScope: 'tenantShared',
                label: 'Signer',
                required: false,
            },
        ],
    });
    apply({
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.custom_job_sheet'),
        revisionId: id('revision.custom_job_sheet_1'),
        previousRevisionId: null,
        entityId: id('entity.custom_job_sheet'),
        label: 'Job sheet',
        documentKind: 'workOrder',
        headerQueryId: id('query.custom_job_sheet_get'),
        identityFieldId: id('field.custom_job_sheet_name'),
        currencyFieldId: null,
        format: {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [{ kind: 'heading', text: 'Job sheet' }],
        pageNumbers: true,
    });
    return authored;
}
(0, node_test_1.default)('a member whose text has a blank line is shown whole, and the next member too', () => {
    const preview = previewOn(signedRecordBase(), [
        {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId: id('entity.custom_job_sheet'),
            fieldId: id('field.custom_job_sheet_signature'),
            label: 'Signer signature',
            source: { kind: 'template', templateId: id('template.custom_job_sheet') },
            consent: {
                consentId: id('consent.custom_job_sheet'),
                revision: 1,
                locale: 'en-CA',
                title: 'Job sheet consent',
                text: `${FIRST}\n\n${SECOND}`,
            },
            order: 'sequential',
            signers: [
                {
                    position: 1,
                    roleId: id('signer.custom_job_sheet'),
                    label: 'Signer',
                    party: {
                        kind: 'contact',
                        relationId: id('relation.custom_job_sheet_signer'),
                    },
                    capacityLabel: 'Authorized representative',
                },
            ],
            completion: { kind: 'none' },
        },
        field('After the consent'),
    ]);
    const consent = preview.members[0];
    const text = consent.lines.join('\n');
    strict_1.default.ok(text.includes(FIRST));
    strict_1.default.ok(text.includes(SECOND), 'the member section is cut at a blank line');
    strict_1.default.ok(!text.includes('Rolling back hides'), "the whole release's closing lines are in a member section");
    strict_1.default.ok(preview.text.includes(SECOND));
    // A signature a customer signs: the price and customer-access class.
    strict_1.default.ok(consent.effects.includes('price'));
});
// ---- Ruling 3: every kind has an effect entry; a kind without one is named -
(0, node_test_1.default)('every change kind has an effect entry', () => {
    const missing = index_js_2.CUSTOMIZATION_PATCH_KINDS.filter((kind) => (0, index_js_2.changeKindEffects)(kind) === null);
    strict_1.default.deepEqual(missing, [], `kinds without an effect entry: ${missing.join(', ')}`);
    strict_1.default.equal((0, index_js_2.changeKindEffects)('toString'), null);
});
(0, node_test_1.default)('a member kind with no effect entry is named, never passed as no effect', () => {
    const before = (0, index_js_1.normalizeApplicationPackage)(combined_business_js_1.base);
    const preview = (0, index_js_2.previewChangeSet)({
        members: [{ kind: 'someFutureKind' }],
        before: before,
        after: [combined_business_js_1.base],
    });
    const line = preview.effects.find((e) => e.memberIndex === 0);
    strict_1.default.equal(line?.effect, 'unclassified', 'a kind without an effect entry is not named');
    strict_1.default.match(line.detail, /someFutureKind/u);
    strict_1.default.ok(!preview.text.includes(index_js_2.NO_EFFECT_DETECTED));
});
// ---- M3: the panel says what was detected, never that there is no effect --
(0, node_test_1.default)('a set with no detected effect says so and sends the reader to the diff', () => {
    const preview = previewOn(combined_business_js_1.base, [
        field('Plain one'),
        field('Plain two'),
    ]);
    strict_1.default.equal(preview.effects.length, 0);
    strict_1.default.ok(preview.text.includes(index_js_2.NO_EFFECT_DETECTED));
    strict_1.default.match(index_js_2.NO_EFFECT_DETECTED, /was detected.*read the whole diff/su, 'the panel claims a set has no effect');
    strict_1.default.ok(!/touches permissions/u.test(preview.text));
});
(0, node_test_1.default)('the screen and the assistant say "none detected" in the one sentence (BATCH-247A)', () => {
    const none = { memberCount: 2, effects: [], members: [], text: '' };
    const html = (0, customize_screen_js_1.changeSetEffects)(none);
    const escaped = (0, html_js_1.escapeHtml)(index_js_2.NO_EFFECT_DETECTED);
    strict_1.default.ok(html.includes(`<p data-customize-set-effects-none>${escaped}</p>`), 'the screen has its own copy of the none-detected sentence');
    strict_1.default.equal((0, index_js_2.changeSetEffectsSentence)(none), ` Check first: ${index_js_2.NO_EFFECT_DETECTED}`, 'the assistant has its own copy of the none-detected sentence');
});
(0, node_test_1.default)('the assistant shortens a long effect list and says how many more (BATCH-247A)', () => {
    const line = (index) => ({
        memberIndex: index,
        title: `Field ${String(index + 1)}`,
        effect: 'posting',
        detail: 'a posting rule',
    });
    const short = (0, index_js_2.changeSetEffectsSentence)({
        effects: Array.from({ length: index_js_2.ASSISTANT_EFFECT_LINES }, (_, i) => line(i)),
    });
    strict_1.default.ok(!short.includes('more'), short);
    strict_1.default.equal(short.split('; ').length, index_js_2.ASSISTANT_EFFECT_LINES);
    const long = (0, index_js_2.changeSetEffectsSentence)({
        effects: Array.from({ length: 100 }, (_, i) => line(i)),
    });
    strict_1.default.ok(long.includes(`change ${String(index_js_2.ASSISTANT_EFFECT_LINES)} (`));
    strict_1.default.ok(!long.includes(`change ${String(index_js_2.ASSISTANT_EFFECT_LINES + 1)} (`));
    strict_1.default.ok(long.endsWith(`; and ${String(100 - index_js_2.ASSISTANT_EFFECT_LINES)} more effects, listed on the Customize review page.`), long);
    strict_1.default.ok((0, index_js_2.changeSetEffectsSentence)({
        effects: Array.from({ length: index_js_2.ASSISTANT_EFFECT_LINES + 1 }, (_, i) => line(i)),
    }).endsWith('; and 1 more effect, listed on the Customize review page.'));
});
(0, node_test_1.default)('BATCH-247: a drafted set without sharing opens a review page that lists every effect the assistant cut', async () => {
    const effects = Array.from({ length: index_js_2.ASSISTANT_EFFECT_LINES + 4 }, (_, i) => ({
        memberIndex: i,
        title: `Field ${String(i + 1)}`,
        effect: 'posting',
        detail: `posting rule number ${String(i + 1)}.`,
    }));
    const changeSet = { memberCount: effects.length, effects, members: [] };
    strict_1.default.ok((0, index_js_2.changeSetEffectsSentence)({ effects }).endsWith('; and 4 more effects, listed on the Customize review page.'));
    let reviewed;
    const patch = (patchId, kind) => ({
        patchId,
        kind,
        state: 'drafted',
        displayLabel: 'A drafted change',
        createdAt: '2026-12-20T00:00:00.000Z',
    });
    const service = {
        status: () => Promise.resolve({
            activeChain: [],
            activeFence: 1n,
            activeReleaseId: 'r',
            rollbackAvailable: false,
            patches: [patch('set-1', 'changeSet'), patch('one-1', 'addField')],
            upgrades: [],
        }),
        targets: () => Promise.resolve({ choiceFields: [], lists: [], recordTypes: [] }),
        reviewChange: (patchId) => {
            reviewed = patchId;
            return Promise.resolve({
                status: 'drafted',
                patchId,
                renderedDiff: 'the whole diff',
                changeSet,
                assumed: ['You did not say what the signer signs as.'],
            });
        },
    };
    const list = (await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null)).html;
    const row = (id) => list.slice(list.indexOf(`data-patch-id="${id}"`)).split('</tr>')[0];
    strict_1.default.ok(row('set-1').includes('value="reviewChange"') &&
        !row('set-1').includes('value="approve"'), 'a drafted set has no way to its review page');
    strict_1.default.ok(row('set-1').includes('Review the set'));
    // One change that is not a set is approved from the list, as before.
    strict_1.default.ok(row('one-1').includes('value="approve"'));
    const review = (await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'reviewChange',
        patchId: 'set-1',
    })).html;
    strict_1.default.equal(reviewed, 'set-1');
    for (const { detail } of effects)
        strict_1.default.ok(review.includes((0, html_js_1.escapeHtml)(detail)), detail);
    strict_1.default.ok(review.includes('You did not say what the signer signs as.'), 'what the assistant assumed is not said');
    strict_1.default.ok(review.includes('value="approve"'));
});
// ---- Detection in the diff itself, member by member ----------------------
const PREFIX = 70; // record types, stages, open items, a rate plan, documents, customer links, buttons, line stock
let memo;
function combined() {
    if (memo)
        return memo;
    const members = (0, combined_business_js_1.composeBusinesses)((0, index_js_2.createChainApplier)())
        .chain.flatMap((change) => change.kind === 'changeSet' ? [...change.patches] : [change])
        .slice(0, PREFIX);
    const compiled = (0, index_js_2.compileCustomizationCandidate)({
        acknowledgement: combined_business_js_1.acknowledgement,
        base: combined_business_js_1.base,
        chain: [set(members)],
        parent: combined_business_js_1.tip,
        sandbox: SANDBOX,
        changeSetPreview: true,
    });
    strict_1.default.equal(compiled.status, 'compiled');
    memo = {
        members,
        preview: compiled.changeSet,
    };
    return memo;
}
const detailOf = (kind, effect) => {
    const { members, preview } = combined();
    const index = members.findIndex((m) => m.kind === kind);
    strict_1.default.ok(index >= 0, `no ${kind} in the first ${String(PREFIX)} members`);
    return preview.effects.find((line) => line.memberIndex === index && line.effect === effect)?.detail;
};
(0, node_test_1.default)('a stock effect is seen in the line-stock member’s own diff', () => {
    strict_1.default.match(detailOf('declareLineStock', 'stock') ?? '', /^changes .*lineStock/u, 'the stock effect is not seen in the diff');
});
(0, node_test_1.default)('a stage effect is seen in a member whose kind does not list one', () => {
    // Tracking open amounts names stages (issue and void) in its diff only.
    strict_1.default.deepEqual((0, index_js_2.changeKindEffects)('declareOpenItem'), ['posting']);
    strict_1.default.match(detailOf('declareOpenItem', 'lifecycle') ?? '', /transitionId/u, 'the stage effect is hidden');
});
(0, node_test_1.default)('new permissions are counted from the permission constructs a member adds', () => {
    strict_1.default.match(detailOf('addRecordType', 'permission') ?? '', /^\d+ permissions? added/u, 'new permissions are not counted');
});
(0, node_test_1.default)('a posting effect is seen in a member whose kind does not list one', () => {
    // Moving stock from lines also posts the moved goods' cost.
    strict_1.default.ok(!(0, index_js_2.changeKindEffects)('declareLineStock').includes('posting'));
    strict_1.default.match(detailOf('declareLineStock', 'posting') ?? '', /Posting/u, 'the posting effect is hidden');
});
(0, node_test_1.default)('a permission effect is seen in a member whose kind does not list one', () => {
    // A reservable record type adds read permissions on its bookings.
    strict_1.default.deepEqual((0, index_js_2.changeKindEffects)('declareBookingClass'), []);
    strict_1.default.match(detailOf('declareBookingClass', 'permission') ?? '', /Permission/u, 'the permission effect is hidden');
});
(0, node_test_1.default)('price and customer access: rate plans, buttons, documents and customer links', () => {
    for (const kind of [
        'addRatePlanVersion',
        'declareDocumentGeneration',
        'addDocumentTemplateRevision',
        'declareCustomerLink',
    ])
        strict_1.default.ok(detailOf(kind, 'price'), `no price line for ${kind}`);
    const { preview } = combined();
    const firstSection = preview.text.indexOf(`Change 1 of ${String(PREFIX)}:`);
    const priceLine = preview.text.indexOf('prices and customer access:');
    strict_1.default.ok(priceLine >= 0 && priceLine < firstSection, 'listed first');
});
// ---- M4: refusals found over every member name the member ----------------
(0, node_test_1.default)('a check over every member names the member it is about', () => {
    const change = {
        kind: 'changeSet',
        patches: [
            { kind: 'addField', field: { label: 'A' } },
            { kind: 'bindRatePlan', ratePlan: { id: 'plan' } },
            { kind: 'bindRatePlan', ratePlan: { id: 'plan2' }, ids: { x: 1 } },
        ],
    };
    strict_1.default.ok((0, index_js_2.authoredBindingIdsProblem)(change));
    const named = (0, index_js_2.memberWhere)(change, (m) => (0, index_js_2.authoredBindingIdsProblem)(m) !== null);
    strict_1.default.equal(named.memberIndex, 2, 'the refusal names no member');
    strict_1.default.match(named.memberTitle ?? '', /price plan “plan2”/u);
    strict_1.default.deepEqual((0, index_js_2.memberWhere)({ kind: 'addField' }, () => true), {});
});
(0, node_test_1.default)('a link added later inside a set is refused naming that member', () => {
    const applied = (0, index_js_2.applyCustomizationPatches)(combined_business_js_1.base, [
        set([
            field('Before'),
            {
                kind: 'addLink',
                entity: 'northstar.app:entity.party',
                target: 'northstar.app:entity.party',
                label: 'Referred by',
                required: false,
            },
        ]),
    ], undefined, true);
    strict_1.default.notEqual(applied.status, 'applied');
    const refused = applied;
    strict_1.default.equal(refused.memberIndex, 1, 'the link refusal names no member');
    strict_1.default.equal(refused.memberTitle, 'Adds the link “Referred by”');
});
(0, node_test_1.default)('the AI repair loop is told which member to repair', () => {
    const result = (0, customization_service_js_1.classifyDraftOutcome)({
        status: 'invalid',
        message: 'the change is not well formed',
        issues: ['patches.3.field.type: invalid'],
        memberIndex: 3,
        memberTitle: 'Adds the field “D”',
    });
    strict_1.default.equal(result.status, 'repair');
    strict_1.default.ok(result.status === 'repair' &&
        result.diagnostics.some((d) => d.includes('change 4 of the set (patches[3], Adds the field “D”)')), 'the repair loop is not told the member');
});
// ---- L1: a member that cannot be shown alone is carried, and said ---------
(0, node_test_1.default)('a member that cannot be shown alone is named in the next section', () => {
    const before = (0, index_js_1.normalizeApplicationPackage)(combined_business_js_1.base);
    const preview = (0, index_js_2.previewChangeSet)({
        members: [{ kind: 'addField' }, { kind: 'addRecordType' }],
        before: before,
        after: [{ broken: true }, combined_business_js_1.base],
    });
    strict_1.default.match(preview.members[0].lines[0], /cannot be shown apart/u);
    strict_1.default.equal(preview.members[1].lines[0], 'This section also includes change 1, which cannot be shown on its own.', 'the next section does not say it carries change 1');
});
