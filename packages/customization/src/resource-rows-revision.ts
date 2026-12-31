import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  BOOKING_WINDOW_BINDING,
  BOOKING_WINDOW_CAPABILITY,
  CalendarAxisSchema,
  CanonicalIdSchema,
  SURFACE_SLOTS,
  SurfaceTimelineSchema,
  TimelineBodySchema,
  canonicalize,
  normalizeApplicationPackage,
  timelineDigest,
  timelineProblem,
  type BoardSource,
  type TimelineBody,
} from '@north-star/canonical-model';
import { collectionOffer, type BoardCheck } from './board-revision.js';
import { linkTarget } from './apply/editor.js';
import {
  availabilityIds,
  bookingStem,
  ownerBookingsIds,
} from './booking-slot.js';
import type { SingleCustomizationPatch } from './patch.js';

/**
 * X17-S4 slice 4a (docs/design-notes/X17-S4.md §1): a contextual Calendar
 * whose rows are the resources an owner's declared unit roles book. It writes
 * `calendarResourceRows` with booking-slot sources only, and mints or verifies
 * by catalog presence the owner's booking-detail get and one window Q2 per
 * (owner, resource type). No writer, no migration, no permission.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const RESOURCE_ROWS_MAX = 20;
const minted = z.strictObject({
  detail: z.strictObject({ queryId: id, permissionId: id }),
  windows: z
    .array(z.strictObject({ resourceEntity: id, queryId: id, metricId: id }))
    .max(RESOURCE_ROWS_MAX),
});
export const CalendarResourceRowsRevisionSchema = SurfaceTimelineSchema.extend({
  kind: z.literal('addCalendarResourceRowsRevision'),
  schemaVersion: z.literal('v6'),
  version: z.literal(1),
  surfaceId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(240),
  lifecycle: z.enum(['active', 'retired']),
  minted,
});
export type ResourceRowsRevision = z.infer<
  typeof CalendarResourceRowsRevisionSchema
>;
export const ResourceRowsChoicesSchema = z.strictObject({
  axis: CalendarAxisSchema,
  factFieldIds: z.array(id).max(3),
  source: z.strictObject({
    kind: z.literal('slots'),
    slotIds: z.array(id).min(1).max(RESOURCE_ROWS_MAX),
  }),
});
export type ResourceRowsChoices = z.infer<typeof ResourceRowsChoicesSchema>;

export const RESOURCE_ROWS_REFUSALS = {
  revision:
    'This calendar was drafted against an older version; draft it again.',
  identity: 'The calendar identity or predecessor has changed.',
  noList: 'Choose a List of {Owner} with an accessible Record.',
  slotUnknown:
    'The role “{role}” is not declared on {Owner}; declare it first.',
  slotOtherOwner:
    'Every row comes from a role of {Owner}; “{role}” belongs to {Other}.',
  slotDuplicate: 'Each role appears on the calendar once.',
  slotChanged:
    'The role “{role}” now books a different record type; draft the calendar again.',
  tooMany:
    'A calendar shows 1 to 20 roles; {Owner} has {n}, so choose up to 20.',
  noBookings:
    '{Owner} has no bookings list; publish its roles again with booking buttons first.',
  axis: "A calendar of booked roles uses the company's business calendar.",
  typeMixed: 'Two roles that book {Resource} must use the same row title.',
  windowTaken:
    '{Resource} already has a day list for {Owner} that no calendar of this kind recorded.',
  windowChanged:
    'The day list for {Resource} on {Owner} was changed outside this member.',
  detailTaken:
    '{Owner} already has a booking-details read that no calendar of this kind recorded.',
  detailChanged:
    'The booking details read for {Owner} was changed outside this member.',
  facts: 'Choose up to three distinct facts from this List.',
  inUseBySet:
    'The set “{set}” uses this calendar to choose resources; add another calendar that shows its roles first.',
  capability:
    'This app already declares booking in a way this change cannot reuse.',
} as const;
export type ResourceRowsRefusal = keyof typeof RESOURCE_ROWS_REFUSALS;
export interface ResourceRowsProblem {
  readonly cause: ResourceRowsRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** One sentence with the blocking ID appended, as `bookingSlotMessage`. */
export function resourceRowsMessage(problem: ResourceRowsProblem): string {
  let text: string = RESOURCE_ROWS_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

type Row = Record<string, unknown>;
type Catalog = BoardSource & {
  entities?: readonly Row[];
  permissions?: readonly Row[];
  capabilityRequirements?: readonly Row[];
};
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
const same = (a: unknown, b: unknown) =>
  canonicalize(a ?? null) === canonicalize(b ?? null);
const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities?.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

/** §1.3: the owner's booking-detail get, behind the existing `<own>_bookings`. */
export function bookingDetailIds(ownerEntity: string) {
  const at = (kind: string) =>
    ns(ownerEntity) + ':' + kind + '.' + bookingStem(ownerEntity);
  return {
    queryId: at('query') + '_booking_detail',
    permissionId: ownerBookingsIds(ownerEntity).permissionId,
    selectionId: at('selection') + '_booking_detail_0',
  };
}
/** §1.3: one window Q2 per (owner, resource type), in the owner's namespace. */
export function bookingWindowIds(ownerEntity: string, resourceEntity: string) {
  const stem = bookingStem(ownerEntity) + '_' + bookingStem(resourceEntity);
  const at = (kind: string) => ns(ownerEntity) + ':' + kind + '.' + stem;
  return {
    resourceEntity,
    queryId: at('query') + '_diary',
    metricId: at('metric') + '_diary',
    selectionPrefix: at('selection') + '_diary_',
  };
}

/** A declared unit role: an active unit Hold in the catalog, in slot order. */
interface DeclaredRole {
  slotId: string;
  ownerEntity: string;
  resourceEntity: string;
  roleLabel: string;
}
function declaredRoles(source: Catalog): DeclaredRole[] {
  const roles: DeclaredRole[] = [];
  for (const op of source.operations ?? []) {
    const b = op.booking as Row | undefined;
    if (
      !active(op) ||
      b?.bindingVersion !== 'booking.commitment/v1' ||
      b.operation !== 'hold' ||
      b.kind !== 'unit' ||
      roles.some((r) => r.slotId === b.slotId)
    )
      continue;
    const label = String(op.label ?? b.slotId);
    roles.push({
      slotId: String(b.slotId),
      ownerEntity: String(b.ownerEntity),
      resourceEntity: String(b.resourceEntity),
      roleLabel: label.startsWith('Hold ') ? label.slice(5) : label,
    });
  }
  return roles;
}
/** The owner's `<own>_bookings` read exists (a v2+ role published it). */
const hasBookings = (source: Catalog, ownerEntity: string) =>
  active(
    (source.permissions ?? []).find(
      (p) => p.permissionId === ownerBookingsIds(ownerEntity).permissionId,
    ),
  );
/** H7: one predicate for the drafter and apply. */
function roleProblem(
  source: Catalog,
  role: DeclaredRole | undefined,
  slotId: string,
  ownerEntity: string,
  roleLabel: string,
): ResourceRowsProblem | null {
  const Owner = labelOf(source, ownerEntity);
  if (!role)
    return {
      cause: 'slotUnknown',
      subject: slotId,
      words: { Owner, role: roleLabel },
    };
  if (role.ownerEntity !== ownerEntity)
    return {
      cause: 'slotOtherOwner',
      subject: slotId,
      words: {
        Owner,
        role: role.roleLabel,
        Other: labelOf(source, role.ownerEntity),
      },
    };
  return null;
}

/** The owner's List offering a Calendar frame (the first active one). */
function ownerList(source: Catalog, ownerEntity: string) {
  for (const s of source.surfaces) {
    if (!s.list || !active(s)) continue;
    const offer = collectionOffer(source, String(s.surfaceId));
    if (offer?.frame.entityId === ownerEntity) return offer;
  }
  return null;
}

/** The resource's row source: its list and title (the slot's link list),
 * and the get its availability read already serves. */
function resourceSource(source: Catalog, resourceEntity: string) {
  const link = linkTarget(source as unknown as Row, resourceEntity);
  const availability = source.queries.find(
    (q) => q.queryId === availabilityIds(resourceEntity).queryId && active(q),
  );
  const get = target(
    (availability?.readModel as { queries?: Row } | undefined)?.queries
      ?.resource,
  );
  const field = source.fields?.find((f) => f.fieldId === link?.fieldId);
  const fieldType = (field?.fieldType as { kind?: string } | undefined)?.kind;
  if (!link || !get || !fieldType) return null;
  return {
    resourceEntityId: resourceEntity,
    resourceListQueryId: link.queryId,
    resourceGetQueryId: get,
    resourceTitle: { fieldId: link.fieldId, fieldType },
  };
}

export interface ResourceRowsView {
  surfaceId: string;
  revisionId: string;
  label: string;
  lifecycle: string;
  body: TimelineBody;
  minted: ResourceRowsRevision['minted'];
}
export interface ResourceRowsTarget {
  entityId: string;
  ownerLabel: string;
  listSurfaceId: string | null;
  roles: { slotId: string; roleLabel: string; resource: string }[];
  facts: { fieldId: string; label: string }[];
  views: { surfaceId: string; label: string; lifecycle: string }[];
}

/** Owners with declared unit roles, their roles and offered facts (§1.5). */
export function resourceRowsTargets(source: Catalog): ResourceRowsTarget[] {
  const roles = declaredRoles(source);
  const owners = [...new Set(roles.map((r) => r.ownerEntity))];
  return owners.map((entityId) => {
    const offer = ownerList(source, entityId);
    return {
      entityId,
      ownerLabel: labelOf(source, entityId),
      listSurfaceId: offer?.frame.listSurfaceId ?? null,
      roles: roles
        .filter((r) => r.ownerEntity === entityId)
        .map((r) => ({
          slotId: r.slotId,
          roleLabel: r.roleLabel,
          resource: labelOf(source, r.resourceEntity),
        })),
      facts: (offer?.facts ?? []).map((f) => ({
        fieldId: f.fieldId,
        label: f.label,
      })),
      views: rowsViews(source, entityId).map((v) => ({
        surfaceId: v.surfaceId,
        label: v.label,
        lifecycle: v.lifecycle,
      })),
    };
  });
}

function rowsViews(source: Catalog, ownerEntity?: string) {
  return source.surfaces.flatMap((s) => {
    const rows = s.calendarResourceRows as
      | {
          body: TimelineBody;
          revisionId: string;
          minted?: ResourceRowsRevision['minted'];
        }
      | undefined;
    return rows &&
      (!ownerEntity || rows.body.entityId === ownerEntity) &&
      String(s.surfaceId).includes(':surface.custom_timeline_')
      ? [
          {
            surfaceId: String(s.surfaceId),
            label: String(s.label),
            lifecycle: String(s.lifecycle ?? 'active'),
            revisionId: rows.revisionId,
            body: rows.body,
          },
        ]
      : [];
  });
}

/** §1.2: the body is produced from the owner List's frame and the roles. */
export function resourceRowsBodyFor(
  source: Catalog,
  ownerEntity: string,
  choices: ResourceRowsChoices,
):
  | { body: TimelineBody; minted: ResourceRowsRevision['minted'] }
  | ResourceRowsProblem {
  const Owner = labelOf(source, ownerEntity);
  const offer = ownerList(source, ownerEntity);
  if (!offer)
    return { cause: 'noList', subject: ownerEntity, words: { Owner } };
  if (choices.axis.kind !== 'companyBusinessCalendar')
    return { cause: 'axis', subject: ownerEntity, words: { Owner } };
  const roles = declaredRoles(source);
  if (choices.source.slotIds.length > RESOURCE_ROWS_MAX)
    return {
      cause: 'tooMany',
      subject: ownerEntity,
      words: { Owner, n: String(choices.source.slotIds.length) },
    };
  if (new Set(choices.source.slotIds).size !== choices.source.slotIds.length)
    return { cause: 'slotDuplicate', subject: ownerEntity, words: { Owner } };
  const sources: TimelineBody['sources'] = [];
  const windows: ResourceRowsRevision['minted']['windows'] = [];
  const titles = new Map<string, string>();
  for (const slotId of choices.source.slotIds) {
    const role = roles.find((r) => r.slotId === slotId);
    const problem = roleProblem(source, role, slotId, ownerEntity, slotId);
    if (problem || !role) return problem!;
    if (!hasBookings(source, ownerEntity))
      return { cause: 'noBookings', subject: slotId, words: { Owner } };
    const resource = resourceSource(source, role.resourceEntity);
    const Resource = labelOf(source, role.resourceEntity);
    if (!resource)
      return {
        cause: 'windowChanged',
        subject: availabilityIds(role.resourceEntity).queryId,
        words: { Owner, Resource },
      };
    const key = canonicalize(resource);
    if (
      titles.has(role.resourceEntity) &&
      titles.get(role.resourceEntity) !== key
    )
      return {
        cause: 'typeMixed',
        subject: role.resourceEntity,
        words: { Resource },
      };
    titles.set(role.resourceEntity, key);
    const w = bookingWindowIds(ownerEntity, role.resourceEntity);
    if (!windows.some((x) => x.resourceEntity === role.resourceEntity))
      windows.push({
        resourceEntity: w.resourceEntity,
        queryId: w.queryId,
        metricId: w.metricId,
      });
    sources.push({
      ...resource,
      kind: 'bookingSlot',
      version: 1,
      slotId,
      roleLabel: role.roleLabel,
      windowQueryId: w.queryId,
    });
  }
  const facts = choices.factFieldIds.flatMap((fid) =>
    offer.facts
      .filter((f) => f.fieldId === fid)
      .map(({ fieldId, fieldType }) => ({ fieldId, fieldType })),
  );
  if (
    facts.length !== choices.factFieldIds.length ||
    new Set(choices.factFieldIds).size !== facts.length
  )
    return { cause: 'facts', subject: ownerEntity, words: { Owner } };
  const detail = bookingDetailIds(ownerEntity);
  return {
    body: TimelineBodySchema.parse({
      ...offer.frame,
      version: 1,
      sources,
      axis: choices.axis,
      facts,
    }),
    minted: {
      detail: { queryId: detail.queryId, permissionId: detail.permissionId },
      windows,
    },
  };
}

export const resourceRowsChoices = (
  body: TimelineBody,
): ResourceRowsChoices => ({
  axis: body.axis,
  factFieldIds: body.facts.map((f) => f.fieldId),
  source: {
    kind: 'slots',
    slotIds: body.sources.flatMap((s) =>
      s.kind === 'bookingSlot' ? [s.slotId] : [],
    ),
  },
});

/** The rows a body relies on: the detail get, then one window per resource
 * type in slot order of first appearance. */
export function mintedFor(body: TimelineBody): ResourceRowsRevision['minted'] {
  const detail = bookingDetailIds(body.entityId);
  const windows: ResourceRowsRevision['minted']['windows'] = [];
  for (const s of body.sources) {
    if (windows.some((w) => w.resourceEntity === s.resourceEntityId)) continue;
    const w = bookingWindowIds(body.entityId, s.resourceEntityId);
    windows.push({
      resourceEntity: w.resourceEntity,
      queryId: w.queryId,
      metricId: w.metricId,
    });
  }
  return {
    detail: { queryId: detail.queryId, permissionId: detail.permissionId },
    windows,
  };
}

export const ResourceRowsDraft = z.strictObject({
  kind: z.literal('addCalendarResourceRowsRevision'),
  label: z.string().trim().min(1).max(240),
  surface: id.optional(),
  entity: id.optional(),
  slotIds: z.array(id).min(1).optional(),
  factFieldIds: z.array(id).max(3).optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
});

/**
 * §1.5: the default rows are every declared unit role of the owner in slot
 * order; above 20 the drafter refuses and never truncates. Naming an existing
 * rows calendar (`surface`) revises it; a role it lacks is appended.
 */
export function draftResourceRowsRevision(
  authored: Readonly<Row>,
  input: unknown,
): ResourceRowsRevision {
  const d = ResourceRowsDraft.parse(input);
  const source = authored as unknown as Catalog;
  const prior = d.surface
    ? rowsViews(source).find((v) => v.surfaceId === d.surface)
    : undefined;
  if (d.surface && !prior)
    throw new Error('Choose an existing resource-row calendar: ' + d.surface);
  const ownerEntity = prior?.body.entityId ?? d.entity;
  if (!ownerEntity)
    throw new Error('Choose the owner record type or an existing calendar.');
  if (d.lifecycle === 'retired') {
    if (!prior)
      throw new Error('Choose an existing resource-row calendar to remove.');
    return CalendarResourceRowsRevisionSchema.parse({
      kind: 'addCalendarResourceRowsRevision',
      schemaVersion: 'v6',
      version: 1,
      surfaceId: prior.surfaceId,
      revisionId: randomUUID(),
      predecessor: prior.revisionId,
      body: prior.body,
      resultDigest: timelineDigest(prior.body),
      label: d.label,
      lifecycle: 'retired',
      minted: mintedFor(prior.body),
    });
  }
  const owned = declaredRoles(source)
    .filter((r) => r.ownerEntity === ownerEntity)
    .map((r) => r.slotId);
  let slotIds = d.slotIds ?? owned;
  if (prior) {
    const kept = resourceRowsChoices(prior.body).source.slotIds;
    slotIds = [...kept, ...slotIds.filter((s) => !kept.includes(s))];
  }
  if (slotIds.length > RESOURCE_ROWS_MAX)
    throw new Error(
      resourceRowsMessage({
        cause: 'tooMany',
        subject: ownerEntity,
        words: {
          Owner: labelOf(source, ownerEntity),
          n: String(slotIds.length),
        },
      }),
    );
  if (!slotIds.length)
    throw new Error(
      resourceRowsMessage({
        cause: 'slotUnknown',
        subject: ownerEntity,
        words: { Owner: labelOf(source, ownerEntity), role: '—' },
      }),
    );
  const built = resourceRowsBodyFor(source, ownerEntity, {
    axis: { kind: 'companyBusinessCalendar' },
    factFieldIds:
      d.factFieldIds ?? (prior ? prior.body.facts.map((f) => f.fieldId) : []),
    source: { kind: 'slots', slotIds },
  });
  if ('cause' in built) throw new Error(resourceRowsMessage(built));
  return CalendarResourceRowsRevisionSchema.parse({
    kind: 'addCalendarResourceRowsRevision',
    schemaVersion: 'v6',
    version: 1,
    surfaceId:
      prior?.surfaceId ??
      ns(built.body.listSurfaceId) + ':surface.custom_timeline_' + randomUUID(),
    revisionId: randomUUID(),
    predecessor: prior?.revisionId ?? null,
    body: built.body,
    resultDigest: timelineDigest(built.body),
    label: d.label,
    lifecycle: 'active',
    minted: built.minted,
  });
}

/** §1.3: the detail get, a plain Q0 get with one title selection. */
function mintDetail(source: Catalog, body: TimelineBody): Row | null {
  const owner = source.queries.find(
    (q) => q.queryId === body.getQueryId && active(q),
  );
  const title = (owner?.selections as Row[] | undefined)?.find(
    (s) => target(s.field) === body.title.fieldId,
  );
  if (!owner || !title) return null;
  const ids = bookingDetailIds(body.entityId);
  const { readModel: _readModel, ...plain } = owner;
  void _readModel;
  return {
    ...plain,
    queryId: ids.queryId,
    permission: ref('permissionReference', ids.permissionId),
    selections: [{ ...title, selectionId: ids.selectionId, orderKey: 10 }],
  };
}
/** §1.3: the window Q2, a copy of the resource list as the fixture copies it. */
function mintWindow(
  source: Catalog,
  body: TimelineBody,
  s: Extract<TimelineBody['sources'][number], { kind: 'bookingSlot' }>,
): Row | null {
  const list = source.queries.find(
    (q) => q.queryId === s.resourceListQueryId && active(q),
  );
  if (!list) return null;
  const w = bookingWindowIds(body.entityId, s.resourceEntityId);
  const { readModel: _readModel, ...plain } = list;
  void _readModel;
  return {
    ...plain,
    queryId: w.queryId,
    tier: 'q2',
    permission: ref(
      'permissionReference',
      availabilityIds(s.resourceEntityId).permissionId,
    ),
    selections: ((list.selections as Row[] | undefined) ?? []).map((x, i) => ({
      ...x,
      selectionId: w.selectionPrefix + String(i),
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_WINDOW_CAPABILITY),
      binding: BOOKING_WINDOW_BINDING,
      queries: {
        resource: ref('queryReference', s.resourceListQueryId),
        resourceGet: ref('queryReference', s.resourceGetQueryId),
        owner: ref('queryReference', body.getQueryId),
        detail: ref('queryReference', bookingDetailIds(body.entityId).queryId),
      },
      resultFields: { segments: w.metricId },
    },
  };
}
/**
 * Confirm item 1: the meaning check `availabilityIntact` makes. Both rows
 * active; permission id, read action and resource; query id, tier, type,
 * source, company scope, parameters, permission and read model. No
 * selections: a field added later grows the copied list, never this row.
 */
function intact(
  permissions: readonly Row[],
  query: Row | undefined,
  expected: Row,
  resourceEntity: string,
): boolean {
  const permissionId = target(expected.permission)!;
  const permission = permissions.find((p) => p.permissionId === permissionId);
  return (
    active(permission) &&
    active(query) &&
    permission.action === 'read' &&
    target(permission.resource) === resourceEntity &&
    query.queryId === expected.queryId &&
    query.tier === expected.tier &&
    query.queryType === expected.queryType &&
    same(query.sourceEntity, expected.sourceEntity) &&
    same(query.legalEntityScope, expected.legalEntityScope) &&
    same(query.parameters, expected.parameters) &&
    same(query.permission, expected.permission) &&
    same(query.readModel, expected.readModel)
  );
}

/** Sets on the owner with any active root, and the slots of their latest revision. */
function setsOn(source: Catalog, ownerEntity: string) {
  const sets = new Map<string, { slots: string[]; label: string }>();
  for (const op of source.operations ?? []) {
    const b = op.booking as Row | undefined;
    if (
      !active(op) ||
      b?.bindingVersion !== 'booking.exactSet/v1' ||
      b.ownerEntity !== ownerEntity
    )
      continue;
    const key = String(b.setId);
    const slots = (b.slots as string[] | undefined) ?? [];
    const seen = sets.get(key);
    if (!seen || slots.length > seen.slots.length)
      sets.set(key, {
        slots,
        label: String(op.label ?? key).replace(
          /^(?:Hold|Confirm|Cancel|Change times of) /u,
          '',
        ),
      });
  }
  return sets;
}
const covers = (body: TimelineBody, slots: readonly string[]) =>
  slots.every((slot) =>
    body.sources.some((s) => s.kind === 'bookingSlot' && s.slotId === slot),
  );

export function applyResourceRowsRevision(
  authored: Row,
  patch: ResourceRowsRevision,
  previous: readonly SingleCustomizationPatch[],
  check: BoardCheck,
): ResourceRowsProblem | null {
  const source = authored as unknown as Catalog & { surfaces: Row[] };
  const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
  const owner = body.entityId;
  const Owner = labelOf(source, owner);
  const words = { Owner };
  const current = source.surfaces.find((s) => s.surfaceId === surfaceId);
  const prior = current?.calendarResourceRows as
    { body: TimelineBody; revisionId: string } | undefined;
  if (
    previous.some(
      (p) =>
        p.kind === 'addCalendarResourceRowsRevision' &&
        p.revisionId === revisionId,
    ) ||
    timelineDigest(body) !== resultDigest ||
    body.sources.some((s) => s.kind !== 'bookingSlot')
  )
    return { cause: 'revision', subject: revisionId, words };
  if (
    !surfaceId.startsWith(
      ns(body.listSurfaceId) + ':surface.custom_timeline_',
    ) ||
    (current && (!prior || prior.body.listSurfaceId !== body.listSurfaceId)) ||
    (prior?.revisionId ?? null) !== predecessor ||
    (patch.lifecycle === 'retired' &&
      (!prior || timelineDigest(prior.body) !== resultDigest))
  )
    return { cause: 'identity', subject: surfaceId, words };
  const detailIds = bookingDetailIds(owner);
  const expectedWindows = mintedFor(body).windows;
  for (const s of body.sources)
    if (
      s.kind === 'bookingSlot' &&
      s.windowQueryId !== bookingWindowIds(owner, s.resourceEntityId).queryId
    )
      return { cause: 'revision', subject: s.windowQueryId, words };
  if (!same(patch.minted, mintedFor(body)))
    return { cause: 'revision', subject: revisionId, words };
  const full = patch.lifecycle === 'active' && check !== 'identity';
  if (full) {
    if (body.axis.kind !== 'companyBusinessCalendar')
      return { cause: 'axis', subject: surfaceId, words };
    const roles = declaredRoles(source);
    for (const s of body.sources) {
      if (s.kind !== 'bookingSlot') continue;
      const role = roles.find((r) => r.slotId === s.slotId);
      const problem = roleProblem(source, role, s.slotId, owner, s.roleLabel);
      if (problem || !role) return problem!;
      // H12: a role whose resource type changed under the calendar.
      if (role.resourceEntity !== s.resourceEntityId)
        return {
          cause: 'slotChanged',
          subject: s.slotId,
          words: { role: role.roleLabel },
        };
    }
    if (!hasBookings(source, owner))
      return { cause: 'noBookings', subject: detailIds.permissionId, words };
    if (check === 'authoring') {
      const built = resourceRowsBodyFor(
        source,
        owner,
        resourceRowsChoices(body),
      );
      if ('cause' in built) return built;
      if (
        built.body.listSurfaceId !== body.listSurfaceId ||
        timelineDigest(built.body) !== resultDigest
      )
        return { cause: 'revision', subject: revisionId, words };
    }
  }
  // inUseBySet (amendment 1): a retire, or a revision dropping a role, may not
  // leave a set with any active root without a covering rows view.
  if (check !== 'identity' && prior) {
    const dropping =
      patch.lifecycle === 'retired' ||
      !covers(body, resourceRowsChoices(prior.body).source.slotIds);
    if (dropping)
      for (const [setId, set] of setsOn(source, owner)) {
        if (!covers(prior.body, set.slots)) continue;
        const covered = rowsViews(source, owner).some((v) =>
          v.surfaceId === surfaceId
            ? patch.lifecycle === 'active' && covers(body, set.slots)
            : v.lifecycle === 'active' && covers(v.body, set.slots),
        );
        if (!covered)
          return {
            cause: 'inUseBySet',
            subject: setId,
            words: { set: set.label },
          };
      }
  }
  // Mint or verify by catalog presence, in a fixed order (amendment 11).
  const permissions = (source.permissions ?? []) as Row[];
  const queries = source.queries as Row[];
  const recorded = (queryId: string) =>
    previous.some(
      (p) =>
        p.kind === 'addCalendarResourceRowsRevision' &&
        (p.minted.detail.queryId === queryId ||
          p.minted.windows.some((w) => w.queryId === queryId)),
    );
  const rows: {
    row: Row | null;
    resource: string;
    queryId: string;
    resourceLabel?: string;
    detail: boolean;
  }[] = [
    {
      row: mintDetail(source, body),
      resource: owner,
      queryId: detailIds.queryId,
      detail: true,
    },
    ...expectedWindows.map((w) => ({
      row: mintWindow(
        source,
        body,
        body.sources.find(
          (s) => s.resourceEntityId === w.resourceEntity,
        ) as Extract<TimelineBody['sources'][number], { kind: 'bookingSlot' }>,
      ),
      resource: w.resourceEntity,
      queryId: w.queryId,
      resourceLabel: labelOf(source, w.resourceEntity),
      detail: false,
    })),
  ];
  for (const r of rows) {
    const present = queries.find((q) => q.queryId === r.queryId);
    const Resource = r.resourceLabel ?? Owner;
    if (!present) {
      if (!r.row)
        return {
          cause: r.detail ? 'detailChanged' : 'windowChanged',
          subject: r.queryId,
          words: { Owner, Resource },
        };
      if (
        r.detail &&
        !active(
          permissions.find((p) => p.permissionId === detailIds.permissionId),
        )
      )
        return { cause: 'noBookings', subject: detailIds.permissionId, words };
      queries.push(r.row);
      continue;
    }
    if (!full) continue;
    const ok =
      !!r.row &&
      intact(permissions, present, r.row, r.resource) &&
      (!r.detail || (present.selections as Row[] | undefined)?.length === 1);
    if (!ok)
      return {
        cause: r.detail
          ? recorded(r.queryId)
            ? 'detailChanged'
            : 'detailTaken'
          : recorded(r.queryId)
            ? 'windowChanged'
            : 'windowTaken',
        subject: r.queryId,
        words: { Owner, Resource },
      };
  }
  const requirements = (source.capabilityRequirements ?? []) as Row[];
  const existing = requirements.find(
    (row) => row.capabilityId === BOOKING_WINDOW_CAPABILITY,
  );
  if (
    existing &&
    full &&
    (!active(existing) ||
      existing.capabilityVersion !== 1 ||
      existing.supportStatus !== 'supported' ||
      !(existing.declaredEffects as string[]).includes('read'))
  )
    return { cause: 'capability', subject: BOOKING_WINDOW_CAPABILITY, words };
  if (!existing) requirements.push(WINDOW_REQUIREMENT());
  if (!writeRowsSurface(source, patch, current))
    return { cause: 'noList', subject: body.listSurfaceId, words };
  // The final gate: the compiler's own check (§1.4).
  if (full) {
    // The compiler's own check, on the normalized model (authored rows omit
    // their defaults: lifecycle, the true filter). A model that does not
    // normalize is refused here rather than thrown.
    let problem: string | null;
    try {
      problem = timelineProblem(
        normalizeApplicationPackage(authored) as unknown as BoardSource,
        body,
      );
    } catch {
      problem = surfaceId;
    }
    if (problem) {
      const named = body.sources.find((s) =>
        [
          s.resourceEntityId,
          s.resourceListQueryId,
          s.resourceGetQueryId,
          s.resourceTitle.fieldId,
          s.kind === 'bookingSlot' ? s.windowQueryId : '',
          s.kind === 'bookingSlot' ? s.slotId : '',
        ].includes(problem!),
      );
      return {
        cause: 'windowChanged',
        subject: problem,
        words: {
          Owner,
          Resource: named ? labelOf(source, named.resourceEntityId) : Owner,
        },
      };
    }
  }
  return null;
}

/**
 * SHOP-PLAN-1: the booking diary of a resource type for a plan that takes
 * booked time off. The same two reads the rows calendar makes, with the same
 * IDs, behind the same existing permissions; one already there is verified.
 * The owner is `preferred` when it books the resource, else the first that
 * does. Null: no role of the resource has its bookings list.
 */
export function bookingDiary(
  source: Catalog,
  resourceEntity: string,
  preferred: string,
): {
  readonly row: NonNullable<ReturnType<typeof resourceSource>>;
  readonly queryId: string;
  /** Both reads `ensure` adds: the owner's bookings and the diary. */
  readonly queryIds: readonly string[];
  /** Adds what is missing; the ID of a read that is there but differs. */
  readonly ensure: () => string | null;
} | null {
  const owners = [
    ...new Set(
      declaredRoles(source)
        .filter((r) => r.resourceEntity === resourceEntity)
        .map((r) => r.ownerEntity)
        .sort(),
    ),
  ];
  const owner = [
    ...owners.filter((o) => o === preferred),
    ...owners.filter((o) => o !== preferred),
  ].find((o) => hasBookings(source, o) && ownerList(source, o));
  const row = resourceSource(source, resourceEntity);
  if (!owner || !row) return null;
  const { frame } = ownerList(source, owner)!;
  const body = { ...frame, sources: [] } as unknown as TimelineBody;
  const slot = { ...row } as Parameters<typeof mintWindow>[2];
  return {
    row,
    queryId: bookingWindowIds(owner, resourceEntity).queryId,
    queryIds: [
      bookingDetailIds(owner).queryId,
      bookingWindowIds(owner, resourceEntity).queryId,
    ],
    ensure: () => {
      const queries = source.queries as Row[];
      const permissions = (source.permissions ?? []) as Row[];
      for (const [minted, entity] of [
        [mintDetail(source, body), owner],
        [mintWindow(source, body, slot), resourceEntity],
      ] as const) {
        if (!minted) return resourceEntity;
        const present = queries.find((q) => q.queryId === minted.queryId);
        if (!present) queries.push(minted);
        else if (!intact(permissions, present, minted, entity))
          return String(minted.queryId);
      }
      return requireBookingWindow(source);
    },
  };
}
/**
 * WRITTEN-AT-APPLY-1: the reads a plan had added and no plan needs any more,
 * once it is retired or plans something else. What a rows calendar recorded
 * stays. Where the chain is made again the earlier plan added none.
 */
export function takeOffDiaries(
  source: Catalog,
  had: readonly string[],
  needed: ReadonlySet<string>,
  previous: readonly SingleCustomizationPatch[],
): void {
  const off = new Set(
    had.filter(
      (queryId) =>
        !needed.has(queryId) &&
        !previous.some(
          (p) =>
            p.kind === 'addCalendarResourceRowsRevision' &&
            (p.minted.detail.queryId === queryId ||
              p.minted.windows.some((w) => w.queryId === queryId)),
        ),
    ),
  );
  if (!off.size) return;
  const design = source as unknown as {
    queries: Row[];
    capabilityRequirements?: Row[];
  };
  design.queries = design.queries.filter((q) => !off.has(String(q.queryId)));
  const asked = design.queries.some(
    (q) =>
      (
        (q.readModel as Row | undefined)?.capability as
          { targetId?: string } | undefined
      )?.targetId === BOOKING_WINDOW_CAPABILITY,
  );
  if (!asked && design.capabilityRequirements)
    design.capabilityRequirements = design.capabilityRequirements.filter(
      (r) => r.capabilityId !== BOOKING_WINDOW_CAPABILITY,
    );
}
/** The app reads booking diaries, or the ID that stands in the way. */
function requireBookingWindow(source: Catalog): string | null {
  const requirements = (source.capabilityRequirements ?? []) as Row[];
  const existing = requirements.find(
    (row) => row.capabilityId === BOOKING_WINDOW_CAPABILITY,
  );
  if (!existing) {
    requirements.push(WINDOW_REQUIREMENT());
    return null;
  }
  return active(existing) &&
    existing.capabilityVersion === 1 &&
    existing.supportStatus === 'supported' &&
    (existing.declaredEffects as string[]).includes('read')
    ? null
    : BOOKING_WINDOW_CAPABILITY;
}
const WINDOW_REQUIREMENT = (): Row => ({
  kind: 'capabilityRequirement',
  schemaVersion: 'v6',
  capabilityId: BOOKING_WINDOW_CAPABILITY,
  capabilityVersion: 1,
  supportStatus: 'supported',
  declaredEffects: ['read'],
  requiredProjections: ['operation', 'policy', 'query', 'storage'],
});

/**
 * The surface: the bytes of `applyCalendarRevision`, rows in place of
 * calendar. Shared with `addTimelineViewRevision` (TIMELINE-VIEW slice 1).
 * False when neither the owner List nor the current surface has content.
 */
export function writeRowsSurface(
  source: { surfaces: Row[] },
  patch: {
    surfaceId: string;
    label: string;
    lifecycle: string;
    revisionId: string;
    predecessor: string | null;
    resultDigest: string;
    body: TimelineBody;
  },
  current: Row | undefined,
): boolean {
  const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
  const list = source.surfaces.find((s) => s.surfaceId === body.listSurfaceId);
  const slotContent = (surface: Row | undefined) =>
    (surface?.slots as { content: unknown }[] | undefined)?.[0]?.content;
  const content = slotContent(list) ?? slotContent(current);
  if (!content) return false;
  const local = surfaceId.split(':surface.')[1];
  const entry = (
    (list ?? current)?.workspace as { entry?: unknown } | undefined
  )?.entry;
  const next = {
    kind: 'surfaceDefinition',
    schemaVersion: 'v6',
    archetype: 'calendar',
    surfaceId,
    label: patch.label,
    lifecycle: patch.lifecycle,
    module: list?.module ?? current?.module,
    dataSource: {
      kind: 'queryReference',
      schemaVersion: 'v6',
      targetId: body.listQuery.queryId,
    },
    workspace: {
      membership: 'contextual',
      ownerSurfaceId: body.listSurfaceId,
      ...(entry ? { entry } : {}),
    },
    slots: SURFACE_SLOTS.calendar.map((slot, index) => ({
      kind: 'surfaceSlot',
      schemaVersion: 'v6',
      slot,
      orderKey: 10 * (index + 1),
      slotId: ns(surfaceId) + ':slot.' + local + '_' + slot.toLowerCase(),
      content,
    })),
    statusRoles: [],
    calendarResourceRows: { body, revisionId, predecessor, resultDigest },
  };
  if (current) source.surfaces[source.surfaces.indexOf(current)] = next;
  else source.surfaces.push(next);
  return true;
}
