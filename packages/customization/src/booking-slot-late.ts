import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { z } from 'zod';

import { slotDatesTargets } from './booking-slot-dates.js';
import { MAX_BOOKING_BACKDATE_DAYS } from '../../canonical-model/src/booking-binding-schema.js';

/**
 * GOING-OUT-1: what a role books can still be handed over once its booked end
 * has passed: the hand-over then asks for the new end, and moves the booking to
 * it in the same commit, or does neither. Without it such a hand-over stays
 * refused until somebody books again.
 *
 * Like a role's change of dates it is a setting of an existing role
 * (`addBookingSlotTasks` with `late`), and it stands on that change: whoever
 * presses needs its right too, and the dates of the record follow as it says.
 * A role without it keeps its bytes, and `late: null` takes it off. It adds no
 * operation, no button and no right.
 */
export const slotLateChoices = z.strictObject({
  late: z.literal(true).nullable(),
});
export type SlotLateChoices = z.infer<typeof slotLateChoices>;
export const slotLateDraft = [
  z.strictObject({
    action: z.literal('allowLate'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('stopLate'),
    slotId: z.string().max(200),
  }),
] as const;

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const bookingOf = (op: Row) => op.booking as Row | undefined;
/** What the other actions of a role take from its hand-over: a new end is a
 * matter of the hand-over alone, whichever of them was chosen first. */
export const asHandedOver = (booking: Row): Row => {
  const { lateEnd: _late, ...rest } = structuredClone(booking);
  void _late;
  return rest;
};

export function slotLateRevision(slotId: string, c: SlotLateChoices) {
  return (
    slotId.split(':')[0]! +
    ':revision.bl_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotLate/v1', slotId, c]))
      .digest('hex')
  );
}

export const SLOT_LATE_SENTENCES = Object.freeze({
  unknown: 'Choose a listed booking role that is handed over and returned.',
  dates: (role: string) =>
    `Let the dates of “${role}” be changed first: a hand-over after the booked end changes them.`,
  present: (role: string) =>
    `“${role}” can already be handed over after its booked end, with a new end.`,
  needed: (role: string) =>
    `“${role}” can be handed over after its booked end, which changes its dates. Take that off first.`,
  absent: (role: string) =>
    `“${role}” cannot be handed over after its booked end today, so there is nothing to remove.`,
});

/** The operations of a role that say it: its Hand over, which asks and moves,
 * and its Hold, whose word each booking keeps. */
const saying = (source: unknown, slotId: string) =>
  rows(source, 'operations').filter((op) => {
    const b = bookingOf(op);
    return (
      op.lifecycle !== 'retired' &&
      b?.slotId === slotId &&
      b.kind === 'unit' &&
      b.fulfilmentMode === 'tracked' &&
      ((b.bindingVersion === 'booking.fulfilment/v1' &&
        b.operation === 'start') ||
        (b.bindingVersion === 'booking.commitment/v1' &&
          b.operation === 'hold'))
    );
  });

export interface SlotLateTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** Its dates can be changed, and which ones of the record follow. */
  readonly follows?: readonly string[];
  /** It can be handed over late today. */
  readonly allowed?: true;
  /** Why it cannot be allowed as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotLateTargets(source: unknown): SlotLateTarget[] {
  return slotDatesTargets(source).flatMap((t): SlotLateTarget[] => {
    const own = saying(source, t.slotId);
    if (own.length < 2) return [];
    const { record } = t.allowed ?? { record: null };
    return [
      {
        slotId: t.slotId,
        role: t.role,
        ownerLabel: t.ownerLabel,
        resourceLabel: t.resourceLabel,
        ...(record && {
          follows: [record.start, record.end].map(
            (field) => t.dates.find((d) => d.id === field)?.label ?? field,
          ),
        }),
        ...(own.every((op) => bookingOf(op)!.lateEnd === true) && {
          allowed: true as const,
        }),
        ...(!t.allowed && { problem: SLOT_LATE_SENTENCES.dates(t.role) }),
      },
    ];
  });
}

/** What the owner turns on, in full: the form and the approver read the same. */
export const slotLateSentence = (
  t: Pick<SlotLateTarget, 'role' | 'ownerLabel' | 'resourceLabel' | 'follows'>,
): string =>
  `A ${t.resourceLabel} booked as “${t.role}” on a ${t.ownerLabel} can be handed over after its booked end has passed, up to ${String(MAX_BOOKING_BACKDATE_DAYS)} days later. The hand-over then asks for the new end. Before the yes the person reads the old and the new dates, what they cost, and any other booking in the way; one that is promised to somebody else for the new days is refused. The yes changes the end and hands over together, or does neither. ${t.follows ? `“${t.follows[1]!}” of the ${t.ownerLabel} changes with it. ` : ''}The start stays, so the price is worked out for all the days, exactly as when the end is changed first. Nobody gets a right: the person needs the one to hand over and the one to change the dates. For so long the dates of the ${t.ownerLabel} do not change by themselves.`;

/** The member itself, all of it from the role's own ID. */
export function slotLateMember(slotId: string, allow: boolean) {
  const choices = slotLateChoices.parse({ late: allow ? true : null });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotLateRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotLate(
  targets: readonly SlotLateTarget[],
  choice: z.infer<(typeof slotLateDraft)[number]>,
) {
  const t = targets.find((one) => one.slotId === choice.slotId);
  if (!t) throw new Error(SLOT_LATE_SENTENCES.unknown);
  const allow = choice.action === 'allowLate';
  if (allow && t.allowed) throw new Error(SLOT_LATE_SENTENCES.present(t.role));
  if (!allow && !t.allowed) throw new Error(SLOT_LATE_SENTENCES.absent(t.role));
  if (allow && t.problem) throw new Error(t.problem);
  return slotLateMember(t.slotId, allow);
}

/** Writes or removes it. Returns the plain sentence of a refusal, with the ID
 * it is about. */
export function applySlotLate(
  authored: Row,
  slotId: string,
  { late }: SlotLateChoices,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string) => ({ sentence, subject: slotId });
  const t = slotLateTargets(authored).find((one) => one.slotId === slotId);
  if (!t) return refuse(SLOT_LATE_SENTENCES.unknown);
  if (late && t.allowed) return refuse(SLOT_LATE_SENTENCES.present(t.role));
  if (!late && !t.allowed) return refuse(SLOT_LATE_SENTENCES.absent(t.role));
  if (late && t.problem) return refuse(t.problem);
  if (late)
    for (const op of saying(authored, slotId)) bookingOf(op)!.lateEnd = true;
  // An operation of the role that was made from its Hand over has it too.
  else
    for (const op of rows(authored, 'operations'))
      if (bookingOf(op)?.slotId === slotId) delete bookingOf(op)!.lateEnd;
  return null;
}

/** Whether the change of dates of this role may go: not while it is needed. */
export const lateNeedsDates = (source: unknown, slotId: string): boolean =>
  saying(source, slotId).some((op) => bookingOf(op)!.lateEnd === true);
