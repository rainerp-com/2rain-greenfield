import { exactSetArguments } from '../../canonical-model/src/booking-binding-schema.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { Pool } from 'pg';
import type { ScheduledWorker } from './worker-scheduler.js';
import { BOOKING_CAPABILITY } from '@north-star/canonical-model';
import {
  BillingPlansSchema,
  billingEvidenceQuery,
} from '../../canonical-model/src/billing.js';
import { SERVICE_USE_PROTOCOL } from '../../canonical-model/src/service-evidence.js';
import {
  BOOKING_OWNER_CANCELLED,
  cancelledOnlyStates,
  compiledStateField,
} from '../../canonical-model/src/cancel-effects.js';
import { BOOKING_LIMITED_COMMANDS } from '../../canonical-model/src/booking.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withIdempotentTransaction,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const evidenceArgs = ['bookingId', 'bookingRevision', 'effectiveAt', 'reason'];
const callKeys = {
  start: evidenceArgs,
  return: [...evidenceArgs, 'returnedQuantity'],
  swap: [...evidenceArgs, 'replacementResourceId'],
  pause: [...evidenceArgs, 'pauseReason'],
  resume: evidenceArgs,
  noShow: ['bookingId', 'bookingRevision', 'reason'],
  changeQuantity: ['bookingId', 'bookingRevision', 'quantity'],
  correctActuals: [
    'bookingId',
    'bookingRevision',
    'evidenceId',
    'evidenceRevision',
    'start',
    'end',
    'void',
    'outcome',
    'reason',
  ],
  recordExisting: [
    'resourceId',
    'sourceKey',
    'evidence',
    'interval',
    'quantity',
    'actuals',
    'state',
    'earliestEvidenceAt',
  ],

  hold: ['resourceId', 'quantity', 'interval'],
  confirm: ['bookingId', 'bookingRevision'],
  cancel: ['bookingId', 'bookingRevision', 'reason'],
  changeInterval: ['bookingId', 'bookingRevision', 'interval'],
  setCapacity: ['resourceId', 'capacityRevision', 'quantity', 'reason'],
  // G19: the class commands (booking.class/v1).
  assignUnit: [
    'bookingId',
    'bookingRevision',
    'resourceId',
    'fromResourceId',
    'reason',
  ],
  releaseUnit: ['bookingId', 'bookingRevision', 'resourceId', 'reason'],
  addMember: ['resourceId', 'membershipRevision', 'reason'],
  removeMember: ['resourceId', 'membershipRevision', 'reason'],
  recordOutage: ['resourceId', 'interval', 'reason'],
} as const;
function refused(
  reason = 'booking.endpointUnavailable',
  detail: Readonly<Record<string, string>> = {},
): never {
  throw Object.assign(new Error(reason), {
    ...detail,
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/**
 * The one command a booking operation applies (LINKED-STEP S1 §3.3, A2): the
 * executor and a linked step build it here, once, and the same bytes go to the
 * attest and to `booking_apply`, whose grant match compares them exactly.
 */
export function buildBookingCommand(
  args: Readonly<Record<string, unknown>>,
  recordId: string,
  expectedOwnerRevision: number,
): Record<string, ImmutableJsonValue> {
  return {
    ...(args as Record<string, ImmutableJsonValue>),
    recordId,
    expectedOwnerRevision,
    expectedRevision: (args.bookingRevision ??
      args.capacityRevision ??
      args.membershipRevision ??
      0) as ImmutableJsonValue,
  };
}

interface BookingDecision {
  bookingId?: string;
  groupId?: string;
  members?: readonly ImmutableJsonValue[];
  placeId?: string;
  unitId?: string;
  placesNamed?: number;
  shortPlaces?: number;
  releasedPlaces?: number;
  conflictPlaces?: number;
  limit?: boolean;
  unitKey?: string;
  change?: string;
  revision: number;
  state: string;
  deadline: string;
  resourceKey?: string;
}

export function bookingDecision(result: BookingDecision) {
  const decision: Record<string, ImmutableJsonValue> = {
    revision: result.revision,
  };
  for (const field of [
    'placeId',
    'unitId',
    'placesNamed',
    'shortPlaces',
    'releasedPlaces',
    'conflictPlaces',
    'limit',
    'unitKey',
    'change',
  ] as const) {
    const value = result[field];
    if (value !== undefined) decision[field] = value;
  }
  if (result.members) decision.members = result.members;
  if (result.groupId) decision.groupId = result.groupId;
  if (result.bookingId) {
    Object.assign(decision, {
      bookingId: result.bookingId,
      state: result.state,
      deadline: result.deadline,
    });
  } else if (result.resourceKey) {
    decision.resourceKey = result.resourceKey;
  }
  return decision;
}

/**
 * BOOKING-START-GUARD-1. Once a booking has been handed over its start can no
 * longer move (the end can). The guard is the database's: a trigger on
 * platform.booking_commitments refuses `booking.startHandedOver` for every
 * writer (0137). This is the friendly half: before any approval is attested,
 * one trusted read (`booking_start_after_handover`) answers whether this
 * Change hours would move a handed-over booking's start, and when the unit
 * went out, so the refusal can name the hand-over. It answers only where
 * booking_apply would itself reach the start check (same release and fence,
 * permissions, revisions, a top-level booking not closed); anything else is
 * NULL and booking_apply keeps the last word.
 */
async function refuseHandedOverStart(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
  command: Readonly<Record<string, ImmutableJsonValue>>,
) {
  if (
    request.definition.booking?.operation !== 'changeInterval' ||
    typeof command.bookingId !== 'string' ||
    !object(command.interval)
  )
    return;
  const handedOverAt = await withTrustedRequestRead(
    service.pool,
    request.context,
    async (client) =>
      (
        await client.query<{ at: Date | null }>(
          'SELECT north_star_internal.booking_start_after_handover($1,$2,$3,$4,$5) AS at',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            command,
            request.idempotencyKey,
          ],
        )
      ).rows[0]!.at,
  );
  if (handedOverAt)
    return refused('booking.startHandedOver', {
      handedOverAt: handedOverAt.toISOString(),
    });
}

/**
 * Fix rounds 2 and 3 R1 (reviews BILLING-BINDINGS-1B2-confirm, -confirm2). A
 * role whose slot a rate plan bills by booking possession bills one booking
 * with use per record; a second rental on the record could never be billed.
 * So a command that would create a booking on such a role (Hold, a kit or set
 * hold, recordExisting) is refused while the record already has a booking
 * with use there. Every door that creates a booking (the Hold task,
 * workflows, composed actions, the API, kit and set writers) reaches
 * platform.booking_apply through this executor; the only other caller, the
 * linked-step runner, hands over only and creates no booking. So the refusal
 * lives here, not in button visibility.
 *
 * The read is the trusted platform read booking_possession_state (0135), not
 * the caller's query gateway: it needs the owner read booking_apply needs
 * anyway, never "See {owner} bookings", and answers one word for that
 * record, slot and company (D1). Each member is read against its own owner
 * type and record (D2). A request whose key already has its receipt, or a
 * recordExisting whose source key already has its import, is a replay that
 * booking_apply answers with the prior result, so no check applies (D3).
 * "Has use" is the protocol's test (`engagementsWithUse`: an unvoided use
 * leg), so a hold cancelled or expired before its hand-over can be held
 * again. Billing's billing.oneBookingPerRecord stays as the backstop.
 */
async function refuseSecondPossession(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
) {
  const booking = request.definition.booking;
  const input = request.input;
  if (!booking || !object(input) || !object(input.arguments)) return;
  const args = input.arguments;
  const creates: {
    operationId: string;
    ownerEntity: string;
    recordId: string;
    slotId: string;
    sourceKey: string | null;
  }[] = [];
  if (
    (booking.operation === 'hold' &&
      booking.bindingVersion !== 'booking.exactSet/v1') ||
    booking.operation === 'recordExisting'
  )
    creates.push({
      operationId: request.definition.operationId,
      ownerEntity: booking.ownerEntity,
      recordId: String(input.recordId),
      slotId: booking.slotId,
      sourceKey:
        booking.operation === 'recordExisting' &&
        typeof args.sourceKey === 'string'
          ? args.sourceKey
          : null,
    });
  if (
    booking.operation === 'hold' &&
    (booking.bindingVersion === 'booking.kit/v1' ||
      booking.bindingVersion === 'booking.exactSet/v1') &&
    Array.isArray(args.members)
  ) {
    const operations = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    for (const m of args.members) {
      if (!object(m)) continue;
      const member = operations.find((o) => o.operationId === m.operationId);
      if (member && 'booking' in member && member.booking)
        creates.push({
          operationId: member.operationId,
          // D2: the member's own owner type and record, never the kit's.
          ownerEntity: member.booking.ownerEntity,
          recordId:
            typeof m.recordId === 'string'
              ? m.recordId
              : String(input.recordId),
          slotId: member.booking.slotId,
          sourceKey: null,
        });
    }
  }
  if (!creates.length) return;
  const surface = request.view.projections.surface.payload;
  const plans =
    object(surface) && 'billingPlans' in surface
      ? BillingPlansSchema.parse(surface.billingPlans)
      : [];
  const billed = ({ ownerEntity, slotId }: (typeof creates)[number]) =>
    plans.some((plan) => {
      const source = billingEvidenceQuery(plan.bindings?.arrearsSource);
      if (
        source?.protocol !== SERVICE_USE_PROTOCOL ||
        source.subjectId !== slotId
      )
        return false;
      const usage = registeredSemanticQueryFromPinnedView(
        request.view,
        source.queryId,
      );
      return usage?.queryType === 'get' && usage.sourceEntityId === ownerEntity;
    });
  for (const create of creates.filter(billed)) {
    let state: string;
    try {
      state = await withTrustedRequestRead(
        service.pool,
        request.context,
        async (client) =>
          (
            await client.query<{ state: string }>(
              'SELECT north_star_internal.booking_possession_state($1,$2,$3,$4,$5) AS state',
              [
                request.view.release.releaseId,
                create.operationId,
                create.recordId,
                request.idempotencyKey,
                create.sourceKey,
              ],
            )
          ).rows[0]!.state,
      );
    } catch (error) {
      const message = (error as { code?: unknown; message?: unknown }).message;
      if (
        (error as { code?: unknown }).code === 'P0001' &&
        typeof message === 'string' &&
        /^booking\.[A-Za-z]+$/u.test(message)
      )
        return refused(message);
      throw error;
    }
    if (state === 'replay') return;
    if (state === 'out') return refused('booking.possessionOutNow');
    if (state === 'returned')
      return refused('booking.possessionAlreadyRecorded');
    if (state !== 'none') return refused();
  }
}

/**
 * CANCEL-EFFECTS-1 review fix (ruling 6). A record in a state that only
 * cancelling moves reach (every active generic move into it is marked
 * `cancels`) belongs to a cancelled record: no role is held, confirmed or
 * moved on it, whether or not the role has a state limit, so a cancelled
 * record is never booked again behind the writer's refusal. The page
 * withholds those Tasks there (surface-composition.ts firstStepGuardHolds);
 * every booking door (Task, workflow, assistant, API, kit and set members)
 * reaches booking_apply through this executor, so the refusal lives here.
 * The owner's state is one trusted read (`booking_owner_state`, migration
 * 0203). Race: the command carries the owner revision the person saw, and
 * booking_apply refuses it as stale if the record moved after this read.
 * Cancel, hand-over and return are never refused here.
 */
async function refuseCancelledOwner(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
) {
  const booking = request.definition.booking;
  const input = request.input;
  if (
    !booking ||
    !object(input) ||
    typeof input.recordId !== 'string' ||
    !BOOKING_LIMITED_COMMANDS.includes(booking.operation)
  )
    return;
  const catalog = request.view.projections.operation.payload;
  const owners = [{ entity: booking.ownerEntity, recordId: input.recordId }];
  if (object(input.arguments) && Array.isArray(input.arguments.members)) {
    const operations = parsePinnedOperationCatalog(catalog);
    for (const m of input.arguments.members) {
      if (!object(m)) continue;
      const member = operations.find((o) => o.operationId === m.operationId);
      if (member && 'booking' in member && member.booking)
        owners.push({
          entity: member.booking.ownerEntity,
          recordId:
            typeof m.recordId === 'string' ? m.recordId : input.recordId,
        });
    }
  }
  for (const owner of owners) {
    const field = compiledStateField(catalog, owner.entity);
    if (!field) continue;
    const only = cancelledOnlyStates(catalog, owner.entity, field);
    if (!only.size) continue;
    const state = await withTrustedRequestRead(
      service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ state: string | null }>(
            'SELECT north_star_internal.booking_owner_state($1,$2,$3,$4) AS state',
            [
              request.view.release.releaseId,
              owner.entity,
              owner.recordId,
              field,
            ],
          )
        ).rows[0]?.state ?? null,
    );
    if (state !== null && only.has(state))
      return refused(BOOKING_OWNER_CANCELLED);
  }
}

class BookingCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = BOOKING_CAPABILITY;
  private readonly prepared = new WeakMap<Authorization, Preparation>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
  ) {}

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const { booking } = request.definition;
    const input = request.input;
    if (
      !booking ||
      !object(input) ||
      typeof input.recordId !== 'string' ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      !object(input.arguments) ||
      request.readBackDefinition.sourceEntityId !== booking.ownerEntity ||
      request.readBackDefinition.queryType !== 'get' ||
      (booking.bindingVersion === 'booking.exactSet/v1'
        ? !exactSetArguments(booking.operation, input.arguments).success
        : Object.keys(input.arguments).some(
            (key) =>
              !(
                booking.bindingVersion === 'booking.kit/v1'
                  ? ['members', 'groupId', 'reason']
                  : (callKeys[booking.operation] as readonly string[])
              ).includes(key),
          ))
    )
      return refused();
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find(
      (entry) =>
        entry.entityId === booking.ownerEntity && entry.lifecycle === 'active',
    );
    if (!entity || !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName))
      return refused();
    const scope = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const owner = await client.query<{ company: string | null }>(
            `SELECT ${entity.legalEntity ? 'legal_entity_id' : 'NULL::uuid'} AS company
           FROM north_star_module."${entity.physicalTableName}" WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
            [
              request.context.tenantId,
              request.context.environmentId,
              input.recordId,
            ],
          );
          return owner.rows[0] ?? refused();
        }),
    );
    if (
      booking.bindingVersion === 'booking.exactSet/v1' &&
      (!scope.company ||
        scope.company !== input.arguments.companyId ||
        (request.recordCompanyId !== undefined &&
          scope.company !== request.recordCompanyId))
    )
      return refused();
    const queryScope = request.readBackDefinition.legalEntityScope;
    if (Boolean(scope.company) !== Boolean(queryScope)) return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: scope.company
        ? { legalEntityId: scope.company }
        : Object.freeze({}),
      legalEntityReadScopeIds: scope.company ? [scope.company] : [],
      readBackArguments: {
        recordId: input.recordId,
        ...(queryScope && scope.company
          ? {
              [queryScope.operand.parameterId]:
                queryScope.cardinality === 'exactlyOne'
                  ? scope.company
                  : [scope.company],
            }
          : {}),
      },
    });
    this.prepared.set(authorization, request);
    return authorization;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.prepared.get(request.authorization);
    this.prepared.delete(request.authorization);
    if (
      !prepared ||
      prepared.context !== request.context ||
      prepared.view !== request.view ||
      prepared.definition !== request.definition ||
      prepared.input !== request.input ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition ||
      !object(request.input) ||
      !object(request.input.arguments)
    )
      return refused();
    const input = request.input;
    const args = request.input.arguments;
    const command = buildBookingCommand(
      args,
      input.recordId as string,
      input.expectedRevision as number,
    );
    // Before any approval is attested, so a refusal spends no grant.
    await refuseHandedOverStart(this.service, request, command);
    await refuseSecondPossession(this.service, request);
    await refuseCancelledOwner(this.service, request);
    const actor = await this.service.actorIssuer.issue(request.context);
    let verifiedGrantId: string | undefined;
    if (
      request.definition.confirmation === 'humanRequired' ||
      request.channel === 'WORKFLOW'
    ) {
      verifiedGrantId = this.service.verifyConfirmation?.(
        request.view,
        request.definition,
        request.input,
        request.confirmationGrant ?? null,
      );
      const human =
        actor.actor.approvingHumanId ??
        (actor.actor.executionPrincipal.kind === 'HUMAN'
          ? actor.actor.executionPrincipal.principalId
          : null);
      if (!this.service.approvalPool || !verifiedGrantId || !human)
        return refused('booking.approvalRequired');
      await this.service.approvalPool.query(
        'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [
          verifiedGrantId,
          request.context.tenantId,
          request.context.environmentId,
          request.context.principalId,
          human,
          request.view.release.releaseId,
          request.view.pointer.fence,
          request.definition.operationId,
          request.idempotencyKey,
          command,
          request.channel,
        ],
      );
    }
    const result = await withIdempotentTransaction(
      this.service.pool,
      request.context,
      async (client) => {
        const response = await client.query<{
          result: BookingDecision & {
            refused?: string;
            changeDocumentId: string;
            domainEventId: string;
            invocationId: string;
            outboxId: string;
          };
        }>('SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result', [
          request.view.release.releaseId,
          request.view.pointer.fence,
          request.definition.operationId,
          request.idempotencyKey,
          command,
          {
            ...actor.actor,
            approvalGrantId: verifiedGrantId,
            requestId: actor.requestId,
            channel: request.channel,
            policyVersion: request.policyVersion,
          },
        ]);
        return response.rows[0]!.result;
      },
    );
    if (result.refused) return refused(result.refused);
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const read = await this.service.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      if (
        read.outcome !== 'exact' ||
        read.records[0]?.recordId !== input.recordId
      )
        return refused();
      record = read.records[0]!;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: record,
      ...(record ? { capabilityResult: bookingDecision(result) } : {}),
      trust: {
        changeDocumentId: result.changeDocumentId,
        domainEventId: result.domainEventId,
        invocationId: result.invocationId,
        outboxId: result.outboxId,
      },
      unsupportedReason: null,
    };
  }
}

export const BOOKING_CAPABILITY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: BOOKING_CAPABILITY,
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'booking.endpointUnavailable',
    },
    create: (service) => new BookingCapabilityExecutor(service),
  };

export function registerBookingDueWork(
  pool: Pick<Pool, 'query'>,
): ScheduledWorker {
  const batchSize = 16;
  return {
    async poll() {
      await pool.query('SELECT platform.booking_sweep_due($1)', [batchSize]);
    },
  };
}
