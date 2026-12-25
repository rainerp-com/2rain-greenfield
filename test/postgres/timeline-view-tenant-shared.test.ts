// postgres-suite: postgres-229 (estimate 127 s)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withBookingApplication } from '../helpers/booking-release.js';
import { dispatchRelease } from '../helpers/dispatch-definition.js';
import {
  applyCustomizationPatches,
  draftTimelineViewFromInput,
  timelineViewTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';

type Row = Record<string, unknown>;
const id = (kind: string, name: string) => 'northstar.app:' + kind + '.' + name;
const TASK = id('entity', 'custom_task');
const PROJECT = id('entity', 'custom_project');

const SHOP = [
  {
    kind: 'addRecordType',
    label: 'Project',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Task',
    companyOwnership: 'tenantShared',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Start date', type: 'date' },
      { label: 'Finish date', type: 'date' },
    ],
  },
  { kind: 'addLink', label: 'Project', entity: TASK, target: PROJECT },
] as CustomizationPatch[];

/** A timeline of a tenant-shared type, read through the real gateway. */
test('a timeline of a tenantShared type is read through the real gateway', async () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const applied = applyCustomizationPatches(base, SHOP);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const authored = (applied as { authored: Row }).authored;
  // Ruling 4: if the gateway refused this ('Timeline requires the working
  // company'), authoring would have to refuse it. It reads, so authoring offers it.
  assert.ok(
    timelineViewTargets(authored as never).some((t) => t.entityId === TASK),
  );
  const revision = draftTimelineViewFromInput(authored, {
    kind: 'addTimelineViewRevision',
    label: 'Shop timeline',
    entity: TASK,
  });
  const withView = applyCustomizationPatches(authored, [
    revision as unknown as CustomizationPatch,
  ]);
  assert.equal(withView.status, 'applied', JSON.stringify(withView));
  // Served as first-party, as the dispatch fixtures are: the question here is
  // the reader, not the tenant compile gate.
  const served = structuredClone((withView as { authored: Row }).authored);
  (served.package as Row).provenance = 'firstParty';
  const release = dispatchRelease(served);
  await withBookingApplication(release, async ({ app, databaseUrl }) => {
    const world = worldOver(
      app.runtime,
      'booking-serving',
      databaseUrl,
      'booking-serving',
    );
    const project = randomUUID();
    const made = await world.invoke('custom_project_create', {
      recordId: project,
      values: { [id('field', 'custom_project_name')]: 'Alpha' },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const task = await world.invoke('custom_task_create', {
      recordId: randomUUID(),
      values: {
        [id('field', 'custom_task_name')]: 'Dig',
        [id('field', 'custom_task_start_date')]: '2030-11-04',
        [id('field', 'custom_task_finish_date')]: '2030-11-05',
      },
      relations: { [id('relation', 'custom_task_project')]: project },
    });
    assert.equal(task.outcome, 'succeeded', JSON.stringify(task));
    const result = await app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        app.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: revision.body.listQuery.queryId,
          arguments: {
            timelinePage: {
              company: COMPANY,
              date: '2030-11-04',
              days: 7,
              filters: {},
              surfaceId: revision.surfaceId,
              revisionId: revision.revisionId,
            },
          },
        }),
    );
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    const [row] = result.timelinePage?.rows ?? [];
    assert.equal(row?.recordId, project);
    assert.equal(row?.label, 'Alpha');
    assert.deepEqual(
      row?.entries.map((e) => e.kind === 'interval' && [e.start, e.end]),
      [['2030-11-04', '2030-11-05']],
    );
  });
});
