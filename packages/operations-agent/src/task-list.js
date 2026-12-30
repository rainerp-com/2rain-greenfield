export const TASK_LIMIT = 500;
export class TaskRefusal extends Error {
    code;
    constructor(code) {
        super(`This cannot happen in the task list now: ${code}.`);
        this.code = code;
        this.name = 'TaskRefusal';
    }
}
export const NO_TASKS = Object.freeze([]);
const over = (task) => task.state === 'done' || task.state === 'dropped';
export function applyTaskEvent(list, event) {
    const refuse = (code) => {
        throw new TaskRefusal(code);
    };
    if (event.kind === 'runEnded')
        return list.map((task) => task.state === 'taken' && task.runId === event.runId
            ? { ...task, state: 'open', runId: null }
            : task);
    const task = list.find((t) => t.taskId === event.taskId);
    const change = (over) => list.map((t) => (t.taskId === event.taskId ? { ...t, ...over } : t));
    if (event.kind === 'added' || event.kind === 'orderChanged') {
        const after = [...new Set(event.after)];
        if (event.kind === 'added') {
            if (task)
                refuse('taskExists');
            if (list.length >= TASK_LIMIT)
                refuse('tooMany');
        }
        else if (!task)
            refuse('unknownTask');
        if (after.some((id) => !list.some((t) => t.taskId === id)))
            refuse(after.includes(event.taskId) ? 'inACircle' : 'unknownTask');
        const next = event.kind === 'added'
            ? [...list, { taskId: event.taskId, state: 'open', runId: null, after }]
            : change({ after });
        return inACircle(next, event.taskId) ? refuse('inACircle') : next;
    }
    if (!task)
        return refuse('unknownTask');
    switch (event.kind) {
        case 'moved': {
            const rest = list.filter((t) => t !== task);
            const at = event.before === null
                ? rest.length
                : rest.findIndex((t) => t.taskId === event.before);
            if (at < 0)
                refuse('unknownTask');
            return [...rest.slice(0, at), task, ...rest.slice(at)];
        }
        case 'taken':
            if (task.state !== 'open')
                refuse('notYours');
            if (taskWaitsFor(list, task).length > 0)
                refuse('notYet');
            if (list.some((t) => t.state === 'taken' && t.runId === event.runId))
                refuse('hasAnother');
            return change({ state: 'taken', runId: event.runId });
        case 'done':
        case 'givenBack':
        case 'dropped': {
            const byPerson = event.runId === null;
            if (over(task))
                refuse('notYours');
            if (!byPerson && (task.state !== 'taken' || task.runId !== event.runId))
                refuse('notYours');
            return event.kind === 'givenBack'
                ? change({ state: 'open', runId: null })
                : change({ state: event.kind });
        }
        case 'reopened':
            if (!over(task))
                refuse('notYours');
            return change({ state: 'open', runId: null });
    }
}
function inACircle(list, start) {
    const seen = new Set();
    const open = [start];
    for (let id = open.pop(); id !== undefined; id = open.pop())
        for (const before of list.find((t) => t.taskId === id)?.after ?? []) {
            if (before === start)
                return true;
            if (!seen.has(before)) {
                seen.add(before);
                open.push(before);
            }
        }
    return false;
}
/** What has to be done before this one and is not. */
export const taskWaitsFor = (list, task) => list.filter((t) => task.after.includes(t.taskId) && t.state !== 'done');
/** What a chat may take now, in the order of the list. */
export const freeTasks = (list) => list.filter((t) => t.state === 'open' && taskWaitsFor(list, t).length === 0);
/** Open, and behind something that was dropped: a person or a chat decides. */
export const stuckTasks = (list) => list.filter((t) => t.state === 'open' &&
    taskWaitsFor(list, t).some((before) => before.state === 'dropped'));
