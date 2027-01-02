/**
 * ONE-DOOR-1 (a): the one function for what follows the write of a record
 * move -- totals, posting rule, steps, counting, in that order -- built by the
 * press (`#executeOperation`) and by the linked move (`#runLinkedMove`) alike.
 * It writes no state itself: the state writer's check stays in
 * `record-state-move.ts`, before the UPDATE; this is everything after it.
 *
 * A door is built BEFORE the write. What the move declares and its door does
 * not run yet is refused there, so a move can never go through with a block
 * left out in silence. The compiler refuses the same designs first
 * (`linked-step-admission.ts`, `linkableMove`): two locks, lifted together or
 * not at all. The stages run in one order and each at most once; a stage out
 * of order is a fault, never a skip.
 *
 * All of it is one transaction: a refusal at any stage undoes the write.
 */
import type { PoolClient } from 'pg';

import type { BusinessFieldChangeInput } from '../../platform-runtime/src/trust/contracts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  declaresLinkedStep,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  PostingRuleRefusal,
  linkedMoveBypassesRule,
  postRuleStep,
  requireRuleWorthRead,
  postingRuleRefusalMessage,
  postingRuleWriteOf,
} from './posting-rule-step.js';

type Changes = readonly BusinessFieldChangeInput[];

/** Who moves: a person's press, or the step of another record's press. */
export type RecordMoveDoor = 'press' | 'linkedMove';

export interface RecordMoveWritten {
  readonly door: RecordMoveDoor;
  readonly view: RequestRuntimeView;
  readonly definition: RegisteredOperationDefinition;
  readonly entityId: string;
  readonly recordId: string;
  /** A shared record type is never posted. */
  readonly companyOwned: boolean;
  /** The locked record's company, or the company admitted for a create. */
  readonly company: string | null;
  /** Release verification arranges records only: it posts nothing. */
  readonly verifying: boolean;
  /** CURRENCY-1: a person presses it, or the assistant for them: what they read of the
   * worth of its entry. Absent for an automation, which nobody reads. */
  readonly read?: {
    readonly worth: string | undefined;
    readonly mayReadAmount: (company: string) => Promise<boolean>;
  };
}

/** The stored values that follow the write, each a no-op when nothing reads it. */
export interface MoveTotals {
  /** The live lines reading a header field the write changed. */
  readonly lines: () => Promise<Changes>;
  /** The record's own totals over those lines, asked only when one changed. */
  readonly own: () => Promise<Changes>;
  /** The record was written again by `own`: read it back as committed. */
  readonly ownWritten?: () => Promise<void>;
  /** The totals of the header whose line this record is. */
  readonly header: () => Promise<Changes>;
  /** JOB-RIGHT-1: the figures of a record that stays as it was agreed, compared
   * with those before the write; absent where no such record is touched. */
  readonly kept: (() => Promise<void>) | undefined;
}

export interface RecordMoveAfter {
  /** Under the module role, right after the write. */
  totals(parts: MoveTotals): Promise<{
    /** The change list as the change document records it. */
    readonly withChanges: <T extends { readonly changes: Changes }>(
      prepared: T,
    ) => T;
  }>;
  /** After the module-role scope has closed: post (or guard), then the steps. */
  engines<T>(client: PoolClient, steps?: () => Promise<T>): Promise<T | null>;
  /** After the receipt: the counting, when the move declares it. */
  counting(
    run: (
      connection: PoolClient,
      guardAgain: () => Promise<void>,
    ) => Promise<void>,
  ): { readonly afterReceipt?: (connection: PoolClient) => Promise<void> };
}

/** Changes of one record written twice: the first old value, the last new one. */
export function mergeFieldChanges(earlier: Changes, later: Changes): Changes {
  const out = [...earlier];
  for (const change of later) {
    const at = out.findIndex((entry) => entry.fieldId === change.fieldId);
    if (at < 0) out.push(change);
    else out[at] = Object.freeze({ ...out[at]!, newState: change.newState });
  }
  return out;
}

const refuse = (move: RecordMoveWritten, message: string) =>
  new ModuleRuntimeInterpreterError(
    'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED',
    message,
    move.definition.operationId,
  );

const postingRefused = (
  move: RecordMoveWritten,
  reason: string,
  message: string,
) =>
  new ModuleRuntimeInterpreterError(
    'MODULE_POSTING_RULE_REFUSED',
    message,
    move.definition.operationId,
    { reason },
  );

/**
 * The run-time twins of the compile refusals: what a linked move may not do
 * yet. A press runs every block, so it is refused nothing here.
 */
function requireDoorRunsAll(move: RecordMoveWritten): void {
  if (move.door === 'press') return;
  const { definition } = move;
  const effect = definition.effect;
  // POSTING-RULES-3 (review M-2): a linked move may not take a posting rule's
  // post or reverse step, nor move a record into or out of its posted state.
  if (
    effect.kind === 'transitionStateEffect' &&
    linkedMoveBypassesRule(move.view.projections.query.payload, move.entityId, {
      transitionId: effect.transition.targetId,
      fromStateId: effect.fromStateId,
      toStateId: effect.toStateId,
    })
  )
    throw postingRefused(
      move,
      'postingRule.linkedStep',
      postingRuleRefusalMessage('postingRule.linkedStep'),
    );
  if (definition.progress)
    throw refuse(
      move,
      'A move that records progress cannot be a linked step yet.',
    );
  if (declaresLinkedStep(definition))
    throw refuse(
      move,
      'A linked step cannot do a move that has a linked step itself.',
    );
}

/** The plan is worked out and kept in the database (migration 0315), from the
 * lines as they stand after this move. */
export async function keepCostPlan(
  client: PoolClient,
  {
    view,
    entityId,
    recordId,
  }: Pick<RecordMoveWritten, 'view' | 'entityId' | 'recordId'>,
  /** Absent (LINES-MOVE-1): whichever it stands in; the database asks it. */
  stage?: string,
): Promise<void> {
  if (
    !frozenLineStockBindings(view.projections.operation.payload).some(
      ({ binding: { host } }) =>
        host.entity === entityId &&
        host.costPlan &&
        (stage === undefined || host.costPlan.states.includes(stage)),
    )
  )
    return;
  await client.query(
    'SELECT north_star_internal.cost_plan_keep($1::uuid, $2::text, $3::uuid)',
    [view.release.releaseId, entityId, recordId],
  );
}

export function recordMoveAfter(move: RecordMoveWritten): RecordMoveAfter {
  requireDoorRunsAll(move);
  const { definition } = move;
  let done: 'write' | 'totals' | 'engines' = 'write';
  const next = (after: typeof done, now: typeof done) => {
    if (done !== after)
      throw new Error(
        `what follows a move ran out of order: ${now} after ${done}`,
      );
    done = now;
  };
  // POSTING-RULES-1: a step an approved posting rule names posts through the
  // kernel, and every other write to a type a rule posts (or to its lines)
  // meets the kernel's posted-record guard (orchestrator ruling 2).
  const transitionId =
    definition.effect.kind === 'transitionStateEffect'
      ? definition.effect.transition.targetId
      : null;
  const write =
    move.companyOwned && !move.verifying
      ? postingRuleWriteOf(
          move.view.projections.query.payload,
          move.entityId,
          transitionId,
        )
      : null;
  const post = async (
    client: PoolClient,
    transition: string | null,
    kind: NonNullable<typeof write>,
  ) => {
    if (!move.company)
      throw new Error('a posting rule needs the company of its write');
    try {
      await postRuleStep(
        client,
        move.view.release.releaseId,
        move.entityId,
        transition,
        move.recordId,
        move.company,
        kind,
      );
      if (kind === 'post' && move.read)
        await requireRuleWorthRead(
          client,
          move.view.release.releaseId,
          definition.operationId,
          move.recordId,
          move.company,
          move.read.worth,
          move.read.worth !== undefined &&
            (await move.read.mayReadAmount(move.company)),
        );
    } catch (error) {
      throw error instanceof PostingRuleRefusal
        ? postingRefused(move, error.reason, error.message)
        : error;
    }
  };
  return {
    async totals(parts) {
      next('write', 'totals');
      const lines = await parts.lines();
      // UNIVERSAL-CALCULATIONS-2 fix round 3 (1a): a header write that
      // re-derived its lines re-reads its own totals over them as now left.
      const own = lines.length ? await parts.own() : [];
      if (own.length) await parts.ownWritten?.();
      // Ruling 3: a line write refreshes its header's stored formulas.
      const header = await parts.header();
      await parts.kept?.();
      return {
        withChanges: (prepared) =>
          lines.length || own.length || header.length
            ? {
                ...prepared,
                changes: [
                  ...mergeFieldChanges(prepared.changes, own),
                  ...header,
                  ...lines,
                ],
              }
            : prepared,
      };
    },
    async engines(client, steps) {
      next('totals', 'engines');
      if (write) await post(client, transitionId, write);
      // MADE-PLAN-1: a record that is opened keeps what it was planned to cost.
      if (
        definition.effect.kind === 'transitionStateEffect' &&
        move.companyOwned &&
        !move.verifying
      )
        await keepCostPlan(client, move, definition.effect.toStateId);
      // LINKED-STEP S1 (A3): the write, its occurrence, its posting, then the
      // steps, all in this transaction.
      return steps ? steps() : null;
    },
    counting(run) {
      if (done !== 'engines')
        throw new Error(
          `what follows a move ran out of order: counting after ${done}`,
        );
      if (!definition.progress) return {};
      return {
        afterReceipt: (connection) =>
          run(connection, async () => {
            // Third review R1: a write deferred until after the receipt meets
            // the kernel's held-entry check again, on the row as written.
            if (write) await post(connection, null, 'edit');
          }),
      };
    },
  };
}
