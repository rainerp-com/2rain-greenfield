import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  active as activeRow,
  target as refOf,
} from '../../canonical-model/src/record-fact.js';
import { linkLabel } from '../../canonical-model/src/place-plan.js';
import { BookingSetLink } from '../../canonical-model/src/booking-binding-schema.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
  CanonicalIdSchema,
  bookingDeclarationProblem,
  canonicalize,
  normalizeApplicationPackage,
} from '@north-star/canonical-model';
import {
  BOOKING_SLOT_ROLE,
  availabilityIds,
  bookingStem,
  ownerBookingsIds,
} from './booking-slot.js';
import { fillsHours } from './booking-slot-making.js';
import { slug } from '../../canonical-model/src/record-field.js';
import { draftResourceRowsRevision } from './resource-rows-revision.js';

/**
 * X17-S4 slice 4b.1 (docs/design-notes/X17-S4.md §2): `declareBookingSet`,
 * "this job books these roles together". It writes the three
 * `booking.exactSet/v1` roots (Hold, Confirm, Cancel) and three distinct
 * permissions; the merged X17-S3 exact-set writer serves them, so there is no
 * second writer. Roles are append-only; a retired set keeps Cancel.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const BOOKING_SET_VERBS = ['hold', 'confirm', 'cancel'] as const;
/** ROUTES-3B: the fourth act, of a set that says its times can be changed. */
const TIMES = 'changeInterval';
type Verb = (typeof BOOKING_SET_VERBS)[number] | typeof TIMES;
const verbsOf = (times: boolean): readonly Verb[] =>
  times ? [...BOOKING_SET_VERBS, TIMES] : BOOKING_SET_VERBS;
export const BOOKING_SET_MAX = 20;
const VERB_LABEL: Record<Verb, string> = {
  hold: 'Hold',
  confirm: 'Confirm',
  cancel: 'Cancel',
  changeInterval: 'Change times of',
};
const perVerb = z.strictObject({
  hold: id,
  confirm: id,
  cancel: id,
  changeInterval: id.optional(),
});
const BookingSetChoices = z.strictObject({
  ownerEntity: id,
  setKey: z.string().regex(BOOKING_SLOT_ROLE),
  setLabel: z.string().trim().min(1).max(120),
  slots: z
    .array(z.strictObject({ slotId: id, slotRevision: id }))
    .min(2)
    .max(BOOKING_SET_MAX),
  operationIds: perVerb,
  permissions: perVerb,
  usage: z.strictObject({ queryId: id, permissionId: id }),
  /** ROUTES-3B: all that is booked together can be moved together. */
  times: z.literal(true).optional(),
  /** ROUTES-3B: roles that book what a link of the record names. */
  links: z.array(BookingSetLink).min(1).max(BOOKING_SET_MAX).optional(),
});
export type BookingSetChoices = z.infer<typeof BookingSetChoices>;
export const BookingSetPatch = z.strictObject({
  kind: z.literal('declareBookingSet'),
  setId: id,
  setRevision: id,
  predecessor: id.nullable(),
  choices: BookingSetChoices.nullable(),
});
export type BookingSetPatch = z.infer<typeof BookingSetPatch>;

export const BOOKING_SET_REFUSALS = {
  revision: 'This set was drafted against an older version; draft it again.',
  ids: 'The task names for this set do not match its name; draft it again.',
  count: 'A set books 2 to 20 roles.',
  duplicate: 'Each role appears in a set once; “{role}” is listed twice.',
  slotUnknown: 'The role “{role}” is not declared; declare it first.',
  slotChanged:
    'The role “{role}” changed after this set was drafted; draft it again.',
  otherOwner:
    'Every role in a set belongs to {Owner}; “{role}” belongs to {Other}.',
  tracked:
    'A booking set can include only scheduled roles for now; {role} is handed over and returned, so book it on its own.',
  ownerShared: '{Owner} must belong to one company to book a set.',
  noUsage:
    '{Owner} has no bookings list; publish its roles with booking buttons first.',
  noView:
    'Add a calendar that shows every role of “{set}” first; the set chooses its resources there.',
  declared: '{Owner} already has a set “{set}”; choose a new name.',
  retired:
    'The set “{set}” is retired; declare a new set to book these roles together.',
  dropsRole:
    '“{role}” is already part of “{set}”; a set can gain roles but not lose them.',
  reordered:
    'A set keeps its roles in order; add “{role}” after the existing roles.',
  permissionTaken:
    '{Owner} already has a permission “{id}” this change did not create.',
  capability:
    'This app already declares booking in a way this change cannot reuse.',
  fillsHours:
    'A set books its roles for the same hours, which are typed. “{role}” fills in by itself when it begins or ends: let that be asked again first.',
  noTimes:
    'The hours of “{role}” cannot be changed by themselves, so the times of the set cannot be changed either.',
  timesNow:
    'The times of “{set}” can already be changed, or cannot be changed today: this changes nothing.',
  linkUnknown:
    'Choose a role of “{set}” and a link of {Owner} to what that role books.',
  linkNow: 'That is how “{role}” of “{set}” is booked today.',
  binding: 'The set “{set}” does not fit how {Owner} books; draft it again.',
} as const;
export type BookingSetRefusal = keyof typeof BOOKING_SET_REFUSALS;
export interface BookingSetProblem {
  readonly cause: BookingSetRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** One sentence with the blocking ID appended, as `bookingSlotMessage`. */
export function bookingSetMessage(problem: BookingSetProblem): string {
  let text: string = BOOKING_SET_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

type Row = Record<string, unknown>;
interface Catalog {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[];
  operations?: readonly Row[];
  surfaces?: readonly Row[];
  capabilityRequirements?: readonly Row[];
}
const ns = (entityId: string) => entityId.split(':')[0]!;
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});
const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

/** §2.2: every ID of a set follows from its owner and its permanent key. */
export function bookingSetIds(
  ownerEntity: string,
  setKey: string,
  times = false,
) {
  const base = bookingStem(ownerEntity) + '_' + setKey;
  const at = (kind: string, rest = '') =>
    ns(ownerEntity) + ':' + kind + '.' + base + rest;
  const verbs = (kind: string) =>
    Object.fromEntries(
      verbsOf(times).map((v) => [
        v,
        at(kind, '_set_' + (v === TIMES ? 'change_times' : v)),
      ]),
    ) as Record<(typeof BOOKING_SET_VERBS)[number], string> & {
      changeInterval?: string;
    };
  const usage = ownerBookingsIds(ownerEntity);
  return {
    setId: at('set'),
    operationIds: verbs('operation'),
    permissions: verbs('permission'),
    usage: { queryId: usage.queryId, permissionId: usage.permissionId },
  };
}
export function bookingSetRevision(
  setId: string,
  predecessor: string | null,
  choices: BookingSetChoices,
) {
  return (
    ns(setId) +
    ':revision.set_' +
    createHash('sha256')
      .update(
        canonicalize(['booking.exactSet/v1', setId, predecessor, choices]),
      )
      .digest('hex')
  );
}

/** A declared role: the active unit member operations of one slot. */
interface Role {
  slotId: string;
  ownerEntity: string;
  resourceEntity: string;
  slotRevision: string;
  fulfilment: string;
  roleLabel: string;
  members: Partial<Record<Verb, Row>>;
}
function roleOf(source: Catalog, slotId: string): Role | null {
  const members: Partial<Record<Verb, Row>> = {};
  for (const op of source.operations ?? []) {
    const b = op.booking as Row | undefined;
    if (
      !active(op) ||
      b?.bindingVersion !== 'booking.commitment/v1' ||
      b.kind !== 'unit' ||
      b.slotId !== slotId ||
      !verbsOf(true).includes(b.operation as Verb)
    )
      continue;
    members[b.operation as Verb] ??= op;
  }
  const hold = members.hold;
  if (!hold) return null;
  const b = hold.booking as Row;
  const label = String(hold.label ?? slotId);
  return {
    slotId,
    ownerEntity: String(b.ownerEntity),
    resourceEntity: String(b.resourceEntity),
    slotRevision: String(b.slotRevision),
    fulfilment: String(b.fulfilmentMode ?? 'scheduled'),
    roleLabel: label.startsWith('Hold ') ? label.slice(5) : label,
    members,
  };
}
/** The set's roots in the catalog (any lifecycle), by verb. */
function rootsOf(source: Catalog, setId: string) {
  const roots: Partial<Record<Verb, Row>> = {};
  for (const op of source.operations ?? []) {
    const b = op.booking as Row | undefined;
    if (b?.bindingVersion === 'booking.exactSet/v1' && b.setId === setId)
      roots[b.operation as Verb] = op;
  }
  return roots;
}
const rootLabel = (op: Row | undefined, verb: Verb) => {
  const label = String(op?.label ?? '');
  return label.startsWith(VERB_LABEL[verb] + ' ')
    ? label.slice(VERB_LABEL[verb].length + 1)
    : label;
};

export interface BookingSetTarget {
  entityId: string;
  ownerLabel: string;
  roles: {
    slotId: string;
    roleLabel: string;
    fulfilment: string;
    slotRevision: string;
    /** The links of the owner to what this role books. */
    links?: { relationId: string; label: string }[];
  }[];
  sets: {
    setId: string;
    label: string;
    slotIds: string[];
    lifecycle: 'active' | 'retired';
    revision: string;
    /** Its times can be changed together. */
    times?: true;
    links?: BookingSetLink[];
  }[];
}
/** The owner's own links to one record of a type. */
const linksTo = (source: Catalog, ownerEntity: string, resource: string) =>
  ((source as { relations?: readonly Row[] }).relations ?? [])
    .filter(
      (one) =>
        activeRow(one) &&
        one.cardinality === 'manyToOne' &&
        refOf(one.sourceEntity) === ownerEntity &&
        refOf(one.targetEntity) === resource,
    )
    .map((one) => ({
      relationId: String(one.relationId),
      label: linkLabel(source, String(one.relationId)),
    }));
/** Whether the set says now that its times can be changed. */
const timesNow = (source: Catalog, setId: string) =>
  active(rootsOf(source, setId)[TIMES]);
/** Owners with declared unit roles, and their sets (§2.6). */
export function bookingSetTargets(source: Catalog): BookingSetTarget[] {
  const slots = new Map<string, Role>();
  for (const op of source.operations ?? []) {
    const b = op.booking as Row | undefined;
    if (b?.bindingVersion !== 'booking.commitment/v1' || b.kind !== 'unit')
      continue;
    const role = roleOf(source, String(b.slotId));
    if (role) slots.set(role.slotId, role);
  }
  const owners = [...new Set([...slots.values()].map((r) => r.ownerEntity))];
  return owners.map((entityId) => {
    const sets = new Map<string, Row>();
    for (const op of source.operations ?? []) {
      const b = op.booking as Row | undefined;
      if (
        b?.bindingVersion === 'booking.exactSet/v1' &&
        b.ownerEntity === entityId &&
        b.operation === 'hold'
      )
        sets.set(String(b.setId), op);
    }
    return {
      entityId,
      ownerLabel: labelOf(source, entityId),
      roles: [...slots.values()]
        .filter((r) => r.ownerEntity === entityId)
        .map((r) => {
          const links = linksTo(source, entityId, r.resourceEntity);
          return {
            slotId: r.slotId,
            roleLabel: r.roleLabel,
            fulfilment: r.fulfilment,
            slotRevision: r.slotRevision,
            ...(links.length && { links }),
          };
        }),
      sets: [...sets].map(([setId, op]) => {
        const b = op.booking as Row;
        return {
          setId,
          label: rootLabel(op, 'hold'),
          slotIds: [...(b.slots as string[])],
          lifecycle: active(op) ? ('active' as const) : ('retired' as const),
          revision: String(b.setRevision),
          ...(timesNow(source, setId) && { times: true as const }),
          ...(b.links ? { links: b.links as unknown as BookingSetLink[] } : {}),
        };
      }),
    };
  });
}

/** §2.3, one predicate for the drafter and apply: a role may join the set. */
function roleProblem(
  source: Catalog,
  ownerEntity: string,
  slotId: string,
  slotRevision: string | null,
): BookingSetProblem | null {
  const Owner = labelOf(source, ownerEntity);
  const role = roleOf(source, slotId);
  if (!role)
    return { cause: 'slotUnknown', subject: slotId, words: { role: slotId } };
  if (role.ownerEntity !== ownerEntity)
    return {
      cause: 'otherOwner',
      subject: slotId,
      words: {
        Owner,
        role: role.roleLabel,
        Other: labelOf(source, role.ownerEntity),
      },
    };
  if (slotRevision !== null && role.slotRevision !== slotRevision)
    return {
      cause: 'slotChanged',
      subject: slotId,
      words: { role: role.roleLabel },
    };
  // Amendment 3, owner ruling: a tracked role has no release door after its
  // hand-over, so it cannot join a set (Owed O2).
  if (role.fulfilment === 'tracked')
    return {
      cause: 'tracked',
      subject: slotId,
      words: { role: role.roleLabel },
    };
  if (BOOKING_SET_VERBS.some((v) => !role.members[v]))
    return {
      cause: 'slotUnknown',
      subject: slotId,
      words: { role: role.roleLabel },
    };
  return null;
}
const duplicateOf = (slotIds: readonly string[]) =>
  slotIds.find((slot, i) => slotIds.indexOf(slot) !== i);

/** §2.3 `noView`: an active resource-rows view on the owner shows every role. */
function covered(source: Catalog, ownerEntity: string, slotIds: string[]) {
  return (source.surfaces ?? []).some((s) => {
    const body = (s.calendarResourceRows as { body?: Row } | undefined)?.body;
    const sources = (body?.sources as Row[] | undefined) ?? [];
    return (
      active(s) &&
      body?.entityId === ownerEntity &&
      slotIds.every((slot) =>
        sources.some((x) => x.kind === 'bookingSlot' && x.slotId === slot),
      )
    );
  });
}

const SetAct = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('declare'),
    ownerEntityId: id,
    setKey: z.string().regex(BOOKING_SLOT_ROLE),
    setLabel: z.string().trim().min(1).max(120),
    slotIds: z.array(id).min(1),
  }),
  z.strictObject({
    action: z.literal('addRoles'),
    setId: id,
    slotIds: z.array(id).min(1),
  }),
  z.strictObject({ action: z.literal('retire'), setId: id }),
  /** All that is booked together can be moved together, or no longer. */
  z.strictObject({
    action: z.literal('changeTimes'),
    setId: id,
    allowed: z.boolean(),
  }),
  /** A role books what this link names; without a link it is chosen by hand
   * again. `mayBeEmpty`: left out while the link is empty. */
  z.strictObject({
    action: z.literal('followLink'),
    setId: id,
    slotId: id,
    relationId: id.nullable(),
    mayBeEmpty: z.boolean().optional(),
  }),
]);
type SetAct = z.infer<typeof SetAct>;
export const BookingSetDraft = z
  .strictObject({
    kind: z.literal('declareBookingSet'),
    bookingSet: SetAct.optional(),
    /** The same, as one listed choice of the form (`bookingSetSays`), or
     * `NEW_SET` with the record type, the name and the roles in their order. */
    say: z.string().max(2_000).optional(),
    owner: id.optional(),
    setName: z.string().trim().max(120).optional(),
    roles: z.array(id).max(BOOKING_SET_MAX).optional(),
  })
  .refine((one) => (one.bookingSet === undefined) !== (one.say === undefined));
/** BOOKING-SET-FORM-1: what the form says where a new set is made. */
export const NEW_SET = 'new';
/** The roles of one record type that can be booked together. */
export const rolesForSet = ({ roles }: BookingSetTarget) =>
  roles.filter(({ fulfilment }) => fulfilment !== 'tracked');

/** What a set says beside its roles. */
interface SetSays {
  readonly times?: true | undefined;
  readonly links?: BookingSetLink[] | undefined;
}
/** ROUTES-3B: what the form offers to say of the sets of one record type. */
export function bookingSetSays({
  roles,
  sets,
}: BookingSetTarget): { value: string; label: string }[] {
  const say = (act: SetAct, label: string) => ({
    value: canonicalize(act),
    label,
  });
  return sets
    .filter(({ lifecycle }) => lifecycle === 'active')
    .flatMap(({ setId, label, slotIds, times, links = [] }) => [
      say(
        { action: 'changeTimes', setId, allowed: !times },
        times
          ? `“${label}”: its times can no longer be changed`
          : `“${label}”: the times of all it books can be changed together`,
      ),
      ...slotIds.flatMap((slotId) => {
        const role = roles.find((one) => one.slotId === slotId);
        const now = links.find((one) => one.slotId === slotId);
        const at = { action: 'followLink' as const, setId, slotId };
        const name = `“${label}”: ${role?.roleLabel ?? slotId}`;
        return [
          ...(role?.links ?? []).flatMap(({ relationId, label: link }) =>
            [false, true]
              .filter(
                (mayBeEmpty) =>
                  now?.relationId !== relationId ||
                  now.mayBeEmpty !== mayBeEmpty,
              )
              .map((mayBeEmpty) =>
                say(
                  { ...at, relationId, mayBeEmpty },
                  mayBeEmpty
                    ? `${name} is what “${link}” names, and is left out while that is empty`
                    : `${name} is what “${link}” names, always`,
                ),
              ),
          ),
          ...(now
            ? [say({ ...at, relationId: null }, `${name} is chosen by hand`)]
            : []),
        ];
      }),
    ]);
}
/**
 * BOOKING-SET-FORM-1: a new set from its form, and before it the calendar that
 * shows its roles where none does yet: a set is refused without one. Null where
 * the form asks for something else. The roles are those this person was offered.
 */
export function newBookingSet(
  design: () => Readonly<Row>,
  targets: readonly BookingSetTarget[],
  input: unknown,
): unknown[] | null {
  const { say, owner, setName, roles = [] } = BookingSetDraft.parse(input);
  if (say !== NEW_SET) return null;
  const offer = targets.find(({ entityId }) => entityId === owner);
  if (!offer) throw new Error('Choose the record type that books.');
  if (!setName) throw new Error('Give the set a name.');
  const offered = rolesForSet(offer).map(({ slotId }) => slotId);
  if (roles.length < 2 || roles.some((slotId) => !offered.includes(slotId)))
    throw new Error('Choose two or more of the listed roles.');
  const key = slug(setName).slice(0, 40);
  const source = design();
  const set = draftBookingSet(source, {
    kind: 'declareBookingSet',
    bookingSet: {
      action: 'declare',
      ownerEntityId: offer.entityId,
      // A name in another script, or that begins with a number, has a key too.
      setKey:
        BOOKING_SLOT_ROLE.test(key) && /[a-z]/iu.test(setName)
          ? key
          : 'set_' +
            createHash('sha256').update(setName).digest('hex').slice(0, 12),
      setLabel: setName,
      slotIds: roles,
    },
  });
  return covered(source as unknown as Catalog, offer.entityId, roles)
    ? [set]
    : [
        draftResourceRowsRevision(source, {
          kind: 'addCalendarResourceRowsRevision',
          label: setName,
          entity: offer.entityId,
          slotIds: roles,
        }),
        set,
      ];
}
/** What `say` or `bookingSet` asks for. */
export function bookingSetAct(input: unknown): SetAct {
  const { bookingSet, say } = BookingSetDraft.parse(input);
  return bookingSet ?? SetAct.parse(JSON.parse(say!));
}
/** Those two acts, from the listed offers alone; null for the other acts. */
export function revisedBookingSet(
  targets: readonly BookingSetTarget[],
  act: SetAct,
): BookingSetPatch | null {
  if (act.action !== 'changeTimes' && act.action !== 'followLink') return null;
  const owner = targets.find(({ sets }) =>
    sets.some((one) => one.setId === act.setId),
  );
  const set = owner?.sets.find((one) => one.setId === act.setId);
  if (!owner || !set)
    throw new Error('Choose an existing booking set: ' + act.setId);
  const words = { set: set.label, Owner: owner.ownerLabel };
  if (set.lifecycle === 'retired')
    fail({ cause: 'retired', subject: act.setId, words });
  let { times, links = [] }: SetSays = set;
  if (act.action === 'changeTimes') {
    if (act.allowed === (times === true))
      fail({ cause: 'timesNow', subject: act.setId, words });
    times = act.allowed || undefined;
  } else {
    const role = owner.roles.find((one) => one.slotId === act.slotId);
    const now = links.find((one) => one.slotId === act.slotId);
    const { relationId, mayBeEmpty = false } = act;
    if (
      !role ||
      !set.slotIds.includes(act.slotId) ||
      (relationId !== null &&
        !role.links?.some((one) => one.relationId === relationId))
    )
      fail({ cause: 'linkUnknown', subject: act.slotId, words });
    if (
      (now?.relationId ?? null) === relationId &&
      (relationId === null || now?.mayBeEmpty === mayBeEmpty)
    )
      fail({
        cause: 'linkNow',
        subject: act.slotId,
        words: { ...words, role: role!.roleLabel },
      });
    links = [
      ...links.filter((one) => one.slotId !== act.slotId),
      ...(relationId === null
        ? []
        : [{ slotId: act.slotId, relationId, mayBeEmpty }]),
    ].sort(
      (a, b) => set.slotIds.indexOf(a.slotId) - set.slotIds.indexOf(b.slotId),
    );
  }
  return member(
    owner.entityId,
    act.setId.split(':set.')[1]!.slice(bookingStem(owner.entityId).length + 1),
    set.label,
    set.slotIds.map((slotId) => ({
      slotId,
      slotRevision:
        owner.roles.find((one) => one.slotId === slotId)?.slotRevision ??
        fail({
          cause: 'slotUnknown',
          subject: slotId,
          words: { role: slotId },
        }),
    })),
    set.revision,
    { times, links },
  );
}
function member(
  ownerEntity: string,
  setKey: string,
  setLabel: string,
  slots: BookingSetChoices['slots'],
  predecessor: string | null,
  { times, links }: SetSays,
): BookingSetPatch {
  const ids = bookingSetIds(ownerEntity, setKey, times);
  const choices = BookingSetChoices.parse({
    ownerEntity,
    setKey,
    setLabel,
    slots,
    operationIds: ids.operationIds,
    permissions: ids.permissions,
    usage: ids.usage,
    ...(times && { times }),
    ...(links?.length && { links }),
  });
  return {
    kind: 'declareBookingSet',
    setId: ids.setId,
    setRevision: bookingSetRevision(ids.setId, predecessor, choices),
    predecessor,
    choices,
  };
}

const fail = (problem: BookingSetProblem): never => {
  throw new Error(bookingSetMessage(problem));
};
/**
 * §2.6: derives the IDs, slot revisions, usage pair and predecessor (null for
 * `declare`; the catalog's current revision for `addRoles` and `retire`).
 * `addRoles` appends, refuses a role already in the set and a retired set.
 */
export function draftBookingSet(
  authored: Readonly<Row>,
  input: unknown,
): BookingSetPatch {
  const d = bookingSetAct(input);
  const source = authored as unknown as Catalog;
  const revised = revisedBookingSet(bookingSetTargets(source), d);
  if (revised) return revised;
  if (d.action === 'changeTimes' || d.action === 'followLink')
    throw new Error('Choose an existing booking set: ' + d.setId);
  if (d.action !== 'declare') {
    const roots = rootsOf(source, d.setId);
    const hold = roots.hold;
    if (!hold) throw new Error('Choose an existing booking set: ' + d.setId);
    const b = hold.booking as Row;
    const owner = String(b.ownerEntity);
    const set = rootLabel(hold, 'hold');
    const revision = String(b.setRevision);
    if (!active(hold))
      fail({ cause: 'retired', subject: d.setId, words: { set } });
    if (d.action === 'retire')
      return {
        kind: 'declareBookingSet',
        setId: d.setId,
        setRevision: revision,
        predecessor: revision,
        choices: null,
      };
    const prior = b.slots as string[];
    const added = d.slotIds.find((s) => prior.includes(s));
    if (added)
      fail({
        cause: 'duplicate',
        subject: added,
        words: { role: roleOf(source, added)?.roleLabel ?? added },
      });
    const setKey = d.setId
      .split(':set.')[1]!
      .slice(bookingStem(owner).length + 1);
    return built(
      source,
      owner,
      setKey,
      set,
      [...prior, ...d.slotIds],
      revision,
      {
        ...(timesNow(source, d.setId) && { times: true as const }),
        ...(b.links ? { links: b.links as unknown as BookingSetLink[] } : {}),
      },
    );
  }
  return built(source, d.ownerEntityId, d.setKey, d.setLabel, d.slotIds, null);
}
function built(
  source: Catalog,
  ownerEntity: string,
  setKey: string,
  setLabel: string,
  slotIds: string[],
  predecessor: string | null,
  now: SetSays = {},
): BookingSetPatch {
  if (slotIds.length < 2 || slotIds.length > BOOKING_SET_MAX)
    fail({ cause: 'count', subject: ownerEntity });
  const twice = duplicateOf(slotIds);
  if (twice)
    fail({
      cause: 'duplicate',
      subject: twice,
      words: { role: roleOf(source, twice)?.roleLabel ?? twice },
    });
  for (const slotId of slotIds) {
    const problem = roleProblem(source, ownerEntity, slotId, null);
    if (problem) fail(problem);
  }
  return member(
    ownerEntity,
    setKey,
    setLabel,
    slotIds.map((slotId) => ({
      slotId,
      slotRevision: roleOf(source, slotId)!.slotRevision,
    })),
    predecessor,
    now,
  );
}

export function applyBookingSet(
  authored: Row,
  patch: BookingSetPatch,
): BookingSetProblem | null {
  const source = authored as unknown as Catalog;
  const { setId, setRevision, predecessor, choices: c } = patch;
  const roots = rootsOf(source, setId);
  const hold = roots.hold;
  const current = hold ? String((hold.booking as Row).setRevision) : null;
  const owner = c?.ownerEntity ?? String((hold?.booking as Row)?.ownerEntity);
  const set = c?.setLabel ?? rootLabel(hold, 'hold');
  const Owner = labelOf(source, owner);
  const words = { Owner, set };
  // Lineage (amendment 5).
  if (predecessor === null) {
    if (Object.keys(roots).length)
      return { cause: 'declared', subject: setId, words };
    if (!c) return { cause: 'revision', subject: setRevision, words };
  } else if (current !== predecessor)
    return { cause: 'revision', subject: setRevision, words };
  const operations = authored.operations as Row[];
  if (!c) {
    if (setRevision !== predecessor)
      return { cause: 'revision', subject: setRevision, words };
    if (!active(hold)) return { cause: 'retired', subject: setId, words };
    // §2.4: Hold and Confirm retire; Cancel stays so every live group can be
    // released. Written in full, never by identity.
    for (const verb of ['hold', 'confirm', TIMES] as const) {
      const root = roots[verb];
      if (root) root.lifecycle = 'retired';
    }
    return finalGate(authored, setId, words);
  }
  if (predecessor !== null && !active(hold))
    return { cause: 'retired', subject: setId, words };
  if (bookingSetRevision(setId, predecessor, c) !== setRevision)
    return { cause: 'revision', subject: setRevision, words };
  const times = c.times === true;
  const ids = bookingSetIds(owner, c.setKey, times);
  if (
    ids.setId !== setId ||
    canonicalize(ids.operationIds) !== canonicalize(c.operationIds) ||
    canonicalize(ids.permissions) !== canonicalize(c.permissions) ||
    canonicalize(ids.usage) !== canonicalize(c.usage)
  )
    return { cause: 'ids', subject: setId, words };
  const slotIds = c.slots.map((s) => s.slotId);
  if (slotIds.length < 2 || slotIds.length > BOOKING_SET_MAX)
    return { cause: 'count', subject: setId, words };
  const twice = duplicateOf(slotIds);
  if (twice)
    return {
      cause: 'duplicate',
      subject: twice,
      words: { role: roleOf(source, twice)?.roleLabel ?? twice },
    };
  for (const s of c.slots) {
    const problem = roleProblem(source, owner, s.slotId, s.slotRevision);
    if (problem) return { ...problem, words: { ...words, ...problem.words } };
    // PICK-1: booked together, for the hours that are typed.
    if (fillsHours(source, s.slotId))
      return {
        cause: 'fillsHours',
        subject: s.slotId,
        words: { ...words, role: roleOf(source, s.slotId)!.roleLabel },
      };
    if (times && !roleOf(source, s.slotId)!.members[TIMES])
      return {
        cause: 'noTimes',
        subject: s.slotId,
        words: { ...words, role: roleOf(source, s.slotId)!.roleLabel },
      };
  }
  for (const [at, { slotId, relationId }] of (c.links ?? []).entries())
    if (
      !slotIds.includes(slotId) ||
      c.links!.findIndex((one) => one.slotId === slotId) !== at ||
      !linksTo(source, owner, roleOf(source, slotId)!.resourceEntity).some(
        (one) => one.relationId === relationId,
      )
    )
      return { cause: 'linkUnknown', subject: relationId, words };
  // Append-only order (amendment 4): the prior roles are an exact prefix.
  if (hold) {
    const prior = (hold.booking as Row).slots as string[];
    const lost = prior.find((slot) => !slotIds.includes(slot));
    if (lost)
      return {
        cause: 'dropsRole',
        subject: lost,
        words: { set, role: roleOf(source, lost)?.roleLabel ?? lost },
      };
    const moved = slotIds.find(
      (slot, i) => i < prior.length && slot !== prior[i],
    );
    if (moved)
      return {
        cause: 'reordered',
        subject: moved,
        words: { set, role: roleOf(source, moved)?.roleLabel ?? moved },
      };
  }
  if (
    !source.entities.some(
      (e) => e.entityId === owner && e.companyOwnership === 'entityOwned',
    )
  )
    return { cause: 'ownerShared', subject: owner, words };
  const usage = source.queries.find((q) => q.queryId === c.usage.queryId);
  const usagePermission = (source.permissions ?? []).find(
    (p) => p.permissionId === c.usage.permissionId,
  );
  if (
    !active(usage) ||
    !active(usagePermission) ||
    target(usage.sourceEntity) !== owner ||
    target(usage.permission) !== c.usage.permissionId ||
    (usage.readModel as Row | undefined)?.binding !== BOOKING_USAGE_BINDING
  )
    return { cause: 'noUsage', subject: c.usage.queryId, words };
  if (!covered(source, owner, slotIds))
    return { cause: 'noView', subject: setId, words };
  for (const capabilityId of [BOOKING_CAPABILITY, BOOKING_USAGE_CAPABILITY]) {
    const row = (source.capabilityRequirements ?? []).find(
      (r) => r.capabilityId === capabilityId,
    );
    if (!active(row) || row.supportStatus !== 'supported')
      return { cause: 'capability', subject: capabilityId, words };
  }
  // §2.4: three permissions, each a copy of the owner's write permission.
  const roles = slotIds.map((slot) => roleOf(source, slot)!);
  const first = roles[0]!;
  const permissions = authored.permissions as Row[];
  const write = permissions.find(
    (p) =>
      active(p) && p.permissionId === target(first.members.hold!.permission),
  );
  if (!write) return { cause: 'binding', subject: owner, words };
  for (const verb of verbsOf(times)) {
    const permissionId = c.permissions[verb]!;
    const existing = permissions.find((p) => p.permissionId === permissionId);
    if (!hold || (verb === TIMES && !roots[TIMES])) {
      if (existing)
        return {
          cause: 'permissionTaken',
          subject: permissionId,
          words: { ...words, id: permissionId },
        };
      permissions.push({
        ...write,
        permissionId,
        action: 'update',
        label: VERB_LABEL[verb] + ' ' + c.setLabel,
        // ROUTES-3B: no role has the new right until the company names it.
        ...(verb === TIMES && { byNameOnly: true }),
      });
    } else if (
      !active(existing) ||
      existing.action !== 'update' ||
      canonicalize(existing.resource ?? null) !==
        canonicalize(write.resource ?? null)
    )
      return {
        cause: 'permissionTaken',
        subject: permissionId,
        words: { ...words, id: permissionId },
      };
  }
  if (!times && roots[TIMES]) roots[TIMES].lifecycle = 'retired';
  for (const verb of verbsOf(times)) {
    const operationId = c.operationIds[verb]!;
    const taken = operations.findIndex((op) => op.operationId === operationId);
    if (!hold && taken >= 0)
      return { cause: 'declared', subject: operationId, words };
    const member = first.members[verb]!;
    const {
      resourceEligibility: _eligibility,
      resourceBlocks: _blocks,
      resourcePlan: _plan,
      overbook: _overbook,
      ...terms
    } = member.booking as Row;
    void _eligibility;
    void _blocks;
    void _plan;
    void _overbook;
    // Rules stay on members (amendment 9): the roots carry no eligibility or
    // block, so a set retire never removes a rule's anchor. RESOURCE-
    // ALLOCATION-1: nor a plan (working hours, days off, capacity) or an
    // Overbook mark; a plan rides unit Holds only. BOOKING-SLOT-UI-3:
    // nor a member's state limit; the root's precondition stays true and the
    // writer checks each member's own (booking_apply_kit, migration 0141).
    const { precondition: _limit, ...unlimited } = member;
    void _limit;
    const root = {
      ...unlimited,
      operationId,
      label: VERB_LABEL[verb] + ' ' + c.setLabel,
      permission: ref('permissionReference', c.permissions[verb]!),
      confirmation: 'humanRequired',
      booking: {
        ...terms,
        bindingVersion: 'booking.exactSet/v1',
        setId,
        setRevision,
        usageQueryId: c.usage.queryId,
        availabilityQueries: roles.map(
          (r) => availabilityIds(r.resourceEntity).queryId,
        ),
        memberOperations: roles.map((r) =>
          String(r.members[verb]!.operationId),
        ),
        slots: slotIds,
        ...(c.links && { links: c.links }),
      },
    };
    if (taken >= 0) operations[taken] = root;
    else operations.push(root);
  }
  return finalGate(authored, setId, words);
}

/** §2.3: the compiler's own check is the final gate; a disagreement names
 * the compiler's operation ID instead of throwing. */
function finalGate(
  authored: Row,
  setId: string,
  words: Readonly<Record<string, string>>,
): BookingSetProblem | null {
  let problem: string | undefined;
  try {
    problem = bookingDeclarationProblem(
      normalizeApplicationPackage(authored) as never,
    );
  } catch {
    problem = setId;
  }
  return problem ? { cause: 'binding', subject: problem, words } : null;
}
