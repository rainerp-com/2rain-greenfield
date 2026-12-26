import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import test from 'node:test';
import {
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  serializeRelease,
  draftTimelineViewFromInput,
  draftTimelineViewRevision,
  parseCustomizationPatch,
  renderReleaseDiff,
  timelineViewChoices,
  timelineViewTargets,
  DRAFTER_KINDS,
  type TimelineViewRevision,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  normalizeApplicationPackage,
  RESOURCE_TIMELINE_READER,
  TIMELINE_DETAIL_SURFACE_READER,
  timelineDigest,
  timelineReader,
} from '../../packages/canonical-model/src/index.js';
import { dispatchDefinition } from '../helpers/dispatch-definition.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const id = (kind: string, name: string) => 'northstar.app:' + kind + '.' + name;
const TASK = id('entity', 'custom_task');
const PROJECT = id('entity', 'custom_project');
const SITE = id('entity', 'custom_site');

const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
/** Project ← Task (Start date, Finish date, Crew), and Project → Site. */
const SHOP: CustomizationPatch[] = [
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
function shop(): Row {
  const applied = applyCustomizationPatches(base, SHOP);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Row }).authored;
}
const taskTarget = (authored: Row) => {
  const t = timelineViewTargets(
    authored as unknown as Parameters<typeof timelineViewTargets>[0],
  ).find((x) => x.entityId === TASK);
  assert.ok(t, 'Task offers a timeline');
  return t;
};
const apply = (authored: Row, ...patches: unknown[]) =>
  applyCustomizationPatches(
    authored,
    patches.map((p) => {
      const parsed = parseCustomizationPatch(p);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: CustomizationPatch }).patch;
    }),
  );
const draft = (authored: Row, extra: Row = {}) =>
  draftTimelineViewFromInput(authored, {
    kind: 'addTimelineViewRevision',
    label: 'Shop timeline',
    entity: TASK,
    ...extra,
  });

test('timeline equals the served Station schedule under an ID map', () => {
  const d = dispatchDefinition();
  const { body } = d.ordinary.calendarResourceRows;
  const source = body.sources[0]!;
  assert.ok(source.kind === 'relatedInterval');
  const authored = structuredClone(d.authored) as Row;
  authored.surfaces = (authored.surfaces as Row[]).filter(
    (s) => s.surfaceId !== d.ordinary.surfaceId,
  );
  const revision = draftTimelineViewFromInput(authored, {
    kind: 'addTimelineViewRevision',
    label: 'Station schedule',
    entity: body.entityId,
    relationId: source.relationId,
    startFieldId: source.interval.start.fieldId,
    endFieldId: source.interval.end.fieldId,
  });
  assert.deepEqual(revision.body, body);
  assert.equal(timelineReader(revision.body), RESOURCE_TIMELINE_READER);
});

test('timeline offers only single links from the type itself', () => {
  const t = taskTarget(shop());
  assert.deepEqual(
    t.links.map((l) => [l.relationId, l.rowEntity]),
    [[id('relation', 'custom_task_project'), PROJECT]],
  );
  assert.deepEqual(
    t.points.map((p) => p.label),
    ['Start date', 'Finish date'],
  );
  assert.throws(
    () => draft(shop(), { relationId: id('relation', 'custom_project_site') }),
    /Group by a single link from Task/u,
  );
});

test('timeline applies, writes the related-interval rows and mints nothing', () => {
  const authored = shop();
  const revision = draft(authored, {
    factFieldIds: [id('field', 'custom_task_crew')],
  });
  assert.match(revision.surfaceId, /:surface\.custom_gantt_/u);
  const applied = apply(authored, revision);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const after = (applied as { authored: Row }).authored;
  for (const key of [
    'queries',
    'permissions',
    'capabilityRequirements',
    'operations',
    'entities',
    'fields',
    'relations',
  ])
    assert.deepEqual(after[key] ?? null, authored[key] ?? null, key);
  const surface = (after.surfaces as Row[]).find(
    (s) => s.surfaceId === revision.surfaceId,
  )!;
  assert.equal(surface.archetype, 'calendar');
  const rows = surface.calendarResourceRows as {
    body: TimelineViewRevision['body'];
  };
  const s = rows.body.sources[0]!;
  assert.ok(s.kind === 'relatedInterval');
  assert.equal(s.resourceEntityId, PROJECT);
  assert.equal(s.interval.endConvention, 'inclusiveCivil');
  assert.deepEqual(timelineViewChoices(rows.body).factFieldIds, [
    id('field', 'custom_task_crew'),
  ]);
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(authored) as never,
    to: normalizeApplicationPackage(after) as never,
    storage: [],
  }).text;
  assert.ok(
    diff.includes(
      'Adds the timeline “Shop timeline” to Task: one row per Project, by the link “Project”, each Task a bar from Start date to Finish date (inclusive).',
    ),
    diff,
  );
});

// SCREENS-UPGRADE-1: what a bar also says, chosen like the rest.
test('timeline bars show percent done, what they wait for and overlaps only when chosen', () => {
  const applied = applyCustomizationPatches(base, [
    ...SHOP,
    {
      kind: 'addField',
      entity: TASK,
      field: { label: 'Percent done', type: 'number' },
    },
    { kind: 'addLink', label: 'Waits for', entity: TASK, target: TASK },
  ] as CustomizationPatch[]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const authored = (applied as { authored: Row }).authored;
  const t = taskTarget(authored);
  assert.deepEqual(
    t.progress.map((f) => f.label),
    ['Percent done'],
  );
  assert.deepEqual(
    t.waits.map((w) => w.label),
    ['Waits for'],
  );
  // Without them the timeline keeps its bytes and its reader.
  const plain = draft(authored);
  assert.equal(timelineReader(plain.body), RESOURCE_TIMELINE_READER);
  assert.ok(!('progress' in plain.body.sources[0]!));
  const full = draft(authored, {
    progressFieldId: t.progress[0]!.fieldId,
    afterRelationId: t.waits[0]!.relationId,
    warnOverlap: true,
  });
  assert.equal(timelineReader(full.body), TIMELINE_DETAIL_SURFACE_READER);
  const after = apply(authored, full);
  assert.equal(after.status, 'applied', JSON.stringify(after));
  const live = (after as { authored: Row }).authored;
  const words = diffOf(authored, live);
  assert.match(words, /shows “Percent done” as percent done/u);
  assert.match(words, /by the link “Waits for”, and when it starts too early/u);
  assert.match(words, /two bars in one row overlap/u);
  // A revision keeps what it does not name, and null takes it away.
  const kept = draft(live, { surface: full.surfaceId });
  assert.deepEqual(kept.body, full.body);
  const less = draft(live, { surface: full.surfaceId, progressFieldId: null });
  assert.ok(!('progress' in less.body.sources[0]!));
  // A text is no percentage and a link to another type is nothing to wait for.
  assert.throws(
    () => draft(authored, { progressFieldId: id('field', 'custom_task_crew') }),
    /whole or decimal number/u,
  );
  assert.throws(
    () =>
      draft(authored, {
        afterRelationId: id('relation', 'custom_task_project'),
      }),
    /single link from Task to Task/u,
  );
});

test('timeline refuses a tampered row type and equal endpoints', () => {
  const authored = shop();
  const good = draft(authored);
  const s = good.body.sources[0]!;
  assert.ok(s.kind === 'relatedInterval');
  const tampered = structuredClone(good);
  const t = tampered.body.sources[0]!;
  assert.ok(t.kind === 'relatedInterval');
  t.resourceEntityId = SITE;
  tampered.resultDigest = timelineDigest(tampered.body);
  const refused = apply(authored, tampered);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
  );
  assert.throws(
    () =>
      draftTimelineViewRevision(taskTarget(authored), 'X', {
        ...timelineViewChoices(good.body),
        endFieldId: s.interval.start.fieldId,
      }),
    /two different fields/u,
  );
});

test('timeline retire keeps the predecessor body', () => {
  const authored = shop();
  const first = draft(authored);
  const live = (apply(authored, first) as { authored: Row }).authored;
  const retire = draft(live, {
    surface: first.surfaceId,
    lifecycle: 'retired',
  });
  assert.deepEqual(retire.body, first.body);
  const ok = apply(authored, first, retire);
  assert.equal(ok.status, 'applied', JSON.stringify(ok));
  const swapped = structuredClone(retire);
  swapped.body.facts = [
    { fieldId: id('field', 'custom_task_crew'), fieldType: 'textFieldType' },
  ];
  swapped.resultDigest = timelineDigest(swapped.body);
  const refused = apply(authored, first, swapped);
  assert.equal(refused.status, 'refused', JSON.stringify(refused));
});

test('timeline revision keeps its surface and names its predecessor', () => {
  const authored = shop();
  const first = draft(authored);
  const live = (apply(authored, first) as { authored: Row }).authored;
  const t = taskTarget(live);
  assert.equal(t.views.length, 1);
  const second = draftTimelineViewRevision(
    t,
    'Shop timeline',
    {
      ...timelineViewChoices(first.body),
      factFieldIds: [id('field', 'custom_task_crew')],
    },
    t.views[0],
  );
  assert.equal(second.surfaceId, first.surfaceId);
  assert.equal(second.predecessor, first.revisionId);
  assert.equal(apply(authored, first, second).status, 'applied');
  const stale = { ...second, predecessor: null };
  assert.equal(apply(authored, first, stale).status, 'refused');
});

test('timeline is a drafter kind', () => {
  assert.ok('addTimelineViewRevision' in DRAFTER_KINDS);
});

test('timeline compiles in the isolated worker', async () => {
  const authored = shop();
  const revision = draft(authored);
  const parsed = parseCustomizationPatch(revision);
  assert.equal(parsed.status, 'parsed');
  const tip = parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application;
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...SHOP, (parsed as { patch: CustomizationPatch }).patch],
    tip: serializeRelease(tip),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
});

test('timeline screen form drafts the same revision the member applies', async () => {
  const authored = shop();
  const targets = customizationTargets(authored as never);
  const t = targets.timelines?.find((x) => x.entityId === TASK);
  assert.ok(t);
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
    draft: (input: unknown) => {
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
  } as unknown as CustomizeScreenService;
  const picker = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    null,
  );
  assert.match(picker.html, /Add Timeline view/u);
  const form = await renderCustomizeScreen(
    service,
    'http://local/?customize&viewType=timeline&viewList=' +
      encodeURIComponent(t.frame.listSurfaceId),
    null,
  );
  assert.match(form.html, /One row per/u);
  const value = (name: string) =>
    new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)?.[1] ??
    '';
  const response = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'draft',
      kind: 'addTimelineViewRevision',
      list: value('list'),
      source: value('source'),
      label: 'Shop timeline',
      relation: t.links[0]!.relationId,
      start: t.points[0]!.point.fieldId,
      end: t.points[1]!.point.fieldId,
      lifecycle: 'active',
    },
  );
  assert.match(response.html, /Timeline preview/u);
  assert.equal(drafts.length, 1);
  const revision = drafts[0] as TimelineViewRevision;
  assert.equal(apply(authored, revision).status, 'applied');
  assert.deepEqual(revision.body, draft(authored).body);
});

/** Task with two links to Project and two date fields whose names say nothing. */
function twoLinks(): Row {
  const applied = applyCustomizationPatches(base, [
    SHOP[1]!,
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
  ] as CustomizationPatch[]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Row }).authored;
}
const stubService = (authored: Row, drafts: unknown[] = []) => {
  const targets = customizationTargets(authored as never);
  return {
    targets,
    service: {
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
      draft: (input: unknown) => {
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
    } as unknown as CustomizeScreenService,
  };
};
const formFor = (service: CustomizeScreenService, list: string) =>
  renderCustomizeScreen(
    service,
    'http://local/?customize&viewType=timeline&viewList=' +
      encodeURIComponent(list),
    null,
  );
const selectHtml = (html: string, name: string) =>
  new RegExp(`<select name="${name}">(.*?)</select>`, 'su').exec(html)![1]!;
const diffOf = (from: Row, to: Row) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(from) as never,
    to: normalizeApplicationPackage(to) as never,
    storage: [],
  }).text;

test('timeline never pre-selects by field order', async () => {
  const authored = twoLinks();
  const t = taskTarget(authored);
  const { service } = stubService(authored);
  const { html } = await formFor(service, t.frame.listSurfaceId);
  for (const name of ['relation', 'start', 'end'])
    assert.doesNotMatch(
      selectHtml(html, name).replace(
        /<option value=""[^>]*>[^<]*<\/option>/u,
        '',
      ),
      /selected/u,
      name + ' was chosen for the person',
    );
  for (const extra of [
    {},
    { relationId: t.links[0]!.relationId },
    {
      relationId: t.links[0]!.relationId,
      startFieldId: t.points[0]!.point.fieldId,
    },
  ])
    assert.throws(
      () => draft(authored, extra),
      /Choose the (link to group by|Start|Finish)/u,
    );
  // One link and field names that say start and finish: pre-selected.
  const one = shop();
  const named = taskTarget(one);
  const page = await formFor(
    stubService(one).service,
    named.frame.listSurfaceId,
  );
  assert.match(selectHtml(page.html, 'relation'), /value="[^"]+" selected/u);
  assert.match(selectHtml(page.html, 'start'), /selected>Start date</u);
  assert.match(selectHtml(page.html, 'end'), /selected>Finish date</u);
  assert.equal(draft(one).body.sources[0]!.kind, 'relatedInterval');
});

test('two links to one row type are named by their own labels at approval', async () => {
  const authored = twoLinks();
  const t = taskTarget(authored);
  assert.deepEqual(t.links.map((l) => l.label).sort(), [
    'Backup project',
    'Lead project',
  ]);
  const backup = t.links.find((l) => l.label === 'Backup project')!;
  const choices = {
    relationId: backup.relationId,
    startFieldId: t.points[0]!.point.fieldId,
    endFieldId: t.points[1]!.point.fieldId,
  };
  const revision = draft(authored, choices);
  const { service } = stubService(authored);
  const form = await formFor(service, t.frame.listSurfaceId);
  const value = (name: string) =>
    new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)![1]!;
  const response = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'draft',
      kind: 'addTimelineViewRevision',
      list: value('list'),
      source: value('source'),
      label: 'Shop timeline',
      relation: choices.relationId,
      start: choices.startFieldId,
      end: choices.endFieldId,
      lifecycle: 'active',
    },
  );
  assert.match(response.html, /by the link “Backup project”/u);
  assert.doesNotMatch(response.html, /Lead project/u);
  const live = (apply(authored, revision) as { authored: Row }).authored;
  const diff = diffOf(authored, live);
  assert.ok(diff.includes('by the link “Backup project”'), diff);
  assert.ok(!diff.includes('Lead project'), diff);
});

test('timeline says on the form, preview and diff which records are not shown', async () => {
  const authored = shop();
  const t = taskTarget(authored);
  const sentence =
    'A record without both dates, with a finish before its start, or without a Project is not shown.';
  const { service } = stubService(authored);
  const form = await formFor(service, t.frame.listSurfaceId);
  assert.ok(form.html.includes(sentence), 'form');
  const value = (name: string) =>
    new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(form.html)![1]!;
  const response = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    {
      action: 'draft',
      kind: 'addTimelineViewRevision',
      list: value('list'),
      source: value('source'),
      label: 'Shop timeline',
      relation: t.links[0]!.relationId,
      start: t.points[0]!.point.fieldId,
      end: t.points[1]!.point.fieldId,
      lifecycle: 'active',
    },
  );
  assert.ok(response.html.includes(sentence), 'preview');
  const live = (apply(authored, draft(authored)) as { authored: Row }).authored;
  assert.ok(diffOf(authored, live).includes(sentence), 'diff');
});
