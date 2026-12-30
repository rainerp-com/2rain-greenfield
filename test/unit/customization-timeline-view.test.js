"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (kind, name) => 'northstar.app:' + kind + '.' + name;
const TASK = id('entity', 'custom_task');
const PROJECT = id('entity', 'custom_project');
const SITE = id('entity', 'custom_site');
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
/** Project ← Task (Start date, Finish date, Crew), and Project → Site. */
const SHOP = [
    {
        kind: 'addRecordType',
        label: 'Site',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Task',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Start date', type: 'date' },
            { label: 'Finish date', type: 'date' },
            { label: 'Crew', type: 'text' },
        ],
    },
    { kind: 'addLink', label: 'Project', entity: TASK, target: PROJECT },
    { kind: 'addLink', label: 'Site', entity: PROJECT, target: SITE },
];
function shop() {
    const applied = (0, index_js_1.applyCustomizationPatches)(base, SHOP);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
}
const taskTarget = (authored) => {
    const t = (0, index_js_1.timelineViewTargets)(authored).find((x) => x.entityId === TASK);
    strict_1.default.ok(t, 'Task offers a timeline');
    return t;
};
const apply = (authored, ...patches) => (0, index_js_1.applyCustomizationPatches)(authored, patches.map((p) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(p);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
}));
const draft = (authored, extra = {}) => (0, index_js_1.draftTimelineViewFromInput)(authored, {
    kind: 'addTimelineViewRevision',
    label: 'Shop timeline',
    entity: TASK,
    ...extra,
});
(0, node_test_1.default)('timeline equals the served Station schedule under an ID map', () => {
    const d = (0, dispatch_definition_js_1.dispatchDefinition)();
    const { body } = d.ordinary.calendarResourceRows;
    const source = body.sources[0];
    strict_1.default.ok(source.kind === 'relatedInterval');
    const authored = structuredClone(d.authored);
    authored.surfaces = authored.surfaces.filter((s) => s.surfaceId !== d.ordinary.surfaceId);
    const revision = (0, index_js_1.draftTimelineViewFromInput)(authored, {
        kind: 'addTimelineViewRevision',
        label: 'Station schedule',
        entity: body.entityId,
        relationId: source.relationId,
        startFieldId: source.interval.start.fieldId,
        endFieldId: source.interval.end.fieldId,
    });
    strict_1.default.deepEqual(revision.body, body);
    strict_1.default.equal((0, index_js_2.timelineReader)(revision.body), index_js_2.RESOURCE_TIMELINE_READER);
});
(0, node_test_1.default)('timeline offers only single links from the type itself', () => {
    const t = taskTarget(shop());
    strict_1.default.deepEqual(t.links.map((l) => [l.relationId, l.rowEntity]), [[id('relation', 'custom_task_project'), PROJECT]]);
    strict_1.default.deepEqual(t.points.map((p) => p.label), ['Start date', 'Finish date']);
    strict_1.default.throws(() => draft(shop(), { relationId: id('relation', 'custom_project_site') }), /Group by a single link from Task/u);
});
(0, node_test_1.default)('timeline applies, writes the related-interval rows and mints nothing', () => {
    const authored = shop();
    const revision = draft(authored, {
        factFieldIds: [id('field', 'custom_task_crew')],
    });
    strict_1.default.match(revision.surfaceId, /:surface\.custom_gantt_/u);
    const applied = apply(authored, revision);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const after = applied.authored;
    for (const key of [
        'queries',
        'permissions',
        'capabilityRequirements',
        'operations',
        'entities',
        'fields',
        'relations',
    ])
        strict_1.default.deepEqual(after[key] ?? null, authored[key] ?? null, key);
    const surface = after.surfaces.find((s) => s.surfaceId === revision.surfaceId);
    strict_1.default.equal(surface.archetype, 'calendar');
    const rows = surface.calendarResourceRows;
    const s = rows.body.sources[0];
    strict_1.default.ok(s.kind === 'relatedInterval');
    strict_1.default.equal(s.resourceEntityId, PROJECT);
    strict_1.default.equal(s.interval.endConvention, 'inclusiveCivil');
    strict_1.default.deepEqual((0, index_js_1.timelineViewChoices)(rows.body).factFieldIds, [
        id('field', 'custom_task_crew'),
    ]);
    const diff = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_2.normalizeApplicationPackage)(authored),
        to: (0, index_js_2.normalizeApplicationPackage)(after),
        storage: [],
    }).text;
    strict_1.default.ok(diff.includes('Adds the timeline “Shop timeline” to Task: one row per Project, by the link “Project”, each Task a bar from Start date to Finish date (inclusive).'), diff);
});
// SCREENS-UPGRADE-1: what a bar also says, chosen like the rest.
(0, node_test_1.default)('timeline bars show percent done, what they wait for and overlaps only when chosen', () => {
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [
        ...SHOP,
        {
            kind: 'addField',
            entity: TASK,
            field: { label: 'Percent done', type: 'number' },
        },
        { kind: 'addLink', label: 'Waits for', entity: TASK, target: TASK },
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const t = taskTarget(authored);
    strict_1.default.deepEqual(t.progress.map((f) => f.label), ['Percent done']);
    strict_1.default.deepEqual(t.waits.map((w) => w.label), ['Waits for']);
    // Without them the timeline keeps its bytes and its reader.
    const plain = draft(authored);
    strict_1.default.equal((0, index_js_2.timelineReader)(plain.body), index_js_2.RESOURCE_TIMELINE_READER);
    strict_1.default.ok(!('progress' in plain.body.sources[0]));
    const full = draft(authored, {
        progressFieldId: t.progress[0].fieldId,
        afterRelationId: t.waits[0].relationId,
        warnOverlap: true,
    });
    strict_1.default.equal((0, index_js_2.timelineReader)(full.body), index_js_2.TIMELINE_DETAIL_SURFACE_READER);
    const after = apply(authored, full);
    strict_1.default.equal(after.status, 'applied', JSON.stringify(after));
    const live = after.authored;
    const words = diffOf(authored, live);
    strict_1.default.match(words, /shows “Percent done” as percent done/u);
    strict_1.default.match(words, /by the link “Waits for”, and when it starts too early/u);
    strict_1.default.match(words, /two bars in one row overlap/u);
    // A revision keeps what it does not name, and null takes it away.
    const kept = draft(live, { surface: full.surfaceId });
    strict_1.default.deepEqual(kept.body, full.body);
    const less = draft(live, { surface: full.surfaceId, progressFieldId: null });
    strict_1.default.ok(!('progress' in less.body.sources[0]));
    // A text is no percentage and a link to another type is nothing to wait for.
    strict_1.default.throws(() => draft(authored, { progressFieldId: id('field', 'custom_task_crew') }), /whole or decimal number/u);
    strict_1.default.throws(() => draft(authored, {
        afterRelationId: id('relation', 'custom_task_project'),
    }), /single link from Task to Task/u);
});
(0, node_test_1.default)('timeline refuses a tampered row type and equal endpoints', () => {
    const authored = shop();
    const good = draft(authored);
    const s = good.body.sources[0];
    strict_1.default.ok(s.kind === 'relatedInterval');
    const tampered = structuredClone(good);
    const t = tampered.body.sources[0];
    strict_1.default.ok(t.kind === 'relatedInterval');
    t.resourceEntityId = SITE;
    tampered.resultDigest = (0, index_js_2.timelineDigest)(tampered.body);
    const refused = apply(authored, tampered);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_TIMELINE_VIEW_CONFLICT');
    strict_1.default.throws(() => (0, index_js_1.draftTimelineViewRevision)(taskTarget(authored), 'X', {
        ...(0, index_js_1.timelineViewChoices)(good.body),
        endFieldId: s.interval.start.fieldId,
    }), /two different fields/u);
});
(0, node_test_1.default)('timeline retire keeps the predecessor body', () => {
    const authored = shop();
    const first = draft(authored);
    const live = apply(authored, first).authored;
    const retire = draft(live, {
        surface: first.surfaceId,
        lifecycle: 'retired',
    });
    strict_1.default.deepEqual(retire.body, first.body);
    const ok = apply(authored, first, retire);
    strict_1.default.equal(ok.status, 'applied', JSON.stringify(ok));
    const swapped = structuredClone(retire);
    swapped.body.facts = [
        { fieldId: id('field', 'custom_task_crew'), fieldType: 'textFieldType' },
    ];
    swapped.resultDigest = (0, index_js_2.timelineDigest)(swapped.body);
    const refused = apply(authored, first, swapped);
    strict_1.default.equal(refused.status, 'refused', JSON.stringify(refused));
});
(0, node_test_1.default)('timeline revision keeps its surface and names its predecessor', () => {
    const authored = shop();
    const first = draft(authored);
    const live = apply(authored, first).authored;
    const t = taskTarget(live);
    strict_1.default.equal(t.views.length, 1);
    const second = (0, index_js_1.draftTimelineViewRevision)(t, 'Shop timeline', {
        ...(0, index_js_1.timelineViewChoices)(first.body),
        factFieldIds: [id('field', 'custom_task_crew')],
    }, t.views[0]);
    strict_1.default.equal(second.surfaceId, first.surfaceId);
    strict_1.default.equal(second.predecessor, first.revisionId);
    strict_1.default.equal(apply(authored, first, second).status, 'applied');
    const stale = { ...second, predecessor: null };
    strict_1.default.equal(apply(authored, first, stale).status, 'refused');
});
(0, node_test_1.default)('timeline is a drafter kind', () => {
    strict_1.default.ok('addTimelineViewRevision' in index_js_1.DRAFTER_KINDS);
});
(0, node_test_1.default)('timeline compiles in the isolated worker', async () => {
    const authored = shop();
    const revision = draft(authored);
    const parsed = (0, index_js_1.parseCustomizationPatch)(revision);
    strict_1.default.equal(parsed.status, 'parsed');
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...SHOP, parsed.patch],
        tip: (0, index_js_1.serializeRelease)(tip),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
(0, node_test_1.default)('timeline screen form drafts the same revision the member applies', async () => {
    const authored = shop();
    const targets = (0, index_js_1.customizationTargets)(authored);
    const t = targets.timelines?.find((x) => x.entityId === TASK);
    strict_1.default.ok(t);
    const drafts = [];
    const service = {
        targets: () => Promise.resolve(targets),
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        draft: (input) => {
            drafts.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'Adds the timeline',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
    };
    const picker = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null);
    strict_1.default.match(picker.html, /Add Timeline view/u);
    const form = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize&viewType=timeline&viewList=' +
        encodeURIComponent(t.frame.listSurfaceId), null);
    strict_1.default.match(form.html, /One row per/u);
    const value = (name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)?.[1] ??
        '';
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addTimelineViewRevision',
        list: value('list'),
        source: value('source'),
        label: 'Shop timeline',
        relation: t.links[0].relationId,
        start: t.points[0].point.fieldId,
        end: t.points[1].point.fieldId,
        lifecycle: 'active',
    });
    strict_1.default.match(response.html, /Timeline preview/u);
    strict_1.default.equal(drafts.length, 1);
    const revision = drafts[0];
    strict_1.default.equal(apply(authored, revision).status, 'applied');
    strict_1.default.deepEqual(revision.body, draft(authored).body);
});
/** Task with two links to Project and two date fields whose names say nothing. */
function twoLinks() {
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [
        SHOP[1],
        {
            kind: 'addRecordType',
            label: 'Task',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Opened', type: 'date' },
                { label: 'Closed', type: 'date' },
            ],
        },
        { kind: 'addLink', label: 'Lead project', entity: TASK, target: PROJECT },
        {
            kind: 'addLink',
            label: 'Backup project',
            entity: TASK,
            target: PROJECT,
        },
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
}
const stubService = (authored, drafts = []) => {
    const targets = (0, index_js_1.customizationTargets)(authored);
    return {
        targets,
        service: {
            targets: () => Promise.resolve(targets),
            status: () => Promise.resolve({
                rollbackAvailable: false,
                activeChain: [],
                activeFence: 2,
                upgrades: [],
                upgradeRefusal: null,
                activeReleaseId: 'r',
                activeReleaseRoot: 'a'.repeat(64),
                patches: [],
            }),
            draft: (input) => {
                drafts.push(input);
                return Promise.resolve({
                    canonicalDiffDigest: 'c'.repeat(64),
                    patchId: '11111111-1111-4111-8111-111111111111',
                    releaseId: 'r',
                    releaseRoot: 'b'.repeat(64),
                    renderedDigest: 'd'.repeat(64),
                    renderedDiff: 'Adds the timeline',
                    revisionId: 'v',
                    reused: false,
                    status: 'drafted',
                });
            },
        },
    };
};
const formFor = (service, list) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize&viewType=timeline&viewList=' +
    encodeURIComponent(list), null);
const selectHtml = (html, name) => new RegExp(`<select name="${name}">(.*?)</select>`, 'su').exec(html)[1];
const diffOf = (from, to) => (0, index_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    from: (0, index_js_2.normalizeApplicationPackage)(from),
    to: (0, index_js_2.normalizeApplicationPackage)(to),
    storage: [],
}).text;
(0, node_test_1.default)('timeline never pre-selects by field order', async () => {
    const authored = twoLinks();
    const t = taskTarget(authored);
    const { service } = stubService(authored);
    const { html } = await formFor(service, t.frame.listSurfaceId);
    for (const name of ['relation', 'start', 'end'])
        strict_1.default.doesNotMatch(selectHtml(html, name).replace(/<option value=""[^>]*>[^<]*<\/option>/u, ''), /selected/u, name + ' was chosen for the person');
    for (const extra of [
        {},
        { relationId: t.links[0].relationId },
        {
            relationId: t.links[0].relationId,
            startFieldId: t.points[0].point.fieldId,
        },
    ])
        strict_1.default.throws(() => draft(authored, extra), /Choose the (link to group by|Start|Finish)/u);
    // One link and field names that say start and finish: pre-selected.
    const one = shop();
    const named = taskTarget(one);
    const page = await formFor(stubService(one).service, named.frame.listSurfaceId);
    strict_1.default.match(selectHtml(page.html, 'relation'), /value="[^"]+" selected/u);
    strict_1.default.match(selectHtml(page.html, 'start'), /selected>Start date</u);
    strict_1.default.match(selectHtml(page.html, 'end'), /selected>Finish date</u);
    strict_1.default.equal(draft(one).body.sources[0].kind, 'relatedInterval');
});
(0, node_test_1.default)('two links to one row type are named by their own labels at approval', async () => {
    const authored = twoLinks();
    const t = taskTarget(authored);
    strict_1.default.deepEqual(t.links.map((l) => l.label).sort(), [
        'Backup project',
        'Lead project',
    ]);
    const backup = t.links.find((l) => l.label === 'Backup project');
    const choices = {
        relationId: backup.relationId,
        startFieldId: t.points[0].point.fieldId,
        endFieldId: t.points[1].point.fieldId,
    };
    const revision = draft(authored, choices);
    const { service } = stubService(authored);
    const form = await formFor(service, t.frame.listSurfaceId);
    const value = (name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)[1];
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addTimelineViewRevision',
        list: value('list'),
        source: value('source'),
        label: 'Shop timeline',
        relation: choices.relationId,
        start: choices.startFieldId,
        end: choices.endFieldId,
        lifecycle: 'active',
    });
    strict_1.default.match(response.html, /by the link “Backup project”/u);
    strict_1.default.doesNotMatch(response.html, /Lead project/u);
    const live = apply(authored, revision).authored;
    const diff = diffOf(authored, live);
    strict_1.default.ok(diff.includes('by the link “Backup project”'), diff);
    strict_1.default.ok(!diff.includes('Lead project'), diff);
});
(0, node_test_1.default)('timeline says on the form, preview and diff which records are not shown', async () => {
    const authored = shop();
    const t = taskTarget(authored);
    const sentence = 'A record without both dates, with a finish before its start, or without a Project is not shown.';
    const { service } = stubService(authored);
    const form = await formFor(service, t.frame.listSurfaceId);
    strict_1.default.ok(form.html.includes(sentence), 'form');
    const value = (name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)[1];
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addTimelineViewRevision',
        list: value('list'),
        source: value('source'),
        label: 'Shop timeline',
        relation: t.links[0].relationId,
        start: t.points[0].point.fieldId,
        end: t.points[1].point.fieldId,
        lifecycle: 'active',
    });
    strict_1.default.ok(response.html.includes(sentence), 'preview');
    const live = apply(authored, draft(authored)).authored;
    strict_1.default.ok(diffOf(authored, live).includes(sentence), 'diff');
});
