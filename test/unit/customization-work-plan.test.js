"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-PLAN-1: the change that declares a work plan. Two trades (a workshop
 * and a repair desk) use it under their own names; it adds the plan's page
 * and the two booking reads the booking calendar already uses, and nothing
 * else; every refusal says what to do; the form and the scripted drafter
 * give the same member; an app without it keeps its bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const work_plan_form_js_1 = require("../../apps/web/src/work-plan-form.js");
const work_plan_js_1 = require("../../apps/web/src/work-plan.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const index_js_3 = require("../../packages/customization/src/change-kinds/index.js");
const add_work_plan_js_1 = require("../../packages/customization/src/change-kinds/add-work-plan.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const timeline_admission_js_1 = require("../../packages/postgres-provider/src/timeline-admission.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const authoredPath = 'apps/web/release/app.authored.json';
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const shop = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP, { clock: true });
const before = (0, work_plan_shop_js_1.applied)(base, shop.chain.slice(0, -1));
const offers = (0, index_js_2.workPlanOffers)(before);
const input = (0, work_plan_shop_js_1.planInput)(work_plan_shop_js_1.WORKSHOP);
const draft = (extra = {}) => (0, index_js_2.draftWorkPlan)(offers, { ...input, ...extra });
const asPatch = (revision) => revision;
const rows = (d, key) => d[key];
const diffOf = (from, to) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: (0, index_js_1.normalizeApplicationPackage)(from),
    to: (0, index_js_1.normalizeApplicationPackage)(to),
    storage: [],
}).text;
(0, node_test_1.default)('two trades use one change; it adds a page and two booking reads, no right', () => {
    for (const trade of [work_plan_shop_js_1.WORKSHOP, work_plan_shop_js_1.REPAIR]) {
        const { chain, revision, authored } = (0, work_plan_shop_js_1.shopWithPlan)(base, trade);
        const was = (0, work_plan_shop_js_1.applied)(base, chain.slice(0, -1));
        for (const key of [
            'entities',
            'fields',
            'relations',
            'permissions',
            'operations',
            'stateMachines',
        ])
            strict_1.default.deepEqual(rows(authored, key), rows(was, key), key);
        const added = rows(authored, 'queries').filter((q) => !rows(was, 'queries').some((x) => x.queryId === q.queryId));
        const known = new Set(rows(was, 'permissions').map((p) => String(p.permissionId)));
        strict_1.default.equal(added.length, 2);
        for (const q of added)
            strict_1.default.ok(known.has(q.permission.targetId), 'an added read stands under a right that was there');
        strict_1.default.deepEqual(rows(authored, 'surfaces')
            .map((s) => s.surfaceId)
            .filter((s) => !rows(was, 'surfaces').some((x) => x.surfaceId === s)), [revision.surfaceId]);
        strict_1.default.equal((0, index_js_1.timelineReader)(revision.body), index_js_1.WORK_PLAN_READER);
    }
});
(0, node_test_1.default)('it compiles for a tenant in the isolated worker', async () => {
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: shop.chain,
        tip: (0, index_js_2.serializeRelease)(tip),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 900));
    // A runtime one number older refuses the release; without the plan, or
    // rolled back to the release before it, nothing asks for that number.
    const family = protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest;
    const floor = (release) => (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application.compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === family).requiredRuntimeCapability;
    const release = (authored) => {
        const next = structuredClone(authored);
        next.package = base.package;
        return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), next, (0, apply_js_1.customPermissionBindings)(next));
    };
    const needed = floor(release(shop.authored));
    strict_1.default.equal(needed.minimumVersion, index_js_1.WORK_PLAN_READER);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, needed), null);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, needed, {
        [family]: {
            capabilityId: needed.capabilityId,
            maximumSupportedVersion: index_js_1.WORK_PLAN_READER - 1,
        },
    }) ?? '', /requires version 207/u);
    strict_1.default.ok(floor(release(before)).minimumVersion < index_js_1.WORK_PLAN_READER);
});
(0, node_test_1.default)('the declaration is admitted only at its own reader floor', () => {
    const s = rows(shop.authored, 'surfaces').find((x) => x.surfaceId === shop.revision.surfaceId);
    const manifest = {
        surfaces: [
            {
                ...s,
                lifecycle: 'retired',
                dataSourceQueryId: shop.revision.body.listQuery.queryId,
            },
        ],
    };
    strict_1.default.equal((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_READER, {}), null);
    strict_1.default.match(String((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_READER - 1, {})), /reader floor/u);
});
(0, node_test_1.default)('each refusal names what to choose', () => {
    const none = (0, index_js_2.workPlanOffers)((0, work_plan_shop_js_1.applied)(base, (0, work_plan_shop_js_1.shopChain)(base, work_plan_shop_js_1.WORKSHOP, { plan: false })));
    strict_1.default.throws(() => (0, index_js_2.draftWorkPlan)(none, input), /Station has no working hours yet\. Set its working days and hours first/u);
    strict_1.default.throws(() => draft({ relationId: '' }), /Choose the link from Job/u);
    strict_1.default.throws(() => draft({ neededFieldId: '' }), /Choose a listed field for the hours it needs/u);
    strict_1.default.throws(() => draft({ dueFieldId: input.priorityFieldId }), /Choose a listed field for the due date/u);
    for (const stages of [
        { ...input.stages, done: [] },
        { ...input.stages, agreed: [], started: [] },
        { ...input.stages, quoted: input.stages.agreed },
        { ...input.stages, quoted: ['northstar.app:state.other'] },
    ])
        strict_1.default.throws(() => draft({ stages }), /Give each stage one meaning/u);
    strict_1.default.throws(() => (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(shop.authored), input), /Job already has a work plan\. Change that one\./u);
    const second = { ...draft(), surfaceId: (0, work_plan_shop_js_1.id)('surface', 'work_plan_x') };
    const twice = (0, index_js_2.applyCustomizationPatches)(base, [
        ...shop.chain,
        asPatch(second),
    ]);
    strict_1.default.equal(twice.status, 'refused');
    strict_1.default.match(JSON.stringify(twice), /already has a work plan/u);
});
// BATCH-267: the two view kinds that can be opened where people sign in share
// the plan's schema; a plan never travels under their name.
(0, node_test_1.default)('a plan sent as a timeline or a calendar of resources is refused', () => {
    const earlier = shop.chain.slice(0, -1);
    for (const [kind, prefix] of [
        ['addTimelineViewRevision', ':surface.custom_gantt_'],
        ['addCalendarResourceRowsRevision', ':surface.custom_timeline_'],
    ]) {
        const result = (0, index_js_2.applyCustomizationPatches)(base, [
            ...earlier,
            {
                ...shop.revision,
                kind,
                surfaceId: shop.revision.surfaceId.replace(':surface.custom_work_plan_', prefix),
                ...(kind === 'addCalendarResourceRowsRevision' && {
                    minted: { detail: null, windows: [] },
                }),
            },
        ]);
        strict_1.default.equal(result.status, 'refused', kind);
        strict_1.default.match(JSON.stringify(result), /drafted against an older version/u);
    }
});
// PLAN-DATES-1: the one new choice, in the form, the draft and the approver's text.
(0, node_test_1.default)('what starts together is a second link, at its own reader, and never the first one', () => {
    const pair = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.REPAIR, { together: true });
    const source = pair.revision.body.sources[0];
    strict_1.default.ok(source.kind === 'plannedWork');
    strict_1.default.equal(source.withRelationId, (0, work_plan_shop_js_1.id)('relation', 'repair_starts_with'));
    strict_1.default.equal((0, index_js_1.timelineReader)(pair.revision.body), index_js_1.WORK_PLAN_TOGETHER_READER);
    const manifest = {
        surfaces: rows(pair.authored, 'surfaces')
            .filter((x) => x.surfaceId === pair.revision.surfaceId)
            .map((s) => ({
            ...s,
            lifecycle: 'retired',
            dataSourceQueryId: pair.revision.body.listQuery.queryId,
        })),
    };
    strict_1.default.equal((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_TOGETHER_READER, {}), null);
    strict_1.default.match(String((0, timeline_admission_js_1.timelineBindingsProblem)(manifest, index_js_1.WORK_PLAN_TOGETHER_READER - 1, {})), /reader floor/u);
    const was = (0, work_plan_shop_js_1.applied)(base, pair.chain.slice(0, -1));
    strict_1.default.match(diffOf(was, pair.authored), /Work with a “Starts with” starts at the same moment as that Repair, each on its own Technician: where one of them has no free hours, both wait.*a quote never holds agreed work/su);
    const form = (0, work_plan_form_js_1.workPlanForm)((0, index_js_2.workPlanOffers)(pair.authored).find((o) => o.entityId === pair.revision.body.entityId));
    strict_1.default.match(form, /What it starts together with <select name="withRelationId">.*<option value="northstar\.app:relation\.custom_repair_starts_with" selected>Starts with</su);
    const both = {
        ...(0, work_plan_shop_js_1.planInput)(work_plan_shop_js_1.REPAIR),
        withRelationId: (0, work_plan_shop_js_1.id)('relation', 'repair_waits_for'),
    };
    strict_1.default.throws(() => (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(was), both), /Choose two different links: one for what it waits for, one for what it starts together with\./u);
    // Without the choice nothing of it is in the plan.
    strict_1.default.ok(!JSON.stringify(shop.revision).includes('withRelationId'));
});
(0, node_test_1.default)('a plan is changed, taken off and never kept from an older version', () => {
    const now = (0, index_js_2.workPlanOffers)(shop.authored);
    const change = (0, index_js_2.draftWorkPlan)(now, {
        kind: 'addWorkPlan',
        label: 'Shop floor',
        surface: shop.revision.surfaceId,
        dueFieldId: '',
    });
    strict_1.default.equal(change.predecessor, shop.revision.revisionId);
    const source = change.body.sources[0];
    strict_1.default.ok(source.kind === 'plannedWork');
    strict_1.default.equal(source.dueFieldId, undefined, 'an empty choice takes it off');
    strict_1.default.equal(source.neededFieldId, input.neededFieldId, 'the rest stays');
    const changed = (0, work_plan_shop_js_1.applied)(base, [...shop.chain, asPatch(change)]);
    const stale = (0, index_js_2.applyCustomizationPatches)(base, [
        ...shop.chain,
        asPatch(change),
        asPatch({ ...change, revisionId: crypto.randomUUID() }),
    ]);
    strict_1.default.equal(stale.status, 'refused');
    const removal = (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(changed), {
        kind: 'addWorkPlan',
        label: 'Shop floor',
        surface: change.surfaceId,
        lifecycle: 'retired',
    });
    const removed = (0, work_plan_shop_js_1.applied)(base, [
        ...shop.chain,
        asPatch(change),
        asPatch(removal),
    ]);
    strict_1.default.match(diffOf(changed, removed), /Removes the work plan “Shop floor”/u);
    // And another can be made once the first is gone.
    (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(removed), input);
});
(0, node_test_1.default)('the approver reads every choice, and what the plan leaves out', () => {
    const text = diffOf(before, shop.authored);
    for (const part of [
        /Adds the work plan “Job plan” of Job\./u,
        /takes the hours in “Hours needed”, day by day, on the Station in “Station”/u,
        /Hours clocked on the Job are taken off/u,
        /“Priority” \(1 first\)/u,
        /the nearest “Due”/u,
        /the oldest “Ordered on”/u,
        /quoted: Quote; agreed: Ordered; started: In progress; done: Finished\. Not in the plan: Cancelled\./u,
        /Booked time of a Station is taken off/u,
        /adds no permissions/u,
    ])
        strict_1.default.match(text, part);
});
(0, node_test_1.default)('the form and the scripted drafter give the same member', async () => {
    const targets = (0, index_js_2.customizationTargets)(before);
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
        draft: (value) => {
            drafts.push(value);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'Adds the work plan',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
    };
    const list = shop.revision.body.listSurfaceId;
    const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize&viewType=workPlan&viewList=' +
        encodeURIComponent(list), null);
    // Nothing is chosen for the owner, and the hours found are said.
    strict_1.default.doesNotMatch(html, / selected>/u);
    strict_1.default.match(html, /Station works from 08:00 to 16:00/u);
    const source = /name="source" value="([^"]+)"/u.exec(html)[1];
    const { stages, kind, label, entity, ...choices } = input;
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind,
        label,
        entity,
        source,
        lifecycle: 'active',
        ...choices,
        ...Object.fromEntries(Object.entries(stages).flatMap(([phase, ids]) => ids.map((s) => ['stage:' + s, phase]))),
        ['stage:' + (0, work_plan_shop_js_1.stateOf)(work_plan_shop_js_1.WORKSHOP, 'Cancelled')]: '',
    });
    strict_1.default.equal(drafts.length, 1, html.slice(0, 300));
    const built = drafts[0];
    const drafted = (0, index_js_3.changeKindMembers)(add_work_plan_js_1.workPlanKind, index_js_2.DRAFTER_KINDS.addWorkPlan.input.parse(input), targets, () => before)[0];
    strict_1.default.deepEqual(built.body, drafted.body);
    strict_1.default.equal(built.resultDigest, (0, index_js_1.timelineDigest)(drafted.body));
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(drafted).status, 'parsed');
});
(0, node_test_1.default)('a scripted model drafts it from the listed offer alone', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(before);
    const targets = (0, index_js_2.customizationTargets)(definition);
    const seen = [];
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addWorkPlan'] },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'add-work-plan',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Plan our jobs day by day on the stations', targets, { maximumRepairs: 0, definition });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 600));
    strict_1.default.deepEqual(result.patch.body, draft().body);
    const told = JSON.stringify(seen);
    for (const listed of [
        input.neededFieldId,
        input.relationId,
        ...input.stages.done,
    ])
        strict_1.default.ok(told.includes(listed), listed + ' is listed to the model');
    (0, work_plan_shop_js_1.applied)(before, [result.patch]);
});
(0, node_test_1.default)('the page says each reason in words and shows no plan in part', () => {
    const page = {
        today: '2026-11-02',
        days: ['2026-11-02'],
        rows: [
            {
                recordId: 'saw',
                label: 'Saw <1>',
                down: false,
                days: [
                    {
                        total: 21600,
                        other: 5400,
                        work: [{ recordId: 'a', seconds: 9000 }],
                    },
                ],
            },
        ],
        lines: [
            {
                recordId: 'a',
                label: 'A&B',
                phase: 'agreed',
                resourceId: 'saw',
                start: '2026-11-02',
                end: '2026-11-02',
                remaining: 9000,
                due: '2026-11-01',
                spare: -1,
                marks: ['fixedPassed'],
                notPlanned: null,
                after: { recordId: null, label: null, end: null },
            },
            {
                recordId: 'b',
                label: 'B',
                phase: 'quoted',
                resourceId: 'saw',
                start: null,
                end: null,
                remaining: null,
                due: null,
                spare: null,
                marks: [],
                notPlanned: 'noHours',
                after: null,
            },
        ],
        quotedLeftOut: false,
        fullHours: true,
        clocked: true,
        noPlan: null,
        unlisted: 0,
        outside: { count: 0, more: false },
        someBookingsHidden: false,
    };
    const html = (0, work_plan_js_1.workPlanBody)(page, { resource: 'Station' }, (r) => '/?r=' + r);
    for (const part of [
        'Saw &lt;1&gt;',
        '4 h of 6 h',
        'Other work 1 h 30 min',
        '1 calendar day late',
        'Its fixed date has passed',
        'It has no hours. Fill in how many it needs.',
        'with its full hours',
        'Time on a clock that is still running is taken off up to now.',
        '1 planned · 1 late · 1 not planned',
    ])
        strict_1.default.ok(html.includes(part), part + '\n' + html);
    for (const quiet of ['at the same time', 'More than its', 'not in this plan'])
        strict_1.default.ok(!html.includes(quiet), quiet);
    // A double booking, both names as far as they may be read; a day booked for
    // longer than its hours; what is left out, by number.
    const day = page.rows[0].days[0];
    const row = (more) => ({
        ...page,
        lines: [{ ...page.lines[0], marks: ['bookedTwice', 'bookedOutside'] }],
        rows: [{ ...page.rows[0], days: [{ ...day, other: 34200, ...more }] }],
        unlisted: 3,
        outside: { count: 12, more: false },
        someBookingsHidden: true,
    });
    const twice = (0, work_plan_js_1.workPlanBody)(row({
        twice: { work: [{ recordId: 'a', label: 'A&B' }], other: true },
    }), { resource: 'Station' }, (r) => '/?r=' + r);
    for (const part of [
        '12 h of 6 h',
        '<strong>Booked twice at the same time</strong>: <a href="/?r=a">A&amp;B</a>, something not shown here',
        'It is booked at the same time as something else',
        'It is also booked for a time without working hours',
        '12 records stand in stages that are not in this plan.',
        'Station: 3 more without work are not listed.',
        'counts twice',
    ])
        strict_1.default.ok(twice.includes(part), part + '\n' + twice);
    const long = (0, work_plan_js_1.workPlanBody)(row({}), { resource: 'Station' }, String);
    strict_1.default.match(long, /12 h of 6 h<p><strong>More than its hours/u);
    const nothing = (0, work_plan_js_1.workPlanBody)({ ...page, noPlan: 'bookingsHidden', rows: [], lines: [] }, { resource: 'Station' }, String);
    strict_1.default.match(nothing, /No plan can be shown\..*would look free/u);
    strict_1.default.doesNotMatch(nothing, /<table/u);
});
