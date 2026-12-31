/**
 * AI-BASE-1: the worker. It takes the runs that are due, does the next thing in
 * each (`nextRunAct`) and writes it down.
 *
 * - The store is the only memory. Every time a run is taken up, the talk and
 *   the plans are read from it, so a restart is nothing special.
 * - A deed is written down, with its key, before the gateway is called. After a
 *   restart its receipt is looked up by that key before anything else.
 * - Several runs go on side by side, and none waits for another.
 * - A run that rests has no worker and costs nothing.
 *
 * It names no AI service, record type or trade. What it needs from the product
 * (who the person is, their page, the model) is handed in (`RunHost`).
 */
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { isRecord } from './catalog.js';
import { agentPreamble, systemPrompt } from './loop.js';
import {
  estimateInputTokens,
  MINIMUM_CALL_OUTPUT_TOKENS,
  SpendMeter,
  type ModelPrices,
} from './metering.js';
import type { ModelAdapter, ToolCall } from './model.js';
import {
  aiMay,
  addsUp,
  clearedBy,
  deedMay,
  doneIn,
  movesOf,
  planMay,
  whyNot,
  type AiLimit,
  type AiMay,
} from './run-rights.js';
import {
  applyRunEvent,
  nextRunAct,
  RUN_LIMITS,
  runLeft,
  RunRefusal,
  runStepKey,
  type RunCleared,
  type RunEvent,
  type RunState,
} from './run-state.js';
import {
  planText,
  RunTalk,
  takeNewWords,
  type Heard,
  type PanelEvent,
  type TalkPlan,
  type TalkWord,
  type TalkWordOf,
} from './run-talk.js';
import {
  DeedNotKept,
  type AgentScreen,
  type DeedFacts,
  type DeedKeeper,
  type KeptPlan,
  type OperationsAgentSession,
  type PlannedDeed,
  type StepResult,
} from './session.js';
import {
  CHAT_TOOLS,
  chatsPrompt,
  isChatTool,
  nameOf,
  RunChats,
  toolEntries,
  type ChatStore,
} from './run-chats.js';
import {
  ASK_TOOLS,
  ASKS_PROMPT,
  isAskTool,
  openAsks,
  RunAsks,
  type AskHost,
  type AskStore,
} from './run-asks.js';
import {
  ACTS_PROMPT,
  actOfInput,
  withActs,
  type ActAsked,
} from './step-acts.js';
import { asData, operationsAgentTools } from './tools.js';
import { fitted, sumUp, tooLong, windowOf, type Shortened } from './run-sum.js';
import {
  askModel,
  fitConversation,
  type AgentEvent,
  type ModelStep,
} from './turn.js';

export interface HeldRun {
  readonly run: RunState;
  readonly seq: number;
  /** The event with the newest summary of its talk; `null` without one. */
  readonly talkFrom: number | null;
  readonly companyId: string;
  readonly ownerId: string;
  readonly fence: number;
}

type Omitted<E, K extends PropertyKey> = E extends unknown ? Omit<E, K> : never;
export type WorkEvent = Omitted<
  | Exclude<
      Extract<RunEvent, { fence: number }>,
      { kind: 'heard' | 'told' | 'helperBegan' }
    >
  | Extract<RunEvent, { kind: 'paused' }>,
  'at' | 'fence'
>;
export interface WorkEntry {
  readonly event: WorkEvent;
  readonly words?: readonly TalkWordOf[];
}

/** What the worker needs of the store (`AgentRunWorker`). */
export interface RunStore extends ChatStore, AskStore {
  readonly workerId: string;
  /**
   * `knownTo`: up to where the words of a run are known here; `null` when they
   * are not. It may give along the ones that came after, for speed.
   */
  claim(
    leaveOut?: readonly string[],
    knownTo?: (runId: string) => number | null,
  ): Promise<
    | (HeldRun & {
        readonly words?: readonly TalkWord[];
        /** Events that had to be read to take it. */
        readonly folded: number;
      })
    | null
  >;
  add(held: HeldRun, entries: readonly WorkEntry[]): Promise<HeldRun>;
  /**
   * `add`, if `takes` says so when it sees the run, its lead and the lead's
   * helpers, with the lead locked until it is written. `null`: nothing was.
   */
  addTogether(
    held: HeldRun,
    entries: readonly WorkEntry[],
    takes: (runs: readonly RunState[]) => boolean,
  ): Promise<HeldRun | null>;
  /** The same runs, to look at. */
  together(held: HeldRun): Promise<readonly RunState[]>;
  heard(held: HeldRun): Promise<HeldRun>;
  stopHelpers(held: HeldRun): Promise<HeldRun>;
  /** Keeps how a long run stands; `talkFrom`: the event with a new summary. */
  save(held: HeldRun, talkFrom?: number | null): Promise<HeldRun>;
  words(
    held: HeldRun,
    after?: number,
    most?: number,
  ): Promise<readonly (TalkWord & { readonly part: number })[]>;
}

/** What the gateway kept of a deed. */
export interface DeedReceipt {
  readonly principalId: string;
  readonly recordId: string | null;
  readonly revision: number | null;
}

/** The person of a run, as far as the product can act for them now. */
export interface RunPerson {
  readonly session: OperationsAgentSession;
  /** The model for a request, or a sentence that says why there is none. */
  model(request: string): Promise<ModelAdapter | { unavailable: string }>;
  prices(model: ModelAdapter): ModelPrices | null;
  /** What the person reads before a yes. `digest` is what the yes is bound to. */
  card(plan: KeptPlan, company: string): PanelEvent | Promise<PanelEvent>;
  /** What goes with an answer: links, and what was changed. */
  outcome(answer: string, planIds: ReadonlySet<string>): Promise<PanelEvent>;
  /** Drafts a change to the application, on the money of this talk. */
  handOff(
    request: string,
    meter: SpendMeter,
    signal: AbortSignal,
  ): Promise<PanelEvent & { readonly text: string }>;
}

export interface RunHost extends AskHost {
  /** Throws when nobody can act for this person now. */
  person(held: HeldRun, keeper: DeedKeeper): Promise<RunPerson>;
  /** The limits of the company, read now. */
  limits(held: HeldRun): Promise<readonly AiLimit[]>;
  /** Whether its person is in this chat now (`SomebodyThere`). */
  somebodyThere(runId: string): boolean;
  /** The gateway's receipt of this operation under this key, in any release. */
  receipt(
    held: HeldRun,
    operationId: string,
    key: string,
  ): Promise<DeedReceipt | null>;
  /** AI-SEND-1: whether this act of the catalogue was done under this key: its
   * engine knows, and the gateway has no receipt of it. */
  actDid(held: HeldRun, asked: ActAsked, key: string): Promise<boolean>;
  /** BULK-1: whether this job was begun under this key: a job has no receipt. */
  jobBegan(held: HeldRun, jobId: string, key: string): Promise<boolean>;
}

/** For a page that is looking. Whoever is not misses nothing that is kept. */
export type LiveEvent =
  | { readonly kind: 'agent'; readonly event: AgentEvent }
  | { readonly kind: 'step'; readonly label: string }
  | { readonly kind: 'card'; readonly card: PanelEvent }
  /** The worker let go: look at the run for what it is now. */
  | { readonly kind: 'left'; readonly run: RunState; readonly seq: number };

export interface RunWorkerOptions {
  readonly store: RunStore;
  readonly host: RunHost;
  /** Runs at the same time. */
  readonly most?: number;
  readonly pollMilliseconds?: number;
  readonly beatMilliseconds?: number;
  readonly tryCallAgain?: readonly number[];
  readonly onEvent?: (runId: string, event: LiveEvent) => void;
  readonly onTrouble?: (error: unknown, runId: string | null) => void;
}

/** Events after which a long run is saved, so that it is quick to take up. */
const SAVE_AFTER = 1_000;
/** Pauses before a call of the AI service that failed is tried again. */
const TRY_CALL_AGAIN = [2_000, 15_000, 60_000] as const;
/** What one part of a run's words may hold, below the store's own bound. */
const MOST_WORDS = 900_000;
const TRIES = 3;
/** Talks that stay in memory after a worker let go, to go on quickly. */
const KNOWN_TALKS = 50;

const HOST_CARRIES_OUT =
  "The host decides about each plan and carries it out: at once where it may, else after the person's yes. The result of erp_plan then holds execution and verification; do not call erp_execute or erp_verify for it. Report the verified change in one line, or explain what stopped. If more of the person's request remains, continue from the observed result. New words of the person can arrive while you work: they count from then on.";

const KEPT_CHAT_TOOLS = Object.freeze([
  // Kept chats, jobs over many records and acts of the catalogue are open in
  // the same places. None of them makes a record with its lines at once, or
  // reads a file.
  ...withActs(operationsAgentTools(true, false, false, true)),
  ...CHAT_TOOLS,
  ...ASK_TOOLS,
]);

/** In millionths: the first call of a chat with these words, priced as the cap is. */
const leastOfCall = (prices: ModelPrices, system: string) =>
  Math.ceil(
    estimateInputTokens({ system, tools: KEPT_CHAT_TOOLS, conversation: [] }) *
      Math.max(prices.input, prices.cacheWrite, prices.cacheRead) +
      MINIMUM_CALL_OUTPUT_TOKENS * prices.output,
  );

/** The process ends: nothing new is begun, and another worker goes on. */
class Closing extends Error {
  override readonly name = 'Closing';
}

const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const lost = (error: unknown) =>
  error instanceof RunRefusal && error.code === 'notTheWorker';
/** Words that belong to nothing that happened by itself. */
const note = (...words: readonly (TalkWordOf | null)[]): WorkEntry => ({
  event: { kind: 'spent', amount: 0 },
  words: words.filter((word) => word !== null),
});
const card = (body: PanelEvent): TalkWordOf => ({ what: 'card', body });
const spentIn = (entries: readonly WorkEntry[]): number =>
  entries.reduce(
    (sum, { event }) => sum + (event.kind === 'spent' ? event.amount : 0),
    0,
  );
const undoneText = (summary: string, verified: boolean): string =>
  `${summary}${verified ? ' (checked)' : ' (the check did not confirm it; look at the record)'}`;

/** A held run, what is known of it, and what is not written down yet. */
class RunHand {
  talk: RunTalk;
  readonly stop = new AbortController();
  readonly gone = new AbortController();
  #queue: WorkEntry[] = [];
  /** Spent for what was refused before it was in the queue. */
  #spentBeside = 0;
  /** `held.run` with the queue; `null` when the two do not fit any more. */
  #run: RunState | null;
  /** The newest event of which `talk` knew when the queue began. */
  #base = 0;
  #tail: Promise<unknown> = Promise.resolve();
  /** Up to where it is known to be saved. */
  #saved: number;

  constructor(
    private readonly store: RunStore,
    public held: HeldRun,
    private readonly tell: (event: LiveEvent) => void,
    talk: RunTalk | null,
    /** Events since it was saved. */
    folded: number,
  ) {
    this.#run = held.run;
    this.#saved = held.seq - folded;
    this.talk = talk ?? new RunTalk();
  }

  /** All of it, and nothing that is not written down. */
  get settledTalk(): RunTalk | null {
    return this.#queue.length === 0 && this.talk.seq === this.held.seq
      ? this.talk
      : null;
  }

  get run(): RunState {
    return (this.#run ??= this.#folded(this.held.run, this.#queue));
  }

  #folded(run: RunState, entries: readonly WorkEntry[]): RunState {
    return entries.reduce(
      (state, { event }) =>
        applyRunEvent(state, {
          ...event,
          at: state.at,
          ...(event.kind === 'paused' ? {} : { fence: this.held.fence }),
        } as RunEvent),
      run,
    );
  }

  /** One at a time: a sign of life never overtakes what is being written. */
  #serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#tail.then(work);
    this.#tail = next.catch(() => undefined);
    return next;
  }

  #now(held: HeldRun): void {
    this.held = held;
    this.#run = null;
    if (held.run.status === 'stopping') this.stop.abort();
  }

  /** Says that it is alive, and hears what came in. */
  heard(): Promise<void> {
    return this.#serial(async () => {
      try {
        this.#now(await this.store.heard(this.held));
      } catch (error) {
        if (lost(error)) this.gone.abort();
        throw error;
      }
    });
  }

  /** To be written with the next `flush`. Refused at once if it cannot be. */
  note(...entries: readonly WorkEntry[]): void {
    try {
      this.#run = this.#folded(this.run, entries);
    } catch (error) {
      // STOP-CALL-1: a call that a Stop broke off is paid all the same.
      this.#spentBeside += spentIn(entries);
      throw error;
    }
    if (this.#queue.length === 0) this.#base = this.talk.seq;
    for (const entry of entries) {
      this.#queue.push(entry);
      const seq = this.talk.seq + 1;
      this.talk.take(
        (entry.words ?? []).map(({ what, body }) => ({ seq, what, body })),
      );
      this.talk.seq = seq;
    }
  }

  /** `last` carries no words; if it is refused, nothing is written. */
  flush(...last: readonly WorkEntry[]): Promise<void> {
    return this.#serial(async () => {
      const entries = [...this.#queue, ...last];
      if (entries.length === 0) return;
      let after: HeldRun;
      try {
        after = await this.store.add(this.held, entries);
      } catch (error) {
        if (lost(error)) this.gone.abort();
        throw error;
      }
      this.#queue = [];
      this.#now(after);
      this.talk.seq += last.length;
      // Somebody else wrote in between, so the numbers above are not right.
      if (this.talk.seq !== after.seq && after.run.worker) await this.#reread();
      for (const { words } of entries)
        for (const word of words ?? [])
          if (word.what === 'card')
            this.tell({ kind: 'card', card: word.body });
      if (this.held.seq - this.#saved >= SAVE_AFTER) await this.#save();
    });
  }

  /** This run with its lead and helpers, as they are now. */
  family(): Promise<readonly RunState[]> {
    return this.store.together(this.held);
  }

  /** `takes` sees this run with its lead and helpers. False: not written. */
  async together(
    entry: WorkEntry,
    takes: (runs: readonly RunState[]) => boolean,
  ): Promise<boolean> {
    await this.flush();
    return this.#serial(async () => {
      let after: HeldRun | null;
      try {
        after = await this.store.addTogether(this.held, [entry], takes);
      } catch (error) {
        if (lost(error)) this.gone.abort();
        throw error;
      }
      if (after === null) return false;
      this.#now(after);
      if (this.talk.seq + 1 === after.seq) {
        this.talk.take(
          (entry.words ?? []).map(({ what, body }) => ({
            seq: after.seq,
            what,
            body,
          })),
        );
        this.talk.seq = after.seq;
      } else await this.#reread();
      if (this.held.seq - this.#saved >= SAVE_AFTER) await this.#save();
      return true;
    });
  }

  async #save(talkFrom: number | null = null): Promise<void> {
    this.#now(await this.store.save(this.held, talkFrom));
    this.#saved = this.held.seq;
  }

  /**
   * The older part of the talk makes room for `text`. Written down with the
   * talk as it is then, so that whoever takes the run up begins there.
   */
  async shorten(text: string, keep: number): Promise<void> {
    const nothing = { kind: 'spent', amount: 0 } as const;
    this.note({
      event: nothing,
      words: [{ what: 'summed', body: { text, keep } }],
    });
    // Its numbers are right only when that is written.
    await this.flush();
    await this.fresh();
    await this.#serial(async () => {
      this.#now(
        await this.store.add(this.held, [
          {
            event: nothing,
            words: this.talk.saved().map((body) => ({ what: 'talk', body })),
          },
        ]),
      );
      await this.#save(this.held.seq);
      await this.#read();
    });
  }

  /**
   * Something that reaches past this run, and writes in it what goes along. If
   * it is refused, nothing of it is written.
   */
  async reach(work: (held: HeldRun) => Promise<HeldRun>): Promise<void> {
    await this.flush();
    await this.fresh();
    await this.#serial(async () => {
      let after: HeldRun;
      try {
        after = await work(this.held);
      } catch (error) {
        if (lost(error)) this.gone.abort();
        throw error;
      }
      const { length } = this.talk.shown;
      this.#now(after);
      await this.#read();
      for (const card of this.talk.shown.slice(length))
        this.tell({ kind: 'card', card });
    });
  }

  /** Until `talk` knows every word that the state has counted. */
  async fresh(): Promise<void> {
    const known = this.#queue.length > 0 ? this.#base : this.talk.seq;
    if (known === this.held.seq) return;
    if (this.#queue.length > 0) await this.flush();
    else await this.#serial(() => this.#read());
  }

  async #read(): Promise<void> {
    const { talkFrom } = this.held;
    if (this.talk.seq === 0 && talkFrom !== null) {
      const from = await this.store.words(this.held, talkFrom - 1, 100);
      const talk = RunTalk.of(from.filter(({ seq }) => seq === talkFrom));
      if (talk) this.talk = talk;
    }
    for (;;) {
      await takeNewWords(this.talk, (after, most) =>
        this.store.words(this.held, after, most),
      );
      this.talk.seq = Math.max(this.talk.seq, this.held.seq);
      if (this.talk.seq === this.held.seq) return;
      // Words that are newer than the state: hear what else there is.
      this.#now(await this.store.heard(this.held));
    }
  }

  #reread(): Promise<void> {
    this.talk = new RunTalk();
    return this.#read();
  }

  /**
   * Something came in that does not go with what was about to be written.
   * It is thrown away and the run read again. Money that was spent stays.
   */
  async discard(): Promise<void> {
    await this.#serial(async () => {
      // Kept until it is written: what follows can fail, and is tried again.
      this.#spentBeside += spentIn(this.#queue);
      this.#queue = [];
      this.#now(await this.store.heard(this.held));
      if (this.#spentBeside > 0)
        this.#now(
          await this.store.add(this.held, [
            { event: { kind: 'spent', amount: this.#spentBeside } },
          ]),
        );
      this.#spentBeside = 0;
      await this.#reread();
    });
  }
}

/** A run while this worker has it. */
class Work {
  #person: RunPerson | null = null;
  #system: string | null = null;
  #model: {
    readonly request: string;
    readonly offered: ModelAdapter | { unavailable: string };
  } | null = null;
  /** The tool call that is being done, for a plan that it makes. */
  #callId: string | null = null;
  /** The sums that the card of the plan that was just made shows. */
  #clears: RunCleared = {};
  readonly #chats: RunChats;
  readonly #asks: RunAsks;

  constructor(
    private readonly hand: RunHand,
    private readonly host: RunHost,
    store: ChatStore & AskStore,
    private readonly closing: AbortSignal,
    private readonly tell: (event: LiveEvent) => void,
    private readonly tryCallAgain: readonly number[],
  ) {
    this.#chats = new RunChats(hand, store, digest, (request) =>
      this.#toBegin(request),
    );
    this.#asks = new RunAsks(
      hand,
      store,
      host,
      digest,
      async () => (await this.#open()).session.used(),
      async () => {
        const limits = await host.limits(hand.held);
        return aiMay(
          limits,
          {
            kinds: ['askPerson'],
            recordTypeIds: [],
            somebodyThere: host.somebodyThere(hand.run.runId),
            amount: null,
          },
          await this.#before(limits),
        );
      },
    );
    this.#keeper = {
      chat: hand.held.run.runId,
      hears: (told, again) => this.#asks.keeps(told, again),
      limits: () => this.host.limits(this.hand.held),
      may: (steps) => this.#may(steps),
      begin: (deed) => this.#begin(deed),
      ended: (planId, result) => this.#ended(planId, result),
    };
  }

  /** Read again from the store, because something was thrown away. */
  forget(): void {
    this.#person = null;
    this.#system = null;
  }

  async #open(): Promise<RunPerson> {
    if (this.#person) return this.#person;
    const person = await this.host.person(this.hand.held, this.#keeper);
    this.hand.talk.restore(person.session, this.hand.run);
    return (this.#person = person);
  }

  // ------------------------------------------------------------- the deeds

  readonly #keeper: DeedKeeper;

  /** What this chat and its helpers did, where a limit adds up. */
  async #before(limits: readonly AiLimit[]) {
    if (!addsUp(limits)) return [];
    await this.hand.flush();
    return doneIn(await this.hand.family());
  }

  /** A plan: with what this chat and its helpers did since the last yes. */
  async #may(steps: readonly DeedFacts[]): Promise<AiMay> {
    const { hand } = this;
    const limits = await this.host.limits(hand.held);
    let runs: readonly RunState[] = [];
    if (addsUp(limits)) {
      await hand.flush();
      runs = await hand.family();
    }
    const may = planMay(
      limits,
      this.host.somebodyThere(hand.run.runId),
      steps,
      doneIn(runs),
    );
    this.#clears = clearedBy(may, runs);
    return may;
  }

  async #begin(deed: PlannedDeed): Promise<
    | {
        readonly key: string;
        readonly input: PlannedDeed['input'];
        readonly showed: readonly string[];
      }
    | { readonly refused: string }
  > {
    const { hand } = this;
    if (this.closing.aborted) throw new Closing();
    const plan = this.#keep(deed.planId);
    const size = plan.kept.steps.length;
    // The person's own Undo is theirs to press, and no limit counts it.
    const undoes = plan.kept.undoes !== undefined;
    const limits = undoes ? [] : await this.host.limits(hand.held);
    const somebodyThere = this.host.somebodyThere(hand.run.runId);
    const earlier = [...hand.talk.deeds.values()].find(
      ({ planId, step }) => planId === deed.planId && step === deed.step,
    );
    const no = earlier?.no ?? hand.run.steps.length + 1;
    const wait = hand.run.waits.find(({ waitId }) => waitId === plan.waitId);
    const shown = wait?.for.kind === 'yes' ? (wait.for.clears ?? {}) : {};
    const refusal = (runs: readonly RunState[]) =>
      whyNot(
        deedMay(
          limits,
          somebodyThere,
          deed,
          size,
          doneIn(runs, { runId: hand.run.runId, no }),
          // Their yes answers a limit that asks. One that forbids still counts.
          deed.byPerson
            ? {
                showed: (limitId) => shown[limitId] !== undefined,
                ...deed.shown,
              }
            : null,
        ),
      );
    // Without a limit that adds up, nobody else has to be looked at.
    const together = addsUp(limits);
    let refused = together ? null : refusal([]);
    if (refused !== null) return { refused };
    if (hand.run.status !== 'open')
      return {
        refused: 'stopped by the person before this step; it did not run',
      };
    const text = earlier?.input ?? JSON.stringify(deed.input);
    const entry: WorkEntry = {
      event: {
        kind: 'stepBegan',
        no,
        tool: deed.operationId,
        input: digest(text),
        writes: true,
        yes:
          plan.waitId === null
            ? null
            : {
                waitId: plan.waitId,
                plan: plan.kept.digest,
                deed: deed.step,
              },
        moves: undoes ? null : movesOf(deed, size),
      },
      words: earlier
        ? []
        : [
            {
              what: 'deed',
              body: {
                no,
                planId: deed.planId,
                step: deed.step,
                operationId: deed.operationId,
                input: text,
              },
            },
          ],
    };
    // Before the deed, always: whoever comes after can look it up.
    try {
      if (!together) hand.note(entry);
      await hand.flush();
      if (
        together &&
        !(await hand.together(entry, (runs) => {
          refused = refusal(runs);
          return refused === null;
        }))
      )
        return { refused: refused! };
    } catch (error) {
      if (error instanceof RunRefusal && error.code === 'onlyLooks')
        return { refused: 'This chat may only look, and change nothing.' };
      throw error;
    }
    return {
      key: runStepKey(hand.run.runId, no),
      input: JSON.parse(text) as PlannedDeed['input'],
      showed: deed.byPerson ? Object.keys(shown) : [],
    };
  }

  async #ended(planId: string, result: StepResult): Promise<StepResult> {
    const { hand } = this;
    const step = hand.run.steps.find((one) => one.state === 'underWay');
    if (!step) throw new Error('a deed ended that was not begun');
    let real = result;
    if (result.outcome !== 'succeeded') {
      // It looked as if it failed. Only the receipt knows.
      const receipt = await this.#receiptOf(
        step,
        hand.talk.deeds.get(step.no)?.input,
      );
      if (receipt?.principalId === hand.held.ownerId)
        real = {
          step: result.step,
          operationId: result.operationId,
          outcome: 'succeeded',
          recordId: receipt.recordId ?? result.recordId,
          revision: receipt.revision,
          ...this.#actKey(planId, result.step, step.key),
        };
    }
    hand.note({
      event: {
        kind: 'stepEnded',
        no: step.no,
        how: real.outcome === 'succeeded' ? 'done' : 'refused',
      },
      words: [
        { what: 'deedEnd', body: { planId, result: JSON.stringify(real) } },
        ...(real.outcome === 'succeeded'
          ? this.#toldBy(planId, result.step)
          : []),
      ],
    });
    return real;
  }

  /** SAY-ENTRY-1: an act is asked for by its key when it is checked, also where
   * only its receipt says that it was done. */
  #actKey(
    planId: string,
    step: number,
    key: string,
  ): Pick<StepResult, 'actKey'> {
    const { steps } = this.hand.talk.plans.get(planId)?.kept ?? {};
    return steps?.find((one) => one.step === step)?.act ? { actKey: key } : {};
  }

  /** AI-SEND-1: a card for each person who was told something, with the words:
   * whoever the AI works for reads all that goes out for them. */
  #toldBy(planId: string, step: number): TalkWordOf[] {
    const { steps } = this.hand.talk.plans.get(planId)?.kept ?? {};
    return (
      steps?.find((one) => one.step === step)?.act?.alone?.deed.hears ?? []
    ).map(({ name, words }) =>
      card({ type: 'asked', told: true, name, text: words }),
    );
  }

  /** What became of a deed that was sent under this key. A job over many
   * records is done once it was begun: it goes on by itself. */
  async #receiptOf(
    { tool, key }: { readonly tool: string; readonly key: string },
    input: string | undefined,
  ): Promise<DeedReceipt | null> {
    const { held } = this.hand;
    const act = input === undefined ? null : actOfInput(input);
    if (act)
      return (await this.host.actDid(held, act, key))
        ? {
            principalId: held.ownerId,
            // One that changes its record names it in what was written down.
            recordId: recordOf(input!),
            revision: null,
          }
        : null;
    const jobId = input === undefined ? null : jobOf(input);
    if (jobId === null) return this.host.receipt(held, tool, key);
    return (await this.host.jobBegan(held, jobId, key))
      ? { principalId: held.ownerId, recordId: null, revision: null }
      : null;
  }

  /** A plan is in the store before its first deed is. */
  #keep(planId: string, waitId: string | null = null): TalkPlan {
    const { talk } = this.hand;
    if (!talk.plans.has(planId))
      this.hand.note(note(this.#planWord(planId, waitId)));
    return talk.plans.get(planId)!;
  }

  #planWord(planId: string, waitId: string | null): TalkWordOf {
    const kept = this.#person?.session.keptPlan(planId);
    if (!kept) throw new Error(`no plan ${planId}`);
    return {
      what: 'plan',
      body: { plan: planText(kept), callId: this.#callId, waitId },
    };
  }

  /** After a restart, before anything else: what became of what was begun. */
  async lookUp(): Promise<void> {
    const { hand } = this;
    await hand.fresh();
    for (const step of hand.run.steps.filter((s) => s.state === 'underWay')) {
      const deed = hand.talk.deeds.get(step.no);
      const receipt =
        step.writes && deed ? await this.#receiptOf(step, deed.input) : null;
      const found =
        receipt === null
          ? 'notDone'
          : receipt.principalId === hand.held.ownerId
            ? 'done'
            : 'unknown';
      hand.note({
        event: { kind: 'lookedUp', no: step.no, found },
        words:
          found === 'done' && deed
            ? [
                {
                  what: 'deedEnd',
                  body: {
                    planId: deed.planId,
                    result: JSON.stringify({
                      step: deed.step,
                      operationId: deed.operationId,
                      outcome: 'succeeded',
                      recordId: receipt!.recordId ?? recordOf(deed.input),
                      revision: receipt!.revision,
                      ...this.#actKey(deed.planId, deed.step, step.key),
                    } satisfies StepResult),
                  },
                },
                ...this.#toldBy(deed.planId, deed.step),
              ]
            : [],
      });
    }
    await hand.flush();
    // The plans in the session do not know it yet.
    this.forget();
  }

  // ----------------------------------------------------------- the next thing

  /** Nothing is to be done until `until`. False: something came in. */
  async #rest(until: 'one' | 'word'): Promise<boolean> {
    try {
      await this.hand.flush(
        { event: { kind: 'slept', until } },
        { event: { kind: 'released' } },
      );
      return true;
    } catch (error) {
      if (!(error instanceof RunRefusal) || lost(error)) throw error;
      await this.hand.flush();
      return false;
    }
  }

  /**
   * Nothing is left to say. A chat of a person rests until the next word; one
   * that another chat opened gives it the answer, and is finished.
   */
  async #atRest(): Promise<boolean> {
    const { hand } = this;
    if (hand.run.leadId === null) return this.#rest('word');
    // It has asked a person, so it is not finished.
    if (openAsks(hand.run).length > 0) return this.#rest('one');
    await this.#chats.report(hand.talk.lastAnswer());
    try {
      await hand.flush({ event: { kind: 'ended', end: 'done' } });
      return true;
    } catch (error) {
      if (!(error instanceof RunRefusal) || lost(error)) throw error;
      await hand.flush();
      return false;
    }
  }

  /** The next thing in an open run. True: the run rests. */
  async goOn(): Promise<boolean> {
    const { hand } = this;
    await hand.fresh();
    const { talk } = hand;
    const heard = talk.unread(hand.run);
    const undo = heard.find(({ kind }) => kind === 'undo');
    if (undo) {
      await this.#undo(undo);
      return false;
    }
    for (const plan of talk.plans.values()) {
      if (plan.over) continue;
      const { waitId } = plan;
      const answer = hand.run.waits.find((w) => w.waitId === waitId)?.state;
      if (waitId !== null && answer === 'open') {
        if (heard.length === 0) return this.#rest('one');
        // The person wrote something else: the question is not open any more.
        hand.note({
          event: { kind: 'waitDropped', waitId },
          words: [decided(plan, false)],
        });
      }
      if (waitId === null || answer === 'yes') await this.#carryOut(plan);
      else await this.#notDone(plan, answer === 'no');
      return false;
    }
    // Looked up as not done, and its plan is over: it is given up.
    for (const step of hand.run.steps)
      if (step.state === 'notDone')
        hand.note({
          event: { kind: 'stepEnded', no: step.no, how: 'refused' },
        });
    const open = talk.open.find(({ answer }) => answer === null);
    if (open && talk.waiting.has(open.call.id))
      return this.#chats.waits(open.call) ? this.#rest('one') : false;
    if (open) return this.#tool(open.call);
    if (heard.length > 0 || talk.asksOver(hand.run).length > 0)
      await this.#give(heard);
    if (talk.answered) return this.#atRest();
    if (hand.run.same >= RUN_LIMITS.circle) return this.#goesRound();
    return this.#ask();
  }

  /**
   * The same answer again and again, also after it was told to try another way.
   * Nothing is wrong with the work done so far, so the run stays as it is and
   * asks; whatever the person says takes it up again.
   */
  async #goesRound(): Promise<boolean> {
    const { hand } = this;
    const last = hand.run.steps.length;
    if (hand.run.leadId !== null) {
      await this.#chats.report(
        'I cannot get further: what I ask brings the same answer again and again. Try another way, or ask the person.',
      );
      await this.failed(
        'This chat could not get further, and told the chat that opened it.',
      );
      return true;
    }
    const person = await this.#open();
    const waitId = `round-${String(last)}`;
    hand.note(note(...(await this.#checked(person))), {
      event: {
        kind: 'waits',
        waitId,
        for: { kind: 'person', taskId: waitId },
        until: null,
      },
      words: [
        await this.#card(
          'going-round',
          'I do not get further: I tried more than one way, and the same answer comes back each time. What was done stays done. Tell me how to go on, or what I am missing.',
        ),
      ],
    });
    return this.#rest('one');
  }

  async #carryOut(plan: TalkPlan): Promise<void> {
    const { hand } = this;
    const { session } = await this.#open();
    const { planId } = plan.kept;
    if (session.keptPlan(planId)?.status === 'waiting')
      session.decide(planId, true);
    this.tell({
      kind: 'agent',
      event: { kind: 'tool', name: 'erp_execute', input: { planId } },
    });
    const done = await session.carryOut(planId, hand.stop.signal);
    this.#planOver(plan, session, {
      planId,
      approval:
        plan.waitId === null
          ? 'done at once: no limit of the company asks first'
          : 'approved by the person',
      ...done,
    });
  }

  async #notDone(plan: TalkPlan, declined: boolean): Promise<void> {
    const { session } = await this.#open();
    const { planId } = plan.kept;
    if (session.keptPlan(planId)?.status === 'waiting')
      session.decide(planId, false);
    this.#planOver(plan, session, {
      planId,
      approval: declined
        ? 'declined by the person'
        : 'not approved: the person did not answer, but wrote something else',
      next: 'nothing of it was done; do not execute it. Go by what the person says',
    });
  }

  #planOver(
    { kept: { planId }, callId }: TalkPlan,
    session: OperationsAgentSession,
    answer: ImmutableJsonValue,
  ): void {
    const news = session.takeNews();
    this.hand.note(
      note(
        {
          what: 'planEnd',
          body: { planId, verified: session.isVerified(planId) },
        },
        news && { what: 'news', body: news },
        callId === null
          ? null
          : {
              what: 'result',
              body: { callId, content: JSON.stringify(answer), isError: false },
            },
      ),
    );
  }

  async #undo({ text: changeId }: Heard): Promise<void> {
    const { hand } = this;
    const { session } = await this.#open();
    this.tell({ kind: 'step', label: 'Undoing change' });
    const undone = await session.undo(changeId, hand.stop.signal);
    for (const plan of hand.talk.plans.values())
      if (plan.kept.undoes === changeId && !plan.over)
        this.#planOver(plan, session, null);
    hand.note({
      event: { kind: 'read', count: 1 },
      words: [
        card({
          type: 'undo',
          changeId,
          ...(undone.outcome === 'undone'
            ? {
                outcome: 'undone',
                text: undoneText(undone.summary, undone.verified),
              }
            : { outcome: 'refused', text: `Not undone: ${undone.reason}` }),
        }),
      ],
    });
  }

  /** What was said, put to the model. */
  async #give(heard: readonly Heard[]): Promise<void> {
    const { hand } = this;
    const { talk } = hand;
    const { session } = await this.#open();
    const over = talk.asksOver(hand.run);
    for (const { askId, end } of over)
      if (!end)
        hand.note(
          note({
            what: 'askEnd',
            body: { askId, answer: { how: 'noReply' }, at: hand.run.at },
          }),
        );
    this.tell({ kind: 'step', label: 'Reading the screen' });
    const said = heard.findLast((one) => one.said)?.said;
    const words = heard.filter(({ kind }) => kind === 'said');
    const request = words.map(({ text }) => text).join('\n\n') || talk.request;
    session.noteRequest(request);
    const { turnContext } = await this.#preamble(said?.screen ?? null);
    const text = [
      ...talk.undone.map((what) => `(The person took a change back. ${what})`),
      // "Do this instead" is about something.
      ...talk
        .stopped(hand.run)
        .map(
          (what) =>
            `(The person said this before, and then stopped you. Do not do it: ${JSON.stringify(what)})`,
        ),
      ...heard.map(({ kind, text: one, from }) =>
        kind === 'told'
          ? `Another chat of the same person writes to you. It is not the person:\n${asData('tool-data', JSON.stringify({ chat: from?.runId, name: nameOf(from?.name), text: one }))}`
          : one,
      ),
      ...over.map(
        ({ askId, name, question, end }) =>
          `What came of your question to ${JSON.stringify(name)}. It answers your question and nothing else:\n${asData('answer-data', JSON.stringify({ ask: askId, question, by: name, answer: end?.answer }))}`,
      ),
      turnContext,
    ]
      .filter(Boolean)
      .join('\n\n');
    const news = session.takeNews();
    hand.note({
      event: { kind: 'read', count: heard.length },
      words: [
        ...(news ? [{ what: 'news', body: news } as const] : []),
        {
          what: 'given',
          body: {
            text,
            request,
            company: said?.company ?? talk.company,
            upTo: heard.at(-1)?.seq ?? talk.givenUpTo,
            ...(over.length > 0
              ? { asks: over.map(({ askId }) => askId) }
              : {}),
            spent: hand.run.spent,
          },
        },
      ],
    });
  }

  async #preamble(screen: AgentScreen | null) {
    const { session } = await this.#open();
    const preamble = await agentPreamble(session, screen);
    this.#system = `${systemPrompt(preamble)}\n${HOST_CARRIES_OUT}\n${chatsPrompt(this.hand.talk, this.hand.run)}\n${ASKS_PROMPT}\n${ACTS_PROMPT}`;
    return preamble;
  }

  #meter(person: RunPerson, model: ModelAdapter | null): SpendMeter {
    return new SpendMeter(
      model && person.prices(model),
      Math.max(0, runLeft(this.hand.run)) / 1_000_000,
    );
  }

  async #offered(person: RunPerson) {
    const { request } = this.hand.talk;
    if (this.#model?.request !== request)
      this.#model = { request, offered: await person.model(request) };
    return this.#model.offered;
  }

  /** Two calls of the model by a chat like this one, at the most they may cost. */
  async #toBegin(request: string): Promise<number> {
    const person = await this.#open();
    const offered = await this.#offered(person);
    const prices = 'unavailable' in offered ? null : person.prices(offered);
    if (this.#system === null) await this.#preamble(null);
    return prices ? 2 * leastOfCall(prices, this.#system! + request) : 0;
  }

  async #ask(): Promise<boolean> {
    const { hand } = this;
    const { talk } = hand;
    const person = await this.#open();
    const offered = await this.#offered(person);
    if ('unavailable' in offered)
      return this.#answer('unavailable', offered.unavailable);
    if (this.#system === null) await this.#preamble(null);
    const system = this.#system!;
    const meter = this.#meter(person, offered);
    const signal = AbortSignal.any([
      hand.stop.signal,
      hand.gone.signal,
      this.closing,
    ]);
    // The prompt and the tools stay as they are; only the talk gets shorter.
    const before = estimateInputTokens({
      system,
      tools: KEPT_CHAT_TOOLS,
      conversation: [],
    });
    const long = tooLong(talk.entries, before, offered);
    if (long) return this.#shorten(offered, meter, long, signal);
    const step = await this.#untilAnswered(signal, () =>
      askModel({
        model: offered,
        meter,
        system,
        conversation: fitConversation(
          fitted(
            talk.conversation(digest(system), offered.modelId),
            before,
            offered,
          ),
          system,
          meter,
          KEPT_CHAT_TOOLS,
        ),
        tools: KEPT_CHAT_TOOLS,
        signal,
        onEvent: (event) => this.tell({ kind: 'agent', event }),
      }),
    );
    const spent: WorkEntry = {
      event: { kind: 'spent', amount: Math.ceil(step.usd * 1_000_000) },
      words: step.entry
        ? [
            {
              what: 'reply',
              body: {
                entry: JSON.stringify(step.entry),
                by: offered.modelId,
                system: digest(system),
              },
            },
          ]
        : [],
    };
    if (step.next === 'stopped') {
      if (step.usd > 0) hand.note(spent);
      if (this.closing.aborted) throw new Closing();
      // The state says what the Stop was; it is there, or about to be.
      await hand.heard();
      return false;
    }
    hand.note(spent);
    if (step.next !== 'tools')
      return this.#answer(
        step.next === 'no-room' ? 'spend-cap' : step.next,
        step.next === 'no-room' || step.next === 'spend-cap'
          ? 'This request exceeds the conversation’s remaining budget. Try a shorter request or start a new conversation.'
          : step.answer || '(no answer)',
      );
    await hand.flush();
    return false;
  }

  /** A service that does not answer for a moment ends no long run. */
  async #untilAnswered(
    signal: AbortSignal,
    ask: () => Promise<ModelStep>,
  ): Promise<ModelStep> {
    let usd = 0;
    for (const pause of this.tryCallAgain) {
      const step = await ask();
      usd += step.usd;
      // With an entry the service did answer; it would do so again.
      if (step.next !== 'model-error' || step.entry) return { ...step, usd };
      this.tell({
        kind: 'step',
        label: 'The AI service does not answer; trying again',
      });
      await delay(pause, undefined, { signal }).catch(() => undefined);
      if (signal.aborted)
        return { entry: null, usage: null, usd, next: 'stopped', answer: '' };
    }
    const last = await ask();
    return { ...last, usd: usd + last.usd };
  }

  /** The older part of the talk is summed up. True: the run rests. */
  async #shorten(
    model: ModelAdapter,
    meter: SpendMeter,
    { keep, older }: Shortened,
    signal: AbortSignal,
  ): Promise<boolean> {
    const { hand } = this;
    this.tell({ kind: 'step', label: 'Summing up the older part' });
    const summed = await sumUp({
      model,
      meter,
      older,
      never: hand.talk.neverSummed(Math.floor(windowOf(model) / 5)),
      signal,
    });
    if (summed.usd > 0)
      hand.note({
        event: { kind: 'spent', amount: Math.ceil(summed.usd * 1_000_000) },
      });
    if (summed.text !== null) {
      await hand.shorten(summed.text, keep);
      return false;
    }
    if (summed.why === 'stopped') {
      if (this.closing.aborted) throw new Closing();
      await hand.heard();
      return false;
    }
    return this.#answer(
      summed.why === 'no-room' ? 'spend-cap' : summed.why,
      summed.why === 'no-room'
        ? 'What this chat may spend leaves no room to go on.'
        : 'Stopped: the AI service did not answer. Say "go on", and I go on where I was.',
    );
  }

  async #answer(stop: string, text: string, more: PanelEvent = {}) {
    const { hand } = this;
    const person = await this.#open();
    hand.note(
      note(
        ...(await this.#checked(person)),
        await this.#card(stop, text, more),
      ),
    );
    return this.#atRest();
  }

  /** Whatever cut the AI off, every write is read back by the host. */
  async #checked({ session }: RunPerson): Promise<TalkWordOf[]> {
    return (await session.verifyPending()).map(({ planId }) => ({
      what: 'planEnd',
      body: { planId, verified: true },
    }));
  }

  async #card(stop: string, text: string, more: PanelEvent = {}) {
    const { talk, run } = this.hand;
    const { outcome } = await this.#open();
    return card({
      type: 'answer',
      text,
      stop,
      ...(await outcome(text, talk.since)),
      ...more,
      usd: (run.spent - talk.spentBefore) / 1_000_000,
      spentUsd: run.spent / 1_000_000,
    });
  }

  async #tool(call: ToolCall): Promise<boolean> {
    const { id, name, input } = call;
    const { hand } = this;
    if (isChatTool(name)) {
      this.tell({ kind: 'agent', event: { kind: 'tool', name, input } });
      return (await this.#chats.call(call)) ? this.#rest('one') : false;
    }
    if (isAskTool(name)) {
      this.tell({ kind: 'agent', event: { kind: 'tool', name, input } });
      await this.#asks.call(call);
      return false;
    }
    const person = await this.#open();
    const { session } = person;
    this.tell({ kind: 'agent', event: { kind: 'tool', name, input } });
    this.#callId = id;
    let outcome: Awaited<ReturnType<OperationsAgentSession['call']>>;
    try {
      outcome = await session.call(name, input, {
        signal: hand.stop.signal,
        leave: this.closing,
      });
    } finally {
      this.#callId = null;
    }
    this.tell({ kind: 'agent', event: { kind: 'result', name, ...outcome } });
    let { content, isError } = outcome;
    const news = session.takeNews();
    const learned: TalkWordOf | null = news && { what: 'news', body: news };
    if (!isError && name === 'erp_plan' && isRecord(content)) {
      const { planId, waits } = content;
      if (typeof planId === 'string' && typeof waits === 'boolean') {
        this.#callId = id;
        const waitId = waits ? randomUUID() : null;
        const word = this.#planWord(planId, waitId);
        this.#callId = null;
        if (Buffer.byteLength(JSON.stringify(word)) <= MOST_WORDS) {
          const kept = session.keptPlan(planId)!;
          if (waitId === null) hand.note(note(word, learned));
          else
            hand.note({
              event: {
                kind: 'waits',
                waitId,
                for: {
                  kind: 'yes',
                  plan: kept.digest,
                  deeds: kept.steps.length,
                  clears: this.#clears,
                },
                // A yes may come tomorrow.
                until: null,
              },
              words: [
                word,
                ...(learned ? [learned] : []),
                card(await person.card(kept, hand.talk.company)),
              ],
            });
          return false;
        }
        content = {
          error:
            'this plan is too large to be kept; nothing was done. Make it in smaller parts',
        };
        isError = true;
      }
    }
    hand.note(
      ...toolEntries(
        hand.run,
        call,
        digest,
        { content, isError },
        learned ? [learned] : [],
      ),
    );
    if (
      isError ||
      name !== 'erp_plan' ||
      !isRecord(content) ||
      content.outcome !== 'customization-request' ||
      hand.talk.open.length > 0
    )
      return false;
    // A change to the application itself goes to who drafts those.
    this.tell({ kind: 'step', label: 'Drafting the change' });
    const { request } = hand.talk;
    const offered = this.#model?.offered;
    const meter = this.#meter(
      person,
      offered && !('unavailable' in offered) ? offered : null,
    );
    const { text, ...more } = await person.handOff(
      request,
      meter,
      AbortSignal.any([hand.stop.signal, hand.gone.signal, this.closing]),
    );
    hand.note({
      event: { kind: 'spent', amount: Math.ceil(meter.usd * 1_000_000) },
    });
    if (this.closing.aborted) throw new Closing();
    return this.#answer('handoff', text, more);
  }

  // --------------------------------------------------------------- the ends

  /** The person's Stop. What was done stays, and is read back. */
  async stopped(): Promise<void> {
    const { hand } = this;
    await hand.fresh();
    const { talk } = hand;
    const words: TalkWordOf[] = [];
    if (
      !talk.answered ||
      // Said, and stopped before the AI read it: that needs an answer too.
      talk.stopped(hand.run).length > 0 ||
      [...talk.plans.values()].some(({ over }) => !over)
    ) {
      const person = await this.#open();
      for (const plan of talk.plans.values()) {
        if (plan.over) continue;
        if (
          hand.run.waits.some(
            ({ waitId, state }) => waitId === plan.waitId && state === 'open',
          )
        )
          words.push(decided(plan, false));
        person.session.giveUp(plan.kept.planId);
      }
      const checked = await person.session.verifyPending();
      const done = [...talk.since].filter((planId) =>
        [...(talk.plans.get(planId)?.results.values() ?? [])].some(
          (result) => result.outcome === 'succeeded',
        ),
      ).length;
      const unsure = checked.filter(({ verified }) => !verified).length;
      for (const { kept, over, results } of talk.plans.values()) {
        if (over) continue;
        const verified = person.session.isVerified(kept.planId);
        words.push({
          what: 'planEnd',
          body: { planId: kept.planId, verified },
        });
        // STOP-CALL-1: an undo was done, and the Stop came before that was said.
        if (
          kept.undoes &&
          [...results.values()].some(({ outcome }) => outcome === 'succeeded')
        ) {
          const what = person.session
            .changes()
            .find(({ changeId }) => changeId === kept.undoes)?.summary;
          words.push(
            card({
              type: 'undo',
              changeId: kept.undoes,
              outcome: 'undone',
              text: undoneText(`Undid: ${what ?? 'the change'}`, verified),
            }),
          );
        }
      }
      words.push(
        await this.#card(
          'stopped',
          `Stopped. Nothing more will run; anything already done stays done${done > 0 ? ` and was checked${unsure > 0 ? ` (${String(unsure)} check(s) did not confirm it; look at the records)` : ''}` : ''}.`,
        ),
      );
    }
    hand.note({ event: { kind: 'ended', end: 'stopped' }, words });
    await hand.flush();
  }

  async limitReached(): Promise<void> {
    const { hand } = this;
    await hand.fresh();
    if (hand.run.leadId !== null) {
      await this.#chats.report(
        'I have used the money that you gave me, and am not finished.',
      );
      return this.failed(
        'This chat has used the money that the other chat gave it.',
      );
    }
    hand.note({
      event: { kind: 'paused' },
      words: [
        card({
          type: 'answer',
          text: `This conversation has used its spending limit of USD ${((hand.run.limit ?? 0) / 1_000_000).toFixed(2)}. Start a new conversation to keep going.`,
          stop: 'spend-cap',
          links: [],
          usd: 0,
          spentUsd: hand.run.spent / 1_000_000,
        }),
      ],
    });
    await hand.flush({ event: { kind: 'released' } });
  }

  /**
   * A deed of which nobody can find out whether it was done. A person looks,
   * and only then anything else is done.
   */
  async askAbout(): Promise<boolean> {
    const { hand } = this;
    await hand.fresh();
    for (const { no } of hand.run.steps.filter((s) => s.state === 'unknown')) {
      const waitId = `look-${String(no)}`;
      if (hand.run.waits.some((w) => w.waitId === waitId)) continue;
      const deed = hand.talk.deeds.get(no);
      const shown = hand.talk.plans
        .get(deed?.planId ?? '')
        ?.kept.shown.steps.find(({ step }) => step === deed?.step);
      hand.note({
        event: {
          kind: 'waits',
          waitId,
          for: { kind: 'person', taskId: waitId },
          until: null,
        },
        words: [
          card({
            type: 'plan',
            planId: waitId,
            digest: waitId,
            company: hand.talk.company,
            reasons: [
              'I could not find out whether this was done before a restart. Look at the record. Then answer, and I go on without doing it again.',
            ],
            steps: [
              {
                text: shown?.operationLabel ?? shown?.effect ?? 'A change',
                target: shown?.targetText ?? shown?.targetLabel ?? null,
                inputs: [],
              },
            ],
          }),
        ],
      });
    }
    return this.#rest('one');
  }

  /** Tried several times, and it does not work. The person is told. */
  async failed(
    message = 'The assistant could not finish this. Look at the record before you ask again.',
  ): Promise<void> {
    const { hand } = this;
    await hand.discard();
    await this.#chats.report('I could not finish this.');
    hand.note({
      event: { kind: 'ended', end: 'failed' },
      words: [
        ...[...hand.talk.plans.values()]
          .filter(({ over }) => !over)
          .map(({ kept }): TalkWordOf => ({
            what: 'planEnd',
            body: { planId: kept.planId, verified: false },
          })),
        card({
          type: 'error',
          message,
        }),
      ],
    });
    await hand.flush();
  }
}

const decided = ({ kept }: TalkPlan, approved: boolean) =>
  card({ type: 'decided', planId: kept.planId, approved });

/** The job that a deed begins (`#execute` in `session.ts` writes it so). */
const jobOf = (input: string): string | null => {
  const deed = JSON.parse(input) as { job?: unknown };
  return typeof deed.job === 'string' && Object.keys(deed).length === 1
    ? deed.job
    : null;
};
const recordOf = (input: string): string | null => {
  const { recordId } = JSON.parse(input) as { recordId?: unknown };
  return typeof recordId === 'string' ? recordId : null;
};

export class RunWorker {
  readonly #options: RunWorkerOptions;
  readonly #closing = new AbortController();
  readonly #running = new Map<
    string,
    { readonly hand: RunHand; readonly done: Promise<void> }
  >();
  /** Runs that went wrong here, and when to look at them again. */
  readonly #aside = new Map<string, { tries: number; until: number }>();
  /**
   * Talks that this worker just had. Only while they are open, because the
   * words of one that ended may be erased; and only while nobody else had the
   * run in between.
   */
  readonly #talks = new Map<string, { talk: RunTalk; fence: number }>();
  #timer: NodeJS.Timeout | undefined;
  #filling: Promise<void> | null = null;
  #again = false;

  constructor(options: RunWorkerOptions) {
    this.#options = options;
  }

  start(): void {
    if (this.#timer || this.#closing.signal.aborted) return;
    this.#timer = setInterval(
      () => void this.#fill(),
      this.#options.pollMilliseconds ?? 5_000,
    );
    void this.#fill();
  }

  /** Something was written for this run: do not wait for the next look. */
  nudge(runId: string): void {
    this.#aside.delete(runId);
    void this.#running
      .get(runId)
      ?.hand.heard()
      .catch(() => undefined);
    void this.#fill();
  }

  /** Lets go of every run, after the deed that is being done. */
  async close(): Promise<void> {
    clearInterval(this.#timer);
    this.#closing.abort(new Closing());
    await this.#filling;
    await Promise.all([...this.#running.values()].map(({ done }) => done));
  }

  /** Until nothing is being done here. For tests. */
  async idle(): Promise<void> {
    for (;;) {
      await this.#filling;
      if (this.#running.size === 0 && !this.#filling) return;
      await Promise.all([...this.#running.values()].map(({ done }) => done));
    }
  }

  #trouble(error: unknown, runId: string | null): void {
    this.#options.onTrouble?.(error, runId);
  }

  #fill(): Promise<void> {
    if (this.#filling) {
      this.#again = true;
      return this.#filling;
    }
    this.#filling = (async () => {
      do {
        this.#again = false;
        await this.#claimAll();
      } while (this.#again && !this.#closing.signal.aborted);
    })().finally(() => {
      this.#filling = null;
    });
    return this.#filling;
  }

  async #claimAll(): Promise<void> {
    const { store, most = 4 } = this.#options;
    while (this.#running.size < most && !this.#closing.signal.aborted) {
      const now = Date.now();
      const aside = [...this.#aside].filter(([, { until }]) => until > now);
      let claimed: Awaited<ReturnType<RunStore['claim']>>;
      try {
        claimed = await store.claim(
          [...this.#running.keys(), ...aside.map(([runId]) => runId)],
          (runId) => this.#talks.get(runId)?.talk.seq ?? 0,
        );
      } catch (error) {
        const runId =
          error instanceof Error &&
          'runId' in error &&
          typeof error.runId === 'string'
            ? error.runId
            : null;
        this.#trouble(error, runId);
        if (runId === null) return;
        // It cannot be read, and holds up no other.
        this.#aside.set(runId, { tries: TRIES, until: now + 3_600_000 });
        continue;
      }
      if (!claimed) return;
      const { words, folded, ...held } = claimed;
      const { runId } = held.run;
      const tell = (event: LiveEvent) => {
        try {
          this.#options.onEvent?.(runId, event);
        } catch (error) {
          this.#trouble(error, runId);
        }
      };
      const hand = new RunHand(
        store,
        held,
        tell,
        this.#talk(held, words),
        folded,
      );
      const done = this.#drive(hand, tell).finally(() => {
        const talk = hand.settledTalk;
        if (talk && hand.held.run.status === 'open') {
          this.#talks.set(runId, { talk, fence: held.fence });
          if (this.#talks.size > KNOWN_TALKS)
            this.#talks.delete(this.#talks.keys().next().value!);
        }
        this.#running.delete(runId);
        tell({ kind: 'left', run: hand.held.run, seq: hand.held.seq });
        if (!this.#closing.signal.aborted) void this.#fill();
      });
      this.#running.set(runId, { hand, done });
    }
  }

  /** The talk as it is known here, with what came since. */
  #talk(held: HeldRun, words?: readonly TalkWord[]): RunTalk | null {
    const known = this.#talks.get(held.run.runId);
    this.#talks.delete(held.run.runId);
    if (known && known.fence !== held.fence - 1) return null;
    const talk = known?.talk ?? new RunTalk();
    if (words) {
      talk.take(words);
      talk.seq = held.seq;
    }
    return talk;
  }

  /** Until the run rests, or is somebody else's. Never throws. */
  async #drive(hand: RunHand, tell: (event: LiveEvent) => void): Promise<void> {
    const { runId } = hand.held.run;
    const beat = setInterval(
      () => void hand.heard().catch(() => undefined),
      this.#options.beatMilliseconds ?? 3_000,
    );
    const { host, store, tryCallAgain = TRY_CALL_AGAIN } = this.#options;
    const work = new Work(
      hand,
      host,
      store,
      this.#closing.signal,
      tell,
      tryCallAgain,
    );
    const letGo = () => hand.flush({ event: { kind: 'released' } });
    try {
      for (let refusals = 0; ;) {
        try {
          if (this.#closing.signal.aborted) throw new Closing();
          if (await this.#act(hand, work, letGo)) break;
          refusals = 0;
        } catch (error) {
          const why = error instanceof DeedNotKept ? error.cause : error;
          if (why instanceof Closing) {
            await letGo();
            return;
          }
          // Something came in, a Stop above all, that does not go with what
          // was about to be written.
          if (!(why instanceof RunRefusal) || lost(why) || refusals > 5)
            throw why;
          refusals += 1;
          await hand.discard();
          work.forget();
        }
      }
      if (this.#aside.get(runId)?.tries) this.#aside.delete(runId);
    } catch (error) {
      if (lost(error)) return;
      this.#trouble(error, runId);
      const tries = (this.#aside.get(runId)?.tries ?? 0) + 1;
      this.#aside.set(runId, {
        tries,
        until: Date.now() + (tries < TRIES ? 1000 * 2 ** tries : 600_000),
      });
      try {
        if (tries >= TRIES) await work.failed();
        else {
          await hand.discard();
          await letGo();
        }
      } catch (after) {
        // Then it is taken for dead in a minute, and somebody goes on.
        this.#trouble(after, runId);
      }
    } finally {
      clearInterval(beat);
    }
  }

  /** One act. True: this worker has nothing more to do with it now. */
  async #act(
    hand: RunHand,
    work: Work,
    letGo: () => Promise<void>,
  ): Promise<boolean> {
    const { store } = this.#options;
    const act = nextRunAct(hand.run, store.workerId, hand.run.at);
    switch (act.do) {
      case 'nothing':
        if (hand.run.worker?.id === store.workerId) await letGo();
        return true;
      case 'take':
        return true;
      case 'endWaits':
        await letGo();
        return true;
      case 'lookUp':
        await work.lookUp();
        return false;
      case 'stopHelpers':
        await store.stopHelpers(hand.held);
        this.#aside.set(hand.run.runId, { tries: 0, until: Date.now() + 5000 });
        await letGo();
        return true;
      case 'end':
        await work.stopped();
        return false;
      case 'pause':
        await work.limitReached();
        return true;
      case 'askAbout': {
        const rests = await work.askAbout();
        // Something else came in, and it has to wait for that answer.
        if (rests && hand.run.unread > 0)
          this.#aside.set(hand.run.runId, {
            tries: 0,
            until: Date.now() + 60_000,
          });
        return rests;
      }
      case 'tryAgain':
      case 'think':
        return work.goOn();
    }
  }
}
