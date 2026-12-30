"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CUSTOMIZE-LINK-LATER: Customize `addLink` on an already-published record
 * type. A later link is optional (existing records keep it empty), replays
 * deterministically, compiles with an additive storage transition, and is
 * drafted by the AI drafter through the same registry entry.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const layout_revision_js_1 = require("../../packages/customization/src/layout-revision.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const NS = 'northstar.app';
const PARTY = `${NS}:entity.party`;
const SITE = `${NS}:entity.custom_site`;
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const parse = (input) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const site = parse({
    kind: 'addRecordType',
    label: 'Site',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text' }],
});
const later = (extra = {}) => parse({
    kind: 'addLink',
    entity: SITE,
    label: 'Billing contact',
    target: PARTY,
    ...extra,
});
const relationsOf = (authored) => authored.relations.filter((relation) => relation.sourceEntity.targetId === SITE &&
    relation.ownership === 'reference');
(0, node_test_1.default)('an optional link added to a published type is accepted and nullable', () => {
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [site, later()], [], true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    if (applied.status !== 'applied')
        return;
    const [relation] = relationsOf(applied.authored);
    strict_1.default.equal(relation?.required, false);
    strict_1.default.equal(relation?.relationId, `${NS}:relation.custom_site_billing_contact`);
    // The package stays valid and carries the link on the list and form.
    (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    const list = applied.authored.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_site_list`);
    strict_1.default.ok(list.list.columns.some((column) => column.field === relation?.relationId));
});
(0, node_test_1.default)('a link added later replays through the upgrade replay to the same package', () => {
    const chain = [site, later(), later({ label: 'Owner', target: SITE })];
    const direct = (0, index_js_1.applyCustomizationPatches)(base, chain, [], true);
    strict_1.default.equal(direct.status, 'applied', JSON.stringify(direct));
    const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(structuredClone(base), chain);
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
    strict_1.default.deepEqual(replayed.authored, direct.authored);
    strict_1.default.equal(relationsOf(replayed.authored).length, 2);
});
const placements = (authored, role, mode) => {
    const surface = authored.surfaces.find((candidate) => candidate.surfaceId === `${NS}:surface.custom_site_${role}`);
    const layout = surface.layouts.find((candidate) => candidate.body.mode === mode);
    return layout.body.sections.flatMap((section) => section.fields.map((field) => [field.id, field.tier]));
};
(0, node_test_1.default)('a later link extends an arranged create form and record page', () => {
    // Ten fields: the record page has more than eight members, the tier where
    // the up-front/More split applies (layout.ts).
    const wide = parse({
        kind: 'addRecordType',
        label: 'Site',
        companyOwnership: 'tenantShared',
        fields: Array.from({ length: 10 }, (_, index) => ({
            label: `Field ${String(index + 1)}`,
            type: 'text',
        })),
    });
    const built = (0, index_js_1.applyCustomizationPatches)(base, [wide], [], true);
    strict_1.default.equal(built.status, 'applied', JSON.stringify(built));
    const authored = built.authored;
    const revisions = ['form', 'detail'].map((role) => {
        const surface = authored.surfaces.find((candidate) => candidate.surfaceId === `${NS}:surface.custom_site_${role}`);
        const mode = role === 'form' ? 'create' : 'detail';
        const target = (0, layout_revision_js_1.currentLayout)(authored, surface, mode);
        return (0, layout_revision_js_1.draftLayoutRevision)(target, [
            {
                kind: 'createSection',
                schemaVersion: 'v6',
                id: 'tenant-section/00000000-0000-4000-8000-00000000000' + role.length,
                parent: target.body.slotId,
                position: { edge: 'last' },
                label: { schemaVersion: 'v6', text: 'Extras' },
            },
        ]);
    });
    const chain = [wide, ...revisions, later()];
    const applied = (0, index_js_1.applyCustomizationPatches)(base, chain, [], true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = applied.authored;
    (0, index_js_2.normalizeApplicationPackage)(result);
    const link = `${NS}:relation.custom_site_billing_contact`;
    for (const [role, mode] of [
        ['form', 'create'],
        ['detail', 'detail'],
    ]) {
        const placed = placements(result, role, mode);
        strict_1.default.equal(placed.filter(([id]) => id === link).length, 1, role);
        // The link lands directly after the last member the base put before it,
        // inside the owner's own section arrangement.
        const index = placed.findIndex(([id]) => id === link);
        strict_1.default.ok(index > 0, role);
        if (role === 'detail') {
            const [, tier] = placed[index];
            // Ten fields on a page with a header: the ninth and later members sit
            // in the More tier, so the link lands in More, right after field 10.
            strict_1.default.equal(placed[index - 1][0], `${NS}:field.custom_site_field_10`);
            strict_1.default.equal(tier, 'progressive');
        }
    }
    // Replay lands the same layouts.
    const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(structuredClone(base), chain);
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
    strict_1.default.deepEqual(replayed.authored, result);
});
(0, node_test_1.default)('a later link normalizes on a type with a saved list view and a lifecycle', () => {
    const surface = `${NS}:surface.custom_site_list`;
    const built = (0, index_js_1.applyCustomizationPatches)(base, [site], [], true);
    strict_1.default.equal(built.status, 'applied', JSON.stringify(built));
    const listing = built.authored.surfaces.find((candidate) => candidate.surfaceId === surface).list.columns;
    const chain = [
        site,
        parse({
            kind: 'declareLifecycle',
            entity: SITE,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Live' }],
            transitions: [{ label: 'Go live', from: 'Planned', to: 'Live' }],
        }),
        parse({
            kind: 'saveListView',
            surface,
            label: 'Named sites',
            columns: [String(listing[0].columnId)],
            sort: [],
            filters: [],
        }),
        later(),
    ];
    const applied = (0, index_js_1.applyCustomizationPatches)(base, chain, [], true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    (0, index_js_2.normalizeApplicationPackage)(applied.authored);
});
(0, node_test_1.default)('a required link on a published type is refused with the declared rule', () => {
    const refused = (0, index_js_1.applyCustomizationPatches)(base, [site, later({ required: true })], [], true);
    strict_1.default.equal(refused.status, 'unsupported');
    strict_1.default.equal(refused.missingCapability, index_js_1.REQUIRED_LINK_LATER_CAPABILITY);
    // The same link is accepted when the type is created with it.
    const together = (0, index_js_1.applyCustomizationPatches)(base, [
        parse({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Site',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text' }],
                },
                {
                    kind: 'addLink',
                    entity: SITE,
                    label: 'Customer',
                    target: PARTY,
                    required: true,
                },
            ],
        }),
    ], [], true);
    strict_1.default.equal(together.status, 'applied');
});
(0, node_test_1.default)('first-party record types stay refused and a tenant type is linkable', () => {
    const link = (entity) => parse({ kind: 'addLink', entity, label: 'Contact', target: PARTY });
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [site], [], false);
    strict_1.default.equal(applied.status, 'applied');
    const types = (0, index_js_1.linkableLaterTypes)(applied.authored);
    strict_1.default.ok(types.has(SITE));
    strict_1.default.ok(!types.has(PARTY));
    strict_1.default.equal((0, index_js_1.checkCreateTimeLinks)(link(PARTY), [], types)?.missingCapability, 'links on a published record type');
    strict_1.default.equal((0, index_js_1.checkCreateTimeLinks)(link(SITE), [], types), null);
});
(0, node_test_1.default)('the AI drafter drafts an optional later link and refuses a required one', async () => {
    const withSite = (0, index_js_1.applyCustomizationPatches)(base, [site], [], false);
    strict_1.default.equal(withSite.status, 'applied');
    const targets = (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(withSite.authored));
    strict_1.default.ok(targets.recordTypes.some((type) => type.entityId === SITE));
    const model = (toolInput) => ({
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([toolInput]));
            return Promise.resolve({
                text: '',
                toolCalls: [
                    { id: 'call-1', input: toolInput, name: index_js_1.DRAFT_CUSTOMIZATION_TOOL },
                ],
            });
        },
    });
    const link = {
        kind: 'addLink',
        entity: SITE,
        label: 'Billing contact',
        target: PARTY,
    };
    const ok = await (0, index_js_1.draftPatchFromRequest)(model(link), 'Add a billing contact to Sites', targets);
    strict_1.default.equal(ok.status, 'parsed', JSON.stringify(ok));
    const refused = await (0, index_js_1.draftPatchFromRequest)(model({ ...link, required: true }), 'Every Site needs a billing contact', targets);
    strict_1.default.equal(refused.missingCapability, index_js_1.REQUIRED_LINK_LATER_CAPABILITY);
});
(0, node_test_1.default)('a model that reports the required-link capability gets the add-it-without-required sentence', async () => {
    const withSite = (0, index_js_1.applyCustomizationPatches)(base, [site], [], false);
    strict_1.default.equal(withSite.status, 'applied');
    const targets = (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(withSite.authored));
    const report = {
        kind: 'unsupported',
        missingCapability: index_js_1.REQUIRED_LINK_LATER_CAPABILITY,
    };
    const model = {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([report]));
            return Promise.resolve({
                text: '',
                toolCalls: [
                    { id: 'call-1', input: report, name: index_js_1.DRAFT_CUSTOMIZATION_TOOL },
                ],
            });
        },
    };
    const refused = await (0, index_js_1.draftPatchFromRequest)(model, 'Every Site needs a billing contact', targets);
    strict_1.default.equal(refused.status, 'unsupported');
    strict_1.default.equal(refused.message, (0, index_js_1.requiredLinkLaterRefusal)().message);
    strict_1.default.match(refused.message ?? '', /Add it without "required"/u);
    strict_1.default.match(refused.message ?? '', /cannot be given it yet/u);
});
(0, node_test_1.default)('the approval preview says earlier records cannot be given a later link', () => {
    const authored = (chain) => {
        const applied = (0, index_js_1.applyCustomizationPatches)(base, chain, [], true);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    };
    const preview = (from, to) => (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from,
        to,
        storage: [],
    }).text;
    const sentence = 'Site records created before this change keep it empty and cannot be given it yet.';
    // Added to a Site type that already existed: the owner is told.
    strict_1.default.ok(preview(authored([site]), authored([site, later()])).includes(sentence));
    // Created together with its type: there are no earlier Sites to mention.
    strict_1.default.ok(!preview((0, index_js_2.normalizeApplicationPackage)(base), authored([site, later()])).includes(sentence));
});
