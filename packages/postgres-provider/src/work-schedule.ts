/**
 * SHIFTS slice 1: the provider half of `schedule.work/v1`.
 *
 * - The record-page Task path: a registered capability executor behind the
 *   operation gateway (the gateway checks the operation, read-back and company
 *   permissions first; `platform.schedule_apply` checks manage and the
 *   record's read permission again in SQL, in the worker's company, or
 *   tenant-wide for a shared worker).
 * - The Shifts read: a read model over `platform.schedule_for_record`.
 * - My shifts: the signed-in person's own shifts (`platform.schedule_my_shifts`).
 */
import type { Pool } from 'pg';

import {
  SCHEDULE_CAPABILITY,
  SCHEDULE_READ_BINDING,
} from '@north-star/canonical-model';

import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { PROJECTION_FAMILY_IDS } from '@north-star/compiler';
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

function refused(
  reason = 'schedule.endpointUnavailable',
  other: Readonly<Record<string, unknown>> | null = null,
): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    // Ruling 6b: the other worker record of the same person, for the page to
    // name when the viewer can read it (never a pattern, A10).
    ...(other ? { scheduleOther: other } : {}),
  });
}

type WriterResult = Record<string, ImmutableJsonValue> & {
  readonly refused?: string;
  readonly changeDocumentId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
};

const TRUST_KEYS = new Set([
  'refused',
  'changeDocumentId',
  'domainEventId',
  'invocationId',
  'outboxId',
]);
/** The writer's result without its trust ids (they travel in `trust`). */
export function scheduleDecision(
  result: Record<string, ImmutableJsonValue>,
): Record<string, ImmutableJsonValue> {
  return Object.fromEntries(
    Object.entries(result).filter(([k]) => !TRUST_KEYS.has(k)),
  );
}

/**
 * The writer's input: the record and the command's arguments, passed through
 * unfiltered. The closed key list is the writer's: SQL is the one authority
 * that refuses a client-supplied instant, actor or company.
 */
export function scheduleCommand(
  input: unknown,
): Record<string, ImmutableJsonValue> | null {
  if (!object(input) || typeof input.recordId !== 'string') return null;
  if (Object.keys(input).some((k) => k !== 'recordId' && k !== 'arguments'))
    return null;
  const args = input.arguments ?? {};
  if (!object(args)) return null;
  return {
    ...(args as Record<string, ImmutableJsonValue>),
    recordId: input.recordId,
  };
}

class ScheduleCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = SCHEDULE_CAPABILITY;
  private readonly prepared = new WeakMap<Authorization, Preparation>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
  ) {}

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = request.definition.workSchedule;
    const input = request.input;
    if (
      !binding ||
      binding.bindingVersion !== 'schedule.work/v1' ||
      !object(input) ||
      // No record revision: a schedule command changes no record field.
      Object.hasOwn(input, 'expectedRevision') ||
      !scheduleCommand(input) ||
      request.readBackDefinition.sourceEntityId !== binding.entityId ||
      request.readBackDefinition.queryType !== 'get'
    )
      return refused('schedule.inputRefused');
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find(
      (entry) =>
        entry.entityId === binding.entityId && entry.lifecycle === 'active',
    );
    if (!entity || !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName))
      return refused();
    // Discovery of the worker's company for the gateway's company checks; the
    // writer reads it again under lock. A shared type has no company.
    const scope = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const owner = await client.query<{ company: string | null }>(
            `SELECT ${entity.legalEntity ? 'legal_entity_id' : 'NULL::uuid'} AS company
           FROM north_star_module."${entity.physicalTableName}" WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
            [
              request.context.tenantId,
              request.context.environmentId,
              input.recordId,
            ],
          );
          return owner.rows[0] ?? refused();
        }),
    );
    const queryScope = request.readBackDefinition.legalEntityScope;
    if (Boolean(scope.company) !== Boolean(queryScope)) return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: scope.company
        ? { legalEntityId: scope.company }
        : Object.freeze({}),
      legalEntityReadScopeIds: scope.company ? [scope.company] : [],
      readBackArguments: {
        recordId: input.recordId as string,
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
    const binding = request.definition.workSchedule;
    const command = scheduleCommand(request.input);
    if (
      !prepared ||
      !binding ||
      !command ||
      prepared.context !== request.context ||
      prepared.view !== request.view ||
      prepared.definition !== request.definition ||
      prepared.input !== request.input ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition
    )
      return refused();
    const actor = await this.service.actorIssuer.issue(request.context);
    const result = await withIdempotentTransaction(
      this.service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ result: WriterResult }>(
            'SELECT platform.schedule_apply($1,$2,$3,$4,$5,$6) AS result',
            [
              request.view.release.releaseId,
              request.view.pointer.fence,
              request.definition.operationId,
              request.idempotencyKey,
              command,
              {
                ...actor.actor,
                requestId: actor.requestId,
                channel: request.channel,
                policyVersion: request.policyVersion,
              },
            ],
          )
        ).rows[0]!.result,
    );
    if (result.refused)
      return refused(
        result.refused,
        typeof result.otherRecordId === 'string' &&
          typeof result.otherEntityId === 'string'
          ? {
              entityId: result.otherEntityId,
              recordId: result.otherRecordId,
              companyId:
                typeof result.otherCompanyId === 'string'
                  ? result.otherCompanyId
                  : null,
            }
          : null,
      );
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const read = await this.service.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      if (
        read.outcome === 'exact' &&
        read.records[0]?.recordId === command.recordId
      )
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
      capabilityResult: scheduleDecision(result),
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

export const SCHEDULE_CAPABILITY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: SCHEDULE_CAPABILITY,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'schedule.inputRefused',
    },
    create: (service) => new ScheduleCapabilityExecutor(service),
  };

/**
 * The Shifts read: the base get answers the record under the viewer's company
 * scope; the record's shifts are added as one metric value. SQL checks the
 * block's own Shifts read permission in the record's company again (A11).
 */
export function scheduleReadModel(pool: Pool): SemanticQueryReadModelExecutor {
  return async ({ view, definition, result }) => {
    if (result.outcome !== 'exact') return result;
    const row = result.records[0];
    const binding = definition.readModel;
    if (
      !row ||
      result.records.length !== 1 ||
      binding?.binding !== SCHEDULE_READ_BINDING ||
      !binding.resultFields.shifts ||
      definition.queryType !== 'get'
    )
      throw new Error('schedule.invalidShiftsBinding');
    const shifts = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ shifts: ImmutableJsonValue }>(
            'SELECT platform.schedule_for_record($1,$2,$3,$4) AS shifts',
            [
              view.release.releaseId,
              definition.permissionId,
              definition.sourceEntityId,
              row.recordId,
            ],
          )
        ).rows[0]!.shifts,
    );
    return {
      ...result,
      records: [
        {
          ...row,
          values: { ...row.values, [binding.resultFields.shifts]: shifts },
        },
      ],
    };
  };
}

export interface MyShiftsView {
  readonly linked: boolean;
  readonly people: readonly Record<string, unknown>[];
}

/** My shifts: the signed-in person's own shifts, read on the server. */
export function createMyShiftsGateway(pool: Pool): {
  myShifts(view: RequestRuntimeView): Promise<MyShiftsView>;
} {
  return {
    async myShifts(view) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ shifts: MyShiftsView }>(
              'SELECT platform.schedule_my_shifts($1) AS shifts',
              [view.release.releaseId],
            )
          ).rows[0]!.shifts,
      );
    },
  };
}
