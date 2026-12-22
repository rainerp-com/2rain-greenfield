/**
 * OWNER-REPAIR-1: a record page's task is refused while a section it uses is
 * unread, and only then. Clocking in shows and sends nothing from a section,
 * so a person who may not read the lines still clocks in; a task that works
 * on the lines is refused as before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  taskLabel,
  taskUsesSections,
} from '../../apps/web/src/surface-composition.js';

type Action = Parameters<typeof taskUsesSections>[0];
const action = (over: Record<string, unknown> = {}) =>
  ({
    actionId: 'northstar.app:action.custom_jobs_clock_in',
    label: 'Clock in as {timeClock.myName}',
    description: 'Record that you start work on this Jobs now.',
    orderKey: 1,
    conditions: [
      {
        value: { source: 'timeClock', field: 'myOpenEntryId' },
        operator: 'equals',
        compare: null,
      },
    ],
    inputs: [],
    steps: [
      {
        stepId: 'northstar.app:step.custom_jobs_clock_in',
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
        ],
      },
    ],
    ...over,
  }) as unknown as Action;
const selected = {
  source: 'selected',
  datasetId: 'northstar.app:dataset.lines',
  field: 'recordId',
};

test('a task uses the record’s sections only when it shows or sends something from one', () => {
  assert.equal(taskUsesSections(action()), false);
  for (const [what, over] of Object.entries({
    'a dataset': { datasetId: 'northstar.app:dataset.lines' },
    rows: { rows: { datasetId: 'northstar.app:dataset.lines' } },
    'stock figures': { stockImpacts: [{}] },
    'a summary of the line': { presentation: { task: {} } },
    'a condition on the line': {
      conditions: [{ value: selected, operator: 'notEquals', compare: null }],
    },
    'the line as input': {
      steps: [{ bindings: [{ path: ['recordId'], value: selected }] }],
    },
  }))
    assert.equal(
      taskUsesSections(action(over)),
      true,
      what + ' would be used unread',
    );
});

test('a task names the person, never the raw word', () => {
  const data = { timeClock: { name: 'Terry Tech', entries: [] } };
  assert.equal(
    taskLabel(action(), data as unknown as Parameters<typeof taskLabel>[1]),
    'Clock in as Terry Tech',
  );
  assert.equal(taskLabel(action(), null), 'Clock in as me');
});
