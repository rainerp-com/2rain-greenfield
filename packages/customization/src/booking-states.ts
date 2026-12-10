import { createHash } from 'node:crypto';
import {
  BOOKING_LIMITED_COMMANDS,
  CanonicalIdSchema,
  bookingStateLimit,
  canonicalize,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { statePrecondition } from './apply/editor.js';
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
 * Enforcement is the booking writer's (migration 0138, `booking_apply` and
 * `booking_apply_kit` read the precondition from the pinned catalog); the
 * record page hides the Tasks outside those states (T5). A booking made in an
 * allowed state is kept when the record later moves to another state: it can
 * still be cancelled, and its Confirm or Change hours wait for an allowed state.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const MAX_BOOKING_STATES = 20;
const statesChoices = z.strictObject({
  stateField: id,
  states: z.array(id).min(1).max(MAX_BOOKING_STATES),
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

/**
 * The role's operations by command: every `booking.commitment/v1` role, unit,
 * class or pool (fix round 1: a class reservation on a Quote order is a
 * booking at quote too). The writer checks each (0138 `booking_apply`).
 */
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
  };
}

const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
/** The role's name: its Hold's label less "Hold "; a class reservation's Hold
 * carries no label, so it is the class's record type ("Equipment type"). */
const roleLabelOf = (source: unknown, hold: Row) =>
  typeof hold.label === 'string'
    ? hold.label.replace(/^Hold /u, '')
    : labelOf(source, String((hold.booking as Row).resourceEntity));
/** Whether the role has Change hours (the sentences then say "moved"). */
const movable = (source: unknown, slotId: string) =>
  roleOperations(source, slotId).some((o) => commandOf(o) === 'changeInterval');
/** "Quote", "Order or Contract": state labels, never IDs. */
const orList = (names: readonly string[]) =>
  names.length > 1
    ? names.slice(0, -1).join(', ') + ' or ' + names.at(-1)!
    : (names[0] ?? '');

export interface BookingStatesTarget {
  readonly slotId: string;
  readonly ownerEntity: string;
  readonly ownerLabel: string;
  readonly roleLabel: string;
  /** The role has Change hours: the limit covers moving it too. */
  readonly moved: boolean;
  readonly stateField: string;
  /** The owner's states, in machine order. */
  readonly states: readonly {
    readonly stateId: string;
    readonly label: string;
  }[];
  /** The states the role is limited to now; null when booking is open. */
  readonly current: readonly string[] | null;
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
      !slots.has(String(b.slotId))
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
      roleLabel: roleLabelOf(source, hold),
      moved: movable(source, slotId),
      stateField: lifecycle.stateField,
      states: lifecycle.states,
      current: limit ? [...limit.states] : null,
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
    if (!found)
      throw new Error(
        `${word} is not a state of ${t.ownerLabel}. Choose from: ${t.states.map((s) => s.label).join(', ')}.`,
      );
    return found.stateId;
  });
  if (new Set(states).size !== states.length)
    throw new Error('List each state once.');
  // Machine order, so the same choice always hashes to the same revision.
  const ordered = t.states
    .map((s) => s.stateId)
    .filter((s) => states.includes(s));
  const choices = { stateField: t.stateField, states: ordered };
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
    'The {role} booking rule lists a state the {Owner} lifecycle does not have. Choose from its states.',
  retiredState:
    'The {role} booking rule lists a state the {Owner} lifecycle no longer has. Change the rule first.',
  preconditionTaken:
    "{role}'s booking commands already carry a condition this change did not write.",
  placedButton:
    'The “{button}” button uses {task}. Remove or re-place it after this change.',
} as const;
export interface BookingStatesProblem {
  readonly cause: keyof typeof BOOKING_STATES_REFUSALS;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/**
 * The plain sentence with the blocking ID appended (BOOKING-SLOT §4), except
 * a state the lifecycle lacks (C3): that sentence names the rule and the state
 * in the owner's words and carries no ID.
 */
export function bookingStatesMessage(problem: BookingStatesProblem): string {
  let text: string = BOOKING_STATES_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return problem.cause === 'unknownState' || problem.cause === 'retiredState'
    ? text
    : text + ' (' + problem.subject + ')';
}

/**
 * C3: a limit that lists a state its owner's lifecycle no longer has (a
 * release edited by hand, or a base whose lifecycle changed under a replayed
 * rule). No member retires a state, so this is checked once after a chain is
 * applied, before normalization would refuse the comparison by bare ID. The
 * retired state has no label left to name it by, so the sentence says "a state".
 */
export function bookingStatesRetiredProblem(
  authored: unknown,
): BookingStatesProblem | null {
  for (const op of rows(authored, 'operations')) {
    const b = op.booking as Row | undefined;
    if (!active(op) || b?.bindingVersion !== 'booking.commitment/v1') continue;
    const limit = bookingStateLimit(op.precondition ?? TRUE_PRECONDITION);
    if (!limit) continue;
    const owner = String(b.ownerEntity);
    const machine = rows(authored, 'stateMachines').find(
      (m) =>
        active(m) &&
        target(m.entity) === owner &&
        ((m.stateField as Row | undefined)?.fieldId ??
          `${String(m.machineId).split(':')[0]}:derived_state_field.${String(m.machineId).split(':')[1]}`) ===
          limit.fieldId,
    );
    const known = new Set(rows(machine, 'states').map((s) => s.stateId));
    const missing = limit.states.find((s) => !known.has(s));
    if (missing === undefined) continue;
    const hold =
      roleOperations(authored, String(b.slotId)).find(
        (o) => commandOf(o) === 'hold',
      ) ?? op;
    return {
      cause: 'retiredState',
      subject: missing,
      words: {
        Owner: labelOf(authored, owner),
        role: roleLabelOf(authored, hold),
      },
    };
  }
  return null;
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
    role: roleLabelOf(authored, hold),
  };
  const was = activeLimit(previous, patch.slotId);
  const targets = limited(ops);
  // C6: a placed button's contract digests its operation's precondition, so a
  // change to the limit would leave it failing to compile; refuse by name.
  for (const surface of rows(authored, 'surfaces'))
    for (const popup of rows(surface, 'popupActions')) {
      const aim = popup.target as Row | undefined;
      const op = targets.find((o) => o.operationId === aim?.operationId);
      if (popup.status !== 'retired' && op)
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
    return null;
  }
  if (was) return { cause: 'limitActive', subject: was.revision, words };
  if (bookingStatesRevision(patch.slotId, patch.choices) !== patch.revision)
    return { cause: 'revision', subject: patch.revision, words };
  const lifecycle = ownerLifecycle(authored, owner);
  if (!lifecycle) return { cause: 'noLifecycle', subject: owner, words };
  if (patch.choices.stateField !== lifecycle.stateField)
    return { cause: 'stateField', subject: patch.choices.stateField, words };
  const unknown = patch.choices.states.find(
    (s) => !lifecycle.states.some((x) => x.stateId === s),
  );
  if (
    unknown !== undefined ||
    new Set(patch.choices.states).size !== patch.choices.states.length
  )
    return { cause: 'unknownState', subject: unknown ?? patch.slotId, words };
  for (const op of targets)
    if (bookingStateLimit(op.precondition ?? TRUE_PRECONDITION) !== null)
      return {
        cause: 'preconditionTaken',
        subject: String(op.operationId),
        words,
      };
  const precondition = bookingStatesPrecondition(patch.choices);
  for (const op of targets)
    op.precondition = JSON.parse(JSON.stringify(precondition)) as Row;
  return null;
}

/** The preview's sentences for a release diff (§3.7), one per changed role. */
export function bookingStatesChangeSentences(from: unknown, to: unknown) {
  const limits = (d: unknown) => {
    const out = new Map<
      string,
      { op: Row; states: readonly string[] | null }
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
      out.set(String(b.slotId), { op, states: limit ? limit.states : null });
    }
    return out;
  };
  const before = limits(from);
  const lines: string[] = [];
  for (const [slotId, { op, states }] of limits(to)) {
    const was = before.get(slotId)?.states ?? null;
    if (canonicalize(was) === canonicalize(states)) continue;
    const owner = labelOf(to, String((op.booking as Row).ownerEntity));
    const role = roleLabelOf(to, op);
    const moved = movable(to, slotId);
    const verbs = moved ? 'held, confirmed and moved' : 'held and confirmed';
    if (!states) {
      lines.push(`${role} can be ${verbs} in every state of a ${owner} again.`);
      continue;
    }
    const lifecycle = ownerLifecycle(
      to,
      String((op.booking as Row).ownerEntity),
    );
    const listed = orList(
      states.map(
        (s) => lifecycle?.states.find((x) => x.stateId === s)?.label ?? s,
      ),
    );
    lines.push(
      `${role} can be ${verbs} only while a ${owner} is ${listed}. Cancel is always allowed.`,
      `${role} already booked stays booked if the ${owner} moves to another state: it can still be cancelled, and it can be confirmed or moved only while the ${owner} is ${listed}.`,
    );
  }
  return lines;
}

/** The form's and the drafter's sentence for a listed role, in the preview's
 * words: "held, confirmed and moved" when the role has Change hours. */
export function bookingStatesSentence(t: BookingStatesTarget): string {
  const verbs = t.moved ? 'held, confirmed and moved' : 'held and confirmed';
  if (!t.current)
    return `${t.roleLabel} can be booked in every state of a ${t.ownerLabel}. Choose the states in which it may be ${verbs}; Cancel is always allowed.`;
  const names = t.current.map(
    (s) => t.states.find((x) => x.stateId === s)?.label ?? s,
  );
  return `${t.roleLabel} can be ${verbs} only while a ${t.ownerLabel} is ${orList(names)}. Cancel is always allowed.`;
}
