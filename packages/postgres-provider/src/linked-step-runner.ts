import { askActOfParts } from './part-ask.js';
import { settlePart } from './ready-before.js';
import { openEntryHere } from './time-clock.js';
import {
  passingCauseOf,
  type PassingCause,
} from '../../runtime/src/operation-fault.js';
import { createHash } from 'node:crypto';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import {
  RuleInputDigests,
  isReviewedLinkedMove,
  runsStep,
  type CompiledLinkedStep,
  isReviewedLinkedAction,
  reviewedFamily,
  type LinkedStepRefusal,
  linkableBooking,
  staysWhereItIs,
  type ReviewedLinkedAction,
  type ReviewedEntry,
  type ReviewedNotProposed,
  type ReviewedRaisedBefore,
  type ReviewedStep,
  type ReviewedLinkedMove,
  type ReviewedLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import {
  actsOnTarget,
  outcomeActs,
  STEP_CATALOG,
  stepFamily,
  type StepFamily,
} from '../../canonical-model/src/step-catalog.js';
import type { AcceptedMutationCommand } from '../../platform-runtime/src/trust/contracts.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type {
  LinkedMoveElsewhere,
  LinkedActionReviewLine,
  LinkedMoveReviewLine,
  LinkedMoveTarget,
  LinkedStepPreview,
  LinkedStepPreviewRequest,
  LinkedStepReviewLine,
  RaisedBefore,
  RegisteredTransitionOperationDefinition,
  SemanticOperationExecutionRequest,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { TrustedActorEnvelope } from '../../platform-runtime/src/trust/contracts.js';
import {
  COMPANY_RULE_SENTENCES,
  CompanyRuleStop,
  entriesOfList,
  ruledSteps,
} from '../../runtime/src/company-rules.js';
import { raisedStanding } from './company-rule-raised.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import { stepRequestId } from '../../runtime/src/step-actions.js';
import { buildBookingCommand } from './booking-capability-executor.js';
import { CustodyBookingRefused } from './document-stock-custody.js';
import {
  attestStepStock,
  movedAfter,
  postStepStock,
  readStepStock,
  reviewedStock,
  stepCorrects,
  stepStockOperation,
  StepStockRefused,
  stockAsReviewed,
  stockToShow,
  unitKept,
  type AttestedStock,
  type StepStock,
} from './linked-step-stock.js';
import { takenPart } from './taken-limits.js';
import type { UnitStockRelease } from './unit-stock-transfer.js';
import { linkedMoveBypassesRule } from './posting-rule-step.js';
import { RECORD_STILL_HAS } from './record-finish.js';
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
  /** DELIVER-UNIT-1: a release's storage plan as it is stored, and its hash:
   * the stock kernel compares both with what the release persisted. */
  readonly stockRelease?: (
    releaseId: string,
  ) => Promise<Pick<UnitStockRelease, 'storage' | 'storageTargetContentHash'>>;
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
    extra: {
      readonly message?: string;
      readonly operationId?: string;
      /** LOST-SAYS-1: what ended it, where nothing changed. */
      readonly passing?: PassingCause | null;
    } = {},
  ) {
    super(`linkedStep.${reason}`);
    this.details = Object.freeze({
      reason,
      stepId,
      ...(engineCode ? { engineCode } : {}),
      ...(extra.message ? { message: extra.message } : {}),
      ...(extra.operationId ? { operationId: extra.operationId } : {}),
      ...(extra.passing ? { passing: extra.passing } : {}),
    });
  }
}

/** RFC 4122 name-based UUID (version 5, SHA-1) under a UUID namespace.
 * This is a stored name, not a secret or a signature: it must not change. */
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
    /** EXCHANGE-ASKS-1, Return role: each exchange since the hand-over, in
     * order, where the company has them written down (0343). */
    readonly exchanges?: readonly {
      readonly pressed: string;
      readonly from: string;
      readonly to: string;
    }[];
  } | null;
  /** Hand over only, no live booking: the last one, when its hours ended and
   * the engine itself marked it (0281; `withLapsedBooking`), while it may still
   * be handed over (0292, `booking_may_go_out_late`). */
  readonly lapsed?: Pick<
    NonNullable<LinkedStepState['live']>,
    'bookingId' | 'kind' | 'revision' | 'resourceId' | 'agreed'
  > | null;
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
/**
 * DELIVER-UNIT-1: the booking a Hand over with a stated time finds. Once its
 * hours are over the engine marks it, one revision later, before it does what
 * is asked (`booking_expire`); its own sweep may have done so already. Both
 * read the same here, so a review stays good when the sweep passes. A step that
 * takes no stated time never asks for this.
 */
export function withLapsedBooking(state: LinkedStepState): LinkedStepState {
  const { live, lapsed } = state;
  if (state.operation === 'return') return state;
  if (live)
    return live.state === 'confirmed' &&
      Date.parse(state.now) >= Date.parse(live.agreed.end)
      ? { ...state, live: { ...live, revision: live.revision + 1 } }
      : state;
  return lapsed
    ? {
        ...state,
        live: {
          ...lapsed,
          state: 'confirmed',
          handedOverAt: null,
          handedOverBy: null,
        },
      }
    : state;
}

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
      // COMPANY-RULES-1: refused, with where it stands and who has it.
      return { outcome, ...(does === 'asked' ? heldBy : {}) };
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
    step.relationId!,
    target.definition.effect,
  );
  return unitNow(
    client,
    view.release.releaseId,
    { entityId: source.effect.entity.targetId, recordId: sourceId },
    step.relationId!,
    step.targetEntityId,
    linkedId,
    takesAnew(does, target.definition.effect.fromStateId, stopped),
  );
}

/**
 * STEPS-1 with BOOKING-EDGES-1: the record any step of a list acts on. A move
 * asks for its own step (`moveTargetNow`); an engine action over a link by
 * which this record can have another one acts on the one it has.
 */
export async function stepTargetNow(
  client: PoolClient,
  view: LinkedStepPreviewRequest['view'],
  source: RegisteredTransitionOperationDefinition,
  step: CompiledLinkedStep,
  target: Pick<LinkedMoveTarget, 'definition'> | undefined,
  sourceId: string,
  linkedId: string,
): Promise<string> {
  switch (stepFamily(step)) {
    case 'move':
      return moveTargetNow(
        client,
        view,
        source,
        step,
        target,
        sourceId,
        linkedId,
      );
    case 'action':
      return overHoldLink(view, source, step)
        ? unitNow(
            client,
            view.release.releaseId,
            { entityId: source.effect.entity.targetId, recordId: sourceId },
            step.relationId!,
            step.targetEntityId,
            linkedId,
            false,
          )
        : linkedId;
    default:
      return linkedId;
  }
}
const overHoldLink = (
  view: LinkedStepPreviewRequest['view'],
  source: RegisteredTransitionOperationDefinition,
  step: CompiledLinkedStep,
): boolean =>
  holdLinks(
    parsePinnedOperationCatalog(view.projections.operation.payload),
  ).some(
    (link) =>
      link.relationId === step.relationId &&
      link.entityId === source.effect.entity.targetId,
  );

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
    case 'MODULE_REQUIRED_FIELD_EMPTIED': // MUST-FILL-1: B's move would leave a field empty that must be filled.
    case 'MODULE_PARTNER_CODE_TAKEN': // PARTNER-CODES-1: B's code stands for something else there.
    case 'MODULE_RECORD_TREE_REFUSED': // RECORD-TREE-1: B would stand inside itself, or in two places.
    case 'LINE_STOCK_SLIP_WAITING':
    case 'LINE_STOCK_HOLD_REFUSED':
    case 'LINE_STOCK_DRAFT_REFUSED':
    case 'LINE_STOCK_PARTS_OUT': // TAKEN-LINE-1: parts are out for B's line; says how many.
    case 'LINE_STOCK_SET_PARTS': // SETS-1: the parts of a set on B cannot be worked out; says why.
    case 'LINE_COST_OTHER_RECORD': // PARTS-BY-SECTION-1: B's line would be for a record of another one.
    case 'MODULE_NOT_OWN_LINE': // LINES-FOLLOW-1: another person made B, and this role moves only its own lines.
    case 'INVENTORY_STOCK_BOOKED': // BOOKED-STOCK-1: stock its move would hold is a booked unit's.
    case 'MODULE_MOVE_BOOKINGS_OPEN': // CANCEL-EFFECTS-1: an open booking blocks B's move; says why.
    case 'MODULE_RECORD_KEPT': // JOB-RIGHT-1: B stays as it was agreed; says so.
    case 'MODULE_APPROVED_AMOUNT_KEPT': // APPROVED-AMOUNT-1: a calculation on B's move.
    case 'MODULE_BOOKED_DATE_KEPT': // HIRE-RIGHT-1: it would part a date of B from its booking; says so.
    case 'MODULE_ARCHIVE_BOOKED': // HIRE-RIGHT-1: B is booked, and stays.
    case 'DOCGEN_LINE_INVOICED': // BILLED-CHARGE-1: B is on an issued invoice; says which.
    case 'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN': // APPROVE-BY-AMOUNT-1: an amount of B is missing, so nobody can approve it.
    case 'MODULE_PART_AWAY': // PARTS-2: B's company does not have the part of its move, or it is ending; says so.
    case RECORD_STILL_HAS: // HAS-NOW-1: B would finish with something still out; says what.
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
  const done = await moveStepOutcome(
    client,
    request.view,
    request.definition,
    step.relationId!,
    target,
    a.target,
    b.state,
    request.recordId,
  );
  if (notAsApproved(request.definition, done))
    return {
      moveLine: {
        ...moveLine('notAsApproved', b.state),
        ...(done.outcome === 'stillHeld' && done.heldBy
          ? { heldBy: done.heldBy }
          : {}),
      },
    };
  const outcome =
    done.outcome === 'move' &&
    !done.other &&
    target.definition.effect.approval &&
    !(await approvalStands(target, a.target, b.revision, b.company))
      ? ('needsApproval' as const)
      : done.outcome;
  // STEPS-1 (d): the linked record's own rules refuse it now, and the owner
  // said that this action then goes on: the person is told before the yes.
  const undone = step.whenRefused === 'goOn' && passes(outcome);
  const at = {
    stepId: step.stepId,
    targetRecordId: a.target,
    targetRevision: b.revision,
    ...(done.heldBy ? { shared: true as const } : {}),
  };
  return {
    moveLine: {
      ...moveLine(outcome, b.state),
      ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
      ...(done.heldBy ? { heldBy: done.heldBy } : {}),
      ...(done.stays ? { stays: done.stays } : {}),
      ...(step.rule ? { asked: true as const } : {}),
      // Left undone, it is let go of all the same: whoever may moves it.
      ...(undone && done.does === 'lets' ? { stays: 'byHand' as const } : {}),
      // The move a person reads about is the one that runs, or that they
      // press by hand, from where B stands.
      ...(done.other
        ? {
            operationId: done.other.definition.operationId,
            fromStateId: done.other.definition.effect.fromStateId,
          }
        : {}),
    },
    ...(undone ? { reviewed: { ...at, expect: 'notMoved' as const } } : {}),
    ...(outcome !== 'wrongState' && outcome !== 'needsApproval'
      ? {
          reviewed: {
            ...at,
            expect: outcome,
            ...(outcome === 'move' && done.other
              ? { operationId: done.other.definition.operationId }
              : {}),
          },
        }
      : {}),
  };
}

/** DELIVER-UNIT-1: the linked record's other booked units that this step does
 * not hand over, or take back: "Delivered" must not read as if all had left.
 * Roles this person may not read, and groups of units, are left out. */
async function otherUnits(
  client: PoolClient,
  view: LinkedStepPreviewRequest['view'],
  step: CompiledLinkedStep,
  ownerId: string,
): Promise<NonNullable<LinkedStepReviewLine['leaves']>> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const roleOf = (operationId: string) =>
    linkableBooking(
      catalog.find((op) => op.operationId === operationId) as never,
    );
  const own = roleOf(step.operationId);
  const found = [];
  for (const { operationId } of catalog) {
    const role = roleOf(operationId);
    if (
      !own ||
      role?.ownerEntity !== own.ownerEntity ||
      role.operation !== own.operation ||
      role.slotId === own.slotId
    )
      continue;
    await client.query('SAVEPOINT linked_step_others');
    try {
      const { live } = await readLinkedState(
        client,
        view.release.releaseId,
        { ...step, operationId },
        ownerId,
      );
      if (
        live?.resourceId &&
        live.state === (own.operation === 'start' ? 'confirmed' : 'inUse')
      )
        found.push({
          entityId: role.resourceEntity,
          recordId: live.resourceId,
        });
    } catch (error) {
      if (!engineCode(error)) throw error;
      await client.query('ROLLBACK TO SAVEPOINT linked_step_others');
    }
    await client.query('RELEASE SAVEPOINT linked_step_others');
  }
  return found;
}

async function reviewBookingStep(
  read: StepReviewRead,
  step: CompiledLinkedStep,
  a: StepReviewAt,
): Promise<StepReviewed> {
  const { client, request, storage, withModuleRole } = read;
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
  // DELIVER-UNIT-1: only a unit that is stock takes a stated time here, as its
  // own button does; the booked hours are then asked of that time.
  const stockOperation = stepStockOperation(request.view, step);
  if (stockOperation) state = withLapsedBooking(state);
  const stated = stockOperation ? request.stated : undefined;
  const outcome = linkedStepOutcome(
    stated ? { ...state, now: stated.at } : state,
  );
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
  // DELIVER-UNIT-1: a Return may also open a record, which this person adds.
  if (outcome === 'return') {
    const catalog = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    const opens = catalog.find(
      ({ operationId }) => operationId === step.operationId,
    )?.opens;
    const lines = storage.relations.find(
      ({ relationId }) => relationId === opens?.lines?.toRelationId,
    )?.sourceEntityId;
    if (opens)
      Object.assign(line, {
        opening: {
          entityId: opens.entityId,
          operationIds: [opens.entityId, lines].flatMap((entityId) =>
            catalog
              .filter(
                ({ lifecycle, effect }) =>
                  lifecycle === 'active' &&
                  effect.kind === 'createRecordEffect' &&
                  effect.entity.targetId === entityId,
              )
              .slice(0, 1)
              .map(({ operationId }) => operationId),
          ),
          moves: opens.moves ?? [],
        },
      });
  }
  // DELIVER-UNIT-1: the unit of this role is stock: what would move with it is
  // read here, told and bound. Nothing moves where nothing is done.
  const unitId = line.resourceRecordId;
  let stock: Awaited<ReturnType<typeof readStepStock>> = null;
  const acts = isRunnable(outcome) && outcomeActs(outcome);
  // Once the booked hours are over, or for a time typed outside them, the real
  // time is still asked: the engine judges the stated time, never the press.
  if (
    stockOperation &&
    (acts || outcome === 'ended' || (stated && outcome === 'notStarted'))
  ) {
    const zone =
      (
        await client.query<{ zone: string | null }>(
          'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
          [a.company],
        )
      ).rows[0]?.zone ?? null;
    const lateDays = stepLateDays(request.view, step);
    Object.assign(line, {
      moment: { now: state.now, zone, stated: stated?.at ?? null, lateDays },
    });
    // The engine decides again; what it would refuse is said now.
    const code =
      stated &&
      (Date.parse(stated.at) > Date.parse(state.now) ||
        lateDays === null ||
        (zone !== null && daysBack(stated.at, state.now, zone) > lateDays))
        ? 'booking.effectiveTimeOutsideBound'
        : stated &&
            outcome === 'return' &&
            state.live?.handedOverAt &&
            Date.parse(stated.at) < Date.parse(state.live.handedOverAt)
          ? 'booking.inconsistentTimeline'
          : null;
    if (code)
      return { line: { ...line, outcome: 'refused', engineCode: code } };
    if (!acts) return { line };
    if (!booking || !unitId) return { line: { ...line, outcome: 'refused' } };
    const target = storage as unknown as StorageTargetPayloadV1;
    Object.assign(line, {
      leaves: await otherUnits(client, request.view, step, a.target),
    });
    const kept =
      outcome === 'handOver'
        ? await unitKept(
            client,
            target,
            request.view,
            step,
            unitId,
            [request.recordId, a.target],
            withModuleRole,
          )
        : null;
    if (kept) return { line: { ...line, outcome: 'wrongState', kept } };
    try {
      stock = await withModuleRole(() =>
        readStepStock(client, target, request, stockOperation, {
          company: a.company!,
          unitId,
          bookingId: booking.bookingId,
          revision: booking.revision,
          phase: outcome === 'return' ? 'back' : 'out',
          at: stated?.at ?? null,
          corrects: stepCorrects(request.view, step),
        }),
      );
    } catch (error) {
      if (!(error instanceof CustodyBookingRefused)) throw error;
      return {
        line: { ...line, outcome: 'refused', engineCode: error.reason },
      };
    }
    if (
      outcome === 'handOver' &&
      stated &&
      stock?.subject.leg !== null &&
      stock &&
      (await movedAfter(
        client,
        request.view,
        { entityId: base.targetEntityId, recordId: a.target },
        booking.bookingId,
        stated.at,
      ))
    )
      return {
        line: {
          ...line,
          outcome: 'refused',
          engineCode: 'booking.outBeforeTakenBack',
        },
      };
    const shown = stock && stockToShow(target, stock);
    if (stock && !shown) return { line: { ...line, outcome: 'refused' } };
    Object.assign(line, { stock: shown });
  }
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
            ...(stock ? { stock: reviewedStock(stock) } : {}),
            ...(stated && outcomeActs(outcome) ? { stated } : {}),
          },
        }
      : {}),
  };
}

/** DELIVER-UNIT-1: how many days back this role lets a hand-over or a return be
 * recorded; 0 is an earlier time of the same day. Null: it takes none. */
function stepLateDays(
  view: LinkedStepPreviewRequest['view'],
  step: CompiledLinkedStep,
): number | null {
  const { booking } = (parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(({ operationId }) => operationId === step.operationId) ?? {}) as {
    readonly booking?: { readonly maxBackdateDays?: unknown };
  };
  return typeof booking?.maxBackdateDays === 'number'
    ? booking.maxBackdateDays
    : null;
}

/** Whole calendar days between two instants in the company's zone, as the
 * booking engine counts them (`booking_effective_instant`). */
export function daysBack(from: string, to: string, zone: string): number {
  const day = (instant: string) =>
    Date.parse(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(instant)),
    );
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** STEPS-2 (a): what a step sets a field to: the owner's value, or the day it
 * is in that company; null when its calendar gives none. */
async function setValueOf(
  { client, withModuleRole }: Pick<StepReviewRead, 'client' | 'withModuleRole'>,
  { setField }: CompiledLinkedStep,
  company: string | null,
): Promise<string | boolean | null | undefined> {
  // BILL-FIRST-1: a day of the record is worked out when its turn comes.
  if (setField?.value.kind === 'field') return undefined;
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
  const reviewed: ReviewedEntry[] = [];
  const raised: RaisedBefore[] = [];
  const read = {
    client,
    storage,
    request,
    withModuleRole,
    approvalStands,
    verifying,
  };
  let revision = 0;
  // COMPANY-RULES-1: without an answer no step of a rule is reviewed. The rules
  // read the record earlier, in a read of their own: it is that very record, or
  // the person looks again. The release check asks no rule (`askCompanyRules`)
  // and reads every step as proposed.
  const rules = request.asked;
  if (!verifying && ruledSteps(steps).length) {
    const now = await withModuleRole(() =>
      readActionTarget(
        client,
        storage,
        { stepId: steps[0]!.stepId, targetEntityId: entityId },
        request.recordId,
      ),
    );
    if (!rules || !now || now.company !== request.company)
      throw new LinkedStepRefusalError('unavailable', steps[0]!.stepId);
    if (now.revision !== rules.revision)
      return {
        recordId: request.recordId,
        expectedRevision: now.revision,
        lines: [],
        stopped: new CompanyRuleStop(COMPANY_RULE_SENTENCES.changed),
      };
    revision = now.revision;
  }
  const acts = new Set<string>();
  // The records this list will have moved: a later move or hand-over that was
  // reviewed on such a record as it is now would find another stage.
  const moved = new Set<string>();
  const set = new Set<string>();
  for (const step of steps) {
    if (step.rule && rules) {
      const yes = rules.answers[step.stepId] === true;
      // What its button made once and still stands: told either way, and never
      // made a second time. Only a rule's step gets this answer; every other
      // press of such a button refuses.
      const stands =
        stepFamily(step) === 'action'
          ? await raisedStanding(
              client,
              storage,
              request.view.projections.surface.payload,
              step,
              { recordId: request.recordId, company: request.company },
              withModuleRole,
              { asked: yes },
            )
          : null;
      if (stands)
        raised.push({
          stepId: step.stepId,
          operationId: step.operationId,
          entityId: stands.entityId,
          recordId: stands.recordId,
          asked: yes,
          copies: stands.copies,
        });
      // A step nobody asks for asks for nothing: no link, right or revision.
      if (!yes || stands) {
        reviewed.push(
          yes && stands
            ? {
                stepId: step.stepId,
                expect: 'raisedBefore',
                raisedRecordId: stands.recordId,
                raisedRevision: stands.revision,
              }
            : {
                stepId: step.stepId,
                expect: 'notProposed',
                ...(rules.failed ? { failed: true as const } : {}),
              },
        );
        continue;
      }
    }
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
    // LOST-UNIT-1B: what it acts on and writes is found when its turn comes;
    // the rehearsal reads it, and its digest binds it.
    if (step.acts && !actsOnTarget(step.acts)) {
      const own = await withModuleRole(() =>
        readActionTarget(
          client,
          storage,
          { stepId: step.stepId, targetEntityId: entityId },
          request.recordId,
        ),
      );
      if (!own || own.company !== request.company)
        throw new LinkedStepRefusalError('unavailable', step.stepId);
      revision = own.revision;
      actionLines.push({
        kind: 'action',
        ...reviewBase(step, request.recordId),
        outcome: verifying ? 'refused' : 'run',
      });
      if (!verifying)
        reviewed.push({
          stepId: step.stepId,
          targetRecordId: request.recordId,
          targetRevision: own.revision,
          expect: 'run',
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
    const { company } = a;
    // BOOKING-EDGES-1: once a booking exchanged it, the one this record has now.
    const target =
      a.target &&
      (await stepTargetNow(
        client,
        request.view,
        definition,
        step,
        request.linkedMoveTargets?.find((t) => t.stepId === step.stepId),
        request.recordId,
        a.target,
      ));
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
    ...(rules ? { asked: rules } : {}),
    ...(raised.length ? { raised } : {}),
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
  /** DELIVER-UNIT-1: the approval of its stock, given before the transaction;
   * `trial` in a review's rehearsal, where there is none. */
  readonly stock?: AttestedStock | 'trial';
  readonly grantId?: string;
  readonly command?: Record<string, ImmutableJsonValue>;
}
export interface LinkedStepPlan {
  readonly human: string;
  /** The steps this press does. */
  readonly steps: readonly PreparedLinkedStep[];
  /** COMPANY-RULES-1: the rules' steps it does not do. */
  readonly left?: readonly {
    readonly compiled: CompiledLinkedStep;
    readonly told: ReviewedNotProposed | ReviewedRaisedBefore;
  }[];
  /** COMPANY-RULES-1: what the rules read, as the person's yes holds it. */
  readonly read?: RuleInputDigests | undefined;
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
   * commit (0268), so no approval is left behind.
   */
  attempt?: {
    readonly mode: 'commit' | 'rehearsal';
    readonly attemptId: string;
  },
  /** DELIVER-UNIT-1: reads what a step's unit moves, before the transaction;
   * null where this runtime posts no stock. */
  stock: {
    readonly release: Pick<UnitStockRelease, 'approvalPool'>;
    readonly read: (
      stockOperationId: string,
      reviewed: ReviewedLinkedStep,
    ) => Promise<StepStock | null>;
  } | null = null,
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
  const entries = entriesOfList(compiled, reviewedInput.linkedSteps);
  const read = RuleInputDigests.optional().safeParse(reviewedInput.ruleInputs);
  const human =
    actor.actor.approvingHumanId ??
    (actor.actor.executionPrincipal.kind === 'HUMAN'
      ? actor.actor.executionPrincipal.principalId
      : null);
  if (
    !grantId ||
    !human ||
    !entries ||
    !read.success ||
    (read.data === undefined) !== (ruledSteps(compiled).length === 0)
  )
    throw new LinkedStepRefusalError(
      'stale',
      first,
      'booking.approvalRequired',
    );
  const steps: PreparedLinkedStep[] = [];
  const left: NonNullable<LinkedStepPlan['left']>[number][] = [];
  for (const [index, reviewed] of entries.entries()) {
    const step = compiled[index]!;
    if (!runsStep(reviewed)) {
      left.push({ compiled: step, told: reviewed });
      continue;
    }
    // LINKED-STEP-MOVE (note §3.2): a move is a module write, not an engine
    // call; nothing is attested. The kinds must agree with the release.
    if (reviewedFamily(reviewed) !== stepFamily(step))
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
        ...(reviewed.stated
          ? {
              effectiveAt: reviewed.stated.at,
              reason: reviewed.stated.reason,
            }
          : {}),
      },
      reviewed.targetRecordId,
      reviewed.targetRevision,
    );
    if (attempt?.mode === 'rehearsal') {
      steps.push({
        compiled: step,
        reviewed,
        requestKey: keys.requestKey,
        // The rehearsal's own derived grant names a row of that trial alone.
        grantId: keys.grantId,
        stock: 'trial',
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
    const operation = stepStockOperation(request.view, step);
    const attested =
      operation && stock
        ? await attestStepStock(
            stock.release,
            await stock.read(operation, reviewed),
            reviewed.stock,
            {
              context: request.context,
              view: request.view,
              channel: request.channel,
              human,
              grantId: keys.grantId,
              requestKey: keys.requestKey,
            },
          )
        : undefined;
    steps.push({
      compiled: step,
      reviewed,
      requestKey: keys.requestKey,
      grantId: keys.grantId,
      ...(attested ? { stock: attested } : {}),
      command,
    });
  }
  return { human, steps, left, read: read.data };
}

/**
 * COMPANY-RULES-1, in the press's transaction: each record that a rule asks for
 * and that stood when the person read the review stands still, as it was, until
 * the press is done. Gone or changed: nothing happens and the person looks
 * again.
 */
export async function checkRaisedBefore(
  client: PoolClient,
  storage: StorageLike,
  view: LinkedStepPreviewRequest['view'],
  plan: LinkedStepPlan,
  source: { readonly recordId: string; readonly company: string | null },
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
): Promise<void> {
  for (const { compiled, told } of plan.left ?? []) {
    if (told.expect !== 'raisedBefore') continue;
    const stands =
      source.company === null
        ? null
        : await raisedStanding(
            client,
            storage,
            view.projections.surface.payload,
            compiled,
            { recordId: source.recordId, company: source.company },
            withModuleRole,
            { share: true },
          );
    if (
      stands?.recordId !== told.raisedRecordId ||
      stands.revision !== told.raisedRevision
    )
      throw new LinkedStepRefusalError('stale', compiled.stepId);
  }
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
  readonly outcome:
    'moved' | 'alreadyMoved' | 'notMoved' | 'stillHeld' | 'letGo' | 'goesOn';
  /** STEPS-1 (d): why it was left undone, as the linked record refused it. */
  readonly undone?: {
    readonly operationId: string;
    readonly targetEntityId: string;
    readonly reason: LinkedStepRefusal;
    readonly message?: string;
    /** BOOKING-EDGES-1: this record no longer has it all the same. */
    readonly letGo?: true;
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
      step.relationId!,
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
  // R1 analog: the same outcome as reviewed. That B is as it was reviewed was
  // asked under its lock before the press wrote anything
  // (`checkReviewedRevisions`); since then only this press can have changed
  // it, such as an order whose total counts the line a step before moved.
  const expectedRevision = b.revision;
  // BOOKING-EDGES-1: read again as B stands now, under B's lock: when the
  // last one let go meanwhile, or another took hold, review again. B left for
  // a press by hand stays so, also where this person's own rights, which the
  // review asked, are all that keeps it from moving.
  const now = await moveStepOutcome(
    client,
    request.view,
    definition,
    step.relationId!,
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
  const undone = (reason: LinkedStepRefusal, message?: string) => ({
    stepId: step.stepId,
    targetRecordId: reviewed.targetRecordId,
    outcome: 'notMoved' as const,
    undone: {
      operationId,
      targetEntityId: step.targetEntityId,
      reason,
      ...(message ? { message } : {}),
      ...(now.does === 'lets' ? { letGo: true as const } : {}),
    },
    command: null,
  });
  // STEPS-1 (d): told as staying undone, it does so also where its rules would
  // let it move by now; one that is there already is another answer.
  const asReviewed =
    reviewed.expect === 'notMoved'
      ? step.whenRefused === 'goOn' &&
        (now.outcome === 'wrongState' || now.outcome === 'move')
      : now.outcome === reviewed.expect
        ? reviewed.expect !== 'move' ||
          (now.other === undefined) === (reviewed.operationId === undefined)
        : reviewed.expect === 'letGo' &&
          now.outcome === 'move' &&
          now.other !== undefined;
  if (
    !moves ||
    !asReviewed ||
    (now.heldBy !== undefined) !== (reviewed.shared === true)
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
  // One that is cancelled lets go of all it has, whatever its steps are about:
  // once, at the last move of its list, so that every step before still finds
  // the one this record has, as the review did.
  const letsGoOfAll =
    definition.effect.cancels === true &&
    definition.effect.linkedSteps?.findLast(
      (one) => one.operationKind === 'move',
    )?.stepId === step.stepId;
  const hold = (what: 'took' | 'letGo') =>
    writeHold(
      client,
      request.view.release.releaseId,
      what,
      { entityId: definition.effect.entity.targetId, recordId },
      letsGoOfAll ? null : step.relationId!,
      definition.operationId,
    );
  // STEPS-1 (d): the step stays undone. The right was asked above all the
  // same: a missing right refuses everything. A record that lets go lets go
  // also then: it goes on, and would have B for ever.
  const lets = now.does === 'lets' || letsGoOfAll;
  const stays = async (reason: LinkedStepRefusal, message?: string) => {
    if (lets) await hold('letGo');
    return undone(reason, message);
  };
  if (reviewed.expect === 'notMoved')
    return stays(now.outcome === 'wrongState' ? now.outcome : 'needsApproval');
  // Before the hold: a refused step that takes B leaves none behind.
  const mayPass = step.whenRefused === 'goOn' && reviewed.expect === 'move';
  const part = mayPass ? await takenPart(client, 'linked_move_optional') : null;
  // In A's transaction and under B's row lock: A has B from here on, or no
  // longer. One that had it and keeps it has it by this move now, which says
  // the stage an exchanged one takes over. Before B moves, or A's own hold
  // would keep B back.
  if (lets) await hold('letGo');
  else if (now.does === 'keeps') await hold('took');
  // COMPANY-RULES-1: only with its own move, or where that is done already.
  if (now.does === 'asked' && !letsGoOfAll) await hold('letGo');
  const passedOver = async (why: LinkedStepRefusal, message?: string) => {
    await part!.back();
    await client.query('RELEASE SAVEPOINT linked_move_optional');
    return stays(why, message);
  };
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
        step.stepId,
      );
      // TOTALS-RULE-1: a limit passes it over as any other rule of B does.
      const tooMuch = await part?.tooMuch();
      if (tooMuch) return await passedOver('rule', tooMuch.message);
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
      if (mayPass && passes(reason))
        return passedOver(
          reason,
          reason === 'rule' && error instanceof Error
            ? error.message
            : undefined,
        );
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
 * STEPS-1 (c): in A's transaction, before an engine action runs: the record it
 * acts on is the one A's link names now, in A's company.
 */
export async function checkActionStep(
  client: PoolClient,
  storage: StorageLike,
  view: LinkedStepPreviewRequest['view'],
  definition: RegisteredTransitionOperationDefinition,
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
      definition.effect.entity.targetId,
      step,
      recordId,
    );
    return [
      source,
      source?.target
        ? await readActionTarget(client, storage, step, reviewed.targetRecordId)
        : null,
    ] as const;
  });
  if (!a) throw new LinkedStepRefusalError('unavailable', step.stepId);
  if (!a.target) throw new LinkedStepRefusalError('linkEmpty', step.stepId);
  // By now the list may have let it go: which one an exchange left here was
  // asked before the press wrote anything (`checkReviewedRevisions`).
  if (
    a.target !== reviewed.targetRecordId &&
    !overHoldLink(view, definition, step)
  )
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
  source: {
    readonly view: LinkedStepPreviewRequest['view'];
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
  },
): Promise<void> {
  for (const { compiled, reviewed } of steps) {
    // The pressed record itself is compared by its own write; a line that the
    // list adds to the record above is no record yet.
    if (compiled.relationId === undefined || compiled.addLine) continue;
    if (
      stepFamily(compiled) === 'action' &&
      overHoldLink(source.view, source.definition, compiled)
    ) {
      const a = await readLinkedRecord(
        client,
        storage,
        source.definition.effect.entity.targetId,
        compiled,
        source.recordId,
      );
      if (
        a?.target &&
        (await stepTargetNow(
          client,
          source.view,
          source.definition,
          compiled,
          undefined,
          source.recordId,
          a.target,
        )) !== reviewed.targetRecordId
      )
        throw new LinkedStepRefusalError('stale', compiled.stepId);
    }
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

/** DELIVER-UNIT-1: what the interpreter hands the runner for a unit that is
 * stock. */
export interface LinkedStockHooks {
  readonly release: UnitStockRelease;
  /** A policy decision on this write's connection (`LinkedMoveHooks`). */
  readonly onWriteClient: LinkedMoveHooks['onWriteClient'];
  /** The correlation of the press, which its stock carries too. */
  readonly correlationId: string;
}

/**
 * DELIVER-UNIT-1: the hand-over or return of a unit that is stock, through the
 * posting kernel, which applies the booking itself. False: this step moves no
 * stock, and the booking engine is called alone. What moves is read again under
 * the stock locks and compared with what the person read; the right to move
 * stock is the pressing person's own, asked at this press's policy epoch, which
 * the kernel then locks and compares.
 */
async function runStepStock(
  client: PoolClient,
  request: SemanticOperationExecutionRequest,
  prepared: PreparedLinkedStep,
  reviewed: ReviewedLinkedStep,
  human: string,
  company: string,
  unitId: string | null,
  actor: TrustedActorEnvelope,
  policyVersion: string,
  withModuleRole: <T>(run: () => Promise<T>) => Promise<T>,
  hooks: LinkedStockHooks | null,
): Promise<boolean> {
  const { compiled: step } = prepared;
  const operation = stepStockOperation(request.view, step);
  const refuse = (
    reason: LinkedStepRefusal,
    code: string | null,
    message?: string | null,
    passing?: PassingCause | null,
  ) =>
    new LinkedStepRefusalError(reason, step.stepId, code, {
      operationId: step.operationId,
      ...(message ? { message } : {}),
      ...(passing ? { passing } : {}),
    });
  if (!operation) {
    if (reviewed.stock) throw refuse('stale', 'booking.stockReviewChanged');
    return false;
  }
  if (!hooks || !unitId || !prepared.requestKey || !prepared.grantId)
    throw refuse('refused', 'booking.stockTransferRequired');
  if (
    reviewed.expect === 'handOver' &&
    (await unitKept(
      client,
      hooks.release.storage,
      request.view,
      step,
      unitId,
      [
        (request.input as { readonly recordId: string }).recordId,
        reviewed.targetRecordId,
      ],
      withModuleRole,
    ))
  )
    throw refuse('wrongState', 'booking.resourceBlocked');
  let now: Awaited<ReturnType<typeof readStepStock>>;
  try {
    now = await withModuleRole(() =>
      readStepStock(client, hooks.release.storage, request, operation, {
        company,
        unitId,
        bookingId: reviewed.bookingId,
        revision: reviewed.bookingRevision,
        phase: reviewed.expect === 'return' ? 'back' : 'out',
        at: reviewed.stated?.at ?? null,
        corrects: stepCorrects(request.view, step),
      }),
    );
  } catch (error) {
    if (!(error instanceof CustodyBookingRefused)) throw error;
    throw refuse('refused', error.reason);
  }
  if (!stockAsReviewed(now, reviewed.stock))
    throw refuse('stale', 'booking.stockReviewChanged');
  // A Return of a unit that left before its role moved stock.
  if (!now) return false;
  const authorize = request.authorizeLinkedStock;
  const decision = authorize
    ? await hooks.onWriteClient(() =>
        authorize(operation, company, policyVersion),
      )
    : 'deny';
  if (decision === 'epoch') throw refuse('tryAgain', 'booking.tryAgain');
  if (decision !== 'allow')
    throw refuse('permission', 'booking.stockNotPermitted');
  const requestId = stepRequestId(request.idempotencyKey, step.stepId);
  try {
    await postStepStock(hooks.release, now, request, {
      host: { client, requestId, correlationId: hooks.correlationId },
      human,
      grantId: prepared.grantId,
      attested: prepared.stock,
      requestKey: prepared.requestKey,
      operationId: step.operationId,
      command: prepared.command!,
      actor,
      bookingActor: {
        ...actor.actor,
        // In a trial the booking engine writes its own (0268).
        ...(prepared.stock === 'trial'
          ? {}
          : { approvalGrantId: prepared.grantId }),
        requestId,
        channel: request.channel,
        policyVersion,
      },
      policyVersion,
      evaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
    });
  } catch (error) {
    if (!(error instanceof StepStockRefused)) throw error;
    throw error.reason
      ? refuse(
          refusalForEngineCode(error.reason),
          error.reason,
          null,
          error.reason === 'booking.tryAgain'
            ? passingCauseOf(error.cause)
            : null,
        )
      : refuse('rule', null, error.sentence);
  }
  return true;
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
  /** DELIVER-UNIT-1: how the stock of a unit that is stock is posted; null
   * where this runtime posts none (then such a step is refused). */
  stock: LinkedStockHooks | null = null,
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
      if (stepStockOperation(request.view, step))
        state = withLapsedBooking(state);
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
    // PARTS-2: its booking is written here and comes in by no door.
    if (outcomeActs(reviewed.expect))
      await askActOfParts(client, step.operationId, movedCompany);
    // The step calls the engine (hand-over, return); the others record only.
    const stocked =
      outcomeActs(reviewed.expect) &&
      (await runStepStock(
        client,
        request,
        prepared,
        reviewed,
        plan.human,
        movedCompany,
        state.live?.resourceId ?? null,
        actor,
        policyVersion,
        withModuleRole,
        stock,
      ));
    if (!stocked && outcomeActs(reviewed.expect)) {
      let answer: { refused?: string; invocationId?: string };
      try {
        const response = await client.query<{ result: typeof answer }>(
          'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            step.operationId,
            prepared.requestKey,
            prepared.command,
            {
              ...actor.actor,
              ...(prepared.grantId === undefined || prepared.stock === 'trial'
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
      // CLOSE-LIST-1: the step waits for lists of its own.
      await settlePart(client, {
        operationId: step.operationId,
        recordId: String(prepared.command?.recordId),
        invocationId: answer.invocationId,
      });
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
