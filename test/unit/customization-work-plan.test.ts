/**
 * SHOP-PLAN-1: the change that declares a work plan. Two trades (a workshop
 * and a repair desk) use it under their own names; it adds the plan's page
 * and the two booking reads the booking calendar already uses, and nothing
 * else; every refusal says what to do; the form and the scripted drafter
 * give the same member; an app without it keeps its bytes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { workPlanForm } from '../../apps/web/src/work-plan-form.js';
import { workPlanBody } from '../../apps/web/src/work-plan.js';
import {
  WORK_PLAN_READER,
  WORK_PLAN_TOGETHER_READER,
  normalizeApplicationPackage,
  timelineDigest,
  timelineReader,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFTER_KINDS,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  type DraftingModel,
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  draftWorkPlan,
  parseCustomizationPatch,
  renderReleaseDiff,
  serializeRelease,
  workPlanOffers,
  type CustomizationPatch,
  type WorkPlanRevision,
} from '../../packages/customization/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { unsupportedRuntimeCapability } from '../../packages/runtime/src/request-runtime-view.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { changeKindMembers } from '../../packages/customization/src/change-kinds/index.js';
import { workPlanKind } from '../../packages/customization/src/change-kinds/add-work-plan.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { timelineBindingsProblem } from '../../packages/postgres-provider/src/timeline-admission.js';
import {
  REPAIR,
  WORKSHOP,
  applied,
  id,
  planInput,
  shopChain,
  shopWithPlan,
  stateOf,
  type Row,
} from '../helpers/work-plan-shop.js';

const authoredPath = 'apps/web/release/app.authored.json';
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const shop = shopWithPlan(base, WORKSHOP, { clock: true });
const before = applied(base, shop.chain.slice(0, -1));
const offers = workPlanOffers(before);
const input = planInput(WORKSHOP);
const draft = (extra: Row = {}) =>
  draftWorkPlan(offers, { ...input, ...extra });
const asPatch = (revision: WorkPlanRevision) =>
  revision as unknown as CustomizationPatch;
const rows = (d: Row, key: string) => d[key] as Row[];
const diffOf = (from: Row, to: Row) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(from) as never,
    to: normalizeApplicationPackage(to) as never,
    storage: [],
  }).text;

test('two trades use one change; it adds a page and two booking reads, no right', () => {
  for (const trade of [WORKSHOP, REPAIR]) {
    const { chain, revision, authored } = shopWithPlan(base, trade);
    const was = applied(base, chain.slice(0, -1));
    for (const key of [
      'entities',
      'fields',
      'relations',
      'permissions',
      'operations',
      'stateMachines',
    ])
      assert.deepEqual(rows(authored, key), rows(was, key), key);
    const added = rows(authored, 'queries').filter(
      (q) => !rows(was, 'queries').some((x) => x.queryId === q.queryId),
    );
    const known = new Set(
      rows(was, 'permissions').map((p) => String(p.permissionId)),
    );
    assert.equal(added.length, 2);
    for (const q of added)
      assert.ok(
        known.has((q.permission as { targetId: string }).targetId),
        'an added read stands under a right that was there',
      );
    assert.deepEqual(
      rows(authored, 'surfaces')
        .map((s) => s.surfaceId)
        .filter((s) => !rows(was, 'surfaces').some((x) => x.surfaceId === s)),
      [revision.surfaceId],
    );
    assert.equal(timelineReader(revision.body), WORK_PLAN_READER);
  }
});

test('it compiles for a tenant in the isolated worker', async () => {
  const tip = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled') as unknown,
  ).application;
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: shop.chain,
    tip: serializeRelease(tip),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 900),
  );
  // A runtime one number older refuses the release; without the plan, or
  // rolled back to the release before it, nothing asks for that number.
  const family = PROJECTION_FAMILY_IDS.surfaceManifest;
  const floor = (release: unknown) =>
    parseCompiledApplication(
      release,
    ).application.compiled.bundle.releaseManifest.projections.find(
      (entry) => entry.familyId === family,
    )!.requiredRuntimeCapability;
  const release = (authored: Row) => {
    const next = structuredClone(authored);
    next.package = base.package;
    return nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      next,
      customPermissionBindings(next),
    );
  };
  const needed = floor(release(shop.authored));
  assert.equal(needed.minimumVersion, WORK_PLAN_READER);
  assert.equal(unsupportedRuntimeCapability(family, needed), null);
  assert.match(
    unsupportedRuntimeCapability(family, needed, {
      [family]: {
        capabilityId: needed.capabilityId,
        maximumSupportedVersion: WORK_PLAN_READER - 1,
      },
    }) ?? '',
    /requires version 207/u,
  );
  assert.ok(floor(release(before)).minimumVersion < WORK_PLAN_READER);
});

test('the declaration is admitted only at its own reader floor', () => {
  const s = rows(shop.authored, 'surfaces').find(
    (x) => x.surfaceId === shop.revision.surfaceId,
  )!;
  const manifest = {
    surfaces: [
      {
        ...s,
        lifecycle: 'retired',
        dataSourceQueryId: shop.revision.body.listQuery.queryId,
      },
    ],
  };
  assert.equal(timelineBindingsProblem(manifest, WORK_PLAN_READER, {}), null);
  assert.match(
    String(timelineBindingsProblem(manifest, WORK_PLAN_READER - 1, {})),
    /reader floor/u,
  );
});

test('each refusal names what to choose', () => {
  const none = workPlanOffers(
    applied(base, shopChain(base, WORKSHOP, { plan: false })),
  );
  assert.throws(
    () => draftWorkPlan(none, input),
    /Station has no working hours yet\. Set its working days and hours first/u,
  );
  assert.throws(() => draft({ relationId: '' }), /Choose the link from Job/u);
  assert.throws(
    () => draft({ neededFieldId: '' }),
    /Choose a listed field for the hours it needs/u,
  );
  assert.throws(
    () => draft({ dueFieldId: input.priorityFieldId }),
    /Choose a listed field for the due date/u,
  );
  for (const stages of [
    { ...input.stages, done: [] },
    { ...input.stages, agreed: [], started: [] },
    { ...input.stages, quoted: input.stages.agreed },
    { ...input.stages, quoted: ['northstar.app:state.other'] },
  ])
    assert.throws(() => draft({ stages }), /Give each stage one meaning/u);
  assert.throws(
    () => draftWorkPlan(workPlanOffers(shop.authored), input),
    /Job already has a work plan\. Change that one\./u,
  );
  const second = { ...draft(), surfaceId: id('surface', 'work_plan_x') };
  const twice = applyCustomizationPatches(base, [
    ...shop.chain,
    asPatch(second as WorkPlanRevision),
  ]);
  assert.equal(twice.status, 'refused');
  assert.match(JSON.stringify(twice), /already has a work plan/u);
});

// BATCH-267: the two view kinds that can be opened where people sign in share
// the plan's schema; a plan never travels under their name.
test('a plan sent as a timeline or a calendar of resources is refused', () => {
  const earlier = shop.chain.slice(0, -1);
  for (const [kind, prefix] of [
    ['addTimelineViewRevision', ':surface.custom_gantt_'],
    ['addCalendarResourceRowsRevision', ':surface.custom_timeline_'],
  ] as const) {
    const result = applyCustomizationPatches(base, [
      ...earlier,
      {
        ...shop.revision,
        kind,
        surfaceId: shop.revision.surfaceId.replace(
          ':surface.custom_work_plan_',
          prefix,
        ),
        ...(kind === 'addCalendarResourceRowsRevision' && {
          minted: { detail: null, windows: [] },
        }),
      } as unknown as CustomizationPatch,
    ]);
    assert.equal(result.status, 'refused', kind);
    assert.match(JSON.stringify(result), /drafted against an older version/u);
  }
});

// PLAN-DATES-1: the one new choice, in the form, the draft and the approver's text.
test('what starts together is a second link, at its own reader, and never the first one', () => {
  const pair = shopWithPlan(base, REPAIR, { together: true });
  const source = pair.revision.body.sources[0]!;
  assert.ok(source.kind === 'plannedWork');
  assert.equal(source.withRelationId, id('relation', 'repair_starts_with'));
  assert.equal(timelineReader(pair.revision.body), WORK_PLAN_TOGETHER_READER);
  const manifest = {
    surfaces: rows(pair.authored, 'surfaces')
      .filter((x) => x.surfaceId === pair.revision.surfaceId)
      .map((s) => ({
        ...s,
        lifecycle: 'retired',
        dataSourceQueryId: pair.revision.body.listQuery.queryId,
      })),
  };
  assert.equal(
    timelineBindingsProblem(manifest, WORK_PLAN_TOGETHER_READER, {}),
    null,
  );
  assert.match(
    String(
      timelineBindingsProblem(manifest, WORK_PLAN_TOGETHER_READER - 1, {}),
    ),
    /reader floor/u,
  );
  const was = applied(base, pair.chain.slice(0, -1));
  assert.match(
    diffOf(was, pair.authored),
    /Work with a “Starts with” starts at the same moment as that Repair, each on its own Technician: where one of them has no free hours, both wait.*a quote never holds agreed work/su,
  );
  const form = workPlanForm(
    workPlanOffers(pair.authored).find(
      (o) => o.entityId === pair.revision.body.entityId,
    )!,
  );
  assert.match(
    form,
    /What it starts together with <select name="withRelationId">.*<option value="northstar\.app:relation\.custom_repair_starts_with" selected>Starts with</su,
  );
  const both = {
    ...planInput(REPAIR),
    withRelationId: id('relation', 'repair_waits_for'),
  };
  assert.throws(
    () => draftWorkPlan(workPlanOffers(was), both),
    /Choose two different links: one for what it waits for, one for what it starts together with\./u,
  );
  // Without the choice nothing of it is in the plan.
  assert.ok(!JSON.stringify(shop.revision).includes('withRelationId'));
});

test('a plan is changed, taken off and never kept from an older version', () => {
  const now = workPlanOffers(shop.authored);
  const change = draftWorkPlan(now, {
    kind: 'addWorkPlan',
    label: 'Shop floor',
    surface: shop.revision.surfaceId,
    dueFieldId: '',
  });
  assert.equal(change.predecessor, shop.revision.revisionId);
  const source = change.body.sources[0]!;
  assert.ok(source.kind === 'plannedWork');
  assert.equal(source.dueFieldId, undefined, 'an empty choice takes it off');
  assert.equal(source.neededFieldId, input.neededFieldId, 'the rest stays');
  const changed = applied(base, [...shop.chain, asPatch(change)]);
  const stale = applyCustomizationPatches(base, [
    ...shop.chain,
    asPatch(change),
    asPatch({ ...change, revisionId: crypto.randomUUID() }),
  ]);
  assert.equal(stale.status, 'refused');
  const removal = draftWorkPlan(workPlanOffers(changed), {
    kind: 'addWorkPlan',
    label: 'Shop floor',
    surface: change.surfaceId,
    lifecycle: 'retired',
  });
  const removed = applied(base, [
    ...shop.chain,
    asPatch(change),
    asPatch(removal),
  ]);
  assert.match(diffOf(changed, removed), /Removes the work plan “Shop floor”/u);
  // And another can be made once the first is gone.
  draftWorkPlan(workPlanOffers(removed), input);
});

test('the approver reads every choice, and what the plan leaves out', () => {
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
    assert.match(text, part);
});

test('the form and the scripted drafter give the same member', async () => {
  const targets = customizationTargets(before as never);
  const drafts: unknown[] = [];
  const service = {
    targets: () => Promise.resolve(targets),
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
    draft: (value: unknown) => {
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
  } as unknown as CustomizeScreenService;
  const list = shop.revision.body.listSurfaceId;
  const { html } = await renderCustomizeScreen(
    service,
    'http://local/?customize&viewType=workPlan&viewList=' +
      encodeURIComponent(list),
    null,
  );
  // Nothing is chosen for the owner, and the hours found are said.
  assert.doesNotMatch(html, / selected>/u);
  assert.match(html, /Station works from 08:00 to 16:00/u);
  const source = /name="source" value="([^"]+)"/u.exec(html)![1]!;
  const { stages, kind, label, entity, ...choices } = input;
  await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'draft',
    kind,
    label,
    entity,
    source,
    lifecycle: 'active',
    ...choices,
    ...Object.fromEntries(
      Object.entries(stages).flatMap(([phase, ids]) =>
        ids.map((s) => ['stage:' + s, phase]),
      ),
    ),
    ['stage:' + stateOf(WORKSHOP, 'Cancelled')]: '',
  });
  assert.equal(drafts.length, 1, html.slice(0, 300));
  const built = drafts[0] as WorkPlanRevision;
  const drafted = changeKindMembers(
    workPlanKind,
    DRAFTER_KINDS.addWorkPlan.input.parse(input),
    targets,
    () => before,
  )[0] as WorkPlanRevision;
  assert.deepEqual(built.body, drafted.body);
  assert.equal(built.resultDigest, timelineDigest(drafted.body));
  assert.equal(parseCustomizationPatch(drafted).status, 'parsed');
});

test('a scripted model drafts it from the listed offer alone', async () => {
  const definition = normalizeApplicationPackage(before) as unknown as Row;
  const targets = customizationTargets(definition as never);
  const seen: Parameters<DraftingModel['next']>[0][] = [];
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addWorkPlan'] },
    },
    { name: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await draftPatchFromRequest(
    {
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
    },
    'Plan our jobs day by day on the stations',
    targets,
    { maximumRepairs: 0, definition },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  assert.deepEqual((result.patch as WorkPlanRevision).body, draft().body);
  const told = JSON.stringify(seen);
  for (const listed of [
    input.neededFieldId,
    input.relationId,
    ...input.stages.done,
  ])
    assert.ok(told.includes(listed), listed + ' is listed to the model');
  applied(before, [result.patch as CustomizationPatch]);
});

test('the page says each reason in words and shows no plan in part', () => {
  const page: WorkPlanPage = {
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
  const html = workPlanBody(page, { resource: 'Station' }, (r) => '/?r=' + r);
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
    assert.ok(html.includes(part), part + '\n' + html);
  for (const quiet of ['at the same time', 'More than its', 'not in this plan'])
    assert.ok(!html.includes(quiet), quiet);
  // A double booking, both names as far as they may be read; a day booked for
  // longer than its hours; what is left out, by number.
  const day = page.rows[0]!.days[0]!;
  const row = (more: Partial<typeof day>) => ({
    ...page,
    lines: [{ ...page.lines[0]!, marks: ['bookedTwice', 'bookedOutside'] }],
    rows: [{ ...page.rows[0]!, days: [{ ...day, other: 34200, ...more }] }],
    unlisted: 3,
    outside: { count: 12, more: false },
    someBookingsHidden: true,
  });
  const twice = workPlanBody(
    row({
      twice: { work: [{ recordId: 'a', label: 'A&B' }], other: true },
    }) as WorkPlanPage,
    { resource: 'Station' },
    (r) => '/?r=' + r,
  );
  for (const part of [
    '12 h of 6 h',
    '<strong>Booked twice at the same time</strong>: <a href="/?r=a">A&amp;B</a>, something not shown here',
    'It is booked at the same time as something else',
    'It is also booked for a time without working hours',
    '12 records stand in stages that are not in this plan.',
    'Station: 3 more without work are not listed.',
    'counts twice',
  ])
    assert.ok(twice.includes(part), part + '\n' + twice);
  const long = workPlanBody(
    row({}) as WorkPlanPage,
    { resource: 'Station' },
    String,
  );
  assert.match(long, /12 h of 6 h<p><strong>More than its hours/u);
  const nothing = workPlanBody(
    { ...page, noPlan: 'bookingsHidden', rows: [], lines: [] },
    { resource: 'Station' },
    String,
  );
  assert.match(nothing, /No plan can be shown\..*would look free/u);
  assert.doesNotMatch(nothing, /<table/u);
});
