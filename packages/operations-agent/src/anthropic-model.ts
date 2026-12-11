/**
 * The Anthropic adapter: the only file that imports the provider SDK. One
 * Messages API call per turn, adaptive thinking (the model's default), effort
 * set explicitly, the tool list and system prompt cached. Thinking blocks are
 * replayed unchanged on the next turn, as the API requires.
 */
import Anthropic from '@anthropic-ai/sdk';

import type { ModelKey } from './keys.js';
import type {
  ConversationEntry,
  FileReadPart,
  FileReadTurn,
  ModelAdapter,
  ModelTurn,
} from './model.js';
import { asData } from './tools.js';

/** Stated in the packet record; the owner may name another. */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

export const SONNET_MODEL = 'claude-sonnet-5-5';
// USD per million tokens, Anthropic's first-party API, 2026-11-19.
export const SONNET_PRICES = Object.freeze({
  input: 2,
  output: 10,
  cacheRead: 0.1,
  cacheWrite: 2.5,
});

/** FILL-FROM-FILE: the "fast" file reader (owner setting, Recommended). */
export const HAIKU_MODEL = 'claude-haiku-5-5';
// USD per million tokens, Anthropic's first-party API, prompts up to 100K
// tokens (above: input 0.50, output 2.50); read 2026-12-11 (A9 spike).
export const HAIKU_PRICES = Object.freeze({
  input: 0.1,
  output: 0.5,
  cacheRead: 0.01,
  cacheWrite: 0.125,
});

/** Route short, single requests without inspecting or naming any module. */
export function assistantRoute(
  request: string,
  modelOverride?: string,
): { modelId: string; effort: 'low' | 'high' } {
  const fallback = {
    modelId: modelOverride ?? DEFAULT_ANTHROPIC_MODEL,
    effort: 'high',
  } as const;
  const text = request.trim();
  if (
    modelOverride ||
    text.length > 200 ||
    /[;\n]|\b(?:and|then|after|before|unless|except|each of|all of)\b/iu.test(
      text,
    )
  )
    return fallback;
  const create = /^(?:add|create) (?:a |an |one )/iu.test(text);
  if (create) return { modelId: SONNET_MODEL, effort: 'low' };
  return fallback;
}

export interface AnthropicModelOptions {
  readonly key: ModelKey;
  readonly modelId?: string;
  readonly effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  readonly maxTokens?: number;
  /** Milliseconds per request; the SDK retries 408/429/5xx twice. */
  readonly timeoutMs?: number;
  /** Tests point the client at a local stand-in; production never sets it. */
  readonly baseURL?: string;
  /**
   * Cache lifetime. The app keeps the default five minutes; the live eval
   * passes '1h' so the shared prefix survives its slow compiles (AI-BUILD-1
   * slice 2 cost cuts).
   */
  readonly cacheTtl?: '5m' | '1h';
}

export function anthropicModel(options: AnthropicModelOptions): ModelAdapter {
  const client = new Anthropic({
    apiKey: options.key.reveal(),
    maxRetries: 2,
    timeout: options.timeoutMs ?? 300_000,
    ...(options.baseURL ? { baseURL: options.baseURL, maxRetries: 0 } : {}),
  });
  const modelId = options.modelId ?? DEFAULT_ANTHROPIC_MODEL;
  const cacheControl = {
    type: 'ephemeral' as const,
    ...(options.cacheTtl ? { ttl: options.cacheTtl } : {}),
  };
  return {
    modelId,
    async next({
      system,
      tools,
      conversation,
      signal,
      onText,
      maxOutputTokens,
    }): Promise<ModelTurn> {
      let response: Anthropic.Message;
      try {
        const stream = client.messages.stream(
          {
            model: modelId,
            max_tokens: Math.min(
              options.maxTokens ?? 16_000,
              maxOutputTokens ?? Number.POSITIVE_INFINITY,
            ),
            cache_control: cacheControl,
            output_config: { effort: options.effort ?? 'high' },
            // An explicit breakpoint on the system prompt (with the business
            // map) gives every conversation of the same person and release a
            // read point; the top-level one caches the growing conversation.
            system: [
              {
                type: 'text',
                text: system,
                cache_control: cacheControl,
              },
            ],
            // A breakpoint after the tools too: the tool list is the same
            // for every person and release, so it is read from the cache
            // even when the system prompt (live targets) differs.
            tools: tools.map((tool, index) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
              ...(index === tools.length - 1
                ? { cache_control: cacheControl }
                : {}),
            })),
            messages: toMessages(conversation),
          },
          signal ? { signal } : {},
        );
        if (onText) stream.on('text', (delta) => onText(delta));
        response = await stream.finalMessage();
      } catch (error) {
        // Never let a provider error carry the key outward.
        const message = error instanceof Error ? error.message : String(error);
        const scrubbed = new Error(
          message.split(options.key.reveal()).join('[model key]'),
        );
        scrubbed.name =
          error instanceof Anthropic.APIError
            ? `AnthropicAPIError(${String(error.status)})`
            : 'AnthropicModelError';
        throw scrubbed;
      }
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
        .trim();
      const toolCalls = response.content
        .filter(
          (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
        )
        .map((block) => ({
          id: block.id,
          name: block.name,
          input: block.input,
        }));
      return {
        text,
        toolCalls,
        // A reply cut off at its output limit is 'limit' even when it holds
        // a tool call: that call may be truncated and is never run.
        stop:
          response.stop_reason === 'refusal'
            ? 'refusal'
            : response.stop_reason === 'max_tokens'
              ? 'limit'
              : toolCalls.length > 0
                ? 'tools'
                : 'end',
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
        providerContent: response.content,
      };
    },
    // FILL-FROM-FILE: a tool-free structured read of files. Citations are not
    // requested: they cannot be combined with structured output (A9).
    async read({
      system,
      parts,
      schema,
      signal,
      onText,
      maxOutputTokens,
    }): Promise<FileReadTurn> {
      let response: Anthropic.Message;
      try {
        const stream = client.messages.stream(
          {
            model: modelId,
            max_tokens: Math.min(
              options.maxTokens ?? 16_000,
              maxOutputTokens ?? Number.POSITIVE_INFINITY,
            ),
            output_config: {
              effort: options.effort ?? 'low',
              format: { type: 'json_schema', schema },
            },
            system,
            messages: [{ role: 'user', content: parts.map(toContentBlock) }],
          },
          signal ? { signal } : {},
        );
        if (onText) stream.on('text', (delta) => onText(delta));
        response = await stream.finalMessage();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const scrubbed = new Error(
          message.split(options.key.reveal()).join('[model key]'),
        );
        scrubbed.name =
          error instanceof Anthropic.APIError
            ? `AnthropicAPIError(${String(error.status)})`
            : 'AnthropicModelError';
        throw scrubbed;
      }
      return {
        text: response.content
          .filter(
            (block): block is Anthropic.TextBlock => block.type === 'text',
          )
          .map((block) => block.text)
          .join(''),
        stop:
          response.stop_reason === 'refusal'
            ? 'refusal'
            : response.stop_reason === 'max_tokens'
              ? 'limit'
              : 'end',
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}

/**
 * The one place a file becomes a provider content block (A20: an
 * architecture test refuses a second builder).
 */
export function toContentBlock(
  part: FileReadPart,
): Anthropic.ContentBlockParam {
  if (part.kind === 'document')
    return {
      type: 'document',
      source: { type: 'base64', media_type: part.mediaType, data: part.data },
    };
  if (part.kind === 'image')
    return {
      type: 'image',
      source: { type: 'base64', media_type: part.mediaType, data: part.data },
    };
  return { type: 'text', text: part.text };
}

/**
 * The conversation as Messages API turns. A tool's result reaches the model
 * inside <tool-data>, which the system prompt calls data (end review X11);
 * the session and the scripted models keep the raw JSON.
 */
export function toMessages(
  conversation: readonly ConversationEntry[],
): Anthropic.MessageParam[] {
  return conversation.map((entry): Anthropic.MessageParam => {
    if (entry.role === 'user') return { role: 'user', content: entry.text };
    if (entry.role === 'assistant')
      return {
        role: 'assistant',
        content: (entry.providerContent as
          Anthropic.ContentBlockParam[] | undefined) ?? [
          ...(entry.text ? [{ type: 'text' as const, text: entry.text }] : []),
          ...entry.toolCalls.map((call) => ({
            type: 'tool_use' as const,
            id: call.id,
            name: call.name,
            input: call.input,
          })),
        ],
      };
    return {
      role: 'user',
      content: entry.results.map((result) => ({
        type: 'tool_result' as const,
        tool_use_id: result.id,
        content: asData('tool-data', result.content),
        ...(result.isError ? { is_error: true } : {}),
      })),
    };
  });
}
