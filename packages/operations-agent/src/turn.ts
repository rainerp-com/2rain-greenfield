/**
 * AI-BASE-1: one call of the model, as a unit of its own.
 *
 * What the model says is one entry of the conversation, and the tools it asks
 * for are done after it. So a loop can write the entry down before it does a
 * tool, and another process can take up the tools that are still open. Both
 * loops use it: `runOperationsAgent`, which lives in one process, and the
 * worker of a run (`run-worker.ts`).
 *
 * No AI service is named here: the adapter is handed in.
 */
import { isRecord } from './catalog.js';
import {
  CALL_OUTPUT_CEILING,
  estimateInputTokens,
  meteredNext,
  SpendCapReached,
  type SpendMeter,
} from './metering.js';
import type { ConversationEntry, ModelAdapter, ModelUsage } from './model.js';
import { OPERATIONS_AGENT_TOOLS, type ModelToolDefinition } from './tools.js';

export type AgentEvent =
  | {
      readonly kind: 'model';
      readonly messages: number;
      readonly stop: string;
      readonly usage: ModelUsage;
      readonly usd: number;
    }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'delta'; readonly text: string }
  | { readonly kind: 'thinking' }
  | { readonly kind: 'tool'; readonly name: string; readonly input: unknown }
  | {
      readonly kind: 'result';
      readonly name: string;
      readonly isError: boolean;
      readonly content: unknown;
    };

export type SaidEntry = Extract<ConversationEntry, { role: 'assistant' }>;

export interface ModelStep {
  /** What it said, as history keeps it; `null` when no reply came. */
  readonly entry: SaidEntry | null;
  readonly usage: ModelUsage | null;
  readonly usd: number;
  /** `tools`: do what it asks for, then ask it again. Else it ends here. */
  readonly next:
    | 'tools'
    | 'answered'
    | 'refusal'
    | 'spend-cap'
    | 'model-error'
    | 'stopped'
    /** The limit left no room for this call: nothing was sent. */
    | 'no-room';
  readonly answer: string;
  readonly error?: string;
}

export interface ModelStepOptions {
  readonly model: ModelAdapter;
  readonly meter: SpendMeter;
  readonly system: string;
  readonly conversation: readonly ConversationEntry[];
  /** Absent: the five that reach the business. */
  readonly tools?: readonly ModelToolDefinition[];
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: AgentEvent) => void;
}

const OVER_LIMIT = 'Stopped: the run reached its spend cap.';

export async function askModel(options: ModelStepOptions): Promise<ModelStep> {
  const { model, meter, system, conversation, signal, onEvent } = options;
  const before = meter.usd;
  onEvent?.({ kind: 'thinking' });
  let reply: Awaited<ReturnType<typeof meteredNext>>;
  try {
    reply = await meteredNext(model, meter, {
      system,
      tools: options.tools ?? OPERATIONS_AGENT_TOOLS,
      conversation,
      ...(signal ? { signal } : {}),
      ...(onEvent
        ? { onText: (text: string) => onEvent({ kind: 'delta', text }) }
        : {}),
    });
  } catch (error) {
    const none = { entry: null, usage: null, usd: meter.usd - before };
    if (signal?.aborted)
      return { ...none, next: 'stopped', answer: 'Stopped by the person.' };
    if (error instanceof SpendCapReached)
      return { ...none, next: 'no-room', answer: OVER_LIMIT };
    return {
      ...none,
      next: 'model-error',
      answer: 'Stopped: the model call failed.',
      error:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : 'model call failed',
    };
  }
  const { turn, usd, maxOutputTokens } = reply;
  onEvent?.({
    kind: 'model',
    messages: conversation.length,
    stop: turn.stop,
    usage: turn.usage,
    usd,
  });
  const said = { usage: turn.usage, usd };
  if (turn.stop === 'limit' && turn.toolCalls.length > 0) {
    // Cut off at its output limit: its tool calls may be truncated and are
    // never run, and history keeps only its text, so no tool call waits
    // for a result on the next turn (end review X13).
    const cut: SaidEntry = {
      role: 'assistant',
      text: turn.text || '(cut off)',
      toolCalls: [],
    };
    return maxOutputTokens !== undefined &&
      maxOutputTokens < CALL_OUTPUT_CEILING
      ? { ...said, entry: cut, next: 'spend-cap', answer: OVER_LIMIT }
      : {
          ...said,
          entry: cut,
          next: 'model-error',
          answer: 'Stopped: the model reply was cut off.',
          error: 'the reply reached its output limit inside a tool call',
        };
  }
  const entry: SaidEntry = {
    role: 'assistant',
    text: turn.text,
    toolCalls: turn.toolCalls,
    ...(turn.providerContent !== undefined
      ? { providerContent: turn.providerContent }
      : {}),
  };
  if (turn.text) onEvent?.({ kind: 'text', text: turn.text });
  return {
    ...said,
    entry,
    next:
      turn.stop === 'refusal'
        ? 'refusal'
        : turn.toolCalls.length === 0
          ? 'answered'
          : 'tools',
    answer: turn.text,
  };
}

/**
 * The conversation without its oldest exchanges, if their replay would crowd
 * out the newest request. What is kept was reasoned about after what was cut,
 * so its reasoning goes too.
 */
export function fitConversation(
  conversation: readonly ConversationEntry[],
  system: string,
  meter: SpendMeter,
  tools: readonly ModelToolDefinition[] = OPERATIONS_AGENT_TOOLS,
): ConversationEntry[] {
  const kept = [...conversation];
  let trimmed = false;
  while (
    kept.length > 1 &&
    meter.outputBudget(
      estimateInputTokens({
        system,
        tools,
        conversation: kept,
      }),
    ) === 0
  ) {
    const next = kept.findIndex((entry, i) => i > 0 && entry.role === 'user');
    if (next < 0) break;
    kept.splice(0, next);
    trimmed = true;
  }
  return trimmed ? withoutReasoning(kept) : kept;
}

/**
 * The history with the provider's reasoning blocks removed (Anthropic
 * `thinking` and `redacted_thinking`); text and tool calls are kept. Used
 * whenever the replayed prefix is no longer the one the reasoning followed.
 */
export function withoutReasoning(
  entries: readonly ConversationEntry[],
): ConversationEntry[] {
  return entries.map((entry) => {
    if (entry.role !== 'assistant' || !Array.isArray(entry.providerContent))
      return entry;
    const content = (entry.providerContent as unknown[]).filter(
      (block) =>
        !(
          isRecord(block) &&
          (block.type === 'thinking' || block.type === 'redacted_thinking')
        ),
    );
    if (content.length === entry.providerContent.length) return entry;
    return content.length > 0
      ? { ...entry, providerContent: content }
      : {
          role: 'assistant',
          text: entry.text || '(no reply)',
          toolCalls: entry.toolCalls,
        };
  });
}
