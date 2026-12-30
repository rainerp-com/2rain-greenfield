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
import type { AskAnswer, AskBody } from './run-asks.js';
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
    /** The questions to people whose end the model was told with it. */
    readonly asks?: readonly string[];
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
  /** By the person: all that was said before is erased. */
  readonly erased: true;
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
  /** By the worker: asked of another person. */
  readonly ask: AskBody & {
    readonly askId: string;
    readonly personId: string;
    readonly name: string;
    readonly until: number;
  };
  /** What came of it: what that person answered, or that nobody did. */
  readonly askEnd: {
    readonly askId: string;
    /** `gone`: they are not here any more. */
    readonly answer: AskAnswer | { readonly how: 'noReply' | 'gone' };
    readonly at: number;
  };
  /** Not asked, because the company wants a person to do it. */
  readonly askHeld: AskBody & { readonly name: string };
  /** The AI was told that this person may not see these kinds of thing. */
  readonly askTold: {
    readonly personId: string;
    readonly kinds: readonly string[];
  };
  /** Amounts of which it was asked once where this person may see them. */
  readonly askDoubt: {
    readonly personId: string;
    readonly figures: readonly string[];
  };
  /**
   * By the worker, when the talk gets too long for the model: `text` stands
   * for all but the newest `keep` entries from here on.
   */
  readonly summed: { readonly text: string; readonly keep: number };
  /**
   * One piece of the talk as it was after that, in order. Whoever takes the
   * run up begins here. The words before it stay, for people to read.
   */
  readonly talk: {
    readonly no: number;
    readonly of: number;
    readonly text: string;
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

/** A question to another person, and what the model knows of its end. */
export interface TalkAsk {
  readonly askId: string;
  readonly personId: string;
  readonly name: string;
  readonly question: string;
  end: TalkWords['askEnd'] | null;
  told: boolean;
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

/** Before what another chat wrote to open this one: it is not the person's. */
const OPENED = '(The chat that opened you:) ';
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

/** Kinds of words that no page shows: what the AI looked up on the way. */
export const NOT_SHOWN: readonly (keyof TalkWords)[] = [
  'given',
  'reply',
  'result',
  'deed',
  'deedEnd',
  'planEnd',
  'news',
  'waiting',
  'summed',
  'talk',
  'askTold',
  'askDoubt',
];

/** Below the store's own bound for one part. */
const MOST_IN_PART = 400_000;
/** Plans that are over and yet kept with a summary, for Undo and for talk of them. */
const LAST_PLANS = 20;
/** Records whose number the session goes on knowing after a summary. */
const LAST_RECORDS = 5_000;

/** What `saved` keeps. */
type Kept = Pick<
  RunTalk,
  | 'seq'
  | 'open'
  | 'request'
  | 'company'
  | 'spentBefore'
  | 'calls'
  | 'title'
  | 'openedBy'
  | 'reported'
  | 'answered'
> & {
  readonly entries: readonly (readonly [ConversationEntry, string | null])[];
  readonly system: string | null;
  readonly heard: Heard[];
  readonly upTo: number;
  readonly words: readonly string[];
  readonly plans: readonly (Omit<TalkPlan, 'kept' | 'results'> & {
    readonly plan: string;
    readonly results: readonly StepResult[];
  })[];
  readonly deeds: readonly TalkWords['deed'][];
  readonly news: SessionNews;
  readonly shown: readonly PanelEvent[];
  readonly since: readonly string[];
  readonly undone: readonly string[];
  readonly waiting: readonly TalkWords['waiting'][];
  readonly asks: readonly TalkAsk[];
  readonly askTold: readonly (readonly [string, readonly string[]])[];
  readonly askDoubts: readonly string[];
};

/** All that was learned, each once, the newest last. */
function newest(all: readonly SessionNews[]): SessionNews {
  const identities = new Map<string, 'candidate' | 'exact'>();
  const touched = new Map<string, SessionNews['touched'][number]>();
  for (const news of all) {
    for (const [key, evidence] of news.identities) {
      identities.delete(key);
      identities.set(key, evidence);
    }
    for (const record of news.touched) {
      touched.delete(record.recordId);
      touched.set(record.recordId, record);
    }
  }
  return {
    identities: [...identities].slice(-LAST_RECORDS),
    currencies: [...new Set(all.flatMap(({ currencies }) => currencies))],
    touched: [...touched.values()].slice(-LAST_RECORDS),
    // All of them: what is forgotten here would count as never seen.
    used: [...new Set(all.flatMap(({ used = [] }) => used))],
    trail: all.findLast(({ trail }) => trail !== undefined)?.trail ?? null,
    asked: [...new Map(all.flatMap(({ asked = [] }) => asked))],
    // As well: it would count as somebody else's.
    wrote: [...new Set(all.flatMap(({ wrote = [] }) => wrote))],
    jobs: [...new Set(all.flatMap(({ jobs = [] }) => jobs))],
  };
}

export const doubtOf = (personId: string, figure: string): string =>
  `${personId} ${figure}`;

export class RunTalk {
  readonly #entries: ConversationEntry[] = [];
  /** Which model said an entry: another one cannot read its own notes. */
  readonly #by = new WeakMap<ConversationEntry, string>();
  #system: string | null = null;
  #heard: Heard[] = [];
  #upTo = 0;
  /** What the person said, word for word, since the run began. */
  readonly #words: string[] = [];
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
  /** Asked of other people, by the id of the question. */
  readonly asks = new Map<string, TalkAsk>();
  /** What the AI was told is kept from whom: kinds of thing, by person. */
  readonly askTold = new Map<string, readonly string[]>();
  /** `doubtOf`: an amount, and to whom it would go. */
  readonly askDoubts = new Set<string>();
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
          this.#words.push(`${OPENED}${text ?? ''}`);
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
        this.#words.push(word.body.text);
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
        for (const askId of word.body.asks ?? []) {
          const ask = this.asks.get(askId);
          if (ask) ask.told = true;
        }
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
      case 'erased':
        this.#forget();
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
      case 'ask': {
        const { askId, personId, name, question, options = [] } = word.body;
        this.asks.set(askId, {
          ...{ askId, personId, name, question },
          end: null,
          told: false,
        });
        this.shown.push({ type: 'asked', name, text: question, options });
        break;
      }
      case 'askHeld':
        this.shown.push({
          type: 'asked',
          held: true,
          name: word.body.name,
          text: word.body.question,
          options: word.body.options ?? [],
        });
        break;
      case 'askTold':
        this.askTold.set(word.body.personId, [
          ...(this.askTold.get(word.body.personId) ?? []),
          ...word.body.kinds,
        ]);
        break;
      case 'askDoubt':
        for (const one of word.body.figures)
          this.askDoubts.add(doubtOf(word.body.personId, one));
        break;
      case 'askEnd': {
        const ask = this.asks.get(word.body.askId);
        if (!ask) break;
        ask.end = word.body;
        this.shown.push({
          type: 'askEnd',
          name: ask.name,
          text: ask.question,
          answer: word.body.answer,
        });
        break;
      }
      case 'summed':
        this.#entries.splice(0, this.#entries.length - word.body.keep, {
          role: 'user',
          text: word.body.text,
        });
        // What is kept was thought after words that are not there any more.
        this.#entries.forEach((entry, i) => {
          const [bare] = withoutReasoning([entry]);
          const by = this.#by.get(entry);
          if (by !== undefined) this.#by.set(bare!, by);
          this.#entries[i] = bare!;
        });
        break;
      case 'talk':
        // For whoever begins here (`RunTalk.of`).
        break;
    }
  }

  /** Questions to people that are over, and the model does not know it yet. */
  asksOver(run: Pick<RunState, 'waits'>): readonly TalkAsk[] {
    return [...this.asks.values()].filter(
      ({ askId, told }) =>
        !told &&
        run.waits.some(
          ({ waitId, state }) =>
            waitId === askId && (state === 'answered' || state === 'timeUp'),
        ),
    );
  }

  /** Up to where what was said has been given to the model. */
  get givenUpTo(): number {
    return this.#upTo;
  }

  /** Erased while it was in memory here: as if nothing had been said. */
  #forget(): void {
    this.#entries.length = 0;
    this.#system = null;
    this.#heard = [];
    this.#words.length = 0;
    this.open = [];
    this.plans.clear();
    this.deeds.clear();
    this.#news.length = 0;
    this.shown.length = 0;
    this.since.clear();
    this.undone.length = 0;
    this.waiting.clear();
    this.asks.clear();
    this.askTold.clear();
    this.askDoubts.clear();
    Object.assign(this, {
      ...{ request: '', company: '', title: '', openedBy: '' },
      ...{ calls: 0, reported: false, answered: true },
    });
  }

  /** The conversation as it is kept, for the one who shortens it. */
  get entries(): readonly ConversationEntry[] {
    return this.#entries;
  }

  /**
   * What must never be summed up: the person's own words, what waits for them,
   * and what they decided. From the host, not from a model.
   */
  neverSummed(most: number): string {
    const words = [...this.#words];
    // Very long ones, or very many: the first, which say what it is all
    // about, and the newest. The others are in what is summed up.
    const shown: string[] = [];
    let room = most;
    for (const text of [words.shift(), ...words.reverse()]) {
      if (text === undefined || text.length > room) break;
      room -= text.length;
      shown.push(text);
    }
    const said = [...shown.slice(0, 1), ...shown.slice(1).reverse()];
    const plans = [...this.plans.values()];
    const line = ({ kept, results }: TalkPlan) =>
      `${kept.planId}: ${kept.shown.steps.map(({ operationLabel, effect, targetLabel, target }) => [operationLabel ?? effect, targetLabel ?? target].filter(Boolean).join(' of ')).join('; ')} [${[...results.values()].map(({ outcome }) => outcome).join(', ') || 'not done'}]`;
    const open = plans.filter(({ over }) => !over).map(line);
    const over = plans.filter((plan) => plan.over).map(line);
    const waits = [...this.waiting.values()].map(({ name }) => name);
    const part = (title: string, lines: readonly string[]) =>
      lines.length ? [`${title}:`, ...lines.map((one) => `- ${one}`)] : [];
    return [
      ...part(
        this.#words.length > said.length
          ? `What the person said, word for word (${String(this.#words.length - said.length)} in the middle are left out)`
          : 'All that the person said, word for word',
        said.map((text) => JSON.stringify(text)),
      ),
      ...part('Plans that are not over', open),
      ...part('Plans that are over, the last ones', over.slice(-LAST_PLANS)),
      ...part('Chats you wait for', waits),
      ...part(
        'What you asked other people',
        [...this.asks.values()]
          .slice(-LAST_PLANS)
          .map(
            ({ askId, name, question, end }) =>
              `${askId}, ${name}: ${JSON.stringify(question)} [${end ? JSON.stringify(end.answer) : 'no answer yet'}]`,
          ),
      ),
    ].join('\n');
  }

  /** The last change and the last answer: of the cards, only they count on. */
  #lastShown(): PanelEvent[] {
    const change = this.shown.findLast((card) =>
      Boolean(card.did ?? card.type === 'undo'),
    );
    const answer = this.shown.findLast(({ type }) => type === 'answer');
    return this.shown.filter((card) => card === change || card === answer);
  }

  /** The talk as it is now, to begin from (`RunTalk.of`). */
  saved(): TalkWords['talk'][] {
    const plans = [...this.plans.values()];
    const last = new Set(plans.slice(-LAST_PLANS));
    const kept = plans.filter(
      (plan) =>
        !plan.over || last.has(plan) || this.since.has(plan.kept.planId),
    );
    const ids = new Set(kept.map((plan) => plan.kept.planId));
    const text = JSON.stringify({
      seq: this.seq,
      entries: this.#entries.map((entry) => [
        entry,
        this.#by.get(entry) ?? null,
      ]),
      system: this.#system,
      heard: this.#heard,
      upTo: this.#upTo,
      words: this.#words,
      open: this.open,
      plans: kept.map(({ kept: plan, results, ...rest }) => ({
        ...rest,
        plan: planText(plan),
        results: [...results.values()],
      })),
      deeds: [...this.deeds.values()].filter(({ planId }) => ids.has(planId)),
      news: newest(this.#news),
      shown: this.#lastShown(),
      request: this.request,
      company: this.company,
      spentBefore: this.spentBefore,
      calls: this.calls,
      since: [...this.since],
      undone: this.undone,
      title: this.title,
      waiting: [...this.waiting.values()],
      asks: [...this.asks.values()],
      askTold: [...this.askTold],
      askDoubts: [...this.askDoubts],
      openedBy: this.openedBy,
      reported: this.reported,
      answered: this.answered,
      // Letters outside ASCII as their numbers, so that no piece ends inside one.
    }).replace(/[\u007f-\u{10ffff}]/gu, (letter) =>
      [...Array(letter.length).keys()]
        .map(
          (at) => `\\u${letter.charCodeAt(at).toString(16).padStart(4, '0')}`,
        )
        .join(''),
    );
    const of = Math.ceil(text.length / MOST_IN_PART);
    return Array.from({ length: of }, (_, no) => ({
      no,
      of,
      text: text.slice(no * MOST_IN_PART, (no + 1) * MOST_IN_PART),
    }));
  }

  /** The talk that `saved` kept; `null` if a piece is not there any more. */
  static of(words: readonly TalkWord[]): RunTalk | null {
    const parts = words
      .filter(({ what, body }) => what === 'talk' && body !== null)
      .map(({ body }) => body as TalkWords['talk'])
      .sort((a, b) => a.no - b.no);
    if (parts.length === 0 || parts.length !== parts[0]!.of) return null;
    const kept = JSON.parse(parts.map(({ text }) => text).join('')) as Kept;
    const talk = new RunTalk();
    for (const [entry, by] of kept.entries) {
      talk.#entries.push(entry);
      if (by !== null) talk.#by.set(entry, by);
    }
    talk.#system = kept.system;
    talk.#heard = kept.heard;
    talk.#upTo = kept.upTo;
    talk.#words.push(...kept.words);
    talk.open = kept.open;
    for (const { plan, results, ...rest } of kept.plans) {
      const known = planOfText(plan);
      talk.plans.set(known.planId, {
        ...rest,
        kept: known,
        results: new Map(results.map((result) => [result.step, result])),
      });
    }
    for (const deed of kept.deeds) talk.deeds.set(deed.no, deed);
    talk.#news.push(kept.news);
    talk.shown.push(...kept.shown);
    for (const planId of kept.since) talk.since.add(planId);
    talk.undone.push(...kept.undone);
    for (const one of kept.waiting) talk.waiting.set(one.callId, one);
    // A talk that was saved before there were questions has none of these.
    for (const one of kept.asks ?? []) talk.asks.set(one.askId, one);
    for (const [who, kinds] of kept.askTold ?? []) talk.askTold.set(who, kinds);
    for (const one of kept.askDoubts ?? []) talk.askDoubts.add(one);
    const { seq, request, company, spentBefore, calls } = kept;
    const { title, openedBy, reported, answered } = kept;
    return Object.assign(talk, {
      ...{ seq, request, company, spentBefore, calls },
      ...{ title, openedBy, reported, answered },
    });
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
    // Nobody but the person: the AI wrote the opening words, in another chat.
    session.learnWords(this.#words.filter((text) => !text.startsWith(OPENED)));
    session.noteRequest(
      this.request,
      this.#news.findLast(({ trail }) => trail !== undefined)?.trail ?? null,
    );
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
