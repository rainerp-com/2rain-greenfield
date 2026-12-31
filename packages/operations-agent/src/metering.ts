/**
 * What a model call costs, and the cap it is held to. A call starts only if
 * the cap leaves room for it, whoever makes it.
 */
import { toMessages } from './anthropic-model.js';
import type {
  ConversationEntry,
  ModelAdapter,
  ModelTurn,
  ModelUsage,
} from './model.js';

/** USD per million tokens, read from the provider's price list at run time. */
export interface ModelPrices {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

/** Accumulates spend across every run that shares it. */
export class SpendMeter {
  #spend = { usd: 0 };
  readonly #prices: ModelPrices | null;
  readonly capUsd: number;
  constructor(prices: ModelPrices | null, capUsd: number) {
    this.#prices = prices;
    this.capUsd = capUsd;
  }
  get usd(): number {
    return this.#spend.usd;
  }
  /** Use the selected model's tariff, sharing the conversation's actual spend and cap. */
  atPrices(prices: ModelPrices): SpendMeter {
    const modelMeter = new SpendMeter(prices, this.capUsd);
    modelMeter.#spend = this.#spend;
    return modelMeter;
  }
  charge(usage: ModelUsage): number {
    if (!this.#prices) return 0;
    const cost =
      (usage.inputTokens * this.#prices.input +
        usage.outputTokens * this.#prices.output +
        usage.cacheReadTokens * this.#prices.cacheRead +
        usage.cacheWriteTokens * this.#prices.cacheWrite) /
      1_000_000;
    this.#spend.usd += cost;
    return cost;
  }
  exhausted(): boolean {
    return this.#spend.usd >= this.capUsd;
  }
  /**
   * The output tokens one call may use (end review X13): what is left of the
   * cap after the call's estimated input, priced at the highest input rate, at the
   * output price. 0 when less than a minimal reply is left; undefined when
   * unpriced (no cap to keep).
   */
  outputBudget(estimatedInputTokens: number): number | undefined {
    if (!this.#prices) return undefined;
    const left =
      this.capUsd -
      this.#spend.usd -
      (estimatedInputTokens *
        Math.max(
          this.#prices.input,
          this.#prices.cacheWrite,
          this.#prices.cacheRead,
        )) /
        1_000_000;
    const tokens = Math.floor((left * 1_000_000) / this.#prices.output);
    return tokens < MINIMUM_CALL_OUTPUT_TOKENS
      ? 0
      : Math.min(tokens, CALL_OUTPUT_CEILING);
  }
}

/** The output a call is given when the cap leaves room (the adapter's own). */
export const CALL_OUTPUT_CEILING = 16_000;
/** Less than this left under the cap and no call starts. */
export const MINIMUM_CALL_OUTPUT_TOKENS = 1_024;

/**
 * STOP-CALL-2: a Stop came before anything was sent, which only whoever sends it
 * knows: the service bills nothing. `cause` is the Stop itself. Whatever else is
 * thrown after a Stop may have been sent, and is charged.
 */
export class NothingWasAsked extends Error {
  // What a broken-off call is called everywhere, for whoever looks at that.
  override readonly name = 'AbortError';
  constructor(stop: AbortSignal) {
    super('stopped before anything was asked', { cause: stop.reason });
  }
}

/** Thrown before a call the cap no longer leaves room for. */
export class SpendCapReached extends Error {
  override readonly name = 'SpendCapReached';
}

/**
 * Serialized ASCII bytes counted as one input token (DRAFT-BUDGET-1). The
 * provider's tokenizer reads this content -- English, JSON schema, canonical
 * IDs -- at about 2.2 bytes a token (the drafting eval of 2026-11-21, drafter
 * ea92d158: a 25.6 kB tool billed as a ~11.5k-token cached prefix, tool plus
 * system prompt 84.9 kB as ~39.3k tokens); 1.5 keeps the estimate an upper
 * bound with a ~1.45x margin. Every non-ASCII byte still counts as a whole
 * token, so text the tokenizer reads byte by byte is never undercounted.
 */
export const ASCII_BYTES_PER_TOKEN = 1.5;

/**
 * An upper bound on a request's input tokens: its serialized UTF-8 bytes,
 * including tool-data escaping, at ASCII_BYTES_PER_TOKEN for ASCII and one
 * token per other byte, plus room for provider message framing. No prompt
 * caching is credited: the first call with a prefix writes it, and the cap is
 * priced at the highest input rate.
 */
export function estimateInputTokens(
  request: Pick<
    Parameters<ModelAdapter['next']>[0],
    'system' | 'tools' | 'conversation'
  >,
): number {
  const serialized = JSON.stringify({
    system: [
      {
        type: 'text',
        text: request.system,
        cache_control: { type: 'ephemeral' },
      },
    ],
    tools: request.tools,
    messages: toMessages(request.conversation as readonly ConversationEntry[]),
  });
  const bytes = Buffer.byteLength(serialized, 'utf8');
  // UTF-16 units below 0x80 are exactly the one-byte (ASCII) code points.
  let ascii = 0;
  for (let index = 0; index < serialized.length; index += 1)
    if (serialized.charCodeAt(index) < 0x80) ascii += 1;
  return Math.ceil(ascii / ASCII_BYTES_PER_TOKEN) + (bytes - ascii) + 256;
}

/**
 * One model call under a meter (end review X13): it starts only if the cap
 * leaves room for its estimated input and a minimal reply, its output is
 * bounded by what is left, and it is charged its usage; a call that was
 * stopped (unless it never went out) or failed after streaming is charged an estimate (its input and
 * the text it streamed), since the provider may bill it.
 */
export async function meteredNext(
  model: ModelAdapter,
  meter: SpendMeter,
  request: Parameters<ModelAdapter['next']>[0],
): Promise<{ turn: ModelTurn; usd: number; maxOutputTokens?: number }> {
  // A Stop that came before the call: nothing is asked any more, nor paid for.
  request.signal?.throwIfAborted();
  if (meter.exhausted()) throw new SpendCapReached('spend cap reached');
  const inputTokens = estimateInputTokens(request);
  const maxOutputTokens = meter.outputBudget(inputTokens);
  if (maxOutputTokens === 0) throw new SpendCapReached('spend cap reached');
  let streamed = 0;
  try {
    const turn = await model.next({
      ...request,
      ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
      onText: (delta) => {
        streamed += Buffer.byteLength(delta);
        request.onText?.(delta);
      },
    });
    return {
      turn,
      usd: meter.charge(turn.usage),
      ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    };
  } catch (error) {
    if (error instanceof NothingWasAsked) throw error;
    if (request.signal?.aborted || streamed > 0)
      meter.charge({
        inputTokens: 0,
        outputTokens: Math.min(
          streamed,
          maxOutputTokens ?? CALL_OUTPUT_CEILING,
        ),
        cacheReadTokens: 0,
        cacheWriteTokens: inputTokens,
      });
    throw error;
  }
}
