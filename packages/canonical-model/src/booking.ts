import { followsRole } from './booking-kind.js';
import {
  BookingOperationBinding,
  type BookingResourceBlocks,
  type ResourceEligibility,
} from './booking-binding-schema.js';
export {
  BookingOperationBinding,
  BookingResourceBlocks,
  BookingResourcePlan,
  BookingResourceEligibility,
  MAX_BOOKING_BACKDATE_DAYS,
} from './booking-binding-schema.js';
import {
  anyOfTextEqualities,
  inspectPredicateForExecution,
} from './predicate-kernel.js';
import { PROGRESS_REMAINING_CAPABILITY } from './progress-reader.js';
import { isTimeEntriesRead } from './time-clock.js';
import { isWorkLogRead } from './work-log.js';
import { z } from 'zod';
import { selects } from './engine-role-source.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import {
  registerEngineFactProvider,
  type EngineFactDeclaration,
} from './engine-facts.js';
import {
  PauseReason,
  registerServiceUseProvider,
  SERVICE_USE_SNAPSHOT_VERSION,
  type ServiceUseProvider,
  type ServiceUseSnapshot,
} from './service-evidence.js';

export const BOOKING_CAPABILITY = 'northstar.booking:capability.commitments';
export const BOOKING_USAGE_CAPABILITY =
  'northstar.booking:capability.owner_usage';
export const BOOKING_USAGE_BINDING =
  'northstar.booking:protocol.owner_usage_v1';
export const BOOKING_USAGE_QUERY_READER = 5;
/** BOOKING-2: which bookable records are free over a window, or how much of a
 * pool remains. A Q2 get on the resource entity; the highest query feature. */
export const BOOKING_AVAILABILITY_CAPABILITY =
  'northstar.booking:capability.availability';
export const BOOKING_AVAILABILITY_BINDING =
  'northstar.booking:protocol.availability_v1';
export const BOOKING_AVAILABILITY_QUERY_READER = 8;
/** Extra candidates one availability read may name beside its anchor record. */
export const BOOKING_AVAILABILITY_MAX_AMONG = 15;
export const BOOKING_WINDOW_CAPABILITY =
  'northstar.booking:capability.resource_window';
export const BOOKING_WINDOW_BINDING =
  'northstar.booking:protocol.resource_window_v1';
export const BOOKING_WINDOW_QUERY_READER = 17;
const BOOKING_READ_CAPABILITIES: Readonly<Record<string, string>> = {
  [BOOKING_USAGE_CAPABILITY]: 'owner',
  [BOOKING_WINDOW_CAPABILITY]: 'resource',
  [BOOKING_AVAILABILITY_CAPABILITY]: 'resource',
};
export const BOOKING_OPERATION_READER = 5;
export const BOOKING_FULFILMENT_READER = 6;
/** G19: a class kind or a class command in the operation catalog. It tops the
 * operation ladder, so a reader below it refuses a class binding by name. */
export const BOOKING_CLASS_OPERATION_READER = 18;
export const BOOKING_RESOURCE_BLOCK_OPERATION_READER = 22;
export const BOOKING_RESOURCE_BLOCK_QUERY_READER = 11;
export const BOOKING_ELIGIBILITY_OPERATION_READER = 23;
export const BOOKING_ELIGIBILITY_QUERY_READER = 12;

export const BOOKING_EXACT_SET_OPERATION_READER = 44;
/** BOOKING-SLOT-UI slice 3 (§2.1 reader floor 3, §3.6): a booking operation
 * that carries a state limit needs the executor and `booking_apply` that
 * evaluate it; an older reader would ignore the limit silently. */
export const BOOKING_STATE_LIMIT_OPERATION_READER = 110;
/** RESOURCE-ALLOCATION-1: a limited role whose Hold carries
 * `releaseOutsideStates` refuses its owner's move out of the allowed states
 * while a booking in the role is live; a runtime below this rung would run the
 * move and strand the booking, so a release declaring one asks for it. */
export const BOOKING_RELEASE_OPERATION_READER = 131;
/** RESOURCE-ALLOCATION-1 (review fix): a unit Hold carrying `resourcePlan`
 * (working calendar, days off, capacity, overbooking) needs the booking
 * writer's plan trigger (migration 0197); an older runtime would book outside
 * the calendar or past the capacity silently. */
export const BOOKING_PLAN_OPERATION_READER = 132;
/** UNIT-EXCHANGE-1: an Exchange that also moves stock needs a runtime that
 * posts both units' transfers with it (migration 0254); an older one would
 * send the booking alone, which the pairing check refuses at commit. */
export const BOOKING_EXCHANGE_OPERATION_READER = 163;
/** HIRE-RIGHT-1: a blocking status that lets a later booking be made
 * (`resourceBlocks.later`) needs migration 0292; an older runtime would go on
 * refusing it without a word of why. */
export const BOOKING_LATER_OPERATION_READER = 215;
/** HIRE-CORRECT-1: a correction of a hand-over or return that also corrects
 * stock needs a runtime that posts its transfers with it; an older one would
 * send the booking alone, which the pairing check refuses at commit. */
export const BOOKING_CORRECTION_OPERATION_READER = 205;
/** PAUSE-RENT-1: a role that records when its unit did not work. The key that
 * bounds its operations, the end of a pause and the pauses of the live read
 * need migration 0282; an older runtime would refuse the key unnamed. */
export const BOOKING_PAUSE_OPERATION_READER = 195;
/** LOST-UNIT-1B: a role whose unit can be lost. Its two operations need
 * migration 0347; an older runtime would refuse the key unnamed. */
export const BOOKING_LOSS_OPERATION_READER = 254;
/** KIND-COUNT-1: a kind whose picked member is booked by name (`chooseUnit`)
 * needs migration 0352; an older runtime would refuse the command unnamed, and
 * would count things that have not arrived. */
export const BOOKING_KIND_OPERATION_READER = 260;
/** RENT-STOPS-1: a role whose unit is collected before it is back. The key and
 * the reason need migration 0356; an older runtime would refuse the key
 * unnamed, and could not read that reason in a charge. */
export const BOOKING_MOMENTS_OPERATION_READER = 262;
/** GOING-OUT-1: a role that goes out after its booked end with a new one needs
 * migration 0397; an older runtime would refuse the key unnamed. */
export const BOOKING_LATE_END_OPERATION_READER = 279;
/** ROUTES-3B: a set whose times change together, or whose roles book what a
 * link names, needs migration 0478; an older runtime would refuse the act
 * unnamed, and would hold a role that its record names nothing for. */
export const BOOKING_SET_TIMES_OPERATION_READER = 416;
/** PICK-1: a role whose Hold fills in itself what the company chose needs
 * migration 0562; an older runtime would refuse the key unnamed. */
export const BOOKING_MAKES_OPERATION_READER = 429;
export const hasBookingMakes = (revision: unknown): boolean => {
  const operations = (revision as { readonly operations?: unknown } | null)
    ?.operations;
  return (
    (Array.isArray(operations) &&
      operations.some(
        (op: { readonly booking?: { readonly makes?: unknown } } | null) =>
          op?.booking?.makes !== undefined,
      )) ||
    hasBookingAtOnce(revision)
  );
};
/** A button whose later step takes up the booking that its first one holds. An
 * older runtime looked for that booking before there was one. */
const hasBookingAtOnce = (revision: unknown): boolean => {
  interface Step {
    readonly operation?: { readonly targetId?: unknown };
    readonly bindings?: readonly {
      readonly value?: { readonly source?: unknown };
    }[];
  }
  const { operations, surfaces } = (revision ?? {}) as {
    readonly operations?: readonly {
      readonly operationId?: unknown;
      readonly booking?: { readonly operation?: unknown };
    }[];
    readonly surfaces?: readonly {
      readonly composition?: {
        readonly actions?: readonly { readonly steps?: readonly Step[] }[];
      };
    }[];
  };
  const holds = (step: Step | undefined) =>
    operations?.some(
      ({ operationId, booking }) =>
        booking?.operation === 'hold' &&
        operationId === step?.operation?.targetId,
    ) ?? false;
  return (surfaces ?? []).some(({ composition }) =>
    (composition?.actions ?? []).some(
      ({ steps }) =>
        (steps ?? [])
          .slice(1)
          .some(({ bindings }) =>
            (bindings ?? []).some(({ value }) => value?.source === 'booking'),
          ) && holds(steps?.[0]),
    ),
  );
};
export const hasBookingSetTimes = (revision: unknown): boolean => {
  const operations = (revision as { readonly operations?: unknown } | null)
    ?.operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (op: { readonly booking?: Record<string, unknown> } | null) =>
        op?.booking?.bindingVersion === 'booking.exactSet/v1' &&
        (op.booking.operation === 'changeInterval' ||
          op.booking.links !== undefined),
    )
  );
};
/** Whether a role of the design does. */
export const hasLateEnd = (revision: unknown): boolean => {
  const operations = (revision as { readonly operations?: unknown } | null)
    ?.operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (op: { readonly booking?: { readonly lateEnd?: unknown } } | null) =>
        op?.booking?.lateEnd === true,
    )
  );
};
/** The commands a state limit applies to; Cancel is never limited (C1). */
export const BOOKING_LIMITED_COMMANDS: readonly string[] = Object.freeze([
  'hold',
  'confirm',
  'changeInterval',
]);

/**
 * BOOKING-SLOT-UI §3.6.2: the one precondition shape a booking operation may
 * carry besides `true`: any of a list of states of one lifecycle field. Read
 * by the predicate kernel (the one owner of predicate dispatch); `null` is
 * `true`, `undefined` is any other shape (refused by the compiler and, in SQL,
 * `booking.unsupportedBinding`).
 */
export function bookingStateLimit(
  precondition: unknown,
):
  | { readonly fieldId: string; readonly states: readonly string[] }
  | null
  | undefined {
  const read = anyOfTextEqualities(precondition);
  return read && { fieldId: read.fieldId, states: read.values };
}

/** Any booking operation (a retired one too: a preceding reader still
 * strict-parses it) of a definition or catalog that carries a state limit. */
export function hasBookingStateLimit(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      op.precondition !== undefined &&
      bookingStateLimit(op.precondition) !== null,
  );
}
/** Any active booking operation of a definition or catalog that asks its
 * owner to release the role outside the allowed states. */
export function hasBookingRelease(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      op.booking.releaseOutsideStates !== undefined,
  );
}

/** Any operation of a definition or catalog carrying a resource plan. */
export function hasBookingPlan(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      (op.booking.resourcePlan !== undefined ||
        op.booking.overbook !== undefined),
  );
}

/** Any operation of a definition or catalog that exchanges a stocked unit. */
export function hasStockedExchange(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      op.booking.operation === 'swap' &&
      op.booking.stock !== undefined,
  );
}

/** HIRE-CORRECT-1: any that corrects what was recorded of a stocked unit. */
export function hasStockedCorrection(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      op.booking.operation === 'correctActuals' &&
      op.booking.stock !== undefined,
  );
}

/** Any operation of a definition or catalog that records pauses and only them. */
export function hasBookingPauses(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) &&
      record(op.booking) &&
      op.booking.records !== undefined &&
      op.booking.records !== 'losses' &&
      op.booking.records !== 'moments',
  );
}

/** RENT-STOPS-1: any that records a collection, or puts a moment right. */
export function hasBookingMoments(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) && record(op.booking) && op.booking.records === 'moments',
  );
}

/** LOST-UNIT-1B: any that says a booked unit is lost, or takes that back. */
export function hasBookingLosses(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) => record(op) && record(op.booking) && op.booking.records === 'losses',
  );
}

/** Any operation of a definition or catalog that names what was asked by kind. */
export function hasBookingKindChoice(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.operations)) return false;
  return (value.operations as unknown[]).some(
    (op) =>
      record(op) && record(op.booking) && op.booking.operation === 'chooseUnit',
  );
}

export interface BookingReleaseGuard {
  readonly slotId: string;
  readonly holdOperationId: string;
  readonly stateFieldId: string;
  readonly states: readonly string[];
}

/**
 * RESOURCE-ALLOCATION-1: the roles of `ownerEntity` whose Hold carries
 * `releaseOutsideStates` and a state limit, read from a pinned catalog. A move
 * of the owner to a state of `stateFieldId` outside `states` must find no
 * live booking in `slotId` (the interpreter asks the booking writer's tables).
 */
export function bookingReleaseGuards(
  catalog: unknown,
  ownerEntity: string,
): readonly BookingReleaseGuard[] {
  if (!record(catalog) || !Array.isArray(catalog.operations)) return [];
  const guards: BookingReleaseGuard[] = [];
  for (const op of catalog.operations as unknown[]) {
    if (
      !record(op) ||
      op.lifecycle !== 'active' ||
      !record(op.booking) ||
      op.booking.releaseOutsideStates !== true ||
      op.booking.ownerEntity !== ownerEntity ||
      typeof op.booking.slotId !== 'string' ||
      typeof op.operationId !== 'string'
    )
      continue;
    const limit = bookingStateLimit(op.precondition);
    if (!limit) continue;
    guards.push({
      slotId: op.booking.slotId,
      holdOperationId: op.operationId,
      stateFieldId: limit.fieldId,
      states: limit.states,
    });
  }
  return guards;
}

export function hasBookingExactSet(value: unknown): boolean {
  return bookingCatalogTerms(value).some(
    ([, b]) => record(b) && b.bindingVersion === 'booking.exactSet/v1',
  );
}

const classBinding = (binding: unknown) =>
  typeof binding === 'object' &&
  binding !== null &&
  (('kind' in binding && binding.kind === 'class') ||
    ('bindingVersion' in binding &&
      binding.bindingVersion === 'booking.class/v1'));

/** A class kind or a class command anywhere in the catalog (G19). */
export function hasBookingClasses(value: unknown): boolean {
  return bookingCatalogTerms(value).some(([, binding]) =>
    classBinding(binding),
  );
}

type BookingResourceBlocksValue = z.infer<typeof BookingResourceBlocks>;

/** One active binding declares the predicate for every use of its resource type. */
export function hasBookingResourceBlocks(value: unknown): boolean {
  return (
    record(value) &&
    Array.isArray(value.operations) &&
    value.operations.some(
      (op) =>
        record(op) &&
        op.lifecycle === 'active' &&
        record(op.booking) &&
        (op.booking.resourceBlocks !== undefined ||
          op.booking.memberBlocks !== undefined),
    )
  );
}

/** HIRE-RIGHT-1: a status block with statuses that stop only what is now. */
export function hasLaterBookings(value: unknown): boolean {
  return bookingCatalogTerms(value).some(
    ([, binding]) =>
      record(binding) &&
      record(binding.resourceBlocks) &&
      binding.resourceBlocks.later !== undefined,
  );
}

export function hasBookingEligibility(value: unknown): boolean {
  // Even a retired operation is strict-parsed by a preceding binary.
  return bookingCatalogTerms(value).some(
    ([, binding]) =>
      record(binding) && binding.resourceEligibility !== undefined,
  );
}

export function bookingAvailabilityReaderFloor(operations: unknown): number {
  if (hasBookingEligibility(operations))
    return BOOKING_ELIGIBILITY_QUERY_READER;
  return hasBookingResourceBlocks(operations)
    ? BOOKING_RESOURCE_BLOCK_QUERY_READER
    : BOOKING_AVAILABILITY_QUERY_READER;
}

export function bookingReaderFloor(value: unknown): number {
  const bindings = bookingCatalogTerms(value);
  if (hasBookingExactSet(value)) return BOOKING_EXACT_SET_OPERATION_READER;
  if (hasBookingEligibility(value)) return BOOKING_ELIGIBILITY_OPERATION_READER;
  if (hasBookingResourceBlocks(value))
    return BOOKING_RESOURCE_BLOCK_OPERATION_READER;
  if (!bindings.length) return 0;
  if (bindings.some(([, binding]) => classBinding(binding)))
    return BOOKING_CLASS_OPERATION_READER;
  return bindings.some(
    ([, binding]) =>
      typeof binding === 'object' &&
      binding !== null &&
      'bindingVersion' in binding &&
      ['booking.fulfilment/v1', 'booking.kit/v1'].includes(
        String(binding.bindingVersion),
      ),
  )
    ? BOOKING_FULFILMENT_READER
    : BOOKING_OPERATION_READER;
}

export function hasBookingOperations(value: unknown): boolean {
  return bookingReaderFloor(value) > 0;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The released terms of every Booking read (owner usage and availability),
 * compared between the package and its compiled query catalog. */
export function bookingUsageCatalogTerms(value: unknown): unknown[] {
  if (!record(value) || !Array.isArray(value.queries)) return [];
  const queries = value.queries.filter(record);
  const terms = (q: Record<string, unknown>) => [
    q.queryId,
    q.queryType,
    q.tier,
    q.lifecycle,
    q.filter,
    record(q.permission) ? q.permission.targetId : q.permissionId,
    record(q.sourceEntity) ? q.sourceEntity.targetId : q.sourceEntityId,
  ];
  return queries.flatMap((q) => {
    const model = q.readModel;
    const capability =
      record(model) && record(model.capability)
        ? model.capability.targetId
        : undefined;
    const key =
      typeof capability === 'string'
        ? BOOKING_READ_CAPABILITIES[capability]
        : undefined;
    if (!record(model) || !key) return [];
    const dependency =
      record(model.queries) && record(model.queries[key])
        ? model.queries[key].targetId
        : undefined;
    const source = queries.find(
      (candidate) => candidate.queryId === dependency,
    );
    if (capability === BOOKING_WINDOW_CAPABILITY && record(model.queries)) {
      return [
        [
          terms(q),
          model,
          Object.values(model.queries).map((ref) => {
            const dep =
              record(ref) &&
              queries.find((candidate) => candidate.queryId === ref.targetId);
            return dep ? terms(dep) : null;
          }),
        ],
      ];
    }
    return [[terms(q), model, source ? terms(source) : null]];
  });
}

function bookingReadCapability(value: unknown, capability: string) {
  return bookingUsageCatalogTerms(value).some(
    (entry) =>
      Array.isArray(entry) &&
      record(entry[1]) &&
      record(entry[1].capability) &&
      entry[1].capability.targetId === capability,
  );
}

export function hasBookingWindow(value: unknown): boolean {
  return bookingReadCapability(value, BOOKING_WINDOW_CAPABILITY);
}

export function hasBookingUsage(value: unknown): boolean {
  return bookingReadCapability(value, BOOKING_USAGE_CAPABILITY);
}

export function hasBookingAvailability(value: unknown): boolean {
  return bookingReadCapability(value, BOOKING_AVAILABILITY_CAPABILITY);
}

function eligibilityIsReadable(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
  b: BookingOperationBinding,
  condition: ResourceEligibility,
  ownerQueryId: string,
): boolean {
  if (b.bindingVersion !== 'booking.commitment/v1' || b.operation !== 'hold')
    return false;
  const classCommands = pkg.operations.flatMap((op) =>
    op.lifecycle === 'active' &&
    'booking' in op &&
    op.booking?.bindingVersion === 'booking.class/v1' &&
    op.booking.resourceEntity === b.resourceEntity &&
    op.booking.declarationRevision === b.declarationRevision
      ? [op.booking]
      : [],
  );
  const candidate =
    b.kind === 'class' ? classCommands[0]?.memberEntity : b.resourceEntity;
  const detailPermission =
    b.kind === 'class'
      ? classCommands[0]?.memberReadPermission
      : b.resourceReadPermission;
  const plain = (q: PackageQuery) =>
    q.lifecycle === 'active' &&
    q.tier === 'q0' &&
    !('readModel' in q && q.readModel) &&
    q.filter.kind === 'booleanPredicate' &&
    q.filter.value;
  const ownerRead = pkg.queries.find((q) => q.queryId === ownerQueryId);
  if (
    !candidate ||
    (b.kind === 'class' &&
      classCommands.some((c) => c.memberReadPermission !== detailPermission)) ||
    ![b.resourceEntity, candidate].every((entity) =>
      pkg.queries.some(
        (q) =>
          q.sourceEntity.targetId === entity &&
          'readModel' in q &&
          q.readModel?.capability.targetId === BOOKING_AVAILABILITY_CAPABILITY,
      ),
    ) ||
    !ownerRead ||
    !condition.workFields.every((f) => selects(ownerRead, f))
  )
    return false;
  let holder = candidate;
  if (condition.source === 'related') {
    const relation = pkg.relations.find(
      (r) => r.relationId === condition.relationId && r.lifecycle === 'active',
    );
    const query = pkg.queries.find((q) => q.queryId === condition.queryId);
    if (
      !relation ||
      relation.joinEligibility !== 'query' ||
      relation.cardinality !== 'manyToOne' ||
      relation.targetEntity.targetId !== candidate ||
      !query ||
      !plain(query) ||
      query.queryType !== 'list' ||
      query.sourceEntity.targetId !== relation.sourceEntity.targetId ||
      !selects(query, condition.fieldId)
    )
      return false;
    // A reference row is scoped directly. An owned child inherits the candidate scope.
    if (
      pkg.relations.some(
        (r) =>
          r.lifecycle === 'active' &&
          r.ownership === 'parentScopedChild' &&
          r.sourceEntity.targetId === relation.sourceEntity.targetId &&
          r.relationId !== relation.relationId,
      )
    )
      return false;
    holder = relation.sourceEntity.targetId;
  } else if (
    !pkg.queries.some(
      (q) =>
        plain(q) &&
        q.queryType === 'get' &&
        q.sourceEntity.targetId === candidate &&
        q.permission.targetId === detailPermission &&
        selects(q, condition.fieldId),
    )
  )
    return false;
  const field = (entity: string, id: string) =>
    pkg.fields.find(
      (f) =>
        f.entity.targetId === entity &&
        f.fieldId === id &&
        f.lifecycle === 'active' &&
        ['internal', 'public'].includes(f.classification),
    );
  const candidateType = field(holder, condition.fieldId)?.fieldType;
  if (
    !candidateType ||
    !['textFieldType', 'enumFieldType'].includes(candidateType.kind)
  )
    return false;
  return condition.workFields.every(
    (id) => field(b.ownerEntity, id)?.fieldType.kind === candidateType.kind,
  );
}

/** The provider may use only the released entities and the read permissions
 * that their exact queries require. Admission also catches a misbound yes. */
export function bookingDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): string | undefined {
  const configs = new Map<string, string>();
  const holdConditions = new Map<string, string>();
  const resourcePlans = new Map<string, string>();
  const resourcePredicates = new Map<string, string>();
  const exactRevisions = new Map<string, string>();
  const setPermissions = new Map<string, string>();
  const memberTypes = new Map<string, string>();
  const kindCounts = new Map<string, string>();
  for (const query of pkg.queries) {
    if (
      'readModel' in query &&
      query.readModel?.capability.targetId === BOOKING_WINDOW_CAPABILITY
    ) {
      if (!validBookingWindow(pkg, query)) return query.queryId;
      continue;
    }
    if (
      'readModel' in query &&
      query.readModel?.capability.targetId === BOOKING_AVAILABILITY_CAPABILITY
    ) {
      const problem = bookingAvailabilityProblem(pkg, query);
      if (problem) return problem;
      continue;
    }
    if (
      'readModel' in query &&
      query.readModel?.capability.targetId === PROGRESS_REMAINING_CAPABILITY
    )
      continue;
    // TIME-CLOCK: a record's Time list; timeClockDeclarationProblem checks it.
    if (isTimeEntriesRead(query)) continue;
    // WORK-LOG: a record's work log; workLogDeclarationProblem checks it.
    if (isWorkLogRead(query)) continue;
    if (
      query.tier === 'q2' &&
      (!('readModel' in query) ||
        query.readModel?.capability.targetId !== BOOKING_USAGE_CAPABILITY)
    )
      return query.queryId;
    if (
      !('readModel' in query) ||
      query.readModel?.capability.targetId !== BOOKING_USAGE_CAPABILITY
    )
      continue;
    const model = query.readModel;
    const owner = pkg.queries.find(
      (q) => q.queryId === model.queries.owner?.targetId,
    );
    if (
      model.binding !== BOOKING_USAGE_BINDING ||
      !model.resultFields.usage ||
      Object.keys(model.resultFields).length !== 1 ||
      Object.keys(model.queries).length !== 1 ||
      query.queryType !== 'get' ||
      query.tier !== 'q2' ||
      query.lifecycle !== 'active' ||
      query.filter.kind !== 'booleanPredicate' ||
      !query.filter.value ||
      !owner ||
      owner.queryType !== 'get' ||
      owner.tier !== 'q0' ||
      owner.lifecycle !== 'active' ||
      ('readModel' in owner && owner.readModel) ||
      owner.filter.kind !== 'booleanPredicate' ||
      !owner.filter.value ||
      owner.sourceEntity.targetId !== query.sourceEntity.targetId ||
      owner.permission.targetId === query.permission.targetId ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === query.permission.targetId &&
          p.action === 'read' &&
          p.resource.targetId === query.sourceEntity.targetId &&
          p.lifecycle === 'active',
      ) ||
      !pkg.capabilityRequirements.some(
        (c) =>
          c.capabilityId === BOOKING_USAGE_CAPABILITY &&
          c.capabilityVersion === 1 &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported',
      )
    )
      return query.queryId;
  }
  for (const operation of pkg.operations) {
    const hasBinding =
      'booking' in operation && operation.booking !== undefined;
    const isPack =
      operation.effect.kind === 'registeredCapabilityEffect' &&
      operation.effect.capability.targetId === BOOKING_CAPABILITY;
    if (!hasBinding && !isPack) continue;
    const parsed = BookingOperationBinding.safeParse(
      hasBinding ? operation.booking : undefined,
    );
    if (!isPack || !parsed.success || pkg.languageVersion !== 'v6')
      return operation.operationId;
    const b = parsed.data;
    if (
      b.resourceEligibility &&
      !eligibilityIsReadable(
        pkg,
        b,
        b.resourceEligibility,
        operation.readBack.targetId,
      )
    )
      return operation.operationId;
    // RESOURCE-ALLOCATION-1: the release rule rides a limited unit or pool
    // role's Hold only; without the limit it would name no states to leave.
    if (
      b.releaseOutsideStates &&
      (b.bindingVersion !== 'booking.commitment/v1' ||
        b.operation !== 'hold' ||
        // KIND-COUNT-1: a kind may where it belongs to a role that books by name.
        (b.kind === 'class' && !followsRole(pkg, b)) ||
        !bookingStateLimit(operation.precondition))
    )
      return operation.operationId;
    // RESOURCE-ALLOCATION-1 (review fix): a plan rides a named resource's
    // Hold only; an Overbook Hold carries the plan it may exceed, with a
    // capacity to exceed. Every Hold of one resource type agrees on the plan.
    if (
      (b.resourcePlan || b.overbook) &&
      (b.bindingVersion !== 'booking.commitment/v1' ||
        b.operation !== 'hold' ||
        b.kind !== 'unit' ||
        (b.overbook && !b.resourcePlan?.capacityFieldId))
    )
      return operation.operationId;
    if (operation.lifecycle === 'active' && b.resourcePlan) {
      const signature = JSON.stringify({
        ...b.resourcePlan,
        overbook: undefined,
      });
      const seen = resourcePlans.get(b.resourceEntity);
      if (seen !== undefined && seen !== signature)
        return operation.operationId;
      resourcePlans.set(b.resourceEntity, signature);
    }
    if (
      operation.lifecycle === 'active' &&
      b.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold'
    ) {
      const key = JSON.stringify([
        b.ownerEntity,
        b.slotId,
        b.resourceEntity,
        b.kind,
      ]);
      const signature = JSON.stringify(b.resourceEligibility ?? null);
      if (holdConditions.has(key) && holdConditions.get(key) !== signature)
        return operation.operationId;
      holdConditions.set(key, signature);
    }
    // UNIT-DOWN-1 (G4): a class binding may carry its members' block. Every
    // carrier for one entity (unit `resourceBlocks`, class `memberBlocks`)
    // must agree, because the runtime reads one predicate per entity.
    const carriers: [string, string | undefined, BookingResourceBlocksValue][] =
      [];
    if (operation.lifecycle === 'active') {
      if (b.resourceBlocks)
        carriers.push([b.resourceEntity, undefined, b.resourceBlocks]);
      if (b.bindingVersion === 'booking.class/v1' && b.memberBlocks)
        carriers.push([b.memberEntity, b.memberReadPermission, b.memberBlocks]);
    }
    for (const [entity, memberRead, { fieldId, values, later }] of carriers) {
      // HIRE-RIGHT-1: a kind counts its members now, so it has no "later".
      if (later && b.kind !== 'unit') return operation.operationId;
      const signature = JSON.stringify([
        fieldId,
        [...values].sort(),
        ...(later ? [[...later].sort()] : []),
      ]);
      const prior = resourcePredicates.get(entity);
      // A lifecycle's state is a materialized required enum (v5+), so it
      // passes the same test as an authored choice field (G1).
      const field = pkg.fields.find(
        (f) => f.fieldId === fieldId && f.entity.targetId === entity,
      );
      const availability = pkg.queries.filter(
        (q) =>
          q.sourceEntity.targetId === entity &&
          'readModel' in q &&
          q.readModel?.capability.targetId === BOOKING_AVAILABILITY_CAPABILITY,
      );
      const selected = (q: (typeof pkg.queries)[number]) =>
        'selections' in q &&
        q.selections.some((s) => s.field.targetId === fieldId);
      // A unit is read through its availability queries. A class-only member
      // has none: its status is read only inside the solver, under the
      // member's Q0 get grant, which must select the field (OR-1, W2).
      const memberGet =
        memberRead === undefined ||
        pkg.queries.some(
          (q) =>
            q.lifecycle === 'active' &&
            q.queryType === 'get' &&
            q.tier === 'q0' &&
            !('readModel' in q && q.readModel) &&
            q.sourceEntity.targetId === entity &&
            q.permission.targetId === memberRead &&
            selected(q),
        );
      if (
        (prior !== undefined && prior !== signature) ||
        !field ||
        field.lifecycle !== 'active' ||
        field.presence !== 'required' ||
        !['internal', 'public'].includes(field.classification) ||
        field.fieldType.kind !== 'enumFieldType' ||
        !field.fieldType.options.length ||
        !values.every(
          (v) =>
            field.fieldType.kind === 'enumFieldType' &&
            field.fieldType.options.some((o) => o.optionId === v),
        ) ||
        (memberRead === undefined && !availability.length) ||
        !memberGet ||
        availability.some((q) => !selected(q))
      )
        return operation.operationId;
      resourcePredicates.set(entity, signature);
    }
    if (
      !pkg.capabilityRequirements.some(
        (req) =>
          req.capabilityId === BOOKING_CAPABILITY &&
          req.capabilityVersion === 1 &&
          req.lifecycle === 'active' &&
          req.supportStatus === 'supported' &&
          req.declaredEffects.includes('appendFact'),
      )
    )
      return operation.operationId;
    if (b.operation !== 'hold' && operation.confirmation !== 'humanRequired')
      return operation.operationId;
    const permission = pkg.permissions.find(
      (entry) => entry.permissionId === operation.permission.targetId,
    );
    if (
      !permission ||
      permission.lifecycle !== 'active' ||
      permission.resource.targetId !== b.ownerEntity ||
      !['update', 'transition'].includes(permission.action)
    )
      return operation.operationId;
    if (b.bindingVersion === 'booking.class/v1') {
      const declared = memberTypes.get(b.declarationRevision);
      if (declared !== undefined && declared !== b.memberEntity)
        return operation.operationId;
      memberTypes.set(b.declarationRevision, b.memberEntity);
      // The member type is an active entity with its own Q0 read, and a
      // membership edit is owned by the class record itself.
      if (
        !pkg.entities.some(
          (e) => e.entityId === b.memberEntity && e.lifecycle === 'active',
        ) ||
        !pkg.queries.some(
          (q) =>
            q.lifecycle === 'active' &&
            q.queryType === 'get' &&
            q.tier === 'q0' &&
            q.filter.kind === 'booleanPredicate' &&
            q.filter.value &&
            q.sourceEntity.targetId === b.memberEntity &&
            q.permission.targetId === b.memberReadPermission,
        ) ||
        (['addMember', 'removeMember'].includes(b.operation) &&
          b.ownerEntity !== b.resourceEntity)
      )
        return operation.operationId;
      if (b.names && operation.lifecycle === 'active') {
        const { names } = b;
        const hold = pkg.operations.find(
          (o) => o.operationId === names.holdOperationId,
        );
        const named = hold && 'booking' in hold ? hold.booking : undefined;
        const day =
          b.countsFrom === undefined
            ? undefined
            : pkg.fields.find((f) => f.fieldId === b.countsFrom);
        // One answer for each kind: whoever books counts the same things, and
        // is stopped or told alike.
        const counting = JSON.stringify([
          b.memberEntity,
          b.short ?? null,
          b.countsFrom ?? null,
        ]);
        const other = kindCounts.get(b.resourceEntity);
        if (
          hold?.lifecycle !== 'active' ||
          named?.bindingVersion !== 'booking.commitment/v1' ||
          named.operation !== 'hold' ||
          named.kind !== 'unit' ||
          named.slotId !== names.slotId ||
          named.ownerEntity !== b.ownerEntity ||
          named.resourceEntity !== b.memberEntity ||
          named.resourceReadPermission !== b.memberReadPermission ||
          (other !== undefined && other !== counting) ||
          (b.countsFrom !== undefined &&
            (day?.lifecycle !== 'active' ||
              day.entity.targetId !== b.memberEntity ||
              day.fieldType.kind !== 'dateFieldType'))
        )
          return operation.operationId;
        kindCounts.set(b.resourceEntity, counting);
        // The asking keeps the rules of the role: its stages, giving back and
        // what must match.
        const asking = pkg.operations.find(
          (o) =>
            o.lifecycle === 'active' &&
            'booking' in o &&
            o.booking?.slotId === b.slotId &&
            o.booking.operation === 'hold',
        );
        const rules = (o: typeof asking) => {
          const held = o && 'booking' in o ? o.booking : undefined;
          return JSON.stringify([
            bookingStateLimit(o?.precondition ?? null) ?? null,
            held?.releaseOutsideStates ?? null,
            held?.resourceEligibility ?? null,
          ]);
        };
        if (asking && rules(asking) !== rules(hold as typeof asking))
          return operation.operationId;
      }
    }
    if (b.bindingVersion === 'booking.exactSet/v1') {
      const signature = JSON.stringify([
        b.setId,
        b.ownerEntity,
        b.slots,
        ...(b.links ? [b.links] : []),
      ]);
      // ROUTES-3B: each link is one of the record's own, to what the role books.
      if (
        b.links &&
        (new Set(b.links.map((one) => one.slotId)).size !== b.links.length ||
          b.links.some(({ slotId, relationId }) => {
            const at = b.slots.indexOf(slotId);
            const member = pkg.operations.find(
              (o) => o.operationId === b.memberOperations[at],
            );
            return !pkg.relations.some(
              (r) =>
                r.relationId === relationId &&
                r.lifecycle === 'active' &&
                r.cardinality === 'manyToOne' &&
                r.sourceEntity.targetId === b.ownerEntity &&
                member !== undefined &&
                'booking' in member &&
                r.targetEntity.targetId === member.booking?.resourceEntity,
            );
          }))
      )
        return operation.operationId;
      const prior = exactRevisions.get(b.setRevision);
      const permissionKey = JSON.stringify([
        b.setId,
        b.setRevision,
        operation.permission.targetId,
      ]);
      const grantedVerb = setPermissions.get(permissionKey);
      if (grantedVerb !== undefined && grantedVerb !== b.operation)
        return operation.operationId;
      setPermissions.set(permissionKey, b.operation);
      if (
        (prior !== undefined && prior !== signature) ||
        operation.confirmation !== 'humanRequired' ||
        (b.usageQueryId !== undefined &&
          !pkg.queries.some(
            (q) =>
              q.queryId === b.usageQueryId &&
              q.lifecycle === 'active' &&
              q.sourceEntity.targetId === b.ownerEntity &&
              'readModel' in q &&
              q.readModel?.binding === BOOKING_USAGE_BINDING,
          )) ||
        (b.availabilityQueries !== undefined &&
          b.availabilityQueries.length !== b.slots.length) ||
        b.slots.length !== b.memberOperations.length ||
        !pkg.entities.some(
          (e) =>
            e.entityId === b.ownerEntity &&
            'companyOwnership' in e &&
            e.companyOwnership === 'entityOwned',
        ) ||
        b.memberOperations.some((id, i) => {
          const member = pkg.operations.find((o) => o.operationId === id);
          return (
            !member ||
            !('booking' in member) ||
            member.booking?.ownerEntity !== b.ownerEntity ||
            member.booking.kind !== 'unit' ||
            member.booking.slotId !== b.slots[i] ||
            (b.availabilityQueries !== undefined &&
              !pkg.queries.some(
                (q) =>
                  q.queryId === b.availabilityQueries?.[i] &&
                  q.lifecycle === 'active' &&
                  q.sourceEntity.targetId === member.booking?.resourceEntity &&
                  'readModel' in q &&
                  q.readModel?.binding === BOOKING_AVAILABILITY_BINDING,
              ))
          );
        })
      )
        return operation.operationId;
      exactRevisions.set(b.setRevision, signature);
    }
    if (
      b.bindingVersion === 'booking.kit/v1' ||
      b.bindingVersion === 'booking.exactSet/v1'
    ) {
      // PICK-1: one that is retired books nothing any more, so it asks no hours.
      const books = operation.lifecycle === 'active';
      if (
        b.kind === 'class' ||
        new Set(b.memberOperations).size !== b.memberOperations.length ||
        b.memberOperations.some((id) => {
          const member = pkg.operations.find((o) => o.operationId === id);
          return (
            !member ||
            member.lifecycle !== 'active' ||
            !('booking' in member) ||
            !member.booking ||
            member.booking.bindingVersion !== 'booking.commitment/v1' ||
            member.booking.kind === 'class' ||
            // PICK-1: booked together, all of them for the hours that are typed.
            (books &&
              'makes' in member.booking &&
              (member.booking.makes?.begins ?? member.booking.makes?.length) !==
                undefined) ||
            member.booking.operation !== b.operation
          );
        })
      )
        return operation.operationId;
    }
    // PICK-1: of a Hold of one role alone; how many only where that is asked.
    if (
      b.makes &&
      (b.operation !== 'hold' ||
        b.bindingVersion !== 'booking.commitment/v1' ||
        b.kind === 'pool' ||
        (b.makes.amount !== undefined && b.kind !== 'class'))
    )
      return operation.operationId;
    // GOING-OUT-1: one named unit that is handed over and returned.
    if (
      b.lateEnd &&
      (b.kind !== 'unit' ||
        b.fulfilmentMode !== 'tracked' ||
        b.bindingVersion === 'booking.kit/v1' ||
        b.bindingVersion === 'booking.exactSet/v1')
    )
      return operation.operationId;
    if (b.bindingVersion === 'booking.fulfilment/v1') {
      const steward = pkg.permissions.find(
        (p) => p.permissionId === b.stewardPermission,
      );
      if (
        !steward ||
        steward.lifecycle !== 'active' ||
        steward.action !== 'transition' ||
        steward.resource.targetId !== b.ownerEntity ||
        (['correctActuals', 'recordExisting'].includes(b.operation) &&
        b.records !== 'losses'
          ? permission.permissionId !== steward.permissionId
          : permission.permissionId === steward.permissionId)
      )
        return operation.operationId;
      // UNIT-STOCK-1: only a tracked unit role's Hand over, Return and Exchange
      // move stock, and the stock operation names the first two back (its own
      // admission, documentPostingDeclarationProblem, checks the rest of the
      // role, its one Exchange included).
      if (b.stock) {
        const stock = b.stock.operationId;
        const moves = pkg.operations.find((o) => o.operationId === stock);
        const block =
          moves?.lifecycle === 'active' && 'documentPosting' in moves
            ? moves.documentPosting
            : undefined;
        if (
          b.kind !== 'unit' ||
          !['start', 'return', 'swap', 'correctActuals'].includes(
            b.operation,
          ) ||
          !block ||
          !('custody' in block) ||
          block.custody.slotId !== b.slotId ||
          (['start', 'return'].includes(b.operation) &&
            block.custody[b.operation === 'start' ? 'out' : 'back'] !==
              operation.operationId)
        )
          return operation.operationId;
      }
      // Slice 1 of G19: a class claim is swapped by assignment and is never
      // imported or corrected by evidence (it has no unit of its own).
      if (
        (b.records !== undefined &&
          !(
            b.records === 'losses'
              ? ['return', 'correctActuals']
              : b.records === 'moments'
                ? ['pause', 'correctActuals']
                : [
                    'pause',
                    'resume',
                    ...(b.records === 'pauses' ? ['correctActuals'] : []),
                  ]
          ).includes(b.operation)) ||
        // LOST-UNIT-1B: one named unit, whose stock leaves by another step.
        // RENT-STOPS-1: and one that is collected moves no stock either.
        ((b.records === 'losses' || b.records === 'moments') &&
          (b.kind !== 'unit' ||
            b.fulfilmentMode !== 'tracked' ||
            b.stock !== undefined)) ||
        (b.places !== undefined &&
          (b.records !== 'moments' || b.operation !== 'pause')) ||
        (b.operation === 'swap' && b.kind !== 'unit') ||
        // EXCHANGE-ASKS-1: `exchangeAsksProblem` says the rest in words.
        (b.asks !== undefined && b.operation !== 'swap') ||
        (b.operation === 'changeQuantity' && b.kind === 'unit') ||
        (b.kind === 'class' &&
          ['correctActuals', 'recordExisting'].includes(b.operation))
      )
        return operation.operationId;
    }
    const ownerQuery = pkg.queries.find(
      (q) => q.queryId === operation.readBack.targetId,
    );
    if (
      !ownerQuery ||
      ownerQuery.lifecycle !== 'active' ||
      ownerQuery.queryType !== 'get' ||
      ownerQuery.tier !== 'q0' ||
      ownerQuery.filter.kind !== 'booleanPredicate' ||
      !ownerQuery.filter.value ||
      ownerQuery.sourceEntity.targetId !== b.ownerEntity ||
      ownerQuery.permission.targetId !== b.ownerReadPermission
    )
      return operation.operationId;
    if (
      !pkg.queries.some(
        (q) =>
          q.lifecycle === 'active' &&
          q.queryType === 'get' &&
          q.tier === 'q0' &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value &&
          q.sourceEntity.targetId === b.resourceEntity &&
          q.permission.targetId === b.resourceReadPermission,
      )
    )
      return operation.operationId;
    if (
      ![b.resourceEntity, b.ownerEntity].every((id) =>
        pkg.entities.some((e) => e.entityId === id && e.lifecycle === 'active'),
      )
    )
      return operation.operationId;
    // Rules on these operations acquire their own satisfying and refusing witnesses with Customize.
    // BOOKING-SLOT-UI slice 3 (§3.6.2): the one admitted precondition is a
    // state limit on a role's Hold, Confirm or Change hours (unit, class or
    // pool: `booking_apply` reads it for every kind), over the owner's own
    // active lifecycle field, listing states that machine has.
    const limit = bookingStateLimit(operation.precondition);
    const machine =
      limit &&
      pkg.stateMachines.find(
        (m) =>
          m.lifecycle === 'active' &&
          m.entity.targetId === b.ownerEntity &&
          m.stateField.fieldId === limit.fieldId,
      );
    if (
      limit === undefined ||
      (limit &&
        (((b.bindingVersion !== 'booking.commitment/v1' ||
          !BOOKING_LIMITED_COMMANDS.includes(b.operation)) &&
          b.operation !== 'changeCount') ||
          !machine ||
          !limit.states.every((state) =>
            machine.states.some((s) => s.stateId === state),
          ))) ||
      pkg.formulaRules?.some((rule) =>
        rule.boundOperationIds.includes(operation.operationId),
      )
    )
      return operation.operationId;
    for (const [key, terms] of [
      [
        b.declarationRevision,
        [b.resourceEntity, b.kind, b.unit, b.scale, b.holdSeconds],
      ],
      [
        b.slotRevision,
        [b.ownerEntity, b.slotId, b.fulfilmentMode, b.maxBackdateDays],
      ],
    ] as const) {
      const value = JSON.stringify(terms);
      if (configs.has(key) && configs.get(key) !== value)
        return operation.operationId;
      configs.set(key, value);
    }
  }
  return undefined;
}

type PackageQuery = VersionedNormalizedApplicationPackage['queries'][number];

/** An availability read: a Q2 get on a record type that an active booking
 * operation binds as its resource, over a distinct Q0 get of that same type,
 * behind its own read permission and declared capability. */
function validBookingWindow(
  pkg: VersionedNormalizedApplicationPackage,
  query: PackageQuery,
) {
  if (!('readModel' in query) || !query.readModel) return false;
  const model = query.readModel;
  const dep = (key: string) =>
    pkg.queries.find((q) => q.queryId === model.queries[key]?.targetId);
  const resource = dep('resource'),
    get = dep('resourceGet'),
    owner = dep('owner'),
    detail = dep('detail');
  const plain = (q: PackageQuery | undefined, kind: 'get' | 'list') =>
    q?.lifecycle === 'active' &&
    q.tier === 'q0' &&
    q.queryType === kind &&
    !('readModel' in q && q.readModel) &&
    inspectPredicateForExecution(q.filter).outcome === 'accepted';
  return (
    model.binding === BOOKING_WINDOW_BINDING &&
    query.tier === 'q2' &&
    query.queryType === 'list' &&
    query.lifecycle === 'active' &&
    inspectPredicateForExecution(query.filter).outcome === 'accepted' &&
    Object.keys(model.queries).sort().join() ===
      'detail,owner,resource,resourceGet' &&
    Object.values(model.queries).every((ref) => ref.required !== false) &&
    Object.keys(model.resultFields).join() === 'segments' &&
    plain(resource, 'list') &&
    plain(get, 'get') &&
    plain(owner, 'get') &&
    plain(detail, 'get') &&
    resource?.sourceEntity.targetId === query.sourceEntity.targetId &&
    get?.sourceEntity.targetId === query.sourceEntity.targetId &&
    owner?.sourceEntity.targetId === detail?.sourceEntity.targetId &&
    owner?.permission.targetId !== detail?.permission.targetId &&
    pkg.capabilityRequirements.some(
      (c) =>
        c.capabilityId === BOOKING_WINDOW_CAPABILITY &&
        c.capabilityVersion === 1 &&
        c.lifecycle === 'active' &&
        c.supportStatus === 'supported',
    ) &&
    pkg.queries.some(
      (q) =>
        'readModel' in q &&
        q.lifecycle === 'active' &&
        q.readModel?.binding === BOOKING_AVAILABILITY_BINDING &&
        q.readModel.queries.resource?.targetId === get?.queryId &&
        q.permission.targetId === query.permission.targetId,
    ) &&
    pkg.operations.some(
      (op) =>
        'booking' in op &&
        op.lifecycle === 'active' &&
        op.booking?.bindingVersion === 'booking.commitment/v1' &&
        op.booking.operation === 'hold' &&
        op.booking.kind === 'unit' &&
        op.booking.resourceEntity === query.sourceEntity.targetId &&
        op.booking.ownerEntity === owner?.sourceEntity.targetId &&
        op.booking.resourceReadPermission === get?.permission.targetId &&
        op.booking.ownerReadPermission === owner?.permission.targetId,
    )
  );
}

function bookingAvailabilityProblem(
  pkg: VersionedNormalizedApplicationPackage,
  query: PackageQuery,
): string | undefined {
  if (!('readModel' in query) || !query.readModel) return query.queryId;
  const model = query.readModel;
  const entity = query.sourceEntity.targetId;
  const source = pkg.queries.find(
    (q) => q.queryId === model.queries.resource?.targetId,
  );
  const bound = pkg.operations.filter(
    (op) =>
      op.lifecycle === 'active' &&
      'booking' in op &&
      op.booking &&
      op.booking.resourceEntity === entity &&
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === BOOKING_CAPABILITY,
  );
  return model.binding !== BOOKING_AVAILABILITY_BINDING ||
    !model.resultFields.availability ||
    Object.keys(model.resultFields).length !== 1 ||
    Object.keys(model.queries).length !== 1 ||
    query.queryType !== 'get' ||
    query.tier !== 'q2' ||
    query.lifecycle !== 'active' ||
    query.filter.kind !== 'booleanPredicate' ||
    !query.filter.value ||
    !source ||
    source.queryType !== 'get' ||
    source.tier !== 'q0' ||
    source.lifecycle !== 'active' ||
    ('readModel' in source && source.readModel) ||
    source.filter.kind !== 'booleanPredicate' ||
    !source.filter.value ||
    source.sourceEntity.targetId !== entity ||
    source.permission.targetId === query.permission.targetId ||
    bound.length === 0 ||
    !pkg.permissions.some(
      (p) =>
        p.permissionId === query.permission.targetId &&
        p.action === 'read' &&
        p.resource.targetId === entity &&
        p.lifecycle === 'active',
    ) ||
    !pkg.capabilityRequirements.some(
      (c) =>
        c.capabilityId === BOOKING_AVAILABILITY_CAPABILITY &&
        c.capabilityVersion === 1 &&
        c.lifecycle === 'active' &&
        c.supportStatus === 'supported',
    )
    ? query.queryId
    : undefined;
}

export function bookingCatalogTerms(value: unknown): [unknown, unknown][] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('operations' in value) ||
    !Array.isArray(value.operations)
  )
    return [];
  return value.operations.flatMap<[unknown, unknown]>((op: unknown) =>
    op && typeof op === 'object' && 'operationId' in op && 'booking' in op
      ? [[op.operationId, op.booking]]
      : [],
  );
}

// ---- Booking declares its commitment state as an engine fact ----

/**
 * ADR-0073 A1 engineFactChanged (WORKFLOW-3 s1b). A commitment's state is a
 * Booking fact, not a declared record machine. Every state change ends in one
 * of Booking's two history writers, which name it (migration
 * 0078_booking_engine_facts.sql): one occurrence per commitment and revision,
 * owned by the binding's owner record. A create (a new hold, or an import of a
 * confirmed or in-use commitment) is not a change and names nothing.
 */
export const BOOKING_COMMITMENT_STATE_FACT =
  'northstar.booking:fact.commitment-state';
export const BOOKING_COMMITMENT_SUBJECT = 'northstar.booking:entity.booking';
/** Stored state to value ID; the SQL emit maps the same seven states. */
export const BOOKING_COMMITMENT_VALUES = Object.freeze({
  hold: 'northstar.booking:value.hold',
  confirmed: 'northstar.booking:value.confirmed',
  inUse: 'northstar.booking:value.in-use',
  returned: 'northstar.booking:value.returned',
  completed: 'northstar.booking:value.completed',
  noShow: 'northstar.booking:value.no-show',
  cancelled: 'northstar.booking:value.cancelled',
});
type CommitmentState = keyof typeof BOOKING_COMMITMENT_VALUES;
const COMMITMENT_LABELS: Readonly<Record<CommitmentState, string>> = {
  hold: 'Hold',
  confirmed: 'Confirmed',
  inUse: 'In use',
  returned: 'Returned',
  completed: 'Completed',
  noShow: 'No-show',
  cancelled: 'Cancelled',
};
/**
 * Every move a Booking writer makes (0059/0062 booking_fulfil, booking_apply,
 * booking_apply_kit, booking_finalize_due, the hold expiry). Timer moves run
 * under the arming command's release, so a value any timer enters is refused
 * as a trigger (E3): cancelled, completed and no-show.
 */
const COMMITMENT_MOVES: readonly (readonly [
  CommitmentState,
  CommitmentState,
  'command' | 'timer',
])[] = [
  ['hold', 'confirmed', 'command'],
  ['hold', 'cancelled', 'command'],
  ['hold', 'cancelled', 'timer'],
  ['confirmed', 'cancelled', 'command'],
  ['confirmed', 'inUse', 'command'],
  ['confirmed', 'noShow', 'command'],
  ['confirmed', 'noShow', 'timer'],
  ['confirmed', 'completed', 'timer'],
  ['noShow', 'inUse', 'command'],
  ['inUse', 'returned', 'command'],
  ['completed', 'noShow', 'command'],
  ['noShow', 'completed', 'command'],
];

/** One commitment-state fact per owner type an active binding names. */
export function bookingEngineFacts(
  value: unknown,
): readonly EngineFactDeclaration[] {
  if (!record(value) || !Array.isArray(value.operations)) return [];
  const owners = new Set<string>();
  for (const operation of value.operations) {
    if (!record(operation) || operation.lifecycle === 'retired') continue;
    const parsed = BookingOperationBinding.safeParse(operation.booking);
    // Capacity and membership edits are owned by the resource, not a booking owner.
    if (
      parsed.success &&
      !['setCapacity', 'addMember', 'removeMember'].includes(
        parsed.data.operation,
      )
    )
      owners.add(parsed.data.ownerEntity);
  }
  const states = Object.keys(BOOKING_COMMITMENT_VALUES) as CommitmentState[];
  return [...owners].sort().map((ownerTypeId) => ({
    factId: BOOKING_COMMITMENT_STATE_FACT,
    subjectId: BOOKING_COMMITMENT_SUBJECT,
    ownerTypeId,
    values: states.map((state) => ({
      valueId: BOOKING_COMMITMENT_VALUES[state],
      label: COMMITMENT_LABELS[state],
    })),
    moves: COMMITMENT_MOVES.map(([from, to, via]) => ({
      from: BOOKING_COMMITMENT_VALUES[from],
      to: BOOKING_COMMITMENT_VALUES[to],
      via,
    })),
  }));
}

registerEngineFactProvider({
  provider: 'northstar.booking',
  declarations: bookingEngineFacts,
});

// ---- Booking implements the service-use evidence protocol ----

/** Booking stamps its decision clock in microseconds. The protocol carries
 * whole milliseconds, so every instant is truncated toward the past. The
 * truncation is monotone: Booking's no-overlap and pause-inside-use rules
 * still hold, and a sub-millisecond span becomes empty. */
export function truncateBookingInstant(value: string) {
  return new Date(value.replace(/(\.\d{3})\d+/u, '$1')).toISOString();
}
const bookingInstant = z.iso.datetime({ offset: true });
/** Validates a Booking instant, then truncates it. Canonical contracts only
 * validate (no schema transform), so the truncation is an explicit step. */
function effectiveInstant(value: unknown) {
  return truncateBookingInstant(bookingInstant.parse(value));
}
const ownerUsage = z.object({
  schemaVersion: z.literal('booking.ownerUsage/v1'),
  ownerRef: z.object({ entityId: z.string(), recordId: z.string() }),
  ownerScope: z.object({ kind: z.literal('company'), companyId: z.string() }),
  asOf: bookingInstant,
  cursor: z.string().regex(/^(0|[1-9]\d*)$/u),
  highWater: z.string(),
  hasMore: z.literal(false),
  changes: z.array(z.never()),
  bookings: z.array(
    z.object({
      bookingId: z.string(),
      slotId: z.string(),
      fulfilmentMode: z.string(),
      unit: z.string(),
      agreed: z.object({ end: z.string().nullable() }).optional(),
    }),
  ),
  evidence: z.array(
    z.object({
      id: z.string(),
      bookingId: z.string(),
      revision: z.int().positive(),
      kind: z.enum(['use', 'pause', 'assignment', 'attendance']),
      voided: z.boolean(),
      effectiveStart: z.string(),
      effectiveEnd: z.string().nullable(),
      quantity: z.string().nullable(),
      unit: z.string().nullable(),
      recordedAt: z.string().optional(),
      reason: z.string().nullish(),
    }),
  ),
});

/** One engagement per booking. Each booking carries only its own unvoided
 * use and pause facts (a fact of another booking never joins it); assignment
 * and attendance facts are not use. A tracked booking reports actual use. */
export function bookingServiceUse(value: unknown): ServiceUseSnapshot {
  const usage = ownerUsage.parse(value);
  const facts = (bookingId: string, kind: 'use' | 'pause') =>
    usage.evidence.filter(
      (r) => r.bookingId === bookingId && !r.voided && r.kind === kind,
    );
  type Fact = (typeof usage.evidence)[number];
  const recorded = (r: Fact) =>
    r.recordedAt === undefined
      ? {}
      : { recordedAt: effectiveInstant(r.recordedAt) };
  const takenBack = (bookingId: string) =>
    usage.evidence.flatMap((r) =>
      r.bookingId === bookingId &&
      r.kind === 'pause' &&
      r.voided &&
      r.recordedAt !== undefined
        ? [{ ...span(r), recordedAt: effectiveInstant(r.recordedAt) }]
        : [],
    );
  const span = (r: Fact) => ({
    id: r.id,
    revision: String(r.revision),
    start: effectiveInstant(r.effectiveStart),
    end: r.effectiveEnd === null ? null : effectiveInstant(r.effectiveEnd),
  });
  return {
    schemaVersion: SERVICE_USE_SNAPSHOT_VERSION,
    owner: { ...usage.ownerRef, companyId: usage.ownerScope.companyId },
    asOf: effectiveInstant(usage.asOf),
    cursor: usage.cursor,
    complete: usage.cursor === usage.highWater,
    engagements: usage.bookings.map((b) => ({
      id: b.bookingId,
      subjectId: b.slotId,
      mode: b.fulfilmentMode === 'tracked' ? 'actual' : 'planned',
      unit: b.unit,
      ...(b.agreed && {
        agreedEnd:
          b.agreed.end === null ? null : effectiveInstant(b.agreed.end),
      }),
      legs: facts(b.bookingId, 'use').map((r) => ({
        ...span(r),
        quantity: r.quantity,
        unit: r.unit,
      })),
      pauses: facts(b.bookingId, 'pause').map((r) => ({
        ...span(r),
        ...recorded(r),
        ...(r.reason && { reason: PauseReason.parse(r.reason) }),
      })),
      ...(takenBack(b.bookingId).length && {
        pausesTakenBack: takenBack(b.bookingId),
      }),
    })),
  };
}

const bookingServiceUseProvider: ServiceUseProvider = {
  binding: BOOKING_USAGE_BINDING,
  resultKey: 'usage',
  // A subject is a tracked slot whose owner is the queried record type and
  // whose unit is the consumer's, at a scale the protocol's quantities carry.
  subjectProblem(pkg, query, subjectId, unit) {
    if (
      !('readModel' in query) ||
      query.readModel?.capability.targetId !== BOOKING_USAGE_CAPABILITY
    )
      return 'booking.usageCapabilityRequired';
    const declared = pkg.operations.some(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking &&
        op.booking.slotId === subjectId &&
        op.booking.ownerEntity === query.sourceEntity.targetId &&
        op.booking.fulfilmentMode === 'tracked' &&
        op.booking.unit === unit &&
        op.booking.scale <= 9,
    );
    return declared ? undefined : 'booking.trackedSlotRequired';
  },
  window: (from, until) => ({ usage: { from, until } }),
  decode: bookingServiceUse,
};
registerServiceUseProvider(bookingServiceUseProvider);
