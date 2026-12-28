import { asHandedOver } from './booking-slot-late.js';
import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import {
  pausesUnseenBy,
  stopsUndoneBy,
} from '../../canonical-model/src/billing-pauses.js';
import {
  BookingPlaceNames,
  bookingPlaceNames,
} from '../../canonical-model/src/booking-binding-schema.js';
import { recordComposition } from './apply/editor.js';
import { nextOrder, RECORD_ACTION_DISPLAY_LIMIT } from './apply/shared.js';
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
import { SLOT_STOP_SENTENCES } from './booking-slot-stop.js';

/**
 * RENT-STOPS-1: between the hand-over and the return a booked thing is
 * collected: it is on its way back and not home yet. The charge ends with that
 * at the latest; the thing stays out, and nobody else can have it, until its
 * return. When the charge stopped and when it was collected can both be put
 * right or taken back. It is the booking engine's own time that is not charged,
 * with a third reason, so every price rule by use reads it.
 *
 * A setting of an existing role (`addBookingSlotTasks` with `moments`), beside
 * the stop of its charge; `moments: null` removes it. It makes no right: the
 * collection runs under the right of the role's own Return, a correction
 * under its existing right to correct.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotMomentsChoices = z.strictObject({
  moments: z
    .strictObject({
      collectOperationId: id,
      correctOperationId: id,
      /** What this company calls the three places; left out, the plain ones. */
      places: BookingPlaceNames.optional(),
    })
    .nullable(),
});
export type SlotMomentsChoices = z.infer<typeof slotMomentsChoices>;
const place = BookingPlaceNames.shape.out.optional();
export const slotMomentsDraft = [
  z.strictObject({
    action: z.literal('allowCollection'),
    slotId: z.string().max(200),
    placeOut: place,
    placeOnTheWay: place,
    placeHome: place,
  }),
  z.strictObject({
    action: z.literal('removeCollection'),
    slotId: z.string().max(200),
  }),
] as const;

export function slotMomentsIds(slotId: string) {
  const at = (verb: string) =>
    slotId.replace(':slot.', ':operation.') + '_' + verb;
  return {
    collectOperationId: at('collected'),
    correctOperationId: at('correct_moment'),
  };
}
const taskIds = (slotId: string) => {
  const at = (verb: string) =>
    slotId.replace(':slot.', ':action.') + '_' + verb;
  return [
    at('collected'),
    at('correct_stop'),
    at('correct_collected'),
    at('moment_undo'),
  ];
};
export function slotMomentsRevision(slotId: string, c: SlotMomentsChoices) {
  return (
    slotId.split(':')[0]! +
    ':revision.bm_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotMoments/v1', slotId, c]))
      .digest('hex')
  );
}
const heldBy = (source: unknown, slotId: string) => {
  const ids = Object.values(slotMomentsIds(slotId));
  return rows(source, 'operations').filter((op) =>
    ids.includes(String(op.operationId)),
  );
};

export const SLOT_MOMENTS_SENTENCES = Object.freeze({
  pageFull: (owner: string) =>
    `The ${owner} page has no room for four more actions.`,
  present: (role: string) =>
    `“${role}” can already be collected before its return.`,
  absent: (role: string) =>
    `“${role}” cannot be collected before its return today, so there is nothing to remove.`,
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
    actionsOf(page).length + 4 > RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_MOMENTS_SENTENCES.pageFull(owner);
  return null;
}

export interface SlotMomentsTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** How many days back a moment can be put right. */
  readonly days: number;
  /** The name of the right a correction asks, which exists already. */
  readonly right: string;
  /** It can be collected today, and what its places are called. */
  readonly allowed?: BookingPlaceNames;
  /** Why it cannot be allowed as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotMomentsTargets(source: unknown): SlotMomentsTarget[] {
  return handOvers(source)
    .map((start): SlotMomentsTarget => {
      const b = bookingOf(start)!;
      const problem = roleProblem(source, start);
      const collect = heldBy(source, String(b.slotId)).find(
        (op) => active(op) && bookingOf(op)?.operation === 'pause',
      );
      return {
        slotId: String(b.slotId),
        role: roleLabel(start),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        days: Number(b.maxCorrectionAgeDays),
        right: String(
          rows(source, 'permissions').find(
            (p) => p.permissionId === b.stewardPermission,
          )?.label ?? 'Correct hand-overs and returns',
        ),
        ...(collect && { allowed: bookingPlaceNames(bookingOf(collect)) }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export const slotMomentsSentence = (
  t: SlotMomentsTarget,
  names: BookingPlaceNames,
): string =>
  `A person can record on a ${t.ownerLabel} that the ${t.resourceLabel} booked for “${t.role}” was collected and is on its way back. Price rules that charge from the hand-over to the return charge nothing from then on: without a stop of the charge the time ends when it was collected, and without a collection when it came back. The ${t.resourceLabel} cannot be handed to somebody else until its return is recorded. Its page says where it is: “${names.out}”, “${names.onTheWay}” or “${names.home}”. The order is out, stopped, collected, back, and each of the two between may be left out; another order is refused. Whoever may record its return may record it. When the charge stopped and when it was collected can be put right, taken back, or entered after the return, with a reason, up to ${t.days === 1 ? 'one day' : `${String(t.days)} days`} after it, by whoever has “${t.right}”; that right exists already and now changes what is charged here too. An issued invoice does not change: the next one has the rest, or a credit is owed. Nobody gets a new right, and no stock moves with it.`;
export const slotMomentsRemovedSentence = (t: SlotMomentsTarget): string =>
  `Nobody can record any more that the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} was collected, or put right when its charge stopped. What is recorded stays: one that is on its way back is not charged until its return.`;

/** What the approver reads: the form's own sentence. */
export function slotMomentsChangeSentences(
  from: unknown,
  to: unknown,
): string[] {
  const allowed = (source: unknown) =>
    new Map(
      slotMomentsTargets(source)
        .filter((t) => t.allowed)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [allowed(from), allowed(to)];
  return [
    ...[...after]
      .filter(([slotId]) => !before.has(slotId))
      .map(([, t]) => slotMomentsSentence(t, t.allowed!)),
    ...[...before]
      .filter(([slotId]) => !after.has(slotId))
      .map(([, t]) => slotMomentsRemovedSentence(t)),
  ];
}

/** The member itself, all of it from the role's own ID and the three names. */
export function slotMomentsMember(
  slotId: string,
  allow: boolean,
  places?: BookingPlaceNames,
) {
  const choices = slotMomentsChoices.parse({
    moments: allow
      ? { ...slotMomentsIds(slotId), ...(places && { places }) }
      : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotMomentsRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotMoments(
  targets: readonly SlotMomentsTarget[],
  choice: z.infer<(typeof slotMomentsDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  if (choice.action === 'removeCollection') {
    if (!t.allowed) throw new Error(SLOT_MOMENTS_SENTENCES.absent(t.role));
    return slotMomentsMember(t.slotId, false);
  }
  if (t.allowed) throw new Error(SLOT_MOMENTS_SENTENCES.present(t.role));
  if (t.problem) throw new Error(t.problem);
  const given = {
    ...(choice.placeOut && { out: choice.placeOut }),
    ...(choice.placeOnTheWay && { onTheWay: choice.placeOnTheWay }),
    ...(choice.placeHome && { home: choice.placeHome }),
  };
  return slotMomentsMember(
    t.slotId,
    true,
    Object.keys(given).length
      ? bookingPlaceNames({ places: given })
      : undefined,
  );
}

/** Writes or removes it. Returns the plain sentence of a refusal, with the ID
 * it is about. */
export function applySlotMoments(
  authored: Row,
  slotId: string,
  { moments }: SlotMomentsChoices,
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
  const ids = slotMomentsIds(slotId);
  const [collectTask, stopTask, collectedTask, undoTask] = taskIds(slotId);
  if (!moments) {
    if (!held.some(active)) return refuse(SLOT_MOMENTS_SENTENCES.absent(name));
    for (const op of held) op.lifecycle = 'retired';
    const composition = page?.composition as Row | undefined;
    if (composition)
      composition.actions = actionsOf(page).filter(
        (a) => !taskIds(slotId).includes(String(a.actionId)),
      );
    return null;
  }
  const { places, ...given } = moments;
  if (canonicalize(given) !== canonicalize(ids))
    return refuse(
      SLOT_PAUSE_SENTENCES.notTracked(name),
      moments.collectOperationId,
    );
  if (held.some(active)) return refuse(SLOT_MOMENTS_SENTENCES.present(name));
  const problem = roleProblem(authored, start);
  if (problem) return refuse(problem);
  const operations = authored.operations as Row[];
  // Allowed again after it was removed: the same IDs come back.
  for (const op of held) {
    if (bookingOf(op)?.records !== 'moments')
      return refuse(SLOT_PAUSE_SENTENCES.taken(String(op.operationId)));
    operations.splice(operations.indexOf(op), 1);
  }
  // Neither moves the unit in stock: it is still out until its return.
  const { stock: _stock, ...plain } = asHandedOver(b);
  void _stock;
  // Whoever may take it back may say that it was collected: a driver who only
  // brings things home needs no right to hand any over.
  const returns = (operations as Row[]).find(
    (op) =>
      active(op) &&
      bookingOf(op)?.slotId === slotId &&
      bookingOf(op)!.operation === 'return' &&
      bookingOf(op)!.records === undefined,
  );
  if (!returns) return refuse(SLOT_PAUSE_SENTENCES.notTracked(name));
  const operation = (operationId: string, label: string, booking: Row) => ({
    ...structuredClone(start),
    operationId,
    label,
    booking: { ...plain, ...booking, records: 'moments' },
  });
  operations.push(
    {
      ...operation(ids.collectOperationId, `${name} is collected`, {
        operation: 'pause',
        ...(places && { places }),
      }),
      permission: structuredClone(returns.permission),
    },
    {
      ...operation(
        ids.correctOperationId,
        `Correct when ${name} stopped or was collected`,
        { operation: 'correctActuals' },
      ),
      permission: {
        kind: 'permissionReference',
        targetId: String(b.stewardPermission),
        schemaVersion: 'v6',
      },
    },
  );
  const label = labelOf(authored, String(b.resourceEntity));
  const record = labelOf(authored, owner);
  const { task, condition, booked, bind, literal } = pauseTasks(
    authored,
    page!,
    owner,
    slotId,
  );
  const not = (state: string | null) =>
    condition('collectedState', 'notEquals', state);
  task(
    'collected',
    ids.collectOperationId,
    {
      label: `${name} is collected`,
      description: `The ${label} is on its way back. No time is charged from then on. It stays out for this ${record} until its return is recorded.`,
    },
    [not(null), not('collected'), not('returned')],
    { label: 'Note', required: false },
    [bind('pauseReason', literal('collected'))],
  );
  const actions = recordComposition(authored, page!, owner).actions as Row[];
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  const correct = (
    actionId: string,
    verb: string,
    said: { readonly label: string; readonly description: string },
    of: 'stop' | 'collected' | 'moment',
    /** What the moment is called; left out, it is taken back. */
    when?: string,
  ) => {
    const [moment, reason] = [
      at('input', `${verb}_when`),
      at('input', `${verb}_reason`),
    ];
    const input = (inputId: string) => ({ source: 'input', inputId });
    actions.push({
      actionId,
      ...said,
      // One that was forgotten is entered after the return, too.
      conditions: [
        when
          ? condition(`${of}Entry`, 'notEquals', null)
          : condition('momentId', 'notEquals', null),
      ],
      inputs: [
        ...(when
          ? [
              {
                inputId: moment,
                label: when,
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
          stepId: at('step', verb),
          operation: {
            kind: 'operationReference',
            targetId: ids.correctOperationId,
            schemaVersion: 'v6',
          },
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'record', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'record', field: 'revision' },
            },
            bind('bookingId', booked('pausedBookingId')),
            bind('bookingRevision', booked('pausedRevision')),
            bind('evidenceId', booked(`${of}Id`)),
            bind('evidenceRevision', booked(`${of}Revision`)),
            ...(when
              ? [bind('start', input(moment)), bind('moment', literal(of))]
              : [bind('void', literal(true))]),
            bind('reason', input(reason)),
          ],
        },
      ],
      orderKey: nextOrder(actions as never),
    });
  };
  correct(
    stopTask!,
    'correct_stop',
    {
      label: `Correct when the charge for ${name} stopped`,
      description: 'The charge stopped at another time than was recorded.',
    },
    'stop',
    'When it really stopped',
  );
  correct(
    collectedTask!,
    'correct_collected',
    {
      label: `Correct when ${name} was collected`,
      description: `The ${label} was collected at another time than was recorded.`,
    },
    'collected',
    'When it was really collected',
  );
  correct(
    undoTask!,
    'moment_undo',
    {
      label: `${name}: the stop or collection never happened`,
      description:
        'The last of the two is taken back: the collection where there is one, else the stop. What was recorded stays in the history.',
    },
    'moment',
  );
  void collectTask;
  return null;
}
