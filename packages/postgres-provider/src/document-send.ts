/**
 * MARK-SENT-1: who sent an issued document, how, to whom and when.
 *
 * - The writer: a person-confirmed capability under the document's own Issue
 *   permission. The gateway decides for the record's STORED company; the
 *   confirmation is spent once in SQL; `open_item_send_apply` (0243) locks the
 *   document, asks the permission again in its company and writes what was
 *   confirmed. The document itself is not changed.
 * - The reader: what was recorded for documents the page already read.
 */
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  DOCUMENT_SEND_CAPABILITY,
  DocumentNotSentArguments,
  DocumentSentArguments,
  isDocumentSendWay,
  type DocumentSend,
  type DocumentSending,
} from '../../canonical-model/src/document-send.js';
import { OPEN_ITEM_EVENT_SCHEMA_VERSION } from '../../canonical-model/src/open-item.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  documentSendOf,
  mayReadAddressee,
} from '../../runtime/src/document-send-operations.js';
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
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  currentPolicyVersionOf,
  isCurrentPolicyVersion,
} from './current-policy.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { OpenItemStorage } from './open-item-capability-executor.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const INVALID = 'openItem.sendInput';
const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function refused(reason: string = INVALID): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

interface Prepared {
  readonly request: Preparation;
  readonly company: string;
  readonly recordId: string;
}
type Written = {
  readonly sendNo: number;
  readonly revision: number;
  readonly reason?: string;
  readonly sentOn?: string;
  readonly way?: string;
  readonly sentTo?: string;
};

class DocumentSendExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = DOCUMENT_SEND_CAPABILITY;
  readonly #prepared = new WeakMap<Authorization, Prepared>();
  readonly #storage: OpenItemStorage;
  constructor(
    private readonly context: PostgresCapabilityOperationExecutorContext,
    storage: StorageTargetPayloadV1,
  ) {
    this.#storage = new OpenItemStorage(storage);
  }

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = request.definition.documentSend;
    const { input } = request;
    const scope = request.readBackDefinition.legalEntityScope;
    if (
      !binding ||
      request.readBackDefinition.queryType !== 'get' ||
      request.readBackDefinition.sourceEntityId !== binding.entityId ||
      scope?.cardinality !== 'exactlyOne' ||
      !object(input) ||
      Object.keys(input).some(
        (key) => !['recordId', 'expectedRevision', 'arguments'].includes(key),
      ) ||
      typeof input.recordId !== 'string' ||
      !UUID.test(input.recordId) ||
      !Number.isSafeInteger(input.expectedRevision) ||
      Number(input.expectedRevision) < 1 ||
      !(
        binding.action === 'sent'
          ? DocumentSentArguments
          : DocumentNotSentArguments
      ).safeParse(input.arguments).success
    )
      return refused();
    const recordId = input.recordId;
    const entity = this.#storage.entity(binding.entityId);
    // The company is the document's stored one, never an input: a person of
    // one company naming another's document is decided for the document's.
    const company = await withTrustedRequestTransaction(
      this.context.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(
          client,
          async () =>
            (
              await client.query<{ company: string }>(
                `SELECT ${this.#storage.company(entity)}::text AS company FROM ${this.#storage.table(entity)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
                [
                  request.context.tenantId,
                  request.context.environmentId,
                  recordId,
                ],
              )
            ).rows[0]?.company,
        ),
    );
    if (!company) return refused('openItem.recordMissing');
    const authorization: Authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: company }),
      legalEntityReadScopeIds: Object.freeze([company]),
      readBackArguments: Object.freeze({
        [scope.operand.parameterId]: company,
        recordId,
      }),
    });
    this.#prepared.set(authorization, { request, company, recordId });
    return authorization;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    const { context, definition, view } = request;
    if (
      !prepared ||
      prepared.request.context !== context ||
      prepared.request.definition !== definition ||
      prepared.request.input !== request.input ||
      prepared.request.inputDigest !== request.inputDigest ||
      prepared.request.readBackDefinition !== request.readBackDefinition ||
      prepared.request.view !== view
    )
      return refused();
    const { company, recordId } = prepared;
    const grant = this.context.verifyConfirmation?.(
      view,
      definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const actor = await this.context.actorIssuer.issue(context);
    const human =
      actor.actor.approvingHumanId ??
      (actor.actor.executionPrincipal.kind === 'HUMAN'
        ? actor.actor.executionPrincipal.principalId
        : null);
    if (!this.context.approvalPool || !grant || !human)
      return refused('openItem.approvalRequired');
    const confirmed = [
      view.release.releaseId,
      view.pointer.fence,
      definition.operationId,
      request.idempotencyKey,
      JSON.stringify(request.input),
      request.channel,
    ] as const;
    await this.context.approvalPool.query(
      'SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [
        grant,
        this.capabilityId,
        context.tenantId,
        context.environmentId,
        context.principalId,
        human,
        ...confirmed,
      ],
    );
    const trust = await new PostgresTrustService(
      this.context.pool,
    ).executeIdempotentAcceptedMutation<{
      readonly recordId: string;
      readonly revision: number;
    }>(
      context,
      actor,
      {
        actionId: definition.operationId,
        idempotencyKey: request.idempotencyKey,
        inputDigest: request.inputDigest,
        releaseContentHash: view.release.contentHash,
        releaseId: view.release.releaseId,
        pointerId: view.pointer.pointerId,
        fence: view.pointer.fence,
      },
      async (client) => {
        const invocationId = (
          await client.query<{ invocation: string }>(
            'SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8) AS invocation',
            [grant, this.capabilityId, ...confirmed],
          )
        ).rows[0]!.invocation;
        // The policy the gateway decided under still holds, held to commit.
        if (!isCurrentPolicyVersion(request.policyVersion))
          return refused('openItem.policyUnverifiable');
        const epoch = await client.query<{ version: string }>(
          'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
          [context.tenantId, context.environmentId],
        );
        if (
          currentPolicyVersionOf(epoch.rows[0]?.version) !==
          request.policyVersion
        )
          return refused('openItem.policyChanged');
        const written = await client
          .query<{ result: Written }>(
            'SELECT platform.open_item_send_apply($1,$2) AS result',
            [grant, recordId],
          )
          .then(
            ({ rows }) => rows[0]!.result,
            (error: unknown) => {
              const reason =
                error instanceof Error &&
                /^openItem\.[A-Za-z]+$/u.exec(error.message)?.[0];
              if (reason) return refused(reason);
              throw error;
            },
          );
        const facts = Object.fromEntries(
          (['sentOn', 'way', 'sentTo', 'reason'] as const).flatMap((key) =>
            written[key] === undefined ? [] : [[key, written[key]!]],
          ),
        );
        const metadata = Object.fromEntries(
          Object.entries({
            legalEntityId: company,
            operationId: definition.operationId,
            sendNo: String(written.sendNo),
            ...facts,
          }).map(([key, value]) => [
            key,
            { classification: 'INTERNAL' as const, value },
          ]),
        );
        return {
          mutationResult: { recordId, revision: written.revision },
          command: {
            actionId: definition.operationId,
            causationId: null,
            channel: request.channel,
            correlationId: randomUUID(),
            invocationId,
            metadata,
            releaseContentHash: view.release.contentHash,
            releaseId: view.release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: request.policyEvaluatorVersion,
              policyVersion: request.policyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
              changeDocumentId: randomUUID(),
              recordId,
              recordType: definition.documentSend!.entityId,
              revision: written.revision,
              changes: Object.entries(facts).map(([key, value]) => ({
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId(
                  `northstar.openitem:field.send_${key.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}`,
                ),
                oldState: { state: 'ABSENT' as const },
                newState: { state: 'VALUE' as const, value },
              })),
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: OPEN_ITEM_EVENT_SCHEMA_VERSION,
              eventType: definition.operationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${definition.operationId}:${context.principalId}:${request.idempotencyKey}`,
            },
          },
        };
      },
    );
    let readBack: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const read = await this.context.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      readBack = read.records.find((row) => row.recordId === recordId) ?? null;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: definition.operationId,
      outcome: 'succeeded',
      readBack,
      trust: {
        changeDocumentId: trust.changeDocumentId,
        domainEventId: trust.domainEventId,
        invocationId: trust.invocationId,
        outboxId: trust.outboxId,
      },
      unsupportedReason: null,
    };
  }
}

export const DOCUMENT_SEND_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: DOCUMENT_SEND_CAPABILITY,
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: INVALID,
    },
    create(context: PostgresCapabilityOperationExecutorContext) {
      return new DocumentSendExecutor(
        context,
        context.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as StorageTargetPayloadV1,
      );
    },
  });

/**
 * What was recorded for these documents, newest first. The caller read each
 * one under the viewer's own rights; its company is matched again in SQL.
 * Here, for every caller at once, "to whom" is left out for a person who may
 * not see the document's customer.
 */
export type DocumentSendReader = (
  view: RequestRuntimeView,
  entityId: string,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, DocumentSending>>;

export function documentSendReader(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
): DocumentSendReader {
  return async (view, entityId, companies, recordIds) => {
    const send = documentSendOf(
      parsePinnedOperationCatalog(view.projections.operation.payload),
      entityId,
    )?.documentSend;
    const shown =
      !!send && (await mayReadAddressee(view, queries, send, companies));
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const found = new Map<
          string,
          { sends: DocumentSend[]; carriedIn: boolean }
        >();
        if (!recordIds.length) return found;
        const { rows } = await client.query<{
          record_id: string;
          send_no: number | null;
          carried_in: boolean;
          sent_on: string;
          way: string;
          sent_to: string;
          recorded_by: string | null;
          recorded_on: string;
          withdrawn_reason: string | null;
          withdrawn_by: string | null;
          withdrawn_on: string | null;
        }>(
          'SELECT * FROM platform.open_item_sends_of($1,$2::uuid[],$3::uuid[])',
          [entityId, companies, recordIds],
        );
        for (const row of rows) {
          const sends = found.get(row.record_id)?.sends ?? [];
          found.set(row.record_id, { sends, carriedIn: row.carried_in });
          if (row.send_no === null) continue;
          if (!isDocumentSendWay(row.way))
            throw new Error('a recorded send has an unknown way');
          sends.push({
            sendNo: row.send_no,
            sentOn: row.sent_on,
            way: row.way,
            sentTo: shown ? row.sent_to : null,
            recordedBy: row.recorded_by,
            recordedOn: row.recorded_on,
            withdrawn:
              row.withdrawn_reason === null
                ? null
                : {
                    reason: row.withdrawn_reason,
                    recordedBy: row.withdrawn_by,
                    recordedOn: row.withdrawn_on!,
                  },
          });
        }
        return found;
      },
    );
  };
}
