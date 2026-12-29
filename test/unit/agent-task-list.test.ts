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
import {
  readTaskBoard,
  taskListId,
  type KeptTasks,
} from '../../packages/operations-agent/src/task-board.js';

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

test('a task moves in the list, and what comes first is taken first', () => {
  const moved = (taskId: string, before: string | null): TaskEvent => ({
    kind: 'moved',
    taskId,
    before,
  });
  assert.deepEqual(ids(play([moved('c', 'a')], THREE)), ['c', 'a', 'b']);
  assert.deepEqual(ids(play([moved('a', null)], THREE)), ['b', 'c', 'a']);
  assert.deepEqual(ids(freeTasks(play([moved('c', 'a')], THREE))), ['c', 'a']);
  refused(THREE, moved('a', 'a'), 'unknownTask');
  refused(THREE, moved('a', 'gone'), 'unknownTask');
  refused(THREE, moved('gone', null), 'unknownTask');
});

test('the board reads words and tasks together, over a full list too', async () => {
  const lists = new Map<string, KeptTasks>();
  const board = () =>
    readTaskBoard('ann', 'west', [...lists.keys()], (id) =>
      Promise.resolve(lists.get(id) ?? null),
    );
  const first = await board();
  assert.deepEqual(first.tasks, []);
  assert.notEqual(first.newIn, taskListId('bob', 'west', 1));
  assert.notEqual(first.newIn, taskListId('ann', 'east', 1));
  const word = (taskId: string, what: string, body: string | null) => ({
    taskId,
    what,
    body,
  });
  lists.set(first.newIn, {
    tasks: play([ends('dropped', 'a', null)], THREE),
    words: [word('a', 'title', null), word('b', 'title', 'Tell them')],
  });
  const { tasks, newIn } = await board();
  assert.equal(newIn, first.newIn);
  assert.deepEqual(
    tasks.map(({ title, waitsFor, stuck }) => [title, waitsFor, stuck]),
    [
      ['A task that was erased', [], false],
      ['Tell them', ['a'], true],
      ['A task that was erased', [], false],
    ],
  );
  lists.set(first.newIn, {
    tasks: play(Array.from({ length: TASK_LIMIT }, (_, i) => added(String(i)))),
    words: [],
  });
  const next = await board();
  assert.equal(next.newIn, taskListId('ann', 'west', 2));
  lists.set(next.newIn, { tasks: play([added('new')]), words: [] });
  assert.equal((await board()).tasks.length, TASK_LIMIT + 1);
});
