/**
 * AI-BASE-1: a list of tasks that several chats, and people, work from.
 *
 * Like the runs it is folded from events. One chat has a task at a time; when
 * that chat stops or ends, the task is free again, so nothing hangs on a chat
 * that is gone. What comes after another task waits until that one is done.
 * If it was dropped instead, what comes after it is told as stuck: "tell the
 * customer" must not go out because "move the delivery" was given up.
 *
 * Fixed code. What a task says is kept elsewhere; here are only ids.
 */
export interface Task {
  readonly taskId: string;
  readonly state: 'open' | 'taken' | 'done' | 'dropped';
  /** The chat that has it, or had it when it was done. */
  readonly runId: string | null;
  readonly after: readonly string[];
}

export type TaskList = readonly Task[];

/** `runId: null` is a person, who may do all of it. */
export type TaskEvent =
  | {
      readonly kind: 'added' | 'orderChanged';
      readonly taskId: string;
      readonly after: readonly string[];
    }
  | {
      readonly kind: 'taken';
      readonly taskId: string;
      readonly runId: string;
    }
  | {
      readonly kind: 'done' | 'givenBack' | 'dropped';
      readonly taskId: string;
      readonly runId: string | null;
    }
  /** To its place in the list: before another, or `null`, to the end. */
  | {
      readonly kind: 'moved';
      readonly taskId: string;
      readonly before: string | null;
    }
  /** A person wants it after all, or again. */
  | { readonly kind: 'reopened'; readonly taskId: string }
  /** A chat stopped or ended: what it had is free. */
  | { readonly kind: 'runEnded'; readonly runId: string };

export const TASK_LIMIT = 500;

export type TaskRefusalCode =
  | 'unknownTask'
  | 'taskExists'
  | 'tooMany'
  | 'inACircle'
  | 'notYet'
  | 'hasAnother'
  | 'notYours';

export class TaskRefusal extends Error {
  constructor(readonly code: TaskRefusalCode) {
    super(`This cannot happen in the task list now: ${code}.`);
    this.name = 'TaskRefusal';
  }
}

export const NO_TASKS: TaskList = Object.freeze([]);

const over = (task: Task) => task.state === 'done' || task.state === 'dropped';

export function applyTaskEvent(list: TaskList, event: TaskEvent): TaskList {
  const refuse = (code: TaskRefusalCode): never => {
    throw new TaskRefusal(code);
  };
  if (event.kind === 'runEnded')
    return list.map((task) =>
      task.state === 'taken' && task.runId === event.runId
        ? { ...task, state: 'open', runId: null }
        : task,
    );
  const task = list.find((t) => t.taskId === event.taskId);
  const change = (over: Partial<Task>): TaskList =>
    list.map((t) => (t.taskId === event.taskId ? { ...t, ...over } : t));
  if (event.kind === 'added' || event.kind === 'orderChanged') {
    const after = [...new Set(event.after)];
    if (event.kind === 'added') {
      if (task) refuse('taskExists');
      if (list.length >= TASK_LIMIT) refuse('tooMany');
    } else if (!task) refuse('unknownTask');
    if (after.some((id) => !list.some((t) => t.taskId === id)))
      refuse(after.includes(event.taskId) ? 'inACircle' : 'unknownTask');
    const next: TaskList =
      event.kind === 'added'
        ? [...list, { taskId: event.taskId, state: 'open', runId: null, after }]
        : change({ after });
    return inACircle(next, event.taskId) ? refuse('inACircle') : next;
  }
  if (!task) return refuse('unknownTask');
  switch (event.kind) {
    case 'moved': {
      const rest = list.filter((t) => t !== task);
      const at =
        event.before === null
          ? rest.length
          : rest.findIndex((t) => t.taskId === event.before);
      if (at < 0) refuse('unknownTask');
      return [...rest.slice(0, at), task, ...rest.slice(at)];
    }
    case 'taken':
      if (task.state !== 'open') refuse('notYours');
      if (taskWaitsFor(list, task).length > 0) refuse('notYet');
      if (list.some((t) => t.state === 'taken' && t.runId === event.runId))
        refuse('hasAnother');
      return change({ state: 'taken', runId: event.runId });
    case 'done':
    case 'givenBack':
    case 'dropped': {
      const byPerson = event.runId === null;
      if (over(task)) refuse('notYours');
      if (!byPerson && (task.state !== 'taken' || task.runId !== event.runId))
        refuse('notYours');
      return event.kind === 'givenBack'
        ? change({ state: 'open', runId: null })
        : change({ state: event.kind });
    }
    case 'reopened':
      if (!over(task)) refuse('notYours');
      return change({ state: 'open', runId: null });
  }
}

function inACircle(list: TaskList, start: string): boolean {
  const seen = new Set<string>();
  const open = [start];
  for (let id = open.pop(); id !== undefined; id = open.pop())
    for (const before of list.find((t) => t.taskId === id)?.after ?? []) {
      if (before === start) return true;
      if (!seen.has(before)) {
        seen.add(before);
        open.push(before);
      }
    }
  return false;
}

/** What has to be done before this one and is not. */
export const taskWaitsFor = (list: TaskList, task: Task): readonly Task[] =>
  list.filter((t) => task.after.includes(t.taskId) && t.state !== 'done');

/** What a chat may take now, in the order of the list. */
export const freeTasks = (list: TaskList): readonly Task[] =>
  list.filter((t) => t.state === 'open' && taskWaitsFor(list, t).length === 0);

/** Open, and behind something that was dropped: a person or a chat decides. */
export const stuckTasks = (list: TaskList): readonly Task[] =>
  list.filter(
    (t) =>
      t.state === 'open' &&
      taskWaitsFor(list, t).some((before) => before.state === 'dropped'),
  );
