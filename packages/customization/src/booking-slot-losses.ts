import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';

/**
 * LOST-UNIT-1B: the one a tracked role has handed over can be lost: its booking
 * ends on the day it was lost and nothing comes back, and that can be taken
 * back. Two operations of the role, under the right it already has to return;
 * neither has a button: an action of the record that books does them as steps,
 * together with what else a loss means there (stock, invoice, stages).
 *
 * Like a role's exchange it is a setting of an existing role
 * (`addBookingSlotTasks` with `losses`), so a role without it keeps its bytes,
 * and `losses: null` removes it.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotLossesChoices = z.strictObject({
  losses: z.strictObject({ operationId: id, undoOperationId: id }).nullable(),
});
export type SlotLossesChoices = z.infer<typeof slotLossesChoices>;
export const slotLossesDraft = [
  z.strictObject({
    action: z.literal('allowLosses'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('stopLosses'),
    slotId: z.string().max(200),
  }),
] as const;

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';
const bookingOf = (op: Row) => op.booking as Row | undefined;

export function slotLossesIds(slotId: string) {
  const at = (rest: string) =>
    slotId.replace(':slot.', ':operation.') + '_' + rest;
  return { operationId: at('lost'), undoOperationId: at('lost_undone') };
}
export const slotLossesRevision = (slotId: string, c: SlotLossesChoices) =>
  slotId.split(':')[0]! +
  ':revision.bl_' +
  createHash('sha256')
    .update(canonicalize(['booking.slotLosses/v1', slotId, c]))
    .digest('hex');

/** The Return of every tracked role of single records. */
const returns = (source: unknown) =>
  rows(source, 'operations').filter(
    (op) =>
      active(op) &&
      bookingOf(op)?.bindingVersion === 'booking.fulfilment/v1' &&
      bookingOf(op)!.kind === 'unit' &&
      bookingOf(op)!.operation === 'return' &&
      bookingOf(op)!.records === undefined &&
      bookingOf(op)!.fulfilmentMode === 'tracked',
  );
const lossOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').find(
    (op) => active(op) && op.operationId === slotLossesIds(slotId).operationId,
  );
const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
const roleLabel = (op: Row) => String(op.label ?? '').replace(/^Return /u, '');

export const SLOT_LOSSES_SENTENCES = Object.freeze({
  notTracked: (role: string) =>
    `“${role}” records no hand-over and return, so nothing it books can be reported lost. Choose a role that tracks them.`,
  present: (role: string) =>
    `What “${role}” books can already be reported lost.`,
  absent: (role: string) =>
    `What “${role}” books cannot be reported lost today, so there is nothing to remove.`,
  inUse: (role: string) =>
    `An action still does a step that reports what “${role}” books lost, or takes that back. Take those steps off first.`,
  taken: (taken: string) => `${taken} already exists.`,
});

export interface SlotLossesTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** The name of the right it asks, which exists already. */
  readonly right: string;
  readonly allowed?: true;
  readonly movesStock?: true;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotLossesTargets(source: unknown): SlotLossesTarget[] {
  return returns(source)
    .map((op): SlotLossesTarget => {
      const b = bookingOf(op)!;
      const permission = (op.permission as Row | undefined)?.targetId;
      return {
        slotId: String(b.slotId),
        role: roleLabel(op),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        right: String(
          rows(source, 'permissions').find((p) => p.permissionId === permission)
            ?.label ?? permission,
        ),
        ...(lossOf(source, String(b.slotId)) && { allowed: true as const }),
        ...(b.stock !== undefined && { movesStock: true as const }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export const slotLossesSentence = (
  t: Pick<
    SlotLossesTarget,
    'role' | 'ownerLabel' | 'resourceLabel' | 'right' | 'movesStock'
  >,
): string =>
  `An action of a ${t.ownerLabel} can say that the ${t.resourceLabel} handed over for “${t.role}” is lost: its booking ends on a day the person enters, back to the hand-over, and it does not come back. What is charged by its use stops with that day, whatever the price rule bills of an early return.${t.movesStock ? ' Its hand-over moved stock, so the same action must take it out of stock at its cost, or nothing is done.' : ''} Later bookings of it keep their hours and are marked as needing another one. The same can be taken back by an action. This adds no button by itself: add it as a step of an action. It uses the right “${t.right}”, which exists already; no new right is made.`;

/** The member itself, all of it from the role's own ID. */
export function slotLossesMember(slotId: string, allow: boolean) {
  const choices = slotLossesChoices.parse({
    losses: allow ? slotLossesIds(slotId) : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotLossesRevision(slotId, choices),
    choices,
  };
}

export function draftSlotLosses(
  targets: readonly SlotLossesTarget[],
  choice: z.infer<(typeof slotLossesDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  const allow = choice.action === 'allowLosses';
  if (allow === !!t.allowed)
    throw new Error(
      SLOT_LOSSES_SENTENCES[allow ? 'present' : 'absent'](t.role),
    );
  return slotLossesMember(t.slotId, allow);
}

/** Writes or removes one role's losses; the plain sentence of a refusal. */
export function applySlotLosses(
  authored: Row,
  slotId: string,
  choices: SlotLossesChoices,
  name: string,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string, subject = slotId) => ({
    sentence,
    subject,
  });
  const back = returns(authored).find((op) => bookingOf(op)!.slotId === slotId);
  if (!back) return refuse(SLOT_LOSSES_SENTENCES.notTracked(name));
  const ids = slotLossesIds(slotId);
  const own = Object.values(ids);
  const operations = authored.operations as Row[];
  const held = lossOf(authored, slotId);
  if (!choices.losses) {
    if (!held) return refuse(SLOT_LOSSES_SENTENCES.absent(name));
    const design = mergedSteps(authored);
    if (
      rows(design, 'stateMachines').some((machine) =>
        rows(machine, 'transitions').some((t) =>
          stepsOfMove(design, t).some(
            (step) =>
              own.includes(String(step.operationId)) ||
              step.booked === slotId ||
              step.addLine?.slotId === slotId,
          ),
        ),
      )
    )
      return refuse(SLOT_LOSSES_SENTENCES.inUse(name));
    for (const op of operations)
      if (own.includes(String(op.operationId))) op.lifecycle = 'retired';
    return null;
  }
  if (canonicalize(choices.losses) !== canonicalize(ids))
    return refuse(
      SLOT_LOSSES_SENTENCES.notTracked(name),
      choices.losses.operationId,
    );
  if (held) return refuse(SLOT_LOSSES_SENTENCES.present(name));
  for (const [operationId, operation, label] of [
    [ids.operationId, 'return', `${name} is lost`],
    [ids.undoOperationId, 'correctActuals', `${name} is not lost`],
  ] as const) {
    // Allowed again after it was removed: the same ID comes back.
    const retired = operations.findIndex(
      (op) => op.operationId === operationId,
    );
    if (retired >= 0) {
      if (bookingOf(operations[retired]!)?.records !== 'losses')
        return refuse(SLOT_LOSSES_SENTENCES.taken(operationId));
      operations.splice(retired, 1);
    }
    const booking = structuredClone(bookingOf(back)!);
    delete booking.stock;
    const made: Row = {
      ...structuredClone(back),
      operationId,
      label,
      booking: { ...booking, operation, records: 'losses' },
    };
    // A Return may open a record; nothing came back here.
    delete made.opens;
    operations.push(made);
  }
  return null;
}

export const slotLossesStopped = (
  t: Pick<SlotLossesTarget, 'role' | 'ownerLabel'>,
): string =>
  `What “${t.role}” books on a ${t.ownerLabel} can no longer be reported lost. What was reported stays.`;
