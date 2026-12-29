import { asHandedOver } from './booking-slot-late.js';
import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import { recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';

/**
 * HIRE-CORRECT-1: what was recorded of a hand-over or a return can be put
 * right on the page of the record that books: another time for either, or that
 * the last of them never happened (the booking engine's `correctActuals`).
 * When the role moves stock its stock is put right with it, or nothing is.
 *
 * Like a role's exchange it is a setting of an existing role
 * (`addBookingSlotTasks` with `corrections`), so a role without it keeps its
 * bytes, and `corrections: null` removes it. It makes no right: every tracked
 * role has had the right to correct its hand-overs and returns since it was
 * declared, and this is what uses it.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotCorrectionsChoices = z.strictObject({
  corrections: z
    .strictObject({
      operationId: id,
      taskIds: z.strictObject({ handOver: id, back: id, never: id }),
    })
    .nullable(),
});
export type SlotCorrectionsChoices = z.infer<typeof slotCorrectionsChoices>;
export const slotCorrectionsDraft = [
  z.strictObject({
    action: z.literal('allowCorrections'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('stopCorrections'),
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
const ns = (value: string) => value.split(':')[0]!;
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
const bookingOf = (op: Row) => op.booking as Row | undefined;

export function slotCorrectionsIds(slotId: string) {
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  return {
    operationId: at('operation', 'correct'),
    taskIds: {
      handOver: at('action', 'correct_hand_over'),
      back: at('action', 'correct_return'),
      never: at('action', 'never_happened'),
    },
  };
}
export function slotCorrectionsRevision(
  slotId: string,
  c: SlotCorrectionsChoices,
) {
  return (
    ns(slotId) +
    ':revision.bc_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotCorrections/v1', slotId, c]))
      .digest('hex')
  );
}

/** Every tracked role of single records, by its Hand over. */
const handOvers = (source: unknown) =>
  rows(source, 'operations').filter(
    (op) =>
      active(op) &&
      bookingOf(op)?.bindingVersion === 'booking.fulfilment/v1' &&
      bookingOf(op)!.kind === 'unit' &&
      bookingOf(op)!.operation === 'start' &&
      bookingOf(op)!.fulfilmentMode === 'tracked',
  );
const correctionOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').find(
    (op) =>
      active(op) && op.operationId === slotCorrectionsIds(slotId).operationId,
  );
const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
const roleLabel = (start: Row) =>
  String(start.label ?? '').replace(/^Hand over /u, '');
function ownerPage(source: unknown, ownerEntity: string) {
  const local = (ownerEntity.split(':')[1] ?? '').split('.').slice(1).join('.');
  return rows(source, 'surfaces').find(
    (s) =>
      s.surfaceId === `${ns(ownerEntity)}:surface.${local}_detail` &&
      s.surfaceRole === 'record' &&
      active(s),
  );
}
const actionsOf = (page: Row | undefined) => rows(page?.composition, 'actions');

export const SLOT_CORRECTIONS_SENTENCES = Object.freeze({
  notTracked: (role: string) =>
    `“${role}” records no hand-over and return, so there is nothing to correct. Choose a role that tracks them.`,
  noPage: (owner: string) =>
    `The ${owner} page is built in, so it gets no booking buttons.`,
  noBookings: (role: string) =>
    `“${role}” has no booking buttons on its page yet. Add those first.`,
  pageFull: (owner: string) =>
    `The ${owner} page has no room for three more actions.`,
  present: (role: string) =>
    `Hand-overs and returns of “${role}” can already be corrected.`,
  absent: (role: string) =>
    `Hand-overs and returns of “${role}” cannot be corrected today, so there is nothing to remove.`,
  taken: (taken: string) => `${taken} already exists.`,
});

/** Why its hand-overs cannot be corrected, whatever is chosen; or null. */
function roleProblem(source: unknown, start: Row): string | null {
  const b = bookingOf(start)!;
  const owner = labelOf(source, String(b.ownerEntity));
  const page = ownerPage(source, String(b.ownerEntity));
  if (!page) return SLOT_CORRECTIONS_SENTENCES.noPage(owner);
  const task = String(start.operationId).replace(':operation.', ':action.');
  if (!actionsOf(page).some((a) => a.actionId === task))
    return SLOT_CORRECTIONS_SENTENCES.noBookings(roleLabel(start));
  if (
    !correctionOf(source, String(b.slotId)) &&
    actionsOf(page).length + 3 > RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_CORRECTIONS_SENTENCES.pageFull(owner);
  return null;
}

export interface SlotCorrectionsTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** How many days back the role lets a correction reach. */
  readonly days: number;
  /** The name of the right it asks, which exists already. */
  readonly right: string;
  /** They can be corrected today. */
  readonly allowed?: true;
  /** Its hand-over moves stock, so a correction does too. */
  readonly movesStock?: true;
  /** Why it cannot be allowed as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotCorrectionsTargets(
  source: unknown,
): SlotCorrectionsTarget[] {
  return handOvers(source)
    .map((start): SlotCorrectionsTarget => {
      const b = bookingOf(start)!;
      const problem = roleProblem(source, start);
      return {
        slotId: String(b.slotId),
        role: roleLabel(start),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        days: Number(b.maxCorrectionAgeDays),
        right: String(
          rows(source, 'permissions').find(
            (p) => p.permissionId === b.stewardPermission,
          )?.label ?? b.stewardPermission,
        ),
        ...(correctionOf(source, String(b.slotId)) && {
          allowed: true as const,
        }),
        ...(b.stock !== undefined && { movesStock: true as const }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export function slotCorrectionsSentence(
  t: Pick<
    SlotCorrectionsTarget,
    'role' | 'ownerLabel' | 'resourceLabel' | 'days' | 'right' | 'movesStock'
  >,
): string {
  return `A person can put right what was recorded of a ${t.resourceLabel} for “${t.role}” on a ${t.ownerLabel}: when it was really handed over, when it really came back, or that the last hand-over or return never happened. A hand-over that never happened leaves the booking confirmed, so it can be handed over later; a return that never happened leaves the ${t.resourceLabel} out. What is billed by its use follows${t.movesStock ? ', and stock follows at the same moments, both or neither; in a period whose books are closed it is refused' : ''}. An invoice that was issued does not change: the page shows the difference and what a person has to do about it. Another booking that had the ${t.resourceLabel} then is named, and it is refused. A reason is asked, a person reads what changes and confirms it, up to ${t.days === 1 ? 'one day' : `${String(t.days)} days`} after what is corrected. It uses the right “${t.right}”, which exists already and now ${t.movesStock ? 'moves stock and changes' : 'changes'} what is billed; no new right is made.`;
}

/** The member itself, all of it from the role's own ID. */
export function slotCorrectionsMember(slotId: string, allow: boolean) {
  const choices = slotCorrectionsChoices.parse({
    corrections: allow ? slotCorrectionsIds(slotId) : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotCorrectionsRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotCorrections(
  targets: readonly SlotCorrectionsTarget[],
  choice: z.infer<(typeof slotCorrectionsDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  const allow = choice.action === 'allowCorrections';
  if (allow && t.allowed)
    throw new Error(SLOT_CORRECTIONS_SENTENCES.present(t.role));
  if (!allow && !t.allowed)
    throw new Error(SLOT_CORRECTIONS_SENTENCES.absent(t.role));
  if (allow && t.problem) throw new Error(t.problem);
  return slotCorrectionsMember(t.slotId, allow);
}

/** Writes or removes one role's corrections. Returns the plain sentence of a
 * refusal, with the ID it is about. */
export function applySlotCorrections(
  authored: Row,
  slotId: string,
  choices: SlotCorrectionsChoices,
  name: string,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string, subject = slotId) => ({
    sentence,
    subject,
  });
  const start = handOvers(authored).find(
    (op) => bookingOf(op)!.slotId === slotId,
  );
  if (!start) return refuse(SLOT_CORRECTIONS_SENTENCES.notTracked(name));
  const b = bookingOf(start)!;
  const owner = String(b.ownerEntity);
  const page = ownerPage(authored, owner);
  const held = correctionOf(authored, slotId);
  const ids = slotCorrectionsIds(slotId);
  const tasks = Object.values(ids.taskIds);
  if (!choices.corrections) {
    if (!held) return refuse(SLOT_CORRECTIONS_SENTENCES.absent(name));
    held.lifecycle = 'retired';
    // Its stock goes too, as an exchange's does.
    delete bookingOf(held)!.stock;
    const composition = page?.composition as Row | undefined;
    if (composition)
      composition.actions = actionsOf(page).filter(
        (a) => !tasks.includes(String(a.actionId)),
      );
    return null;
  }
  if (canonicalize(choices.corrections) !== canonicalize(ids))
    return refuse(
      SLOT_CORRECTIONS_SENTENCES.notTracked(name),
      choices.corrections.operationId,
    );
  if (held) return refuse(SLOT_CORRECTIONS_SENTENCES.present(name));
  const problem = roleProblem(authored, start);
  if (problem) return refuse(problem);
  const operations = authored.operations as Row[];
  // Allowed again after it was removed: the same ID comes back.
  const retired = operations.findIndex(
    (op) => op.operationId === ids.operationId,
  );
  if (retired >= 0) {
    if (bookingOf(operations[retired]!)?.operation !== 'correctActuals')
      return refuse(SLOT_CORRECTIONS_SENTENCES.taken(ids.operationId));
    operations.splice(retired, 1);
  }
  operations.push({
    ...structuredClone(start),
    operationId: ids.operationId,
    label: 'Correct ' + name,
    permission: ref('permissionReference', String(b.stewardPermission)),
    booking: { ...asHandedOver(b), operation: 'correctActuals' },
  });
  const composition = recordComposition(authored, page!, owner);
  const actions = composition.actions as Row[];
  const label = labelOf(authored, String(b.resourceEntity));
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  const booked = (field: string) => ({ source: 'booking', slotId, field });
  const recorded = (operator: string, compare: string | null) => ({
    value: booked('recorded'),
    operator,
    compare,
  });
  const task = (
    actionId: string,
    rest: string,
    said: { readonly label: string; readonly description: string },
    condition: Row,
    /** The time that is asked, or what is said instead. */
    what: { readonly end: 'start' | 'end'; readonly label: string } | null,
  ) => {
    const [moment, reason] = [
      at('input', rest + '_when'),
      at('input', rest + '_reason'),
    ];
    const input = (inputId: string) => ({ source: 'input', inputId });
    actions.push({
      actionId,
      ...said,
      conditions: [condition],
      inputs: [
        ...(what
          ? [
              {
                inputId: moment,
                label: what.label,
                orderKey: 1,
                type: 'instant',
                required: true,
              },
            ]
          : []),
        {
          inputId: reason,
          label: 'Reason',
          orderKey: 2,
          type: 'text',
          required: true,
          presentation: { kind: 'multiline' },
        },
      ],
      steps: [
        {
          stepId: at('step', rest),
          operation: ref('operationReference', ids.operationId),
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'record', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'record', field: 'revision' },
            },
            ...(
              [
                ['bookingId', booked('recordedBookingId')],
                ['bookingRevision', booked('recordedRevision')],
                ['evidenceId', booked('evidenceId')],
                ['evidenceRevision', booked('evidenceRevision')],
                what
                  ? [what.end, input(moment)]
                  : ['takeBack', { source: 'literal', value: true }],
                ['reason', input(reason)],
              ] as const
            ).map(([key, value]) => ({ path: ['arguments', key], value })),
          ],
        },
      ],
      orderKey: nextOrder(actions as never),
    });
  };
  task(
    ids.taskIds.handOver,
    'correct_hand_over',
    {
      label: `Correct when ${name} was handed over`,
      description: `The ${label} was handed over at another time than was recorded.`,
    },
    recorded('notEquals', null),
    { end: 'start', label: 'When it was really handed over' },
  );
  task(
    ids.taskIds.back,
    'correct_return',
    {
      label: `Correct when ${name} came back`,
      description: `The ${label} came back at another time than was recorded.`,
    },
    recorded('equals', 'returned'),
    { end: 'end', label: 'When it really came back' },
  );
  task(
    ids.taskIds.never,
    'never_happened',
    {
      label: `${name}: it never happened`,
      description: `The last hand-over or return of the ${label} never happened. It is taken back.`,
    },
    recorded('notEquals', null),
    null,
  );
  return null;
}
