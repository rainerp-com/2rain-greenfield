import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  BOOKING_CAPABILITY,
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_WINDOW_CAPABILITY,
  BOOKING_WINDOW_BINDING,
  BOOKING_USAGE_CAPABILITY,
  BOOKING_USAGE_BINDING,
  SURFACE_SLOTS,
  timelineDigest,
  type TimelineBody,
  type TimelineSource,
} from '../../packages/canonical-model/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';

export const businesses = [
  {
    job: 'Repair',
    resources: ['Test unit', 'Service truck', 'Technician'],
    positions: [0, 0, 1, 2, 2],
    poolSlot: 3,
  },
  {
    job: 'Delivery',
    resources: ['Forklift', 'Box truck', 'Picker driver'],
    positions: [0, 1, 2],
  },
  {
    job: 'Machining run',
    resources: ['Mill', 'Fixture', 'Machinist'],
    positions: [0, 1, 2],
  },
  {
    job: 'Pickup',
    resources: ['Tractor', 'Trailer', 'Driver'],
    positions: [0, 1, 2],
  },
  {
    job: 'Service visit',
    resources: ['Van', 'Lift', 'Installer'],
    positions: [0, 1, 2, 2],
  },
];
export const local = (name: string) =>
  'custom_' + name.toLowerCase().replaceAll(' ', '_');
export const id = (kind: string, name: string) =>
  'northstar.app:' + kind + '.' + name;
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});
const stableUuid = (key: string) =>
  createHash('md5')
    .update(key)
    .digest('hex')
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/u, '$1-$2-4$3-8$4-$5');
export function dispatchDefinition(
  business = businesses[0]!,
  base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>,
  /** X17 slice 2: the person type is tenant-shared, as a linked worker is. */
  options: { readonly sharedWorker?: boolean } = {},
) {
  // The timeline fixtures predate the staff-role declaration, whose surface
  // floor would otherwise sit above the timeline floor they assert.
  delete base.staffRoles;
  type Row = Record<string, unknown>;
  const job = local(business.job),
    types = business.resources.map(local);
  const entity = (name: string) => id('entity', name),
    query = (name: string) => id('query', name),
    perm = (name: string) => id('permission', name);
  const patches: Parameters<typeof applyCustomizationPatches>[1] = [
    {
      kind: 'addRecordType',
      label: business.job,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Start day', type: 'date' },
        { label: 'End day', type: 'date' },
      ],
    },
    ...business.resources.map((label, index) => ({
      kind: 'addRecordType' as const,
      label,
      ...(index === 2 &&
        !options.sharedWorker && { companyOwnership: 'entityOwned' as const }),
      fields: [
        { label: 'Name', type: 'text' as const, required: true },
        {
          label: 'Condition',
          type: 'choice' as const,
          required: true,
          options: ['Ready', 'Offline'],
        },
      ],
    })),
    {
      kind: 'addLink',
      label: 'Station',
      entity: entity(job),
      target: entity(types[0]!),
    },
  ];
  const applied = applyCustomizationPatches(base, patches);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? [] : applied),
  );
  const authored = applied.authored;
  authored.package = base.package;
  const list = (k: string) => authored[k] as Row[];
  const by = (collection: string, key: string, value: string) => {
    const row = list(collection).find((r) => r[key] === value);
    assert.ok(row, value);
    return row;
  };
  const field = (name: string, suffix = 'name') => ({
    fieldId: id('field', name + '_' + suffix),
    fieldType: 'textFieldType',
  });
  const permission = (key: string, copy: string) =>
    list('permissions').push({
      ...by('permissions', 'permissionId', perm(copy)),
      permissionId: perm(key),
    });
  const copyQuery = (
    baseId: string,
    newId: string,
    permissionId: string,
    extra: Row = {},
  ) => {
    const original = by('queries', 'queryId', query(baseId));
    list('queries').push({
      ...original,
      ...extra,
      queryId: query(newId),
      permission: ref('permissionReference', perm(permissionId)),
      selections: (original.selections as Row[]).map((s, i) => ({
        ...s,
        selectionId: id('selection', newId + '_' + i),
      })),
    });
  };
  for (const c of [
    BOOKING_CAPABILITY,
    BOOKING_AVAILABILITY_CAPABILITY,
    BOOKING_WINDOW_CAPABILITY,
  ])
    list('capabilityRequirements').push({
      kind: 'capabilityRequirement',
      schemaVersion: 'v6',
      capabilityId: c,
      capabilityVersion: 1,
      supportStatus: 'supported',
      declaredEffects: [c === BOOKING_CAPABILITY ? 'appendFact' : 'read'],
      requiredProjections: ['operation', 'policy', 'query', 'storage'],
    });
  permission(job + '_booking_detail', job + '_read');
  copyQuery(job + '_get', job + '_booking_detail', job + '_booking_detail');
  const resources = types.map((name) => {
    const resource = {
      resourceEntityId: entity(name),
      resourceListQueryId: query(name + '_list'),
      resourceGetQueryId: query(name + '_get'),
      resourceTitle: field(name),
    };
    permission(name + '_availability', name + '_read');
    copyQuery(name + '_get', name + '_availability', name + '_availability', {
      tier: 'q2',
      readModel: {
        capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
        binding: BOOKING_AVAILABILITY_BINDING,
        queries: {
          resource: ref('queryReference', resource.resourceGetQueryId),
        },
        resultFields: { availability: id('metric', name + '_availability') },
      },
    });
    copyQuery(name + '_list', name + '_diary', name + '_availability', {
      tier: 'q2',
      readModel: {
        capability: ref('capabilityReference', BOOKING_WINDOW_CAPABILITY),
        binding: BOOKING_WINDOW_BINDING,
        queries: {
          resource: ref('queryReference', resource.resourceListQueryId),
          resourceGet: ref('queryReference', resource.resourceGetQueryId),
          owner: ref('queryReference', query(job + '_get')),
          detail: ref('queryReference', query(job + '_booking_detail')),
        },
        resultFields: { segments: id('metric', name + '_diary') },
      },
    });
    return resource;
  });
  let poolBooking: Row | undefined;
  const sources = business.positions.map((index, i) => {
    const name = types[index]!,
      resource = resources[index]!,
      slotId = id('slot', job + '_assignment_' + i);
    for (const op of ['hold', 'confirm', 'cancel']) {
      const operation = {
        kind: 'operationDefinition',
        schemaVersion: 'v6',
        tier: 'o1',
        operationId: id('operation', job + '_' + op + '_' + i),
        module: by('entities', 'entityId', entity(job)).module,
        permission: ref('permissionReference', perm(job + '_update')),
        readBack: ref('queryReference', query(job + '_get')),
        confirmation: op === 'hold' ? 'none' : 'humanRequired',
        effect: {
          kind: 'registeredCapabilityEffect',
          schemaVersion: 'v6',
          capability: ref('capabilityReference', BOOKING_CAPABILITY),
        },
        booking: {
          bindingVersion: 'booking.commitment/v1',
          operation: op,
          slotId,
          slotRevision: id('revision', job + '_assignment_' + i),
          declarationRevision: id('revision', name),
          ownerEntity: entity(job),
          resourceEntity: entity(name),
          ownerReadPermission: perm(job + '_read'),
          resourceReadPermission: perm(name + '_read'),
          resourceBlocks: {
            fieldId: id('field', name + '_condition'),
            values: [id('option', name + '_condition_offline')],
          },
          kind: 'unit',
          fulfilmentMode: 'scheduled',
          holdSeconds: 900,
          maxBackdateDays: 0,
          unit: 'each',
          scale: 0,
        },
      };
      list('operations').push(operation);
      if (i === business.poolSlot && op === 'hold') {
        poolBooking = {
          ...operation.booking,
          kind: 'pool',
          declarationRevision: id('revision', name + '_pool'),
        };
        list('operations').push({
          ...operation,
          operationId: id('operation', job + '_hold_pool_' + i),
          booking: poolBooking,
        });
      }
    }
    return {
      ...resource,
      kind: 'bookingSlot' as const,
      version: 1 as const,
      slotId,
      roleLabel: business.resources[index]!,
      windowQueryId: query(name + '_diary'),
    };
  });
  const owner = by('surfaces', 'surfaceId', id('surface', job + '_list'));
  const collection = {
    version: 1 as const,
    entityId: entity(job),
    recordSurfaceId: id('surface', job + '_detail'),
    listSurfaceId: String(owner.surfaceId),
    title: field(job),
    facts: [],
    listQuery: {
      queryId: query(job + '_list'),
      tier: 'q0' as const,
      companyScope: 'exactlyOne' as const,
    },
    getQueryId: query(job + '_get'),
    axis: { kind: 'companyBusinessCalendar' as const },
  };
  const make = (
    suffix: string,
    label: string,
    sources: TimelineBody['sources'],
  ) => {
    const name = job + '_' + suffix,
      surfaceId = id('surface', name),
      body = { ...collection, sources };
    const calendarResourceRows = {
      body,
      revisionId: stableUuid(name),
      predecessor: null,
      resultDigest: timelineDigest(body),
    };
    list('surfaces').push({
      kind: 'surfaceDefinition',
      schemaVersion: 'v6',
      archetype: 'calendar',
      surfaceId,
      label,
      lifecycle: 'active',
      module: owner.module,
      dataSource: owner.dataSource,
      workspace: {
        membership: 'contextual',
        ownerSurfaceId: owner.surfaceId,
        entry: (owner.workspace as Row).entry,
      },
      slots: SURFACE_SLOTS.calendar.map((slot, i) => ({
        kind: 'surfaceSlot',
        schemaVersion: 'v6',
        slot,
        orderKey: 10 * (i + 1),
        slotId: id('slot', name + '_' + slot.toLowerCase()),
        content: (owner.slots as Row[])[0]!.content,
      })),
      statusRoles: [],
      calendarResourceRows,
    });
    return { surfaceId, calendarResourceRows };
  };
  const desk = make('timeline', 'Dispatch day', sources);
  const rel = list('relations').find(
    (r) =>
      (r.sourceEntity as Row).targetId === entity(job) &&
      (r.targetEntity as Row).targetId === resources[0]!.resourceEntityId,
  )!;
  const s: TimelineSource = {
    ...resources[0]!,
    kind: 'relatedInterval',
    version: 1,
    relationId: String(rel.relationId),
    interval: {
      kind: 'pair',
      start: { fieldId: field(job, 'start_day').fieldId, granularity: 'date' },
      end: { fieldId: field(job, 'end_day').fieldId, granularity: 'date' },
      endConvention: 'inclusiveCivil',
      boundaryRule: 'ADR-0083-A1',
    },
  };
  const ordinary = make('calendar_rows', 'Station schedule', [s]);
  return { authored, job, types, sources, desk, ordinary, poolBooking };
}
/**
 * X17 slice 2 ("My jobs"): the person type is the release's account link
 * target, shared across companies, and the job List gains an "All jobs" view
 * and a "My jobs" view kept to the viewer's booked person slots. Every ID is
 * the business's own, so five unrelated definitions exercise one mechanism.
 */
export function myJobsDefinition(business = businesses[0]!, pageSize = 50) {
  const definition = dispatchDefinition(business, undefined, {
    sharedWorker: true,
  });
  const { authored, job, types, sources } = definition;
  type Row = Record<string, unknown>;
  const worker = id('entity', types[2]!);
  for (const entity of authored.entities as Row[]) {
    if (entity.accountLinkTarget) delete entity.accountLinkTarget;
    if (entity.entityId === worker) entity.accountLinkTarget = {};
  }
  const personSlots = sources
    .filter((source) => source.resourceEntityId === worker)
    .map((source) => source.slotId);
  const surface = (authored.surfaces as Row[]).find(
    (s) => s.surfaceId === id('surface', job + '_list'),
  )!;
  const slots = surface.slots as Row[];
  slots.splice(1, 0, {
    ...slots[0]!,
    slot: 'savedViews',
    slotId: id('slot', job + '_list_saved_views'),
    orderKey: 15,
  });
  const list = surface.list as Row;
  list.pageSize = pageSize;
  const allView = id('view', job + '_all');
  const mine = id('view', job + '_mine');
  list.views = [
    { viewId: allView, label: 'All jobs', orderKey: 10, filters: [] },
    {
      viewId: mine,
      label: 'My jobs',
      orderKey: 20,
      filters: [],
      membership: {
        window: ref('queryReference', id('query', types[2] + '_diary')),
        slots: personSlots,
      },
    },
  ];
  return { ...definition, worker, personSlots, allView, mine };
}

export function exactSetDefinition(business = businesses[0]!) {
  const definition = dispatchDefinition(business);
  const { authored, job, sources } = definition;
  const operations = authored.operations as Record<string, unknown>[];
  type Row = Record<string, unknown>;
  const list = (key: string) => authored[key] as Row[];
  const getId = id('query', job + '_get');
  const usage = id('query', job + '_usage');
  const detail = list('queries').find((q) => q.queryId === getId)!;
  list('capabilityRequirements').push({
    ...list('capabilityRequirements').find(
      (c) => c.capabilityId === BOOKING_WINDOW_CAPABILITY,
    )!,
    capabilityId: BOOKING_USAGE_CAPABILITY,
  });
  list('queries').push({
    ...detail,
    queryId: usage,
    tier: 'q2',
    permission: ref(
      'permissionReference',
      id('permission', job + '_booking_detail'),
    ),
    selections: (detail.selections as Row[]).map((s, i) => ({
      ...s,
      selectionId: id('selection', job + '_usage_' + i),
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', getId) },
      resultFields: { usage: id('metric', job + '_usage') },
    },
  });
  for (const verb of ['hold', 'confirm', 'cancel']) {
    const memberOperations = sources.map((_, i) =>
      id('operation', job + '_' + verb + '_' + String(i)),
    );
    const root = operations.find(
      (op) => op.operationId === memberOperations[0],
    )!;
    const permissionId = id('permission', job + '_set_' + verb);
    const permissions = authored.permissions as Record<string, unknown>[];
    permissions.push({
      ...permissions.find(
        (p) => p.permissionId === id('permission', job + '_update'),
      )!,
      permissionId,
    });
    operations.push({
      ...root,
      permission: ref('permissionReference', permissionId),
      operationId: id('operation', job + '_set_' + verb),
      label: {
        hold: 'Hold resources',
        confirm: 'Confirm resources',
        cancel: 'Cancel resources',
      }[verb],
      confirmation: 'humanRequired',
      booking: {
        ...(root.booking as Record<string, unknown>),
        bindingVersion: 'booking.exactSet/v1',
        setId: id('set', job),
        setRevision: id('revision', job + '_set'),
        usageQueryId: usage,
        availabilityQueries: business.positions.map((index) =>
          id('query', definition.types[index] + '_availability'),
        ),
        memberOperations,
        slots: sources.map((s) => s.slotId),
      },
    });
  }
  // Swap stays an individual command on a set member (the third position).
  const permissions = authored.permissions as Record<string, unknown>[];
  const stewardPermission = id('permission', job + '_set_steward');
  permissions.push({
    ...permissions.find(
      (p) => p.permissionId === id('permission', job + '_update'),
    )!,
    permissionId: stewardPermission,
    action: 'transition',
  });
  const third = operations.find(
    (op) => op.operationId === id('operation', job + '_cancel_2'),
  )!;
  operations.push({
    ...third,
    operationId: id('operation', job + '_swap_2'),
    booking: {
      ...(third.booking as Record<string, unknown>),
      bindingVersion: 'booking.fulfilment/v1',
      operation: 'swap',
      stewardPermission,
      maxCorrectionAgeDays: 0,
    },
  });
  return definition;
}

export const dispatchRelease = (
  authored: Record<string, unknown>,
  previous: unknown = JSON.parse(
    readFileSync('apps/web/release/app.compiled.json', 'utf8'),
  ),
) =>
  nextPlatformRelease(previous, authored, customPermissionBindings(authored));
