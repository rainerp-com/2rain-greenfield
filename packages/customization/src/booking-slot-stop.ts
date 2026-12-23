import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import {
  pausesUnseenBy,
  stopsUndoneBy,
} from '../../canonical-model/src/billing-pauses.js';
import { RECORD_ACTION_DISPLAY_LIMIT } from './apply/shared.js';
import {
  actionsOf,
  active,
  bookingOf,
  handOvers,
  labelOf,
  ownerPage,
  pauseTasks,
  roleLabel,
  rows,
  SLOT_PAUSE_SENTENCES,
  taskOf,
  type Row,
} from './booking-slot-pause.js';

/**
 * PAUSE-RENT-1, second slice: the charge stops before the booked one is back.
 * "We are done with it, fetch it": a person stops the charge now or on a day
 * still to come; it stays out, booked and with the customer until its return is
 * recorded, and if it is used on, the charge starts again. It is the booking
 * engine's pause with its other reason, so the same price rules leave it out.
 *
 * A setting of an existing role of its own (`addBookingSlotTasks` with
 * `chargeStop`), beside its down time; `chargeStop: null` removes it. It makes
 * no right: both entries run under the right of the role's own Hand over.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotStopChoices = z.strictObject({
  chargeStop: z
    .strictObject({ stopOperationId: id, goOnOperationId: id })
    .nullable(),
});
export type SlotStopChoices = z.infer<typeof slotStopChoices>;
export const slotStopDraft = [
  z.strictObject({
    action: z.literal('allowChargeStop'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('removeChargeStop'),
    slotId: z.string().max(200),
  }),
] as const;

export function slotStopIds(slotId: string) {
  const at = (verb: string) =>
    slotId.replace(':slot.', ':operation.') + '_' + verb;
  return {
    stopOperationId: at('charge_stop'),
    goOnOperationId: at('charge_go_on'),
  };
}
export function slotStopRevision(slotId: string, c: SlotStopChoices) {
  return (
    slotId.split(':')[0]! +
    ':revision.bs_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotChargeStop/v1', slotId, c]))
      .digest('hex')
  );
}
const heldBy = (source: unknown, slotId: string) => {
  const ids = Object.values(slotStopIds(slotId));
  return rows(source, 'operations').filter((op) =>
    ids.includes(String(op.operationId)),
  );
};

export const SLOT_STOP_SENTENCES = Object.freeze({
  undone: (owner: string, rules: readonly string[]) =>
    `${rules.map((rule) => `“${rule}”`).join(' and ')} ${rules.length === 1 ? 'charges' : 'charge'} a ${owner} to the agreed end or for a minimum term, whenever it comes back, so a stop before that would charge neither what the rule says nor what the stop says. Bill ${rules.length === 1 ? 'that rule' : 'those rules'} to the return first.`,
  pageFull: (owner: string) =>
    `The ${owner} page has no room for two more actions.`,
  present: (role: string) =>
    `The charge for “${role}” can already stop before its return.`,
  absent: (role: string) =>
    `The charge for “${role}” cannot stop before its return today, so there is nothing to remove.`,
});

/** Why this role cannot have it, whatever is chosen; or null. */
function roleProblem(source: unknown, start: Row): string | null {
  const b = bookingOf(start)!;
  const entity = String(b.ownerEntity);
  const owner = labelOf(source, entity);
  const page = ownerPage(source, entity);
  if (!page) return SLOT_PAUSE_SENTENCES.noPage(owner);
  if (
    !actionsOf(page).some(
      (a) => a.actionId === taskOf(String(start.operationId)),
    )
  )
    return SLOT_PAUSE_SENTENCES.noBookings(roleLabel(start));
  const unseen = pausesUnseenBy(source, entity);
  if (unseen.length) return SLOT_PAUSE_SENTENCES.unseen(owner, unseen);
  const undone = stopsUndoneBy(source, entity);
  if (undone.length) return SLOT_STOP_SENTENCES.undone(owner, undone);
  if (
    !heldBy(source, String(b.slotId)).some(active) &&
    actionsOf(page).length + 2 > RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_STOP_SENTENCES.pageFull(owner);
  return null;
}

export interface SlotStopTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** The charge can stop before the return today. */
  readonly allowed?: true;
  /** Why it cannot be allowed as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotStopTargets(source: unknown): SlotStopTarget[] {
  return handOvers(source)
    .map((start): SlotStopTarget => {
      const b = bookingOf(start)!;
      const problem = roleProblem(source, start);
      return {
        slotId: String(b.slotId),
        role: roleLabel(start),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        ...(heldBy(source, String(b.slotId)).some(active) && {
          allowed: true as const,
        }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export const slotStopSentence = (t: SlotStopTarget): string =>
  `A person can stop the charge of a ${t.ownerLabel} before the ${t.resourceLabel} booked for “${t.role}” is back: at once, or on a day still to come, which can be moved or taken back until it begins. Price rules that charge from the hand-over to the return charge nothing from then on, and the invoice line says so. The ${t.resourceLabel} stays out, with whoever has it, and cannot be handed to somebody else until its return is recorded. If it is used on, the charge starts again; time on an issued invoice stays as it was billed. Whoever may hand over the ${t.resourceLabel} may do this. Nobody gets a new right.`;
export const slotStopRemovedSentence = (t: SlotStopTarget): string =>
  `The charge of a ${t.ownerLabel} can no longer stop before the ${t.resourceLabel} booked for “${t.role}” is back. A charge that is stopped now, or planned to, stays so until the return: let it go on first where it should.`;

/** What the approver reads: the form's own sentence. */
export function slotStopChangeSentences(from: unknown, to: unknown): string[] {
  const allowed = (source: unknown) =>
    new Map(
      slotStopTargets(source)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after]
      .filter(([slotId]) => !before.has(slotId))
      .map(([, t]) => slotStopSentence(t)),
    ...[...before]
      .filter(([slotId]) => !after.has(slotId))
      .map(([, t]) => slotStopRemovedSentence(t)),
  ];
}

/** The member itself, all of it from the role's own ID. */
export function slotStopMember(slotId: string, allow: boolean) {
  const choices = slotStopChoices.parse({
    chargeStop: allow ? slotStopIds(slotId) : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotStopRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotStop(
  targets: readonly SlotStopTarget[],
  choice: z.infer<(typeof slotStopDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  const allow = choice.action === 'allowChargeStop';
  if (allow && t.allowed) throw new Error(SLOT_STOP_SENTENCES.present(t.role));
  if (!allow && !t.allowed) throw new Error(SLOT_STOP_SENTENCES.absent(t.role));
  if (allow && t.problem) throw new Error(t.problem);
  return slotStopMember(t.slotId, allow);
}

/** Writes or removes it. Returns the plain sentence of a refusal, with the ID
 * it is about. */
export function applySlotStop(
  authored: Row,
  slotId: string,
  choices: SlotStopChoices,
  name: string,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string, subject = slotId) => ({
    sentence,
    subject,
  });
  const start = handOvers(authored).find(
    (op) => bookingOf(op)!.slotId === slotId,
  );
  if (!start) return refuse(SLOT_PAUSE_SENTENCES.notTracked(name));
  const b = bookingOf(start)!;
  const owner = String(b.ownerEntity);
  const page = ownerPage(authored, owner);
  const held = heldBy(authored, slotId);
  const ids = slotStopIds(slotId);
  if (!choices.chargeStop) {
    if (!held.some(active)) return refuse(SLOT_STOP_SENTENCES.absent(name));
    for (const op of held) op.lifecycle = 'retired';
    const tasks = Object.values(ids).map(taskOf);
    const composition = page?.composition as Row | undefined;
    if (composition)
      composition.actions = actionsOf(page).filter(
        (a) => !tasks.includes(String(a.actionId)),
      );
    return null;
  }
  if (canonicalize(choices.chargeStop) !== canonicalize(ids))
    return refuse(
      SLOT_PAUSE_SENTENCES.notTracked(name),
      choices.chargeStop.stopOperationId,
    );
  if (held.some(active)) return refuse(SLOT_STOP_SENTENCES.present(name));
  const problem = roleProblem(authored, start);
  if (problem) return refuse(problem);
  const operations = authored.operations as Row[];
  // Allowed again after it was removed: the same IDs come back.
  for (const op of held) {
    if (bookingOf(op)?.records !== 'chargeStops')
      return refuse(SLOT_PAUSE_SENTENCES.taken(String(op.operationId)));
    operations.splice(operations.indexOf(op), 1);
  }
  const { stock: _stock, ...plain } = structuredClone(b);
  void _stock;
  for (const [operationId, label, operation] of [
    [ids.stopOperationId, `Stop the charge for ${name}`, 'pause'],
    [ids.goOnOperationId, `Charge ${name} again`, 'resume'],
  ] as const)
    operations.push({
      ...structuredClone(start),
      operationId,
      label,
      booking: { ...plain, operation, records: 'chargeStops' },
    });
  const label = labelOf(authored, String(b.resourceEntity));
  const record = labelOf(authored, owner);
  const { task, condition, bind, literal } = pauseTasks(
    authored,
    page!,
    owner,
    slotId,
  );
  const not = (state: string | null) =>
    condition('stopState', 'notEquals', state);
  task(
    'charge_stop',
    ids.stopOperationId,
    {
      label: `Stop the charge for ${name}`,
      description: `Nothing is charged from then on. The ${label} stays out for this ${record} until its return is recorded.`,
    },
    [not(null), not('stopped'), not('returned')],
    { label: 'Why', required: true },
    [bind('pauseReason', literal('operatorRequested'))],
  );
  task(
    'charge_go_on',
    ids.goOnOperationId,
    {
      label: `Charge ${name} again`,
      description: `The ${label} is used on: time is charged again. A stop that has not begun is taken back.`,
    },
    [not(null), not('none'), not('returned')],
    { label: 'Note', required: false },
    [],
  );
  return null;
}
