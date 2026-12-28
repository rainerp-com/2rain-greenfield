// AI-BASE-1: a list of tasks that several chats work from.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyTaskEvent,
  freeTasks,
  NO_TASKS,
  stuckTasks,
  TASK_LIMIT,
  TaskRefusal,
  type TaskEvent,
  type TaskList,
  type TaskRefusalCode,
} from '../../packages/operations-agent/src/task-list.js';

const play = (events: readonly TaskEvent[], list = NO_TASKS): TaskList =>
  events.reduce(applyTaskEvent, list);
const refused = (list: TaskList, event: TaskEvent, code: TaskRefusalCode) =>
  assert.throws(
    () => applyTaskEvent(list, event),
    (error) => error instanceof TaskRefusal && error.code === code,
    `${event.kind} should be refused as ${code}`,
  );
const added = (taskId: string, ...after: string[]): TaskEvent => ({
  kind: 'added',
  taskId,
  after,
});
const taken = (taskId: string, runId: string): TaskEvent => ({
  kind: 'taken',
  taskId,
  runId,
});
const ends = (
  kind: 'done' | 'givenBack' | 'dropped',
  taskId: string,
  runId: string | null,
): TaskEvent => ({ kind, taskId, runId });
const ids = (list: TaskList) => list.map((t) => t.taskId);
const THREE = play([added('a'), added('b', 'a'), added('c')]);

test('a task is had by one chat, and a chat has one at a time', () => {
  assert.deepEqual(ids(freeTasks(THREE)), ['a', 'c']);
  const list = play([taken('a', 'r1')], THREE);
  refused(list, taken('a', 'r2'), 'notYours');
  refused(list, taken('c', 'r1'), 'hasAnother');
  refused(list, ends('done', 'a', 'r2'), 'notYours');
  refused(list, ends('done', 'c', 'r2'), 'notYours');
  assert.deepEqual(ids(freeTasks(list)), ['c']);
});

test('what comes after waits until it is done', () => {
  refused(THREE, taken('b', 'r1'), 'notYet');
  const list = play([taken('a', 'r1'), ends('done', 'a', 'r1')], THREE);
  assert.deepEqual(ids(freeTasks(list)), ['b', 'c']);
  refused(list, taken('a', 'r1'), 'notYours');
});

test('behind a dropped task nothing goes on by itself: it is stuck, and said', () => {
  const list = play([taken('a', 'r1'), ends('dropped', 'a', 'r1')], THREE);
  assert.deepEqual(ids(stuckTasks(list)), ['b']);
  assert.deepEqual(ids(freeTasks(list)), ['c']);
  refused(list, taken('b', 'r1'), 'notYet');
  const changed: TaskEvent = { kind: 'orderChanged', taskId: 'b', after: [] };
  assert.deepEqual(ids(freeTasks(play([changed], list))), ['b', 'c']);
  const again = play([{ kind: 'reopened', taskId: 'a' }], list);
  assert.deepEqual(ids(stuckTasks(again)), []);
});

test('what a chat had is free again when the chat is gone', () => {
  const list = play(
    [taken('a', 'r1'), taken('c', 'r2'), { kind: 'runEnded', runId: 'r1' }],
    THREE,
  );
  assert.deepEqual(ids(freeTasks(list)), ['a']);
  assert.equal(list.find((t) => t.taskId === 'c')?.runId, 'r2');
  assert.equal(
    play([taken('a', 'r2')], play([ends('givenBack', 'c', 'r2')], list))[0]
      ?.runId,
    'r2',
  );
});

test('a person may end any task that is not over', () => {
  const list = play([taken('a', 'r1'), ends('done', 'a', null)], THREE);
  assert.equal(list[0]?.state, 'done');
  refused(list, ends('dropped', 'a', null), 'notYours');
  refused(THREE, { kind: 'reopened', taskId: 'a' }, 'notYours');
});

test('no circles, no unknown tasks, not twice, not without end', () => {
  const order = (taskId: string, ...after: string[]): TaskEvent => ({
    kind: 'orderChanged',
    taskId,
    after,
  });
  refused(THREE, order('a', 'b'), 'inACircle');
  refused(play([order('c', 'b')], THREE), order('a', 'c'), 'inACircle');
  refused(THREE, order('a', 'a'), 'inACircle');
  refused(THREE, added('d', 'd'), 'inACircle');
  refused(THREE, added('d', 'x'), 'unknownTask');
  refused(THREE, added('a'), 'taskExists');
  refused(THREE, taken('x', 'r1'), 'unknownTask');
  refused(
    play(Array.from({ length: TASK_LIMIT }, (_, i) => added(String(i)))),
    added('more'),
    'tooMany',
  );
});
