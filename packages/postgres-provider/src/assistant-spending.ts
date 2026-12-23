import type { Pool } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../runtime/src/request-context.js';
import {
  staffAssistantReservation,
  withTrustedRequestTransaction,
} from './request-context.js';

/** What the assistant is asked for; stored with every call (0272). */
export type AssistantPurpose = 'newRecord' | 'chat';

export type AssistantReservation =
  | {
      readonly outcome: 'reserved';
      /** Say what the call did cost. Unsaid, the whole reservation counts. */
      settle(costMicros: number): Promise<void>;
    }
  | { readonly outcome: 'noLimit' }
  | { readonly outcome: 'limitReached'; readonly limitMicros: number };

/**
 * SIGNIN-KEY-1 (A0): the company's monthly limit for the assistant, counted in
 * the database (migration 0272). Every call to a provider is reserved first,
 * with the most it can cost, and settled once with what it did cost.
 */
export interface AssistantSpending {
  reserve(
    actor: TrustedRequestContext,
    call: {
      readonly purpose: AssistantPurpose;
      readonly modelId: string;
      readonly mostMicros: number;
    },
  ): Promise<AssistantReservation>;
}

/** Thrown in place of a call the company's limit does not allow. */
export class AssistantSpendingStop extends Error {
  override readonly name = 'AssistantSpendingStop';
  constructor(
    readonly reason: 'noLimit' | 'limitReached',
    limitMicros = 0,
  ) {
    super(
      reason === 'noLimit'
        ? 'The assistant is not open for this company: no monthly spending limit is set, so nothing was sent.'
        : `This company's monthly spending limit for the assistant (USD ${(limitMicros / 1_000_000).toFixed(2)}) is reached, or what is left is too little for this request. Nothing more was sent. It opens again next month, or when the limit is raised.`,
    );
  }
}

export function assistantSpending(pool: Pool): AssistantSpending {
  return {
    async reserve(actor, call) {
      const row = await withTrustedRequestTransaction(
        pool,
        actor,
        (client) => staffAssistantReservation(client, actor, call),
        // Two callers at once: the second must see the first one's row.
        'read committed',
      );
      if (row?.outcome === 'limitReached')
        return {
          outcome: 'limitReached',
          limitMicros: Number(row.limit_micros),
        };
      // No row: a context issued outside staff sign-in, which has no limit.
      if (row?.outcome !== 'reserved' || !row.call_id)
        return { outcome: 'noLimit' };
      const callId = row.call_id;
      return {
        outcome: 'reserved',
        async settle(costMicros) {
          // The person may be signed out by now; the bill is still the
          // company's, so it is settled in the company's scope.
          const scope = await new AuthenticatedRequestEntryAdapter(
            async () => ({
              tenantId: actor.tenantId,
              environmentId: actor.environmentId,
              principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
            }),
          ).enter({});
          await withTrustedRequestTransaction(pool, scope, (client) =>
            client.query(
              'SELECT platform.assistant_spending_settle($1,$2,$3,$4)',
              [
                scope.tenantId,
                scope.environmentId,
                callId,
                Math.ceil(costMicros),
              ],
            ),
          );
        },
      };
    },
  };
}

/** The installer's one door to the limit (`staff assistant-limit`). */
export async function setAssistantSpendingLimit(
  installer: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  limit: { readonly monthlyMicros: number; readonly ruling: string },
): Promise<number> {
  const { rows } = await installer.query<{ revision: number }>(
    `INSERT INTO platform.assistant_spending_limits
       (tenant_id, environment_id, revision, monthly_limit_micros, ruling)
     SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, $4
       FROM platform.assistant_spending_limits
      WHERE (tenant_id, environment_id) = ($1, $2)
     RETURNING revision`,
    [scope.tenantId, scope.environmentId, limit.monthlyMicros, limit.ruling],
  );
  return rows[0]!.revision;
}
