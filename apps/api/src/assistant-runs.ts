/**
 * AI-BASE-1: the panel's chats, kept. What the person says, answers and stops
 * is written into the store (`AgentRunsOfPerson`); a worker in this process
 * reads it there and does the work. So a talk goes on when the page is closed,
 * a message is taken while it works, and a yes may come after a restart.
 *
 * The local demo only: there the person of a run can be found again without a
 * sign-in. What the real sign-in needs first is in AI-BASE-1.md.
 */
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';

import {
  nameOf,
  openAsks,
  OperationsAgentSession,
  readTaskBoard,
  RunRefusal,
  NOT_SHOWN,
  RunTalk,
  RunWorker,
  runStanding,
  SomebodyThere,
  SONNET_MODEL,
  SONNET_PRICES,
  takeNewWords,
  TaskRefusal,
  type HeldRun,
  type LiveEvent,
  type PanelEvent,
  type RunHost,
  type RunStanding,
  type RunState,
  type RunStore,
} from '@north-star/operations-agent';
import type { Pool } from 'pg';

import { agentLimitsForWorker } from '../../../packages/postgres-provider/src/agent-limits.js';
import {
  AgentRunMovedOn,
  AgentRunNotThere,
  AgentRunWorker,
  type AgentRunsOfPerson,
  type PersonTaskEvent,
  type StoredRun,
} from '../../../packages/postgres-provider/src/agent-run-store.js';
import type { SeenField } from '../../../packages/operations-agent/src/ask-figures.js';
import { actThing } from '../../../packages/operations-agent/src/step-acts.js';
import {
  keptFrom,
  seenFields,
} from '../../../packages/postgres-provider/src/seen-by-person.js';
import { CURRENCY_MINOR_UNITS_V0 } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { ComposedApplicationRuntime } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  ASSISTANT_DEFAULT_PRICES,
  detailSurfaces,
  handOff,
  linkedChanges,
  namedRecords,
  planCard,
  recordLinks,
  stepLabel,
  type AssistantEndpointOptions,
  type RunAction,
} from './assistant-endpoint.js';
import { refusalWords } from '../../web/src/refusal-words.js';

export interface AssistantRunsOptions extends Pick<
  AssistantEndpointOptions,
  | 'businessCalendar'
  | 'model'
  | 'prices'
  | 'capUsd'
  | 'customize'
  | 'mintId'
  | 'filePages'
> {
  readonly immediateEdits: Extract<
    AssistantEndpointOptions['immediateEdits'],
    readonly unknown[]
  >;
  readonly runtime: ComposedApplicationRuntime;
  /** The worker's login. Whoever made the pool ends it, after `close`. */
  readonly workerPool: Pool;
  /** How each person of the demo is recognized; a run knows only who it is. */
  readonly cookies: readonly string[];
  /** Runs this process works on at once; 0: another process does it. */
  readonly atOnce?: number;
  /** For tests: another store for the worker, and its pace. */
  readonly store?: RunStore;
  readonly pollMilliseconds?: number;
  readonly beatMilliseconds?: number;
  readonly tryCallAgain?: readonly number[];
  /** For tests: with a clock of their own. */
  readonly somebodyThere?: SomebodyThere;
  readonly onTrouble?: (error: unknown, runId: string | null) => void;
}

export interface RunRequest {
  readonly body: Readonly<Record<string, unknown>>;
  readonly response: ServerResponse;
  readonly cookie: string;
  readonly principalId: string;
  readonly screen: {
    readonly surfaceId: string;
    readonly recordId: string | null;
    readonly search?: string;
  } | null;
  readonly company: {
    readonly companyId: string;
    readonly label: string;
  } | null;
}

export interface AssistantRuns {
  handle(action: RunAction, request: RunRequest): Promise<void>;
  /** Lets go of what is being done. It is gone on with after the next start. */
  close(): Promise<void>;
}

/** How many live talks one person, and one server, hold open at once. While
 * one waits it holds no connection of the database, only one of the network. */
export const MOST_LOOKS = { person: 8, server: 400 } as const;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
/** The chat has spent what it may. */
class UsedUp extends Error {
  override readonly name = 'UsedUp';
  constructor(readonly spent: number) {
    super('the chat has spent what it may');
  }
}
/** The name of a new chat, until somebody gives it another: its first words. */
const firstName = (text: string): string => {
  const line = text.replace(/\s+/gu, ' ');
  if (line.length <= 48) return line;
  const cut = line.slice(0, 48);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 30))}…`;
};
/** Nothing is done in it, and nothing waits for the person. */
const rests = (run: RunState) =>
  ['resting', 'paused', 'done', 'stopped', 'failed'].includes(
    runStanding(run).now,
  );
/**
 * Nothing is done in it now, though somebody else may still answer it. Its
 * person can go on, or undo; and stop it, as `rests` is not said of it.
 */
const still = (run: RunState) =>
  rests(run) || runStanding(run).now === 'waitsForAnother';

/** Its own person can answer it. What somebody else was asked, only they can. */
const forItsPerson = (it: RunState['waits'][number]['for']) =>
  it.kind === 'yes' || (it.kind === 'person' && it.who !== 'another');
/**
 * It has said its answer, also when that asks the person how to go on: nobody
 * waits for more. Stop still reaches it, as `rests` is not said of it.
 */
const answered = (run: RunState) =>
  still(run) || runStanding(run).now === 'waitsForPerson';

/** Where a chat stands in the list, and what the list says of it. */
const LISTED: Record<
  RunStanding['now'],
  readonly ['needsYou' | 'working' | 'resting' | 'done', string]
> = {
  needsYes: ['needsYou', 'Needs your yes'],
  waitsForPerson: ['needsYou', 'Needs your answer'],
  needsLook: ['needsYou', 'Needs you to look'],
  working: ['working', 'Working'],
  stopping: ['working', 'Stopping'],
  waitsForHelpers: ['working', 'Waits for a chat it opened'],
  waitsForChat: ['working', 'Waits for another chat'],
  waitsForAnother: ['working', 'Waits for an answer of somebody else'],
  waitsForTime: ['working', 'Waits for a time'],
  waitsForHappening: ['working', 'Waits for something to happen'],
  resting: ['resting', 'Resting'],
  paused: ['resting', 'Has used its limit'],
  done: ['done', 'Done'],
  stopped: ['done', 'Stopped'],
  failed: ['done', 'Could not finish'],
};
/** Whether a worker has it, or will in a moment. */
const goes = (now: RunStanding['now']) =>
  now === 'working' || now === 'stopping';
const NO_COMPANY =
  'I cannot tell which company this page is in. Open a page of the company you want me to work in, then ask again.';
const TASK_SAYS: Partial<Record<string, string>> = {
  inACircle: 'Then two tasks would wait for each other.',
  notYours: 'This was already over, or was opened again. Look at the list.',
  unknownTask: 'This task is not there any more.',
};

export function createAssistantRuns(
  options: AssistantRunsOptions,
): AssistantRuns {
  const { runtime, workerPool } = options;
  if (!runtime.agentRuns)
    throw new Error('kept chats are open in the local demo only');
  const { agentRuns } = runtime;
  // None at the start: a chat goes on for as long as its work needs. What it
  // has cost is always shown.
  const capUsd = options.capUsd ?? null;
  const there = options.somebodyThere ?? new SomebodyThere();
  const eligibility = new Map<string, Map<string, boolean>>();
  const watching = new Map<string, Set<(event: LiveEvent) => void>>();
  const steps = new Map<string, string>();
  /** What the AI is saying now, for a page that begins to look. */
  const saying = new Map<string, string>();
  const streams = new Set<() => void>();
  /** Pages that look at a chat now, by person. One more than the limit is told
   * how the chat stands and asks again by itself; none is held open for it. */
  const looks = new Map<string, number>();
  const mayHold = (person: string) =>
    (looks.get(person) ?? 0) < MOST_LOOKS.person &&
    [...looks.values()].reduce((all, one) => all + one, 0) < MOST_LOOKS.server;
  let closed = false;

  /** Whose cookie is whose does not change; what they may do is asked live. */
  const people = new Map<string, string>();
  const cookieOf = async (principalId: string): Promise<string> => {
    for (const cookie of people.has(principalId) ? [] : options.cookies)
      people.set(
        await runtime.entry.run({ headers: { cookie } }, (view) =>
          Promise.resolve(view.principalId),
        ),
        cookie,
      );
    const cookie = people.get(principalId);
    if (cookie !== undefined) return cookie;
    throw new Error('nobody in this demo is the person of this run');
  };

  const host: RunHost = {
    isCurrency: (code) => Object.hasOwn(CURRENCY_MINOR_UNITS_V0, code),
    // As that person, with their rights of this moment. Whoever cannot be found
    // sees nothing.
    async sees({ companyId }, personId) {
      const cookie = await cookieOf(personId).catch(() => null);
      const as = <T>(
        work: (view: RequestRuntimeView) => Promise<T>,
        nobody: T,
      ): Promise<T> =>
        cookie === null
          ? Promise.resolve(nobody)
          : runtime.entry.run({ headers: { cookie } }, work);
      return {
        fields: (ids) =>
          as(
            (view) => seenFields(runtime, view, companyId, ids),
            new Map() as ReadonlyMap<string, SeenField>,
          ),
        kept: (used) =>
          as(
            (view) => keptFrom(runtime, view, companyId, used),
            ['everything'],
          ),
      };
    },
    limits: ({ companyId }) =>
      agentLimitsForWorker(workerPool, agentRuns.scope, companyId),
    somebodyThere: (runId) => there.in(runId),
    receipt: (_held, operationId, key) => agentRuns.receipt(operationId, key),
    async actDid({ ownerId, companyId }, asked, key) {
      const cookie = await cookieOf(ownerId);
      return (
        (await runtime.entry.run(
          { headers: { cookie } },
          async (view) =>
            (await runtime.assistantActs?.did(
              view,
              asked.act,
              actThing(companyId, asked.on),
              { receipt: key, own: asked.number ?? key },
            )) ?? null,
        )) !== null
      );
    },
    async jobBegan({ ownerId, companyId }, jobId, key) {
      const { bulkJobs } = runtime;
      if (!bulkJobs) return false;
      const cookie = await cookieOf(ownerId);
      return runtime.entry.run({ headers: { cookie } }, (view) =>
        bulkJobs.begunUnder(view, companyId, jobId, key),
      );
    },
    async person({ ownerId, companyId, run }: HeldRun, keeper) {
      const cookie = await cookieOf(ownerId);
      const session = new OperationsAgentSession({
        runtime,
        personHeaders: { cookie },
        companyId,
        runId: run.runId,
        ...(options.businessCalendar
          ? { businessCalendar: options.businessCalendar }
          : {}),
        ...(options.filePages ? { filePages: options.filePages } : {}),
        ...(options.mintId ? { mintId: options.mintId } : {}),
        // Never asked: with a keeper a plan is done, or waits in the store.
        approve: () => Promise.resolve(false),
        refusalWords,
        immediateEdits: options.immediateEdits,
        keeper,
        eligibility,
      });
      const surfaces = () =>
        runtime.entry
          .run({ headers: { cookie } }, (view) =>
            Promise.resolve(detailSurfaces(view.projections)),
          )
          .catch(() => new Map<string, never>());
      return {
        session,
        model: (request) => options.model(request, cookie),
        prices: (model) =>
          options.prices ??
          (model.modelId === SONNET_MODEL
            ? SONNET_PRICES
            : ASSISTANT_DEFAULT_PRICES),
        card: async (plan, company) =>
          planCard(plan.shown, plan.digest, company, {
            surfaces: await surfaces(),
            companyId,
          }),
        async outcome(answer, planIds) {
          const receipts = session
            .changes()
            .filter(({ changeId }) => planIds.has(changeId.split('/')[0]!));
          const named = namedRecords(session, answer);
          if (receipts.length === 0 && named.length === 0)
            return { links: [], changes: [], did: null };
          const pages = await surfaces();
          return {
            links: recordLinks(named, pages, companyId),
            ...(receipts.length > 0
              ? linkedChanges(receipts, pages, companyId)
              : { changes: [], did: null }),
          };
        },
        handOff: async (request, meter, signal) => ({
          ...(await handOff(
            options,
            { meter, cookie },
            capUsd ?? Infinity,
            request,
            signal,
          )),
        }),
      };
    },
  };

  const worker = new RunWorker({
    store:
      options.store ??
      new AgentRunWorker(workerPool, agentRuns.scope, randomUUID()),
    host,
    ...(options.atOnce === undefined ? {} : { most: options.atOnce }),
    ...(options.pollMilliseconds === undefined
      ? {}
      : { pollMilliseconds: options.pollMilliseconds }),
    ...(options.beatMilliseconds === undefined
      ? {}
      : { beatMilliseconds: options.beatMilliseconds }),
    ...(options.tryCallAgain ? { tryCallAgain: options.tryCallAgain } : {}),
    onEvent(runId, event) {
      const label =
        event.kind === 'step'
          ? event.label
          : event.kind === 'agent'
            ? stepLabel(event.event)
            : null;
      if (label) steps.set(runId, label);
      if (event.kind === 'left') steps.delete(runId);
      if (event.kind === 'agent') {
        const { event: said } = event;
        if (said.kind === 'delta' || said.kind === 'text')
          saying.set(
            runId,
            (saying.get(runId) ?? '') +
              (said.kind === 'delta' ? said.text : '\n'),
          );
      } else if (event.kind !== 'step') saying.delete(runId);
      for (const tell of watching.get(runId) ?? []) tell(event);
    },
    onTrouble:
      options.onTrouble ??
      ((error, runId) => {
        process.stderr.write(
          `AGENT_RUN_FAILED ${runId ?? '-'} ${error instanceof Error ? error.name : 'unknown'}\n`,
        );
      }),
  });
  worker.start();

  const watch = (runId: string, tell: (event: LiveEvent) => void) => {
    const all = watching.get(runId) ?? new Set();
    all.add(tell);
    watching.set(runId, all);
    return () => {
      all.delete(tell);
      if (all.size === 0 && watching.get(runId) === all) watching.delete(runId);
    };
  };
  const tellAll = (runId: string, cards: readonly PanelEvent[]) => {
    for (const card of cards)
      for (const tell of watching.get(runId) ?? [])
        tell({ kind: 'card', card });
  };

  /** The runs of who is asking now, in the company of their page. */
  const inCompany = <T>(
    { cookie, company }: RunRequest,
    work: (runs: AgentRunsOfPerson) => Promise<T>,
  ): Promise<T> =>
    runtime.entry.run({ headers: { cookie } }, (view) =>
      work(agentRuns.ofPerson(view, company!.companyId)),
    );

  /** What the page showed last, so that a poll reads only what is new. */
  const talks = new Map<string, { talk: RunTalk; stored: StoredRun }>();
  const talkKey = ({ principalId, company }: RunRequest, runId: string) =>
    `${principalId}|${company!.companyId}|${runId}`;
  const remember = (key: string, talk: RunTalk, stored: StoredRun) => {
    talks.delete(key);
    // The words of a chat that ended may be erased.
    if (stored.run.status !== 'open') return;
    while (talks.size >= 50) talks.delete(talks.keys().next().value!);
    talks.set(key, { talk, stored });
  };
  type Looked = { talk: RunTalk; run: RunState } | null;
  /** One look at a chat at a time: two would take the same words twice. */
  const looking = new Map<string, Promise<unknown>>();
  const look = (request: RunRequest, runId: string): Promise<Looked> => {
    const key = talkKey(request, runId);
    const next = (looking.get(key) ?? Promise.resolve()).then(() =>
      lookNow(request, runId, key),
    );
    const settled = next.catch(() => undefined);
    looking.set(key, settled);
    void settled.then(() => {
      if (looking.get(key) === settled) looking.delete(key);
    });
    return next;
  };
  const lookNow = async (
    request: RunRequest,
    runId: string,
    key: string,
  ): Promise<Looked> => {
    const known = talks.get(key);
    const talk = known?.talk ?? new RunTalk();
    try {
      const stored = await inCompany(request, async (runs) => {
        // Whether it is theirs is asked every time, whatever is known here.
        let now = await runs.open(runId, known?.stored);
        for (;;) {
          await takeNewWords(talk, (after, most) =>
            runs.words(runId, after, most, NOT_SHOWN),
          );
          if (talk.seq <= now.seq) break;
          // Written in between: a question would be shown as if nobody asked
          // it, and the page would put its card away. So how it stands is read
          // again, and then what was said until then.
          now = await runs.open(runId, now);
        }
        // What is not shown lies in between; it is not looked for again.
        talk.seq = now.seq;
        return now;
      });
      remember(key, talk, stored);
      return { talk, run: stored.run };
    } catch (error) {
      if (error instanceof AgentRunNotThere) return null;
      throw error;
    }
  };

  /** The card that waits for the person, and what an answer to it means. */
  const waiting = ({ talk, run }: { talk: RunTalk; run: RunState }) => {
    const wait = run.waits.find(
      (one) => one.state === 'open' && forItsPerson(one.for),
    );
    if (!wait) return null;
    const planId =
      wait.for.kind === 'yes'
        ? [...talk.plans.values()].find((p) => p.waitId === wait.waitId)?.kept
            .planId
        : wait.waitId;
    const card = talk.shown.findLast(
      (one) => one.type === 'plan' && one.planId === planId,
    );
    return card ? { wait, card } : null;
  };
  /** A person has looked at the deeds of which nobody knew. */
  const looked = (run: RunState) => [
    ...run.steps
      .filter(({ state }) => state === 'unknown')
      .map(({ no }) => ({ event: { kind: 'settled', no } as const })),
    ...run.waits
      .filter(
        (one) =>
          one.state === 'open' &&
          one.for.kind === 'person' &&
          forItsPerson(one.for),
      )
      .map(({ waitId }) => ({
        event: {
          kind: 'answered',
          waitId,
          answer: 'answered',
          plan: null,
        } as const,
        words: [
          {
            what: 'card',
            body: { type: 'decided', planId: waitId, approved: true },
          },
        ],
      })),
  ];

  const listed = ({ now }: RunStanding) => ({
    group: LISTED[now][0],
    says: LISTED[now][1],
    now,
  });
  const whole = (value: unknown): number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? value
      : 0;

  const json = (response: ServerResponse, status: number, body?: unknown) => {
    response.statusCode = status;
    if (body === undefined) {
      response.end();
      return;
    }
    response.setHeader('content-type', 'application/json; charset=utf-8');
    response.setHeader('cache-control', 'no-store');
    response.end(JSON.stringify(body));
  };

  const wordsOf = ({ body }: RunRequest): string | null => {
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    return text && text.length <= 4_000 ? text : null;
  };

  /**
   * Writes what the person says into their chat, or into a new one, whatever
   * the AI is doing now. `wanted`: where it goes, before it is written.
   */
  async function speak(
    request: RunRequest,
    text: string,
    wanted: (runId: string) => void = () => undefined,
  ): Promise<{ readonly runId: string; readonly stored: StoredRun }> {
    const { body, screen } = request;
    const said = {
      event: { kind: 'said' } as const,
      words: [
        {
          what: 'said',
          body: { text, screen, company: request.company!.label },
        },
      ],
    };
    const limit = capUsd === null ? null : Math.round(capUsd * 1_000_000);
    const start = async (runId: string) => {
      wanted(runId);
      const stored = await inCompany(request, (runs) =>
        runs.begin(
          { runId, limit, mayWrite: true, title: firstName(text) },
          said.words,
        ),
      );
      there.asked(runId);
      return { runId, stored };
    };
    const asked = String(body.conversation ?? '');
    const fresh = String(body.startId ?? '');
    if (UUID.test(asked)) {
      wanted(asked);
      const key = talkKey(request, asked);
      const known = talks.get(key);
      try {
        const stored = await inCompany(request, (runs) =>
          runs.add(
            asked,
            (run) => {
              if (run.status === 'paused') throw new UsedUp(run.spent);
              return [...looked(run), said];
            },
            known?.stored,
          ),
        );
        there.asked(asked);
        return { runId: asked, stored };
      } catch (error) {
        if (!(error instanceof AgentRunNotThere)) throw error;
      }
      return start(randomUUID());
    }
    try {
      return await start(UUID.test(fresh) ? fresh : randomUUID());
    } catch (error) {
      // The number is somebody's already. Theirs is not told.
      if (!(error instanceof AgentRunMovedOn)) throw error;
      return start(randomUUID());
    }
  }
  const usedUp = () =>
    `This conversation has used its spending limit of USD ${(capUsd ?? 0).toFixed(2)}. Start a new conversation to keep going.`;

  async function ask(request: RunRequest): Promise<void> {
    const { response, company } = request;
    const text = wordsOf(request);
    if (text === null) return json(response, 400);
    response.statusCode = 200;
    response.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    const write = (event: PanelEvent) => {
      if (!response.destroyed && !response.writableEnded)
        response.write(`${JSON.stringify(event)}\n`);
    };
    const over = (stop: string, sentence: string, spentUsd: number) => {
      write({
        type: 'answer',
        text: sentence,
        stop,
        links: [],
        usd: 0,
        spentUsd,
      });
      response.end();
    };
    if (!company) return over('no-company', NO_COMPANY, 0);
    // From before it is written: the worker may be faster than this answer.
    const early: LiveEvent[] = [];
    let hear = (event: LiveEvent) => void early.push(event);
    let leave = () => undefined as void;
    let runId = '';
    let stored: StoredRun;
    try {
      ({ stored, runId } = await speak(request, text, (wanted) => {
        leave();
        runId = wanted;
        leave = watch(wanted, (event) => hear(event));
      }));
    } catch (error) {
      leave();
      if (!(error instanceof UsedUp)) throw error;
      write({
        type: 'conversation',
        id: runId,
        capUsd,
        company: company.label,
      });
      return over('spend-cap', usedUp(), error.spent / 1_000_000);
    }
    write({ type: 'conversation', id: runId, capUsd, company: company.label });
    const { seq } = stored;
    await new Promise<void>((resolve) => {
      const done = () => {
        leave();
        streams.delete(done);
        response.off('close', done);
        resolve();
      };
      streams.add(done);
      // A page that goes away stops nothing.
      response.on('close', done);
      hear = (event) => {
        if (event.kind === 'card') write(event.card);
        else if (event.kind === 'step')
          write({ type: 'step', label: event.label });
        else if (event.kind === 'agent') {
          const label = stepLabel(event.event);
          if (label) write({ type: 'step', label });
          if (event.event.kind === 'delta' || event.event.kind === 'text')
            write({ type: event.event.kind, text: event.event.text });
        } else if (event.seq >= seq && answered(event.run)) done();
      };
      early.forEach((event) => hear(event));
      if (closed) done();
      else worker.nudge(runId);
    });
    if (!response.writableEnded) response.end();
  }

  /** Says it, and does not wait for an answer: the page looks (`watch`). */
  async function say(request: RunRequest): Promise<void> {
    const { response, company } = request;
    const text = wordsOf(request);
    if (text === null)
      return json(response, 400, {
        text: 'Write something, at most 4,000 letters.',
      });
    if (!company) return json(response, 409, { text: NO_COMPANY });
    try {
      const { runId } = await speak(request, text);
      worker.nudge(runId);
      json(response, 200, { id: runId });
    } catch (error) {
      if (error instanceof UsedUp)
        return json(response, 409, { text: usedUp() });
      // Only a chat that another one opened takes no word any more.
      if (error instanceof RunRefusal && error.code === 'ended')
        return json(response, 409, {
          text: 'This chat has done its part and is finished. Go on in the chat that opened it.',
        });
      throw error;
    }
  }

  /**
   * One chat, live: all there is after `after`, then what comes, for as long as
   * a worker has it. What is shown comes from the store, in its order; only the
   * words that the AI is just saying come from the worker itself.
   */
  async function watchChat(request: RunRequest, runId: string): Promise<void> {
    const { body, response } = request;
    let sent = whole(body.after);
    const first = await look(request, runId);
    if (!first) return json(response, 204);
    there.asked(runId);
    response.statusCode = 200;
    response.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    response.setHeader('cache-control', 'no-store');
    const { principalId } = request;
    const held = mayHold(principalId);
    if (held) looks.set(principalId, (looks.get(principalId) ?? 0) + 1);
    await new Promise<void>((resolve) => {
      let over = false;
      const write = (event: PanelEvent) => {
        if (!over) response.write(`${JSON.stringify(event)}\n`);
      };
      const done = () => {
        if (over) return;
        over = true;
        if (held) {
          const left = (looks.get(principalId) ?? 1) - 1;
          if (left > 0) looks.set(principalId, left);
          else looks.delete(principalId);
        }
        leave();
        clearInterval(again);
        streams.delete(done);
        response.off('close', done);
        resolve();
      };
      const show = (now: NonNullable<Looked>) => {
        const { shown } = now.talk;
        // Fewer than it has: this page is about something older. All again.
        if (shown.length < sent) {
          write({ type: 'again' });
          sent = 0;
        }
        for (; sent < shown.length; sent += 1)
          write({ type: 'entry', entry: shown[sent] });
        const standing = runStanding(now.run);
        write({
          type: 'state',
          name: nameOf(now.talk.title),
          ...listed(standing),
          ...(standing.now === 'waitsForAnother' && {
            says: `Waits for ${[...new Set(openAsks(now.run).flatMap(({ waitId }) => now.talk.asks.get(waitId)?.name ?? []))].join(', ')}`,
          }),
          leadId: now.run.leadId,
          pending: waiting(now)?.card ?? null,
          did: now.talk.lastChange(),
          rests: still(now.run),
          lastAt: now.run.at,
          step: goes(standing.now) ? (steps.get(runId) ?? 'Working') : null,
        });
        if (!goes(standing.now) || !held) done();
      };
      const reread = async () => {
        if (over) return;
        const now = await look(request, runId);
        if (now) show(now);
        else done();
      };
      // One after the other, as they came.
      let tail: Promise<unknown> = Promise.resolve();
      const then = (work: () => unknown) => {
        tail = tail.then(work).catch(done);
      };
      const leave = watch(runId, (event) =>
        then(() => {
          if (event.kind === 'step')
            write({ type: 'step', label: event.label });
          else if (event.kind !== 'agent') return reread();
          else {
            const label = stepLabel(event.event);
            if (label) write({ type: 'step', label });
            if (event.event.kind === 'delta' || event.event.kind === 'text')
              write({ type: event.event.kind, text: event.event.text });
          }
          return undefined;
        }),
      );
      const begun = saying.get(runId);
      // Also when the one that works on it is another process.
      const again = setInterval(() => then(reread), 3_000);
      streams.add(done);
      response.on('close', done);
      if (closed) return done();
      show(first);
      if (begun) write({ type: 'delta', text: begun });
      // What was written between the look and now.
      then(reread);
    });
    if (!response.writableEnded) response.end();
  }

  /** Every chat of the person in this company, and what they share. */
  async function chats(request: RunRequest): Promise<void> {
    const { body, response, company } = request;
    const empty = { chats: [], rows: [], text: NO_COMPANY };
    if (!company) return json(response, 200, empty);
    const { cards, tasks } = await inCompany(request, async (runs) => ({
      cards: await runs.list(200),
      tasks:
        body.tasks === true || body.ticks === true
          ? await tasksOf(request, runs)
          : undefined,
    }));
    // The chat that is open on this page. Only one of their own counts.
    const open = cards.find(({ runId }) => runId === body.follows);
    if (open) there.asked(open.runId);
    const listing = {
      company: company.label,
      rows: cards.map(({ runId, leadId, lastAt, standing, title }) => ({
        id: runId,
        leadId,
        lastAt,
        name: nameOf(title),
        ...listed(standing),
        spentUsd: standing.spent / 1_000_000,
      })),
      ...(tasks ? { ticks: tasks.tasks } : {}),
    };
    // Also under the names of before.
    json(response, 200, {
      ...listing,
      chats: listing.rows,
      ...(tasks ? { tasks: tasks.tasks } : {}),
    });
  }

  const tasksOf = async (
    { principalId, company }: RunRequest,
    runs: AgentRunsOfPerson,
  ) =>
    readTaskBoard(
      principalId,
      company!.companyId,
      await runs.taskLists(),
      (listId) => runs.tasks(listId),
    );

  /** The person changes the list of tasks. */
  async function changeTask(request: RunRequest): Promise<void> {
    const { body, response, company } = request;
    if (!company) return json(response, 409, { text: NO_COMPANY });
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const taskId = String(body.task ?? '');
    const events: Record<string, PersonTaskEvent> = {
      add: { kind: 'added', taskId: randomUUID().slice(0, 8), after: [] },
      move: {
        kind: 'moved',
        taskId,
        before: typeof body.before === 'string' ? body.before : null,
      },
      done: { kind: 'done', taskId },
      drop: { kind: 'dropped', taskId },
      reopen: { kind: 'reopened', taskId },
    };
    const does = String(body.do ?? '');
    const event = Object.hasOwn(events, does) ? events[does] : undefined;
    if (!event || (does === 'add' && (!title || title.length > 200)))
      return json(response, 400, {
        text: 'Say in a few words what has to be done.',
      });
    try {
      const tasks = await inCompany(request, async (runs) => {
        const { tasks, newIn } = await tasksOf(request, runs);
        const listId =
          does === 'add'
            ? newIn
            : tasks.find((one) => one.taskId === taskId)?.listId;
        if (listId === undefined) throw new TaskRefusal('unknownTask');
        await runs.changeTasks(listId, [
          {
            event,
            words: does === 'add' ? [{ what: 'title', body: title }] : [],
          },
        ]);
        return tasksOf(request, runs);
      });
      json(response, 200, { tasks: tasks.tasks, ticks: tasks.tasks });
    } catch (error) {
      if (!(error instanceof TaskRefusal || error instanceof AgentRunMovedOn))
        throw error;
      json(response, 409, {
        text:
          (error instanceof TaskRefusal ? TASK_SAYS[error.code] : undefined) ??
          'Somebody changed the list in the same moment. Look at it, and try again.',
      });
    }
  }

  async function stopRun(request: RunRequest, runId: string): Promise<void> {
    try {
      await inCompany(request, (runs) =>
        runs.add(runId, (run) => {
          if (rests(run) || run.status === 'stopping')
            throw new RunRefusal('ended');
          return [{ event: { kind: 'stopAsked' } }];
        }),
      );
    } catch (error) {
      // It came to its end in the same moment.
      if (!(error instanceof RunRefusal || error instanceof AgentRunNotThere))
        throw error;
    }
    worker.nudge(runId);
  }

  async function rename(request: RunRequest, runId: string): Promise<void> {
    const { body, response } = request;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120)
      return json(response, 400, { text: 'A name has 1 to 120 letters.' });
    try {
      await inCompany(request, (runs) =>
        runs.add(runId, [
          { event: { kind: 'named' }, words: [{ what: 'title', body: name }] },
        ]),
      );
    } catch (error) {
      if (!(error instanceof AgentRunNotThere)) throw error;
      return json(response, 409, { text: 'This chat is not there any more.' });
    }
    json(response, 204);
  }

  async function undo(request: RunRequest, runId: string): Promise<void> {
    const { body, response } = request;
    const now = await look(request, runId);
    const { changeId } = body;
    const refused = () =>
      json(response, 409, {
        outcome: 'refused',
        text: 'Nothing to undo now.',
      });
    /** Nothing is being done in it, and nothing waits to be read. */
    const quiet = (run: RunState) => still(run) && run.status !== 'paused';
    if (
      !now ||
      !quiet(now.run) ||
      typeof changeId !== 'string' ||
      now.talk.lastChange()?.changeId !== changeId
    )
      return refused();
    let seq = Number.POSITIVE_INFINITY;
    const early: LiveEvent[] = [];
    const answer = await new Promise<PanelEvent | null>((resolve, reject) => {
      const done = () => finish(null);
      const finish = (result: PanelEvent | null) => {
        leave();
        streams.delete(done);
        resolve(result);
      };
      const hear = (event: LiveEvent) => {
        if (event.kind === 'card') {
          if (event.card.type === 'undo' && event.card.changeId === changeId)
            finish(event.card);
        } else if (event.kind === 'left') {
          if (seq === Number.POSITIVE_INFINITY) early.push(event);
          else if (event.seq >= seq && still(event.run)) finish(null);
        }
      };
      const leave = watch(runId, hear);
      streams.add(done);
      inCompany(request, (runs) =>
        // STOP-CALL-2: asked again where it is written, on the locked run. Of two
        // presses at one moment both had looked; the second would leave a word
        // unread that nobody finds, and the worker would go round for ever.
        runs.add(runId, (run) => {
          if (!quiet(run)) throw new RunRefusal('notOpen');
          return [
            {
              event: { kind: 'said' },
              words: [{ what: 'undo', body: { changeId } }],
            },
          ];
        }),
      ).then(
        (stored) => {
          ({ seq } = stored);
          early.forEach(hear);
          if (closed) done();
          else worker.nudge(runId);
        },
        (error: unknown) => {
          leave();
          streams.delete(done);
          reject(error instanceof Error ? error : new Error(String(error)));
        },
      );
    }).catch((error: unknown) => {
      if (error instanceof RunRefusal) return 'refused' as const;
      throw error;
    });
    if (answer === 'refused') return refused();
    json(
      response,
      200,
      answer
        ? { outcome: answer.outcome, text: answer.text }
        : { outcome: 'refused', text: 'Not undone. Look at the record.' },
    );
  }

  async function decide(request: RunRequest, runId: string): Promise<void> {
    const { body, response } = request;
    const now = await look(request, runId);
    if (now) there.asked(runId);
    const open = now && waiting(now);
    if (
      !open ||
      open.card.planId !== body.planId ||
      open.card.digest !== body.digest
    )
      return json(response, 409);
    const approved = body.approve === true;
    const cards: PanelEvent[] = [
      ...(approved && typeof body.typed === 'string'
        ? [{ type: 'confirmation', text: body.typed.slice(0, 4_000) }]
        : []),
      { type: 'decided', planId: String(open.card.planId), approved },
    ];
    const entries =
      open.wait.for.kind === 'yes'
        ? [
            {
              event: {
                kind: 'answered',
                waitId: open.wait.waitId,
                answer: approved ? 'yes' : 'no',
                plan: open.wait.for.plan,
              } as const,
              words: cards.map((body) => ({ what: 'card', body })),
            },
          ]
        : looked(now.run);
    try {
      await inCompany(request, (runs) => runs.add(runId, entries));
    } catch (error) {
      // Answered on another page, or dropped by a Stop, a moment ago.
      if (error instanceof RunRefusal) return json(response, 409);
      throw error;
    }
    tellAll(runId, cards);
    worker.nudge(runId);
    json(response, 204);
  }

  return {
    async handle(action, request) {
      const { body, response, company } = request;
      if (action === 'ask') return ask(request);
      const runId = String(body.conversation ?? '');
      const theirs = company !== null && UUID.test(runId);
      if (action === 'undo')
        return theirs
          ? undo(request, runId)
          : json(response, 409, {
              outcome: 'refused',
              text: 'Nothing to undo now.',
            });
      if (action === 'decide')
        return theirs ? decide(request, runId) : json(response, 409);
      if (action === 'chats' || action === 'list') return chats(request);
      if (action === 'say') return say(request);
      if (action === 'task' || action === 'tick') return changeTask(request);
      if (action === 'tasks')
        return company
          ? json(
              response,
              200,
              await inCompany(request, async (runs) => ({
                tasks: (await tasksOf(request, runs)).tasks,
              })),
            )
          : json(response, 409, { text: NO_COMPANY });
      if (action === 'stopAll') {
        const all = company
          ? await inCompany(request, (runs) => runs.list(200))
          : [];
        // Those that opened others first: they stop theirs themselves.
        for (const { runId: one } of all
          .filter(({ standing: { now } }) =>
            ['needsYou', 'working'].includes(LISTED[now][0]),
          )
          .toSorted((a, b) => Number(!!a.leadId) - Number(!!b.leadId)))
          await stopRun(request, one);
        return json(response, 204);
      }
      if (action === 'watch')
        return theirs ? watchChat(request, runId) : json(response, 204);
      if (action === 'rename')
        return theirs ? rename(request, runId) : json(response, 409);
      if (action === 'stop') {
        if (theirs) await stopRun(request, runId);
        return json(response, 204);
      }
      const now = theirs ? await look(request, runId) : null;
      if (now) there.asked(runId);
      const running = now !== null && !answered(now.run);
      if (action === 'latest') {
        const last = now?.talk.shown.findLast(
          ({ type }) => type === 'answer' || type === 'error',
        );
        return json(response, 200, {
          running,
          ...(now && !running
            ? { changes: last?.changes ?? [], did: now.talk.lastChange() }
            : {}),
        });
      }
      if (!now) return json(response, 204);
      return json(response, 200, {
        transcript: now.talk.shown.slice(whole(body.after)),
        pending: waiting(now)?.card ?? null,
        did: now.talk.lastChange(),
        running,
        step: running ? (steps.get(runId) ?? 'Working') : null,
      });
    },
    async close() {
      closed = true;
      const gone = worker.close();
      for (const end of [...streams]) end();
      await gone;
    },
  };
}
