import { asHandedOver } from './booking-slot-late.js';
import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import { pausesUnseenBy } from '../../canonical-model/src/billing-pauses.js';
import { recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';

/**
 * PAUSE-RENT-1: a person records on the booking record when the booked one did
 * not work, and when it worked again (the booking engine's `pause` and
 * `resume`), and can take that back. Rules that charge from the hand-over to
 * the return leave the time out.
 *
 * Like a role's exchange it is a setting of an existing role
 * (`addBookingSlotTasks` with `downTime`), never part of the role's own
 * revision, so a role without it keeps its bytes; `downTime: null` removes it.
 * It makes no right. The two entries run under the right of the role's own
 * Hand over; taking one back under the role's existing right to correct
 * hand-overs and returns.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotPauseChoices = z.strictObject({
  downTime: z
    .strictObject({
      pauseOperationId: id,
      resumeOperationId: id,
      undoOperationId: id,
    })
    .nullable(),
});
export type SlotPauseChoices = z.infer<typeof slotPauseChoices>;
export const slotPauseDraft = [
  z.strictObject({
    action: z.literal('recordDownTime'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('stopDownTime'),
    slotId: z.string().max(200),
  }),
] as const;

export type Row = Record<string, unknown>;
export const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
export const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';
const ns = (value: string) => value.split(':')[0]!;
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
export const bookingOf = (op: Row) => op.booking as Row | undefined;

export function slotPauseIds(slotId: string) {
  const at = (verb: string) =>
    slotId.replace(':slot.', ':operation.') + '_' + verb;
  return {
    pauseOperationId: at('down'),
    resumeOperationId: at('works_again'),
    undoOperationId: at('down_undo'),
  };
}
export const taskOf = (operationId: string) =>
  operationId.replace(':operation.', ':action.');
export function slotPauseRevision(slotId: string, c: SlotPauseChoices) {
  return (
    ns(slotId) +
    ':revision.bd_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotDownTime/v1', slotId, c]))
      .digest('hex')
  );
}

/** Every tracked role of single records, by its Hand over. */
export const handOvers = (source: unknown) =>
  rows(source, 'operations').filter(
    (op) =>
      active(op) &&
      bookingOf(op)?.bindingVersion === 'booking.fulfilment/v1' &&
      bookingOf(op)!.kind === 'unit' &&
      bookingOf(op)!.operation === 'start' &&
      bookingOf(op)!.fulfilmentMode === 'tracked',
  );
const heldBy = (source: unknown, slotId: string) => {
  const ids = Object.values(slotPauseIds(slotId));
  return rows(source, 'operations').filter((op) =>
    ids.includes(String(op.operationId)),
  );
};
export const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
export const roleLabel = (start: Row) =>
  String(start.label ?? '').replace(/^Hand over /u, '');
export function ownerPage(source: unknown, ownerEntity: string) {
  const local = (ownerEntity.split(':')[1] ?? '').split('.').slice(1).join('.');
  return rows(source, 'surfaces').find(
    (s) =>
      s.surfaceId === `${ns(ownerEntity)}:surface.${local}_detail` &&
      s.surfaceRole === 'record' &&
      active(s),
  );
}
export const actionsOf = (page: Row | undefined) =>
  rows(page?.composition, 'actions');

export const SLOT_PAUSE_SENTENCES = Object.freeze({
  notTracked: (role: string) =>
    `“${role}” records no hand-over and return, so there is no time out to take anything off. Choose a role that tracks them.`,
  noPage: (owner: string) =>
    `The ${owner} page is built in, so it gets no booking buttons.`,
  noBookings: (role: string) =>
    `“${role}” has no booking buttons on its page yet. Add those first.`,
  pageFull: (owner: string) =>
    `The ${owner} page has no room for three more actions.`,
  unseen: (owner: string, rules: readonly string[]) =>
    `${rules.map((rule) => `“${rule}”`).join(' and ')} ${rules.length === 1 ? 'charges' : 'charge'} a ${owner} by its agreed dates or in advance, whatever happens to the booked one, so time it did not work would still be charged. Bill ${rules.length === 1 ? 'that rule' : 'those rules'} from the hand-over to the return first.`,
  present: (role: string) => `Down time is already recorded for “${role}”.`,
  absent: (role: string) =>
    `No down time is recorded for “${role}” today, so there is nothing to remove.`,
  taken: (taken: string) => `${taken} already exists.`,
});

/** Why this role cannot record it, whatever is chosen; or null. */
function roleProblem(source: unknown, start: Row): string | null {
  const b = bookingOf(start)!;
  const slotId = String(b.slotId);
  const owner = labelOf(source, String(b.ownerEntity));
  const page = ownerPage(source, String(b.ownerEntity));
  if (!page) return SLOT_PAUSE_SENTENCES.noPage(owner);
  if (
    !actionsOf(page).some(
      (a) => a.actionId === taskOf(String(start.operationId)),
    )
  )
    return SLOT_PAUSE_SENTENCES.noBookings(roleLabel(start));
  const unseen = pausesUnseenBy(source, String(b.ownerEntity));
  if (unseen.length) return SLOT_PAUSE_SENTENCES.unseen(owner, unseen);
  if (
    !heldBy(source, slotId).some(active) &&
    actionsOf(page).length + 3 > RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_PAUSE_SENTENCES.pageFull(owner);
  return null;
}

export interface SlotPauseTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** How many days late it may be entered: as the role's hand-overs. */
  readonly lateDays: number;
  /** And by who may correct them: as long as the role's use can be. */
  readonly correctDays: number;
  /** The name of the role's right to correct hand-overs and returns. */
  readonly correct: string;
  /** It is recorded today. */
  readonly recorded?: true;
  /** Why it cannot be recorded as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotPauseTargets(source: unknown): SlotPauseTarget[] {
  return handOvers(source)
    .map((start): SlotPauseTarget => {
      const b = bookingOf(start)!;
      const problem = roleProblem(source, start);
      return {
        slotId: String(b.slotId),
        role: roleLabel(start),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        lateDays: Number(b.maxBackdateDays),
        correctDays: Number(b.maxCorrectionAgeDays),
        correct: String(
          rows(source, 'permissions').find(
            (p) => p.permissionId === b.stewardPermission,
          )?.label ?? 'Correct hand-overs and returns',
        ),
        ...(heldBy(source, String(b.slotId)).some(active) && {
          recorded: true as const,
        }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export function slotPauseSentence(t: SlotPauseTarget): string {
  const count = (n: number) => `${String(n)} day${n === 1 ? '' : 's'}`;
  const late = `It can be entered ${t.lateDays === 0 ? 'on the day it happened' : `up to ${count(t.lateDays)} late`} by whoever may hand over, and up to ${count(t.correctDays)} late by whoever also has “${t.correct}”, with a note.`;
  return `A person can record on a ${t.ownerLabel} that the ${t.resourceLabel} booked for “${t.role}” did not work: since when, until when if that is known, and why. That time is not charged by the price rules that charge from the hand-over to the return, and the invoice line says so. ${late} An invoice that is issued already does not change: the next one is smaller, or a credit is owed. The ${t.resourceLabel} stays out and its booking goes on. Taking an entry back needs “${t.correct}” too, up to ${count(t.correctDays)} after the down time began. So “${t.correct}” now changes what is charged. Both rights exist already, and nobody gets a new one.`;
}

/** A role that records down time from now on, or no longer: what the approver
 * reads is the form's own sentence. */
export function slotPauseChangeSentences(from: unknown, to: unknown): string[] {
  const recorded = (source: unknown) =>
    new Map(
      slotPauseTargets(source)
        .filter((t) => t.recorded)
        .map((t) => [t.slotId, t]),
    );
  const [before, after] = [recorded(from), recorded(to)];
  return [
    ...[...after]
      .filter(([slotId]) => !before.has(slotId))
      .map(([, t]) => slotPauseSentence(t)),
    ...[...before]
      .filter(([slotId]) => !after.has(slotId))
      .map(([, t]) => slotPauseStopSentence(t)),
  ];
}
export const slotPauseStopSentence = (t: SlotPauseTarget): string =>
  `Nobody can record any more that the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} did not work. What is recorded stays not charged. One that is marked as down now stays so until its return: record first that it works again.`;

/** The member itself, all of it from the role's own ID. */
export function slotPauseMember(slotId: string, record: boolean) {
  const choices = slotPauseChoices.parse({
    downTime: record ? slotPauseIds(slotId) : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotPauseRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotPause(
  targets: readonly SlotPauseTarget[],
  choice: z.infer<(typeof slotPauseDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  const record = choice.action === 'recordDownTime';
  if (record && t.recorded)
    throw new Error(SLOT_PAUSE_SENTENCES.present(t.role));
  if (!record && !t.recorded)
    throw new Error(SLOT_PAUSE_SENTENCES.absent(t.role));
  if (record && t.problem) throw new Error(t.problem);
  return slotPauseMember(t.slotId, record);
}

/** Writes a role's Tasks about pauses on its owner's page: each has a note and
 * acts on the booking whose pauses the page shows. */
export function pauseTasks(
  authored: Row,
  page: Row,
  owner: string,
  slotId: string,
) {
  const composition = recordComposition(authored, page, owner);
  const actions = composition.actions as Row[];
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  const booked = (field: string) => ({ source: 'booking', slotId, field });
  const condition = (
    field: string,
    operator: string,
    compare: string | null,
  ) => ({ value: booked(field), operator, compare });
  const literal = (value: string | boolean) => ({ source: 'literal', value });
  const bind = (key: string, value: Row) => ({
    path: ['arguments', key],
    value,
  });
  const task = (
    verb: string,
    operationId: string,
    words: { readonly label: string; readonly description: string },
    conditions: readonly Row[],
    note: { readonly label: string; readonly required: boolean },
    more: readonly Row[],
  ) => {
    const noteId = at('input', verb + '_reason');
    actions.push({
      actionId: taskOf(operationId),
      ...words,
      conditions,
      inputs: [
        {
          inputId: noteId,
          label: note.label,
          orderKey: 1,
          type: 'text',
          required: note.required,
          presentation: { kind: 'multiline' },
        },
      ],
      steps: [
        {
          stepId: at('step', verb),
          operation: ref('operationReference', operationId),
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
            bind('reason', { source: 'input', inputId: noteId }),
            ...more,
          ],
        },
      ],
      orderKey: nextOrder(actions as never),
    });
  };
  return { task, condition, booked, bind, literal };
}

/** Writes or removes one role's down time. Returns the plain sentence of a
 * refusal, with the ID it is about. */
export function applySlotPause(
  authored: Row,
  slotId: string,
  choices: SlotPauseChoices,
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
  const ids = slotPauseIds(slotId);
  const tasks = Object.values(ids).map(taskOf);
  if (!choices.downTime) {
    if (!held.some(active)) return refuse(SLOT_PAUSE_SENTENCES.absent(name));
    for (const op of held) op.lifecycle = 'retired';
    const composition = page?.composition as Row | undefined;
    if (composition)
      composition.actions = actionsOf(page).filter(
        (a) => !tasks.includes(String(a.actionId)),
      );
    return null;
  }
  if (canonicalize(choices.downTime) !== canonicalize(ids))
    return refuse(
      SLOT_PAUSE_SENTENCES.notTracked(name),
      choices.downTime.pauseOperationId,
    );
  if (held.some(active)) return refuse(SLOT_PAUSE_SENTENCES.present(name));
  const problem = roleProblem(authored, start);
  if (problem) return refuse(problem);
  const operations = authored.operations as Row[];
  // Recorded again after it was removed: the same IDs come back.
  for (const op of held) {
    if (
      !['pause', 'resume', 'correctActuals'].includes(
        String(bookingOf(op)?.operation),
      )
    )
      return refuse(SLOT_PAUSE_SENTENCES.taken(String(op.operationId)));
    operations.splice(operations.indexOf(op), 1);
  }
  const label = labelOf(authored, String(b.resourceEntity));
  // The hand-over's stock is the hand-over's: a pause moves no unit.
  const { stock: _stock, ...plain } = asHandedOver(b);
  void _stock;
  const operation = (operationId: string, words: string, booking: Row) => ({
    ...structuredClone(start),
    operationId,
    label: words,
    booking: { ...plain, ...booking },
  });
  operations.push(
    operation(ids.pauseOperationId, `${name} is down`, {
      operation: 'pause',
      records: 'pauses',
    }),
    operation(ids.resumeOperationId, `${name} works again`, {
      operation: 'resume',
      records: 'pauses',
    }),
    {
      ...operation(ids.undoOperationId, `Take off down time of ${name}`, {
        operation: 'correctActuals',
        records: 'pauses',
      }),
      permission: ref('permissionReference', String(b.stewardPermission)),
    },
  );
  const { task, condition, booked, bind, literal } = pauseTasks(
    authored,
    page!,
    owner,
    slotId,
  );
  task(
    'down',
    ids.pauseOperationId,
    {
      label: `${name} is down`,
      description: `Record that the ${label} handed over for this ${labelOf(authored, owner)} did not work. That time is not charged.`,
    },
    [condition('pauseState', 'notEquals', null)],
    { label: 'What happened', required: true },
    [bind('pauseReason', literal('serviceInterrupted'))],
  );
  task(
    'works_again',
    ids.resumeOperationId,
    {
      label: `${name} works again`,
      description: `Record that the ${label} works again. Time from then on is charged.`,
    },
    [condition('pauseState', 'equals', 'open')],
    { label: 'Note', required: false },
    [],
  );
  task(
    'down_undo',
    ids.undoOperationId,
    {
      label: `Take off down time of ${name}`,
      description: `The entry is taken off, and its time is charged like any other. What was recorded stays in the history. It can be taken off up to ${String(plain.maxCorrectionAgeDays)} days after the down time began.`,
    },
    [condition('lastPauseId', 'notEquals', null)],
    { label: 'Why it is taken off', required: true },
    [
      bind('evidenceId', booked('lastPauseId')),
      bind('evidenceRevision', booked('lastPauseRevision')),
      bind('void', literal(true)),
    ],
  );
  return null;
}
