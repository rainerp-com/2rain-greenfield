/**
 * The assistant panel's endpoint (AGENT-3 slice 2): one conversation per
 * person, held in this process (v1: no migration, nothing durable), driven by
 * the same operations-agent session and loop the terminal uses.
 *
 * The browser sends text and the screen it is on (surface id and record id).
 * The screen is a claim: the session names the surface only if the release
 * declares it and reads the record fresh, as the person, through the query
 * gateway. Identity is the request's, never the body's; a conversation belongs
 * to the principal that started it and refuses anyone else. Every request is
 * same-origin JSON. Replies stream as NDJSON events.
 *
 * Spend is capped per conversation at USD 1.50 (AGENT-3 decision), priced at
 * the model's list prices; a run never starts a model call past the cap.
 */
import { AI_CHAT_FORMS } from '../../../packages/canonical-model/src/ai-chats-source.js';
import {
  setupSentences,
  type ToldSetUp,
} from '../../../packages/canonical-model/src/config-told.js';
import type { ImmediateEditDeclaration } from '../../../packages/canonical-model/src/reversibility.js';
import { changeSetEffectsSentence } from '../../../packages/customization/src/change-set-preview.js';
import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  agentPreamble,
  OperationsAgentSession,
  type OperationsAgentSessionOptions,
  runOperationsAgent,
  SpendMeter,
  SONNET_MODEL,
  SomebodyThere,
  SONNET_PRICES,
  type AgentEvent,
  type AiLimit,
  type BusinessCalendar,
  type ConversationEntry,
  type ModelAdapter,
  type ModelPrices,
  type PlanForApproval,
  type TouchedRecord,
} from '@north-star/operations-agent';
import { FILE_ROWS_LIMITS } from '../../../packages/postgres-provider/src/file-rows.js';
import type { ComposedApplicationRuntime } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  AI_APPROVED_BY_PERSON_ARGUMENT,
  type AiEmployeeDirectory,
  type AiEmployeeSession,
} from '../../../packages/postgres-provider/src/ai-employees.js';
import type { AssistantRuns } from './assistant-runs.js';
import { AssistantSpendingStop } from '../../../packages/postgres-provider/src/assistant-spending.js';
import { refusalWords } from '../../web/src/refusal-words.js';

/** USD per conversation (AGENT-3: at or below the charter's 2.00). */
export const ASSISTANT_CONVERSATION_CAP_USD = 1.5;

/**
 * Claude Opus 5.5 list prices, USD per million tokens, read from
 * platform.claude.com/docs/en/about-claude/pricing on 2026-11-17 (input 4,
 * output 20, 5-minute cache write 5, cache hit 0.20).
 */
export const ASSISTANT_DEFAULT_PRICES: ModelPrices = Object.freeze({
  input: 4,
  output: 20,
  cacheRead: 0.2,
  cacheWrite: 5,
});

/** How long a plan waits for the person's yes before it counts as a no. */
const DECISION_TIMEOUT_MS = 10 * 60 * 1000;
/** Of the talk that lives in this process; a kept chat has no such number. */
const MOST_TURNS = 40;

/**
 * Conversations live in this process only, so they are bounded (end review
 * X13): one idle this long is dropped, a person holds at most this many,
 * and the process at most this many. A working one is never dropped.
 */
export const ASSISTANT_CONVERSATION_LIMITS = Object.freeze({
  idleMs: 30 * 60 * 1000,
  perPrincipal: 5,
  total: 200,
});

export interface AssistantEndpointOptions {
  /**
   * Each capability's immediate-edit declaration (AI-UNDO-1), supplied by
   * product assembly: the only fields the panel changes at once with Undo.
   */
  readonly immediateEdits:
    | readonly ImmediateEditDeclaration[]
    /** BATCH-265: read from the live release when a conversation opens. */
    | ((cookie: string) => Promise<readonly ImmediateEditDeclaration[]>);
  readonly runtime: Pick<
    ComposedApplicationRuntime,
    'entry' | 'operationGateway' | 'operationMediation' | 'queryGateway'
  > &
    Partial<
      Pick<
        ComposedApplicationRuntime,
        'agentTrail' | 'bulkJobs' | 'fileImport' | 'readyBefore'
      >
    >;
  /** What of the books this host opens to the assistant. */
  readonly parts?: OperationsAgentSessionOptions['parts'];
  /**
   * The company the person's page works in, proved through their workspace
   * entry (end review X9); null when the page settles on none.
   */
  readonly company: (page: {
    readonly cookie: string;
    readonly surfaceId: string | null;
    readonly search: string;
  }) => Promise<{ readonly companyId: string; readonly label: string } | null>;
  /**
   * EXCEL-IN-1: the pages of files that a company set up. With them, and only
   * where jobs over many rows are open, a person can give the chat a file.
   */
  readonly filePages?: OperationsAgentSessionOptions['filePages'];
  readonly businessCalendar?: BusinessCalendar;
  /** SIGNIN-KEY-1: the calendar of the conversation's own company, instead. */
  readonly companyCalendar?: (
    cookie: string,
    companyId: string,
  ) => Promise<BusinessCalendar | null>;
  /**
   * SIGNIN-KEY-1 (A2): signed-in people, not the demo. Every action waits for
   * the person's press, there are no AI employees, and a conversation belongs
   * to the sign-in that opened it: another sign-in of the same person cannot
   * reach it, and it goes when that sign-in ends.
   */
  readonly signedIn?: {
    /** Which sign-in a request carries; null when it carries none. */
    readonly signIn: (cookie: string | undefined) => string | null;
    /** Whether this person may use the chat at all; else it is not there. */
    readonly allowed: (cookie: string) => Promise<boolean>;
    /** Whether that sign-in still holds. */
    readonly live: (cookie: string) => Promise<boolean>;
  };
  /** The model, or a sentence saying why there is none. */
  readonly model: (
    request: string,
    cookie: string,
  ) => Promise<ModelAdapter | { unavailable: string }>;
  readonly prices?: ModelPrices;
  readonly capUsd?: number;
  /**
   * The `Host` values this server answers to (its loopback host and port);
   * absent, the Host is not checked (unit tests).
   */
  readonly authorities?: () => readonly string[] | null;
  /**
   * The customization lane (CUSTOMIZE's service): a change to the
   * application is handed to its AI draft, shown as a plain diff, and never
   * approved or activated from here (plan §9.1). Absent, the panel says where
   * to make the change.
   */
  readonly customize?: () => Promise<CustomizeDrafter>;
  /** Source of session plan and record IDs. Production uses random UUIDs. */
  readonly mintId?: () => string;
  /** The clock conversations idle by; a test moves it. */
  readonly now?: () => number;
  /**
   * AI-EMPLOYEE-S1: AI employees the person may ask instead of the assistant
   * acting as themself. Absent, the panel offers none.
   */
  readonly aiEmployees?: AiEmployeeDirectory;
  /**
   * AI-BASE-1: chats that are kept, with a worker that goes on in them when
   * nobody looks (`assistant-runs.ts`). Absent (the real sign-in), and for a
   * chat with an AI employee, a conversation lives in this process as before.
   */
  readonly runs?: AssistantRuns;
  /**
   * AI-BASE-1: the limits that a company set on its AI, read as this person.
   * They hold for a chat with an AI employee as for every other. Absent where
   * there are none yet: behind the real sign-in.
   */
  readonly aiLimits?: (
    cookie: string,
    companyId: string,
  ) => Promise<readonly AiLimit[]>;
  /** For tests: with a clock of their own. */
  readonly somebodyThere?: SomebodyThere;
  /**
   * Where a dropped AI-employee conversation reports an issuance it could not
   * end (the person's session lapsed, the database was away). Default: one
   * line on stderr. Ending stale issuances on restart is S2's (runs replace
   * issuances); every use of a live one re-authenticates the person.
   */
  readonly issuanceEndFailed?: (issuanceId: string, error: unknown) => void;
}

/** What a kept chat takes; the rest is about AI employees. */
const RUN_ACTIONS = [
  'ask',
  'decide',
  'undo',
  'latest',
  'history',
  'stop',
  // The list of chats, one of them live, and the tasks they share.
  'chats',
  'list',
  'say',
  'watch',
  'rename',
  'stopAll',
  'tasks',
  'task',
  'tick',
] as const;
export type RunAction = (typeof RUN_ACTIONS)[number];
const isRunAction = (action: string): action is RunAction =>
  RUN_ACTIONS.some((one) => one === action);

/** The one call the panel makes into the customization lane. */
export interface CustomizeDrafter {
  /**
   * `budget` is the asking conversation's meter and Stop: the draft's model
   * calls are charged to the same cap and end on the same Stop (X13).
   */
  draftFromRequest(
    request: string,
    budget?: { readonly meter: SpendMeter; readonly signal?: AbortSignal },
    cookie?: string,
  ): Promise<
    | {
        status: 'drafted';
        renderedDiff: string;
        reused: boolean;
        /** CONTRACT-DRAFT-1: what the assistant filled in unasked, in words. */
        assumed?: readonly string[];
        /** PUBLISH-SET-1 review M4: a set's effects, listed first. */
        changeSet?: {
          readonly effects: readonly {
            readonly memberIndex: number;
            readonly title: string;
            readonly effect: string;
            readonly detail: string;
          }[];
        };
        /** GATE-1: what in the set-up does not fit, as data. */
        setup?: ToldSetUp;
      }
    | {
        status: string;
        message: string;
        missingCapability?: string;
        memberIndex?: number;
        memberTitle?: string;
      }
  >;
}

type PanelEvent = Record<string, unknown>;

/**
 * PUBLISH-SET-1 review M4: a drafted set's detected effects, one line each,
 * never a claim that the set has none.
 */
function setEffectsText(
  set: Parameters<typeof changeSetEffectsSentence>[0],
): string {
  // BATCH-247A: one sentence for "none detected", a long list shortened.
  return changeSetEffectsSentence(set);
}

interface PendingPlan {
  readonly card: PanelEvent;
  readonly planId: string;
  readonly digest: string;
  readonly decide: (approved: boolean) => void;
}

interface Conversation {
  readonly id: string;
  readonly principalId: string;
  /** The company it works in, bound when it opened; another is another conversation. */
  readonly company: { readonly companyId: string; readonly label: string };
  readonly cookie: string;
  /** SIGNIN-KEY-1: the sign-in that opened it, for signed-in people. */
  readonly signIn: string | null;
  readonly session: OperationsAgentSession;
  /** AI-EMPLOYEE-S1: the AI employee this conversation acts as, if any. */
  readonly employee: AiEmployeeSession | null;
  readonly meter: SpendMeter;
  history: readonly ConversationEntry[];
  /** The system prompt `history` was produced under (AI-RELY-1). */
  historySystem?: string;
  /** Events visible to the person. Model prompts, tool results and deltas stay out. */
  readonly transcript: PanelEvent[];
  step: string;
  /** When the person last used it, on the endpoint's clock. */
  lastUsed: number;
  recentStart: number;
  running: AbortController | null;
  pending: PendingPlan | null;
  /** Where the current run's events go. */
  emit: (event: Record<string, unknown>) => void;
}

export interface AssistantEndpoint {
  /** CHAT-BLOCK-1: the door to the AI's sources, for any part that shows them. */
  readonly name: 'assistant';
  readonly forms: typeof AI_CHAT_FORMS;
  /** Handles `/?assistant=...`; false when the request is not the panel's. */
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<boolean>;
  /** AI-BASE-1: its chats are kept, and the panel shows all of them. */
  readonly kept: boolean;
  /** EXCEL-IN-1: the panel offers to attach a file. */
  readonly files: boolean;
  /** SIGNIN-KEY-1: ends every conversation whose sign-in is over. */
  dropSignedOut(): Promise<void>;
  /** The person signed out: this sign-in's go now; `everywhere`, all theirs. */
  signedOut(signIn: string, everywhere: boolean): void;
  /** Stops every run (server shutdown). */
  close(): void;
}

export function createAssistantEndpoint(
  options: AssistantEndpointOptions,
): AssistantEndpoint {
  const conversations = new Map<string, Conversation>();
  const prices = options.prices ?? ASSISTANT_DEFAULT_PRICES;
  const capUsd = options.capUsd ?? ASSISTANT_CONVERSATION_CAP_USD;
  const now = options.now ?? Date.now;
  const there = options.somebodyThere ?? new SomebodyThere();
  const limits = ASSISTANT_CONVERSATION_LIMITS;
  const issuanceEndFailed =
    options.issuanceEndFailed ??
    ((issuanceId: string) => {
      process.stderr.write(`AI_EMPLOYEE_ISSUANCE_END_FAILED ${issuanceId}\n`);
    });
  const working = (conversation: Conversation) =>
    conversation.running !== null || conversation.pending !== null;

  /** Drops idle conversations; nothing working is ever dropped. */
  const drop = (id: string) => {
    const conversation = conversations.get(id);
    conversations.delete(id);
    // A dropped AI-employee conversation ends its issuance: nothing more is
    // written under it (SQL refuses). A failed end is reported, never hidden.
    const employee = conversation?.employee;
    if (employee)
      void employee.end().catch((error: unknown) => {
        issuanceEndFailed(employee.issuanceId, error);
      });
  };
  const sweep = () => {
    const cutoff = now() - limits.idleMs;
    for (const [id, conversation] of conversations)
      if (!working(conversation) && conversation.lastUsed < cutoff) drop(id);
  };

  /**
   * Room for one more conversation of this person: their oldest idle one is
   * dropped at their bound, the process's oldest idle one at its bound.
   * False when everything over a bound is working.
   */
  const makeRoom = (principalId: string): boolean => {
    const oldestIdle = (of: (c: Conversation) => boolean) =>
      [...conversations.values()]
        .filter((c) => of(c) && !working(c))
        .sort((a, b) => a.lastUsed - b.lastUsed)[0];
    const count = (of: (c: Conversation) => boolean) =>
      [...conversations.values()].filter(of).length;
    const theirs = (c: Conversation) => c.principalId === principalId;
    while (count(theirs) >= limits.perPrincipal) {
      const victim = oldestIdle(theirs);
      if (!victim) return false;
      drop(victim.id);
    }
    while (conversations.size >= limits.total) {
      const victim = oldestIdle(() => true);
      if (!victim) return false;
      drop(victim.id);
    }
    return true;
  };

  const principalOf = (request: IncomingMessage) =>
    options.runtime.entry.run({ headers: request.headers }, (view) =>
      Promise.resolve(view.principalId),
    );

  const open = (
    request: IncomingMessage,
    principalId: string,
    company: Conversation['company'],
    startId: unknown,
    employee: AiEmployeeSession | null = null,
    calendar: BusinessCalendar | null = options.businessCalendar ?? null,
    immediateEdits: readonly ImmediateEditDeclaration[],
  ) => {
    const { aiLimits } = options;
    const cookie = String(request.headers.cookie ?? '');
    const id =
      typeof startId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(
        startId,
      ) &&
      !conversations.has(startId)
        ? startId
        : randomUUID();
    const conversation: Conversation = {
      id,
      principalId,
      company,
      employee,
      cookie,
      signIn: options.signedIn?.signIn(request.headers.cookie) ?? null,
      meter: new SpendMeter(prices, capUsd),
      history: [],
      transcript: [],
      step: 'Starting',
      lastUsed: now(),
      recentStart: 0,
      running: null,
      pending: null,
      emit: () => undefined,
      session: new OperationsAgentSession({
        // An AI-employee conversation acts as the AI employee: its views come
        // from the issuance's entry, and the owner's settings decide each plan.
        runtime: employee
          ? { ...options.runtime, entry: employee.entry }
          : options.runtime,
        ...(employee
          ? {
              aiEmployee: {
                confirmation: async () =>
                  (await employee.settings()).settings.confirmation,
                approvedArgument: AI_APPROVED_BY_PERSON_ARGUMENT,
              },
            }
          : {}),
        personHeaders: { cookie },
        companyId: company.companyId,
        ...(aiLimits
          ? {
              limits: {
                read: () => aiLimits(cookie, company.companyId),
                somebodyThere: () => there.in(id),
              },
            }
          : {}),
        ...(calendar ? { businessCalendar: calendar } : {}),
        ...(options.filePages && files ? { filePages: options.filePages } : {}),
        ...(options.mintId ? { mintId: options.mintId } : {}),
        approve: (plan) => askThePerson(conversation, plan),
        // The panel offers Undo, so a reversible change runs at once in the
        // demo. SIGNIN-KEY-1: a signed-in person is asked before every one.
        autoApproveReversible: !options.signedIn,
        ...(options.parts ? { parts: options.parts } : {}),
        refusalWords,
        immediateEdits,
      }),
    };
    conversations.set(conversation.id, conversation);
    return conversation;
  };

  const end = (of: (conversation: Conversation) => boolean) => {
    for (const [id, conversation] of conversations)
      if (of(conversation)) {
        conversation.running?.abort();
        conversation.pending?.decide(false);
        drop(id);
      }
  };

  /** Files are taken where their rows can be a job, and by nobody signed in. */
  const files =
    options.signedIn || !options.filePages || !options.runtime.bulkJobs
      ? undefined
      : options.runtime.fileImport?.jobs;

  /** A file for the chat: held, and said in the chat by its name. */
  const keepFile = async (
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<void> => {
    const answer = (status: number, body: object) => {
      response.statusCode = status;
      response.setHeader('content-type', 'application/json; charset=utf-8');
      response.setHeader('cache-control', 'no-store');
      response.end(JSON.stringify(body));
    };
    const name = nameOf(request.headers['x-file-name']);
    const search = url.searchParams.get('page') ?? '';
    // It is said in one line of the chat.
    if (!files || !name || name.length > 200 || /\p{Cc}/u.test(name))
      return answer(400, { text: 'This file cannot be taken here.' });
    const bytes = await readFile(request);
    if (!bytes)
      return answer(413, { text: 'The file is larger than 16 MB. Split it.' });
    const cookie = String(request.headers.cookie ?? '');
    const company = await options
      .company({
        cookie,
        surfaceId: new URLSearchParams(search).get('surface'),
        search,
      })
      .catch(() => null);
    if (!company)
      return answer(409, {
        text: 'I cannot tell which company this page is in. Open a page of the company the file is for.',
      });
    const kept = await options.runtime.entry
      .run({ headers: { cookie } }, async (view) => {
        const { companyId } = company;
        for (const { target } of options.filePages!(view, companyId))
          if (
            await options.runtime.fileImport!.open(view, target).then(
              ({ start }) => start.many === true,
              () => false,
            )
          )
            return files.keep(view, companyId, { bytes, name });
        return {
          problem:
            'No record type takes a file from you here. Somebody who may change the application can set up “Records from a file” in Customize.',
        };
      })
      .catch(() => ({ problem: 'The file could not be read. Try again.' }));
    return 'problem' in kept
      ? answer(422, { text: kept.problem })
      : answer(200, { name: kept.name });
  };

  return {
    name: 'assistant',
    forms: AI_CHAT_FORMS,
    files: files !== undefined,
    kept: options.runs !== undefined && !options.signedIn,
    async dropSignedOut() {
      const { signedIn } = options;
      if (!signedIn) return;
      const held = new Map<string | null, string>();
      for (const c of conversations.values()) held.set(c.signIn, c.cookie);
      for (const [signIn, cookie] of held) {
        if (signIn !== null && (await signedIn.live(cookie))) continue;
        end((c) => c.signIn === signIn);
      }
    },
    signedOut(signIn, everywhere) {
      const people = new Set(
        [...conversations.values()]
          .filter((c) => everywhere && c.signIn === signIn)
          .map((c) => c.principalId),
      );
      end((c) => c.signIn === signIn || people.has(c.principalId));
    },
    close() {
      for (const conversation of conversations.values()) {
        conversation.running?.abort();
        conversation.pending?.decide(false);
      }
    },
    async handle(request, response, url) {
      const action = url.searchParams.get('assistant');
      if (action === null) return false;
      if (
        request.method !== 'POST' ||
        !sameOrigin(request, options.authorities?.() ?? null)
      ) {
        response.statusCode = 403;
        response.end();
        return true;
      }
      sweep();
      if (action === 'file') {
        await keepFile(request, response, url);
        return true;
      }
      const sent = await readJson(request);
      // A talk says with whom it is; here that is an AI employee.
      const body: typeof sent =
        sent.who === undefined || sent.employee !== undefined
          ? sent
          : { ...sent, employee: sent.who };
      let principalId: string;
      try {
        principalId = await principalOf(request);
      } catch {
        response.statusCode = 401;
        response.end();
        return true;
      }
      const named =
        typeof body.conversation === 'string'
          ? conversations.get(body.conversation)
          : undefined;
      // A conversation is its starter's; anyone else gets a fresh one (ask)
      // or nothing (decide, stop).
      const mine =
        named?.principalId === principalId &&
        named.signIn ===
          (options.signedIn?.signIn(request.headers.cookie) ?? null)
          ? named
          : undefined;
      // SIGNIN-KEY-1: no AI employee works, or is set up, in a signed-in chat,
      // and for a person it is not for there is none.
      if (
        options.signedIn &&
        (action === 'employee-admin' ||
          action === 'employees' ||
          (body.employee !== undefined && body.employee !== '') ||
          !(await options.signedIn.allowed(
            String(request.headers.cookie ?? ''),
          )))
      ) {
        response.statusCode = 404;
        response.end();
        return true;
      }
      if (mine) {
        mine.lastUsed = now();
        there.asked(mine.id);
      }
      // The list of a page names the chat that it shows.
      const shown = conversations.get(String(body.follows ?? ''));
      if (shown?.principalId === principalId) there.asked(shown.id);
      const kept =
        options.runs && !named && !body.employee && !options.signedIn
          ? options.runs
          : undefined;
      if (action === 'decide' && !kept) {
        const pending = mine?.pending;
        const bound =
          pending &&
          body.planId === pending.planId &&
          body.digest === pending.digest;
        if (bound) {
          if (body.approve === true && typeof body.typed === 'string')
            mine.emit({
              type: 'confirmation',
              text: body.typed.slice(0, 4_000),
            });
          pending.decide(body.approve === true);
        }
        response.statusCode = bound ? 204 : 409;
        response.end();
        return true;
      }
      const claimed = screenOf(body.screen);
      const screen =
        claimed && typeof body.page === 'string' && body.page.length <= 2000
          ? { ...claimed, search: body.page }
          : claimed;
      // The page's company, proved for this person now (X9). A conversation
      // stays in the company it opened in: a page in another company starts
      // a new one.
      const pageCompany = () => {
        if (
          body.page !== undefined &&
          (typeof body.page !== 'string' || body.page.length > 2000)
        )
          return Promise.resolve(null);
        const search = typeof body.page === 'string' ? body.page : '';
        const selected = new URLSearchParams(search).getAll('surface');
        if (
          selected.length > 1 ||
          (selected[0] && screen?.surfaceId && screen.surfaceId !== selected[0])
        )
          return Promise.resolve(null);
        return options
          .company({
            cookie: String(request.headers.cookie ?? ''),
            surfaceId: selected[0] || screen?.surfaceId || null,
            search,
          })
          .catch(() => null);
      };
      if (kept && isRunAction(action)) {
        await kept.handle(action, {
          body,
          response,
          cookie: String(request.headers.cookie ?? ''),
          principalId,
          screen,
          company: await pageCompany(),
        });
        return true;
      }
      if (['undo', 'latest', 'history'].includes(action) && mine) {
        const page = typeof body.page === 'string' ? await pageCompany() : null;
        if (
          !page ||
          page.companyId !== mine.company.companyId ||
          conversations.get(mine.id) !== mine
        ) {
          response.statusCode = 409;
          response.setHeader('content-type', 'application/json');
          response.end(
            JSON.stringify({
              outcome: 'refused',
              text: 'This conversation belongs to another company.',
            }),
          );
          return true;
        }
      }
      if (action === 'undo') {
        // The person's Undo click: the latest change of their conversation,
        // named by its id, and never while a run is working.
        response.setHeader('content-type', 'application/json; charset=utf-8');
        if (!mine || mine.running || typeof body.changeId !== 'string') {
          response.statusCode = 409;
          response.end(
            JSON.stringify({
              outcome: 'refused',
              text: 'Nothing to undo now.',
            }),
          );
          return true;
        }
        // Undo holds the conversation like a run: no ask or second Undo
        // interleaves with it.
        mine.step = 'Undoing change';
        mine.running = new AbortController();
        const undone = await mine.session
          .undo(body.changeId, mine.running.signal)
          .finally(() => {
            mine.running = null;
          });
        const result =
          undone.outcome === 'undone'
            ? {
                outcome: 'undone',
                text: `${undone.summary}${undone.verified ? ' (checked)' : ' (the check did not confirm it; look at the record)'}`,
              }
            : { outcome: 'refused', text: `Not undone: ${undone.reason}` };
        mine.transcript.push({
          type: 'undo',
          changeId: body.changeId,
          ...result,
        });
        response.statusCode = 200;
        response.end(JSON.stringify(result));
        return true;
      }
      if (action === 'history') {
        response.setHeader('cache-control', 'no-store');
        if (!mine) {
          response.statusCode = 204;
          response.end();
          return true;
        }
        const change = mine.session.latestChange();
        const after =
          typeof body.after === 'number' &&
          Number.isSafeInteger(body.after) &&
          body.after >= 0
            ? body.after
            : 0;
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.end(
          JSON.stringify({
            transcript: mine.transcript.slice(after),
            pending: mine.pending?.card ?? null,
            did: change?.undoable ? change : null,
            running: Boolean(mine.running),
            step: mine.running ? mine.step : null,
          }),
        );
        return true;
      }
      if (action === 'latest') {
        // The conversation's current undoable change, for a panel that
        // reopened after a navigation or a Stop.
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.end(
          JSON.stringify({
            running: Boolean(mine?.running),
            ...(mine && !mine.running
              ? await didSince(mine, mine.recentStart)
              : {}),
          }),
        );
        return true;
      }
      if (action === 'employee-admin') {
        // AI-EMPLOYEE-S1: the owner's admin operations (the settings screen is
        // S6). SQL refuses anyone but a human owner, and always an AI.
        response.setHeader('content-type', 'application/json; charset=utf-8');
        const directory = options.aiEmployees;
        const asker = { headers: request.headers };
        // Null is a deliberate tenant-wide scope. A malformed company or
        // employee must never turn into a tenant-wide role or default policy.
        if (
          (body.companyId != null && typeof body.companyId !== 'string') ||
          (body.employee != null && typeof body.employee !== 'string')
        ) {
          response.statusCode = 400;
          response.end(
            JSON.stringify({ outcome: 'refused', code: 'invalid-scope' }),
          );
          return true;
        }
        const employee =
          typeof body.employee === 'string' ? body.employee : null;
        const company =
          typeof body.companyId === 'string' ? body.companyId : null;
        try {
          if (!directory) throw new Error('unavailable');
          const result =
            body.op === 'create' && typeof body.name === 'string'
              ? { employee: await directory.create(asker, body.name) }
              : body.op === 'assignRole' &&
                  employee &&
                  typeof body.roleKey === 'string'
                ? {
                    membership: await directory.assignRole(
                      asker,
                      employee,
                      body.roleKey,
                      company,
                    ),
                  }
                : body.op === 'revokeRole' &&
                    employee &&
                    typeof body.roleKey === 'string'
                  ? {
                      revoked: await directory.revokeRole(
                        asker,
                        employee,
                        body.roleKey,
                        company,
                      ),
                    }
                  : (body.op === 'stop' ||
                        body.op === 'resume' ||
                        body.op === 'retire') &&
                      employee
                    ? (await directory.setState(asker, employee, body.op),
                      { state: body.op })
                    : body.op === 'settings' &&
                        (body.preset === 'recommended' ||
                          body.preset === 'default')
                      ? {
                          version: await directory.setSettings(
                            asker,
                            employee,
                            body.preset,
                          ),
                        }
                      : body.op === 'list'
                        ? { employees: await directory.list(asker) }
                        : null;
          if (!result) {
            response.statusCode = 400;
            response.end(
              JSON.stringify({ outcome: 'refused', code: 'unknown-op' }),
            );
            return true;
          }
          response.end(JSON.stringify({ outcome: 'done', ...result }));
        } catch (error) {
          response.statusCode = 403;
          response.end(
            JSON.stringify({
              outcome: 'refused',
              code:
                error instanceof Error && 'code' in error
                  ? String(error.code)
                  : 'refused',
            }),
          );
        }
        return true;
      }
      if (action === 'employees') {
        // The AI employees this person may ask (active and not stopped).
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.setHeader('cache-control', 'no-store');
        const employees = options.aiEmployees
          ? await options.aiEmployees
              .list({ headers: request.headers })
              .catch(() => [])
          : [];
        response.end(
          JSON.stringify({
            employees: employees
              .filter((e) => e.status === 'active' && !e.stopped)
              .map((e) => ({ id: e.principalId, name: e.displayName })),
          }),
        );
        return true;
      }
      if (action === 'stop') {
        mine?.running?.abort();
        mine?.pending?.decide(false);
        response.statusCode = 204;
        response.end();
        return true;
      }
      if (action !== 'ask') {
        response.statusCode = 404;
        response.end();
        return true;
      }
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 4_000) {
        response.statusCode = 400;
        response.end();
        return true;
      }
      const company = await pageCompany();
      if (!company) {
        response.statusCode = 200;
        response.setHeader(
          'content-type',
          'application/x-ndjson; charset=utf-8',
        );
        response.end(
          `${JSON.stringify({
            type: 'answer',
            text: 'I cannot tell which company this page is in. Open a page of the company you want me to work in, then ask again.',
            stop: 'no-company',
            links: [],
            usd: 0,
            spentUsd: mine?.meter.usd ?? 0,
          })}\n`,
        );
        return true;
      }
      const asked =
        typeof body.employee === 'string' && body.employee !== ''
          ? body.employee
          : null;
      const same =
        mine &&
        conversations.get(mine.id) === mine &&
        mine.company.companyId === company.companyId &&
        (mine.employee?.principalId ?? null) === asked
          ? mine
          : undefined;
      if (!same && !makeRoom(principalId)) {
        response.statusCode = 429;
        response.end();
        return true;
      }
      let employee: AiEmployeeSession | null = null;
      if (!same && asked) {
        employee = options.aiEmployees
          ? await options.aiEmployees
              .open({ headers: request.headers }, asked, company.companyId)
              .catch(() => null)
          : null;
        if (!employee) {
          response.statusCode = 200;
          response.setHeader(
            'content-type',
            'application/x-ndjson; charset=utf-8',
          );
          response.end(
            `${JSON.stringify({
              type: 'answer',
              text: 'That AI employee cannot work for you here now: it may be stopped, or you may not work in this company. Ask an owner.',
              stop: 'ai-employee-unavailable',
              links: [],
              usd: 0,
              spentUsd: 0,
            })}\n`,
          );
          return true;
        }
      }
      const conversation =
        same ??
        open(
          request,
          principalId,
          company,
          body.startId,
          employee,
          options.companyCalendar
            ? await options.companyCalendar(
                String(request.headers.cookie ?? ''),
                company.companyId,
              )
            : undefined,
          typeof options.immediateEdits === 'function'
            ? await options.immediateEdits(String(request.headers.cookie ?? ''))
            : options.immediateEdits,
        );
      there.asked(conversation.id);
      if (conversation.running) {
        response.statusCode = 409;
        response.end();
        return true;
      }
      response.statusCode = 200;
      response.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
      conversation.transcript.push({ type: 'said', text });
      conversation.step = 'Starting';
      const emit = (event: PanelEvent) => {
        if (event.type === 'step') conversation.step = String(event.label);
        if (
          ['answer', 'error', 'plan', 'decided', 'confirmation'].includes(
            String(event.type),
          )
        )
          conversation.transcript.push(event);
        if (!response.destroyed && !response.writableEnded)
          response.write(`${JSON.stringify(event)}\n`);
      };
      conversation.emit = emit;
      const controller = new AbortController();
      conversation.running = controller;
      emit({
        type: 'conversation',
        id: conversation.id,
        capUsd,
        company: conversation.company.label,
      });
      const before = conversation.session.changes().length;
      try {
        await runTurn(conversation, text, screen, controller);
        conversation.lastUsed = now();
      } catch (error) {
        // An error is an exit path too: what was written is still checked
        // and still offered for Undo.
        await conversation.session.verifyPending().catch(() => []);
        emit({
          type: 'error',
          // SIGNIN-KEY-1: a signed-in person reads no internal message.
          message: options.signedIn
            ? 'The assistant could not finish this. Look at the record before you ask again.'
            : error instanceof Error
              ? error.message
              : 'the assistant failed',
          ...(await didSince(conversation, before)),
        });
      } finally {
        conversation.emit = () => undefined;
        if (conversation.session.changes().length > before)
          conversation.recentStart = before;
        conversation.running = null;
        conversation.pending = null;
        response.end();
      }
      return true;
    },
  };

  async function runTurn(
    conversation: Conversation,
    text: string,
    screen: { surfaceId: string; recordId: string | null } | null,
    controller: AbortController,
  ): Promise<void> {
    const emit = conversation.emit;
    if (conversation.meter.exhausted()) {
      emit({
        type: 'answer',
        text: `This conversation has used its spending limit of USD ${capUsd.toFixed(2)}. Start a new conversation to keep going.`,
        stop: 'spend-cap',
        links: [],
        usd: 0,
        spentUsd: conversation.meter.usd,
      });
      return;
    }
    const offered = await options.model(text, conversation.cookie);
    // SIGNIN-KEY-1: the company's limit stops a turn in its own words.
    let limit: AssistantSpendingStop | undefined;
    const model =
      'unavailable' in offered
        ? offered
        : {
            ...offered,
            next: (request: Parameters<ModelAdapter['next']>[0]) =>
              offered.next(request).catch((error: unknown) => {
                if (error instanceof AssistantSpendingStop) limit = error;
                throw error;
              }),
          };
    if ('unavailable' in model) {
      emit({
        type: 'answer',
        text: model.unavailable,
        stop: 'unavailable',
        links: [],
        usd: 0,
        spentUsd: conversation.meter.usd,
      });
      return;
    }
    const changeBefore = conversation.session.changes().length;
    emit({ type: 'step', label: 'Reading the screen' });
    const preamble = await agentPreamble(conversation.session, screen);
    const run = await runOperationsAgent({
      maximumTurns: MOST_TURNS,
      model,
      executeAfterApproval: true,
      session: conversation.session,
      request: text,
      meter:
        !options.prices && model.modelId === SONNET_MODEL
          ? conversation.meter.atPrices(SONNET_PRICES)
          : conversation.meter,
      preamble,
      history: conversation.history,
      ...(conversation.historySystem === undefined
        ? {}
        : { historySystem: conversation.historySystem }),
      signal: controller.signal,
      onEvent: (event) => {
        const label = stepLabel(event);
        if (label) emit({ type: 'step', label });
        if (event.kind === 'delta') emit({ type: 'delta', text: event.text });
        if (event.kind === 'text') emit({ type: 'text', text: event.text });
      },
    });
    conversation.history = run.conversation;
    conversation.historySystem = run.system;
    // Whatever cut the model off (Stop, a handoff, a cap), the host reads
    // back every write of this turn that the model did not verify.
    const checked = await conversation.session.verifyPending();
    const unverified = checked.filter((entry) => !entry.verified).length;
    const answerLinks = await links(conversation, run.answer);
    // The typed handoff only (X11); the drafter gets the person's own words.
    if (run.handoff) {
      emit({ type: 'step', label: 'Drafting the change' });
      const beforeDraft = conversation.meter.usd;
      const drafted = await handOff(
        options,
        conversation,
        capUsd,
        text,
        controller.signal,
      );
      emit({
        type: 'answer',
        ...drafted,
        stop: 'handoff',
        links: answerLinks,
        ...(await didSince(conversation, changeBefore)),
        // The draft's own model calls count toward this turn and the cap.
        usd: run.usd + (conversation.meter.usd - beforeDraft),
        spentUsd: conversation.meter.usd,
      });
      return;
    }
    emit({
      type: 'answer',
      text: limit
        ? limit.message
        : run.stop === 'spend-cap'
          ? `This request exceeds the conversation’s remaining budget. Try a shorter request or start a new conversation.`
          : run.stop === 'stopped'
            ? `Stopped. Nothing more will run; anything already done stays done${checked.length > 0 ? ` and was checked${unverified > 0 ? ` (${String(unverified)} check(s) did not confirm it; look at the records)` : ''}` : ''}.`
            : run.answer || '(no answer)',
      stop: limit ? limit.reason : run.stop,
      links: answerLinks,
      ...(await didSince(conversation, changeBefore)),
      usd: run.usd,
      spentUsd: conversation.meter.usd,
    });
  }

  async function askThePerson(
    conversation: Conversation,
    plan: PlanForApproval,
  ): Promise<boolean> {
    const surfaces = await conversationSurfaces(conversation);
    const digest = planDigest(plan, conversation.company.companyId);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => decide(false), DECISION_TIMEOUT_MS);
      const decide = (approved: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (conversation.pending?.planId === plan.planId)
          conversation.pending = null;
        conversation.emit({
          type: 'decided',
          planId: plan.planId,
          approved,
        });
        resolve(approved);
      };
      if (conversation.running?.signal.aborted) {
        decide(false);
        return;
      }
      const card = planCard(plan, digest, conversation.company.label, {
        surfaces,
        companyId: conversation.company.companyId,
      });
      conversation.pending = { planId: plan.planId, digest, card, decide };
      conversation.emit(card);
    });
  }

  async function didSince(conversation: Conversation, start: number) {
    const receipts = conversation.session.changes().slice(start);
    if (!receipts.length) return { changes: [], did: null };
    return linkedChanges(
      receipts,
      await conversationSurfaces(conversation),
      conversation.company.companyId,
    );
  }
  function conversationSurfaces(conversation: Conversation) {
    return options.runtime.entry
      .run({ headers: { cookie: conversation.cookie } }, (view) =>
        Promise.resolve(detailSurfaces(view.projections)),
      )
      .catch(() => new Map<string, DetailSurface>());
  }

  /** Records read or written, as links: written ones and those the answer names. */
  async function links(
    conversation: Conversation,
    answer: string,
  ): Promise<{ href: string; label: string; wrote: boolean }[]> {
    const touched = namedRecords(conversation.session, answer);
    if (touched.length === 0) return [];
    return recordLinks(
      touched,
      await conversationSurfaces(conversation),
      conversation.company.companyId,
    );
  }
}

/**
 * The person's own words go to the customization lane's AI draft, charged
 * to this conversation's cap and ended by its Stop (X13).
 */
export async function handOff(
  options: Pick<AssistantEndpointOptions, 'customize' | 'signedIn'>,
  { meter, cookie }: { readonly meter: SpendMeter; readonly cookie: string },
  capUsd: number,
  request: string,
  signal: AbortSignal,
): Promise<{ text: string; draft?: { diff: string; setup?: ToldSetUp } }> {
  if (!options.customize)
    return {
      text: options.signedIn
        ? 'That is a change to the application, not to your records, and I cannot make it from here. Somebody who may change the application can draft it on the page of a record, where they design new fields and records.'
        : 'That is a change to the application, not to your records. Make it on the Customize screen.',
    };
  if (meter.exhausted())
    return {
      text: `That is a change to the application, and this conversation has used its spending limit of USD ${capUsd.toFixed(2)}, so it was not drafted. Make it on the Customize screen.`,
    };
  try {
    const drafted = await (
      await options.customize()
    ).draftFromRequest(request, { meter, signal }, cookie);
    if (drafted.status === 'drafted' && 'renderedDiff' in drafted)
      return {
        text: `That is a change to the application. I drafted it${drafted.reused ? ' (the same draft already existed)' : ''}; nothing is live yet. Read the change below, then approve and activate it on the Customize screen.${(drafted.assumed ?? []).map((words) => ` ${words}`).join('')}${setEffectsText(drafted.changeSet)}${drafted.setup ? ` ${setupSentences(drafted.setup).join(' ')}` : ''}`,
        draft: {
          diff: drafted.renderedDiff,
          ...(drafted.setup && { setup: drafted.setup }),
        },
      };
    return {
      text: `That is a change to the application, and it could not be drafted: ${'message' in drafted ? drafted.message : drafted.status}.${'memberIndex' in drafted && drafted.memberIndex !== undefined ? ` Change ${String(drafted.memberIndex + 1)} of the set${drafted.memberTitle ? ` (${drafted.memberTitle})` : ''} was refused, so none of the set was drafted.` : ''} Nothing was changed.`,
    };
  } catch (error) {
    return {
      text: `That is a change to the application, and drafting it failed: ${error instanceof Error ? error.message : String(error)}. Nothing was changed.`,
    };
  }
}

/** What the person reads before their yes. */
export function planCard(
  plan: PlanForApproval,
  digest: string,
  company: string,
  pages: {
    readonly surfaces: ReadonlyMap<string, DetailSurface>;
    readonly companyId: string;
  },
): PanelEvent {
  return {
    type: 'plan',
    planId: plan.planId,
    digest,
    // The company the yes acts in, by name (X9).
    company,
    reasons: plan.reasons ?? [],
    more: plan.more ?? [],
    ...(plan.moreTitle ? { moreTitle: plan.moreTitle } : {}),
    // Exactly what the yes covers: the operation, the record it acts on
    // (as the host read it), and every bound input, arguments included.
    steps: plan.steps.map((step) => {
      const page = pages.surfaces.get(step.targetEntityId ?? '');
      return {
        text: step.operationLabel
          ? `${step.operationLabel}: ${step.effect}`
          : `${step.effect.charAt(0).toUpperCase()}${step.effect.slice(1)}`,
        // By its number and name, with its page to look at; never by its id.
        target:
          step.href || step.targetText === undefined
            ? step.targetLabel
            : step.targetText,
        ...(page
          ? { href: recordHref(page, step.target, pages.companyId) }
          : {}),
        ...(step.href ? { href: step.href } : {}),
        ...(step.review ? { review: step.review } : {}),
        inputs: inputRows(step.inputs, step.fieldKinds ?? {}),
        // AI-SEND-1: an act of the catalogue, with the review of its engine.
        ...(step.facts ? { facts: step.facts, follows: step.follows } : {}),
      };
    }),
  };
}

/** Changes with the page of each record. */
export function linkedChanges(
  receipts: ReturnType<OperationsAgentSession['changes']>,
  surfaces: ReadonlyMap<string, DetailSurface>,
  companyId: string,
) {
  const changes = receipts.map((change) => {
    const surface = surfaces.get(change.entity);
    return {
      ...change,
      ...(surface
        ? { href: recordHref(surface, change.recordId, companyId) }
        : {}),
    };
  });
  return { changes, did: changes.at(-1) };
}

/** The records written, and those the answer names. */
export const namedRecords = (
  session: OperationsAgentSession,
  answer: string,
): TouchedRecord[] =>
  session
    .touchedRecords()
    .filter(
      (record) =>
        record.wrote ||
        (record.label !== null && answer.includes(record.label)),
    )
    .slice(-8);

export function recordLinks(
  touched: ReturnType<typeof namedRecords>,
  surfaces: ReadonlyMap<string, DetailSurface>,
  companyId: string,
): { href: string; label: string; wrote: boolean }[] {
  return touched.flatMap((record) => {
    const surface = surfaces.get(record.entityId);
    if (!surface) return [];
    return [
      {
        // A company-owned record's page names the conversation's company.
        href: recordHref(surface, record.recordId, companyId),
        label: record.label ?? local(record.entityId).replaceAll('_', ' '),
        wrote: record.wrote,
      },
    ];
  });
}

function recordHref(
  surface: DetailSurface,
  recordId: string,
  company: string,
): string {
  const params = new URLSearchParams({
    surface: surface.surfaceId,
    record: recordId,
  });
  if (surface.companyParameter) params.set(surface.companyParameter, company);
  return '/?' + params.toString();
}
export interface DetailSurface {
  readonly surfaceId: string;
  /** Its query's company parameter, when the record is company-owned. */
  readonly companyParameter: string | null;
}

/** The record page of each record type: its `<type>_detail` surface. */
export function detailSurfaces(projections: {
  surface: { payload: unknown };
  query: { payload: unknown };
}): Map<string, DetailSurface> {
  const queries = new Map(
    (
      (
        projections.query.payload as {
          queries?: readonly {
            queryId: string;
            sourceEntityId: string;
            legalEntityScope?: { operand?: { parameterId?: string } } | null;
          }[];
        }
      ).queries ?? []
    ).map((query) => [query.queryId, query]),
  );
  const out = new Map<string, DetailSurface>();
  for (const surface of (
    projections.surface.payload as {
      surfaces?: readonly {
        surfaceId: string;
        archetype: string;
        dataSourceQueryId?: string;
      }[];
    }
  ).surfaces ?? []) {
    const query = surface.dataSourceQueryId
      ? queries.get(surface.dataSourceQueryId)
      : undefined;
    const entity = query?.sourceEntityId;
    if (
      entity &&
      surface.archetype === 'record' &&
      local(surface.surfaceId) === `${local(entity)}_detail`
    )
      out.set(entity, {
        surfaceId: surface.surfaceId,
        companyParameter: query.legalEntityScope?.operand?.parameterId ?? null,
      });
  }
  return out;
}

/** What the panel shows while a run works: one short plain label. */
export function stepLabel(event: AgentEvent): string | null {
  if (event.kind === 'thinking') return 'Thinking';
  if (event.kind !== 'tool') return null;
  const input = (event.input ?? {}) as Record<string, unknown>;
  switch (event.name) {
    case 'erp_discover':
      return input.mode === 'resolve' && typeof input.search === 'string'
        ? `Looking up "${input.search.slice(0, 40)}"`
        : 'Checking what the system can do';
    case 'erp_query':
      return typeof input.queryId === 'string'
        ? `Reading ${local(input.queryId).replaceAll('_', ' ')}`
        : 'Reading records';
    case 'erp_plan':
      return 'Preparing the change';
    case 'erp_execute':
      return 'Making the change';
    case 'erp_verify':
      return 'Checking the result';
    default:
      return null;
  }
}

function inputRows(
  inputs: Readonly<Record<string, unknown>>,
  fieldKinds: Readonly<Record<string, string>>,
): { field: string; type: string; value: string }[] {
  return ['values', 'patch', 'relations', 'arguments'].flatMap((bag) => {
    const values = inputs[bag];
    if (!values || typeof values !== 'object' || Array.isArray(values))
      return [];
    return Object.entries(values).map(([id, value]) => {
      const field = local(id)
        .replaceAll('_', ' ')
        .replace(/([a-z])([A-Z])/gu, '$1 $2')
        .toLowerCase();
      if (value === null) return { field, type: 'clear', value: 'clears' };
      if (typeof value === 'object' && 'fromStep' in value)
        return {
          field,
          type: 'record',
          value: `the record step ${String(value.fromStep)} makes`,
        };
      const kind = fieldKinds[id];
      if (kind === 'enumFieldType')
        return {
          field,
          type: 'choice',
          value: local(String(value)).replaceAll('_', ' '),
        };
      if (kind === 'reference' || bag === 'relations')
        return { field, type: 'record', value: String(value) };
      if (
        [
          'moneyFieldType',
          'quantityFieldType',
          'exactDecimalFieldType',
          'integerFieldType',
        ].includes(kind ?? '')
      )
        return {
          field,
          type: kind === 'integerFieldType' ? 'integer' : 'decimal',
          value: String(value),
        };
      const type = kind
        ? kind.replace(/FieldType$/u, '')
        : typeof value === 'string'
          ? 'text'
          : typeof value;
      return {
        field,
        type,
        value: JSON.stringify(value).replace(
          /[\p{Cf}\p{Zl}\p{Zp}]/gu,
          (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`,
        ),
      };
    });
  });
}

function planDigest(plan: PlanForApproval, companyId: string): string {
  return createHash('sha256')
    .update(
      JSON.stringify({ companyId, planId: plan.planId, steps: plan.steps }),
    )
    .digest('hex');
}

function screenOf(
  value: unknown,
): { surfaceId: string; recordId: string | null; page?: string } | null {
  if (typeof value !== 'object' || value === null) return null;
  const screen = value as {
    surfaceId?: unknown;
    recordId?: unknown;
    page?: unknown;
  };
  // A page of the company's own is about no list: it says what it is called.
  const page =
    typeof screen.page === 'string' ? screen.page.trim().slice(0, 80) : '';
  const surfaceId =
    typeof screen.surfaceId === 'string' ? screen.surfaceId : '';
  if ((!surfaceId && !page) || surfaceId.length > 200) return null;
  return {
    surfaceId,
    ...(page && { page }),
    recordId:
      typeof screen.recordId === 'string' && screen.recordId.length <= 64
        ? screen.recordId
        : null,
  };
}

function local(id: string): string {
  const afterColon = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
  const dot = afterColon.indexOf('.');
  return dot >= 0 ? afterColon.slice(dot + 1) : afterColon;
}

function sameOrigin(
  request: IncomingMessage,
  authorities: readonly string[] | null,
): boolean {
  if (request.headers['x-northstar-assistant'] !== '1') return false;
  // End review X10: the request must name this server's own loopback
  // authority before any fetch metadata or Origin is trusted; a rebound
  // hostname carries "same-origin" for itself, not for us.
  if (
    authorities !== null &&
    !authorities.includes(String(request.headers.host ?? '').toLowerCase())
  )
    return false;
  const site = request.headers['sec-fetch-site'];
  if (site === 'same-origin') return true;
  if (site !== undefined) return false;
  const origin = request.headers.origin;
  if (typeof origin !== 'string') return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/** What the person's computer calls the file; a header holds no other letters. */
function nameOf(header: string | string[] | undefined): string {
  try {
    return decodeURIComponent(String(header ?? '')).trim();
  } catch {
    return '';
  }
}

/** The bytes of a file; null: it is too large. */
async function readFile(request: IncomingMessage): Promise<Uint8Array | null> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk as string);
    bytes += buffer.byteLength;
    // Read to its end all the same, so that the answer arrives.
    if (bytes <= FILE_ROWS_LIMITS.bytes) chunks.push(buffer);
    else if (bytes > 4 * FILE_ROWS_LIMITS.bytes) return null;
  }
  return bytes > FILE_ROWS_LIMITS.bytes ? null : Buffer.concat(chunks);
}

async function readJson(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  if (
    !String(request.headers['content-type'] ?? '').startsWith(
      'application/json',
    )
  )
    return {};
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk as string);
    bytes += buffer.byteLength;
    if (bytes > 32 * 1024) return {};
    chunks.push(buffer);
  }
  try {
    const parsed = JSON.parse(
      Buffer.concat(chunks).toString('utf8'),
    ) as unknown;
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The Host header values a loopback server at `host:port` is reached by. */
export function loopbackAuthorities(host: string, port: number): string[] {
  const names = new Set([
    host.toLowerCase(),
    '127.0.0.1',
    'localhost',
    '[::1]',
  ]);
  if (host === '::1') names.add('[::1]');
  return [...names]
    .filter((name) => name !== '::1')
    .flatMap((name) =>
      port === 80 ? [name, `${name}:80`] : [`${name}:${String(port)}`],
    );
}
