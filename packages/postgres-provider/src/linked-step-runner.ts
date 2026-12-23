import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  ReviewedLinkedSteps,
  isReviewedLinkedMove,
  type CompiledLinkedStep,
  isReviewedLinkedAction,
  type LinkedStepRefusal,
  type ReviewedLinkedAction,
  type ReviewedStep,
  type ReviewedLinkedMove,
} from '../../canonical-model/src/linked-step.js';
import {
  entryOfOutcome,
  outcomeActs,
  STEP_CATALOG,
  stepFamily,
  type StepFamily,
} from '../../canonical-model/src/step-catalog.js';
import type { AcceptedMutationCommand } from '../../platform-runtime/src/trust/contracts.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type {
  LinkedActionReviewLine,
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
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { buildBookingCommand } from './booking-capability-executor.js';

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
  // STEPS-1 (c): an action step without a link acts on the record itself.
  const own =
    step.relationId === undefined &&
    stepFamily(step) === 'action' &&
    step.targetEntityId === entityId;
  const relation = storage.relations.find(
    (r) => r.relationId === step.relationId && r.sourceEntityId === entityId,
  );
  if (!entity || (!own && relation?.targetEntityId !== step.targetEntityId))
    throw new LinkedStepRefusalError('unavailable', step.stepId);
  const row = await client.query<{
    revision: string;
    company: string | null;
    target: string | null;
  }>(
    `SELECT ${q(entity.optimisticRevision.column)}::text AS revision,
            ${entity.legalEntity ? q(entity.legalEntity.column) : 'NULL::uuid'} AS company,
            ${q(own ? entity.recordIdentity.column : relation!.relationColumn.physicalName)} AS target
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
  share: boolean,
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
        AND ${q(entity.archive.archivedAtColumn)} IS NULL${share ? '\n      FOR SHARE' : ''}`,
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
      return 'stale';
    // HOLD-WRITERS-1 (review L1): a linked hold move with stock short (or a
    // hold rule) refuses as the step's rule, with its sentence.
    case 'MODULE_TRANSITION_GUARD_REFUSED':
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

/** STEPS-1 (d): a refusal the acted record's own rules make, by the catalogue. */
const passes = (reason: string): boolean =>
  (STEP_CATALOG.move.mayPass ?? []).some((passed) => passed === reason);

/** What a review of one step reads through (STEPS-1: one reader per family). */
interface StepReviewRead {
  readonly client: PoolClient;
  readonly storage: StorageLike;
  readonly request: LinkedStepPreviewRequest;
  readonly withModuleRole: <T>(run: () => Promise<T>) => Promise<T>;
  /**
   * STEPS-1 (c): release verification arranges records only. It runs no engine
   * action, not even to undo it, so such a step reviews to no token there; the
   * action's own operation has its own scenario.
   */
  readonly verifying: boolean;
  /**
   * LINKED-STEP-MOVE-2: whether a standing approval covers B's move as B is
   * now. Asked only for a move that declares an approval; it uses nothing up.
   */
  readonly approvalStands: (
    target: LinkedMoveTarget,
    recordId: string,
    expectedRevision: number,
    company: string | null,
  ) => Promise<boolean>;
}
/** The record a step acts on, as its link names it now. */
interface StepReviewAt {
  readonly company: string | null;
  readonly target: string;
}
interface StepReviewed {
  readonly line?: LinkedStepReviewLine;
  readonly moveLine?: LinkedMoveReviewLine;
  readonly actionLine?: LinkedActionReviewLine;
  /** Present only when the step can run. */
  readonly reviewed?: ReviewedStep;
}
const reviewBase = (step: CompiledLinkedStep, target: string | null) => ({
  stepId: step.stepId,
  operationId: step.operationId,
  targetEntityId: step.targetEntityId,
  targetRecordId: target,
});

async function reviewMoveStep(
  read: StepReviewRead,
  step: CompiledLinkedStep,
  a: StepReviewAt,
): Promise<StepReviewed> {
  const { client, storage, request, withModuleRole, approvalStands } = read;
  const base = reviewBase(step, a.target);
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
    return { moveLine: moveLine('refused') };
  }
  const b = await withModuleRole(() =>
    readMoveTarget(client, storage, target, a.target!, false),
  );
  if (!b || b.company !== a.company) {
    return { moveLine: moveLine('unavailable') };
  }
  const reached = linkedMoveOutcome(target, b.state);
  const outcome =
    reached === 'move' &&
    target.definition.effect.approval &&
    !(await approvalStands(target, a.target, b.revision, b.company))
      ? ('needsApproval' as const)
      : reached;
  // STEPS-1 (d): the linked record's own rules refuse it now, and the owner
  // said that this action then goes on: the person is told before the yes.
  const undone = step.whenRefused === 'goOn' && passes(outcome);
  return {
    moveLine: {
      ...moveLine(outcome, b.state),
      ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
    },
    ...(undone
      ? {
          reviewed: {
            stepId: step.stepId,
            targetRecordId: a.target,
            targetRevision: b.revision,
            expect: 'notMoved' as const,
          },
        }
      : {}),
    ...(outcome === 'move' || outcome === 'alreadyMoved'
      ? {
          reviewed: {
            stepId: step.stepId,
            targetRecordId: a.target,
            targetRevision: b.revision,
            expect: outcome,
          },
        }
      : {}),
  };
}

async function reviewBookingStep(
  read: StepReviewRead,
  step: CompiledLinkedStep,
  a: StepReviewAt,
): Promise<StepReviewed> {
  const { client, request } = read;
  const base = reviewBase(step, a.target);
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
    return { line: { ...base, outcome: refusalForEngineCode(code) } };
  }
  if (state.ownerCompany !== a.company) {
    return { line: { ...base, outcome: 'unavailable' } };
  }
  const outcome = linkedStepOutcome(state);
  const booking = linkedStepBooking(state);
  const line: LinkedStepReviewLine = {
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
  };
  return {
    line,
    ...(isRunnable(outcome) && booking
      ? {
          reviewed: {
            stepId: step.stepId,
            targetRecordId: a.target,
            targetRevision: state.ownerRevision,
            bookingId: booking.bookingId,
            bookingRevision: booking.revision,
            expect: outcome,
          },
        }
      : {}),
  };
}

/** STEPS-2 (a): what a step sets a field to: the owner's value, or the day it
 * is in that company; null when its calendar gives none. */
async function setValueOf(
  { client, withModuleRole }: Pick<StepReviewRead, 'client' | 'withModuleRole'>,
  { setField }: CompiledLinkedStep,
  company: string | null,
): Promise<string | boolean | null | undefined> {
  if (setField?.value.kind !== 'today') return setField?.value.value;
  const { rows } = await withModuleRole(() =>
    client.query<{ day: string | null }>(
      'SELECT north_star_internal.module_civil_date($1,now())::text AS day',
      [company],
    ),
  );
  return rows[0]?.day ?? null;
}

const setsLine = (
  { setField }: CompiledLinkedStep,
  value: string | boolean | undefined,
) =>
  setField && value !== undefined
    ? {
        sets: {
          fieldId: setField.fieldId,
          value,
          ...(setField.value.kind === 'today' ? { today: true as const } : {}),
        },
      }
    : {};

/**
 * STEPS-1 (c): an engine action's step. Here only the record it acts on is
 * read, and the person's own open entry when it clocks them out; what the
 * action would draft, and whether its own checks let it, the gateway learns by
 * running the whole list and undoing it (`#rehearseActions`).
 */
async function reviewActionStep(
  read: StepReviewRead,
  step: CompiledLinkedStep,
  a: StepReviewAt,
): Promise<StepReviewed> {
  const { client, storage, request, withModuleRole } = read;
  const base = { kind: 'action' as const, ...reviewBase(step, a.target) };
  if (read.verifying) return { actionLine: { ...base, outcome: 'refused' } };
  const row = await withModuleRole(() =>
    readActionTarget(client, storage, step, a.target),
  );
  if (!row || row.company !== a.company)
    return { actionLine: { ...base, outcome: 'unavailable' } };
  // STEPS-2 (a): the value is fixed here and shown: the day in the company's
  // own calendar, or what the owner chose.
  const value = await setValueOf(read, step, row.company);
  if (value === null) return { actionLine: { ...base, outcome: 'refused' } };
  const clock = clockOf(request.view, step.operationId);
  const open =
    clock?.operation === 'clockOut'
      ? await openEntryHere(
          client,
          request.view.release.releaseId,
          clock.blockId,
          a.target,
        )
      : null;
  return {
    actionLine: {
      ...base,
      outcome: 'run',
      ...(open ? { clockedInAt: open.startedAt } : {}),
      ...setsLine(step, value),
    },
    reviewed: {
      stepId: step.stepId,
      targetRecordId: a.target,
      targetRevision: row.revision,
      expect: 'run',
      ...(open ? { entryId: open.entryId, entryRevision: open.revision } : {}),
      ...(value === undefined ? {} : { value }),
    },
  };
}

/** The clock binding of a step's operation, from the pinned catalog. */
function clockOf(
  view: LinkedStepPreviewRequest['view'],
  operationId: string,
): { readonly operation?: string; readonly blockId: string } | null {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === operationId);
  return operation && 'timeClock' in operation && operation.timeClock
    ? (operation.timeClock as { operation?: string; blockId: string })
    : null;
}

/** The pressing person's own open entry on this record and block, if any. */
async function openEntryHere(
  client: PoolClient,
  releaseId: string,
  blockId: string,
  recordId: string,
): Promise<{
  readonly entryId: string;
  readonly revision: number;
  readonly startedAt: string;
} | null> {
  const mine = await client.query<{
    mine: {
      readonly entries: readonly {
        readonly entryId: string;
        readonly revision: number;
        readonly recordId: string;
        readonly blockId: string;
        readonly startedAt: string;
      }[];
    } | null;
  }>('SELECT platform.time_my_open_entries($1) AS mine', [releaseId]);
  return (
    mine.rows[0]?.mine?.entries.find(
      (entry) => entry.recordId === recordId && entry.blockId === blockId,
    ) ?? null
  );
}

/** The acted record's revision and company, under the module role. */
export async function readActionTarget(
  client: PoolClient,
  storage: StorageLike,
  step: Pick<CompiledLinkedStep, 'stepId' | 'targetEntityId'>,
  recordId: string,
): Promise<{
  readonly revision: number;
  readonly company: string | null;
} | null> {
  const entity = storage.entities.find(
    (e) => e.entityId === step.targetEntityId,
  );
  if (!entity) throw new LinkedStepRefusalError('unavailable', step.stepId);
  const row = await client.query<{ revision: string; company: string | null }>(
    `SELECT ${q(entity.optimisticRevision.column)}::text AS revision,
            ${entity.legalEntity ? q(entity.legalEntity.column) : 'NULL::uuid'} AS company
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(entity.recordIdentity.column)} = $1
        AND ${q(entity.archive.archivedAtColumn)} IS NULL`,
    [recordId],
  );
  const found = row.rows[0];
  return found
    ? { revision: Number(found.revision), company: found.company }
    : null;
}

/** The reader of each family of the catalogue: a new family needs one here. */
const REVIEW_STEP: Readonly<Record<StepFamily, typeof reviewMoveStep>> = {
  booking: reviewBookingStep,
  move: reviewMoveStep,
  action: reviewActionStep,
};

/** The line of a step that stops before its own record is read. */
function stoppedLine(
  step: CompiledLinkedStep,
  target: string | null,
  outcome: 'linkEmpty' | 'sameTwice' | 'sameRecord',
): StepReviewed {
  const base = reviewBase(step, target);
  switch (stepFamily(step)) {
    case 'move':
      return { moveLine: { kind: 'move', ...base, outcome } };
    case 'action':
      return { actionLine: { kind: 'action', ...base, outcome } };
    default:
      return { line: { ...base, outcome } };
  }
}

/**
 * Review (note §3.1): read-only. Reads A, its stored link and what each step
 * acts on, and returns the display lines; the reviewed steps only when every
 * step can run.
 */
export async function previewLinkedSteps(
  client: PoolClient,
  storage: StorageLike,
  request: LinkedStepPreviewRequest,
  withModuleRole: StepReviewRead['withModuleRole'],
  approvalStands: StepReviewRead['approvalStands'],
  verifying = false,
): Promise<LinkedStepPreview> {
  const definition = request.definition;
  const steps = definition.effect.linkedSteps ?? [];
  const entityId = definition.effect.entity.targetId;
  const lines: LinkedStepReviewLine[] = [];
  const moveLines: LinkedMoveReviewLine[] = [];
  const actionLines: LinkedActionReviewLine[] = [];
  const reviewed: ReviewedStep[] = [];
  const read = {
    client,
    storage,
    request,
    withModuleRole,
    approvalStands,
    verifying,
  };
  let revision = 0;
  const acts = new Set<string>();
  // The records this list will have moved: a later move or hand-over that was
  // reviewed on such a record as it is now would find another stage.
  const moved = new Set<string>();
  const set = new Set<string>();
  for (const step of steps) {
    // STEPS-2 (b), (c): what it posts is made by the list itself: there is no
    // record to read yet. The rehearsal makes it, and reads its figures.
    if (step.madeBy) {
      const base = {
        kind: 'action' as const,
        ...reviewBase(step, null),
        madeBy: step.madeBy,
      };
      // STEPS-2: a field of that record: its value is fixed and shown here.
      const value = verifying
        ? null
        : await setValueOf(read, step, request.company);
      if (value === null) {
        actionLines.push({ ...base, outcome: 'refused' });
        continue;
      }
      actionLines.push({ ...base, outcome: 'run', ...setsLine(step, value) });
      reviewed.push({
        stepId: step.stepId,
        targetRecordId: request.recordId,
        targetRevision: revision || 1,
        expect: 'run',
        ...(value === undefined ? {} : { value }),
      });
      continue;
    }
    const a = await withModuleRole(() =>
      readLinkedRecord(client, storage, entityId, step, request.recordId),
    );
    if (!a || a.company !== request.company)
      throw new LinkedStepRefusalError('unavailable', step.stepId);
    revision = a.revision;
    const family = stepFamily(step);
    const { target, company } = a;
    // STEPS-1: two links may name one record; the same action on it twice is
    // refused here, before a yes that could never be carried out.
    const act = `${target ?? step.stepId}\u0000${step.operationId}\u0000${step.setField?.fieldId ?? ''}`;
    const twice = acts.has(act);
    acts.add(act);
    let told = twice
      ? stoppedLine(step, target, 'sameTwice')
      : target
        ? await REVIEW_STEP[family](read, step, { target, company })
        : stoppedLine(step, null, 'linkEmpty');
    if (
      told.reviewed &&
      target &&
      moved.has(target) &&
      // An engine action takes the record as it is by then.
      family !== 'action'
    )
      told = stoppedLine(step, target, 'sameRecord');
    // STEPS-2 (a): so would a hand-over, or a move with an approval of its own,
    // on a record whose field the list has set through another link.
    if (
      told.reviewed &&
      target &&
      set.has(target) &&
      (family === 'booking' ||
        request.linkedMoveTargets?.find((t) => t.stepId === step.stepId)
          ?.definition.effect.approval)
    )
      told = stoppedLine(step, target, 'sameRecord');
    if (target && step.setField) set.add(target);
    if (told.moveLine?.outcome === 'move') moved.add(target!);
    if (told.line) lines.push(told.line);
    if (told.moveLine) moveLines.push(told.moveLine);
    if (told.actionLine) actionLines.push(told.actionLine);
    if (told.reviewed) reviewed.push(told.reviewed);
  }
  return {
    recordId: request.recordId,
    expectedRevision: revision,
    lines,
    ...(moveLines.length ? { moveLines } : {}),
    ...(actionLines.length ? { actionLines } : {}),
    ...(steps.length > 1 ? { order: steps.map(({ stepId }) => stepId) } : {}),
    ...(reviewed.length === steps.length && steps.length > 0
      ? { linkedSteps: reviewed }
      : {}),
  };
}

export interface PreparedLinkedStep {
  readonly compiled: CompiledLinkedStep;
  readonly reviewed: ReviewedStep;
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
  /**
   * STEPS-1 (c): the one transaction a list with an engine action runs in. An
   * approval given for it is usable there alone (0105). In the review's
   * rehearsal nobody has approved anything yet and nothing is attested: the
   * booking engine tries the command inside that transaction, which can never
   * commit (0261), so no approval is left behind.
   */
  attempt?: {
    readonly mode: 'commit' | 'rehearsal';
    readonly attemptId: string;
  },
): Promise<LinkedStepPlan> {
  const compiled = definition.effect.linkedSteps ?? [];
  const first = compiled[0]?.stepId ?? definition.operationId;
  const token = request.confirmationGrant;
  // A person confirms a linked step on the page (Q10): the same allow-list
  // the review applies, checked again here on the confirm side.
  if (!LINKED_STEP_CHANNELS.has(request.channel))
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
    if (entryOfOutcome(reviewed.expect)?.family !== stepFamily(step))
      throw new LinkedStepRefusalError(
        'stale',
        step.stepId,
        'booking.approvalRequired',
      );
    if (
      isReviewedLinkedMove(reviewed) ||
      isReviewedLinkedAction(reviewed) ||
      !outcomeActs(reviewed.expect)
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
    if (attempt?.mode === 'rehearsal') {
      steps.push({
        compiled: step,
        reviewed,
        requestKey: keys.requestKey,
        command,
      });
      continue;
    }
    await authority.approvalPool.query(
      `SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11${attempt ? ',$12,$13' : ''})`,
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
        ...(attempt ? [attempt.mode, attempt.attemptId] : []),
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
  readonly outcome: 'moved' | 'alreadyMoved' | 'notMoved';
  /** STEPS-1 (d): why it was left undone, as the linked record refused it. */
  readonly undone?: {
    readonly operationId: string;
    readonly targetEntityId: string;
    readonly reason: LinkedStepRefusal;
    readonly message?: string;
  };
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
    stepId: string,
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
  // Found by the link, checked, never used as a source.
  if (a.target !== reviewed.targetRecordId) throw refuse('stale');
  // Amendment 7: an already-moved B is held FOR SHARE until A commits.
  const b = await withModuleRole(() =>
    readMoveTarget(
      client,
      storage,
      target,
      a.target!,
      reviewed.expect === 'alreadyMoved',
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
  // R1 analog: the same outcome as reviewed. That B is as it was reviewed was
  // asked under its lock before the press wrote anything
  // (`checkReviewedRevisions`); since then only this press can have changed
  // it, such as an order whose total counts the line a step before moved.
  const expectedRevision = b.revision;
  const reached = linkedMoveOutcome(target, b.state);
  const undone = (reason: LinkedStepRefusal, message?: string) => ({
    stepId: step.stepId,
    targetRecordId: reviewed.targetRecordId,
    outcome: 'notMoved' as const,
    undone: {
      operationId,
      targetEntityId: step.targetEntityId,
      reason,
      ...(message ? { message } : {}),
    },
    command: null,
  });
  if (
    reviewed.expect === 'notMoved'
      ? step.whenRefused !== 'goOn' || reached === 'alreadyMoved'
      : reached !== reviewed.expect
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
        authorize(operationId, input, b.company!, policyVersion),
      )
    : 'deny';
  if (decision === 'deny') throw refuse('permission');
  if (decision === 'epoch') throw refuse('tryAgain');
  // STEPS-1 (d): the review said that it stays undone. The right was asked
  // above all the same: a missing right refuses everything.
  if (reviewed.expect === 'notMoved')
    return undone(reached === 'wrongState' ? reached : 'needsApproval');
  const mayPass = step.whenRefused === 'goOn';
  let command: AcceptedMutationCommand | null = null;
  if (reviewed.expect === 'move') {
    try {
      if (mayPass) await client.query('SAVEPOINT linked_move_optional');
      command = await hooks.run(
        target,
        a.target,
        expectedRevision,
        b.company,
        step.stepId,
      );
      // Released on both ways out: a row written later in the list must carry
      // the list's own transaction number, not this step's (0082, 0114).
      if (mayPass) await client.query('RELEASE SAVEPOINT linked_move_optional');
    } catch (error) {
      if (error instanceof LinkedStepRefusalError) throw error;
      // Note §4 (fix round 1 item 1): only B's declared by-hand refusals are
      // the step's refusal; a deadlock, a serialization failure or any other
      // error keeps its own identity for the retry and fault path.
      const code = moduleCode(error);
      const reason = refusalForMoveCode(code);
      if (reason === null) throw error;
      if (mayPass && passes(reason)) {
        await client.query('ROLLBACK TO SAVEPOINT linked_move_optional');
        await client.query('RELEASE SAVEPOINT linked_move_optional');
        return undone(
          reason,
          reason === 'rule' && error instanceof Error
            ? error.message
            : undefined,
        );
      }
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
    outcome: reviewed.expect === 'move' ? 'moved' : 'alreadyMoved',
    command,
  };
}

/**
 * STEPS-1 (c): in A's transaction, before an engine action runs: the record it
 * acts on is the one A's link names now, in A's company.
 */
export async function checkActionStep(
  client: PoolClient,
  storage: StorageLike,
  sourceEntityId: string,
  recordId: string,
  step: CompiledLinkedStep,
  reviewed: ReviewedLinkedAction,
  movedCompany: string | null,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<void> {
  const [a, b] = await withModuleRole(async () => {
    const source = await readLinkedRecord(
      client,
      storage,
      sourceEntityId,
      step,
      recordId,
    );
    return [
      source,
      source?.target
        ? await readActionTarget(client, storage, step, source.target)
        : null,
    ] as const;
  });
  if (!a) throw new LinkedStepRefusalError('unavailable', step.stepId);
  if (!a.target) throw new LinkedStepRefusalError('linkEmpty', step.stepId);
  if (a.target !== reviewed.targetRecordId)
    throw new LinkedStepRefusalError('stale', step.stepId);
  if (!b || movedCompany === null || b.company !== movedCompany)
    throw new LinkedStepRefusalError('unavailable', step.stepId);
}

/**
 * STEPS-1: once, when every record of the list is locked and nothing is
 * written yet: each linked record is as the person reviewed it. What the
 * press itself changes afterwards is no change by somebody else.
 */
export async function checkReviewedRevisions(
  client: PoolClient,
  storage: StorageLike,
  steps: readonly Pick<PreparedLinkedStep, 'compiled' | 'reviewed'>[],
): Promise<void> {
  for (const { compiled, reviewed } of steps) {
    // The pressed record itself is compared by its own write.
    if (compiled.relationId === undefined) continue;
    const now = await readActionTarget(
      client,
      storage,
      compiled,
      reviewed.targetRecordId,
    );
    if (!now) throw new LinkedStepRefusalError('unavailable', compiled.stepId);
    if (now.revision !== reviewed.targetRevision)
      throw new LinkedStepRefusalError('stale', compiled.stepId);
  }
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
    if (
      isReviewedLinkedMove(prepared.reviewed) ||
      isReviewedLinkedAction(prepared.reviewed)
    )
      continue;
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
    // The step calls the engine (hand-over, return); the others record only.
    if (outcomeActs(reviewed.expect)) {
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
              ...(prepared.grantId === undefined
                ? {}
                : { approvalGrantId: prepared.grantId }),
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
