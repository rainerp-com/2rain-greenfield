/**
 * The one adapter interface every model provider sits behind, and the
 * scripted fake model tests and CI use. A provider's SDK is imported only by
 * its adapter file in this package.
 */
import type { ModelToolDefinition } from './tools.js';

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

export type ConversationEntry =
  | { readonly role: 'user'; readonly text: string }
  | {
      readonly role: 'assistant';
      readonly text: string;
      readonly toolCalls: readonly ToolCall[];
      /** The provider's own content, replayed unchanged (thinking blocks). */
      readonly providerContent?: unknown;
    }
  | {
      readonly role: 'tool';
      readonly results: readonly {
        readonly id: string;
        readonly content: string;
        readonly isError: boolean;
      }[];
    };

export interface ModelUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
}

export interface ModelTurn {
  readonly text: string;
  readonly toolCalls: readonly ToolCall[];
  readonly stop: 'end' | 'tools' | 'limit' | 'refusal';
  readonly usage: ModelUsage;
  readonly providerContent?: unknown;
}

export interface ModelAdapter {
  /** The provider's model id, e.g. `claude-opus-5-5`. */
  readonly modelId: string;
  next(request: {
    readonly system: string;
    readonly tools: readonly ModelToolDefinition[];
    readonly conversation: readonly ConversationEntry[];
    /** Aborts the call (the panel's Stop). */
    readonly signal?: AbortSignal;
    /** Reply text as it is generated, for a live panel. */
    readonly onText?: (delta: string) => void;
    /**
     * The most output (thinking included) this call may produce: what is
     * left of the spend cap. The adapter uses the smaller of this and its own.
     */
    readonly maxOutputTokens?: number;
  }): Promise<ModelTurn>;
  /**
   * FILL-FROM-FILE: one tool-free structured read of files (no tools, so the
   * model can neither query nor act). Absent on a provider that cannot read
   * files; the caller then says so.
   */
  read?(request: FileReadRequest): Promise<FileReadTurn>;
}

/** One content part of a file read; base64 bytes, never a URL. */
export type FileReadPart =
  | {
      readonly kind: 'document';
      readonly mediaType: 'application/pdf';
      readonly data: string;
    }
  | {
      readonly kind: 'image';
      readonly mediaType: 'image/jpeg' | 'image/png';
      readonly data: string;
    }
  | { readonly kind: 'text'; readonly text: string };

export interface FileReadRequest {
  readonly system: string;
  readonly parts: readonly FileReadPart[];
  /** The JSON schema the reply must follow (structured output). */
  readonly schema: Record<string, unknown>;
  readonly signal?: AbortSignal;
  /** Reply JSON as it is generated, for proposals on screen while reading. */
  readonly onText?: (delta: string) => void;
  readonly maxOutputTokens?: number;
}

export interface FileReadTurn {
  readonly text: string;
  readonly stop: 'end' | 'limit' | 'refusal';
  readonly usage: ModelUsage;
}

/**
 * A scripted file reader for tests and CI (no network): each call returns the
 * next scripted reply, streamed to `onText` in small pieces, and records the
 * request it was given so a test can see what the model would have seen.
 */
export function scriptedReader(
  replies: readonly (string | ((request: FileReadRequest) => string))[],
  modelId = 'scripted-reader',
): ModelAdapter & {
  readonly requests: FileReadRequest[];
} {
  const requests: FileReadRequest[] = [];
  return {
    modelId,
    requests,
    next: () =>
      Promise.resolve({
        text: 'This scripted model only reads files.',
        toolCalls: [],
        stop: 'end',
        usage: zeroUsage,
      }),
    read(request) {
      requests.push(request);
      const reply = replies[requests.length - 1];
      const text =
        reply === undefined
          ? '{"fields":[]}'
          : typeof reply === 'string'
            ? reply
            : reply(request);
      for (let i = 0; i < text.length; i += 16)
        request.onText?.(text.slice(i, i + 16));
      return Promise.resolve({
        text,
        stop: 'end',
        usage: { ...zeroUsage, inputTokens: 1000, outputTokens: 100 },
      });
    },
  };
}

/**
 * A scripted model: each step sees the conversation so far and returns the
 * next turn. Steps can read earlier tool results (record ids, plan ids), so a
 * script is a deterministic reference solution, not a recording.
 */
export type ScriptStep = (conversation: readonly ConversationEntry[]) => {
  text?: string;
  toolCalls?: readonly Omit<ToolCall, 'id'>[];
};

export function scriptedModel(steps: readonly ScriptStep[]): ModelAdapter {
  let index = 0;
  let calls = 0;
  return {
    modelId: 'scripted',
    next({ conversation }) {
      const step = steps[index];
      index += 1;
      if (!step)
        return Promise.resolve({
          text: 'script exhausted',
          toolCalls: [],
          stop: 'end',
          usage: zeroUsage,
        });
      const turn = step(conversation);
      const toolCalls = (turn.toolCalls ?? []).map((call) => {
        calls += 1;
        return { ...call, id: `scripted-${String(calls)}` };
      });
      return Promise.resolve({
        text: turn.text ?? '',
        toolCalls,
        stop: toolCalls.length > 0 ? 'tools' : 'end',
        usage: zeroUsage,
      });
    },
  };
}

const zeroUsage: ModelUsage = Object.freeze({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

/** The parsed content of the last tool result in a conversation. */
export function lastToolResult(
  conversation: readonly ConversationEntry[],
): Record<string, unknown> {
  for (let index = conversation.length - 1; index >= 0; index -= 1) {
    const entry = conversation[index]!;
    if (entry.role === 'tool') {
      const last = entry.results.at(-1);
      return last ? (JSON.parse(last.content) as Record<string, unknown>) : {};
    }
  }
  return {};
}
