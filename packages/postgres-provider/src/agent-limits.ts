/**
 * AI-BASE-1: the limits a company sets on its AI (migration 0422), and the
 * gateway's receipt of a deed, looked up by its key.
 *
 * What a limit means is said in `run-rights.ts`; that only an owner of the
 * business may set or lift one, never an AI, is held by the database.
 */
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import { CONFIRMATION_CLASSES } from '../../operations-agent/src/risk.js';
import type {
  AiLimit,
  LimitedKind,
} from '../../operations-agent/src/run-rights.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';

interface LimitRow {
  readonly limitId: string;
  readonly kinds: readonly string[] | null;
  readonly recordTypeIds: readonly string[] | null;
  readonly how: string;
  readonly onlyAlone: boolean;
  readonly currency: string | null;
  readonly amount: string | null;
  readonly many: number | null;
  readonly steps: readonly string[] | null;
  readonly goesBy: string | null;
  readonly stepsThen: readonly string[] | null;
}

async function limitsOf(client: PoolClient, companyId: string) {
  const { rows } = await client.query<{ limits: readonly LimitRow[] }>(
    'SELECT platform.agent_limits_of($1) AS limits',
    [companyId],
  );
  return rows[0]!.limits.map((row): AiLimit => ({
    limitId: row.limitId,
    kinds: (row.kinds as readonly LimitedKind[] | null) ?? 'all',
    recordTypeIds: row.recordTypeIds ?? 'all',
    how: row.how === 'ask' ? 'ask' : 'never',
    when: row.onlyAlone ? 'nobodyThere' : 'always',
    above:
      row.currency === null || row.amount === null
        ? null
        : { currency: row.currency, amount: BigInt(row.amount) },
    ...(row.many !== null && { aboveMany: row.many }),
    ...(row.steps && { steps: row.steps }),
    ...(row.goesBy !== null && { goesBy: row.goesBy }),
    ...(row.stepsThen && { stepsThen: row.stepsThen }),
  }));
}

/** What holds now, for the worker, whoever the run belongs to. */
export const agentLimitsForWorker = (
  pool: Pool,
  scope: WorkflowScope,
  companyId: string,
): Promise<readonly AiLimit[]> =>
  withWorkflowTransaction(pool, scope, (client) => limitsOf(client, companyId));

/** For a signed-in person in one company. The database asks who it is. */
export class AgentLimitsOfPerson {
  constructor(
    private readonly pool: Pool,
    private readonly person: TrustedRequestContext,
    private readonly companyId: string,
  ) {}

  list(): Promise<readonly AiLimit[]> {
    return withTrustedRequestTransaction(this.pool, this.person, (client) =>
      limitsOf(client, this.companyId),
    );
  }

  /** Whether they may add and lift: only then a page offers it. */
  mayChange(): Promise<boolean> {
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      async (client) => {
        const { rows } = await client.query<{ mine: boolean }>(
          'SELECT platform.agent_limits_mine($1) AS mine',
          [this.companyId],
        );
        return rows[0]!.mine;
      },
    );
  }

  /** `limitId` is the key of the form: the same form twice adds one. */
  add({
    limitId,
    kinds,
    recordTypeIds,
    how,
    when,
    above,
    steps,
    goesBy,
    stepsThen,
    aboveMany,
  }: AiLimit): Promise<string> {
    // A kind that does not exist would be a limit that never holds.
    if (
      kinds !== 'all' &&
      !kinds.every(
        (kind) => kind === 'askPerson' || CONFIRMATION_CLASSES.includes(kind),
      )
    )
      throw new Error('a limit needs a kind of deed that there is');
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      async (client) => {
        const { rows } = await client.query<{ id: string }>(
          'SELECT platform.agent_limit_add($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS id',
          [
            this.companyId,
            limitId,
            kinds === 'all' ? null : kinds,
            recordTypeIds === 'all' ? null : recordTypeIds,
            how,
            when === 'nobodyThere',
            above?.currency ?? null,
            above?.amount.toString() ?? null,
            steps ?? null,
            goesBy ?? null,
            stepsThen ?? null,
            aboveMany ?? null,
          ],
        );
        return rows[0]!.id;
      },
    );
  }

  /** False when it is not there, or was lifted before. */
  lift(limitId: string): Promise<boolean> {
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      async (client) => {
        const { rows } = await client.query<{ lifted: boolean }>(
          'SELECT platform.agent_limit_lift($1,$2) AS lifted',
          [this.companyId, limitId],
        );
        return rows[0]!.lifted;
      },
    );
  }
}

/**
 * The receipt of one operation under one key, in whatever release it was done;
 * `null`: it did not happen. Never narrowed by release or person: a deed that
 * another release did is done all the same.
 */
export function deedReceipt(
  pool: Pool,
  person: TrustedRequestContext,
  operationId: string,
  key: string,
): Promise<{
  readonly principalId: string;
  readonly recordId: string | null;
  readonly revision: number | null;
} | null> {
  return withTrustedRequestTransaction(pool, person, async (client) => {
    const { rows } = await client.query<{
      principal_id: string;
      record_id: string | null;
      revision: string | null;
    }>(
      `SELECT principal_id,
              coalesce(mutation_result->>'recordId',mutation_result#>>'{readBack,recordId}') AS record_id,
              coalesce(mutation_result->>'revision',mutation_result#>>'{readBack,revision}') AS revision
         FROM platform.semantic_operation_receipts
        WHERE (tenant_id,environment_id,action_id,idempotency_key)=($1,$2,$3,$4)`,
      [person.tenantId, person.environmentId, operationId, key],
    );
    const row = rows[0];
    return row
      ? {
          principalId: row.principal_id,
          recordId: row.record_id,
          revision: row.revision === null ? null : Number(row.revision),
        }
      : null;
  });
}
