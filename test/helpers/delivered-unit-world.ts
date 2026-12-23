/**
 * DELIVER-UNIT-1: pressing Complete on a Delivery or a Pickup, as the person's
 * page does (review, then the confirmation it minted). `admin` only reads.
 */
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
  type StatedMoment,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import { manager } from './booking-slot-ui-world.js';
import {
  completeOp,
  dispatchCompleteOp,
  pickupCompleteOp,
  roundCompleteOp,
} from './delivered-unit-fixture.js';

export interface PreparedJob {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}

export function jobsWorld(world: AgentWorld, admin: pg.Pool) {
  const operations = {
    delivery: completeOp,
    pickup: pickupCompleteOp,
    dispatch: dispatchCompleteOp,
    round: roundCompleteOp,
  };
  const job = async (
    type: keyof typeof operations,
    /** The Visit it is about; a Round names two. */
    visit: string | { readonly first: string; readonly second: string },
  ) => {
    const entity = `custom_${type}` as const;
    const operationId = operations[type];
    const { recordId } = await world.create(
      entity,
      { name: `${type} ${randomUUID().slice(0, 6)}` },
      typeof visit === 'string' ? { visit } : visit,
    );
    const review = (
      stated?: StatedMoment,
      as = manager,
    ): Promise<PreparedJob> =>
      world.runtime.entry.run(as, (view) =>
        world.runtime.operationGateway.prepareMoveReview(
          view,
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
          operationId,
          recordId,
          COMPANY,
          undefined,
          undefined,
          stated,
        ),
      );
    const confirm = (
      prepared: PreparedJob,
      idempotencyKey: string = randomUUID(),
    ) =>
      world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
    return {
      recordId,
      operationId,
      review,
      confirm,
      press: async (key?: string) => confirm(await review(), key),
      revision: async () => (await world.read(entity, recordId)).revision,
    };
  };
  /** Every count a refused press must leave as it was. */
  const written = async () =>
    (
      await admin.query<Record<string, string>>(
        `SELECT (SELECT count(*) FROM platform.inventory_movement_facts)::text AS movements,
                (SELECT count(*) FROM platform.booking_history)::text AS bookings,
                (SELECT count(*) FROM platform.linked_step_runs)::text AS runs,
                (SELECT count(*) FROM platform.record_creation_occurrences WHERE kind='transitioned')::text AS moves,
                (SELECT count(*) FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL)::text AS stock_grants,
                (SELECT count(*) FROM platform.booking_approval_grants WHERE consumed)::text AS booking_grants`,
      )
    ).rows[0]!;
  const runs = async (visit: string) =>
    (
      await admin.query<{ outcome: string; a_record: string }>(
        'SELECT outcome,a_record::text FROM platform.linked_step_runs WHERE b_record=$1 ORDER BY created_at',
        [visit],
      )
    ).rows;
  const deadlocks = async () =>
    (
      await admin.query<{ n: string }>(
        'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
      )
    ).rows[0]!.n;
  return { job, written, runs, deadlocks };
}
export type JobsWorld = ReturnType<typeof jobsWorld>;

/** The refusal a list raises: its reason and, when it has one, the booking's
 * own code. */
export const refusedBy =
  (reason: string, engineCode?: string) => (error: unknown) => {
    const { code, details } = error as {
      code?: string;
      details?: { reason?: string; engineCode?: string };
    };
    if (
      code !== 'MODULE_LINKED_STEP_REFUSED' ||
      details?.reason !== reason ||
      (engineCode !== undefined && details.engineCode !== engineCode)
    )
      throw error;
    return true;
  };
