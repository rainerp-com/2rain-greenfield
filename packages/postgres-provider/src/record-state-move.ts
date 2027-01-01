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
 * - RESOURCE-ALLOCATION-1 and CANCEL-EFFECTS-1 (one rule): a move out of
 *   the states a released booking role may be held in while that role still
 *   holds a live booking, and a move marked as cancelling the record while
 *   the record or one of its lines has an open booking (any writer kind).
 *   Archive is refused for every live booking already
 *   (`require_record_archivable`, migration 0088).
 *
 * - HAS-NOW-1: a move that ends the record while it still has something
 *   (`record-finish.ts`).
 *
 * - BILLED-CHARGE-1: a move out of the stages Collect bills a record in,
 *   while an issued invoice bills it (`docgen-invoiced-guard.ts`).
 *
 * `assertGatedWrite` is the same rule for a field a change approval gates
 * (X18): while the header is in one of the approval's states, a capability
 * writes the field only as it declared, within its bound.
 */
import { movesBelowLimits } from './move-approval.js';
import type { PoolClient } from 'pg';
import {
  CAPABILITY_MOVE_UNDECLARED,
  CAPABILITY_WRITE_UNBOUND,
} from '../../canonical-model/src/capability-moves.js';
import { rehearsedForApproval } from './record-writer-transaction.js';
import { isOpenItemCarryIn } from '../../canonical-model/src/open-item.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import {
  CANCEL_EFFECT_SENTENCES,
  MOVE_BOOKINGS_OPEN,
  bookingSeePermissions,
  type OpenBooking,
} from '../../canonical-model/src/cancel-effects.js';
import { bookingReleaseGuards } from '../../canonical-model/src/booking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { approvedMoveOf } from '../../runtime/src/approved-move.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { billedStageRefusal } from './docgen-invoiced-guard.js';
import { askMoveOfParts } from './part-ask.js';
import { finishRefusal } from './record-finish.js';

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

/** A button of the release makes records of this type. */
const madeByAButton = (view: RequestRuntimeView, entityId: string): boolean =>
  (
    view.projections.surface.payload as {
      readonly documentGenerations?: readonly {
        readonly target?: { kind?: string; entityId?: string };
      }[];
    } | null
  )?.documentGenerations?.some(
    ({ target }) => target?.kind === 'create' && target.entityId === entityId,
  ) === true;

/** The gateway reuses a frozen payload's parse, so this is cheap per call. */
function catalogOf(view: RequestRuntimeView): Catalog {
  return parsePinnedOperationCatalog(view.projections.operation.payload);
}

function refused(code: string, message: string, subjectId: string): never {
  throw new ModuleRuntimeInterpreterError(code, message, subjectId);
}

/** The active approved moves of a record type's lifecycle, whoever makes them. */
function approvedMoves(
  catalog: Catalog,
  entityId: string,
  stateFieldId: string,
) {
  return catalog.flatMap((operation) => {
    const move =
      operation.lifecycle === 'retired' ? undefined : approvedMoveOf(operation);
    return move?.entityId === entityId && move.stateFieldId === stateFieldId
      ? [{ operation, move }]
      : [];
  });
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
  // PARTS-2: also a step of another record's button, which presses nothing.
  await askMoveOfParts(client, writer.operationId, catalog, move);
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
    // BILL-CONTROL-1: a document of the books is moved by its own acts alone;
    // what its approved Issue leaves from is held below.
    if (
      !declared &&
      (effect.moves !== undefined ||
        approved.some(({ move: { byEngine } }) => !byEngine))
    )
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
  for (const { operation, move: gate } of approved) {
    if (
      effect.kind === 'transitionStateEffect' &&
      operation.operationId !== writer.operationId
    )
      continue;
    // Whatever stage an engine's act leads to from there (a total of nothing is
    // settled at once), it is the act that was approved.
    if (
      gate.fromStateId !== move.fromStateId ||
      (operation.effect.kind === 'transitionStateEffect' &&
        operation.effect.toStateId !== move.toStateId)
    )
      continue;
    if (rehearsedForApproval(writer)) continue;
    // BILL-CONTROL-1: a bill that was open when the books start was issued
    // before there was a rule. Known by the act's own binding; the kernel books
    // it in this same transaction, and only when its own date lies before the
    // start day (0155), so no bill of today comes in this way. ADOPT-4: where
    // no books have begun the kernel lets none in past this approval (0520).
    if (
      gate.byEngine &&
      'openItem' in writer &&
      isOpenItemCarryIn(writer.openItem) &&
      writer.openItem.item.entityId === move.entityId
    )
      continue;
    const consumed = await client.query<{ consumed: boolean }>(
      'SELECT north_star_internal.move_approval_consumed_here($1, $2, $3, $4) AS consumed',
      [move.entityId, move.recordId, move.legalEntityId, gate.transitionId],
    );
    if (
      consumed.rows[0]?.consumed !== true &&
      // APPROVE-BY-AMOUNT-1: or the gate of this very move, in this transaction,
      // found that the amount needs nobody. No other act ever asks it.
      !(
        operation.operationId === writer.operationId &&
        gate.approval.steps &&
        (await movesBelowLimits(
          client,
          move.entityId,
          move.recordId,
          gate.transitionId,
        ))
      )
    )
      refused(
        MOVE_APPROVAL_REQUIRED,
        'This action needs an approval of the current version of the record.',
        writer.operationId,
      );
  }
  // RESOURCE-ALLOCATION-1 and CANCEL-EFFECTS-1, one rule: whoever writes the
  // move (a person's move, stock, posting, settlement, fulfilment,
  // purchasing, a linked move, a workflow), the record does not move while a
  // booking it must give back is open. After the approval check, so a person
  // with no approval learns of that first.
  await requireBookingsReleased(client, view, writer, move);
  // HAS-NOW-1: and it does not finish while it still has something, whichever
  // block handed it over. One question, after the owner's own booking rule.
  await requireNothingOut(client, view, writer, move);
  // SECTIONS-ONE-BILL-1: a cancelled record that a button made can have made
  // room for another one. Whatever today's design calls the stage it leaves,
  // the store is asked: it comes back only while no other stands in its place.
  if (madeByAButton(view, move.entityId)) {
    const raised = await client.query<{ restored: boolean }>(
      'SELECT north_star_internal.docgen_restore_raised($1,$2) AS restored',
      [move.entityId, move.recordId],
    );
    if (raised.rows[0]?.restored !== true)
      refused(
        'MODULE_OPERATION_PRECONDITION_REFUSED',
        'After this record was cancelled another one was made in its place. Cancel or archive that one before taking this one up again.',
        writer.operationId,
      );
  }
  // BILLED-CHARGE-1: and what an issued invoice bills stays billable.
  const billed = await billedStageRefusal(
    client,
    view.projections.surface.payload,
    move,
  );
  if (billed) refused(billed.code, billed.message, writer.operationId);
}

/**
 * CANCEL-EFFECTS-1 (effect 1): the generic move the owner marked as
 * cancelling the record (`cancels` on its compiled effect) whose edge this
 * write makes: the writer's own move, or for a capability the marked generic
 * move on the same edge. Null for every unmarked move.
 */
function cancellingMove(
  catalog: Catalog,
  writer: RegisteredOperationDefinition,
  move: RecordStateMove,
) {
  const sameEdge = (operation: RegisteredOperationDefinition) =>
    operation.effect.kind === 'transitionStateEffect' &&
    operation.effect.cancels === true &&
    operation.effect.entity.targetId === move.entityId &&
    operation.effect.stateFieldId === move.stateFieldId &&
    operation.effect.fromStateId === move.fromStateId &&
    operation.effect.toStateId === move.toStateId;
  if (writer.effect.kind === 'transitionStateEffect')
    return sameEdge(writer) ? writer : null;
  return (
    catalog.find(
      (operation) => operation.lifecycle !== 'retired' && sameEdge(operation),
    ) ?? null
  );
}

/** A booking role's name: its Hold's label without the verb, else its slot. */
function roleName(catalog: Catalog, entityId: string, slotId: string) {
  const hold = catalog.find(
    (operation) =>
      'booking' in operation &&
      operation.booking?.ownerEntity === entityId &&
      operation.booking.slotId === slotId &&
      operation.booking.operation === 'hold',
  );
  const label = hold?.label?.replace(/^Hold /u, '') ?? '';
  return label || (slotId.split('.').at(-1) ?? slotId).replace(/_/gu, ' ');
}

/** The move's label for the sentence, from its operation. */
function moveLabel(operation: RegisteredOperationDefinition | null) {
  return operation?.label || 'This move';
}

/**
 * RESOURCE-ALLOCATION-1 and CANCEL-EFFECTS-1 (orchestrator ruling 3: one
 * rule, one read, one refusal code, one sentence). Two triggers:
 * - a move the owner marked as cancelling the record: every open booking of
 *   the record and of its lines blocks it;
 * - a move out of the states a released booking role may be held in
 *   (migration 0196): that role's live booking blocks it.
 * One read (`north_star_internal.booking_move_open`, migration 0205), asked
 * only when a trigger applies, in the writer's transaction under the owner
 * row lock (booking_apply takes the same lock, and a line's header's, before
 * it writes), READ COMMITTED only (0196's guard, run on every read). The
 * refusal names each role and its state to a person who may see the
 * record's bookings, and says only that an open booking blocks the move to
 * anyone else (ruling 7). Its details keep the reason
 * `bookingReleaseRequired` and every blocking role's slot.
 */
async function requireBookingsReleased(
  client: PoolClient,
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  move: RecordStateMove,
): Promise<void> {
  const catalog = catalogOf(view);
  const cancelling = cancellingMove(catalog, writer, move);
  const guards = bookingReleaseGuards(
    view.projections.operation.payload,
    move.entityId,
  ).filter(
    (guard) =>
      guard.stateFieldId === move.stateFieldId &&
      !guard.states.includes(move.toStateId),
  );
  if (!guards.length && !cancelling) return;
  const blocked = await openBookings(client, view, move, cancelling !== null);
  const roles = blocked.open;
  if (roles.length)
    throw new ModuleRuntimeInterpreterError(
      MOVE_BOOKINGS_OPEN,
      CANCEL_EFFECT_SENTENCES.bookingsOpen(
        moveLabel(
          cancelling ??
            (writer.effect.kind === 'transitionStateEffect' ? writer : null),
        ),
        roles.map((b) => ({
          role: roleName(catalog, b.entityId, b.slotId),
          state: b.state,
        })),
        blocked.named,
      ),
      writer.operationId,
      Object.freeze({
        reason: 'bookingReleaseRequired',
        slotId: roles[0]!.slotId,
        slotIds: [...new Set(roles.map((role) => role.slotId))].join(','),
      }),
    );
}

/** The record's bookings a move must wait for; `all`: every open one of the
 * record and its lines, else those of the roles due on this move. */
async function openBookings(
  client: PoolClient,
  view: RequestRuntimeView,
  move: RecordStateMove,
  all: boolean,
) {
  const read = await client.query<{
    blocked: {
      open: { slotId: string; entityId: string; state: OpenBooking['state'] }[];
      named: boolean;
    };
  }>(
    'SELECT north_star_internal.booking_move_open($1,$2,$3,$4,$5,$6,$7,$8,$9) AS blocked',
    [
      view.release.releaseId,
      move.entityId,
      move.recordId,
      move.stateFieldId,
      move.toStateId,
      all,
      view.principalId,
      move.legalEntityId,
      JSON.stringify(bookingSeePermissions(view.projections.query.payload)),
    ],
  );
  const blocked = read.rows[0]?.blocked;
  return { open: blocked?.open ?? [], named: blocked?.named === true };
}

/** HAS-NOW-1: the finishing record's one question (`record-finish.ts`). */
async function requireNothingOut(
  client: PoolClient,
  view: RequestRuntimeView,
  writer: RegisteredOperationDefinition,
  move: RecordStateMove,
): Promise<void> {
  const catalog = catalogOf(view);
  const cancelling = cancellingMove(catalog, writer, move);
  const refusal = await finishRefusal(client, {
    releaseId: view.release.releaseId,
    catalog,
    writer,
    cancelling: cancelling !== null,
    move,
    label: moveLabel(cancelling ?? writer),
    bookings: async () => {
      const { open, named } = await openBookings(client, view, move, true);
      return {
        named,
        open: open.map((one) => ({
          ...one,
          role: roleName(catalog, one.entityId, one.slotId),
        })),
      };
    },
  });
  if (refusal)
    throw new ModuleRuntimeInterpreterError(
      refusal.code,
      refusal.message,
      writer.operationId,
      refusal.slotIds
        ? Object.freeze({
            reason: 'bookingReleaseRequired',
            slotId: refusal.slotIds[0]!,
            slotIds: refusal.slotIds.join(','),
          })
        : undefined,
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
