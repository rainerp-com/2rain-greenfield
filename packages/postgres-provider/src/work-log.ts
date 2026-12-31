import { askAhead, settlePress } from './ready-before.js';
/**
 * WORK-LOG slice 1: the provider half of `worklog.entry/v1`.
 *
 * - The record-page Task path: a registered capability executor behind the
 *   operation gateway (the gateway checks the operation, read-back and company
 *   permissions first; `platform.worklog_apply` checks the write, log-read and
 *   record-read permissions again in SQL, in the record's own company).
 * - The work log read: a read model over `platform.work_log_for_record`.
 */
import type { Pool } from 'pg';

import {
  WORK_LOG_CAPABILITY,
  WORK_LOG_READ_BINDING,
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

function refused(reason = 'workLog.endpointUnavailable'): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

export interface WorkLogDecision {
  readonly entryId: string;
  readonly entryNo: number;
  readonly authorName: string;
  readonly categoryLabel: string | null;
  readonly channel: 'person' | 'assistant';
  readonly recordedAt: string;
  readonly zone: string;
  readonly whenText: string;
}

type WriterResult = WorkLogDecision & {
  readonly refused?: string;
  readonly changeDocumentId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
};

/** The result sentence names the author the server resolved. No text comes back. */
export function workLogDecision(
  result: WorkLogDecision,
): Record<string, ImmutableJsonValue> {
  return {
    entryId: result.entryId,
    entryNo: result.entryNo,
    authorName: result.authorName,
    categoryLabel: result.categoryLabel,
    channel: result.channel,
    recordedAt: result.recordedAt,
    zone: result.zone,
    whenText: result.whenText,
  };
}

/**
 * The writer's input: the record and the command's arguments, passed through
 * unfiltered. The closed key list is the writer's (W1): SQL is the one
 * authority that refuses a client-supplied instant or author.
 */
export function workLogCommand(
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

class WorkLogCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = WORK_LOG_CAPABILITY;
  private readonly prepared = new WeakMap<Authorization, Preparation>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
  ) {}

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = request.definition.workLog;
    const input = request.input;
    if (
      !binding ||
      binding.bindingVersion !== 'worklog.entry/v1' ||
      !object(input) ||
      // No record revision: a log entry changes no record field.
      Object.hasOwn(input, 'expectedRevision') ||
      !workLogCommand(input) ||
      request.readBackDefinition.sourceEntityId !== binding.entityId ||
      request.readBackDefinition.queryType !== 'get'
    )
      return refused('workLog.inputRefused');
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find(
      (entry) =>
        entry.entityId === binding.entityId && entry.lifecycle === 'active',
    );
    if (
      !entity ||
      !entity.legalEntity ||
      !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName)
    )
      return refused();
    // Discovery of the record's company for the gateway's company checks; the
    // writer reads it again under lock and freezes it on the entry (W20).
    const scope = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const owner = await client.query<{ company: string | null }>(
            `SELECT legal_entity_id AS company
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
    if (!scope.company || !queryScope) return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: { legalEntityId: scope.company },
      legalEntityReadScopeIds: [scope.company],
      readBackArguments: {
        recordId: input.recordId as string,
        [queryScope.operand.parameterId]:
          queryScope.cardinality === 'exactlyOne'
            ? scope.company
            : [scope.company],
      },
    });
    this.prepared.set(authorization, request);
    return authorization;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.prepared.get(request.authorization);
    this.prepared.delete(request.authorization);
    const binding = request.definition.workLog;
    const command = workLogCommand(request.input);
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
    await askAhead(
      this.service.pool,
      request.context,
      request.view,
      request.definition.operationId,
      command.recordId,
      request.idempotencyKey,
    );
    const actor = await this.service.actorIssuer.issue(request.context);
    const result = await withIdempotentTransaction(
      this.service.pool,
      request.context,
      async (client) => {
        const { rows } = await client.query<{ result: WriterResult }>(
          'SELECT platform.worklog_apply($1,$2,$3,$4,$5,$6) AS result',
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
        );
        const written = rows[0]!.result;
        // CLOSE-LIST-1: the lists this press waits for, before it counts.
        await settlePress(this.service.pool, request.context, client, {
          operationId: request.definition.operationId,
          recordId: String(command.recordId),
          invocationId: written.refused ? undefined : written.invocationId,
        });
        return written;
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
      capabilityResult: workLogDecision(result),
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

export const WORK_LOG_CAPABILITY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: WORK_LOG_CAPABILITY,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'workLog.inputRefused',
    },
    create: (service) => new WorkLogCapabilityExecutor(service),
  };

/**
 * The work log read: the base get answers the record under the viewer's
 * company scope; the entries are added as one metric value. SQL filters on the
 * company again (W6) and checks the log's own read permission.
 */
export function workLogReadModel(pool: Pool): SemanticQueryReadModelExecutor {
  return async ({ view, definition, result, arguments: args }) => {
    if (result.outcome !== 'exact') return result;
    const row = result.records[0];
    const binding = definition.readModel;
    const scope = definition.legalEntityScope;
    const company =
      scope && object(args) ? args[scope.operand.parameterId] : null;
    const companies = (Array.isArray(company) ? company : [company]).filter(
      (id): id is string => typeof id === 'string',
    );
    if (
      !row ||
      result.records.length !== 1 ||
      binding?.binding !== WORK_LOG_READ_BINDING ||
      !binding.resultFields.entries ||
      definition.queryType !== 'get' ||
      !scope ||
      companies.length === 0
    )
      throw new Error('workLog.invalidEntriesBinding');
    const entries = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ entries: ImmutableJsonValue }>(
            'SELECT platform.work_log_for_record($1,$2,$3,$4,$5) AS entries',
            [
              view.release.releaseId,
              definition.permissionId,
              definition.sourceEntityId,
              row.recordId,
              companies,
            ],
          )
        ).rows[0]!.entries,
    );
    return {
      ...result,
      records: [
        {
          ...row,
          values: { ...row.values, [binding.resultFields.entries]: entries },
        },
      ],
    };
  };
}

/** The generic viewer value: the signed-in person's display name, read on the server. */
export function createViewerGateway(pool: Pool): {
  displayName(view: RequestRuntimeView): Promise<string | null>;
} {
  return {
    async displayName(view) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ name: string | null }>(
              'SELECT platform.viewer_display_name() AS name',
            )
          ).rows[0]?.name ?? null,
      );
    },
  };
}
