import { asHandedOver } from './booking-slot-late.js';
import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import {
  ExchangeAsks,
  exchangeAsksOf,
  sameLinksOf,
  typedDaysOf,
  typedTextsOf,
  undoActionsOf,
  type ExchangeRecord,
} from '../../canonical-model/src/exchange-asks.js';

import { linkTarget, recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';
import { openedRecordTargets, type OpenedRecordFill } from './opened-record.js';
import { relationLabels } from './relation-labels.js';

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
 *
 * EXCHANGE-ASKS-1: `asks` is what the company wants to know of each exchange:
 * only one of the same kind, a reason, and the record it is written down as.
 * Allowed again with other choices, these replace the ones before.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotExchangeChoices = z.strictObject({
  exchange: z
    .strictObject({
      operationId: id,
      permissionId: id,
      taskId: id,
      asks: ExchangeAsks.optional(),
    })
    .nullable(),
});
export type SlotExchangeChoices = z.infer<typeof slotExchangeChoices>;
export const slotExchangeDraft = [
  z.strictObject({
    action: z.literal('allowExchange'),
    slotId: z.string().max(200),
    /** EXCHANGE-ASKS-1: a listed link, the same on both. */
    sameLink: id.optional(),
    /** A reason must be typed. */
    askReason: z.boolean().optional(),
    writeDown: z
      .strictObject({
        /** A listed record type, its link to the record that books, */
        record: id,
        link: id,
        /** to the one that comes back, and to the one that goes out. */
        cameBack: id,
        wentOut: id.optional(),
        copies: z
          .array(z.strictObject({ to: id, from: id }))
          .max(24)
          .optional(),
        day: id.optional(),
        reason: id.optional(),
        /** The listed action that calls it off when it is undone. */
        undo: id.optional(),
      })
      .optional(),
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
  present: (role: string) =>
    `“${role}” can already be exchanged, and asks exactly this.`,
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
  /** EXCHANGE-ASKS-1: what it asks today, and that in words. */
  readonly asks?: ExchangeAsks;
  readonly asked?: readonly string[];
  /** The links that can tell one kind of what is booked from another. */
  readonly sameLinks?: readonly Named[];
  /** The record types an exchange can be written down as. */
  readonly records?: readonly ExchangeRecordOffer[];
}
interface Named {
  readonly id: string;
  readonly label: string;
}
export interface ExchangeRecordOffer extends Named {
  readonly links: readonly Named[];
  readonly bookedLinks: readonly Named[];
  readonly header: readonly OpenedRecordFill[];
  readonly days: readonly Named[];
  readonly texts: readonly Named[];
  readonly undos: readonly Named[];
}

/** The record types an exchange of this role can be written down as. */
function recordOffers(source: unknown, start: Row): ExchangeRecordOffer[] {
  // Only a normalized design names the field of each stage, which nothing may
  // fill; what is drafted on an authored one lists no record types.
  if (!rows(source, 'stateMachines').every((machine) => machine.stateField))
    return [];
  const step: Row = {
    ...start,
    booking: { ...bookingOf(start), operation: 'swap' },
  };
  delete step.opens;
  return openedRecordTargets(source, [step])
    .filter((one) => one.bookedLinks.length > 0)
    .map((one) => ({
      ...one.opens,
      links: one.links,
      bookedLinks: one.bookedLinks,
      header: one.header,
      days: typedDaysOf(source, one.opens.id),
      texts: typedTextsOf(source, one.opens.id),
      undos: undoActionsOf(source, one.opens.id).map((action) => ({
        id: action.operationId,
        label: action.label,
      })),
    }));
}

/** What an exchange asks, in the words the form and the approver read. */
export function exchangeAsksSentences(
  source: unknown,
  asks: ExchangeAsks,
  of: { readonly ownerLabel: string; readonly resourceLabel: string },
): string[] {
  const linkLabel = relationLabels(source);
  const { sameRelationId, reason, record } = asks;
  const label = record && labelOf(source, record.entityId);
  const name = (partId: string) =>
    String(
      rows(source, 'fields').find((f) => f.fieldId === partId)?.label ??
        rows(source, 'operations').find((o) => o.operationId === partId)
          ?.label ??
        linkLabel(partId),
    );
  return [
    ...(sameRelationId
      ? [
          `Only one with the same ${linkLabel(sameRelationId)} can take its place; one where that is empty cannot.`,
        ]
      : []),
    ...(reason
      ? [
          'A reason must be typed. It stays in the history and stands on the page.',
        ]
      : []),
    ...(record
      ? [
          `Each exchange after the hand-over is written down as one ${label!} record, in the same confirmation, linked to the ${of.ownerLabel} and to the ${of.resourceLabel} that came back${record.outRelationId ? ', and to the one that went out' : ''}${record.dayFieldId ? `, with its day as ${name(record.dayFieldId)}` : ''}${record.reasonFieldId ? `${record.dayFieldId ? ' and' : ', with'} the reason as ${name(record.reasonFieldId)}` : ''}.${record.header ? ` Copied onto it: ${record.header.map((pair) => name(pair.from)).join(', ')}.` : ''} If it cannot be written whole, the exchange is refused and nothing changes. The person needs their own permission to add one.`,
          ...(record.undoOperationId
            ? [
                `When the next exchange puts the first one back in its place, and that ${label!} is in a stage from which “${name(record.undoOperationId)}” can be pressed, it is pressed, and no second ${label!} is written. In any other stage the exchange was carried out, and a new one is written.`,
              ]
            : []),
        ]
      : []),
  ];
}

function asked(source: unknown, start: Row) {
  const b = bookingOf(start)!;
  const resource = String(b.resourceEntity);
  const asks = exchangeAsksOf(exchangeOf(source, String(b.slotId)));
  const linkLabel = relationLabels(source);
  const sameLinks = sameLinksOf(source, resource).map((relationId) => ({
    id: relationId,
    label: linkLabel(relationId),
  }));
  const records = recordOffers(source, start);
  return {
    ...(asks && {
      asks,
      asked: exchangeAsksSentences(source, asks, {
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, resource),
      }),
    }),
    ...(sameLinks.length ? { sameLinks } : {}),
    ...(records.length ? { records } : {}),
  };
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
        ...asked(source, start),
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
  readonly asked?: readonly string[];
}): string {
  return [
    `A person can exchange the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} for another ${t.resourceLabel} that is free for the rest of the booking. Before the hand-over the booking takes the other one. After it, the first one's use ends and the other's begins at the same moment, in the same booking${t.movesStock ? '; in stock the first one goes back to where it left from and the other goes to its out place, both or neither' : ''}. The hours, the price and the ${t.ownerLabel} itself do not change, and time billed by the booking goes on as one stretch. A person reads what goes out and what comes back and confirms it. The right to do it is new and given by name only: a role with all permissions does not get it by itself.`,
    ...(t.asked ?? []),
  ].join(' ');
}

/** What an exchange that is there asks from now on. */
export const slotExchangeAsksSentence = (
  t: Pick<
    SlotExchangeTarget,
    'role' | 'ownerLabel' | 'resourceLabel' | 'asked'
  >,
): string =>
  `From now on the exchange of the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel} asks ${t.asked ? `this. ${t.asked.join(' ')}` : 'neither for the same kind nor for a reason, and is not written down as a record of its own.'}`;

/** The member itself, all of it from the role's own ID. */
export function slotExchangeMember(
  slotId: string,
  allow: boolean,
  asks?: ExchangeAsks,
) {
  const choices = slotExchangeChoices.parse({
    exchange: allow
      ? { ...slotExchangeIds(slotId), ...(asks ? { asks } : {}) }
      : null,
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
  if (choice.action === 'stopExchange') {
    if (!t.allowed) throw new Error(SLOT_EXCHANGE_SENTENCES.absent(t.role));
    return slotExchangeMember(t.slotId, false);
  }
  const asks = draftAsks(t, choice);
  if (t.allowed && canonicalize(asks ?? {}) === canonicalize(t.asks ?? {}))
    throw new Error(SLOT_EXCHANGE_SENTENCES.present(t.role));
  if (t.problem) throw new Error(t.problem);
  return slotExchangeMember(t.slotId, true, asks);
}

/** EXCHANGE-ASKS-1: the listed choices as they are stored; undefined for none. */
function draftAsks(
  t: SlotExchangeTarget,
  choice: Extract<
    z.infer<(typeof slotExchangeDraft)[number]>,
    { action: 'allowExchange' }
  >,
): ExchangeAsks | undefined {
  const listed = (
    offers: readonly Named[] | undefined,
    wanted: string,
    sentence: string,
  ) => {
    if (!offers?.some((one) => one.id === wanted)) throw new Error(sentence);
    return wanted;
  };
  const { sameLink, askReason, writeDown } = choice;
  let record: ExchangeRecord | undefined;
  if (writeDown) {
    const offer = t.records?.find((one) => one.id === writeDown.record);
    if (!offer)
      throw new Error(
        `Choose a listed record type for the exchange: one that links to the ${t.ownerLabel} and to the ${t.resourceLabel}.`,
      );
    const { wentOut, day, reason, undo } = writeDown;
    const own = new Set(
      [writeDown.link, writeDown.cameBack, wentOut, day, reason].filter(
        (one) => one !== undefined,
      ),
    );
    const copies = (writeDown.copies ?? []).filter(({ to }) => !own.has(to));
    for (const pair of copies)
      if (
        !offer.header.some(
          (fill) =>
            fill.id === pair.to && fill.from.some((f) => f.id === pair.from),
        )
      )
        throw new Error('Copy only from a listed field into a listed field.');
    const missing = offer.header.find(
      (fill) =>
        fill.required &&
        !own.has(fill.id) &&
        !copies.some((pair) => pair.to === fill.id),
    );
    if (missing)
      throw new Error(
        `Choose what is copied into ${missing.label}: it is required on ${offer.label}.`,
      );
    const booked = `Choose a listed link of ${offer.label} to the ${t.resourceLabel}.`;
    record = {
      entityId: offer.id,
      ownerRelationId: listed(
        offer.links,
        writeDown.link,
        `Choose the link of ${offer.label} to the ${t.ownerLabel}.`,
      ),
      backRelationId: listed(offer.bookedLinks, writeDown.cameBack, booked),
      ...(wentOut && {
        outRelationId: listed(offer.bookedLinks, wentOut, booked),
      }),
      ...(copies.length ? { header: copies } : {}),
      ...(day && {
        dayFieldId: listed(
          offer.days,
          day,
          `Choose a listed date of ${offer.label}.`,
        ),
      }),
      ...(reason && {
        reasonFieldId: listed(
          offer.texts,
          reason,
          `Choose a listed text of ${offer.label}.`,
        ),
      }),
      ...(undo && {
        undoOperationId: listed(
          offer.undos,
          undo,
          `Choose a listed action that calls the ${offer.label} off.`,
        ),
      }),
    };
  }
  const asks: ExchangeAsks = {
    ...(sameLink && {
      sameRelationId: listed(
        t.sameLinks,
        sameLink,
        `Choose a listed link of the ${t.resourceLabel}.`,
      ),
    }),
    ...(askReason ? { reason: true as const } : {}),
    ...(record ? { record } : {}),
  };
  return Object.keys(asks).length ? asks : undefined;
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
  const { asks, ...given } = choices.exchange;
  if (canonicalize(given) !== canonicalize(ids))
    return refuse(
      SLOT_EXCHANGE_SENTENCES.notTracked(name),
      choices.exchange.operationId,
    );
  const noteId = slotId.replace(':slot.', ':input.') + '_exchange_reason';
  const note = asks?.reason
    ? { label: 'Reason', required: true }
    : { label: 'Note', required: false };
  if (held) {
    const booking = bookingOf(held)!;
    if (canonicalize(asks ?? {}) === canonicalize(booking.asks ?? {}))
      return refuse(SLOT_EXCHANGE_SENTENCES.present(name));
    // EXCHANGE-ASKS-1: other choices for one that is there; the step, its
    // right and its button stay.
    if (asks) booking.asks = structuredClone(asks);
    else delete booking.asks;
    const task = actionsOf(page).find((a) => a.actionId === ids.taskId);
    const typed = rows(task, 'inputs').find((one) => one.inputId === noteId);
    if (typed) Object.assign(typed, note);
    return null;
  }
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
    booking: {
      ...asHandedOver(b),
      operation: 'swap',
      ...(asks ? { asks: structuredClone(asks) } : {}),
    },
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
  const other = at('input', 'exchange_other');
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
        inputId: noteId,
        ...note,
        orderKey: 2,
        type: 'text',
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
          { path: ['arguments', 'reason'], value: input(noteId) },
        ],
      },
    ],
    orderKey: nextOrder(actions as never),
  });
  return null;
}
