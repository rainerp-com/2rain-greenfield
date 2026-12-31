/**
 * AI-BASE-1: where the runs of the AI are kept (migration 0421).
 *
 * A run is loaded by folding its events. A change is folded first, on the
 * locked run, and written only if the fold takes it; so what may follow what is
 * said once, in `run-state.ts` and `task-list.ts`, and nothing here repeats it.
 *
 * Two doors, as there are two logins:
 * - `AgentRunsOfPerson`: a signed-in person, in one company. They begin runs,
 *   speak, answer, stop, read and erase, each only their own.
 * - `AgentRunWorker`: the process that does the work. It takes runs that are
 *   due and writes what the AI did. The database lets it say nothing that is a
 *   person's to say.
 *
 * Locks: runs before task lists, several of a kind in the order of their ids.
 */
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  applyRunEvent,
  nextChain,
  nextRunAct,
  runDueAt,
  runEnded,
  runFree,
  runHeard,
  RunRefusal,
  RUN_STATE_VERSION,
  runStanding,
  type RunEvent,
  type RunStanding,
  type RunState,
} from '../../operations-agent/src/run-state.js';
import {
  applyTaskEvent,
  NO_TASKS,
  type TaskEvent,
  type TaskList,
} from '../../operations-agent/src/task-list.js';
import type {
  AskedNow,
  AskedPerson,
  NewAsk,
} from '../../operations-agent/src/run-asks.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';

/** Words, a plan, an exact input: kept apart from the event, and erasable. */
export interface RunWords {
  readonly what: string;
  readonly body: unknown;
}

/** A run as it was read. Give it back, and only what is new is read again. */
export interface StoredRun {
  readonly run: RunState;
  readonly seq: number;
  /** The event with the newest summary of its talk; `null` without one. */
  readonly talkFrom: number | null;
  readonly companyId: string;
  readonly ownerId: string;
}

/** A run that a worker holds. `fence` is the one it was given, never a newer. */
export interface HeldRun extends StoredRun {
  readonly fence: number;
}
export interface ClaimedRun extends HeldRun {
  /** Events that had to be read to take it: what `save` would spare. */
  readonly folded: number;
  readonly words?: readonly StoredWords[];
}
/** Parts of a run's words that come along when it is taken. */
const MOST_ALONG = 200;

type Omitted<E, K extends PropertyKey> = E extends unknown ? Omit<E, K> : never;
type Of<K extends RunEvent['kind']> = Extract<RunEvent, { kind: K }>;

export type PersonRunEvent = Omitted<
  Of<
    'said' | 'answered' | 'settled' | 'paused' | 'goOn' | 'stopAsked' | 'named'
  >,
  'at'
>;
/** What takes a second run along has a method of its own. */
export type WorkerRunEvent = Omitted<
  | Exclude<
      Extract<RunEvent, { fence: number }>,
      { kind: 'heard' | 'told' | 'helperBegan' }
    >
  | Of<'paused'>,
  'at' | 'fence'
>;
export interface RunEntry<E> {
  readonly event: E;
  readonly words?: readonly RunWords[];
}

export type PersonTaskEvent = Omitted<
  Exclude<TaskEvent, { kind: 'taken' | 'runEnded' }>,
  'runId'
>;
export type WorkerTaskEvent = Omitted<
  Exclude<TaskEvent, { kind: 'reopened' | 'runEnded' }>,
  'runId'
>;
export interface StoredTasks {
  readonly tasks: TaskList;
  readonly seq: number;
  readonly words: readonly (RunWords & {
    readonly taskId: string;
    readonly erased: boolean;
  })[];
}

/** It is not there, or not theirs. The two are never told apart. */
export class AgentRunNotThere extends Error {
  override readonly name = 'AgentRunNotThere';
  constructor(options?: ErrorOptions) {
    super('This is not there, or not yours.', options);
  }
}

/** Somebody else wrote in between, and nothing was written. Read again. */
export class AgentRunMovedOn extends Error {
  override readonly name = 'AgentRunMovedOn';
  constructor(options?: ErrorOptions) {
    super('Somebody else wrote here in the meantime.', options);
  }
}

/** The task still has to be done, so its words are still needed. */
export class AgentTaskNotOver extends Error {
  override readonly name = 'AgentTaskNotOver';
  constructor() {
    super('This task is not over yet.');
  }
}

/**
 * The kept events of a run do not fold: never expected, and nothing to try
 * again. `claim` takes its id in `leaveOut`, so that it holds up no other run.
 */
export class AgentRunUnreadable extends Error {
  override readonly name = 'AgentRunUnreadable';
  constructor(
    readonly runId: string,
    options: ErrorOptions,
  ) {
    super('The history of this run cannot be read.', options);
  }
}

class NotAskable extends Error {
  constructor(readonly stands: AskedNow & { asked: false }) {
    super('They cannot be asked now.');
  }
}

/** The moment to write, from the database's own. Only timing tests give one. */
export type RunClock = (database: number) => number;

interface RunRow {
  readonly companyId: string;
  readonly ownerId: string;
  readonly seq: number;
  readonly heardAt: number | null;
  readonly heardFence: number | null;
  readonly now: number;
  readonly talkFrom: number | null;
  /** Kept for a long run: how it stood just before `events`. */
  readonly state: RunState | null;
  readonly events: readonly RunEvent[];
}
interface Opened extends StoredRun {
  readonly now: number;
  /** How many events were read for it. */
  readonly folded: number;
}
interface Written {
  readonly event: RunEvent;
  readonly words?: readonly RunWords[] | undefined;
  /** For a message that arrived: the event that sent it. */
  readonly from?: { readonly runId: string; readonly seq: number };
}

/** One transaction. `company`: the person's; `null` is the worker. */
class Journal {
  constructor(
    private readonly client: PoolClient,
    private readonly company: string | null,
    private readonly clock: RunClock,
  ) {}

  async #ask<T>(call: string, values: unknown[]): Promise<T> {
    try {
      const { rows } = await this.client.query<{ answer: T }>(
        `SELECT platform.${call} AS answer`,
        values,
      );
      return rows[0]!.answer;
    } catch (error) {
      const said = error instanceof Error ? error.message : '';
      if (said === 'agent.sequence')
        throw new AgentRunMovedOn({ cause: error });
      if (said === 'agent.unavailable' || said === 'agent.notYours')
        throw new AgentRunNotThere({ cause: error });
      throw error;
    }
  }

  async open(
    runId: string,
    { known, locked }: { known?: StoredRun | undefined; locked: boolean },
  ): Promise<Opened> {
    const row = await this.#ask<RunRow | null>(
      'agent_run_open($1,$2,$3,$4,$5)',
      [runId, this.company, known?.seq ?? 0, locked, RUN_STATE_VERSION],
    );
    if (!row) throw new AgentRunNotThere();
    let run: RunState | null = row.state ?? known?.run ?? null;
    try {
      for (const event of row.events) run = applyRunEvent(run, event);
    } catch (error) {
      throw new AgentRunUnreadable(runId, { cause: error });
    }
    if (row.heardAt !== null)
      run = runHeard(run!, { fence: row.heardFence!, at: row.heardAt });
    return {
      run: run!,
      seq: row.seq,
      companyId: row.companyId,
      ownerId: row.ownerId,
      talkFrom: row.talkFrom,
      folded: row.events.length,
      now: Math.max(this.clock(row.now), run!.at),
    };
  }

  /** Several at once, always locked in the same order. */
  async openAll(
    runIds: readonly string[],
    known: StoredRun,
  ): Promise<ReadonlyMap<string, Opened>> {
    const opened = new Map<string, Opened>();
    for (const runId of [...new Set(runIds)].sort())
      opened.set(
        runId,
        await this.open(runId, {
          known: runId === known.run.runId ? known : undefined,
          locked: true,
        }),
      );
    return opened;
  }

  /** The fold first; written is what it took, all of it or nothing. */
  async add<S extends StoredRun>(
    before: S,
    entries: readonly Written[],
  ): Promise<S> {
    const run = entries.reduce(
      (state, { event }) => applyRunEvent(state, event),
      before.run,
    );
    return {
      ...before,
      run,
      seq: await this.#append(run, before.seq, entries),
    };
  }

  async begin(
    entries: readonly Written[],
  ): Promise<{ run: RunState; seq: number }> {
    const run = entries.reduce<RunState | null>(
      (state, { event }) => applyRunEvent(state, event),
      null,
    );
    return { run: run!, seq: await this.#append(run!, 0, entries) };
  }

  /** From one run to another, both locked: sent and arrived in one moment. */
  async tell<S extends StoredRun>(
    from: S,
    fence: number,
    to: { readonly other: StoredRun; readonly at: number },
    words: readonly RunWords[],
    at: number,
  ): Promise<S> {
    const { runId } = from.run;
    const after = await this.add(from, [
      {
        event: { kind: 'told', toRunId: to.other.run.runId, fence, at },
        words,
      },
    ]);
    await this.add(to.other, [
      {
        event: {
          kind: 'wasTold',
          fromRunId: runId,
          ...nextChain(after.run),
          at: to.at,
        },
        from: { runId, seq: after.seq },
      },
    ]);
    return after;
  }

  #append(run: RunState, seq: number, entries: readonly Written[]) {
    return this.#ask<number>('agent_run_append($1,$2,$3,$4,$5)', [
      run.runId,
      this.company,
      seq,
      JSON.stringify(
        entries.map(({ event: { kind, at, ...data }, words, from }) => ({
          kind,
          at,
          data,
          contents: words ?? [],
          from,
        })),
      ),
      JSON.stringify({
        status: run.status,
        standing: runStanding(run),
        nextAt: runDueAt(run, run.at),
      }),
    ]);
  }

  async now(): Promise<number> {
    const { rows } = await this.client.query<{ now: string }>(
      'SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now',
    );
    return this.clock(Number(rows[0]!.now));
  }

  due(now: number, leaveOut: readonly string[]) {
    return this.#ask<string | null>('agent_run_due($1,$2)', [now, leaveOut]);
  }

  heard(run: RunState) {
    return this.#ask<number>('agent_run_heard($1,$2,$3,$4)', [
      run.runId,
      run.fence,
      run.at,
      runDueAt(run, run.at),
    ]);
  }

  save({ run, seq }: StoredRun, talkFrom: number | null) {
    return this.#ask<null>('agent_run_save($1,$2,$3,$4,$5)', [
      run.runId,
      seq,
      RUN_STATE_VERSION,
      JSON.stringify(run),
      talkFrom,
    ]);
  }

  /** What people answered and the run has not noted, and who of them is not here
   * any more: it is noted first of all. */
  async hear<S extends StoredRun>(run: S, now: number): Promise<S> {
    const given = await this.#ask<
      readonly { askId: string; answer?: unknown; at?: number }[]
    >('agent_run_asks($1)', [run.run.runId]);
    return given.length === 0
      ? run
      : this.add(
          run,
          given.map(({ askId, answer, at }) => ({
            event: {
              kind: 'answered',
              waitId: askId,
              answer: 'answered',
              plan: null,
              ...(at === undefined ? {} : { givenAt: at }),
              at: now,
            },
            words: [
              {
                what: 'askEnd',
                body: {
                  askId,
                  answer: answer ?? { how: 'gone' },
                  at: at ?? now,
                },
              },
            ],
          })),
        );
  }

  people(runId: string, lookedFor: string) {
    return this.#ask<readonly AskedPerson[]>('agent_run_people($1,$2)', [
      runId,
      lookedFor,
    ]);
  }

  ask(runId: string, { askId, personId, body, until }: NewAsk) {
    return this.#ask<AskedNow>('agent_run_ask($1,$2,$3,$4,$5)', [
      runId,
      askId,
      personId,
      JSON.stringify(body),
      until,
    ]);
  }

  /** `runId`: whose sister chats, for the worker; the person's are their own. */
  runs(runId: string | null, most: number) {
    return this.#ask<readonly RunCard[]>('agent_runs_of($1,$2,$3)', [
      this.company,
      runId,
      most,
    ]);
  }

  async words(
    runId: string,
    after: number,
    most: number,
    leaveOut: readonly string[] = [],
  ) {
    const words = await this.#ask<readonly StoredWords[] | null>(
      'agent_run_words($1,$2,$3,$4,$5)',
      [runId, this.company, after, most, leaveOut],
    );
    if (!words) throw new AgentRunNotThere();
    return words;
  }

  erase(runId: string) {
    return this.#ask<number>('agent_run_erase($1,$2)', [runId, this.company]);
  }

  lists(runId: string | null) {
    return this.#ask<readonly string[]>('agent_task_lists_of($1,$2)', [
      this.company,
      runId,
    ]);
  }

  async tasks(
    listId: string,
    runId: string | null,
    locked: boolean,
  ): Promise<StoredTasks | null> {
    const row = await this.#ask<{
      readonly seq: number;
      readonly events: readonly TaskEvent[];
      readonly words: StoredTasks['words'];
    } | null>('agent_tasks_open($1,$2,$3,$4)', [
      listId,
      this.company,
      runId,
      locked,
    ]);
    return (
      row && {
        tasks: row.events.reduce(applyTaskEvent, NO_TASKS),
        seq: row.seq,
        words: row.words,
      }
    );
  }

  /** A list begins with its first task. */
  async changeTasks(
    listId: string,
    runId: string | null,
    entries: readonly RunEntry<TaskEvent>[],
  ): Promise<TaskList> {
    const before = await this.tasks(listId, runId, true);
    const tasks = entries.reduce(
      (list, { event }) => applyTaskEvent(list, event),
      before?.tasks ?? NO_TASKS,
    );
    await this.#ask<number>('agent_tasks_append($1,$2,$3,$4,$5)', [
      listId,
      this.company,
      runId,
      before?.seq ?? 0,
      JSON.stringify(
        entries.map(({ event: { kind, ...data }, words }) => ({
          kind,
          data,
          contents: words ?? [],
        })),
      ),
    ]);
    return tasks;
  }

  /** What a run that is over still had is free for others. */
  async freeTasksOf(runId: string): Promise<void> {
    const lists = await this.#ask<readonly string[]>(
      'agent_task_lists_worked($1)',
      [runId],
    );
    for (const listId of lists) {
      const list = await this.tasks(listId, runId, true);
      if (list?.tasks.some((t) => t.state === 'taken' && t.runId === runId))
        await this.changeTasks(listId, runId, [
          { event: { kind: 'runEnded', runId } },
        ]);
    }
  }

  eraseTask(listId: string, taskId: string) {
    return this.#ask<number>('agent_task_erase($1,$2,$3)', [
      listId,
      this.company,
      taskId,
    ]);
  }
}

/** One line of the list of chats. */
export interface RunCard {
  readonly runId: string;
  readonly leadId: string | null;
  readonly lastAt: number;
  readonly standing: RunStanding;
  /** `null` when there is none, or it was erased. */
  readonly title: unknown;
}

export interface StoredWords extends RunWords {
  readonly seq: number;
  readonly part: number;
  readonly erased: boolean;
  /** The other chat, for a message that arrived. */
  readonly fromRunId: string | null;
}

/** A run that a person begins. */
export interface NewRun {
  readonly runId: string;
  /** Millionths of a US dollar; `null` without a limit. */
  readonly limit: number | null;
  readonly mayWrite: boolean;
  readonly title?: string;
}

const DATABASE_CLOCK: RunClock = (database) => database;

export class AgentRunsOfPerson {
  constructor(
    private readonly pool: Pool,
    private readonly person: TrustedRequestContext,
    private readonly companyId: string,
    private readonly clock: RunClock = DATABASE_CLOCK,
  ) {}

  #in<T>(work: (journal: Journal) => Promise<T>): Promise<T> {
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      (client) => work(new Journal(client, this.companyId, this.clock)),
      // What is read after waiting for a run must be what the other wrote.
      'read committed',
    );
  }

  /** A new chat, with the first thing said in it. */
  begin(
    { title, ...run }: NewRun,
    words: readonly RunWords[],
  ): Promise<StoredRun> {
    return this.#in(async (journal) => {
      const at = await journal.now();
      await journal.begin([
        {
          event: { kind: 'began', ...run, leadId: null, at },
          words: title === undefined ? [] : [{ what: 'title', body: title }],
        },
        { event: { kind: 'said', at }, words },
      ]);
      return journal.open(run.runId, { locked: false });
    });
  }

  /**
   * The person speaks, answers, pauses, stops. What is written may depend on
   * how the run stands at that moment; what `entries` throws, writes nothing.
   */
  add(
    runId: string,
    entries:
      | readonly RunEntry<PersonRunEvent>[]
      | ((run: RunState) => readonly RunEntry<PersonRunEvent>[]),
    known?: StoredRun,
  ): Promise<StoredRun> {
    return this.#in(async (journal) => {
      const { now, ...run } = await journal.open(runId, {
        known,
        locked: true,
      });
      return journal.add(
        run,
        (typeof entries === 'function' ? entries(run.run) : entries).map(
          ({ event, words }) => ({ event: { ...event, at: now }, words }),
        ),
      );
    });
  }

  open(runId: string, known?: StoredRun): Promise<StoredRun> {
    return this.#in((journal) => journal.open(runId, { known, locked: false }));
  }

  list(most = 50): Promise<readonly RunCard[]> {
    return this.#in((journal) => journal.runs(null, most));
  }

  words(
    runId: string,
    after = 0,
    most = 200,
    leaveOut: readonly string[] = [],
  ): Promise<readonly StoredWords[]> {
    return this.#in((journal) => journal.words(runId, after, most, leaveOut));
  }

  /**
   * Of a run that has ended or rests, with its helpers. The number of parts
   * erased. One that rests may go on: who still has its words in memory hears
   * that they are gone.
   */
  erase(runId: string): Promise<number> {
    return this.#in(async (journal) => {
      const erased = await journal.erase(runId);
      const { now, ...run } = await journal.open(runId, { locked: true });
      if (!runEnded(run.run.status))
        await journal.add(run, [
          {
            event: { kind: 'named', at: now },
            words: [{ what: 'erased', body: true }],
          },
        ]);
      return erased;
    });
  }

  taskLists(): Promise<readonly string[]> {
    return this.#in((journal) => journal.lists(null));
  }

  tasks(listId: string): Promise<StoredTasks | null> {
    return this.#in((journal) => journal.tasks(listId, null, false));
  }

  changeTasks(
    listId: string,
    entries: readonly RunEntry<PersonTaskEvent>[],
  ): Promise<TaskList> {
    return this.#in((journal) =>
      journal.changeTasks(listId, null, signed(entries, null)),
    );
  }

  /** Only of a task that is over: until then a chat may need its words. */
  eraseTask(listId: string, taskId: string): Promise<number> {
    return this.#in(async (journal) => {
      const list = await journal.tasks(listId, null, true);
      const task = list?.tasks.find((t) => t.taskId === taskId);
      if (!task) throw new AgentRunNotThere();
      if (task.state !== 'done' && task.state !== 'dropped')
        throw new AgentTaskNotOver();
      return journal.eraseTask(listId, taskId);
    });
  }
}

/** Who ends or takes a task is filled in here, never by the caller. */
const signed = (
  entries: readonly RunEntry<PersonTaskEvent | WorkerTaskEvent>[],
  runId: string | null,
): readonly RunEntry<TaskEvent>[] =>
  entries.map(({ event, words }) => ({
    event: (['taken', 'done', 'givenBack', 'dropped'].includes(event.kind)
      ? { ...event, runId }
      : event) as TaskEvent,
    ...(words ? { words } : {}),
  }));

/**
 * STOP-CALL-1: after a Stop only newer words are unread, and those the worker
 * has not read. Refused where it is written and not by the fold: a history that
 * holds one from before has to open.
 */
const mayRead = (
  { run }: StoredRun,
  entries: readonly RunEntry<WorkerRunEvent>[],
): void => {
  if (
    run.status !== 'open' &&
    entries.some(({ event }) => event.kind === 'read')
  )
    throw new RunRefusal('notOpen');
};
/** By the worker that holds the run, now. */
const workerEntries = (
  entries: readonly RunEntry<WorkerRunEvent>[],
  fence: number,
  at: number,
): readonly Written[] =>
  entries.map(({ event, words }) => ({
    event: {
      ...event,
      ...(event.kind === 'paused' ? {} : { fence }),
      at,
    } as RunEvent,
    words,
  }));

export class AgentRunWorker {
  constructor(
    /**
     * The worker's login (`workerScopes` lists where it may work). Whoever makes
     * the pool calls `survivePoolClientErrors` on it: a connection that is cut would
     * otherwise end the whole process.
     */
    private readonly pool: Pool,
    private readonly scope: WorkflowScope,
    /** Of this process since it started: a new one after every restart. */
    readonly workerId: string,
    private readonly clock: RunClock = DATABASE_CLOCK,
  ) {
    if (!workerId) throw new Error('a worker needs a name of its own');
  }

  #in<T>(work: (journal: Journal) => Promise<T>): Promise<T> {
    return withWorkflowTransaction(this.pool, this.scope, (client) =>
      work(new Journal(client, null, this.clock)),
    );
  }

  /**
   * The next run that is due, now held; `null` when there is none. `knownTo`:
   * up to where the caller knows the words of a run. What came after that is
   * given along, if it is no more than `MOST_ALONG` parts.
   */
  async claim(
    leaveOut: readonly string[] = [],
    knownTo?: (runId: string) => number | null,
  ): Promise<ClaimedRun | null> {
    const seen = [...leaveOut];
    for (;;) {
      const found = await this.#in(async (journal) => {
        const runId = await journal.due(await journal.now(), seen);
        if (runId === null) return null;
        seen.push(runId);
        const { now, ...opened } = await journal.open(runId, { locked: true });
        let run: StoredRun = await journal.hear(opened, now);
        let act = nextRunAct(run.run, this.workerId, now);
        if (act.do === 'endWaits') {
          run = await journal.add(
            run,
            act.waitIds.map((waitId) => ({
              event: { kind: 'timeUp', waitId, at: now },
            })),
          );
          act = nextRunAct(run.run, this.workerId, now);
        }
        if (act.do === 'nothing' || !runFree(run.run, now)) {
          // Looked at for its questions: when next is written down, or it would
          // be taken again at once.
          if (act.do === 'nothing' && !run.run.worker)
            await journal.heard({ ...run.run, at: now });
          return 'next';
        }
        run = await journal.add(run, [
          { event: { kind: 'taken', workerId: this.workerId, at: now } },
        ]);
        const after = knownTo?.(runId) ?? null;
        const words =
          // Then the reader begins with the summary, not with the first word.
          after === null || (after === 0 && run.talkFrom !== null)
            ? null
            : await journal.words(runId, after, MOST_ALONG + 1);
        return {
          ...run,
          folded: opened.folded,
          fence: run.run.fence,
          ...(words && words.length <= MOST_ALONG ? { words } : {}),
        };
      });
      if (found !== 'next') return found;
    }
  }

  /** Locks the run, and others it takes along, if it is still this worker's. */
  #held<T>(
    held: HeldRun,
    others: readonly string[],
    work: (
      journal: Journal,
      mine: HeldRun,
      now: number,
      opened: ReadonlyMap<string, Opened>,
    ) => Promise<T>,
  ): Promise<T> {
    return this.#in(async (journal) => {
      const { runId } = held.run;
      const opened = await journal.openAll([runId, ...others], held);
      const { run, seq, companyId, ownerId, talkFrom, now } =
        opened.get(runId)!;
      // Also for what carries no fence of its own, as `paused`.
      if (!run.worker || run.fence !== held.fence)
        throw new RunRefusal('notTheWorker');
      return work(
        journal,
        { run, seq, companyId, ownerId, talkFrom, fence: held.fence },
        now,
        opened,
      );
    });
  }

  /**
   * What the AI did. All of it is written, or nothing. When it ends the run,
   * its lead is told and its tasks are free, in the same moment.
   */
  add(
    held: HeldRun,
    entries: readonly RunEntry<WorkerRunEvent>[],
  ): Promise<HeldRun> {
    const { runId, leadId } = held.run;
    const ends = entries.some(({ event }) => event.kind === 'ended');
    return this.#held(
      held,
      ends && leadId !== null ? [leadId] : [],
      async (journal, mine, now, opened) => {
        mayRead(mine, entries);
        const after = await journal.add(
          mine,
          workerEntries(entries, held.fence, now),
        );
        if (!ends) return after;
        if (leadId !== null && runEnded(after.run.status)) {
          const lead = opened.get(leadId)!;
          await journal.add(lead, [
            {
              event: {
                kind: 'helperEnded',
                runId,
                end: after.run.status,
                spent: after.run.spent,
                at: lead.now,
              },
            },
          ]);
        }
        await journal.freeTasksOf(runId);
        return after;
      },
    );
  }

  /**
   * The same, if `takes` says so when it sees the run with its lead and all the
   * lead's helpers, as they are at that moment. The lead stays locked until it
   * is written, so of two of them only one at a time can ask: what they may do
   * together is never counted twice or not at all. `null`: nothing was written.
   */
  addTogether(
    held: HeldRun,
    entries: readonly RunEntry<WorkerRunEvent>[],
    takes: (runs: readonly RunState[]) => boolean,
  ): Promise<HeldRun | null> {
    const { leadId } = held.run;
    return this.#held(
      held,
      leadId === null ? [] : [leadId],
      async (journal, mine, now, opened) => {
        mayRead(mine, entries);
        return takes(
          await this.#together(
            journal,
            mine.run,
            leadId === null ? mine.run : opened.get(leadId)!.run,
          ),
        )
          ? journal.add(mine, workerEntries(entries, held.fence, now))
          : null;
      },
    );
  }

  /** The run, its lead and the lead's helpers, to look at. */
  together(held: HeldRun): Promise<readonly RunState[]> {
    return this.#in(async (journal) => {
      const { run } = await journal.open(held.run.runId, {
        known: held,
        locked: false,
      });
      return this.#together(
        journal,
        run,
        run.leadId === null
          ? run
          : (await journal.open(run.leadId, { locked: false })).run,
      );
    });
  }

  async #together(
    journal: Journal,
    run: RunState,
    lead: RunState,
  ): Promise<readonly RunState[]> {
    const runs = [lead];
    for (const { runId } of lead.helpers)
      runs.push(
        runId === run.runId
          ? run
          : (await journal.open(runId, { locked: false })).run,
      );
    return runs;
  }

  /** Still there. The answer shows what came in meanwhile, a Stop above all. */
  heard(held: HeldRun): Promise<HeldRun> {
    return this.#held(held, [], async (journal, mine, now) => {
      const run = applyRunEvent(mine.run, {
        kind: 'heard',
        fence: held.fence,
        at: now,
      });
      await journal.heard(run);
      return { ...mine, run };
    });
  }

  /**
   * Keeps how a long run stands now, so that whoever takes it up does not read
   * it from the first event. `talkFrom`: the event with a new summary.
   */
  save(held: HeldRun, talkFrom: number | null = null): Promise<HeldRun> {
    return this.#held(held, [], async (journal, mine) => {
      await journal.save(mine, talkFrom);
      return { ...mine, talkFrom: talkFrom ?? mine.talkFrom };
    });
  }

  /** Whom it may ask something: at most 50 whose name holds these letters. */
  people(held: HeldRun, lookedFor: string): Promise<readonly AskedPerson[]> {
    return this.#in((journal) => journal.people(held.run.runId, lookedFor));
  }

  /**
   * Asks a person. `entries` holds the wait for it and is written in the same
   * moment; nothing is written where they cannot be asked now.
   */
  async ask(
    held: HeldRun,
    ask: NewAsk,
    entries: (
      now: AskedNow & { asked: true },
    ) => readonly RunEntry<WorkerRunEvent>[],
  ): Promise<HeldRun | (AskedNow & { asked: false })> {
    try {
      return await this.#held(held, [], async (journal, mine, now) => {
        const [wait, ...then] = entries({
          asked: true,
          open: 0,
          oldestDays: null,
        });
        const waits = await journal.add(
          mine,
          workerEntries([wait!], held.fence, now),
        );
        const stands = await journal.ask(held.run.runId, ask);
        if (!stands.asked) throw new NotAskable(stands);
        // What the AI is told says how much waits for them already.
        return then.length === 0
          ? waits
          : journal.add(
              waits,
              workerEntries(entries(stands).slice(1), held.fence, now),
            );
      });
    } catch (error) {
      if (error instanceof NotAskable) return error.stands;
      throw error;
    }
  }

  /** The words of a run of an installation this worker works for. */
  wordsOf(
    _held: HeldRun,
    runId: string,
    after: number,
    most: number,
  ): Promise<readonly StoredWords[]> {
    return this.#in((journal) => journal.words(runId, after, most));
  }

  /** The other chats of its person in its company, and itself. */
  chats(held: HeldRun, most = 200): Promise<readonly RunCard[]> {
    return this.#in((journal) => journal.runs(held.run.runId, most));
  }

  /**
   * Writes to another chat of the same person in the same company. `then` is
   * written in the same moment, so that it is never told twice.
   */
  tell(
    held: HeldRun,
    toRunId: string,
    words: readonly RunWords[],
    then: readonly RunEntry<WorkerRunEvent>[] = [],
  ): Promise<HeldRun> {
    return this.#held(held, [toRunId], async (journal, mine, now, opened) => {
      const other = opened.get(toRunId)!;
      const after = await journal.tell(
        mine,
        held.fence,
        { other, at: other.now },
        words,
        now,
      );
      return this.#then(journal, after, then, now);
    });
  }

  #then(
    journal: Journal,
    held: HeldRun,
    entries: readonly RunEntry<WorkerRunEvent>[],
    now: number,
  ): Promise<HeldRun> {
    return entries.length === 0
      ? Promise.resolve(held)
      : journal.add(held, workerEntries(entries, held.fence, now));
  }

  /**
   * `mayWrite` is never more than the lead's. `first` is what the lead tells
   * it to do, `then` what is written in the lead in the same moment.
   */
  beginHelper(
    held: HeldRun,
    helper: Omit<NewRun, 'title'>,
    words: readonly RunWords[],
    first: readonly RunWords[] | null = null,
    then: readonly RunEntry<WorkerRunEvent>[] = [],
  ): Promise<HeldRun> {
    return this.#held(held, [], async (journal, mine, now) => {
      const { runId, limit } = helper;
      const after = await journal.add(mine, [
        {
          event: {
            kind: 'helperBegan',
            runId,
            limit,
            fence: held.fence,
            at: now,
          },
        },
      ]);
      const begun = await journal.begin([
        {
          event: {
            kind: 'began',
            runId,
            leadId: held.run.runId,
            limit,
            mayWrite: mine.run.mayWrite && helper.mayWrite,
            at: now,
          },
          words,
        },
      ]);
      const told =
        first === null
          ? after
          : await journal.tell(
              after,
              held.fence,
              { other: { ...after, ...begun }, at: now },
              first,
              now,
            );
      return this.#then(journal, told, then, now);
    });
  }

  /** Asks its helpers to stop; each ends by itself and says so. */
  stopHelpers(held: HeldRun): Promise<HeldRun> {
    const working = held.run.helpers.filter((h) => h.state === 'working');
    return this.#held(
      held,
      working.map((h) => h.runId),
      async (journal, mine, _now, opened) => {
        for (const { runId } of working) {
          const helper = opened.get(runId)!;
          if (runEnded(helper.run.status) || helper.run.status === 'stopping')
            continue;
          await journal.add(helper, [
            { event: { kind: 'stopAsked', at: helper.now } },
          ]);
        }
        return mine;
      },
    );
  }

  words(
    held: HeldRun,
    after = 0,
    most = 1000,
  ): Promise<readonly StoredWords[]> {
    return this.#in((journal) => journal.words(held.run.runId, after, most));
  }

  taskLists(held: HeldRun): Promise<readonly string[]> {
    return this.#in((journal) => journal.lists(held.run.runId));
  }

  tasks(held: HeldRun, listId: string): Promise<StoredTasks | null> {
    return this.#in((journal) => journal.tasks(listId, held.run.runId, false));
  }

  /**
   * The run stays locked, so it cannot end while it takes a task. `then` is
   * written in the run in the same moment.
   */
  changeTasks(
    held: HeldRun,
    listId: string,
    entries: readonly RunEntry<WorkerTaskEvent>[],
    then: readonly RunEntry<WorkerRunEvent>[] = [],
  ): Promise<HeldRun> {
    return this.#held(held, [], async (journal, mine, now) => {
      await journal.changeTasks(
        listId,
        held.run.runId,
        signed(entries, held.run.runId),
      );
      return this.#then(journal, mine, then, now);
    });
  }
}
