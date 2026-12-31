/**
 * RECORD-TREE-1: what the assistant writes to choose the records of a change to
 * many. A word that is dropped would change more records than were meant.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  besideSelectionProblem,
  selectionProblem,
} from '../../packages/operations-agent/src/bulk-selection.js';
import { OPERATIONS_AGENT_TOOLS_FOR_MANY } from '../../packages/operations-agent/src/tools.js';

const QUERY = { queryId: 'northstar.app:query.custom_example_list' };

test('every word the tool names is taken, and no other', () => {
  const plan = OPERATIONS_AGENT_TOOLS_FOR_MANY.find(
    ({ name }) => name === 'erp_plan',
  )!;
  const words = Object.keys(
    (
      plan.inputSchema as unknown as {
        properties: {
          intents: {
            items: {
              properties: { selection: { properties: Record<string, object> } };
            };
          };
        };
      }
    ).properties.intents.items.properties.selection.properties,
  );
  const right: Record<string, never> = {
    ...QUERY,
    search: 'x',
    view: 'x',
    filters: [],
    conditions: [],
    parent: {},
    recordIds: [],
    archived: false,
  } as never;
  assert.deepEqual(Object.keys(right).sort(), words.sort());
  assert.equal(selectionProblem(right), null);
  assert.equal(selectionProblem({ ...QUERY, view: null, parent: null }), null);
});

test('a word that would be dropped refuses the plan', () => {
  assert.match(
    selectionProblem({ ...QUERY, under: { type: 'x', recordId: 'y' } })!,
    /does not take "under", so more records than were meant would change/u,
  );
  assert.match(
    selectionProblem({ ...QUERY, where: 'x' })!,
    /It takes queryId/u,
  );
  for (const [word, value] of [
    ['search', 5],
    ['filters', { fieldId: 'a', value: 'b' }],
    ['conditions', 'open'],
    ['parent', 'a'],
    ['recordIds', 'a'],
    ['archived', 'yes'],
  ] as const)
    assert.match(
      selectionProblem({ ...QUERY, [word]: value })!,
      new RegExp(`^selection\\.${word} is `, 'u'),
      word,
    );
});

test('nor may one inside a filter, or beside the selection', () => {
  const a = 'northstar.app:field.a';
  for (const [word, value, extra] of [
    ['filters', [{ fieldId: a, value: 'b', is: 'notEqual' }], 'is'],
    ['conditions', [{ fieldId: a, is: 'empty', unless: 'x' }], 'unless'],
    ['parent', { relationId: a, recordId: 'b', deep: true }, 'deep'],
  ] as const)
    assert.match(
      selectionProblem({ ...QUERY, [word]: value as never })!,
      new RegExp(`selection.${word} takes .* and not "${extra}"`, 'u'),
      'a word inside a filter was dropped',
    );
  const intent = { operationId: 'x', selection: QUERY, change: {} };
  assert.equal(besideSelectionProblem({ ...intent, arguments: {} }), null);
  // What says nothing leaves nothing out.
  assert.equal(
    besideSelectionProblem({ ...intent, patch: {}, recordId: null }),
    null,
  );
  assert.match(
    besideSelectionProblem({
      ...intent,
      under: { type: 'x', recordId: 'y' },
    })!,
    /and not "under", so more records than were meant would change/u,
    'a word beside the selection was dropped',
  );
});
