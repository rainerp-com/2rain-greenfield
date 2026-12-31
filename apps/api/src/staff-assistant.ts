import pg from 'pg';
import {
  anthropicModel,
  CALL_OUTPUT_CEILING,
  DEFAULT_ANTHROPIC_MODEL,
  estimateInputTokens,
  NothingWasAsked,
  loadModelKey,
  SONNET_MODEL,
  SONNET_PRICES,
  type ModelAdapter,
  type ModelPrices,
  type ModelUsage,
} from '@north-star/operations-agent';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import {
  assistantSpending,
  AssistantSpendingStop,
  setAssistantChatOpening,
  setAssistantSpendingLimit,
  type AssistantPurpose,
  type AssistantSpending,
} from '../../../packages/postgres-provider/src/assistant-spending.js';
import type { staffFieldPreview } from '../../../packages/postgres-provider/src/staff-field-preview.js';
import type { GuessModel } from '../../../packages/postgres-provider/src/first-guess.js';
import { ASSISTANT_DEFAULT_PRICES } from './assistant-endpoint.js';
import { oneAtATime, STAFF_DRAFT_QUEUE_LIMIT } from './staff-drafting.js';
import { check, type StaffRealm } from './staff-protocol.js';
import { StaffServicesRefusal } from './staff-services.js';

type AssistantModel = NonNullable<Parameters<typeof staffFieldPreview>[3]>;

/** The longest answer a drafting screen's assistant may write. */
const DRAFTING_OUTPUT_TOKENS = 8_000;

/** List prices by model; the limit cannot be counted for any other. */
const PRICES: Readonly<Record<string, ModelPrices>> = {
  [DEFAULT_ANTHROPIC_MODEL]: ASSISTANT_DEFAULT_PRICES,
  [SONNET_MODEL]: SONNET_PRICES,
};

/** A setting that is `on` or `off`, and `off` when absent. */
export function onOffSetting(value: string | undefined): boolean {
  check(value === undefined || value === 'on' || value === 'off');
  return value === 'on';
}

/** A model as this server may call it: every call counted first. */
export type LimitedModel = (
  actor: TrustedRequestContext,
  purpose: AssistantPurpose,
) => ModelAdapter;

export interface StaffAssistant {
  /**
   * A drafting model for one screen: `draftingModel('newRecord')` for
   * "Describe a new record with lines", `draftingModel('change')` for
   * "Describe a change" (SIGNIN-PAGE-1). Give the result the signed-in person
   * for each request: `await model(actor)`. Every call it makes is counted
   * against the company's limit as that person; one that is not allowed throws
   * `AssistantSpendingStop`, whose message is the sentence to show.
   */
  readonly draftingModel: (purpose: 'newRecord' | 'change') => AssistantModel;
  readonly chatModel: LimitedModel;
  /** What a chat conversation is priced at. */
  readonly prices: ModelPrices;
  close(): Promise<void>;
}

/**
 * AI-NEW-RECORD-1, SIGNIN-KEY-1: the assistant of the signed-in ERP. The
 * deployment switches a screen on and holds the key; without a setting this
 * is never opened and nothing is sent to a provider. A missing key stops the
 * process at start, naming the variable only, as does a model whose price is
 * not known here. Every call is counted against the company's monthly limit
 * before it is made, and without a limit none is made.
 */
export async function openStaffAssistant(
  runtimeDatabaseUrl: string,
  /** The provider's settings only (`takeProviderSettings`). */
  provider: Readonly<Record<string, string | undefined>>,
  modelId = DEFAULT_ANTHROPIC_MODEL,
): Promise<StaffAssistant> {
  const prices = Object.hasOwn(PRICES, modelId) ? PRICES[modelId] : undefined;
  if (!prices)
    throw new StaffServicesRefusal(
      `NORTH_STAR_CUSTOMIZE_MODEL names a model whose price this version does not know, so the company's spending limit could not be counted. Known: ${Object.keys(PRICES).join(', ')}.`,
    );
  const key = await loadModelKey('anthropic', provider);
  const pool = survivePoolClientErrors(
    new pg.Pool({ connectionString: runtimeDatabaseUrl, max: 2 }),
  );
  const model = (
    effort: 'medium' | 'high',
    maxTokens: number,
    timeoutMs: number,
  ) =>
    limitedModel(
      anthropicModel({
        effort,
        key,
        maxTokens,
        modelId,
        timeoutMs,
        // One reservation is one call: the client library sends none again.
        maxRetries: 0,
        ...(provider.ANTHROPIC_BASE_URL && {
          baseURL: provider.ANTHROPIC_BASE_URL,
        }),
      }),
      prices,
      maxTokens,
      assistantSpending(pool),
    );
  const drafting = model('medium', DRAFTING_OUTPUT_TOKENS, 60_000);
  // Only the host: where the key and the words go, for the operator's log.
  process.stdout.write(
    `STAFF_ASSISTANT_PROVIDER ${new URL(provider.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').host}\n`,
  );
  return {
    draftingModel: (purpose) =>
      assistantModelFrom((actor) => drafting(actor, purpose)),
    chatModel: model('high', CALL_OUTPUT_CEILING, 300_000),
    prices,
    close: () => pool.end(),
  };
}

/** USD per million tokens times tokens is millionths of a US dollar. */
const cost = (prices: ModelPrices, usage: ModelUsage) =>
  usage.inputTokens * prices.input +
  usage.outputTokens * prices.output +
  usage.cacheReadTokens * prices.cacheRead +
  usage.cacheWriteTokens * prices.cacheWrite;

/**
 * SIGNIN-KEY-1 (A0): `adapter`, one counted call at a time. The most a call can
 * cost (its input at the dearest input price, its longest answer) is reserved
 * first; no reservation, no call. The provider's own count settles it. A call
 * that failed keeps its whole reservation, since the provider may bill it,
 * unless the provider refused the request itself.
 */
export function limitedModel(
  adapter: ModelAdapter,
  prices: ModelPrices,
  longestAnswer: number,
  spending: AssistantSpending,
): LimitedModel {
  return (actor, purpose) => ({
    modelId: adapter.modelId,
    async next(request) {
      if (request.signal?.aborted) throw new NothingWasAsked(request.signal);
      const maxOutputTokens = Math.min(
        request.maxOutputTokens ?? longestAnswer,
        longestAnswer,
      );
      const reserved = await spending.reserve(actor, {
        purpose,
        modelId: adapter.modelId,
        mostMicros:
          estimateInputTokens(request) *
            Math.max(prices.input, prices.cacheRead, prices.cacheWrite) +
          maxOutputTokens * prices.output,
      });
      if (reserved.outcome !== 'reserved')
        throw reserved.outcome === 'limitReached'
          ? new AssistantSpendingStop('limitReached', reserved.limitMicros)
          : new AssistantSpendingStop(reserved.outcome);
      const settle = (micros: number) =>
        reserved.settle(micros).catch(() => {
          // The reservation keeps counting in full: never too little.
          process.stderr.write('STAFF_ASSISTANT_COST_UNSETTLED\n');
        });
      // STOP-CALL-1: a Stop that came while that was written: nothing is asked.
      if (request.signal?.aborted) {
        await settle(0);
        throw new NothingWasAsked(request.signal);
      }
      let turn;
      try {
        turn = await adapter.next({ ...request, maxOutputTokens });
      } catch (error) {
        if (
          error instanceof Error &&
          /^AnthropicAPIError\(4\d\d\)$/u.test(error.name)
        )
          await settle(0);
        throw error;
      }
      await settle(cost(prices, turn.usage));
      return turn;
    },
  });
}

/**
 * FIRST-GUESS-1: the model for guesses, counted as the chat is: the words of a
 * record leave the house, so the company's written agreement and its limit are
 * asked for at each call. That also means that only people who may change the
 * application get guesses. No server is given this yet: before it opens,
 * guesses get a purpose and an agreement of their own.
 */
export const countedGuesses =
  (model: LimitedModel): GuessModel =>
  (actor) =>
    model(actor, 'chat');

/** Any model of a person, one call at a time. */
export function assistantModelFrom(
  model: (actor: TrustedRequestContext) => ModelAdapter,
): AssistantModel {
  const queue = oneAtATime(STAFF_DRAFT_QUEUE_LIMIT);
  return (actor) => {
    const adapter = model(actor);
    return Promise.resolve({
      modelId: adapter.modelId,
      next: (request) =>
        queue(
          () =>
            adapter.next(
              request as unknown as Parameters<ModelAdapter['next']>[0],
            ),
          () => {
            throw new Error('the assistant is busy');
          },
        ),
    });
  };
}

/**
 * `staff assistant-limit`: the installer sets what the assistant may cost this
 * company in a month, naming the owner's ruling. 0 closes the assistant.
 */
export async function setStaffAssistantLimit(
  installerDatabaseUrl: string,
  realm: StaffRealm,
  usd: string,
  ruling: string,
): Promise<number> {
  check(/^\d{1,6}(?:\.\d{1,2})?$/u.test(usd));
  const pool = new pg.Pool({
    connectionString: installerDatabaseUrl,
    max: 1,
  });
  try {
    return await setAssistantSpendingLimit(pool, realm, {
      monthlyMicros: Math.round(Number(usd) * 100) * 10_000,
      ruling: ruling.trim(),
    });
  } finally {
    await pool.end();
  }
}

/**
 * `staff assistant-chat`: the installer opens the chat for this company, naming
 * the owner's ruling and the company's written agreement (its day, and the role
 * of who agreed, never a name), or closes it again.
 */
export async function setStaffChat(
  installerDatabaseUrl: string,
  realm: StaffRealm,
  opening: {
    readonly state: string;
    readonly ruling: string;
    readonly agreedOn?: string | undefined;
    readonly agreedByRole?: string | undefined;
  },
): Promise<number> {
  const { state, agreedOn, agreedByRole } = opening;
  check(state === 'open' || state === 'closed');
  if (state === 'open')
    check(
      agreedByRole?.trim() &&
        agreedOn &&
        /^\d{4}-\d{2}-\d{2}$/u.test(agreedOn) &&
        Date.parse(agreedOn) <= Date.now(),
    );
  const pool = new pg.Pool({
    connectionString: installerDatabaseUrl,
    max: 1,
  });
  try {
    return await setAssistantChatOpening(pool, realm, {
      ruling: opening.ruling.trim(),
      ...(state === 'open' && {
        agreed: { on: agreedOn!, byRole: agreedByRole!.trim() },
      }),
    });
  } finally {
    await pool.end();
  }
}
