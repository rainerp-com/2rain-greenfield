/**
 * The agent loop: the model proposes tool calls, the session runs them, and
 * the loop stops on a final answer, the spend cap, a turn limit where the
 * caller sets one, or when the same answers come back again and again. The cap is
 * checked before every model call, so a run never starts a call once its
 * spend has reached the cap.
 */
import type { ConversationEntry, ModelAdapter, ModelUsage } from './model.js';
import { isRecord } from './catalog.js';
import type { SpendMeter } from './metering.js';
import { goesRound, RUN_LIMITS } from './run-state.js';
import type { AgentScreen, OperationsAgentSession } from './session.js';
import {
  MANY_AT_ONCE_PROMPT,
  OPERATIONS_AGENT_SYSTEM_PROMPT,
  operationsAgentTools,
  SAID_ENTRIES_PROMPT,
} from './tools.js';
import {
  askModel,
  fitConversation,
  withoutReasoning,
  type AgentEvent,
} from './turn.js';

export interface AgentRunResult {
  readonly answer: string;
  readonly stop:
    | 'answered'
    | 'turn-limit'
    /** The same answers again and again, also after another way was asked for. */
    | 'going-round'
    | 'spend-cap'
    | 'refusal'
    | 'model-error'
    | 'stopped';
  readonly turns: number;
  readonly toolCalls: number;
  readonly usage: ModelUsage;
  readonly usd: number;
  readonly conversation: readonly ConversationEntry[];
  /** The system prompt `conversation` was produced under (`historySystem`). */
  readonly system: string;
  /** Wall time of the run on a monotonic clock, in seconds. */
  readonly seconds: number;
  readonly error?: string;
  /**
   * A standalone erp_plan customization intent directed to the drafting lane.
   */
  readonly handoff?: { readonly change: string };
}

export interface AgentRunOptions {
  readonly model: ModelAdapter;
  readonly session: OperationsAgentSession;
  readonly request: string;
  readonly meter: SpendMeter;
  /** Only where the caller wants one: without it the work decides. */
  readonly maximumTurns?: number;
  /** Complete a person's approved card in the host before requesting a summary. */
  readonly executeAfterApproval?: boolean;
  readonly onEvent?: (event: AgentEvent) => void;
  /**
   * The session's preamble (`agentPreamble`): the business map, appended to
   * the system prompt and cached with it, and this turn's context, sent with
   * the request. Without it the model starts from the bare prompt.
   */
  readonly preamble?: AgentPreamble;
  /** Earlier turns of the same conversation, replayed unchanged. */
  readonly history?: readonly ConversationEntry[];
  /**
   * The system prompt `history` was produced under (the previous result's
   * `system`). When it differs from this turn's, or is absent, the history
   * is replayed without its reasoning blocks.
   */
  readonly historySystem?: string;
  /** The person's Stop: no model or tool call starts after it fires. */
  readonly signal?: AbortSignal;
}

export interface AgentPreamble {
  readonly businessMap: string;
  readonly turnContext: string;
  /** BULK-1: jobs over many records are open here, so the model is told. */
  readonly manyAtOnce?: boolean;
  /** SAY-ENTRY-1: entries are made from words here. */
  readonly saysEntries?: boolean;
}

/**
 * The business map and the turn's context for one acting person, read
 * through their session (so filtered by their eligibility now).
 */
export async function agentPreamble(
  session: OperationsAgentSession,
  screen?: AgentScreen | null,
): Promise<AgentPreamble> {
  const [businessMap, turnContext] = await Promise.all([
    session.businessMap(),
    session.turnContext(screen),
  ]);
  return {
    businessMap,
    turnContext,
    manyAtOnce: session.manyAtOnce,
    saysEntries: session.saysEntries,
  };
}

/** The system prompt the model is given, with the map when there is one. */
export function systemPrompt(preamble?: AgentPreamble): string {
  const how = [
    OPERATIONS_AGENT_SYSTEM_PROMPT,
    ...(preamble?.manyAtOnce ? [MANY_AT_ONCE_PROMPT] : []),
    ...(preamble?.saysEntries ? [SAID_ENTRIES_PROMPT] : []),
  ].join('\n\n');
  return preamble?.businessMap
    ? `${how}\n\n# Business map (what you may read and do; ! = the person must confirm)\n${BUSINESS_MAP_LEGEND}\n${preamble.businessMap}`
    : how;
}

const BUSINESS_MAP_LEGEND =
  'Each "## name" is a record type with its states. "read:" lists queries as id[type] (by = what resolve matches on; views = preset list views by id). Each "- id: does" is an operation; values/patch list writable fields (* required, (a|b) options, :kind otherwise text). A field, option, relation or view is written here without its record type\'s prefix; use it as written or as its full id. "screen" lines are the steps a screen button runs, with where each input comes from.';

export async function runOperationsAgent(
  options: AgentRunOptions,
): Promise<AgentRunResult> {
  const system = [
    systemPrompt(options.preamble),
    ...(options.executeAfterApproval
      ? [
          "After the person's yes the host immediately executes and verifies that plan. Its tool result contains execution and verification. Do not execute it again. Report the verified change in one line, or explain what stopped. If more of the person's request remains, continue from the observed result.",
        ]
      : []),
  ].join('\n');
  // A replayed reasoning block is bound to the exact system prompt and
  // history it was produced after (AI-RELY-1 task 0: the provider then
  // serves it stale, or rejects the request where the check is enforced).
  // A rebuilt prompt (a release or permission change) replays the history
  // without its reasoning.
  const history = options.history ?? [];
  const conversation: ConversationEntry[] = [
    ...(options.historySystem === system ? history : withoutReasoning(history)),
    {
      role: 'user',
      text: options.preamble?.turnContext
        ? `${options.request}\n\n${options.preamble.turnContext}`
        : options.request,
    },
  ];
  // The person's own words: currencies they name are theirs to use.
  if (typeof options.session.noteRequest === 'function')
    options.session.noteRequest(options.request);
  // What the host can do decides what the model is told that it can do.
  const tools =
    options.session.tools ??
    operationsAgentTools(
      options.preamble?.manyAtOnce,
      false,
      false,
      options.preamble?.saysEntries,
    );
  // Remove complete old exchanges if their replay would crowd out this request.
  conversation.splice(
    0,
    conversation.length,
    ...fitConversation(conversation, system, options.meter, tools),
  );
  const historyLength = conversation.length - 1;
  const started = performance.now();
  const usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  const startUsd = options.meter.usd;
  let toolCalls = 0;
  let turns = 0;
  const finish = (
    stop: AgentRunResult['stop'],
    answer: string,
    error?: string,
  ): AgentRunResult => {
    return {
      answer,
      stop,
      turns,
      toolCalls,
      usage: { ...usage },
      usd: options.meter.usd - startUsd,
      conversation,
      system,
      seconds: (performance.now() - started) / 1000,
      ...(error ? { error } : {}),
    };
  };
  const invoke = async (name: string, input: unknown) => {
    toolCalls += 1;
    options.onEvent?.({ kind: 'tool', name, input });
    const outcome = await options.session.call(
      name,
      input,
      options.signal ? { signal: options.signal } : {},
    );
    options.onEvent?.({ kind: 'result', name, ...outcome });
    return outcome;
  };
  const maximumTurns = options.maximumTurns ?? Infinity;
  /** The last calls with what came back, and how many brought nothing new. */
  const seen: string[] = [];
  let same = 0;
  while (turns < maximumTurns) {
    if (options.signal?.aborted)
      return finish('stopped', 'Stopped by the person.');
    if (options.meter.exhausted())
      return finish('spend-cap', 'Stopped: the run reached its spend cap.');
    turns += 1;
    const step = await askModel({
      model: options.model,
      meter: options.meter,
      system,
      tools,
      conversation,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    });
    if (step.usage) {
      usage.inputTokens += step.usage.inputTokens;
      usage.outputTokens += step.usage.outputTokens;
      usage.cacheReadTokens += step.usage.cacheReadTokens;
      usage.cacheWriteTokens += step.usage.cacheWriteTokens;
    }
    if (step.next === 'no-room') {
      if (turns === 1) conversation.splice(historyLength);
      return finish('spend-cap', step.answer);
    }
    if (step.entry) conversation.push(step.entry);
    if (step.next !== 'tools')
      return finish(step.next, step.answer, step.error);
    const results = [];
    let customization = false;
    for (const call of step.entry!.toolCalls) {
      if (options.signal?.aborted) {
        // Every tool_use needs its result before the next model call.
        results.push({
          id: call.id,
          content: JSON.stringify({ error: 'stopped by the person' }),
          isError: true,
        });
        continue;
      }
      const approvalIndex =
        options.executeAfterApproval && call.name === 'erp_plan'
          ? options.session.approvals.length
          : undefined;
      const outcome = await invoke(call.name, call.input);
      if (
        step.entry!.toolCalls.length === 1 &&
        call.name === 'erp_plan' &&
        !outcome.isError &&
        isRecord(outcome.content) &&
        outcome.content.outcome === 'customization-request'
      )
        customization = true;
      // Only the approval produced by this call may start a host execution.
      // The raw erp_plan remains non-mutating; risk-class approvals retain Undo.
      const grant =
        approvalIndex === undefined
          ? undefined
          : options.session.approvals[approvalIndex];
      let content = outcome.content;
      if (
        grant?.approved &&
        grant.by === 'person' &&
        !options.signal?.aborted
      ) {
        const execution = await invoke('erp_execute', {
          planId: grant.planId,
          executionIdempotencyKey: grant.planId,
        });
        // Even on Stop or a partial failure, verify the writes that did commit.
        const verification = await invoke('erp_verify', {
          operationSessionId: grant.planId,
        });
        content = {
          planId: grant.planId,
          approval: 'approved by the person',
          execution: execution.content,
          verification: verification.content,
        };
      }
      const answer = JSON.stringify(content);
      const one = `${call.name}\n${JSON.stringify(call.input ?? null)}\n${answer}`;
      same = seen.includes(one) ? same + 1 : 0;
      seen.push(one);
      if (seen.length > 40) seen.shift();
      results.push({
        id: call.id,
        content:
          same < RUN_LIMITS.same
            ? answer
            : JSON.stringify({ answer: content, host: goesRound(same) }),
        isError: outcome.isError,
      });
    }
    conversation.push({ role: 'tool', results });
    if (customization && !options.signal?.aborted)
      return {
        ...finish('answered', 'Customization requested.'),
        handoff: { change: options.request },
      };
    if (options.signal?.aborted)
      return finish('stopped', 'Stopped by the person.');
    if (same >= RUN_LIMITS.circle)
      return finish(
        'going-round',
        'I do not get further: the same answer comes back each time. Tell me how to go on, or what I am missing.',
      );
  }
  return finish('turn-limit', 'Stopped: the run reached its turn limit.');
}
