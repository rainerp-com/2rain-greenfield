/**
 * AI-BASE-1: the tasks of one person in one company, as a person and a chat
 * read them. What a task says stands beside its events (`task-list.ts`); here
 * the two are put together, for the page and for the AI alike.
 *
 * A list holds `TASK_LIMIT` tasks, those that are over too. When it is full the
 * next one begins, and all of them are read as one.
 */
import { createHash } from 'node:crypto';

import {
  TASK_LIMIT,
  taskWaitsFor,
  type Task,
  type TaskList,
} from './task-list.js';

export interface KeptTasks {
  readonly tasks: TaskList;
  readonly words: readonly {
    readonly taskId: string;
    readonly what: string;
    readonly body: unknown;
  }[];
}

export interface TaskOnBoard extends Task {
  readonly listId: string;
  readonly title: string;
  readonly note: string;
  /** What has to be done before it, and is not. */
  readonly waitsFor: readonly string[];
  /** One of those was dropped: a person or a chat has to decide. */
  readonly stuck: boolean;
}

/** Always the same for the same person, so two first tasks meet in one list. */
export function taskListId(
  ownerId: string,
  companyId: string,
  no: number,
): string {
  const hex = createHash('sha256')
    .update(`tasks\u0000${ownerId}\u0000${companyId}\u0000${String(no)}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface TaskBoard {
  readonly tasks: readonly TaskOnBoard[];
  /** Where a new task goes. */
  readonly newIn: string;
}

export async function readTaskBoard(
  ownerId: string,
  companyId: string,
  there: readonly string[],
  read: (listId: string) => Promise<KeptTasks | null>,
): Promise<TaskBoard> {
  const tasks: TaskOnBoard[] = [];
  for (let no = 1; ; no += 1) {
    const listId = taskListId(ownerId, companyId, no);
    const list = there.includes(listId) ? await read(listId) : null;
    if (!list) return { tasks, newIn: listId };
    const saying = (taskId: string, what: string) => {
      const body = list.words.findLast(
        (word) => word.taskId === taskId && word.what === what,
      )?.body;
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
        stuck:
          task.state === 'open' &&
          before.some(({ state }) => state === 'dropped'),
      });
    }
    if (list.tasks.length < TASK_LIMIT) return { tasks, newIn: listId };
  }
}
