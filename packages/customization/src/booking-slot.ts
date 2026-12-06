import { createHash } from 'node:crypto';
import {
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
  CanonicalIdSchema,
  canonicalize,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { bookingClassTargets } from './booking-class.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

/**
 * BOOKING-SLOT slice 1 (docs/design-notes/BOOKING-SLOT.md §3.1, §3.2): an
 * owner-built record type books named records of another type. The resource
 * declaration records its choices and writes nothing; the first slot that
 * books it mints its availability read and query. Slice 1 is scheduled only
 * (Hold, Confirm, Cancel) and has no slot retirement.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
const verbs = ['hold', 'confirm', 'cancel'] as const;
type Verb = (typeof verbs)[number];
const VERB_LABEL: Record<Verb, string> = {
  hold: 'Hold',
  confirm: 'Confirm',
  cancel: 'Cancel',
};
export const BOOKING_SLOT_ROLE = /^[a-z][a-z0-9_]{0,39}$/u;
export const DEFAULT_BOOKING_HOLD_SECONDS = 900;

const resourceChoices = z.strictObject({
  resource: z.strictObject({ entityId: id, queryId: id, readPermission: id }),
  availability: z.strictObject({ queryId: id, permissionId: id, metricId: id }),
  kind: z.literal('unit'),
  unit: z.literal('each'),
  scale: z.literal(0),
  holdSeconds: z.int().min(1).max(86400),
});
export const BookableResourcePatch = z.strictObject({
  kind: z.literal('declareBookableResource'),
  resourceEntity: id,
  declarationRevision: id,
  choices: resourceChoices.nullable(),
});
const slotChoices = z.strictObject({
  owner: z.strictObject({
    entityId: id,
    queryId: id,
    readPermission: id,
    writePermission: id,
  }),
  resource: z.strictObject({
    entityId: id,
    declarationRevision: id,
    readPermission: id,
  }),
  role: z.string().regex(BOOKING_SLOT_ROLE),
  roleLabel: z.string().trim().min(1).max(120),
  fulfilment: z.literal('scheduled'),
  maxBackdateDays: z.literal(0),
  operationIds: z.record(z.enum(verbs), id),
  steward: z.null(),
  // Reserved (review NOTE 11): each business will choose the owner states in
  // which the role's tasks are offered; null keeps every state open, and the
  // key exists now so adding the choice later moves no slot revision.
  availableInStates: z.null(),
});
/** Slice 1: a slot is declared once and is not retired (retirement is slice 2). */
export const BookingSlotPatch = z.strictObject({
  kind: z.literal('declareBookingSlot'),
  slotId: id,
  slotRevision: id,
  choices: slotChoices,
});
type ResourcePatch = z.infer<typeof BookableResourcePatch>;
type ResourceChoices = z.infer<typeof resourceChoices>;
type SlotPatch = z.infer<typeof BookingSlotPatch>;
type SlotChoices = z.infer<typeof slotChoices>;

export const BookableResourceDraft = z.strictObject({
  kind: z.literal('declareBookableResource'),
  bookableResource: z.strictObject({
    action: z.literal('declare'),
    entityId: id,
    queryId: id.optional(),
    holdSeconds: resourceChoices.shape.holdSeconds.optional(),
  }),
});
export const BookingSlotDraft = z.strictObject({
  kind: z.literal('declareBookingSlot'),
  bookingSlot: z.strictObject({
    action: z.literal('declare'),
    ownerEntityId: id,
    resourceEntityId: id,
    role: slotChoices.shape.role,
    roleLabel: slotChoices.shape.roleLabel,
    fulfilment: z.literal('scheduled').optional(),
    ownerQueryId: id.optional(),
    writePermission: id.optional(),
  }),
});

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[] | undefined;
  operations?: readonly Row[] | undefined;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;
/** §3 ID stem: a tenant type keeps its own local; any other type is hashed. */
export function bookingStem(entityId: string) {
  const local = (entityId.split(':')[1] ?? '').split('.').slice(1).join('.');
  return local.startsWith('custom_')
    ? local
    : 'custom_booking_' + digest(entityId).slice(0, 24);
}
export function availabilityIds(resourceEntity: string) {
  const at = (kind: string) =>
    ns(resourceEntity) +
    ':' +
    kind +
    '.' +
    bookingStem(resourceEntity) +
    '_availability';
  return {
    queryId: at('query'),
    permissionId: at('permission'),
    metricId: at('metric'),
  };
}
const selectionId = (resourceEntity: string, i: number) =>
  ns(resourceEntity) +
  ':selection.' +
  bookingStem(resourceEntity) +
  '_avail_' +
  String(i);
export function bookingSlotIds(ownerEntity: string, role: string) {
  const base = bookingStem(ownerEntity) + '_' + role;
  return {
    slotId: ns(ownerEntity) + ':slot.' + base,
    operationIds: Object.fromEntries(
      verbs.map((verb) => [
        verb,
        ns(ownerEntity) + ':operation.' + base + '_' + verb,
      ]),
    ) as Record<Verb, string>,
  };
}
export function resourceRevision(c: ResourceChoices) {
  return (
    ns(c.resource.entityId) +
    ':revision.br_' +
    digest(['booking.resource/v1', c])
  );
}
export function slotRevision(slotId: string, c: SlotChoices) {
  return ns(slotId) + ':revision.bs_' + digest(['booking.slot/v1', slotId, c]);
}

const isClass = (source: Catalog, entityId: string) =>
  (source.operations ?? []).some(
    (op) =>
      active(op) &&
      (op.booking as Row | undefined)?.kind === 'class' &&
      (op.booking as Row).resourceEntity === entityId,
  );
const unitBindings = (source: Catalog, resourceEntity: string) =>
  (source.operations ?? []).flatMap((op) => {
    const b = op.booking as Row | undefined;
    return active(op) &&
      b?.kind === 'unit' &&
      b.bindingVersion === 'booking.commitment/v1' &&
      b.resourceEntity === resourceEntity
      ? [b]
      : [];
  });

/**
 * Record types that can be booked by named record: a plain Q0 get with an
 * active read, not a booking class. `declared` is read from an existing slot.
 */
export function bookableResourceTargets(source: Catalog) {
  return bookingClassTargets(source)
    .filter((o) => !isClass(source, o.entityId))
    .map((o) => {
      const held = unitBindings(source, o.entityId)[0];
      return {
        entityId: o.entityId,
        label: o.label,
        reads: o.reads,
        ...(held && {
          declared: {
            declarationRevision: String(held.declarationRevision),
            readPermission: String(held.resourceReadPermission),
            holdSeconds: Number(held.holdSeconds),
          },
        }),
      };
    });
}
export type BookableResourceTarget = ReturnType<
  typeof bookableResourceTargets
>[number];

/** Record types that can own a booking: company-owned, with a get and an edit permission. */
export function bookingOwnerTargets(source: Catalog) {
  return bookingClassTargets(source).filter(
    (o) =>
      o.writes.length > 0 &&
      source.entities.some(
        (e) =>
          e.entityId === o.entityId && e.companyOwnership === 'entityOwned',
      ),
  );
}
export type BookingOwnerTarget = ReturnType<typeof bookingOwnerTargets>[number];

function oneRead(
  offer: { reads: readonly { queryId: string; readPermission: string }[] },
  queryId: string | undefined,
  entityId: string,
) {
  const matches = offer.reads.filter((r) => !queryId || r.queryId === queryId);
  if (matches.length !== 1)
    throw new Error('Choose one offered detail query for ' + entityId);
  return matches[0]!;
}

export function draftBookableResource(
  offers: readonly BookableResourceTarget[],
  input: unknown,
): ResourcePatch {
  const { bookableResource: d } = BookableResourceDraft.parse(input);
  const offer = offers.find((o) => o.entityId === d.entityId);
  if (!offer)
    throw new Error('Choose a record type offered as bookable: ' + d.entityId);
  const read = oneRead(offer, d.queryId, d.entityId);
  const c = resourceChoices.parse({
    resource: { entityId: d.entityId, ...read },
    availability: availabilityIds(d.entityId),
    kind: 'unit',
    unit: 'each',
    scale: 0,
    holdSeconds: d.holdSeconds ?? DEFAULT_BOOKING_HOLD_SECONDS,
  });
  return {
    kind: 'declareBookableResource',
    resourceEntity: d.entityId,
    declarationRevision: resourceRevision(c),
    choices: c,
  };
}

/**
 * `prior` is the change set's members drafted before this one: a resource
 * declared there is used as is. Otherwise the resource's existing slot names
 * its declaration, or the default declaration is derived from the offer.
 */
export function draftBookingSlot(
  resources: readonly BookableResourceTarget[],
  owners: readonly BookingOwnerTarget[],
  input: unknown,
  prior: readonly unknown[] = [],
): SlotPatch {
  const { bookingSlot: d } = BookingSlotDraft.parse(input);
  const owner = owners.find((o) => o.entityId === d.ownerEntityId);
  if (!owner)
    throw new Error(
      'Choose a company-owned record type with an edit permission as the owner: ' +
        d.ownerEntityId,
    );
  const read = oneRead(owner, d.ownerQueryId, d.ownerEntityId);
  const writes = owner.writes.filter(
    (p) => !d.writePermission || p === d.writePermission,
  );
  if (writes.length !== 1)
    throw new Error(
      'Choose one offered update permission for ' + d.ownerEntityId,
    );
  const sameSet = prior
    .map((p) => BookableResourcePatch.safeParse(p))
    .flatMap((p) => (p.success ? [p.data] : []))
    .findLast((p) => p.resourceEntity === d.resourceEntityId && p.choices);
  const offer = resources.find((o) => o.entityId === d.resourceEntityId);
  let resource:
    { declarationRevision: string; readPermission: string } | undefined;
  if (sameSet?.choices)
    resource = {
      declarationRevision: sameSet.declarationRevision,
      readPermission: sameSet.choices.resource.readPermission,
    };
  else if (offer?.declared) resource = offer.declared;
  else if (offer) {
    const assumed = draftBookableResource(resources, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: offer.entityId },
    });
    resource = {
      declarationRevision: assumed.declarationRevision,
      readPermission: assumed.choices!.resource.readPermission,
    };
  }
  if (!resource)
    throw new Error(
      'Declare the resource bookable first: ' + d.resourceEntityId,
    );
  const { slotId, operationIds } = bookingSlotIds(d.ownerEntityId, d.role);
  const c = slotChoices.parse({
    owner: { entityId: d.ownerEntityId, ...read, writePermission: writes[0] },
    resource: {
      entityId: d.resourceEntityId,
      declarationRevision: resource.declarationRevision,
      readPermission: resource.readPermission,
    },
    role: d.role,
    roleLabel: d.roleLabel,
    fulfilment: 'scheduled',
    maxBackdateDays: 0,
    operationIds,
    steward: null,
    availableInStates: null,
  });
  return {
    kind: 'declareBookingSlot',
    slotId,
    slotRevision: slotRevision(slotId, c),
    choices: c,
  };
}

/** A resource retirement matches only the immediately preceding declaration. */
export function retiredBookableResources(chain: readonly CustomizationPatch[]) {
  const latest = new Map<string, ResourcePatch>();
  const retired = new Set<ResourcePatch>();
  for (const change of chain)
    for (const p of change.kind === 'changeSet' ? change.patches : [change]) {
      if (p.kind !== 'declareBookableResource') continue;
      const previous = latest.get(p.resourceEntity);
      if (
        !p.choices &&
        previous?.choices &&
        previous.declarationRevision === p.declarationRevision
      )
        retired.add(previous);
      latest.set(p.resourceEntity, p);
    }
  return retired;
}

export const BOOKING_SLOT_REFUSALS = {
  resourceRevision:
    'This change was drafted against an older version of {X}; draft it again.',
  resourceDeclared: '{X} is already bookable.',
  resourceNotOffered:
    '{X} cannot be made bookable because it has no record page everyone allowed to see it can read.',
  resourcePair: 'Use the record page and read permission offered for {X}.',
  resourceIsClass:
    '{X} is booked by class; a type is booked either by class or by named record, not both.',
  resourceTaken:
    '{X} already has an availability list this change did not create.',
  capability:
    'This app already declares booking in a way this change cannot reuse.',
  resourceInUse: 'Retire every role that books {X} first.',
  slotRevision:
    'This change was drafted against an older version of this role; draft it again.',
  slotDeclared: '{Owner} already books a “{role}”; choose a new role name.',
  slotIds:
    'The task names for this role do not match its role name; draft it again.',
  ownerNotOffered:
    '{Owner} cannot book: it needs a record page and an edit permission.',
  ownerShared:
    '{Owner} must belong to one company to book resources; types shared by every company cannot.',
  resourceUndeclared: 'Make {Resource} bookable first.',
  resourceMismatch:
    '{Resource} is already bookable, but this role does not match how it was made bookable.',
  selfBooking: 'A record type cannot book itself.',
  availabilityChanged:
    "{Resource}'s availability list was changed outside this member.",
} as const;
export type BookingSlotRefusal = keyof typeof BOOKING_SLOT_REFUSALS;
export interface BookingSlotProblem {
  readonly cause: BookingSlotRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** The plain sentence with the blocking ID appended (§4). */
export function bookingSlotMessage(problem: BookingSlotProblem): string {
  let text: string = BOOKING_SLOT_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

function takenAvailability(source: Catalog, c: ResourceChoices) {
  return (
    (source.permissions ?? []).some(
      (p) => p.permissionId === c.availability.permissionId,
    ) || source.queries.some((q) => q.queryId === c.availability.queryId)
  );
}

export function applyBookableResource(
  authored: Row,
  patch: ResourcePatch,
  previous: readonly SingleCustomizationPatch[],
  retired: boolean,
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const { resourceEntity, choices: c, declarationRevision } = patch;
  const X = { X: labelOf(source, resourceEntity) };
  const prior = previous.findLast(
    (p): p is ResourcePatch =>
      p.kind === patch.kind && p.resourceEntity === resourceEntity,
  );
  if (!c) {
    if (!prior?.choices || prior.declarationRevision !== declarationRevision)
      return {
        cause: 'resourceRevision',
        subject: declarationRevision,
        words: X,
      };
    const slot = previous.find(
      (p): p is SlotPatch =>
        p.kind === 'declareBookingSlot' &&
        p.choices.resource.entityId === resourceEntity,
    );
    return slot
      ? { cause: 'resourceInUse', subject: slot.slotId, words: X }
      : null;
  }
  if (prior?.choices)
    return { cause: 'resourceDeclared', subject: resourceEntity, words: X };
  if (
    resourceRevision(c) !== declarationRevision ||
    canonicalize(c.availability) !==
      canonicalize(availabilityIds(resourceEntity))
  )
    return {
      cause: 'resourceRevision',
      subject: declarationRevision,
      words: X,
    };
  if (c.resource.entityId !== resourceEntity)
    return { cause: 'resourcePair', subject: c.resource.entityId, words: X };
  if (retired) return null;
  const offer = bookingClassTargets(source).find(
    (o) => o.entityId === resourceEntity,
  );
  if (!offer)
    return { cause: 'resourceNotOffered', subject: resourceEntity, words: X };
  if (
    !offer.reads.some(
      (r) =>
        r.queryId === c.resource.queryId &&
        r.readPermission === c.resource.readPermission,
    )
  )
    return { cause: 'resourcePair', subject: c.resource.queryId, words: X };
  if (isClass(source, resourceEntity))
    return { cause: 'resourceIsClass', subject: resourceEntity, words: X };
  if (takenAvailability(source, c))
    return {
      cause: 'resourceTaken',
      subject: c.availability.queryId,
      words: X,
    };
  return null;
}

function mintedAvailability(source: Catalog, r: ResourceChoices) {
  const read = (source.permissions ?? []).find(
    (p) => active(p) && p.permissionId === r.resource.readPermission,
  );
  const detail = source.queries.find(
    (q) => active(q) && q.queryId === r.resource.queryId,
  );
  if (!read || !detail) return null;
  // Its own label, so a grant screen never shows two "Equipment read" rows.
  const permission = {
    ...read,
    permissionId: r.availability.permissionId,
    label: 'See ' + labelOf(source, r.resource.entityId) + ' availability',
  };
  const query = {
    ...detail,
    tier: 'q2',
    queryId: r.availability.queryId,
    permission: ref('permissionReference', r.availability.permissionId),
    selections: ((detail.selections as Row[] | undefined) ?? []).map(
      (s, i) => ({ ...s, selectionId: selectionId(r.resource.entityId, i) }),
    ),
    readModel: {
      capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
      binding: BOOKING_AVAILABILITY_BINDING,
      queries: { resource: ref('queryReference', r.resource.queryId) },
      resultFields: { availability: r.availability.metricId },
    },
  };
  return { permission, query };
}

type Minted = { readonly permission: Row; readonly query: Row };
/** The stored availability rows still grant read on the resource and serve
 * the availability read model under that permission. */
function availabilityIntact(
  permission: Row | undefined,
  query: Row | undefined,
  minted: Minted,
): boolean {
  const same = (a: unknown, b: unknown) => canonicalize(a) === canonicalize(b);
  return (
    !!permission &&
    !!query &&
    active(permission) &&
    active(query) &&
    permission.permissionId === minted.permission.permissionId &&
    permission.action === 'read' &&
    same(permission.resource, minted.permission.resource) &&
    query.queryId === minted.query.queryId &&
    query.tier === 'q2' &&
    same(query.permission, minted.query.permission) &&
    same(query.readModel, minted.query.readModel)
  );
}

const CAPABILITIES = [
  [BOOKING_CAPABILITY, 'appendFact'],
  [BOOKING_AVAILABILITY_CAPABILITY, 'read'],
] as const;

export function applyBookingSlot(
  authored: Row,
  patch: SlotPatch,
  previous: readonly SingleCustomizationPatch[],
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const { slotId, choices: c } = patch;
  const owner = c.owner.entityId,
    resourceEntity = c.resource.entityId;
  const words = {
    Owner: labelOf(source, owner),
    Resource: labelOf(source, resourceEntity),
    X: labelOf(source, resourceEntity),
    role: c.roleLabel,
  };
  if (
    previous.some(
      (p) => p.kind === 'declareBookingSlot' && p.slotId === patch.slotId,
    )
  )
    return { cause: 'slotDeclared', subject: slotId, words };
  if (slotRevision(slotId, c) !== patch.slotRevision)
    return { cause: 'slotRevision', subject: patch.slotRevision, words };
  const derived = bookingSlotIds(owner, c.role);
  if (
    derived.slotId !== slotId ||
    canonicalize(derived.operationIds) !== canonicalize(c.operationIds)
  )
    return { cause: 'slotIds', subject: slotId, words };
  if (owner === resourceEntity)
    return { cause: 'selfBooking', subject: owner, words };
  const declared = previous.findLast(
    (p): p is ResourcePatch =>
      p.kind === 'declareBookableResource' &&
      p.resourceEntity === resourceEntity,
  );
  const r = declared?.choices;
  if (!r)
    return {
      cause: 'resourceUndeclared',
      subject: c.resource.declarationRevision,
      words,
    };
  // Review NOTE 13: a resource made bookable in an earlier change with another
  // hold time and no role yet is bookable; the drafter, which reads only the
  // catalog, assumed the default declaration (chain-aware drafting is owed).
  if (
    declared.declarationRevision !== c.resource.declarationRevision ||
    r.resource.readPermission !== c.resource.readPermission
  )
    return {
      cause: 'resourceMismatch',
      subject: c.resource.declarationRevision,
      words,
    };
  const offers = bookingClassTargets(source);
  const ownerOffer = offers.find((o) => o.entityId === owner);
  if (
    !ownerOffer?.reads.some(
      (q) =>
        q.queryId === c.owner.queryId &&
        q.readPermission === c.owner.readPermission,
    ) ||
    !ownerOffer.writes.includes(c.owner.writePermission)
  )
    return {
      cause: 'ownerNotOffered',
      subject: ownerOffer ? c.owner.writePermission : owner,
      words,
    };
  if (
    !source.entities.some(
      (e) => e.entityId === owner && e.companyOwnership === 'entityOwned',
    )
  )
    return { cause: 'ownerShared', subject: owner, words };
  if (
    !offers
      .find((o) => o.entityId === resourceEntity)
      ?.reads.some(
        (q) =>
          q.queryId === r.resource.queryId &&
          q.readPermission === r.resource.readPermission,
      )
  )
    return {
      cause: 'resourceNotOffered',
      subject: r.resource.readPermission,
      words,
    };
  if (isClass(source, resourceEntity))
    return { cause: 'resourceIsClass', subject: resourceEntity, words };

  const minted = mintedAvailability(source, r)!;
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const first = !previous.some(
    (p) =>
      p.kind === 'declareBookingSlot' &&
      p.choices.resource.entityId === resourceEntity,
  );
  if (first) {
    if (takenAvailability(source, r))
      return {
        cause: 'resourceTaken',
        subject: r.availability.queryId,
        words,
      };
    const requirements = authored.capabilityRequirements as Row[];
    for (const [capabilityId, effect] of CAPABILITIES) {
      const existing = requirements.find(
        (row) => row.capabilityId === capabilityId,
      );
      if (
        existing &&
        (!active(existing) ||
          existing.capabilityVersion !== 1 ||
          existing.supportStatus !== 'supported' ||
          !(existing.declaredEffects as string[]).includes(effect))
      )
        return { cause: 'capability', subject: capabilityId, words };
    }
    for (const [capabilityId, effect] of CAPABILITIES)
      if (!requirements.some((row) => row.capabilityId === capabilityId))
        requirements.push({
          kind: 'capabilityRequirement',
          schemaVersion: 'v6',
          capabilityId,
          capabilityVersion: 1,
          supportStatus: 'supported',
          declaredEffects: [effect],
          requiredProjections: ['operation', 'policy', 'query', 'storage'],
        });
    permissions.push(minted.permission);
    queries.push(minted.query);
  } else {
    const permission = permissions.find(
      (p) => p.permissionId === r.availability.permissionId,
    );
    const query = queries.find((q) => q.queryId === r.availability.queryId);
    // By what matters, not byte equality: a field added to the resource since
    // the first role grows its detail query, never this list (review DEFECT 1).
    if (!availabilityIntact(permission, query, minted))
      return {
        cause: 'availabilityChanged',
        subject: r.availability.queryId,
        words,
      };
  }
  const operations = authored.operations as Row[];
  for (const verb of verbs)
    if (operations.some((op) => op.operationId === c.operationIds[verb]))
      return { cause: 'slotDeclared', subject: c.operationIds[verb], words };
  const module = source.entities.find((e) => e.entityId === owner)!.module;
  for (const verb of verbs)
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId: c.operationIds[verb],
      label: VERB_LABEL[verb] + ' ' + c.roleLabel,
      module,
      permission: ref('permissionReference', c.owner.writePermission),
      readBack: ref('queryReference', c.owner.queryId),
      confirmation: verb === 'hold' ? 'none' : 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', BOOKING_CAPABILITY),
      },
      booking: {
        bindingVersion: 'booking.commitment/v1',
        operation: verb,
        slotId,
        slotRevision: patch.slotRevision,
        declarationRevision: c.resource.declarationRevision,
        ownerEntity: owner,
        resourceEntity,
        ownerReadPermission: c.owner.readPermission,
        resourceReadPermission: c.resource.readPermission,
        kind: 'unit',
        fulfilmentMode: c.fulfilment,
        holdSeconds: r.holdSeconds,
        maxBackdateDays: c.maxBackdateDays,
        unit: 'each',
        scale: 0,
      },
    });
  return null;
}
