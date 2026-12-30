"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// AI-BASE-1: a list of tasks that several chats work from.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const task_list_js_1 = require("../../packages/operations-agent/src/task-list.js");
const task_board_js_1 = require("../../packages/operations-agent/src/task-board.js");
const play = (events, list = task_list_js_1.NO_TASKS) => events.reduce(task_list_js_1.applyTaskEvent, list);
const refused = (list, event, code) => strict_1.default.throws(() => (0, task_list_js_1.applyTaskEvent)(list, event), (error) => error instanceof task_list_js_1.TaskRefusal && error.code === code, `${event.kind} should be refused as ${code}`);
const added = (taskId, ...after) => ({
    kind: 'added',
    taskId,
    after,
});
const taken = (taskId, runId) => ({
    kind: 'taken',
    taskId,
    runId,
});
const ends = (kind, taskId, runId) => ({ kind, taskId, runId });
const ids = (list) => list.map((t) => t.taskId);
const THREE = play([added('a'), added('b', 'a'), added('c')]);
(0, node_test_1.default)('a task is had by one chat, and a chat has one at a time', () => {
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(THREE)), ['a', 'c']);
    const list = play([taken('a', 'r1')], THREE);
    refused(list, taken('a', 'r2'), 'notYours');
    refused(list, taken('c', 'r1'), 'hasAnother');
    refused(list, ends('done', 'a', 'r2'), 'notYours');
    refused(list, ends('done', 'c', 'r2'), 'notYours');
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(list)), ['c']);
});
(0, node_test_1.default)('what comes after waits until it is done', () => {
    refused(THREE, taken('b', 'r1'), 'notYet');
    const list = play([taken('a', 'r1'), ends('done', 'a', 'r1')], THREE);
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(list)), ['b', 'c']);
    refused(list, taken('a', 'r1'), 'notYours');
});
(0, node_test_1.default)('behind a dropped task nothing goes on by itself: it is stuck, and said', () => {
    const list = play([taken('a', 'r1'), ends('dropped', 'a', 'r1')], THREE);
    strict_1.default.deepEqual(ids((0, task_list_js_1.stuckTasks)(list)), ['b']);
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(list)), ['c']);
    refused(list, taken('b', 'r1'), 'notYet');
    const changed = { kind: 'orderChanged', taskId: 'b', after: [] };
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(play([changed], list))), ['b', 'c']);
    const again = play([{ kind: 'reopened', taskId: 'a' }], list);
    strict_1.default.deepEqual(ids((0, task_list_js_1.stuckTasks)(again)), []);
});
(0, node_test_1.default)('what a chat had is free again when the chat is gone', () => {
    const list = play([taken('a', 'r1'), taken('c', 'r2'), { kind: 'runEnded', runId: 'r1' }], THREE);
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(list)), ['a']);
    strict_1.default.equal(list.find((t) => t.taskId === 'c')?.runId, 'r2');
    strict_1.default.equal(play([taken('a', 'r2')], play([ends('givenBack', 'c', 'r2')], list))[0]
        ?.runId, 'r2');
});
(0, node_test_1.default)('a person may end any task that is not over', () => {
    const list = play([taken('a', 'r1'), ends('done', 'a', null)], THREE);
    strict_1.default.equal(list[0]?.state, 'done');
    refused(list, ends('dropped', 'a', null), 'notYours');
    refused(THREE, { kind: 'reopened', taskId: 'a' }, 'notYours');
});
(0, node_test_1.default)('no circles, no unknown tasks, not twice, not without end', () => {
    const order = (taskId, ...after) => ({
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
    refused(play(Array.from({ length: task_list_js_1.TASK_LIMIT }, (_, i) => added(String(i)))), added('more'), 'tooMany');
});
(0, node_test_1.default)('a task moves in the list, and what comes first is taken first', () => {
    const moved = (taskId, before) => ({
        kind: 'moved',
        taskId,
        before,
    });
    strict_1.default.deepEqual(ids(play([moved('c', 'a')], THREE)), ['c', 'a', 'b']);
    strict_1.default.deepEqual(ids(play([moved('a', null)], THREE)), ['b', 'c', 'a']);
    strict_1.default.deepEqual(ids((0, task_list_js_1.freeTasks)(play([moved('c', 'a')], THREE))), ['c', 'a']);
    refused(THREE, moved('a', 'a'), 'unknownTask');
    refused(THREE, moved('a', 'gone'), 'unknownTask');
    refused(THREE, moved('gone', null), 'unknownTask');
});
(0, node_test_1.default)('the board reads words and tasks together, over a full list too', async () => {
    const lists = new Map();
    const board = () => (0, task_board_js_1.readTaskBoard)('ann', 'west', [...lists.keys()], (id) => Promise.resolve(lists.get(id) ?? null));
    const first = await board();
    strict_1.default.deepEqual(first.tasks, []);
    strict_1.default.notEqual(first.newIn, (0, task_board_js_1.taskListId)('bob', 'west', 1));
    strict_1.default.notEqual(first.newIn, (0, task_board_js_1.taskListId)('ann', 'east', 1));
    const word = (taskId, what, body) => ({
        taskId,
        what,
        body,
    });
    lists.set(first.newIn, {
        tasks: play([ends('dropped', 'a', null)], THREE),
        words: [word('a', 'title', null), word('b', 'title', 'Tell them')],
    });
    const { tasks, newIn } = await board();
    strict_1.default.equal(newIn, first.newIn);
    strict_1.default.deepEqual(tasks.map(({ title, waitsFor, stuck }) => [title, waitsFor, stuck]), [
        ['A task that was erased', [], false],
        ['Tell them', ['a'], true],
        ['A task that was erased', [], false],
    ]);
    lists.set(first.newIn, {
        tasks: play(Array.from({ length: task_list_js_1.TASK_LIMIT }, (_, i) => added(String(i)))),
        words: [],
    });
    const next = await board();
    strict_1.default.equal(next.newIn, (0, task_board_js_1.taskListId)('ann', 'west', 2));
    lists.set(next.newIn, { tasks: play([added('new')]), words: [] });
    strict_1.default.equal((await board()).tasks.length, task_list_js_1.TASK_LIMIT + 1);
});
