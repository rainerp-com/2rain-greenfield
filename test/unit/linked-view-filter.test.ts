/**
 * SMALL-GAPS-271, REPAIR S20: a saved view goes by the stage or a choice of
 * the record its rows link to. Customize, its form, the approval text, the
 * compiled release and the request the page sends; no database here
 * (`linked-views` reads the rows).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  declaredListArguments,
  needsWithheldName,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import { calendarTabs } from '../../apps/web/src/calendar.js';
import { linkedRead } from '../../apps/web/src/withheld-names.js';
import { LINKED_VIEW_SURFACE_READER } from '../../packages/canonical-model/src/linked-view-filter.js';
import type { SurfaceList } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { parseSharedListArguments } from '../../packages/runtime/src/list-behavior/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  DELIVERY,
  DELIVERY_HIRE,
  JOB,
  linkedAuthored,
  listOf,
  MONTHLY,
  OPEN_TASKS,
  PROGRESS,
  stageOf,
  TASK,
  TASK_JOB,
  TERMS,
  viewId,
  viewOf,
} from '../helpers/linked-view-fixture.js';
import { patch } from '../helpers/line-host-fixture.js';

type Json = Record<string, unknown>;
const at = (local: string) => `northstar.app:${local}`;
const types = linkedAuthored(false);
const draftJobs = {
  link: TASK_JOB,
  field: stageOf(JOB),
  values: ['Draft'],
  except: true,
};
const apply = (filters: readonly unknown[], type = TASK, label = 'Probe') =>
  applyCustomizationPatches(types, [
    patch(viewOf(types, type, label, filters)),
  ]);
const refusal = (filters: readonly unknown[], type = TASK) => {
  const result = apply(filters, type);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 400));
  return result.status === 'refused' ? result.message : '';
};
const listIn = (authored: Json, type: string) =>
  (authored.surfaces as Json[]).find((s) => s.surfaceId === listOf(type))!
    .list as unknown as SurfaceList;

test('Customize offers the stage and the choices of every record a link names', () => {
  const lists = customizationTargets(types as never).lists;
  const offered = (type: string) =>
    lists
      .find(({ surfaceId }) => surfaceId === listOf(type))!
      .savedView!.linked!.map((c) => [c.linkLabel, c.label, c.options.length]);
  assert.deepEqual(offered(TASK), [['Job', 'Status', 3]]);
  assert.deepEqual(offered(DELIVERY), [
    ['Hire', 'Status', 2],
    ['Hire', 'Terms', 2],
  ]);
  // A type without a link has nothing of the kind.
  assert.equal(
    lists.find(({ surfaceId }) => surfaceId === listOf(JOB))!.savedView!.linked,
    undefined,
  );
});

test('the form drafts it, and ticking nothing asks nothing', () => {
  const form = {
    kind: 'saveListView',
    surface: listOf(TASK),
    label: OPEN_TASKS,
    [`view_linked:${TASK_JOB}|${stageOf(JOB)}`]: 'except',
  };
  const filters = (more: Json) =>
    (patchFromForm({ ...form, ...more } as never) as { filters: unknown[] })
      .filters;
  assert.deepEqual(filters({}), []);
  assert.deepEqual(
    filters({
      [`view_linked_value:${TASK_JOB}|${stageOf(JOB)}|${at(`state.${JOB}_draft`)}`]:
        'on',
    }),
    [{ ...draftJobs, values: [at(`state.${JOB}_draft`)] }],
  );
});

test('it is stored by ID, read in words by the approver, and lifts the reader', () => {
  const authored = linkedAuthored(true);
  const view = (type: string, label: string) =>
    listIn(authored, type).views.find((v) => v.viewId === viewId(type, label))!;
  assert.deepEqual(view(TASK, OPEN_TASKS).linked, [
    {
      relation: TASK_JOB,
      field: stageOf(JOB),
      values: [at(`state.${JOB}_draft`)],
      except: true,
    },
  ]);
  assert.deepEqual(view(DELIVERY, MONTHLY).linked, [
    {
      relation: DELIVERY_HIRE,
      field: TERMS,
      values: [at('option.custom_hire_terms_monthly')],
    },
  ]);
  const definition = (release: Json) =>
    normalizeApplicationPackage(structuredClone(release) as never) as never;
  const { text } = renderReleaseDiff({
    diff: {
      changes: [TASK, DELIVERY].map((type) => ({
        constructKind: 'surfaceDefinition',
        changeKind: 'changed',
        subjectId: listOf(type),
      })),
    } as never,
    from: definition(types),
    to: definition(authored),
    storage: [],
  });
  assert.match(
    text,
    /Filter: Progress is To do\.\n {2}It leaves out records whose Job has Status Draft\. One without a Job stays\. Who may not see the Job records cannot open this view\./u,
  );
  assert.match(
    text,
    /It keeps only records whose Hire has Terms Monthly\. One without a Hire is left out\./u,
  );
  assert.ok(LINKED_VIEW_SURFACE_READER > 226);
});

test('each refusal is said in words', () => {
  assert.equal(
    refusal([{ ...draftJobs, values: ['Lost'] }]),
    "'Lost' is not a Status of Job. Choose from: Draft, Open, Closed.",
  );
  assert.equal(
    refusal([{ ...draftJobs, values: ['Draft', 'Open', 'Closed'] }]),
    'Every Status of Job is chosen, so nothing would be told apart. Leave one out.',
  );
  assert.equal(
    refusal([{ ...draftJobs, field: at(`field.${JOB}_name`) }]),
    'Choose what the view goes by on Job: Status.',
  );
  assert.match(
    refusal([{ ...draftJobs, link: DELIVERY_HIRE }]),
    /^Task shows no such link/u,
  );
  assert.match(refusal([draftJobs, draftJobs]), /each filter field once/u);
  // The link's column stays while a view goes by it.
  const kept = applyCustomizationPatches(linkedAuthored(true), [
    patch({
      kind: 'arrangeLayout',
      surface: listOf(TASK),
      hide: [TASK_JOB],
    }),
  ]);
  assert.match(
    kept.status === 'refused' ? kept.message : 'not refused',
    /^Keep the (?:link column|columns) used by the "My open tasks" view\.$/u,
  );
});

test('the page, the count and the CSV ask the same, and none asks it of somebody who may not see the linked records', () => {
  const authored = linkedAuthored(true);
  const list = listIn(authored, TASK);
  const queryId = at(`query.${TASK}_list`);
  const state = readDeclaredListState(
    list,
    new URL(`http://x.test/?view=${viewId(TASK, OPEN_TASKS)}`),
  );
  const asked = (mode: 'page' | 'count' | 'export') => {
    const args = declaredListArguments(list, state, {
      mode,
      now: new Date(0),
      queryId,
      scopeArguments: {},
      exportMaximumResultCount: 1000,
    });
    return parseSharedListArguments(args, {
      declaredParameterIds: [],
      exportMaximumResultCount: 1000,
      maximumResultCount: 100,
      queryId,
    })!;
  };
  const condition = [
    {
      fieldId: stageOf(JOB),
      queryId: at(`query.${JOB}_list`),
      relationId: TASK_JOB,
      values: [at(`state.${JOB}_draft`)],
      except: true,
    },
  ];
  for (const mode of ['page', 'count', 'export'] as const) {
    assert.deepEqual(asked(mode).linkedFilters, condition, mode);
    assert.deepEqual(asked(mode).fieldFilters, [
      { fieldId: PROGRESS, value: at('option.custom_task_progress_to_do') },
    ]);
  }
  // Without the right to the jobs: neither their names nor only their names.
  for (const withheld of [
    at(`query.${JOB}_list`),
    linkedRead(at(`query.${JOB}_list`)),
  ])
    assert.equal(
      needsWithheldName(list, state, state.viewId, new Set([withheld]), false),
      true,
      'a view told the stage of a job to somebody who may not see it',
    );
  assert.equal(
    needsWithheldName(list, state, null, new Set([linkedRead('x')]), false),
    false,
  );
});

test('a Calendar offers no tab for such a view, for it could not open it', () => {
  const { views } = listIn(linkedAuthored(true), TASK);
  assert.ok(views.some(({ linked }) => linked?.length));
  assert.deepEqual(
    calendarTabs(views as never).filter(({ linked }) => linked?.length),
    [],
    'the Calendar offers a tab that ends in an error',
  );
  const plain = views.filter(({ linked, open }) => !linked?.length && !open);
  assert.equal(calendarTabs(views as never).length, plain.length);
});
