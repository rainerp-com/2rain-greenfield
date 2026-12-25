import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import { linkTarget, recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';

/**
 * UNIT-EXCHANGE-1: the booked record of a tracked role can be changed for
 * another one while its booking goes on (the booking engine's `swap`). Before
 * the hand-over the booking takes the other one; after it, the first one's use
 * ends and the other's begins at the same moment, and when the role moves
 * stock both move, or neither.
 *
 * Like a role's stock it is a setting of an existing role
 * (`addBookingSlotTasks` with `exchange`), never part of the role's own
 * revision, so a role without it keeps its bytes; `exchange: null` removes it.
 * Its right is its own and given by name only: turning it on gives it to
 * nobody who was not chosen for it.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotExchangeChoices = z.strictObject({
  exchange: z
    .strictObject({ operationId: id, permissionId: id, taskId: id })
    .nullable(),
});
export type SlotExchangeChoices = z.infer<typeof slotExchangeChoices>;
export const slotExchangeDraft = [
  z.strictObject({
    action: z.literal('allowExchange'),
    slotId: z.string().max(200),
  }),
  z.strictObject({
    action: z.literal('stopExchange'),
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

export function slotExchangeIds(slotId: string) {
  const at = (kind: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_exchange';
  return {
    operationId: at('operation'),
    permissionId: at('permission'),
    taskId: at('action'),
  };
}
export function slotExchangeRevision(slotId: string, c: SlotExchangeChoices) {
  return (
    ns(slotId) +
    ':revision.bx_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotExchange/v1', slotId, c]))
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
const exchangeOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').find(
    (op) =>
      active(op) && op.operationId === slotExchangeIds(slotId).operationId,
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

export const SLOT_EXCHANGE_SENTENCES = Object.freeze({
  notTracked: (role: string) =>
    `“${role}” records no hand-over and return, so there is nothing to exchange. Choose a role that tracks them.`,
  noPage: (owner: string) =>
    `The ${owner} page is built in, so it gets no booking buttons.`,
  noBookings: (role: string) =>
    `“${role}” has no booking buttons on its page yet. Add those first.`,
  noList: (resource: string) =>
    `${resource} has no list to choose another one from; it needs a list and a name field.`,
  pageFull: (owner: string) =>
    `The ${owner} page has no room for another action.`,
  present: (role: string) => `“${role}” can already be exchanged.`,
  absent: (role: string) =>
    `“${role}” cannot be exchanged today, so there is nothing to remove.`,
  taken: (taken: string) => `${taken} already exists.`,
});

/** Why this role cannot be exchanged, whatever is chosen; or null. */
function roleProblem(source: unknown, start: Row): string | null {
  const b = bookingOf(start)!;
  const owner = labelOf(source, String(b.ownerEntity));
  const page = ownerPage(source, String(b.ownerEntity));
  if (!page) return SLOT_EXCHANGE_SENTENCES.noPage(owner);
  const task = String(start.operationId).replace(':operation.', ':action.');
  if (!actionsOf(page).some((a) => a.actionId === task))
    return SLOT_EXCHANGE_SENTENCES.noBookings(roleLabel(start));
  if (!linkTarget(source as Row, String(b.resourceEntity)))
    return SLOT_EXCHANGE_SENTENCES.noList(
      labelOf(source, String(b.resourceEntity)),
    );
  if (
    !exchangeOf(source, String(b.slotId)) &&
    actionsOf(page).length >= RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_EXCHANGE_SENTENCES.pageFull(owner);
  return null;
}

export interface SlotExchangeTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** It can be exchanged today. */
  readonly allowed?: true;
  /** Its hand-over moves stock, so its exchange does too. */
  readonly movesStock?: true;
  /** Why it cannot be allowed as the app is now, in words. */
  readonly problem?: string;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotExchangeTargets(source: unknown): SlotExchangeTarget[] {
  return handOvers(source)
    .map((start): SlotExchangeTarget => {
      const b = bookingOf(start)!;
      const problem = roleProblem(source, start);
      return {
        slotId: String(b.slotId),
        role: roleLabel(start),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, String(b.resourceEntity)),
        ...(exchangeOf(source, String(b.slotId)) && { allowed: true as const }),
        ...(b.stock !== undefined && { movesStock: true as const }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export function slotExchangeSentence(t: {
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  readonly movesStock?: true;
}): string {
  return `A person can exchange the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} for another ${t.resourceLabel} that is free for the rest of the booking. Before the hand-over the booking takes the other one. After it, the first one's use ends and the other's begins at the same moment, in the same booking${t.movesStock ? '; in stock the first one goes back to where it left from and the other goes to its out place, both or neither' : ''}. The hours, the price and the ${t.ownerLabel} itself do not change, and time billed by the booking goes on as one stretch. A person reads what goes out and what comes back and confirms it. The right to do it is new and given by name only: a role with all permissions does not get it by itself.`;
}

/** The member itself, all of it from the role's own ID. */
export function slotExchangeMember(slotId: string, allow: boolean) {
  const choices = slotExchangeChoices.parse({
    exchange: allow ? slotExchangeIds(slotId) : null,
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotExchangeRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotExchange(
  targets: readonly SlotExchangeTarget[],
  choice: z.infer<(typeof slotExchangeDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role tracks hand-over and return yet. Add one first.',
    );
  const allow = choice.action === 'allowExchange';
  if (allow && t.allowed)
    throw new Error(SLOT_EXCHANGE_SENTENCES.present(t.role));
  if (!allow && !t.allowed)
    throw new Error(SLOT_EXCHANGE_SENTENCES.absent(t.role));
  if (allow && t.problem) throw new Error(t.problem);
  return slotExchangeMember(t.slotId, allow);
}

/** Writes or removes one role's exchange. Returns the plain sentence of a
 * refusal, with the ID it is about. */
export function applySlotExchange(
  authored: Row,
  slotId: string,
  choices: SlotExchangeChoices,
  name: string,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string, subject = slotId) => ({
    sentence,
    subject,
  });
  const start = handOvers(authored).find(
    (op) => bookingOf(op)!.slotId === slotId,
  );
  if (!start) return refuse(SLOT_EXCHANGE_SENTENCES.notTracked(name));
  const b = bookingOf(start)!;
  const owner = String(b.ownerEntity);
  const page = ownerPage(authored, owner);
  const held = exchangeOf(authored, slotId);
  const ids = slotExchangeIds(slotId);
  if (!choices.exchange) {
    if (!held) return refuse(SLOT_EXCHANGE_SENTENCES.absent(name));
    held.lifecycle = 'retired';
    // Its stock goes too: only active operations are unlinked afterwards, and
    // one left here would stop the role from ever leaving stock.
    delete bookingOf(held)!.stock;
    const composition = page?.composition as Row | undefined;
    if (composition)
      composition.actions = actionsOf(page).filter(
        (a) => a.actionId !== ids.taskId,
      );
    return null;
  }
  if (canonicalize(choices.exchange) !== canonicalize(ids))
    return refuse(
      SLOT_EXCHANGE_SENTENCES.notTracked(name),
      choices.exchange.operationId,
    );
  if (held) return refuse(SLOT_EXCHANGE_SENTENCES.present(name));
  const problem = roleProblem(authored, start);
  if (problem) return refuse(problem);
  const operations = authored.operations as Row[];
  const permissions = authored.permissions as Row[];
  const resource = String(b.resourceEntity);
  const label = labelOf(authored, resource);
  // Allowed again after it was removed: the same IDs come back.
  const retired = operations.findIndex(
    (op) => op.operationId === ids.operationId,
  );
  if (retired >= 0) {
    if (bookingOf(operations[retired]!)?.operation !== 'swap')
      return refuse(SLOT_EXCHANGE_SENTENCES.taken(ids.operationId));
    operations.splice(retired, 1);
  } else if (permissions.some((p) => p.permissionId === ids.permissionId))
    return refuse(SLOT_EXCHANGE_SENTENCES.taken(ids.permissionId));
  else
    permissions.push({
      kind: 'permissionDefinition',
      schemaVersion: 'v6',
      permissionId: ids.permissionId,
      action: 'transition',
      label: `Exchange ${name} on a ${labelOf(authored, owner)}`,
      resource: ref('entityReference', owner),
      byNameOnly: true,
    });
  operations.push({
    ...structuredClone(start),
    operationId: ids.operationId,
    label: 'Exchange ' + name,
    permission: ref('permissionReference', ids.permissionId),
    booking: { ...structuredClone(b), operation: 'swap' },
  });
  const composition = recordComposition(authored, page!, owner);
  const actions = composition.actions as Row[];
  const list = linkTarget(authored, resource)!;
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  const booked = (field: string) => ({ source: 'booking', slotId, field });
  const condition = (compare: string | null) => ({
    value: booked('state'),
    operator: 'notEquals',
    compare,
  });
  const input = (inputId: string) => ({ source: 'input', inputId });
  const [other, note] = [
    at('input', 'exchange_other'),
    at('input', 'exchange_reason'),
  ];
  actions.push({
    actionId: ids.taskId,
    label: 'Exchange ' + name,
    description: `Change the ${label} booked for this ${labelOf(authored, owner)} for another one. The booking goes on.`,
    conditions: [condition(null), condition('group')],
    inputs: [
      {
        inputId: other,
        label: 'Which other ' + label,
        orderKey: 1,
        type: 'reference',
        required: true,
        query: ref('queryReference', list.queryId),
        labelField: ref('fieldReference', list.fieldId),
      },
      {
        inputId: note,
        label: 'Note',
        orderKey: 2,
        type: 'text',
        required: false,
        presentation: { kind: 'multiline' },
      },
    ],
    steps: [
      {
        stepId: at('step', 'exchange'),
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
          { path: ['arguments', 'bookingId'], value: booked('bookingId') },
          { path: ['arguments', 'bookingRevision'], value: booked('revision') },
          { path: ['arguments', 'replacementResourceId'], value: input(other) },
          { path: ['arguments', 'reason'], value: input(note) },
        ],
      },
    ],
    orderKey: nextOrder(actions as never),
  });
  return null;
}
