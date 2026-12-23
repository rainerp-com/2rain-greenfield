import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  ReviewedLinkedSteps,
  isReviewedLinkedMove,
  type CompiledLinkedStep,
  type LinkedStepRefusal,
  staysWhereItIs,
  type ReviewedLinkedMove,
  type ReviewedLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import type { AcceptedMutationCommand } from '../../platform-runtime/src/trust/contracts.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type {
  LinkedMoveElsewhere,
  LinkedMoveReviewLine,
  LinkedMoveTarget,
  LinkedStepPreview,
  LinkedStepPreviewRequest,
  LinkedStepReviewLine,
  RegisteredTransitionOperationDefinition,
  SemanticOperationExecutionRequest,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { TrustedActorEnvelope } from '../../platform-runtime/src/trust/contracts.js';
import { buildBookingCommand } from './booking-capability-executor.js';
import { linkedMoveBypassesRule } from './posting-rule-step.js';
import {
  holdLinks,
  readHolds,
  unitNow,
  RECORD_STILL_HELD,
  stepOf,
  writeHold,
  type RecordHolder,
} from './record-holds.js';
import {
  stepOutcome,
  takesAnew,
  type StepDoes,
  type StepNow,
} from '../../canonical-model/src/record-hold.js';

/**
 * LINKED-STEP S1 + S2 (docs/design-notes/LINKED-STEP.md §3, §11): the serving
 * interpreter's half of a move that also does Hand over (S1) or Return (S2)
 * on the booking of the record its stored link names.
 *
 * No grant is written here. The step's booking grant is attested by the
 * existing issuer login (`platform.attest_booking_approval`, the 11-argument
 * form the booking executor calls) only after this interpreter has verified
 * the person's reviewed grant itself; `platform.booking_apply` then matches it
 * on the exact command bytes and consumes it, inside A's transaction.
 */
export interface LinkedStepAuthority {
  readonly verify: SemanticOperationMediationAuthority['assertConfirmationGrant'];
  readonly reviewedInput: SemanticOperationMediationAuthority['reviewedInput'];
  readonly approvalPool: Pool;
}

/** The channels a person confirms a linked step through (note Q10). */
export const LINKED_STEP_CHANNELS: ReadonlySet<string> = new Set(['UI']);

/** The one refusal a step raises; the transaction rolls back with A's move. */
export class LinkedStepRefusalError extends Error {
  override readonly name = 'LinkedStepRefusalError';
  readonly code = 'MODULE_LINKED_STEP_REFUSED' as const;
  readonly details: Readonly<Record<string, string>>;
  constructor(
    readonly reason: LinkedStepRefusal,
    readonly stepId: string,
    engineCode: string | null = null,
    /** LINKED-STEP-MOVE (amendments 11, 14): a rule's own sentence; B's move. */
    extra: { readonly message?: string; readonly operationId?: string } = {},
  ) {
    super(`linkedStep.${reason}`);
    this.details = Object.freeze({
      reason,
      stepId,
      ...(engineCode ? { engineCode } : {}),
      ...(extra.message ? { message: extra.message } : {}),
      ...(extra.operationId ? { operationId: extra.operationId } : {}),
    });
  }
}

/** RFC 4122 name-based UUID (version 5, SHA-1) under a UUID namespace. */
export function uuidV5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/gu, ''), 'hex');
  if (ns.length !== 16) throw new TypeError('namespace is not a UUID');
  const hash = createHash('sha1')
    .update(ns)
    .update(Buffer.from(name, 'utf8'))
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Note §3.2 (A4): the step's booking request key and grant id. Neither is in
 * the token; both derive from A's request key, so a fresh key after a refusal
 * gets its own grant row.
 */
export function linkedStepKeys(
  grantId: string,
  parentKey: string,
  stepId: string,
): { readonly requestKey: string; readonly grantId: string } {
  return {
    requestKey: uuidV5(parentKey, stepId),
    grantId: uuidV5(grantId, `${parentKey}\u0000${stepId}`),
  };
}

export interface LinkedStepState {
  readonly ownerCompany: string | null;
  readonly ownerRevision: number;
  /** The step operation's own permission on B (Hand over, or Return; R4). */
  readonly mayHandOver: boolean;
  /** The role's operation: Hand over (`start`, S1) or Return (S2). */
  readonly operation?: 'start' | 'return';
  /** The confirming person's name (staff account), when they have one. */
  readonly viewerName?: string | null;
  readonly now: string;
  readonly latestState: string | null;
  /**
   * S2 Return role, no live booking: the latest booking in that role, and if
   * it was returned, who returned it and when (its return history row).
   */
  readonly latest?: {
    readonly bookingId: string;
    readonly state: string;
    readonly revision: number;
    readonly resourceId: string | null;
    readonly returnedAt: string | null;
    readonly returnedBy: string | null;
    readonly returnedByName?: string | null;
  } | null;
  readonly live: {
    readonly bookingId: string;
    readonly state: 'hold' | 'confirmed' | 'inUse';
    readonly kind: string;
    readonly revision: number;
    readonly resourceId: string | null;
    readonly agreed: { readonly start: string; readonly end: string };
    readonly handedOverAt: string | null;
    readonly handedOverBy: string | null;
    readonly handedOverByName?: string | null;
  } | null;
}

export type LinkedStepRunnable =
  'handOver' | 'alreadyOut' | 'return' | 'alreadyReturned';
const RUNNABLE: ReadonlySet<string> = new Set([
  'handOver',
  'alreadyOut',
  'return',
  'alreadyReturned',
]);
export const isRunnable = (outcome: string): outcome is LinkedStepRunnable =>
  RUNNABLE.has(outcome);

/**
 * The booking a step acts on, and the outcome its state gives, ignoring
 * permission and hours (R1: what review and confirm compare). Hand over: the
 * live booking in that role. Return: the live booking; when none is live,
 * the latest one if it was returned with a return row ("already returned").
 * Null: no booking in that role (`noBooking`).
 */
export function linkedStepBooking(state: LinkedStepState): {
  readonly bookingId: string;
  readonly revision: number;
  readonly outcome: LinkedStepRunnable | LinkedStepRefusal;
} | null {
  const live = state.live;
  if (state.operation === 'return') {
    if (live)
      return {
        bookingId: live.bookingId,
        revision: live.revision,
        // Return needs the booking in use (booking.fulfilment `return`).
        outcome: live.state === 'inUse' ? 'return' : 'notOut',
      };
    const latest = state.latest;
    return latest &&
      latest.state === 'returned' &&
      latest.returnedAt &&
      latest.returnedBy
      ? {
          bookingId: latest.bookingId,
          revision: latest.revision,
          outcome: 'alreadyReturned',
        }
      : null;
  }
  if (!live) return null;
  return {
    bookingId: live.bookingId,
    revision: live.revision,
    outcome:
      live.state === 'inUse'
        ? live.handedOverAt && live.handedOverBy
          ? 'alreadyOut'
          : 'notRecorded'
        : live.state === 'confirmed'
          ? 'handOver'
          : 'notConfirmed',
  };
}

/**
 * The outcome the booking state gives (note §5): `handOver`, `alreadyOut`,
 * `return` and `alreadyReturned` can run; every other value stops the move
 * with its own sentence.
 */
export function linkedStepOutcome(
  state: LinkedStepState,
): LinkedStepRunnable | LinkedStepRefusal {
  if (!state.mayHandOver) return 'permission';
  if (state.operation === 'return')
    return linkedStepBooking(state)?.outcome ?? 'noBooking';
  const live = state.live;
  if (!live) return 'noBooking';
  // An imported in-use booking has no hand-over row: nobody recorded who
  // handed it over or when, so "already out" cannot be recorded either.
  if (live.state === 'inUse')
    return live.handedOverAt && live.handedOverBy
      ? 'alreadyOut'
      : 'notRecorded';
  if (live.state !== 'confirmed') return 'notConfirmed';
  const now = Date.parse(state.now);
  if (now < Date.parse(live.agreed.start)) return 'notStarted';
  if (now >= Date.parse(live.agreed.end)) return 'ended';
  return 'handOver';
}

const LINK_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/u;
type StorageLike = {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns?: readonly {
      readonly canonicalFieldId?: string | null;
      readonly physicalName: string;
    }[];
    readonly legalEntity?: { readonly column: string } | undefined;
    readonly recordIdentity: { readonly column: string };
    readonly optimisticRevision: { readonly column: string };
    readonly archive: { readonly archivedAtColumn: string };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly sourceEntityId: string;
    readonly targetEntityId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
};
const q = (name: string) => {
  if (!LINK_PATTERN.test(name))
    throw new LinkedStepRefusalError('unavailable', 'storage');
  return `"${name}"`;
};

/**
 * A's revision, company and the record its link names, read under the module
 * role (the caller opens it). Never a source of authority by itself: at
 * confirm, A is already locked by its own UPDATE.
 */
export async function readLinkedRecord(
  client: PoolClient,
  storage: StorageLike,
  entityId: string,
  step: CompiledLinkedStep,
  recordId: string,
): Promise<{
  revision: number;
  company: string | null;
  target: string | null;
} | null> {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  const relation = storage.relations.find(
    (r) => r.relationId === step.relationId && r.sourceEntityId === entityId,
  );
  if (!entity || !relation || relation.targetEntityId !== step.targetEntityId)
    throw new LinkedStepRefusalError('unavailable', step.stepId);
  const row = await client.query<{
    revision: string;
    company: string | null;
    target: string | null;
  }>(
    `SELECT ${q(entity.optimisticRevision.column)}::text AS revision,
            ${entity.legalEntity ? q(entity.legalEntity.column) : 'NULL::uuid'} AS company,
            ${q(relation.relationColumn.physicalName)} AS target
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(entity.recordIdentity.column)} = $1
        AND ${q(entity.archive.archivedAtColumn)} IS NULL`,
    [recordId],
  );
  const found = row.rows[0];
  return found
    ? {
        revision: Number(found.revision),
        company: found.company,
        target: found.target,
      }
    : null;
}

/** The booking state read (0132), as the runtime login. */
export async function readLinkedState(
  client: PoolClient,
  releaseId: string,
  step: CompiledLinkedStep,
  ownerId: string,
): Promise<LinkedStepState> {
  const result = await client.query<{ state: LinkedStepState }>(
    'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
    [releaseId, step.operationId, ownerId],
  );
  return result.rows[0]!.state;
}

const engineCode = (error: unknown): string | null =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === 'P0001' &&
  typeof (error as { message?: unknown }).message === 'string' &&
  /^(?:booking|linkedStep)\./u.test((error as { message: string }).message)
    ? (error as { message: string }).message
    : null;

/** Note §3.5 / §5: an engine code, raised or returned, to the step's reason. */
export function refusalForEngineCode(code: string): LinkedStepRefusal {
  switch (code) {
    case 'booking.stalePolicy':
    case 'booking.tryAgain':
      return 'tryAgain';
    case 'booking.approvalRequired':
    case 'booking.approvalSpent':
    case 'booking.staleOwnerRevision':
    case 'booking.staleRevision':
      return 'stale';
    case 'booking.endpointUnavailable':
      return 'unavailable';
    default:
      // The join writer re-reads the booking's hand-over row in A's
      // transaction; a refusal there means the booking moved after the state
      // read (a Return committed in between): review again.
      return code.startsWith('linkedStep.') ? 'stale' : 'refused';
  }
}

/**
 * LINKED-STEP-MOVE (note §3.1): B's state names the outcome -- `move` in the
 * move's from-state, `alreadyMoved` in its to-state, else `wrongState`.
 */
export function linkedMoveOutcome(
  target: Pick<LinkedMoveTarget, 'definition'>,
  state: string | null,
): 'move' | 'alreadyMoved' | 'wrongState' {
  const effect = target.definition.effect;
  return state === effect.fromStateId
    ? 'move'
    : state === effect.toStateId
      ? 'alreadyMoved'
      : 'wrongState';
}

/**
 * LINKED-STEP-MOVE: B's state, revision and company, read under the module
 * role (the caller opens it). `share` takes B's row FOR SHARE (amendment 7:
 * an already-moved B is held until A commits; lock order A then B).
 */
export async function readMoveTarget(
  client: PoolClient,
  storage: StorageLike,
  target: Pick<LinkedMoveTarget, 'definition' | 'stepId'>,
  recordId: string,
  /** BOOKING-EDGES-1: `update` waits for another holder letting go at once. */
  share: boolean | 'update',
): Promise<{
  readonly revision: number;
  readonly company: string | null;
  readonly state: string | null;
} | null> {
  const effect = target.definition.effect;
  const entity = storage.entities.find(
    (e) => e.entityId === effect.entity.targetId,
  );
  const column = entity?.columns?.find(
    (c) => c.canonicalFieldId === effect.stateFieldId,
  );
  if (!entity || !column)
    throw new LinkedStepRefusalError('unavailable', target.stepId);
  const row = await client.query<{
    revision: string;
    company: string | null;
    state: string | null;
  }>(
    `SELECT ${q(entity.optimisticRevision.column)}::text AS revision,
            ${entity.legalEntity ? q(entity.legalEntity.column) : 'NULL::uuid'} AS company,
            ${q(column.physicalName)}::text AS state
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(entity.recordIdentity.column)} = $1
        AND ${q(entity.archive.archivedAtColumn)} IS NULL${share === 'update' ? '\n      FOR UPDATE' : share ? '\n      FOR SHARE' : ''}`,
    [recordId],
  );
  const found = row.rows[0];
  return found
    ? {
        revision: Number(found.revision),
        company: found.company,
        state: found.state,
      }
    : null;
}

/** What A's step does to B as B stands (`stepOutcome`), in the review's words. */
export function moveStepOn(
  does: StepDoes,
  stopped: ReadonlySet<string>,
  target: Pick<LinkedMoveTarget, 'definition' | 'elsewhere'>,
  now: Omit<StepNow, 'others'> & { readonly heldBy: readonly RecordHolder[] },
  /** Whether a posting rule must see B's other move pressed by hand. */
  byHandOnly: (move: LinkedMoveElsewhere['definition']) => boolean,
): {
  readonly outcome:
    'move' | 'alreadyMoved' | 'wrongState' | 'stillHeld' | 'letGo' | 'goesOn';
  /** Other records that hold B, where the person has to know. */
  readonly heldBy?: readonly RecordHolder[];
  readonly stays?: LinkedMoveReviewLine['stays'];
  /** B's move from where it stands, when it is not the step's own. */
  readonly other?: LinkedMoveElsewhere;
} {
  const { fromStateId: from, toStateId: to } = target.definition.effect;
  const others = now.heldBy.length > 0;
  const outcome = stepOutcome(does, { from, to }, stopped, { ...now, others });
  const heldBy = others ? { heldBy: now.heldBy } : {};
  switch (outcome) {
    case 'free':
      return { outcome: 'letGo', stays: 'free' };
    case 'held':
      return { outcome: 'wrongState', ...heldBy };
    case 'elsewhere': {
      const ways = (target.elsewhere ?? []).filter(
        ({ definition }) => definition.effect.fromStateId === now.state,
      );
      const other = ways.find(
        ({ definition, usable }) => usable && !byHandOnly(definition),
      );
      if (other) return { outcome: 'move', other };
      return ways[0]
        ? { outcome: 'letGo', stays: 'byHand', other: ways[0] }
        : { outcome: 'letGo', stays: 'noMove' };
    }
    case 'wrongState':
      return { outcome };
    case 'stillHeld':
    case 'goesOn':
      return { outcome, ...heldBy };
    default:
      return { outcome, ...(does === 'keeps' ? heldBy : {}) };
  }
}

/** ONE-DOOR-1 with BOOKING-EDGES-1: an approval of A's move covers the step as
 * designed, so on such a move B goes the step's own way or nowhere is said. */
const notAsApproved = (
  source: RegisteredTransitionOperationDefinition,
  now: { readonly outcome: string; readonly other?: unknown },
): boolean =>
  source.effect.approval !== undefined &&
  (staysWhereItIs(now.outcome) || now.other !== undefined);

/** The record this step moves: the one A's link names, or, once A's booking
 * exchanged that one, the one A has now (`unitNow`). */
export async function moveTargetNow(
  client: PoolClient,
  view: LinkedStepPreviewRequest['view'],
  source: RegisteredTransitionOperationDefinition,
  step: CompiledLinkedStep,
  target: Pick<LinkedMoveTarget, 'definition'> | undefined,
  sourceId: string,
  linkedId: string,
): Promise<string> {
  if (!target) return linkedId;
  const { does, stopped } = stepOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    source,
    step.relationId,
    target.definition.effect,
  );
  return unitNow(
    client,
    view.release.releaseId,
    { entityId: source.effect.entity.targetId, recordId: sourceId },
    step.relationId,
    step.targetEntityId,
    linkedId,
    takesAnew(does, target.definition.effect.fromStateId, stopped),
  );
}

/** `moveStepOn` for B as it was read, with who holds it; as the runtime login. */
async function moveStepOutcome(
  client: PoolClient,
  view: LinkedStepPreviewRequest['view'],
  source: RegisteredTransitionOperationDefinition,
  relationId: string,
  target: LinkedMoveTarget,
  targetId: string,
  state: string | null,
  sourceId: string,
) {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const effect = target.definition.effect;
  const { does, stopped } = stepOf(catalog, source, relationId, effect);
  const { holders, had } =
    does === 'other'
      ? { holders: [], had: false }
      : await readHolds(
          client,
          view.release.releaseId,
          holdLinks(catalog).filter(
            (link) =>
              link.heldEntityId === effect.entity.targetId &&
              link.heldStateFieldId === effect.stateFieldId,
          ),
          targetId,
          { recordId: sourceId, relationId },
        );
  const has = holders.some((one) => one.recordId === sourceId);
  return {
    does,
    has,
    ...moveStepOn(
      does,
      stopped,
      target,
      {
        state,
        has,
        had,
        heldBy: holders.filter((one) => one.recordId !== sourceId),
      },
      ({ effect: other }) =>
        linkedMoveBypassesRule(
          view.projections.query.payload,
          other.entity.targetId,
          {
            transitionId: other.transition.targetId,
            fromStateId: other.fromStateId,
            toStateId: other.toStateId,
          },
        ),
    ),
  };
}

/**
 * LINKED-STEP-MOVE (note §4, amendments 11-12; fix round 1 item 1): B's
 * declared by-hand refusals, by code, to the step's reason. Only these are a
 * business refusal; anything else (a deadlock or serialization failure, a
 * provider failure, a bug) is not mapped and propagates unchanged to the
 * existing retry and fault path (`null`).
 */
export function refusalForMoveCode(
  code: string | null,
): LinkedStepRefusal | null {
  switch (code) {
    case 'MODULE_REVISION_CONFLICT':
    case 'MODULE_MUTATION_PRECONDITION_FAILED':
    case 'MODULE_OPERATION_PRECONDITION_REFUSED':
    case RECORD_STILL_HELD: // BOOKING-EDGES-1: another record took hold of B since the review.
      return 'stale';
    // HOLD-WRITERS-1 (review L1): a linked hold move with stock short (or a
    // hold rule) refuses as the step's rule, with its sentence.
    case 'MODULE_TRANSITION_GUARD_REFUSED':
    case 'MODULE_METER_READING_REFUSED': // SERVICE-DUE-1: a lower reading, in the meter's words.
    case 'LINE_STOCK_SLIP_WAITING':
    case 'LINE_STOCK_HOLD_REFUSED':
    case 'LINE_STOCK_DRAFT_REFUSED':
    case 'MODULE_MOVE_BOOKINGS_OPEN': // CANCEL-EFFECTS-1: an open booking blocks B's move; says why.
      return 'rule';
    // LINKED-STEP-MOVE-2: no standing decision covers B as it is now.
    case 'MODULE_MOVE_APPROVAL_REQUIRED':
      return 'needsApproval';
    case 'MODULE_OPERATION_PRECONDITION_UNSUPPORTED':
    case 'MODULE_RECORD_NOT_FOUND':
    case 'MODULE_CAPABILITY_MOVE_UNDECLARED':
    case 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED':
      return 'refused';
    default:
      return null;
  }
}

/**
 * Review (note §3.1): read-only. Reads A, its stored link and the live
 * booking in the step's role on B, and returns the display lines; the
 * reviewed steps only when every step can run.
 */
export async function previewLinkedSteps(
  client: PoolClient,
  storage: StorageLike,
  request: LinkedStepPreviewRequest,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
  /**
   * LINKED-STEP-MOVE-2: whether a standing approval covers B's move as B is
   * now. Asked only for a move that declares an approval; it uses nothing up.
   */
  approvalStands: (
    target: LinkedMoveTarget,
    recordId: string,
    expectedRevision: number,
    company: string | null,
  ) => Promise<boolean>,
): Promise<LinkedStepPreview> {
  const definition = request.definition;
  const steps = definition.effect.linkedSteps ?? [];
  const entityId = definition.effect.entity.targetId;
  const lines: LinkedStepReviewLine[] = [];
  const moveLines: LinkedMoveReviewLine[] = [];
  const reviewed: (ReviewedLinkedStep | ReviewedLinkedMove)[] = [];
  let revision = 0;
  for (const step of steps) {
    const a = await withModuleRole(() =>
      readLinkedRecord(client, storage, entityId, step, request.recordId),
    );
    if (!a || a.company !== request.company)
      throw new LinkedStepRefusalError('unavailable', step.stepId);
    revision = a.revision;
    if (a.target && step.operationKind === 'move')
      a.target = await moveTargetNow(
        client,
        request.view,
        definition,
        step,
        request.linkedMoveTargets?.find((t) => t.stepId === step.stepId),
        request.recordId,
        a.target,
      );
    const base = {
      stepId: step.stepId,
      operationId: step.operationId,
      targetEntityId: step.targetEntityId,
      targetRecordId: a.target,
    };
    if (!a.target) {
      if (step.operationKind === 'move')
        moveLines.push({ kind: 'move', ...base, outcome: 'linkEmpty' });
      else lines.push({ ...base, outcome: 'linkEmpty' });
      continue;
    }
    if (step.operationKind === 'move') {
      // LINKED-STEP-MOVE (note §3.1): B's state, revision and company through
      // A's stored link; permission and read of B are the gateway's.
      const target = request.linkedMoveTargets?.find(
        (t) => t.stepId === step.stepId,
      );
      const moveLine = (
        outcome: LinkedMoveReviewLine['outcome'],
        currentStateId: string | null = null,
      ): LinkedMoveReviewLine => ({
        kind: 'move',
        ...base,
        outcome,
        ...(target
          ? {
              fromStateId: target.definition.effect.fromStateId,
              toStateId: target.definition.effect.toStateId,
            }
          : {}),
        currentStateId,
      });
      if (!target) {
        moveLines.push(moveLine('refused'));
        continue;
      }
      const b = await withModuleRole(() =>
        readMoveTarget(client, storage, target, a.target!, false),
      );
      if (!b || b.company !== a.company) {
        moveLines.push(moveLine('unavailable'));
        continue;
      }
      const done = await moveStepOutcome(
        client,
        request.view,
        definition,
        step.relationId,
        target,
        a.target,
        b.state,
        request.recordId,
      );
      if (notAsApproved(definition, done)) {
        moveLines.push({
          ...moveLine('notAsApproved', b.state),
          ...(done.outcome === 'stillHeld' && done.heldBy
            ? { heldBy: done.heldBy }
            : {}),
        });
        continue;
      }
      const outcome =
        done.outcome === 'move' &&
        !done.other &&
        target.definition.effect.approval &&
        !(await approvalStands(target, a.target, b.revision, b.company))
          ? ('needsApproval' as const)
          : done.outcome;
      moveLines.push({
        ...moveLine(outcome, b.state),
        ...(done.heldBy ? { heldBy: done.heldBy } : {}),
        ...(done.stays ? { stays: done.stays } : {}),
        // The move a person reads about is the one that runs, or that they
        // press by hand, from where B stands.
        ...(done.other
          ? {
              operationId: done.other.definition.operationId,
              fromStateId: done.other.definition.effect.fromStateId,
            }
          : {}),
      });
      if (outcome !== 'wrongState' && outcome !== 'needsApproval')
        reviewed.push({
          stepId: step.stepId,
          targetRecordId: a.target,
          targetRevision: b.revision,
          expect: outcome,
          ...(outcome === 'move' && done.other
            ? { operationId: done.other.definition.operationId }
            : {}),
          ...(done.heldBy ? { shared: true as const } : {}),
        });
      continue;
    }
    let state: LinkedStepState;
    try {
      // A savepoint keeps a refused read from aborting the review's
      // read-only transaction.
      await client.query('SAVEPOINT linked_step_state');
      state = await readLinkedState(
        client,
        request.view.release.releaseId,
        step,
        a.target,
      );
      await client.query('RELEASE SAVEPOINT linked_step_state');
    } catch (error) {
      const code = engineCode(error);
      if (!code) throw error;
      await client.query('ROLLBACK TO SAVEPOINT linked_step_state');
      lines.push({ ...base, outcome: refusalForEngineCode(code) });
      continue;
    }
    if (state.ownerCompany !== a.company) {
      lines.push({ ...base, outcome: 'unavailable' });
      continue;
    }
    const outcome = linkedStepOutcome(state);
    const booking = linkedStepBooking(state);
    lines.push({
      ...base,
      outcome,
      resourceRecordId:
        state.live?.resourceId ?? state.latest?.resourceId ?? null,
      agreed: state.live?.agreed ?? null,
      handedOverBy: state.live?.handedOverBy ?? null,
      handedOverByName: state.live?.handedOverByName ?? null,
      handedOverAt: state.live?.handedOverAt ?? null,
      viewerName: state.viewerName ?? null,
      latestState: state.latestState,
      operation: state.operation ?? 'start',
      ...(state.operation === 'return'
        ? {
            returnedBy: state.latest?.returnedBy ?? null,
            returnedByName: state.latest?.returnedByName ?? null,
            returnedAt: state.latest?.returnedAt ?? null,
          }
        : {}),
    });
    if (isRunnable(outcome) && booking)
      reviewed.push({
        stepId: step.stepId,
        targetRecordId: a.target,
        targetRevision: state.ownerRevision,
        bookingId: booking.bookingId,
        bookingRevision: booking.revision,
        expect: outcome,
      });
  }
  return {
    recordId: request.recordId,
    expectedRevision: revision,
    lines,
    ...(moveLines.length ? { moveLines } : {}),
    ...(reviewed.length === steps.length && steps.length > 0
      ? { linkedSteps: reviewed }
      : {}),
  };
}

export interface PreparedLinkedStep {
  readonly compiled: CompiledLinkedStep;
  readonly reviewed: ReviewedLinkedStep | ReviewedLinkedMove;
  /** handOver / return only: the derived booking request key, grant id and command. */
  readonly requestKey?: string;
  readonly grantId?: string;
  readonly command?: Record<string, ImmutableJsonValue>;
}
export interface LinkedStepPlan {
  readonly human: string;
  readonly steps: readonly PreparedLinkedStep[];
}

/**
 * Before A's transaction (note §3.3, A2): the interpreter's own verify of the
 * token, the reviewed steps read from the verified token (never the request
 * body), and, for each hand-over or return, one command built once and
 * attested by the existing issuer login. An already-out or already-returned
 * step attests nothing (R3). A Return sends no `returnedQuantity` (S2, Q8):
 * the engine returns what is out.
 */
export async function prepareLinkedSteps(
  authority: LinkedStepAuthority | undefined,
  request: SemanticOperationExecutionRequest,
  definition: RegisteredTransitionOperationDefinition,
  actor: TrustedActorEnvelope,
): Promise<LinkedStepPlan> {
  const compiled = definition.effect.linkedSteps ?? [];
  const first = compiled[0]?.stepId ?? definition.operationId;
  const token = request.confirmationGrant;
  // A person confirms a linked step on the page (Q10): the same allow-list
  // the review applies, checked again here on the confirm side. GREEN-TAG-1:
  // or a person's yes that named it as the first move of an opened record.
  if (!LINKED_STEP_CHANNELS.has(request.channel) && !request.namedFirstMove)
    throw new LinkedStepRefusalError('refused', first, 'linkedStep.channel');
  if (!authority || !token)
    throw new LinkedStepRefusalError(
      'stale',
      first,
      'booking.approvalRequired',
    );
  const input = request.input as Readonly<Record<string, unknown>> | null;
  const recordId =
    input && typeof input.recordId === 'string' ? input.recordId : '';
  const grantId = authority.verify(
    request.view,
    definition,
    request.input,
    token,
  );
  const reviewedInput = authority.reviewedInput(
    request.view,
    definition.operationId,
    recordId,
    token,
  );
  const parsed = ReviewedLinkedSteps.safeParse(reviewedInput.linkedSteps);
  const human =
    actor.actor.approvingHumanId ??
    (actor.actor.executionPrincipal.kind === 'HUMAN'
      ? actor.actor.executionPrincipal.principalId
      : null);
  if (
    !grantId ||
    !human ||
    !parsed.success ||
    parsed.data.length !== compiled.length ||
    parsed.data.some((step, index) => step.stepId !== compiled[index]!.stepId)
  )
    throw new LinkedStepRefusalError(
      'stale',
      first,
      'booking.approvalRequired',
    );
  const steps: PreparedLinkedStep[] = [];
  for (const [index, reviewed] of parsed.data.entries()) {
    const step = compiled[index]!;
    // LINKED-STEP-MOVE (note §3.2): a move is a module write, not an engine
    // call; nothing is attested. The kinds must agree with the release.
    if (isReviewedLinkedMove(reviewed) !== (step.operationKind === 'move'))
      throw new LinkedStepRefusalError(
        'stale',
        step.stepId,
        'booking.approvalRequired',
      );
    if (
      isReviewedLinkedMove(reviewed) ||
      reviewed.expect === 'alreadyOut' ||
      reviewed.expect === 'alreadyReturned'
    ) {
      steps.push({ compiled: step, reviewed });
      continue;
    }
    const keys = linkedStepKeys(grantId, request.idempotencyKey, step.stepId);
    const command = buildBookingCommand(
      {
        bookingId: reviewed.bookingId,
        bookingRevision: reviewed.bookingRevision,
      },
      reviewed.targetRecordId,
      reviewed.targetRevision,
    );
    await authority.approvalPool.query(
      'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        keys.grantId,
        request.context.tenantId,
        request.context.environmentId,
        request.context.principalId,
        human,
        request.view.release.releaseId,
        request.view.pointer.fence,
        step.operationId,
        keys.requestKey,
        command,
        request.channel,
      ],
    );
    steps.push({
      compiled: step,
      reviewed,
      requestKey: keys.requestKey,
      grantId: keys.grantId,
      command,
    });
  }
  return { human, steps };
}

export type LinkedStepRunOutcome =
  'handedOver' | 'alreadyOut' | 'returned' | 'alreadyReturned';
const RUN_OUTCOME: Readonly<Record<LinkedStepRunnable, LinkedStepRunOutcome>> =
  {
    handOver: 'handedOver',
    alreadyOut: 'alreadyOut',
    return: 'returned',
    alreadyReturned: 'alreadyReturned',
  };
/** The step calls the engine (hand-over, return); the others record only. */
const appliesBooking = (expect: LinkedStepRunnable) =>
  expect === 'handOver' || expect === 'return';

export interface LinkedStepRun {
  readonly stepId: string;
  readonly targetRecordId: string;
  readonly outcome: LinkedStepRunOutcome;
  readonly bookingRequestKey: string | null;
  /** Who and when the booking event was recorded (hand-over or return row). */
  readonly handedOverBy: string;
  readonly handedOverAt: string;
}

/** LINKED-STEP-MOVE: a move step's run (note §7). */
export interface LinkedMoveRun {
  readonly stepId: string;
  readonly targetRecordId: string;
  readonly outcome: 'moved' | 'alreadyMoved' | 'stillHeld' | 'letGo' | 'goesOn';
  /** B's accepted command (moved only): its child invocation's evidence. */
  readonly command: AcceptedMutationCommand | null;
}

/**
 * LINKED-STEP-MOVE (note §3.3-§3.4): what the interpreter hands the runner
 * for a move step. `run` is the by-hand press body for B
 * (`#runLinkedMove`), handed the reviewed revision (fix round 1 item 8);
 * `lockedEpoch` takes the policy epoch lock; `onWriteClient` makes a policy
 * decision on this write's connection, inside A's transaction (§3.3, fix
 * round 1 item 3).
 */
export interface LinkedMoveHooks {
  readonly lockedEpoch: () => Promise<string>;
  readonly onWriteClient: <T>(decide: () => Promise<T>) => Promise<T>;
  readonly run: (
    target: LinkedMoveTarget,
    recordId: string,
    expectedRevision: number,
    company: string,
  ) => Promise<AcceptedMutationCommand>;
}

const moduleCode = (error: unknown): string | null =>
  typeof error === 'object' &&
  error !== null &&
  typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : null;

/**
 * LINKED-STEP-MOVE (note §3-§6): one move step in A's transaction, after A's
 * UPDATE and occurrence. B is re-derived from A's stored link and compared
 * with the review, never taken from it; B's company must equal the company
 * A's UPDATE returned (amendment 4); the epoch is locked and compared
 * (amendment 8a); the person's by-hand decision is made again at A's epoch
 * (§3.3); B's own rules run in the by-hand body (§3.4). Any refusal raises.
 */
export async function runLinkedMove(
  client: PoolClient,
  storage: StorageLike,
  request: SemanticOperationExecutionRequest,
  definition: RegisteredTransitionOperationDefinition,
  step: CompiledLinkedStep,
  reviewed: ReviewedLinkedMove,
  movedCompany: string | null,
  policyVersion: string,
  hooks: LinkedMoveHooks | undefined,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<LinkedMoveRun> {
  const recordId = (request.input as { recordId: string }).recordId;
  const target = request.linkedMoveTargets?.find(
    (t) => t.stepId === step.stepId,
  );
  const operationId = step.operationId;
  const refuse = (
    reason: LinkedStepRefusal,
    code: string | null = null,
    message?: string,
  ) =>
    new LinkedStepRefusalError(reason, step.stepId, code, {
      operationId,
      ...(message ? { message } : {}),
    });
  if (!target || !hooks || target.definition.operationId !== operationId)
    throw refuse('refused', 'linkedStep.target');
  const a = await withModuleRole(() =>
    readLinkedRecord(
      client,
      storage,
      definition.effect.entity.targetId,
      step,
      recordId,
    ),
  );
  if (!a) throw refuse('unavailable');
  if (!a.target) throw refuse('linkEmpty');
  a.target = await moveTargetNow(
    client,
    request.view,
    definition,
    step,
    target,
    recordId,
    a.target,
  );
  // Found by the link, checked, never used as a source.
  if (a.target !== reviewed.targetRecordId) throw refuse('stale');
  // Amendment 7: an already-moved B is held FOR SHARE until A commits. A step
  // that takes B or lets it go locks it before it asks who has it.
  const holding =
    stepOf(
      parsePinnedOperationCatalog(request.view.projections.operation.payload),
      definition,
      step.relationId,
      target.definition.effect,
    ).does !== 'other';
  const b = await withModuleRole(() =>
    readMoveTarget(
      client,
      storage,
      target,
      a.target!,
      holding ? 'update' : reviewed.expect === 'alreadyMoved',
    ),
  );
  // Amendment 4: B's company is the company A's UPDATE returned.
  if (
    !b ||
    movedCompany === null ||
    b.company === null ||
    b.company !== movedCompany
  )
    throw refuse('unavailable');
  // R1 analog: the same revision and the same outcome as reviewed. The
  // writer is handed the reviewed revision, never B's live one (fix round 1
  // item 8), so a change after this read refuses there too.
  const expectedRevision = reviewed.targetRevision;
  if (b.revision !== expectedRevision) throw refuse('stale');
  // BOOKING-EDGES-1: read again as B stands now, under B's lock: when the
  // last one let go meanwhile, or another took hold, review again. B left for
  // a press by hand stays so, also where this person's own rights, which the
  // review asked, are all that keeps it from moving.
  const now = await moveStepOutcome(
    client,
    request.view,
    definition,
    step.relationId,
    target,
    a.target,
    b.state,
    recordId,
  );
  if (notAsApproved(definition, now)) throw refuse('notAsApproved');
  const moves =
    reviewed.operationId === undefined
      ? target
      : target.elsewhere?.find(
          ({ definition: d, usable }) =>
            usable &&
            d.operationId === reviewed.operationId &&
            d.effect.fromStateId === b.state,
        );
  if (
    !moves ||
    (now.heldBy !== undefined) !== (reviewed.shared === true) ||
    (now.outcome === reviewed.expect
      ? reviewed.expect === 'move' &&
        (now.other === undefined) !== (reviewed.operationId === undefined)
      : !(reviewed.expect === 'letGo' && now.outcome === 'move' && now.other))
  )
    throw refuse('stale');
  // Amendment 8a: the epoch is locked here and must be A's decision epoch.
  if ((await hooks.lockedEpoch()) !== policyVersion) throw refuse('tryAgain');
  // Note §3.3: the person's decision for B's move, as a by-hand press makes
  // it, at A's epoch; on both branches (as R4); made on this write's
  // connection inside A's transaction (fix round 1 item 3).
  const input = { recordId: a.target, expectedRevision };
  const authorize = request.authorizeLinkedMove;
  const decision = authorize
    ? await hooks.onWriteClient(() =>
        authorize(
          moves.definition.operationId,
          input,
          b.company!,
          policyVersion,
        ),
      )
    : 'deny';
  // Where nothing moves on B, no right is needed there.
  if (!staysWhereItIs(reviewed.expect)) {
    if (decision === 'deny') throw refuse('permission');
    if (decision === 'epoch') throw refuse('tryAgain');
  }
  // In A's transaction and under B's row lock: A has B from here on, or no
  // longer. One that had it and keeps it has it by this move now, which says
  // the stage an exchanged one takes over. Before B moves, or A's own hold
  // would keep B back.
  if (now.does !== 'other')
    await writeHold(
      client,
      request.view.release.releaseId,
      now.does === 'keeps' ? 'took' : 'letGo',
      { entityId: definition.effect.entity.targetId, recordId },
      definition.effect.cancels === true ? null : step.relationId,
      definition.operationId,
    );
  let command: AcceptedMutationCommand | null = null;
  if (reviewed.expect === 'move') {
    try {
      command = await hooks.run(
        {
          stepId: step.stepId,
          definition: moves.definition,
          readBackDefinition: moves.readBackDefinition,
        },
        a.target,
        expectedRevision,
        b.company,
      );
    } catch (error) {
      if (error instanceof LinkedStepRefusalError) throw error;
      // Note §4 (fix round 1 item 1): only B's declared by-hand refusals are
      // the step's refusal; a deadlock, a serialization failure or any other
      // error keeps its own identity for the retry and fault path.
      const code = moduleCode(error);
      const reason = refusalForMoveCode(code);
      if (reason === null) throw error;
      throw refuse(
        reason,
        code,
        reason === 'rule' && error instanceof Error ? error.message : undefined,
      );
    }
  }
  return {
    stepId: step.stepId,
    targetRecordId: a.target,
    outcome: reviewed.expect === 'move' ? 'moved' : reviewed.expect,
    command,
  };
}

/**
 * In A's transaction, after the module-role scope has closed (note §3.4, A3):
 * A's UPDATE and its occurrence are written; B is re-derived from A's stored
 * link (A is locked by its UPDATE) and the live booking is re-derived by the
 * state read; both are compared with the reviewed values, never taken from
 * them. B is not pre-locked: `booking_apply` takes its own locks.
 */
export async function runLinkedSteps(
  client: PoolClient,
  storage: StorageLike,
  request: SemanticOperationExecutionRequest,
  definition: RegisteredTransitionOperationDefinition,
  plan: LinkedStepPlan,
  movedCompany: string | null,
  actor: TrustedActorEnvelope,
  policyVersion: string,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<readonly LinkedStepRun[]> {
  const runs: LinkedStepRun[] = [];
  const recordId = (request.input as { recordId: string }).recordId;
  for (const prepared of plan.steps) {
    const { compiled: step } = prepared;
    // LINKED-STEP-MOVE: a move step is run by `runLinkedMove`.
    if (isReviewedLinkedMove(prepared.reviewed)) continue;
    const reviewed = prepared.reviewed;
    const a = await withModuleRole(() =>
      readLinkedRecord(
        client,
        storage,
        definition.effect.entity.targetId,
        step,
        recordId,
      ),
    );
    if (!a) throw new LinkedStepRefusalError('unavailable', step.stepId);
    if (!a.target) throw new LinkedStepRefusalError('linkEmpty', step.stepId);
    // Found by the link, checked, never used as a source.
    if (a.target !== reviewed.targetRecordId)
      throw new LinkedStepRefusalError('stale', step.stepId);
    let state: LinkedStepState;
    try {
      state = await readLinkedState(
        client,
        request.view.release.releaseId,
        step,
        a.target,
      );
    } catch (error) {
      const code = engineCode(error);
      if (!code) throw error;
      throw new LinkedStepRefusalError(
        refusalForEngineCode(code),
        step.stepId,
        code,
      );
    }
    // Company match: B's company is the company A's UPDATE returned.
    if (
      movedCompany === null ||
      state.ownerCompany === null ||
      state.ownerCompany !== movedCompany
    )
      throw new LinkedStepRefusalError('unavailable', step.stepId);
    if (state.ownerRevision !== reviewed.targetRevision)
      throw new LinkedStepRefusalError('stale', step.stepId);
    // Re-derived in this transaction, never taken from the review.
    const booking = linkedStepBooking(state);
    if (!booking) throw new LinkedStepRefusalError('noBooking', step.stepId);
    // R1: the same booking, the same revision, the same outcome as reviewed.
    if (
      booking.bookingId !== reviewed.bookingId ||
      booking.revision !== reviewed.bookingRevision ||
      booking.outcome !== reviewed.expect
    )
      throw new LinkedStepRefusalError('stale', step.stepId);
    // R4: the step operation's permission on B (Hand over or Return), on
    // every branch, the already-done ones included.
    if (!state.mayHandOver)
      throw new LinkedStepRefusalError('permission', step.stepId);
    if (appliesBooking(reviewed.expect)) {
      let answer: { refused?: string };
      try {
        const response = await client.query<{ result: { refused?: string } }>(
          'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            step.operationId,
            prepared.requestKey,
            prepared.command,
            {
              ...actor.actor,
              approvalGrantId: prepared.grantId,
              requestId: actor.requestId,
              channel: request.channel,
              policyVersion,
            },
          ],
        );
        answer = response.rows[0]!.result;
      } catch (error) {
        const code = engineCode(error);
        if (!code) throw error;
        throw new LinkedStepRefusalError(
          refusalForEngineCode(code),
          step.stepId,
          code,
        );
      }
      // P2: a refusal raises, so A's UPDATE rolls back with it. One engine
      // code (`booking.invalidStart`) covers several causes; the booking
      // state read tells them apart (note §5), never the code.
      if (answer.refused) {
        const told = linkedStepOutcome(state);
        throw new LinkedStepRefusalError(
          told === 'notStarted' || told === 'ended'
            ? told
            : refusalForEngineCode(answer.refused),
          step.stepId,
          answer.refused,
        );
      }
    }
    let row: {
      rows: { result: { handedOverBy: string; handedOverAt: string } }[];
    };
    try {
      row = await client.query<{
        result: { handedOverBy: string; handedOverAt: string };
      }>(
        'SELECT platform.record_linked_step_run($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result',
        [
          request.idempotencyKey,
          step.stepId,
          recordId,
          definition.operationId,
          a.target,
          booking.bookingId,
          RUN_OUTCOME[reviewed.expect],
          prepared.requestKey ?? null,
          plan.human,
        ],
      );
    } catch (error) {
      // On the already-out branch nothing is locked: a Return committing
      // between the state read and this insert leaves no hand-over row, and
      // the join writer refuses. The move rolls back; the page reviews again.
      const code = engineCode(error);
      if (!code) throw error;
      throw new LinkedStepRefusalError(
        refusalForEngineCode(code),
        step.stepId,
        code,
      );
    }
    runs.push({
      stepId: step.stepId,
      targetRecordId: a.target,
      outcome: RUN_OUTCOME[reviewed.expect],
      bookingRequestKey: prepared.requestKey ?? null,
      handedOverBy: row.rows[0]!.result.handedOverBy,
      handedOverAt: row.rows[0]!.result.handedOverAt,
    });
  }
  return runs;
}
