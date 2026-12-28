/**
 * AI-BASE-1: what was said and done in a run, read back from its words.
 *
 * The events of a run (`run-state.ts`) say what may come next; its words say
 * what it was about. This puts them together again: the conversation as the
 * model saw it, the tools it asked for that have no answer yet, the plans and
 * how far they are, and what the person sees. Every time a run is taken up it
 * is read like this, so a restart is nothing special.
 *
 * Exact things (a plan, an input, a reply) are kept as text: the database
 * changes the order inside an object, and a fingerprint would not fit then.
 */
import type { ConversationEntry, ToolCall } from './model.js';
import type { RunState } from './run-state.js';
import type {
  AgentScreen,
  KeptPlan,
  OperationsAgentSession,
  SessionNews,
  StepResult,
} from './session.js';
import { withoutReasoning, type SaidEntry } from './turn.js';

/** What the page shows: a card, an answer, a step. */
export type PanelEvent = Readonly<Record<string, unknown>>;

export interface TalkWord {
  readonly seq: number;
  readonly what: string;
  readonly body: unknown;
  readonly fromRunId?: string | null;
}

/** The kinds of words a run keeps, and what is in each. */
export interface TalkWords {
  /** By the person. */
  readonly said: {
    readonly text: string;
    readonly screen: AgentScreen | null;
    /** The name of the company, for the cards. */
    readonly company: string;
  };
  readonly undo: { readonly changeId: string };
  /** Shown as it is, and never given to the model. */
  readonly card: PanelEvent;
  /** By the worker: what the model was given for what was heard up to `upTo`. */
  readonly given: {
    readonly text: string;
    readonly request: string;
    readonly company: string;
    readonly upTo: number;
    /** Spent in this run before it, in millionths of a dollar. */
    readonly spent: number;
  };
  readonly reply: {
    /** A `SaidEntry`. */
    readonly entry: string;
    readonly by: string;
    /** Fingerprint of the system prompt that it was said under. */
    readonly system: string;
  };
  readonly result: {
    readonly callId: string;
    readonly content: string;
    readonly isError: boolean;
  };
  readonly plan: {
    /** `planText` of a `KeptPlan`. */
    readonly plan: string;
    readonly callId: string | null;
    readonly waitId: string | null;
  };
  readonly deed: {
    readonly no: number;
    readonly planId: string;
    readonly step: number;
    readonly operationId: string;
    readonly input: string;
  };
  /** A `StepResult`. */
  readonly deedEnd: { readonly planId: string; readonly result: string };
  readonly planEnd: { readonly planId: string; readonly verified: boolean };
  readonly news: SessionNews;
  /** What the chat is called; the newest one counts. */
  readonly title: string;
  /** By the worker: written to another chat, which reads these same words. */
  readonly told: {
    readonly text: string;
    /** What the sender was called then, and what the other was called. */
    readonly from: string;
    readonly to: string;
    readonly toRunId: string;
    /** `opened`: the first words to a chat it opened. `answer`: of such a chat. */
    readonly as?: 'opened' | 'answer';
    /** With `opened`: the name of the company, for the cards. */
    readonly company?: string;
  };
  /** A tool call that is answered when a wait for another chat is over. */
  readonly waiting: {
    readonly callId: string;
    readonly waitId: string;
    readonly runId: string;
    readonly name: string;
  };
}
export type TalkWordOf<K extends keyof TalkWords = keyof TalkWords> = {
  [W in K]: { readonly what: W; readonly body: TalkWords[W] };
}[K];

/** Something said to the run that it has not read yet. One for each event. */
export interface Heard {
  readonly seq: number;
  readonly kind: 'said' | 'told' | 'undo';
  readonly text: string;
  readonly said: TalkWords['said'] | null;
  /** The other chat, for `told`. */
  readonly from: { readonly runId: string; readonly name: string } | null;
}

export interface TalkPlan {
  readonly kept: KeptPlan;
  readonly callId: string | null;
  /** The yes it waits for; `null` when nothing asked for one. */
  readonly waitId: string | null;
  readonly results: Map<number, StepResult>;
  over: boolean;
  verified: boolean;
}

export interface OpenCall {
  readonly call: ToolCall;
  answer: { readonly content: string; readonly isError: boolean } | null;
}

/**
 * A plan as text. Its steps often use the same operation, whose definition is
 * long: each is written once.
 */
export function planText(kept: KeptPlan): string {
  const operations = Object.fromEntries(
    kept.steps.map(({ operation }) => [operation.operationId, operation]),
  );
  return JSON.stringify({
    operations,
    ...kept,
    steps: kept.steps.map((step) => ({
      ...step,
      operation: step.operation.operationId,
    })),
  });
}
function planOfText(text: string): KeptPlan {
  const { operations, steps, ...rest } = JSON.parse(text) as Omit<
    KeptPlan,
    'steps'
  > & {
    readonly operations: Record<string, KeptPlan['steps'][0]['operation']>;
    readonly steps: readonly (Omit<KeptPlan['steps'][0], 'operation'> & {
      readonly operation: string;
    })[];
  };
  return {
    ...rest,
    steps: steps.map((step) => ({
      ...step,
      operation: operations[step.operation]!,
    })),
  };
}

const NOT_DONE = JSON.stringify({ error: 'stopped by the person' });

/** Reads into `talk` what it does not have yet, whole events only. */
export async function takeNewWords(
  talk: RunTalk,
  read: (after: number, most: number) => Promise<readonly TalkWord[]>,
): Promise<void> {
  for (;;) {
    const words = await read(talk.seq, 1000);
    const full = words.length === 1000;
    const last = words.at(-1)?.seq ?? 0;
    // A full page may end in the middle of an event: that one again.
    const whole = full ? words.filter(({ seq }) => seq < last) : words;
    if (full && whole.length === 0)
      throw new Error('an event of a run has too many words');
    talk.take(whole);
    if (!full) return;
  }
}

export class RunTalk {
  readonly #entries: ConversationEntry[] = [];
  /** Which model said an entry: another one cannot read its own notes. */
  readonly #by = new WeakMap<ConversationEntry, string>();
  #system: string | null = null;
  #heard: Heard[] = [];
  #upTo = 0;
  /** The newest event of which the words are here. */
  seq = 0;
  /** The tools the last reply asked for, in its order. */
  open: OpenCall[] = [];
  readonly plans = new Map<string, TalkPlan>();
  readonly deeds = new Map<number, TalkWords['deed']>();
  readonly #news: SessionNews[] = [];
  /** What the person sees, from the beginning. */
  readonly shown: PanelEvent[] = [];
  request = '';
  company = '';
  spentBefore = 0;
  /** Calls of the model since something was given to it. */
  calls = 0;
  /** Plans made since then: what they changed belongs to the next answer. */
  readonly since = new Set<string>();
  /** Undone by the person since then; the model is told. */
  readonly undone: string[] = [];
  /** What the chat is called. */
  title = '';
  /** Tool calls that wait for another chat, by their id. */
  readonly waiting = new Map<string, TalkWords['waiting']>();
  /** What the chat that opened this one was called. */
  openedBy = '';
  /** The chat that opened this one has its answer. */
  reported = false;
  /**
   * The person has their answer to what was given last, or read why there is
   * none; nothing is left to say until something new is given.
   */
  answered = true;

  take(words: readonly TalkWord[]): void {
    for (const word of words) {
      this.seq = Math.max(this.seq, word.seq);
      if (word.fromRunId) {
        const { text, from, as, company } = (word.body ?? {}) as Partial<
          TalkWords['told']
        >;
        if (as === 'opened') {
          this.openedBy = from ?? '';
          this.company = company ?? '';
        }
        const card = { runId: word.fromRunId, name: from ?? '' };
        this.shown.push({ type: 'heard', ...card, text: text ?? '' });
        this.#hear(word.seq, 'told', text ?? '', null, card);
      } else if (word.body !== null)
        this.#take(word.seq, word as unknown as TalkWordOf);
    }
  }

  #hear(
    seq: number,
    kind: Heard['kind'],
    text: string,
    said: Heard['said'] = null,
    from: Heard['from'] = null,
  ) {
    this.#heard.push({ seq, kind, text, said, from });
  }

  #take(seq: number, word: TalkWordOf): void {
    switch (word.what) {
      case 'said':
        this.shown.push({ type: 'said', text: word.body.text });
        this.#hear(seq, 'said', word.body.text, word.body);
        break;
      case 'undo':
        this.#hear(seq, 'undo', word.body.changeId);
        break;
      case 'card': {
        const card = word.body;
        this.shown.push(card);
        if (card.type === 'answer' || card.type === 'error')
          this.answered = true;
        if (card.type === 'undo') {
          // The word that asked for it was carried out.
          this.#heard = this.#heard.filter(
            (one) => one.kind !== 'undo' || one.text !== card.changeId,
          );
          if (card.outcome === 'undone') this.undone.push(String(card.text));
        }
        break;
      }
      case 'given':
        this.#closeCalls();
        this.#entries.push({ role: 'user', text: word.body.text });
        this.#upTo = word.body.upTo;
        this.#heard = this.#heard.filter((one) => one.seq > this.#upTo);
        this.request = word.body.request;
        this.company = word.body.company;
        this.spentBefore = word.body.spent;
        this.calls = 0;
        this.answered = false;
        this.reported = false;
        this.since.clear();
        this.undone.length = 0;
        break;
      case 'reply': {
        this.#closeCalls();
        const entry = JSON.parse(word.body.entry) as SaidEntry;
        this.#entries.push(entry);
        this.#by.set(entry, word.body.by);
        this.#system = word.body.system;
        this.open = entry.toolCalls.map((call) => ({ call, answer: null }));
        this.calls += 1;
        break;
      }
      case 'result': {
        const { callId, content, isError } = word.body;
        const open = this.open.find(({ call }) => call.id === callId);
        if (open) open.answer = { content, isError };
        if (this.open.every(({ answer }) => answer)) this.#closeCalls();
        break;
      }
      case 'plan': {
        const kept = planOfText(word.body.plan);
        this.plans.set(kept.planId, {
          kept,
          callId: word.body.callId,
          waitId: word.body.waitId,
          results: new Map(),
          over: false,
          verified: false,
        });
        this.since.add(kept.planId);
        break;
      }
      case 'deed':
        this.deeds.set(word.body.no, word.body);
        break;
      case 'deedEnd': {
        const result = JSON.parse(word.body.result) as StepResult;
        this.plans.get(word.body.planId)?.results.set(result.step, result);
        break;
      }
      case 'planEnd': {
        const plan = this.plans.get(word.body.planId);
        if (plan) {
          plan.over = true;
          plan.verified = word.body.verified;
        }
        break;
      }
      case 'news':
        this.#news.push(word.body);
        break;
      case 'title':
        this.title = String(word.body);
        break;
      case 'told': {
        const { text, to, toRunId, as } = word.body;
        if (as === 'answer') this.reported = true;
        // The person has just read it as this chat's own answer.
        else
          this.shown.push({ type: 'told', runId: toRunId, name: to, text, as });
        break;
      }
      case 'waiting':
        this.waiting.set(word.body.callId, word.body);
        break;
    }
  }

  /** Every tool that was asked for has an answer before anything else is said. */
  #closeCalls(): void {
    if (this.open.length === 0) return;
    this.#entries.push({
      role: 'tool',
      results: this.open.map(({ call, answer }) => ({
        id: call.id,
        content: answer?.content ?? NOT_DONE,
        isError: answer?.isError ?? true,
      })),
    });
    this.open = [];
  }

  /**
   * What was said and is not read yet. A Stop takes along what was said before
   * it, which only the state knows: the newest `run.unread` are left.
   */
  unread(run: Pick<RunState, 'unread'>): readonly Heard[] {
    return run.unread === 0 ? [] : this.#heard.slice(-run.unread);
  }

  /** Said, and then stopped before the AI had read it. */
  stopped(run: Pick<RunState, 'unread'>): readonly string[] {
    return this.#heard
      .slice(0, this.#heard.length - run.unread)
      .flatMap(({ kind, text }) => (kind === 'said' ? [text] : []));
  }

  /**
   * The conversation to replay. A reply goes back unchanged only to the model
   * that gave it, and with its reasoning only after the same system prompt.
   */
  conversation(system: string, model: string): ConversationEntry[] {
    const entries = this.#entries.map((entry): ConversationEntry => {
      if (entry.role !== 'assistant' || this.#by.get(entry) === model)
        return entry;
      return {
        role: 'assistant',
        text: entry.text || (entry.toolCalls.length ? '' : '(no reply)'),
        toolCalls: entry.toolCalls,
      };
    });
    return this.#system === system ? entries : withoutReasoning(entries);
  }

  /** Gives a new session what the one before it knew. */
  restore(session: OperationsAgentSession, run: RunState): void {
    for (const news of this.#news) session.learnNews(news);
    for (const plan of this.plans.values()) {
      const { kept, waitId } = plan;
      const answer = run.waits.find((wait) => wait.waitId === waitId)?.state;
      for (const deed of this.deeds.values())
        if (
          deed.planId === kept.planId &&
          !plan.results.has(deed.step) &&
          run.steps[deed.no - 1]?.state === 'settled'
        )
          plan.results.set(deed.step, {
            step: deed.step,
            operationId: deed.operationId,
            outcome: 'failed',
            recordId: null,
            revision: null,
            error:
              'nobody could find out whether this was done; a person has looked at it',
          });
      const status =
        waitId === null || answer === 'yes'
          ? 'approved'
          : answer === 'open'
            ? 'waiting'
            : 'declined';
      session.restorePlan(kept, {
        status,
        byPerson: answer === 'yes' || kept.undoes !== undefined,
        results: [...plan.results.values()].sort((a, b) => a.step - b.step),
        over: plan.over,
        verified: plan.verified,
      });
    }
    session.noteRequest(this.request);
  }

  /** What it said last, for the chat that opened it. */
  lastAnswer(): string {
    const card = this.shown.findLast(({ type }) => type === 'answer');
    return typeof card?.text === 'string' ? card.text : '';
  }

  /** The last change, if the person may still take it back. */
  lastChange(): PanelEvent | null {
    for (const card of [...this.shown].reverse()) {
      if (card.type === 'undo' && card.outcome === 'undone') return null;
      if (card.type !== 'answer' && card.type !== 'error') continue;
      const did = card.did as PanelEvent | null | undefined;
      if (did) return did.undoable ? did : null;
    }
    return null;
  }
}
