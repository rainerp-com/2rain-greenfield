import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { z } from 'zod';

import {
  BookingLength,
  type BookingMakes,
} from '../../canonical-model/src/booking-binding-schema.js';
import { isLineType } from '../../canonical-model/src/booking-kind.js';
import { lengthWords } from '../../canonical-model/src/booking-making.js';
import {
  actionsOf,
  active,
  bookingOf,
  byOwnerAndRole,
  labelOf,
  ownerPage,
  pageProblem,
  ref,
  rows,
  target,
  taskOf,
  type Row,
} from './booking-slot-reads.js';

/**
 * PICK-1: how a booking of a role is made. The company chooses, for each part of
 * it that is asked today, whether it stays asked or is filled in: it begins right
 * away, it ends after a fixed length, of a kind it is always one, and it is firm
 * at once instead of after a second press. What is not asked is on no page and
 * in no word of the assistant, and is refused where it is given all the same.
 *
 * Like a role's change of dates it is a setting of an existing role
 * (`addBookingSlotTasks` with `making`). A role without it keeps its bytes, and
 * `making: null` takes it off: then all of it is asked again, and the old button
 * is back. It makes no right, and touches no booking that is there.
 */
const makingChoice = z.strictObject({
  /** Right away, at the moment it is pressed. */
  begins: z.literal('now').optional(),
  /** It ends so long after it begins. */
  length: BookingLength.optional(),
  /** Where some of a kind are asked for: always one. */
  amount: z.literal('one').optional(),
  /** The one press holds and confirms. */
  firm: z.literal('atOnce').optional(),
});
type Making = z.infer<typeof makingChoice>;
export const slotMakingChoices = z.strictObject({
  making: makingChoice
    .refine((one) => Object.values(one).some(Boolean))
    .nullable(),
});
export type SlotMakingChoices = z.infer<typeof slotMakingChoices>;
export const slotMakingDraft = [
  makingChoice.extend({
    action: z.literal('chooseMaking'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('askMaking'),
    slotId: z.string().max(200),
  }),
] as const;

export function slotMakingRevision(slotId: string, c: SlotMakingChoices) {
  return (
    slotId.split(':')[0]! +
    ':revision.bm_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotMaking/v1', slotId, c]))
      .digest('hex')
  );
}

export const SLOT_MAKING_SENTENCES = Object.freeze({
  unknown: 'Choose a listed booking role.',
  noPage: (owner: string) =>
    `The ${owner} page is built in, so it gets no booking buttons.`,
  noBookings: (role: string) =>
    `“${role}” has no booking buttons on its page yet. Add those first.`,
  none: 'Choose at least one part that is not asked any more.',
  present: (role: string) =>
    `“${role}” is booked in exactly this way already, so there is nothing to change.`,
  absent: (role: string) =>
    `“${role}” asks for everything today, so there is nothing to remove.`,
  noKind: (role: string) =>
    `“${role}” books one thing by its name, which is always one. How many is a choice only where some of a kind can be asked for; turn that on first.`,
  notLine: (role: string, owner: string) =>
    `A ${owner} is no line of another record, so “${role}” is always one there already. How many is a choice only on lines.`,
  noConfirm: (role: string) =>
    `“${role}” cannot be confirmed in this app, so it cannot be firm at once.`,
  fromRecord: (role: string) =>
    `“${role}” takes its hours from two dates of the record. Take that off first, or let the hours be asked.`,
  filled: (role: string) =>
    `“${role}” fills in by itself when a booking begins or ends. Let both be asked first, then it can take its hours from the record.`,
  placed: (role: string, button: string) =>
    `The button “${button}” books “${role}” as it is asked for today. Take that button off first, and make it again afterwards.`,
  together: (role: string) =>
    `“${role}” is booked together with other roles, for the same hours. So its hours are asked there.`,
});

const local = (slotId: string, kind: string, rest: string) =>
  slotId.replace(':slot.', `:${kind}.`) + rest;
/** The same role where some of a kind are asked for (`slotKindIds`). */
const kindOf = (slotId: string) => `${slotId}_kind`;

const commitment = (op: Row, slotId: string, verb: string) => {
  const b = bookingOf(op);
  return (
    active(op) &&
    b?.bindingVersion === 'booking.commitment/v1' &&
    b.operation === verb &&
    b.slotId === slotId
  );
};
/** The Holds of a role; one that may book more than there is goes beside it. */
const holdsOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').filter((op) => commitment(op, slotId, 'hold'));
const holdOf = (source: unknown, slotId: string) =>
  holdsOf(source, slotId).find((op) => bookingOf(op)!.overbook === undefined);
const confirmOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').find((op) => commitment(op, slotId, 'confirm'));
/** The Hold of the same role for some of a kind, while that can be asked for. */
const kindHoldOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').some(
    (op) =>
      op.operationId === local(slotId, 'operation', '_kind_choose') &&
      active(op) &&
      bookingOf(op)?.ended === undefined,
  )
    ? holdOf(source, kindOf(slotId))
    : undefined;
const roleOf = (hold: Row) => String(hold.label ?? '').replace(/^Hold /u, '');

/** The button that a role is booked with, or none. */
const buttonOf = (source: unknown, hold: Row | undefined) =>
  hold &&
  actionsOf(ownerPage(source, String(bookingOf(hold)!.ownerEntity))).find(
    (a) => a.actionId === taskOf(String(hold.operationId)),
  );
const confirms = (button: Row | undefined, confirm: Row | undefined): boolean =>
  rows(button, 'steps')
    .slice(1)
    .some((step) => target(step.operation) === confirm?.operationId);

/** What a role says of it today; null: everything is asked. */
function makingNow(source: unknown, slotId: string): Making | null {
  const hold = holdOf(source, slotId);
  const own = hold && (bookingOf(hold)!.makes as BookingMakes | undefined);
  const kind = kindHoldOf(source, slotId);
  const amount =
    kind && (bookingOf(kind)!.makes as BookingMakes | undefined)?.amount;
  const now: Making = {
    ...own,
    ...(amount && { amount }),
    ...(confirms(buttonOf(source, hold), confirmOf(source, slotId)) && {
      firm: 'atOnce' as const,
    }),
  };
  return Object.keys(now).length ? now : null;
}

/** The button of the company's own that was made from a Hold of this role: it
 * keeps the contract that the Hold has today (`booking-states.ts`). */
const placedOn = (source: unknown, slotId: string): string | undefined => {
  const holds = [
    ...holdsOf(source, slotId),
    ...holdsOf(source, kindOf(slotId)),
  ];
  const popup = rows(source, 'surfaces')
    .flatMap((surface) => rows(surface, 'popupActions'))
    .find(({ status, target: aim }) => {
      const { kind, operationId } = (aim ?? {}) as Row;
      return (
        status !== 'retired' &&
        kind !== 'tickedRows' &&
        holds.some((hold) => hold.operationId === operationId)
      );
    });
  return (
    popup &&
    String((popup.label as Row | undefined)?.text ?? String(popup.actionId))
  );
};

export interface SlotMakingTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** Some of a kind can be asked for; on a line, how many is a choice too. */
  readonly byKind?: 'line' | 'one';
  /** What is not asked today; left out: everything is asked. */
  readonly making?: Making;
  /** Its hours are asked, whatever else is chosen, and why. */
  readonly hoursAsked?: string;
  /** Why nothing can be chosen as the app is now, in words. */
  readonly problem?: string;
  /** Nor taken off: a button of the company's own holds to what it is today. */
  readonly placed?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotMakingTargets(source: unknown): SlotMakingTarget[] {
  const all = rows(source, 'operations');
  return all
    .flatMap((op): SlotMakingTarget[] => {
      const b = bookingOf(op);
      const slotId = String(b?.slotId);
      if (b?.kind !== 'unit' || op !== holdOf(source, slotId)) return [];
      const role = roleOf(op);
      const problem =
        pageProblem(source, op, SLOT_MAKING_SENTENCES, role) ??
        (confirmOf(source, slotId)
          ? null
          : SLOT_MAKING_SENTENCES.noConfirm(role));
      const placed = placedOn(source, slotId);
      const making = makingNow(source, slotId);
      const together = all.some(
        (one) =>
          active(one) &&
          (
            (bookingOf(one)?.memberOperations as string[] | undefined) ?? []
          ).includes(String(op.operationId)),
      );
      const taken = rows(buttonOf(source, op), 'inputs').some(
        (input) => input.periodFrom !== undefined,
      );
      const hoursAsked = together
        ? SLOT_MAKING_SENTENCES.together(role)
        : taken
          ? SLOT_MAKING_SENTENCES.fromRecord(role)
          : undefined;
      return [
        {
          slotId,
          role,
          ownerLabel: labelOf(source, String(b.ownerEntity)),
          resourceLabel: labelOf(source, String(b.resourceEntity)),
          ...(kindHoldOf(source, slotId) && {
            byKind: isLineType(rows(source, 'relations'), b.ownerEntity)
              ? ('line' as const)
              : ('one' as const),
          }),
          ...(making && { making }),
          ...(hoursAsked && { hoursAsked }),
          ...(problem && { problem }),
          ...(placed && {
            placed: SLOT_MAKING_SENTENCES.placed(role, placed),
          }),
        },
      ];
    })
    .sort(byOwnerAndRole);
}

/** Why this cannot be chosen for a role, in words; or null. */
function refusalOf(t: SlotMakingTarget, making: Making | null): string | null {
  if (!making)
    return t.making ? (t.placed ?? null) : SLOT_MAKING_SENTENCES.absent(t.role);
  if (t.problem) return t.problem;
  if (!Object.values(making).some(Boolean)) return SLOT_MAKING_SENTENCES.none;
  if (making.amount && t.byKind !== 'line')
    return t.byKind
      ? SLOT_MAKING_SENTENCES.notLine(t.role, t.ownerLabel)
      : SLOT_MAKING_SENTENCES.noKind(t.role);
  if ((making.begins ?? making.length) && t.hoursAsked) return t.hoursAsked;
  return canonicalize(making) === canonicalize(t.making ?? null)
    ? SLOT_MAKING_SENTENCES.present(t.role)
    : (t.placed ?? null);
}

/** What the owner chooses, in full: the form and the approver read the same. */
export function slotMakingSentence(
  t: Pick<
    SlotMakingTarget,
    'role' | 'ownerLabel' | 'resourceLabel' | 'byKind' | 'making'
  >,
): string {
  const making = t.making ?? {};
  const asked = [
    making.begins ? '' : 'when it begins',
    making.length ? '' : 'when it ends',
    t.byKind === 'line' && !making.amount
      ? 'how many, where some of a kind are booked'
      : '',
  ].filter(Boolean);
  return [
    `When a ${t.resourceLabel} is booked as “${t.role}” on a ${t.ownerLabel}:`,
    making.begins
      ? 'it begins right away, at the moment the booking is made.'
      : '',
    making.length
      ? `it ends ${lengthWords(making.length)} after it begins${making.length.unit === 'days' ? ', at the same hour by the business calendar' : ''}.`
      : '',
    making.amount
      ? 'where some of a kind are booked it is always one; more of them are added afterwards, if anybody may do that.'
      : '',
    making.firm
      ? 'the one yes on the page holds and confirms it, so nobody has to confirm it a second time; if it cannot be confirmed it stays held, and can be confirmed or cancelled.'
      : 'it is held first, and confirmed by a second press.',
    `Still asked: ${asked.length ? `which one, ${asked.join(', ')}` : 'only which one'}.`,
    'What is not asked has no box any more, and is refused when it is given in another way. What is booked already stays as it is. Nobody gets a right.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** What the approver reads of a change, from the two designs. */
export function slotMakingChangeSentences(
  from: unknown,
  to: unknown,
): string[] {
  const read = (source: unknown) =>
    new Map(slotMakingTargets(source).map((t) => [t.slotId, t]));
  const [before, after] = [read(from), read(to)];
  return [...after.values()].flatMap((t) => {
    const was = before.get(t.slotId)?.making ?? null;
    if (canonicalize(was) === canonicalize(t.making ?? null)) return [];
    return [
      t.making
        ? slotMakingSentence(t)
        : `When a ${t.resourceLabel} is booked as “${t.role}” on a ${t.ownerLabel}, everything is asked again, and it is confirmed by a second press. What is booked already stays as it is.`,
    ];
  });
}

/** The member itself, all of it from the role's own ID. */
export function slotMakingMember(slotId: string, making: Making | null) {
  const choices = slotMakingChoices.parse({ making });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotMakingRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotMaking(
  targets: readonly SlotMakingTarget[],
  choice: z.infer<(typeof slotMakingDraft)[number]>,
) {
  const t = targets.find((one) => one.slotId === choice.slotId);
  if (!t) throw new Error(SLOT_MAKING_SENTENCES.unknown);
  const { action, slotId: _slotId, ...chosen } = choice;
  void _slotId;
  const making =
    action === 'askMaking'
      ? null
      : (Object.fromEntries(
          Object.entries(chosen).filter(([, one]) => one !== undefined),
        ) as Making);
  const refusal = refusalOf(t, making);
  if (refusal) throw new Error(refusal);
  return slotMakingMember(t.slotId, making);
}

type Named = Pick<SlotMakingTarget, 'role' | 'ownerLabel' | 'resourceLabel'>;
/** The words of the button as the app writes them. */
const written = (
  { ownerLabel, resourceLabel, role }: Named,
  making: Making | null,
  byKind: boolean,
) => {
  const verb = making?.firm ? 'Book' : 'Hold';
  const length = making?.length && lengthWords(making.length);
  const hours = making?.begins
    ? length
      ? `from now on, for ${length}`
      : 'from now until when you choose'
    : length
      ? `for ${length}, from when you choose`
      : 'for the hours you choose';
  const one = making?.amount === 'one';
  return {
    label: `${verb} ${role}${byKind ? ' by kind' : ''}`,
    description: byKind
      ? `${verb} ${one ? 'one' : 'some'} of a kind of ${resourceLabel} for this ${ownerLabel}, without saying which ${one ? 'one' : 'ones'}.`
      : `${verb} one ${resourceLabel} for this ${ownerLabel} ${hours}.`,
  };
};

const from = (path: string[], value: Row) => ({ path, value });
/** One more step: the yes that holds it confirms it as well. */
const confirmStep = (slotId: string, confirm: Row): Row => ({
  stepId: local(slotId, 'step', '_hold_confirm'),
  operation: ref('operationReference', String(confirm.operationId)),
  bindings: [
    from(['recordId'], { source: 'record', field: 'recordId' }),
    from(['expectedRevision'], { source: 'record', field: 'revision' }),
    ...(['bookingId', 'revision'] as const).map((field) =>
      from(['arguments', field === 'revision' ? 'bookingRevision' : field], {
        source: 'booking',
        slotId,
        field,
      }),
    ),
  ],
});

/** Writes one way of booking onto the Holds and the button of one slot. What the
 * company called the button itself stays. */
function writeMaking(
  authored: Row,
  slotId: string,
  words: Named,
  was: Making | null,
  now: Making,
): void {
  const { firm, ...makes } = now;
  for (const op of holdsOf(authored, slotId)) {
    const b = bookingOf(op)!;
    if (Object.keys(makes).length) b.makes = structuredClone(makes);
    else delete b.makes;
  }
  const button = buttonOf(authored, holdOf(authored, slotId));
  const confirm = confirmOf(authored, slotId);
  if (!button || !confirm) return;
  button.steps = [
    ...rows(button, 'steps').filter(
      (step, at) => !at || target(step.operation) !== confirm.operationId,
    ),
    ...(firm ? [confirmStep(slotId, confirm)] : []),
  ];
  const byKind = slotId === kindOf(slotId.replace(/_kind$/u, ''));
  const [old, fresh] = [
    written(words, was, byKind),
    written(words, now, byKind),
  ];
  for (const part of ['label', 'description'] as const)
    if (button[part] === old[part]) button[part] = fresh[part];
}

/** What the asking by kind of a role says today. */
function kindMaking(source: unknown, slotId: string): Making {
  const kind = holdOf(source, kindOf(slotId));
  return {
    ...(kind && (bookingOf(kind)!.makes as BookingMakes | undefined)),
    ...(confirms(buttonOf(source, kind), confirmOf(source, kindOf(slotId))) && {
      firm: 'atOnce' as const,
    }),
  };
}

/**
 * The asking by kind follows the role that books by name: it begins, ends and
 * is firm as that one. How many is its own. Run whenever the two are settled.
 */
export function settleKindMaking(authored: Row, slotId: string): void {
  const hold = holdOf(authored, slotId);
  if (!hold || !holdOf(authored, kindOf(slotId))) return;
  const { amount: _own, ...role } = makingNow(authored, slotId) ?? {};
  void _own;
  const was = kindMaking(authored, slotId);
  const now = { ...role, ...(was.amount && { amount: was.amount }) };
  if (canonicalize(was) === canonicalize(now)) return;
  const b = bookingOf(hold)!;
  const words = {
    role: roleOf(hold),
    ownerLabel: labelOf(authored, String(b.ownerEntity)),
    resourceLabel: labelOf(authored, String(b.resourceEntity)),
  };
  writeMaking(authored, kindOf(slotId), words, was, now);
}

/** Writes, replaces or takes off one role's way. Returns the plain sentence of a
 * refusal, with the ID it is about. */
export function applySlotMaking(
  authored: Row,
  slotId: string,
  { making }: SlotMakingChoices,
): { readonly sentence: string; readonly subject: string } | null {
  const t = slotMakingTargets(authored).find((one) => one.slotId === slotId);
  const sentence = t ? refusalOf(t, making) : SLOT_MAKING_SENTENCES.unknown;
  if (!t || sentence) return { sentence: sentence!, subject: slotId };
  const { amount, ...role } = making ?? {};
  const { amount: _amount, ...was } = t.making ?? {};
  void _amount;
  const kind = kindMaking(authored, slotId);
  writeMaking(authored, slotId, t, was, role);
  writeMaking(authored, kindOf(slotId), t, kind, {
    ...role,
    ...(amount && { amount }),
  });
  return null;
}

/** Whether a role fills in an hour by itself, so that the record cannot say it. */
export const fillsHours = (source: unknown, slotId: string): boolean => {
  const now = makingNow(source, slotId);
  return Boolean(now?.begins ?? now?.length);
};
/** Whether a button books in this role, firm at once or not. */
export const booksOneRole = (source: unknown, button: Row, hold: Row) => {
  const slotId = String(bookingOf(hold)!.slotId);
  const steps = rows(button, 'steps');
  return (
    target(steps[0]?.operation) === hold.operationId &&
    steps
      .slice(1)
      .every(
        (step) =>
          target(step.operation) === confirmOf(source, slotId)?.operationId,
      )
  );
};
