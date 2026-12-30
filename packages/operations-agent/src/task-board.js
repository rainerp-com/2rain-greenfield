/**
 * AI-BASE-1: the tasks of one person in one company, as a person and a chat
 * read them. What a task says stands beside its events (`task-list.ts`); here
 * the two are put together, for the page and for the AI alike.
 *
 * A list holds `TASK_LIMIT` tasks, those that are over too. When it is full the
 * next one begins, and all of them are read as one.
 */
import { createHash } from 'node:crypto';
import { TASK_LIMIT, taskWaitsFor, } from './task-list.js';
/** Always the same for the same person, so two first tasks meet in one list. */
export function taskListId(ownerId, companyId, no) {
    const hex = createHash('sha256')
        .update(`tasks\u0000${ownerId}\u0000${companyId}\u0000${String(no)}`)
        .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export async function readTaskBoard(ownerId, companyId, there, read) {
    const tasks = [];
    for (let no = 1;; no += 1) {
        const listId = taskListId(ownerId, companyId, no);
        const list = there.includes(listId) ? await read(listId) : null;
        if (!list)
            return { tasks, newIn: listId };
        const saying = (taskId, what) => {
            const body = list.words.findLast((word) => word.taskId === taskId && word.what === what)?.body;
            return typeof body === 'string' ? body : '';
        };
        for (const task of list.tasks) {
            const before = taskWaitsFor(list.tasks, task);
            tasks.push({
                ...task,
                listId,
                title: saying(task.taskId, 'title') || 'A task that was erased',
                note: saying(task.taskId, 'note'),
                waitsFor: before.map(({ taskId }) => taskId),
                stuck: task.state === 'open' &&
                    before.some(({ state }) => state === 'dropped'),
            });
        }
        if (list.tasks.length < TASK_LIMIT)
            return { tasks, newIn: listId };
    }
}
