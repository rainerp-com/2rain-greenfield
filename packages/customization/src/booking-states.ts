import { followsRole } from '../../canonical-model/src/booking-kind.js';
import { createHash } from 'node:crypto';
import {
  BOOKING_LIMITED_COMMANDS,
  CanonicalIdSchema,
  bookingStateLimit,
  canonicalize,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { customerDecisionBookingRefusal } from '../../canonical-model/src/cancel-effects.js';
import { statePrecondition } from './apply/editor.js';
import { chargeLimitWords } from './charge-stages.js';
import type { SingleCustomizationPatch } from './patch.js';

/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6, §3.7):
 * each business decides in which states of the owning record a booking role
 * may be booked (a rental books only once the contract is signed, never at
 * quote). `limitBookingStates` is a rule member beside the role, never part of
 * the role's own revision: it writes the limit as the precondition of the
 * role's Hold, Confirm and Change hours operations (any of the listed states of
 * the owner's lifecycle). Cancel is never limited (C1). `choices: null` opens
 * booking in every state again. With no member, nothing is limited, so every
 * existing release keeps its behaviour until the owner sets one.
 *
 * Enforcement is the booking writer's (migration 0141, `booking_apply` and
 * `booking_apply_kit` read the precondition from the pinned catalog); the
 * record page hides the Tasks outside those states (T5). A booking made in an
 * allowed state is kept when the record later moves to another state: it can
 * still be cancelled, and its Confirm or Change hours wait for an allowed state
 * -- unless the limit carries `release` (RESOURCE-ALLOCATION-1): then no writer
 * of the record's state (a person's move, stock, posting, settlement,
 * fulfilment, purchasing) moves it out of those states, and it is not
 * archived, while a booking in the role is live (record-state-move.ts,
 * migration 0196).
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const MAX_BOOKING_STATES = 20;
const statesChoices = z.strictObject({
  stateField: id,
  states: z.array(id).min(1).max(MAX_BOOKING_STATES),
  /**
   * RESOURCE-ALLOCATION-1: the record must give the booking back before it
   * leaves these states. A move to any other state is refused while a booking
   * in this role is held, confirmed or in use (a cancelled record keeps no
   * booked resource). Absent: the booking is kept (above).
   */
  release: z.literal(true).optional(),
});
export const BookingStatesPatch = z.strictObject({
  kind: z.literal('limitBookingStates'),
  slotId: id,
  /** A limit: its own revision. Opening (null): the revision it retires. */
  revision: id,
  choices: statesChoices.nullable(),
});
export type BookingStatesPatchType = z.infer<typeof BookingStatesPatch>;
type Choices = z.infer<typeof statesChoices>;

export const BookingStatesDraft = z.strictObject({
  kind: z.literal('limitBookingStates'),
  bookingStates: z.discriminatedUnion('action', [
    z.strictObject({
      action: z.literal('limit'),
      slotId: id,
      /** Offered state labels (or IDs) of the owner's lifecycle. */
      states: z.array(z.string().trim().min(1)).min(1).max(MAX_BOOKING_STATES),
      /** RESOURCE-ALLOCATION-1: release the booking before leaving them. */
      release: z.boolean().optional(),
    }),
    z.strictObject({ action: z.literal('open'), slotId: id }),
  ]),
});

const ns = (value: string) => value.split(':')[0]!;
export function bookingStatesRevision(slotId: string, choices: Choices) {
  return (
    ns(slotId) +
    ':revision.bst_' +
    createHash('sha256')
      .update(canonicalize(['booking.states/v1', slotId, choices]))
      .digest('hex')
  );
}

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row) => row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');

/** The role's operations by command: every commitment role (unit, class or
 * pool), as `booking_apply` checks the limit for each kind (0141). */
function roleOperations(source: unknown, slotId: string) {
  return rows(source, 'operations').filter((op) => {
    const b = op.booking as Row | undefined;
    return (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.slotId === slotId
    );
  });
}
const commandOf = (op: Row) => String((op.booking as Row).operation);
/** Whether the role has Change hours: the limit then covers moving it too. */
const movable = (source: unknown, slotId: string) =>
  roleOperations(source, slotId).some(
    (op) => commandOf(op) === 'changeInterval',
  );
/** "Quote", "Quote or Contract", "Quote, Order or Contract". */
const either = (names: readonly string[]) =>
  names.length > 1
    ? names.slice(0, -1).join(', ') + ' or ' + names.at(-1)!
    : (names[0] ?? '');
const verbsOf = (moves: boolean) =>
  moves ? 'held, confirmed and moved' : 'held and confirmed';
const limited = (ops: readonly Row[]) =>
  ops.filter((op) => BOOKING_LIMITED_COMMANDS.includes(commandOf(op)));

/** The owner's one active lifecycle and its derived state field. */
function ownerLifecycle(source: unknown, ownerEntity: string) {
  const machines = rows(source, 'stateMachines').filter(
    (m) => active(m) && target(m.entity) === ownerEntity,
  );
  if (machines.length !== 1) return null;
  const machine = machines[0]!;
  const [space, local] = String(machine.machineId).split(':');
  return {
    machineId: String(machine.machineId),
    stateField:
      (machine.stateField as Row | undefined)?.fieldId !== undefined
        ? String((machine.stateField as Row).fieldId)
        : `${space}:derived_state_field.${local}`,
    states: rows(machine, 'states').map((s) => ({
      stateId: String(s.stateId),
      label: String(s.label),
    })),
    cancelledOnly: cancelledOnlyStates(machine),
  };
}

/**
 * CANCEL-EFFECTS-1 (ruling 1): the states every way into which is a move the
 * owner marked as cancelling the record. A booking there would belong to a
 * cancelled record, so they are not offered as states to book in.
 */
export function cancelledOnlyStates(machine: Row): ReadonlySet<string> {
  const into = new Map<string, boolean>();
  for (const t of rows(machine, 'transitions')) {
    const to = target(t.toState);
    if (!to) continue;
    into.set(to, (into.get(to) ?? true) && t.meaning === 'cancels');
  }
  return new Set([...into].filter(([, only]) => only).map(([id]) => id));
}

const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** A role's name: its Hold's label without the verb; a class role's Hold
 * carries no label, so the class's record type names it ("Equipment type"). */
const roleOf = (source: unknown, hold: Row) =>
  typeof hold.label === 'string' && hold.label
    ? hold.label.replace(/^Hold /u, '')
    : labelOf(source, String((hold.booking as Row).resourceEntity));

export interface BookingStatesTarget {
  readonly slotId: string;
  readonly ownerEntity: string;
  readonly ownerLabel: string;
  readonly roleLabel: string;
  readonly stateField: string;
  /** The owner's states, in machine order. */
  readonly states: readonly {
    readonly stateId: string;
    readonly label: string;
  }[];
  /** CANCEL-EFFECTS-1: states reached only by cancelling, not offered. */
  readonly cancelledOnly: readonly string[];
  /** The states the role is limited to now; null when booking is open. */
  readonly current: readonly string[] | null;
  /** Whether the role has Change hours (its sentences then say "moved"). */
  readonly moves: boolean;
  /** RESOURCE-ALLOCATION-1: whether leaving the states needs the booking given back. */
  readonly releases: boolean;
  /** Whether the role can carry that rule (a unit or pool role; not a class). */
  readonly canRelease: boolean;
}

/** Each declared role (unit, class or pool) whose owner has one active lifecycle. */
export function bookingStatesTargets(source: unknown): BookingStatesTarget[] {
  const slots = new Map<string, Row>();
  for (const op of rows(source, 'operations')) {
    const b = op.booking as Row | undefined;
    if (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      // KIND-COUNT-1: it follows the role that books by name.
      !followsRole(source, b)
    )
      slots.set(String(b.slotId), op);
  }
  const targets: BookingStatesTarget[] = [];
  for (const [slotId, hold] of slots) {
    const owner = String((hold.booking as Row).ownerEntity);
    const lifecycle = ownerLifecycle(source, owner);
    if (!lifecycle) continue;
    const limit = bookingStateLimit(hold.precondition ?? true);
    targets.push({
      slotId,
      ownerEntity: owner,
      ownerLabel: labelOf(source, owner),
      roleLabel: roleOf(source, hold),
      stateField: lifecycle.stateField,
      // A state an existing limit already names stays listed (so it can be
      // taken out); any other state reached only by cancelling is not offered.
      states: lifecycle.states.filter(
        (s) =>
          !lifecycle.cancelledOnly.has(s.stateId) ||
          (limit?.states.includes(s.stateId) ?? false),
      ),
      cancelledOnly: lifecycle.states
        .filter((s) => lifecycle.cancelledOnly.has(s.stateId))
        .map((s) => s.label),
      current: limit ? [...limit.states] : null,
      moves: movable(source, slotId),
      releases: (hold.booking as Row).releaseOutsideStates === true,
      canRelease: (hold.booking as Row).kind !== 'class',
    });
  }
  return targets.sort((a, b) =>
    `${a.ownerLabel} ${a.roleLabel}`.localeCompare(
      `${b.ownerLabel} ${b.roleLabel}`,
    ),
  );
}

/** The limit being retired: the latest limitBookingStates of the slot, if it is active. */
function activeLimit(
  previous: readonly SingleCustomizationPatch[],
  slotId: string,
): BookingStatesPatchType | undefined {
  const last = previous.findLast(
    (p): p is BookingStatesPatchType =>
      p.kind === 'limitBookingStates' && p.slotId === slotId,
  );
  return last?.choices ? last : undefined;
}

/**
 * The drafter's and the screen form's member, from a listed role only. Limiting
 * a role that already has a limit drafts the opening of the old one and the new
 * limit as one change (a rule member is retired and declared again).
 */
export function draftBookingStates(
  targets: readonly BookingStatesTarget[],
  input: unknown,
  previous: readonly SingleCustomizationPatch[] = [],
): BookingStatesPatchType[] {
  const { bookingStates: d } = BookingStatesDraft.parse(input);
  const t = targets.find((x) => x.slotId === d.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role: ${targets.map((x) => `${x.roleLabel} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role has an owner with states to limit it to.',
    );
  const opening = (): BookingStatesPatchType => {
    const was = activeLimit(previous, t.slotId);
    const revision =
      was?.revision ??
      bookingStatesRevision(t.slotId, {
        stateField: t.stateField,
        states: [...(t.current ?? [])],
        ...(t.releases ? { release: true as const } : {}),
      });
    return {
      kind: 'limitBookingStates',
      slotId: t.slotId,
      revision,
      choices: null,
    };
  };
  if (d.action === 'open') {
    if (!t.current)
      throw new Error(
        `${t.roleLabel} can already be booked in every state of a ${t.ownerLabel}.`,
      );
    return [opening()];
  }
  const states = d.states.map((word) => {
    const found = t.states.find(
      (s) => s.stateId === word || s.label.toLowerCase() === word.toLowerCase(),
    );
    if (!found) {
      const cancelled = t.cancelledOnly.find(
        (label) => label.toLowerCase() === word.toLowerCase(),
      );
      throw new Error(
        cancelled
          ? `${cancelled} is reached only by a move that cancels the ${t.ownerLabel}, so ${t.roleLabel} cannot be booked there. Choose from: ${t.states.map((s) => s.label).join(', ')}.`
          : `${word} is not a state of ${t.ownerLabel}. Choose from: ${t.states.map((s) => s.label).join(', ')}.`,
      );
    }
    // Review M2: a state the existing limit still names but that only a
    // cancelling move reaches is listed so it can be taken out; keeping it is
    // refused here exactly as apply refuses it.
    if (t.cancelledOnly.includes(found.label))
      throw new Error(
        `${found.label} is reached only by a move that cancels the ${t.ownerLabel}, so ${t.roleLabel} cannot be booked there. Untick ${found.label} and keep the others: ${t.states
          .filter((s) => !t.cancelledOnly.includes(s.label))
          .map((s) => s.label)
          .join(', ')}.`,
      );
    return found.stateId;
  });
  if (new Set(states).size !== states.length)
    throw new Error('List each state once.');
  // Machine order, so the same choice always hashes to the same revision.
  const ordered = t.states
    .map((s) => s.stateId)
    .filter((s) => states.includes(s));
  if (d.release && !t.canRelease)
    throw new Error(
      `${t.roleLabel} books places of a type, not named records; it cannot require the booking back before leaving these states.`,
    );
  const choices = {
    stateField: t.stateField,
    states: ordered,
    ...(d.release ? { release: true as const } : {}),
  };
  const limit: BookingStatesPatchType = {
    kind: 'limitBookingStates',
    slotId: t.slotId,
    revision: bookingStatesRevision(t.slotId, choices),
    choices,
  };
  return t.current ? [opening(), limit] : [limit];
}

export const BOOKING_STATES_REFUSALS = {
  slotUnknown: 'This booking role is not declared; declare it first.',
  revision:
    'This change was drafted against an older version of this booking rule; draft it again.',
  limitActive:
    '{role} already has a booking rule; open it in the same change before setting a new one.',
  noLimit: '{role} has no booking rule to open.',
  noLifecycle:
    '{Owner} needs one set of states before booking can be limited to some of them.',
  stateField:
    'The booking rule must use the states of {Owner}; draft it again.',
  unknownState:
    'The {role} booking rule lists a state {Owner} does not have. Choose from its states: {states}.',
  preconditionTaken:
    "{role}'s booking commands already carry a condition this change did not write.",
  placedButton:
    'The “{button}” button uses {task}. Remove or re-place it after this change.',
  releaseClass:
    '{role} books places of a type, not named records; it cannot require the booking back before the {Owner} leaves these states.',
  /** CANCEL-EFFECTS-1 (ruling 4): the shared customer-decision sentence. */
  customerDecision: '{sentence}',
} as const;
export interface BookingStatesProblem {
  readonly cause: keyof typeof BOOKING_STATES_REFUSALS;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** Causes whose sentence already names everything the person can act on: a
 * state ID appended would be a bare identifier, not a pointer (fix round 1). */
const SENTENCE_ONLY: ReadonlySet<string> = new Set([
  'unknownState',
  'customerDecision',
]);
/** The plain sentence with the blocking ID appended (BOOKING-SLOT §4). */
export function bookingStatesMessage(problem: BookingStatesProblem): string {
  let text: string = BOOKING_STATES_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return SENTENCE_ONLY.has(problem.cause)
    ? text
    : text + ' (' + problem.subject + ')';
}

const TRUE_PRECONDITION = {
  kind: 'booleanPredicate',
  schemaVersion: 'v6',
  value: true,
};

/** The limit as the operations carry it: any of the states, machine order. */
export function bookingStatesPrecondition(choices: Choices): Row {
  return {
    kind: 'anyPredicate',
    schemaVersion: 'v6',
    terms: choices.states.map((state) =>
      statePrecondition(choices.stateField, state),
    ),
  };
}

export function applyBookingStates(
  authored: Row,
  patch: BookingStatesPatchType,
  previous: readonly SingleCustomizationPatch[],
): BookingStatesProblem | null {
  const ops = roleOperations(authored, patch.slotId);
  const hold = ops.find((op) => commandOf(op) === 'hold');
  if (!hold) return { cause: 'slotUnknown', subject: patch.slotId };
  const owner = String((hold.booking as Row).ownerEntity);
  const words = {
    Owner: labelOf(authored, owner),
    role: roleOf(authored, hold),
  };
  const was = activeLimit(previous, patch.slotId);
  const targets = limited(ops);
  // C6: a placed button's contract digests its operation's precondition, so a
  // change to the limit would leave it failing to compile; refuse by name.
  for (const surface of rows(authored, 'surfaces'))
    for (const popup of rows(surface, 'popupActions')) {
      const aim = popup.target as Row | undefined;
      const op = targets.find((o) => o.operationId === aim?.operationId);
      // TICK-ACT-1: a button over ticked rows holds no contract of a condition.
      if (popup.status !== 'retired' && aim?.kind !== 'tickedRows' && op)
        return {
          cause: 'placedButton',
          subject: String(popup.actionId),
          words: {
            ...words,
            button: String(
              (popup.label as Row | undefined)?.text ?? popup.actionId,
            ),
            task: String(op.label ?? op.operationId),
          },
        };
    }
  if (!patch.choices) {
    if (!was) return { cause: 'noLimit', subject: patch.slotId, words };
    if (was.revision !== patch.revision)
      return { cause: 'revision', subject: patch.revision, words };
    for (const op of targets) op.precondition = { ...TRUE_PRECONDITION };
    delete (hold.booking as Row).releaseOutsideStates;
    return null;
  }
  if (was) return { cause: 'limitActive', subject: was.revision, words };
  if (bookingStatesRevision(patch.slotId, patch.choices) !== patch.revision)
    return { cause: 'revision', subject: patch.revision, words };
  const lifecycle = ownerLifecycle(authored, owner);
  if (!lifecycle) return { cause: 'noLifecycle', subject: owner, words };
  if (patch.choices.stateField !== lifecycle.stateField)
    return { cause: 'stateField', subject: patch.choices.stateField, words };
  // CANCEL-EFFECTS-1: a state reached only by cancelling is not one to book in.
  const unknown = patch.choices.states.find(
    (s) =>
      !lifecycle.states.some((x) => x.stateId === s) ||
      lifecycle.cancelledOnly.has(s),
  );
  if (
    unknown !== undefined ||
    new Set(patch.choices.states).size !== patch.choices.states.length
  )
    return {
      cause: 'unknownState',
      subject: unknown ?? patch.slotId,
      words: {
        ...words,
        states: either(
          lifecycle.states
            .filter((x) => !lifecycle.cancelledOnly.has(x.stateId))
            .map((x) => x.label),
        ),
      },
    };
  for (const op of targets)
    if (bookingStateLimit(op.precondition ?? TRUE_PRECONDITION) !== null)
      return {
        cause: 'preconditionTaken',
        subject: String(op.operationId),
        words,
      };
  if (patch.choices.release && (hold.booking as Row).kind === 'class')
    return { cause: 'releaseClass', subject: patch.slotId, words };
  const precondition = bookingStatesPrecondition(patch.choices);
  for (const op of targets)
    op.precondition = JSON.parse(JSON.stringify(precondition)) as Row;
  if (patch.choices.release) {
    (hold.booking as Row).releaseOutsideStates = true;
    // CANCEL-EFFECTS-1 (ruling 4): a customer's decision may not take the
    // record out of the states the role must now be given back before leaving.
    for (const link of rows(authored, 'customerLinks')) {
      const purpose = link.purpose as Row | undefined;
      if (link.entityId !== owner || purpose?.kind !== 'decide') continue;
      const sentence = customerDecisionBookingRefusal(authored, owner, [
        String(purpose.approveOperationId),
        String(purpose.declineOperationId),
      ]);
      if (sentence)
        return {
          cause: 'customerDecision',
          subject: String(link.definitionId),
          words: { sentence },
        };
    }
  }
  return null;
}

/** The preview's sentences for a release diff (§3.7), one per changed role. */
export function bookingStatesChangeSentences(from: unknown, to: unknown) {
  const limits = (d: unknown) => {
    const out = new Map<
      string,
      { op: Row; states: readonly string[] | null; release: boolean }
    >();
    for (const op of rows(d, 'operations')) {
      const b = op.booking as Row | undefined;
      if (
        !active(op) ||
        b?.bindingVersion !== 'booking.commitment/v1' ||
        b.operation !== 'hold'
      )
        continue;
      const limit = bookingStateLimit(op.precondition ?? TRUE_PRECONDITION);
      out.set(String(b.slotId), {
        op,
        states: limit ? limit.states : null,
        release: b.releaseOutsideStates === true,
      });
    }
    return out;
  };
  const before = limits(from);
  const lines: string[] = [];
  for (const [slotId, { op, states, release }] of limits(to)) {
    const was = before.get(slotId)?.states ?? null;
    if (
      canonicalize(was) === canonicalize(states) &&
      (before.get(slotId)?.release ?? false) === release
    )
      continue;
    const owner = labelOf(to, String((op.booking as Row).ownerEntity));
    const role = roleOf(to, op);
    const verbs = verbsOf(movable(to, slotId));
    if (!states) {
      lines.push(`${role} can be ${verbs} in every state of a ${owner} again.`);
      continue;
    }
    const lifecycle = ownerLifecycle(
      to,
      String((op.booking as Row).ownerEntity),
    );
    const names = states.map(
      (s) => lifecycle?.states.find((x) => x.stateId === s)?.label ?? s,
    );
    const listed = either(names);
    lines.push(
      `${role} can be ${verbs} only while a ${owner} is ${listed}. Cancel is always allowed.`,
      release
        ? `A ${owner} cannot move to another state while its ${role} booking is held, confirmed or in use, whatever moves it (a person, stock, posting, settlement or delivery), and cannot be archived then: cancel or return it first. A ${owner} already outside ${listed} with such a booking keeps it until it is cancelled or returned, and until then can move only back into ${listed}.`
        : `${role} already booked stays booked if the ${owner} moves to another state: it can still be cancelled, and it can be confirmed or moved only while the ${owner} is ${listed}.${cancelling(to, String((op.booking as Row).ownerEntity)) ? ` A move that cancels the ${owner} is refused while it is booked.` : ''}`,
    );
    const charges = chargeLimitWords(
      to,
      String((op.booking as Row).ownerEntity),
    );
    if (charges && !lines.includes(charges)) lines.push(charges);
  }
  return lines;
}

/** CANCEL-EFFECTS-1: whether the owner's lifecycle has a cancelling move. */
function cancelling(source: unknown, ownerEntity: string) {
  return rows(source, 'stateMachines').some(
    (m) =>
      active(m) &&
      target(m.entity) === ownerEntity &&
      rows(m, 'transitions').some((t) => t.meaning === 'cancels'),
  );
}

/** The form's and the drafter's sentence for a listed role. */
export function bookingStatesSentence(t: BookingStatesTarget): string {
  const verbs = verbsOf(t.moves);
  if (!t.current)
    return t.cancelledOnly.length
      ? `${t.roleLabel} can be booked in every state of a ${t.ownerLabel}, even ${either(t.cancelledOnly)}, which only a cancelling move reaches. Choose the states in which it may be ${verbs}; Cancel is always allowed.`
      : `${t.roleLabel} can be booked in every state of a ${t.ownerLabel}. Choose the states in which it may be ${verbs}; Cancel is always allowed.`;
  const names = t.current.map(
    (s) => t.states.find((x) => x.stateId === s)?.label ?? s,
  );
  return (
    `${t.roleLabel} can be ${verbs} only while a ${t.ownerLabel} is ${either(names)}. Cancel is always allowed.` +
    (t.releases
      ? ` The ${t.ownerLabel} cannot leave ${either(names)} while the booking is held, confirmed or in use. It cannot be archived then either; one already outside them keeps its booking until it is cancelled or returned.`
      : '')
  );
}
