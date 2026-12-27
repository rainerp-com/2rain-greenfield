import { createHash } from 'node:crypto';
import {
  BOOKING_CAPABILITY,
  CanonicalIdSchema,
  canonicalize,
} from '@north-star/canonical-model';
import { BILLING_TERMS_CAPABILITY } from '../../canonical-model/src/billing.js';
import { z } from 'zod';
import { takeOffBookingClass } from './booking-take-off.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import { ownerBookingsIds } from './booking-slot.js';

const id: z.ZodType<string, string> = CanonicalIdSchema;
const commitments = ['hold', 'confirm', 'cancel', 'changeInterval'] as const;
const classCommands = [
  'assignUnit',
  'releaseUnit',
  'addMember',
  'removeMember',
  'recordOutage',
] as const;
const commands = [...commitments, ...classCommands] as const;
const endpoint = z.strictObject({
  entityId: id,
  queryId: id,
  readPermission: id,
});
const writer = endpoint.extend({ writePermission: id });
const choices = z.strictObject({
  resource: writer,
  member: endpoint,
  owner: writer,
  operationIds: z.record(z.enum(commands), id),
  holdSeconds: z.int().min(1).max(86400),
});

export const BookingClassPatch = z.strictObject({
  kind: z.literal('declareBookingClass'),
  classEntity: id,
  declarationRevision: id,
  choices: choices.nullable(),
});
type Patch = z.infer<typeof BookingClassPatch>;
type Choices = z.infer<typeof choices>;

const readChoice = z.strictObject({ entityId: id, queryId: id.optional() });
const writeChoice = readChoice.extend({ writePermission: id.optional() });
export const BookingClassDraft = z.strictObject({
  kind: z.literal('declareBookingClass'),
  bookingClass: z.discriminatedUnion('action', [
    z.strictObject({
      action: z.literal('declare'),
      resource: writeChoice,
      member: readChoice,
      owner: writeChoice.optional(),
      holdSeconds: choices.shape.holdSeconds.optional(),
    }),
    z.strictObject({ action: z.literal('retire'), classEntity: id }),
  ]),
});

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[] | undefined;
  operations?: readonly Row[] | undefined;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const target = (ref: unknown) => (ref as Row | undefined)?.targetId;
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;
function stem(entityId: string) {
  return 'custom_booking_' + digest(entityId).slice(0, 24);
}
function commandId(entityId: string, command: string) {
  return (
    ns(entityId) + ':operation.' + stem(entityId) + '_' + command.toLowerCase()
  );
}
function revision(c: Choices) {
  return (
    ns(c.resource.entityId) + ':revision.bc_' + digest(['booking.class/v1', c])
  );
}

/** Project endpoint contracts alone. Authored queries omit their default true filter. */
export function bookingClassTargets(source: Catalog) {
  return source.entities.filter(active).flatMap((entity) => {
    const entityId = String(entity.entityId);
    const permissions = (source.permissions ?? []).filter(
      (p) => active(p) && target(p.resource) === entityId,
    );
    // X17-S4 (amendment 2, H15): the booking-detail get behind
    // `<own>_bookings` is not an owner read offer.
    const bookings = ownerBookingsIds(entityId).permissionId;
    const reads = source.queries
      .filter(
        (q) =>
          active(q) &&
          target(q.permission) !== bookings &&
          q.queryType === 'get' &&
          q.tier === 'q0' &&
          !q.readModel &&
          target(q.sourceEntity) === entityId &&
          (!q.filter ||
            ((q.filter as Row).kind === 'booleanPredicate' &&
              (q.filter as Row).value === true)) &&
          permissions.some(
            (p) =>
              p.action === 'read' && p.permissionId === target(q.permission),
          ),
      )
      .map((q) => ({
        queryId: String(q.queryId),
        readPermission: String(target(q.permission)),
      }));
    if (!reads.length) return [];
    const membershipId = commandId(entityId, 'addMember');
    const held = source.operations?.find(
      (op) => active(op) && op.operationId === membershipId,
    );
    const binding = held?.booking as Row | undefined;
    // The owner's edit permission is the one a person holds to edit the
    // record. Copies that other members made for their own actions (an
    // exact-set root's Hold, Confirm and Cancel; a billing binding's publish)
    // guard those actions only and are never offered as the owner's.
    const copies = new Set(
      (source.operations ?? [])
        .filter(
          (op) =>
            active(op) &&
            ((op.booking as Row | undefined)?.bindingVersion ===
              'booking.exactSet/v1' ||
              ((op.effect as Row | undefined)?.capability as Row | undefined)
                ?.targetId === BILLING_TERMS_CAPABILITY),
        )
        .map((op) => String(target(op.permission))),
    );
    return [
      {
        entityId,
        label: String(entity.label),
        reads,
        writes: permissions
          .filter(
            (p) => p.action === 'update' && !copies.has(String(p.permissionId)),
          )
          .map((p) => String(p.permissionId)),
        ...(binding?.bindingVersion === 'booking.class/v1' &&
          binding.resourceEntity === entityId && {
            declarationRevision: String(binding.declarationRevision),
          }),
      },
    ];
  });
}
export type BookingClassTarget = ReturnType<typeof bookingClassTargets>[number];

export function draftBookingClass(
  offers: readonly BookingClassTarget[],
  input: unknown,
): Patch {
  const { bookingClass: draft } = BookingClassDraft.parse(input);
  if (draft.action === 'retire') {
    const current = offers.find(
      (o) => o.entityId === draft.classEntity,
    )?.declarationRevision;
    if (!current)
      throw new Error(
        'Choose an active reservable class: ' + draft.classEntity,
      );
    return {
      kind: 'declareBookingClass',
      classEntity: draft.classEntity,
      declarationRevision: current,
      choices: null,
    };
  }
  function read(choice: z.infer<typeof readChoice>) {
    const matches = offers
      .find((o) => o.entityId === choice.entityId)
      ?.reads.filter((r) => !choice.queryId || r.queryId === choice.queryId);
    if (matches?.length !== 1)
      throw new Error('Choose one offered detail query for ' + choice.entityId);
    return { entityId: choice.entityId, ...matches[0]! };
  }
  function write(choice: z.infer<typeof writeChoice>) {
    const matches = offers
      .find((o) => o.entityId === choice.entityId)
      ?.writes.filter(
        (p) => !choice.writePermission || p === choice.writePermission,
      );
    if (matches?.length !== 1)
      throw new Error(
        'Choose one offered update permission for ' + choice.entityId,
      );
    return { ...read(choice), writePermission: matches[0]! };
  }
  const classEntity = draft.resource.entityId;
  const c = choices.parse({
    resource: write(draft.resource),
    member: read(draft.member),
    owner: write(draft.owner ?? draft.resource),
    holdSeconds: draft.holdSeconds ?? 900,
    operationIds: Object.fromEntries(
      commands.map((command) => [command, commandId(classEntity, command)]),
    ),
  });
  return {
    kind: 'declareBookingClass',
    classEntity,
    choices: c,
    declarationRevision: revision(c),
  };
}

/** Match a retirement only to the immediately preceding declaration on this class. */
export function retiredBookingClasses(chain: readonly CustomizationPatch[]) {
  const latest = new Map<string, Patch>();
  const retired = new Set<Patch>();
  for (const change of chain)
    for (const p of change.kind === 'changeSet' ? change.patches : [change]) {
      if (p.kind !== 'declareBookingClass') continue;
      const previous = latest.get(p.classEntity);
      if (
        !p.choices &&
        previous?.choices &&
        previous.declarationRevision === p.declarationRevision
      )
        retired.add(previous);
      latest.set(p.classEntity, p);
    }
  return retired;
}

/**
 * WRITTEN-AT-APPLY-1: limits to a stage that were opened again before the
 * class of their role was taken off. The class is passed over when the chain
 * is made again (a platform upgrade), so they are too: they left nothing.
 */
export function openedClassLimits(
  chain: readonly CustomizationPatch[],
  retired: ReadonlySet<SingleCustomizationPatch>,
): ReadonlySet<SingleCustomizationPatch> {
  const declared = new Map<string, Patch>();
  const limits = new Map<string, SingleCustomizationPatch>();
  const passed = new Set<SingleCustomizationPatch>();
  for (const change of chain)
    for (const p of change.kind === 'changeSet' ? change.patches : [change]) {
      if (p.kind === 'declareBookingClass')
        declared.set(
          `${ns(p.classEntity)}:slot.${stem(p.classEntity)}_reservation`,
          p,
        );
      if (p.kind !== 'limitBookingStates') continue;
      const limit = limits.get(p.slotId);
      const of = declared.get(p.slotId);
      if (!p.choices && limit && of && retired.has(of))
        passed.add(limit).add(p);
      if (p.choices) limits.set(p.slotId, p);
      else limits.delete(p.slotId);
    }
  return passed;
}

const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
/** Return the stable ID whose released contract prevents applying the member. */
export function applyBookingClass(
  authored: Row,
  patch: Patch,
  previous: readonly SingleCustomizationPatch[],
  retired: boolean,
): string | null {
  const { classEntity, choices: c, declarationRevision } = patch;
  const prior = previous.findLast(
    (p): p is Patch => p.kind === patch.kind && p.classEntity === classEntity,
  );
  if (!c) {
    if (!prior?.choices || prior.declarationRevision !== declarationRevision)
      return declarationRevision;
    takeOffBookingClass(authored, prior as never);
    return null;
  }
  if (
    prior?.choices ||
    c.resource.entityId !== classEntity ||
    revision(c) !== declarationRevision
  )
    return declarationRevision;
  for (const command of commands)
    if (c.operationIds[command] !== commandId(classEntity, command))
      return c.operationIds[command];
  if (retired) return null;

  const source = authored as unknown as Catalog;
  const offers = bookingClassTargets(source);
  for (const end of [c.resource, c.member, c.owner]) {
    const offer = offers.find((o) => o.entityId === end.entityId);
    if (!offer) return end.entityId;
    const query = offer.reads.find((q) => q.queryId === end.queryId);
    if (!query) return end.queryId;
    if (query.readPermission !== end.readPermission) return end.readPermission;
    if (
      'writePermission' in end &&
      !offer.writes.includes(String(end.writePermission))
    )
      return String(end.writePermission);
  }
  const operations = authored.operations as Row[];
  const occupied = operations.find(
    (op) =>
      active(op) &&
      (op.booking as Row | undefined)?.resourceEntity === classEntity,
  );
  if (occupied) {
    // BOOKING-SLOT slice 2 (§4 class bridge): a type a role books by named
    // record is refused in plain words, the operation ID appended.
    const b = occupied.booking as Row;
    if (b.kind === 'unit' && b.ownerEntity !== classEntity)
      return (
        String(
          source.entities.find((e) => e.entityId === classEntity)?.label ??
            classEntity,
        ) +
        ' is booked by named record; a type is booked either by class or by named record, not both. (' +
        String(occupied.operationId) +
        ')'
      );
    return String(occupied.operationId);
  }
  const requirements = authored.capabilityRequirements as Row[];
  const existing = requirements.find(
    (r) => r.capabilityId === BOOKING_CAPABILITY,
  );
  if (
    existing &&
    (!active(existing) ||
      existing.capabilityVersion !== 1 ||
      existing.supportStatus !== 'supported' ||
      !(existing.declaredEffects as string[]).includes('appendFact'))
  )
    return BOOKING_CAPABILITY;
  if (!existing)
    requirements.push({
      kind: 'capabilityRequirement',
      schemaVersion: 'v6',
      capabilityId: BOOKING_CAPABILITY,
      capabilityVersion: 1,
      supportStatus: 'supported',
      declaredEffects: ['appendFact'],
      requiredProjections: ['operation', 'policy', 'query', 'storage'],
    });
  for (const command of commands) {
    const operationId = c.operationIds[command];
    if (operations.some((op) => op.operationId === operationId))
      return operationId;
    const membership = command === 'addMember' || command === 'removeMember';
    const owner = membership ? c.resource : c.owner;
    const isClass = (classCommands as readonly string[]).includes(command);
    const local =
      stem(classEntity) + (membership ? '_membership' : '_reservation');
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId,
      module: source.entities.find((e) => e.entityId === owner.entityId)!
        .module,
      permission: ref('permissionReference', owner.writePermission),
      readBack: ref('queryReference', owner.queryId),
      confirmation: command === 'hold' ? 'none' : 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', BOOKING_CAPABILITY),
      },
      booking: {
        bindingVersion: isClass ? 'booking.class/v1' : 'booking.commitment/v1',
        operation: command,
        declarationRevision,
        slotId: ns(classEntity) + ':slot.' + local,
        slotRevision: ns(classEntity) + ':revision.' + local,
        kind: 'class',
        resourceEntity: classEntity,
        resourceReadPermission: c.resource.readPermission,
        ownerEntity: owner.entityId,
        ownerReadPermission: owner.readPermission,
        ...(isClass && {
          memberEntity: c.member.entityId,
          memberReadPermission: c.member.readPermission,
        }),
        fulfilmentMode: 'scheduled',
        maxBackdateDays: 0,
        holdSeconds: c.holdSeconds,
        unit: 'each',
        scale: 0,
      },
    });
  }
  return null;
}
