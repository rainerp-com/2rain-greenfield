/**
 * X30-APPROVAL-BLOCK, rulings X15 and X18 (LEAD-C2 amendment): the single
 * state writer's check, and the gated-write check.
 *
 * Every writer of a lifecycle state column calls `assertRecordStateMove`
 * under the record's row lock, immediately before its UPDATE, whoever it is:
 * the generic transition writer (transitionRecordState) and every capability
 * that moves a record (the census in test/architecture/record-state-writers
 * .test.ts lists them and requires the call). It refuses:
 * - a move on an APPROVED edge (an active generic move with an approval has
 *   the same record type, state field, from-state and to-state) unless this
 *   same transaction consumed a matching decision for the invoked transition.
 *   A capability cannot consume one and is always refused
 *   there; the compiler refuses such a declaration earlier (X15);
 * - a capability move on an edge its operation did not declare, when the
 *   operation declares any move or the record type carries an approval.
 *
 * - RESOURCE-ALLOCATION-1: a move out of the states a released booking role
 *   may be held in while that role still holds a live booking (any writer
 *   kind). Archive is refused for every live booking already
 *   (`require_record_archivable`, migration 0088).
 *
 * `assertGatedWrite` is the same rule for a field a change approval gates
 * (X18): while the header is in one of the approval's states, a capability
 * writes the field only as it declared, within its bound.
 */
import type { PoolClient } from 'pg';
import {
  CAPABILITY_MOVE_UNDECLARED,
  CAPABILITY_WRITE_UNBOUND,
} from '../../canonical-model/src/capability-moves.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import { bookingReleaseGuards } from '../../canonical-model/src/booking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';

/** The operation writing, and the release it runs under. */
export interface StateWriter {
  readonly view: RequestRuntimeView;
  readonly definition: RegisteredOperationDefinition;
}

/** One move a writer is about to make, under the record's row lock. */
export interface RecordStateMove {
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly fromStateId: string;
  readonly toStateId: string;
  readonly recordId: string;
  /** The record's STORED company; null for a shared record type. */
  readonly legalEntityId: string | null;
}

type Catalog = ReturnType<typeof parsePinnedOperationCatalog>;

/** The gateway reuses a frozen payload's parse, so this is cheap per call. */
function catalogOf(view: RequestRuntimeView): Catalog {
  return parsePinnedOperationCatalog(view.projections.operation.payload);
}

function refused(code: string, message: string, subjectId: string): never {
  throw new ModuleRuntimeInterpreterError(code, message, subjectId);
}

/** The active approved generic moves of a record type's lifecycle. */
function approvedMoves(
  catalog: Catalog,
  entityId: string,
  stateFieldId: string,
) {
  return catalog.filter(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      operation.effect.kind === 'transitionStateEffect' &&
      operation.effect.approval !== undefined &&
      operation.effect.entity.targetId === entityId &&
      operation.effect.stateFieldId === stateFieldId,
  );
}

/**
 * The single state writer's check (X15). Call it under the record's row lock,
 * in the transaction that writes the move, immediately before the UPDATE.
 */
export async function assertRecordStateMove(
  client: PoolClient,
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  move: RecordStateMove,
): Promise<void> {
  const catalog = catalogOf(view);
  const approved = approvedMoves(catalog, move.entityId, move.stateFieldId);
  const effect = writer.effect;
  if (effect.kind === 'registeredCapabilityEffect') {
    const declared = (effect.moves ?? []).some(
      (candidate) =>
        candidate.entityId === move.entityId &&
        candidate.stateFieldId === move.stateFieldId &&
        candidate.fromStateId === move.fromStateId &&
        candidate.toStateId === move.toStateId,
    );
    if (!declared && (effect.moves !== undefined || approved.length > 0))
      refused(
        CAPABILITY_MOVE_UNDECLARED,
        'This action moves the record by a transition it does not declare.',
        writer.operationId,
      );
  } else if (
    effect.kind !== 'transitionStateEffect' ||
    effect.entity.targetId !== move.entityId ||
    effect.stateFieldId !== move.stateFieldId ||
    effect.fromStateId !== move.fromStateId ||
    effect.toStateId !== move.toStateId
  )
    refused(
      CAPABILITY_MOVE_UNDECLARED,
      'This action moves the record by a transition it does not declare.',
      writer.operationId,
    );
  for (const operation of approved) {
    if (
      effect.kind === 'transitionStateEffect' &&
      operation.operationId !== writer.operationId
    )
      continue;
    if (operation.effect.kind !== 'transitionStateEffect') continue;
    if (
      operation.effect.fromStateId !== move.fromStateId ||
      operation.effect.toStateId !== move.toStateId
    )
      continue;
    const consumed = await client.query<{ consumed: boolean }>(
      'SELECT north_star_internal.move_approval_consumed_here($1, $2, $3, $4) AS consumed',
      [
        move.entityId,
        move.recordId,
        move.legalEntityId,
        operation.effect.transition.targetId,
      ],
    );
    if (consumed.rows[0]?.consumed !== true)
      refused(
        MOVE_APPROVAL_REQUIRED,
        'This action needs an approval of the current version of the record.',
        writer.operationId,
      );
  }
  // RESOURCE-ALLOCATION-1: whoever writes the move (a person's move, stock,
  // posting, settlement, fulfilment, purchasing), a released role keeps no
  // live booking once its record is outside the role's states.
  await requireBookingsReleased(client, view, move);
}

/**
 * RESOURCE-ALLOCATION-1: refuse a move that puts the record outside the
 * states a released booking role may be held in while that role still holds
 * a live booking. Asked in the writer's transaction, under the owner row
 * lock, READ COMMITTED only (migration 0196 refuses otherwise). Every role
 * due is named in the refusal's details.
 */
async function requireBookingsReleased(
  client: PoolClient,
  view: RequestRuntimeView,
  move: RecordStateMove,
): Promise<void> {
  const guards = bookingReleaseGuards(
    view.projections.operation.payload,
    move.entityId,
  ).filter(
    (guard) =>
      guard.stateFieldId === move.stateFieldId &&
      !guard.states.includes(move.toStateId),
  );
  if (!guards.length) return;
  const due = await client.query<{
    due: { slotId: string; holdOperationId: string }[];
  }>('SELECT north_star_internal.booking_release_due($1,$2,$3,$4,$5) AS due', [
    view.release.releaseId,
    move.entityId,
    move.recordId,
    move.stateFieldId,
    move.toStateId,
  ]);
  const roles = due.rows[0]?.due ?? [];
  if (roles.length)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_OPERATION_PRECONDITION_REFUSED',
      'Cancel or return the booking on this record before it moves to this state.',
      roles[0]!.slotId,
      Object.freeze({
        reason: 'bookingReleaseRequired',
        slotId: roles[0]!.slotId,
        slotIds: roles.map((role) => role.slotId).join(','),
      }),
    );
}

/** One gated field a capability is about to write, under the row's lock. */
export interface GatedFieldWrite {
  /** The written row's record type and the field. */
  readonly entityId: string;
  readonly fieldId: string;
  /** The header whose lifecycle gates the change, and its current state. */
  readonly headerEntityId: string;
  readonly headerStateId: string;
  /** Exact decimals as canonical strings, compared by the caller's scale. */
  readonly prior: bigint;
  readonly next: bigint;
  /** The capability's own fact for the row, read under the same locks. */
  readonly fact: bigint;
  /** The update whose staged decision this transaction consumed. */
  readonly staged?: {
    client: PoolClient;
    operationId: string;
    headerId: string;
    recordId: string;
    company: string;
    expectedRevision: number;
    value: string;
  };
}

/**
 * The gated-write check (X18). A field an active change approval gates (an
 * update of the field's record type under a change approval whose header is
 * now in one of its states) is written by a capability only as declared:
 * `lowerToFact` sets it to the fact and never raises it. Anything else is
 * refused; the change goes through the approval instead.
 */
export async function assertGatedWrite(
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  write: GatedFieldWrite,
): Promise<void> {
  const gated = catalogOf(view).filter(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      operation.effect.kind === 'updateRecordEffect' &&
      operation.effect.entity.targetId === write.entityId &&
      'changeApproval' in operation &&
      operation.changeApproval !== undefined &&
      operation.changeApproval.header.entityId === write.headerEntityId &&
      operation.changeApproval.stateIds.includes(write.headerStateId),
  );
  if (!gated.length) return;
  const declared =
    writer.effect.kind === 'registeredCapabilityEffect'
      ? (writer.effect.gatedWrites ?? []).find(
          (candidate) =>
            candidate.entityId === write.entityId &&
            candidate.fieldId === write.fieldId,
        )
      : undefined;
  const staged = write.staged;
  if (
    declared?.bound === 'approvedValue' &&
    staged &&
    gated.every(
      (operation) =>
        operation.operationId === staged.operationId &&
        'changeApproval' in operation &&
        operation.changeApproval?.writer?.operationId === writer.operationId &&
        operation.changeApproval.writer.fieldIds.includes(write.fieldId),
    )
  ) {
    const check = await staged.client.query<{ consumed: boolean }>(
      'SELECT north_star_internal.change_approval_consumed_here($1,$2,$3,$4,$5,$6,$7,$8,$9) AS consumed',
      [
        staged.operationId,
        write.headerEntityId,
        staged.headerId,
        staged.company,
        write.entityId,
        staged.recordId,
        staged.expectedRevision,
        write.fieldId,
        staged.value,
      ],
    );
    if (check.rows[0]?.consumed) return;
    refused(
      CAPABILITY_WRITE_UNBOUND,
      'The amendment does not match the change approved in this transaction.',
      writer.operationId,
    );
  }
  if (
    !declared ||
    declared.bound === 'approvedValue' ||
    (declared.bound === 'lowerToFact' &&
      (write.next !== write.fact || write.next > write.prior))
  )
    refused(
      CAPABILITY_WRITE_UNBOUND,
      'This change needs an approval now: propose it, and it is applied when approved.',
      writer.operationId,
    );
}
