import { createHash } from 'node:crypto';
import {
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_CAPABILITY,
  canonicalize,
  CanonicalIdSchema,
} from '@north-star/canonical-model';
import { z } from 'zod';

import { isLineEntity, linkTarget, recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';
import { bookingClassTargets } from './booking-class.js';
import { slotDatesTaskId } from './booking-slot-dates.js';
import {
  actionsOf,
  active,
  bookingOf,
  labelOf,
  ownerPage,
  rows,
  taskOf,
  type Row,
} from './booking-slot-pause.js';

/**
 * KIND-COUNT-1: a role that books one thing by its name may also ask for some
 * of a kind ("one of these, which one is chosen at the hand-over"). The things
 * of a kind are its members; those booked by name and those asked for by kind
 * share one count (the booking engine's class). Whoever hands over picks one:
 * from then on it is booked by name in the role, and one less is asked for.
 *
 * Like a role's exchange it is a setting of an existing role
 * (`addBookingSlotTasks` with `byKind`), never part of the role's own
 * revision, so a role without it keeps its bytes. It makes no right to do
 * something: asking, confirming and picking run under the right of the role's
 * own Hold; who may edit the record of the kind says what belongs to it. How
 * many are free is read as for every bookable type, by a read of its own.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotKindChoices = z.strictObject({
  byKind: z
    .strictObject({
      kind: z.strictObject({
        entityId: id,
        queryId: id,
        readPermission: id,
        writePermission: id,
      }),
      short: z.enum(['stop', 'warn']),
      countsFrom: id.optional(),
    })
    .nullable(),
});
export type SlotKindChoices = z.infer<typeof slotKindChoices>;
export const slotKindDraft = [
  z.strictObject({
    action: z.literal('askByKind'),
    slotId: z.string().max(200),
    /** A listed record type whose records are the kinds. */
    kind: id,
    /** What happens when more are booked than there are. */
    short: z.enum(['stop', 'warn']),
    /** A listed date of the thing: it counts from that day. */
    countsFrom: id.optional(),
  }),
  z.strictObject({
    action: z.literal('stopByKind'),
    slotId: z.string().max(200),
  }),
] as const;

const ns = (value: string) => value.split(':')[0]!;
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
const ASK = ['hold', 'confirm', 'cancel', 'changeInterval'] as const;
const VERBS = [
  ...ASK,
  'chooseUnit',
  'changeCount',
  'addMember',
  'removeMember',
] as const;
type Verb = (typeof VERBS)[number];
const SUFFIX: Record<Verb, string> = {
  hold: 'kind_hold',
  confirm: 'kind_confirm',
  cancel: 'kind_cancel',
  changeInterval: 'kind_changeinterval',
  changeCount: 'kind_changecount',
  chooseUnit: 'kind_choose',
  addMember: 'kind_add',
  removeMember: 'kind_remove',
};

/** Every ID of the setting follows from the role's own. */
export function slotKindIds(slotId: string) {
  const at = (kind: string, rest: string) =>
    slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
  return {
    slotId: slotId + '_kind',
    memberSlotId: slotId + '_kind_members',
    operations: Object.fromEntries(
      VERBS.map((verb) => [verb, at('operation', SUFFIX[verb])]),
    ) as Record<Verb, string>,
  };
}
const hash = (value: unknown) =>
  createHash('sha256').update(canonicalize(value)).digest('hex');
export const slotKindRevision = (slotId: string, c: SlotKindChoices) =>
  `${ns(slotId)}:revision.bk_${hash(['booking.slotKind/v1', slotId, c])}`;

/** The roles that book one thing by its name, by their Hold. */
const holds = (source: unknown) =>
  rows(source, 'operations').filter((op) => {
    const b = bookingOf(op);
    return (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      b.kind === 'unit' &&
      b.overbook === undefined
    );
  });
const roleOf = (hold: Row) => String(hold.label ?? '').replace(/^Hold /u, '');
const chooseOf = (source: unknown, slotId: string) =>
  rows(source, 'operations').find(
    (op) =>
      active(op) &&
      op.operationId === slotKindIds(slotId).operations.chooseUnit,
  );
/** Whether something new can be asked for by kind in this role. */
const asks = (source: unknown, slotId: string) => {
  const pick = chooseOf(source, slotId);
  return pick !== undefined && bookingOf(pick)!.ended === undefined;
};
/** Every pick, of any role, from the kinds of one record type. */
const choosersOf = (source: unknown, kindEntity: unknown) =>
  rows(source, 'operations').filter(
    (op) =>
      active(op) &&
      bookingOf(op)?.operation === 'chooseUnit' &&
      bookingOf(op)!.resourceEntity === kindEntity,
  );
const targetId = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');

interface Named {
  readonly id: string;
  readonly label: string;
}
export interface SlotKindTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly resourceLabel: string;
  /** The record types whose records can be the kinds, each with the read and
   * the right to edit it that the setting uses. */
  readonly kinds: readonly (Named & {
    readonly queryId: string;
    readonly readPermission: string;
    readonly writePermission: string;
  })[];
  /** The dates of the thing from which it can count. */
  readonly days: readonly Named[];
  /** What is chosen today. */
  readonly byKind?: {
    readonly kind: string;
    readonly kindLabel: string;
    readonly short: 'stop' | 'warn';
    readonly countsFrom?: string;
  };
  readonly problem?: string;
}

export const SLOT_KIND_SENTENCES = Object.freeze({
  notNamed: (role: string) =>
    `“${role}” books nothing by its name, so nothing can be asked for by kind there.`,
  noPage: (owner: string) =>
    `The ${owner} page is built in, so it gets no booking buttons.`,
  noBookings: (role: string) =>
    `“${role}” has no booking buttons on its page yet. Add those first.`,
  noKinds: (resource: string) =>
    `There is no record type yet whose records could be the kinds of ${resource}. Add one with a name first, such as “${resource} kinds”.`,
  noList: (resource: string) =>
    `${resource} has no list to choose from; it needs a list and a name field.`,
  pageFull: (owner: string) =>
    `The ${owner} page has no room for more actions.`,
  notListed: 'Choose a listed record type for the kinds.',
  notDay: (resource: string) =>
    `Choose a listed date of ${resource}, one without a time.`,
  otherKinds: (resource: string, kind: string) =>
    `${resource} is counted by ${kind} already. A thing belongs to one kind, so choose ${kind} here too.`,
  inGroup: (kind: string) =>
    `${kind} is reserved by quantity already, in another way. Choose another record type for the kinds.`,
  present: (role: string) =>
    `“${role}” can be asked for by kind already, with exactly these choices.`,
  absent: (role: string) =>
    `“${role}” cannot be asked for by kind today, so there is nothing to remove.`,
  taken: (taken: string) => `${taken} already exists.`,
});

/** The kinds this thing is counted by today, for any role; or undefined. */
const kindsOf = (source: unknown, resource: string) =>
  rows(source, 'operations')
    .filter(active)
    .map(bookingOf)
    .find(
      (b) =>
        b?.bindingVersion === 'booking.class/v1' && b.memberEntity === resource,
    )?.resourceEntity as string | undefined;
/** A type that is booked itself, or reserved without a pick by name. */
const otherwiseBooked = (source: unknown, entity: string) =>
  rows(source, 'operations').some((op) => {
    const b = bookingOf(op);
    return (
      active(op) &&
      b?.resourceEntity === entity &&
      !(b.kind === 'class' && /_kind(?:_members)?$/u.test(String(b.slotId)))
    );
  });

function kindOffers(source: unknown, hold: Row) {
  const b = bookingOf(hold)!;
  const held = kindsOf(source, String(b.resourceEntity));
  return bookingClassTargets(source as never).filter(
    (offer) =>
      offer.entityId !== b.ownerEntity &&
      offer.entityId !== b.resourceEntity &&
      offer.writes.length > 0 &&
      (held === undefined || held === offer.entityId) &&
      !otherwiseBooked(source, offer.entityId) &&
      ownerPage(source, offer.entityId) !== undefined &&
      linkTarget(source as Row, offer.entityId) !== null,
  );
}
const dayOffers = (source: unknown, resource: string): Named[] =>
  rows(source, 'fields')
    .filter(
      (f) =>
        active(f) &&
        targetId(f.entity) === resource &&
        (f.fieldType as Row | undefined)?.kind === 'dateFieldType',
    )
    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));

function roleProblem(source: unknown, hold: Row): string | null {
  const b = bookingOf(hold)!;
  const owner = labelOf(source, String(b.ownerEntity));
  const resource = String(b.resourceEntity);
  const page = ownerPage(source, String(b.ownerEntity));
  if (!page) return SLOT_KIND_SENTENCES.noPage(owner);
  if (
    !actionsOf(page).some(
      (a) => a.actionId === taskOf(String(hold.operationId)),
    )
  )
    return SLOT_KIND_SENTENCES.noBookings(roleOf(hold));
  if (!linkTarget(source as Row, resource))
    return SLOT_KIND_SENTENCES.noList(labelOf(source, resource));
  if (!kindOffers(source, hold).length)
    return SLOT_KIND_SENTENCES.noKinds(labelOf(source, resource));
  if (
    !chooseOf(source, String(b.slotId)) &&
    actionsOf(page).length +
      (isLineEntity(source as Row, String(b.ownerEntity)) ? 5 : 4) >
      RECORD_ACTION_DISPLAY_LIMIT
  )
    return SLOT_KIND_SENTENCES.pageFull(owner);
  return null;
}

/** The catalog the Customize form and the AI drafter share. */
export function slotKindTargets(source: unknown): SlotKindTarget[] {
  return holds(source)
    .map((hold): SlotKindTarget => {
      const b = bookingOf(hold)!;
      const slotId = String(b.slotId);
      const resource = String(b.resourceEntity);
      const now = asks(source, slotId)
        ? bookingOf(chooseOf(source, slotId) ?? {})
        : undefined;
      const problem = roleProblem(source, hold);
      return {
        slotId,
        role: roleOf(hold),
        ownerLabel: labelOf(source, String(b.ownerEntity)),
        resourceLabel: labelOf(source, resource),
        kinds: kindOffers(source, hold).map((o) => ({
          id: o.entityId,
          label: o.label,
          ...o.reads[0]!,
          writePermission: o.writes[0]!,
        })),
        days: dayOffers(source, resource),
        ...(now && {
          byKind: {
            kind: String(now.resourceEntity),
            kindLabel: labelOf(source, String(now.resourceEntity)),
            short: now.short === 'warn' ? 'warn' : 'stop',
            ...(now.countsFrom !== undefined && {
              countsFrom: String(now.countsFrom),
            }),
          },
        }),
        ...(problem && { problem }),
      };
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** What the owner turns on, in full: the form and the approver read the same. */
export function slotKindSentence(t: SlotKindTarget): string {
  const { byKind } = t;
  if (!byKind)
    return `For “${t.role}”, a ${t.ownerLabel} can also ask for some of a kind of ${t.resourceLabel}, and which one is chosen at the hand-over. The page says how many are free; those booked by name and those asked for by kind are counted together.`;
  const day = t.days.find((d) => d.id === byKind.countsFrom)?.label;
  return [
    `For “${t.role}”, a ${t.ownerLabel} can also ask for some of a kind of ${t.resourceLabel}, by ${byKind.kindLabel}, without saying which ones. Free are those that belong to the kind and may be booked, less those booked by name, less those asked for by kind and not picked yet.`,
    byKind.short === 'stop'
      ? 'A booking that no longer fits is refused, by kind and by name.'
      : 'A booking that no longer fits is made all the same: the page says before the yes how many are free, and afterwards which bookings are short. More can then be promised than there is.',
    day
      ? `One with a ${day} still to come counts only from that day; one without a ${day} counts today.`
      : '',
    `Whoever may book picks one of them: from then on it is booked by its name, for the same hours, and one less is asked for. When one is lost, sold or down, nothing is cancelled; the bookings that are short are named. Whoever may edit a ${byKind.kindLabel} says which ${t.resourceLabel} belong to it, one at a time: forty of them are added with forty presses. One that belongs to none is not counted; how many those are stands on the list of ${byKind.kindLabel}. The stages in which “${t.role}” may be booked, giving it back on leaving them, what must match and where its hours come from hold for the asking too, also when they change later. “See ${byKind.kindLabel} availability” is a new right, given by name only: until you give it to a role, nobody sees how many are free.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** What the approver reads of a change, from the two designs. */
export function slotKindChangeSentences(from: unknown, to: unknown): string[] {
  const read = (source: unknown) =>
    new Map(
      slotKindTargets(source)
        .filter((t) => t.byKind)
        .map((t) => [t.slotId, t] as const),
    );
  const before = read(from);
  const after = read(to);
  return [
    ...[...after].flatMap(([slotId, t]) =>
      canonicalize(before.get(slotId)?.byKind ?? null) ===
      canonicalize(t.byKind ?? null)
        ? []
        : [slotKindSentence(t)],
    ),
    ...[...before]
      .filter(([slotId]) => !after.has(slotId))
      .map(
        ([, t]) =>
          `“${t.role}” on a ${t.ownerLabel} can no longer be asked for by kind. What was asked for already stays, is counted, and can still be picked, changed or cancelled.`,
      ),
  ];
}

export function slotKindMember(
  slotId: string,
  byKind: SlotKindChoices['byKind'],
) {
  const choices = slotKindChoices.parse({ byKind });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotKindRevision(slotId, choices),
    choices,
  };
}

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotKind(
  targets: readonly SlotKindTarget[],
  choice: z.infer<(typeof slotKindDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t)
    throw new Error(
      targets.length
        ? `Choose a listed booking role: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
        : 'No booking role books anything by its name yet. Add one first.',
    );
  if (choice.action === 'stopByKind') {
    if (!t.byKind) throw new Error(SLOT_KIND_SENTENCES.absent(t.role));
    return slotKindMember(t.slotId, null);
  }
  if (t.problem) throw new Error(t.problem);
  const offer = t.kinds.find((o) => o.id === choice.kind);
  if (!offer) throw new Error(SLOT_KIND_SENTENCES.notListed);
  if (choice.countsFrom && !t.days.some((d) => d.id === choice.countsFrom))
    throw new Error(SLOT_KIND_SENTENCES.notDay(t.resourceLabel));
  if (
    t.byKind?.kind === choice.kind &&
    t.byKind.short === choice.short &&
    t.byKind.countsFrom === choice.countsFrom
  )
    throw new Error(SLOT_KIND_SENTENCES.present(t.role));
  return slotKindMember(t.slotId, {
    kind: {
      entityId: offer.id,
      queryId: offer.queryId,
      readPermission: offer.readPermission,
      writePermission: offer.writePermission,
    },
    short: choice.short,
    ...(choice.countsFrom && { countsFrom: choice.countsFrom }),
  });
}

type Problem = { readonly sentence: string; readonly subject: string };

/** Writes, changes or removes one role's asking by kind. */
export function applySlotKind(
  authored: Row,
  slotId: string,
  choices: SlotKindChoices,
  name: string,
): Problem | null {
  const refuse = (sentence: string, subject = slotId): Problem => ({
    sentence,
    subject,
  });
  const hold = holds(authored).find((op) => bookingOf(op)!.slotId === slotId);
  if (!hold) return refuse(SLOT_KIND_SENTENCES.notNamed(name));
  const b = bookingOf(hold)!;
  const owner = String(b.ownerEntity);
  const resource = String(b.resourceEntity);
  const page = ownerPage(authored, owner);
  const held = asks(authored, slotId) && chooseOf(authored, slotId);
  if (!choices.byKind) {
    if (!held) return refuse(SLOT_KIND_SENTENCES.absent(name));
    return stopAsking(authored, slotId, page);
  }
  const { kind, short, countsFrom } = choices.byKind;
  const counted = kindsOf(authored, resource);
  if (counted !== undefined && counted !== kind.entityId)
    return refuse(
      SLOT_KIND_SENTENCES.otherKinds(
        labelOf(authored, resource),
        labelOf(authored, counted),
      ),
      counted,
    );
  if (otherwiseBooked(authored, kind.entityId))
    return refuse(
      SLOT_KIND_SENTENCES.inGroup(labelOf(authored, kind.entityId)),
      kind.entityId,
    );
  const problem = roleProblem(authored, hold);
  if (problem) return refuse(problem);
  const offer = kindOffers(authored, hold).find(
    (o) => o.entityId === kind.entityId,
  );
  if (
    !offer?.reads.some(
      (r) =>
        r.queryId === kind.queryId && r.readPermission === kind.readPermission,
    ) ||
    !offer.writes.includes(kind.writePermission)
  )
    return refuse(SLOT_KIND_SENTENCES.notListed, kind.entityId);
  if (
    countsFrom &&
    !dayOffers(authored, resource).some((d) => d.id === countsFrom)
  )
    return refuse(
      SLOT_KIND_SENTENCES.notDay(labelOf(authored, resource)),
      countsFrom,
    );
  const counting = (booking: Row) => {
    delete booking.short;
    delete booking.countsFrom;
    if (short === 'warn') booking.short = 'warn';
    if (countsFrom) booking.countsFrom = countsFrom;
  };
  if (held && bookingOf(held)!.resourceEntity === kind.entityId) {
    const now = slotKindTargets(authored).find((t) => t.slotId === slotId);
    if (now?.byKind?.short === short && now.byKind.countsFrom === countsFrom)
      return refuse(SLOT_KIND_SENTENCES.present(name));
  } else {
    const written = writeKind(authored, slotId, hold, kind);
    if (written) return refuse(written.sentence, written.subject);
  }
  // One answer for each kind, whichever role asks.
  for (const op of choosersOf(authored, kind.entityId))
    counting(bookingOf(op)!);
  return null;
}

/** Nothing new is asked for and nothing joins the kind. What was asked for is
 * still picked, changed or cancelled, and counted as before; its Hold stays,
 * without a button, because its stages, giving back and dates hang on it. */
function stopAsking(
  authored: Row,
  slotId: string,
  page: Row | undefined,
): Problem | null {
  const { operations } = slotKindIds(slotId);
  const pick = bookingOf(chooseOf(authored, slotId)!)!;
  pick.ended = true;
  for (const op of rows(authored, 'operations'))
    if (op.operationId === operations.addMember) op.lifecycle = 'retired';
  const kindPage = ownerPage(authored, String(pick.resourceEntity))
    ?.composition as Row | undefined;
  if (kindPage)
    kindPage.actions = rows(kindPage, 'actions').filter(
      (a) => a.actionId !== taskOf(operations.addMember),
    );
  const ask = actionsOf(page).find(
    (a) => a.actionId === taskOf(operations.hold),
  );
  // Never both: the button is not offered any more.
  if (ask)
    ask.conditions = [
      ...rows(ask, 'conditions'),
      ...rows(ask, 'conditions').map((c) => ({
        ...structuredClone(c),
        operator: 'notEquals',
      })),
    ];
  return null;
}

const same = (a: unknown, b: unknown) =>
  canonicalize(a ?? null) === canonicalize(b ?? null);
/**
 * The asking follows the role that books by name, whatever changes there: the
 * stages it may be used in, giving back on leaving them, what must match, the
 * two dates its hours come from, and Change dates. Run after every change of a
 * design, so neither form nor assistant can leave the two apart; the compiler
 * refuses a release in which they are (`kindRulesDiffer`).
 */
export function settleKindRules(authored: Row): void {
  const operations = rows(authored, 'operations');
  for (const pick of operations) {
    const names = active(pick)
      ? ((bookingOf(pick)?.names ?? null) as { slotId: string } | null)
      : null;
    if (!names) continue;
    const { slotId } = names;
    const ids = slotKindIds(slotId);
    const find = (id: string) =>
      operations.find((op) => active(op) && op.operationId === id);
    const byName = (verb: string) =>
      operations.find((op) => {
        const b = bookingOf(op);
        return (
          active(op) &&
          b?.bindingVersion === 'booking.commitment/v1' &&
          b.slotId === slotId &&
          b.operation === verb &&
          b.overbook === undefined
        );
      });
    const hold = byName('hold');
    if (!hold) continue;
    for (const [verb, from] of [
      ['hold', hold],
      ['confirm', byName('confirm') ?? hold],
      ['changeInterval', byName('changeInterval') ?? hold],
      ['changeCount', byName('changeInterval') ?? hold],
    ] as const) {
      const op = find(ids.operations[verb]);
      if (!op || same(op.precondition, from.precondition)) continue;
      if (from.precondition === undefined) delete op.precondition;
      else op.precondition = structuredClone(from.precondition);
    }
    const asking = find(ids.operations.hold);
    if (asking)
      for (const key of ['releaseOutsideStates', 'resourceEligibility']) {
        const rule = bookingOf(hold)![key];
        if (same(bookingOf(asking)![key], rule)) continue;
        if (rule === undefined) delete bookingOf(asking)![key];
        else bookingOf(asking)![key] = structuredClone(rule);
      }
    settleKindPage(authored, slotId, hold);
  }
}

/** The hours of the asking, and its Change dates, as the role has them. */
function settleKindPage(authored: Row, slotId: string, hold: Row) {
  const page = ownerPage(authored, String(bookingOf(hold)!.ownerEntity));
  const composition = page?.composition as Row | undefined;
  if (!composition) return;
  const ids = slotKindIds(slotId);
  const actions = actionsOf(page);
  const interval = (actionId: string) =>
    rows(
      actions.find((a) => a.actionId === actionId),
      'inputs',
    ).find((i) => i.type === 'interval');
  const [own, asked] = [
    interval(taskOf(String(hold.operationId))),
    interval(taskOf(ids.operations.hold)),
  ];
  if (own && asked)
    for (const key of ['periodFrom', 'required']) {
      if (same(own[key], asked[key])) continue;
      if (own[key] === undefined) delete asked[key];
      else asked[key] = structuredClone(own[key]);
    }
  const changes = actions.find((a) => a.actionId === slotDatesTaskId(slotId));
  const mine = slotDatesTaskId(ids.slotId);
  const now = actions.find((a) => a.actionId === mine);
  if (!changes) {
    if (now) composition.actions = actions.filter((a) => a !== now);
    return;
  }
  if (!now && actions.length >= RECORD_ACTION_DISPLAY_LIMIT) return;
  const local = slotId.split(':slot.')[1]!;
  const copy = JSON.parse(
    JSON.stringify(changes)
      .replaceAll(`:slot.${local}"`, `:slot.${local}_kind"`)
      .replaceAll(`.${local}_change_dates`, `.${local}_kind_change_dates`)
      .replaceAll(
        /"([^"]+):operation\.[^"]+"/gu,
        `"${ids.operations.changeInterval}"`,
      ),
  ) as Row;
  copy.label = `${String(changes.label)} by kind`;
  copy.description = `Change from when until when some of a kind are asked for here.`;
  copy.orderKey = now?.orderKey ?? nextOrder(actions as never);
  if (now) {
    if (!same(now, copy)) actions[actions.indexOf(now)] = copy;
  } else (composition.actions as Row[]).push(copy);
}

/** How many of a kind are free: a read like that of every bookable type. */
function kindAvailability(
  authored: Row,
  kind: NonNullable<SlotKindChoices['byKind']>['kind'],
): Problem | null {
  const local = (kind.entityId.split(':')[1] ?? '')
    .split('.')
    .slice(1)
    .join('.');
  const at = (part: string) =>
    `${ns(kind.entityId)}:${part}.${local}_availability`;
  const queries = authored.queries as Row[];
  const permissions = authored.permissions as Row[];
  if (
    queries.some(
      (q) =>
        active(q) &&
        targetId(q.sourceEntity) === kind.entityId &&
        targetId((q.readModel as Row | undefined)?.capability) ===
          BOOKING_AVAILABILITY_CAPABILITY,
    )
  )
    return null;
  if (
    queries.some((q) => q.queryId === at('query')) ||
    permissions.some((p) => p.permissionId === at('permission'))
  )
    return {
      sentence: SLOT_KIND_SENTENCES.taken(at('query')),
      subject: at('query'),
    };
  const read = permissions.find((p) => p.permissionId === kind.readPermission)!;
  const detail = queries.find((q) => q.queryId === kind.queryId)!;
  permissions.push({
    ...structuredClone(read),
    permissionId: at('permission'),
    label: 'See ' + labelOf(authored, kind.entityId) + ' availability',
    // Nobody has it until the company gives it, by its name.
    byNameOnly: true,
  });
  queries.push({
    ...structuredClone(detail),
    tier: 'q2',
    queryId: at('query'),
    permission: ref('permissionReference', at('permission')),
    selections: rows(detail, 'selections').map((s, i) => ({
      ...structuredClone(s),
      selectionId: `${at('selection')}_${String(i)}`,
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
      binding: BOOKING_AVAILABILITY_BINDING,
      queries: { resource: ref('queryReference', kind.queryId) },
      resultFields: { availability: at('metric') },
    },
  });
  return null;
}

const fromRecord = [
  { path: ['recordId'], value: { source: 'record', field: 'recordId' } },
  {
    path: ['expectedRevision'],
    value: { source: 'record', field: 'revision' },
  },
];
const argument = (name: string, value: Row) => ({
  path: ['arguments', name],
  value,
});

function writeKind(
  authored: Row,
  slotId: string,
  hold: Row,
  kind: NonNullable<SlotKindChoices['byKind']>['kind'],
): Problem | null {
  const b = bookingOf(hold)!;
  const ids = slotKindIds(slotId);
  const operations = authored.operations as Row[];
  const written = Object.values(ids.operations);
  // Asked for again after it was removed: the same IDs come back.
  authored.operations = operations.filter(
    (op) => !written.includes(String(op.operationId)),
  );
  const read = kindAvailability(authored, kind);
  if (read) return read;
  const revision = (of: unknown) =>
    `${ns(slotId)}:revision.bk_${hash(['booking.kind/v1', slotId, of])}`;
  const declarationRevision = revision([kind.entityId, b.resourceEntity]);
  const kindModule = rows(authored, 'entities').find(
    (e) => e.entityId === kind.entityId,
  )!.module;
  const role = roleOf(hold);
  const resource = labelOf(authored, String(b.resourceEntity));
  const kindLabel = labelOf(authored, kind.entityId);
  const LABEL: Record<Verb, string> = {
    hold: `Hold ${role} by kind`,
    confirm: `Confirm ${role} by kind`,
    cancel: `Cancel ${role} by kind`,
    changeInterval: `Change hours for ${role} by kind`,
    changeCount: `Change how many ${role} by kind`,
    chooseUnit: `Choose the ${role}`,
    addMember: `Add a ${resource}`,
    removeMember: `Take a ${resource} out`,
  };
  for (const verb of VERBS) {
    const member = verb === 'addMember' || verb === 'removeMember';
    const ask = (ASK as readonly string[]).includes(verb);
    const operation: Row = {
      ...structuredClone(hold),
      operationId: ids.operations[verb],
      label: LABEL[verb],
      confirmation: verb === 'hold' ? 'none' : 'humanRequired',
      ...(member && {
        module: kindModule,
        permission: ref('permissionReference', kind.writePermission),
        readBack: ref('queryReference', kind.queryId),
      }),
      booking: {
        bindingVersion: ask ? 'booking.commitment/v1' : 'booking.class/v1',
        operation: verb,
        slotId: member ? ids.memberSlotId : ids.slotId,
        slotRevision: revision([
          member ? ids.memberSlotId : ids.slotId,
          member ? kind.entityId : b.ownerEntity,
        ]),
        declarationRevision,
        ownerEntity: member ? kind.entityId : b.ownerEntity,
        resourceEntity: kind.entityId,
        ownerReadPermission: member
          ? kind.readPermission
          : b.ownerReadPermission,
        resourceReadPermission: kind.readPermission,
        kind: 'class',
        fulfilmentMode: 'scheduled',
        holdSeconds: b.holdSeconds,
        maxBackdateDays: 0,
        unit: b.unit,
        scale: 0,
        ...(!ask && {
          memberEntity: b.resourceEntity,
          memberReadPermission: b.resourceReadPermission,
        }),
        ...(verb === 'chooseUnit' && {
          names: { slotId, holdOperationId: hold.operationId },
        }),
      },
    };
    // The role's own rules follow in `settleKindRules`; a pick asks them itself.
    delete operation.precondition;
    if (hold.precondition !== undefined)
      operation.precondition = {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: true,
      };
    (authored.operations as Row[]).push(operation);
  }
  return writeTasks(authored, slotId, hold, kind.entityId, {
    role,
    resource,
    kindLabel,
  });
}

function writeTasks(
  authored: Row,
  slotId: string,
  hold: Row,
  kindEntity: string,
  words: {
    readonly role: string;
    readonly resource: string;
    readonly kindLabel: string;
  },
): Problem | null {
  const b = bookingOf(hold)!;
  const owner = String(b.ownerEntity);
  const ids = slotKindIds(slotId);
  const { role, resource, kindLabel } = words;
  const ownerLabel = labelOf(authored, owner);
  const input = (rest: string) =>
    slotId.replace(':slot.', ':input.') + '_kind_' + rest;
  const typed = (inputId: string) => ({ source: 'input', inputId });
  const booked = (field: string) => ({
    source: 'booking',
    slotId: ids.slotId,
    field,
  });
  const state = (operator: string, compare: string | null) => ({
    value: booked('state'),
    operator,
    compare,
  });
  const picks = (
    entity: string,
    inputId: string,
    label: string,
    key: number,
  ) => {
    const list = linkTarget(authored, entity)!;
    return {
      inputId,
      label,
      orderKey: key,
      type: 'reference',
      required: true,
      query: ref('queryReference', list.queryId),
      labelField: ref('fieldReference', list.fieldId),
    };
  };
  const note = (
    rest: string,
    label: string,
    key: number,
    required = false,
  ) => ({
    inputId: input(rest),
    label,
    orderKey: key,
    type: 'text',
    required,
    presentation: { kind: 'multiline' },
  });
  const step = (verb: Verb, args: Row[]) => [
    {
      stepId: slotId.replace(':slot.', ':step.') + '_' + SUFFIX[verb],
      operation: ref('operationReference', ids.operations[verb]),
      bindings: [...fromRecord, ...args],
    },
  ];
  const pinned = [
    argument('bookingId', booked('bookingId')),
    argument('bookingRevision', booked('revision')),
  ];
  const lines = linkTarget(authored, owner);
  const ownerTasks: Row[] = [
    {
      actionId: taskOf(ids.operations.hold),
      label: `Hold ${role} by kind`,
      description: `Hold some of a kind of ${resource} for this ${ownerLabel}, without saying which ones.`,
      conditions: [state('equals', null)],
      inputs: [
        {
          inputId: input('when'),
          label: 'When',
          orderKey: 1,
          type: 'interval',
          required: true,
        },
        picks(kindEntity, input('which'), `Which ${kindLabel}`, 2),
        {
          inputId: input('count'),
          label: 'How many',
          orderKey: 3,
          type: 'quantity',
          required: true,
        },
      ],
      steps: step('hold', [
        argument('resourceId', typed(input('which'))),
        argument('quantity', typed(input('count'))),
        argument('interval', typed(input('when'))),
      ]),
    },
    {
      actionId: taskOf(ids.operations.confirm),
      label: `Confirm ${role} by kind`,
      description: `Confirm what is held by kind for this ${ownerLabel}.`,
      conditions: [state('equals', 'hold')],
      inputs: [],
      steps: step('confirm', pinned),
    },
    {
      actionId: taskOf(ids.operations.chooseUnit),
      label: `Choose the ${role}`,
      description: `Say which ${resource} it is. From then on it is booked by its name for this ${ownerLabel}, and one less is asked for by kind. Its price is known then.`,
      conditions: [state('notEquals', null)],
      inputs: [
        picks(
          String(b.resourceEntity),
          input('chosen'),
          `Which ${resource}`,
          1,
        ),
        ...(lines
          ? [
              {
                inputId: input('into'),
                label: `Onto another ${ownerLabel} of the same record`,
                orderKey: 2,
                type: 'reference',
                required: false,
                query: ref('queryReference', lines.queryId),
                labelField: ref('fieldReference', lines.fieldId),
              },
            ]
          : []),
        note('choose_note', 'Note', 3),
      ],
      steps: step('chooseUnit', [
        ...pinned,
        argument('resourceId', typed(input('chosen'))),
        ...(lines ? [argument('intoRecordId', typed(input('into')))] : []),
        argument('reason', typed(input('choose_note'))),
      ]),
    },
    {
      actionId: taskOf(ids.operations.changeCount),
      label: `Change how many ${role} by kind`,
      description: `Ask for more or for fewer of the kind for this ${ownerLabel}, for the same hours.`,
      conditions: [state('notEquals', null)],
      inputs: [
        {
          inputId: input('new_count'),
          label: 'How many now',
          orderKey: 1,
          type: 'quantity',
          required: true,
        },
        note('count_note', 'Note', 2),
      ],
      steps: step('changeCount', [
        ...pinned,
        argument('quantity', typed(input('new_count'))),
        argument('reason', typed(input('count_note'))),
      ]),
    },
    {
      actionId: taskOf(ids.operations.cancel),
      label: `Cancel ${role} by kind`,
      description: `Nothing of a kind is asked for by this ${ownerLabel} any more.`,
      conditions: [state('notEquals', null)],
      inputs: [note('cancel_note', 'Reason', 1)],
      steps: step('cancel', [
        ...pinned,
        argument('reason', typed(input('cancel_note'))),
      ]),
    },
  ];
  const kindTasks: Row[] = (['addMember', 'removeMember'] as const).map(
    (verb) => {
      const key = verb === 'addMember' ? 'add' : 'remove';
      return {
        actionId: taskOf(ids.operations[verb]),
        label: `${verb === 'addMember' ? 'Add' : 'Take out'} a ${resource}`,
        description:
          verb === 'addMember'
            ? `From now on it is counted as one of this ${kindLabel}.`
            : `From now on it is no longer counted as one of this ${kindLabel}.`,
        conditions: [],
        inputs: [
          picks(String(b.resourceEntity), input(key), `Which ${resource}`, 1),
          note(`${key}_note`, 'Why', 2, true),
        ],
        steps: step(verb, [
          argument('resourceId', typed(input(key))),
          argument('reason', typed(input(`${key}_note`))),
          argument('asNow', { source: 'literal', value: true }),
        ]),
      };
    },
  );
  // COUNT-BUTTON-1: a record that is no line keeps one of a kind, so there
  // "Change how many" has no answer. The operation stays for every other door.
  const count = taskOf(ids.operations.changeCount);
  const offered = isLineEntity(authored, owner)
    ? ownerTasks
    : ownerTasks.filter((t) => t.actionId !== count);
  for (const [entity, tasks] of [
    [owner, offered],
    [kindEntity, kindTasks],
  ] as const) {
    const page = ownerPage(authored, entity);
    if (!page)
      return {
        sentence: SLOT_KIND_SENTENCES.noPage(labelOf(authored, entity)),
        subject: entity,
      };
    const composition = recordComposition(authored, page, entity);
    const mine = new Set([count, ...tasks.map((t) => t.actionId)]);
    const actions = (composition.actions as Row[]).filter(
      (a) => !mine.has(a.actionId),
    );
    if (actions.length + tasks.length > RECORD_ACTION_DISPLAY_LIMIT)
      return {
        sentence: SLOT_KIND_SENTENCES.pageFull(labelOf(authored, entity)),
        subject: entity,
      };
    composition.actions = actions;
    for (const task of tasks)
      actions.push({ ...task, orderKey: nextOrder(actions as never) });
  }
  return null;
}
