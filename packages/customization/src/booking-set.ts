import { createHash } from 'node:crypto';
import { z } from 'zod';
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

/**
 * X17-S4 slice 4b.1 (docs/design-notes/X17-S4.md §2): `declareBookingSet`,
 * "this job books these roles together". It writes the three
 * `booking.exactSet/v1` roots (Hold, Confirm, Cancel) and three distinct
 * permissions; the merged X17-S3 exact-set writer serves them, so there is no
 * second writer. Roles are append-only; a retired set keeps Cancel.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const BOOKING_SET_VERBS = ['hold', 'confirm', 'cancel'] as const;
type Verb = (typeof BOOKING_SET_VERBS)[number];
export const BOOKING_SET_MAX = 20;
const VERB_LABEL: Record<Verb, string> = {
  hold: 'Hold',
  confirm: 'Confirm',
  cancel: 'Cancel',
};
const perVerb = z.strictObject({ hold: id, confirm: id, cancel: id });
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
export function bookingSetIds(ownerEntity: string, setKey: string) {
  const base = bookingStem(ownerEntity) + '_' + setKey;
  const at = (kind: string, rest = '') =>
    ns(ownerEntity) + ':' + kind + '.' + base + rest;
  const verbs = (kind: string) =>
    Object.fromEntries(
      BOOKING_SET_VERBS.map((v) => [v, at(kind, '_set_' + v)]),
    ) as Record<Verb, string>;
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
      !BOOKING_SET_VERBS.includes(b.operation as Verb)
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
  roles: { slotId: string; roleLabel: string; fulfilment: string }[];
  sets: {
    setId: string;
    label: string;
    slotIds: string[];
    lifecycle: 'active' | 'retired';
  }[];
}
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
        .map((r) => ({
          slotId: r.slotId,
          roleLabel: r.roleLabel,
          fulfilment: r.fulfilment,
        })),
      sets: [...sets].map(([setId, op]) => ({
        setId,
        label: rootLabel(op, 'hold'),
        slotIds: [...((op.booking as Row).slots as string[])],
        lifecycle: active(op) ? ('active' as const) : ('retired' as const),
      })),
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

export const BookingSetDraft = z.strictObject({
  kind: z.literal('declareBookingSet'),
  bookingSet: z.discriminatedUnion('action', [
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
  ]),
});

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
  const { bookingSet: d } = BookingSetDraft.parse(input);
  const source = authored as unknown as Catalog;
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
  const ids = bookingSetIds(ownerEntity, setKey);
  const choices = BookingSetChoices.parse({
    ownerEntity,
    setKey,
    setLabel,
    slots: slotIds.map((slotId) => ({
      slotId,
      slotRevision: roleOf(source, slotId)!.slotRevision,
    })),
    operationIds: ids.operationIds,
    permissions: ids.permissions,
    usage: ids.usage,
  });
  return {
    kind: 'declareBookingSet',
    setId: ids.setId,
    setRevision: bookingSetRevision(ids.setId, predecessor, choices),
    predecessor,
    choices,
  };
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
    for (const verb of ['hold', 'confirm'] as const) {
      const root = roots[verb];
      if (root) root.lifecycle = 'retired';
    }
    return finalGate(authored, setId, words);
  }
  if (predecessor !== null && !active(hold))
    return { cause: 'retired', subject: setId, words };
  if (bookingSetRevision(setId, predecessor, c) !== setRevision)
    return { cause: 'revision', subject: setRevision, words };
  const ids = bookingSetIds(owner, c.setKey);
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
  }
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
  for (const verb of BOOKING_SET_VERBS) {
    const permissionId = c.permissions[verb];
    const existing = permissions.find((p) => p.permissionId === permissionId);
    if (!hold) {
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
  for (const verb of BOOKING_SET_VERBS) {
    const operationId = c.operationIds[verb];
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
      permission: ref('permissionReference', c.permissions[verb]),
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
