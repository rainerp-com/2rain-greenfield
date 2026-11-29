import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CUSTODY_CAPABILITY,
  type CustodyBinding,
} from '../../canonical-model/src/custody.js';
import { SavedDateTimeSchema } from '../../canonical-model/src/date-time-field.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationAuthorizationRequest as Prepare,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationExecutionRequest as Execute,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { dateTimeScalars } from './date-time-storage.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';

function unavailable(): never {
  throw Object.assign(new Error('custody.unavailable'), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}
const Input = z.strictObject({
  recordId: z.uuid(),
  expectedRevision: z.int().positive(),
  arguments: z.strictObject({
    companyId: z.uuid(),
    parentRevision: z.int().positive().optional(),
    kindRevision: z.int().positive(),
  }),
});
type Input = z.infer<typeof Input>;
type Stored = StorageTargetPayloadV1['entities'][number];
type Service = PostgresCapabilityOperationExecutorContext;
interface ReadFence {
  table: string;
  id: string;
  owned: boolean;
  revision: number;
  order: number;
  permission: string;
  resource: string;
}
interface Prepared {
  request: Prepare;
  input: Input;
  policyVersion: string;
  effect: Awaited<ReturnType<typeof readEffect>>;
}

async function readEffect(
  service: Service,
  storage: StorageTargetPayloadV1,
  request: Prepare,
  b: CustodyBinding,
  input: Input,
) {
  const company = input.arguments.companyId;
  const reads: ReadFence[] = [];
  const entity = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? unavailable();
  const relation = (id: string) =>
    storage.relations.find((r) => r.relationId === id) ?? unavailable();
  const column = (e: Stored, id: string) =>
    e.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    unavailable();
  const links = [
    { relationId: b.event.positionRelationId },
    b.parent,
    b.holder,
    b.obligor,
    b.kind,
    b.lot,
  ].flatMap((r) => (r ? [r.relationId] : []));
  const get = async (
    queryId: string,
    id: string,
    order: number,
    withLinks = false,
  ) => {
    const query = registeredQueryFromPinnedView(request.view, queryId);
    if (
      !query ||
      query.queryType !== 'get' ||
      query.readModel ||
      query.tier !== 'q0'
    )
      return unavailable();
    const table = entity(query.sourceEntityId);
    if (!table.legalEntity) {
      const allowed = await withTrustedRequestTransaction(
        service.pool,
        request.context,
        async (client) =>
          (
            await client.query<{ allowed: boolean }>(
              'SELECT platform.custody_permitted($1,$2,$3) AS allowed',
              [company, query.permissionId, query.sourceEntityId],
            )
          ).rows[0]?.allowed,
      );
      if (!allowed) return unavailable();
    }
    const scope = query.legalEntityScope;
    if (table.legalEntity && scope?.cardinality !== 'exactlyOne')
      return unavailable();
    const targets = withLinks
      ? [
          ...new Set(
            links.filter((r) => relation(r).sourceEntityId === table.entityId),
          ),
        ]
      : [];
    const result = await service.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId: id,
        ...(scope && { [scope.operand.parameterId]: company }),
        ...(targets.length && { relationTargets: targets }),
      },
    });
    const row = result.records[0];
    if (
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      !row ||
      row.recordId !== id ||
      row.archived ||
      row.entityId !== table.entityId
    )
      return unavailable();
    reads.push({
      table: table.physicalTableName,
      id: row.recordId,
      owned: !!table.legalEntity,
      revision: row.revision,
      order,
      permission: query.permissionId,
      resource: query.sourceEntityId,
    });
    return row;
  };
  const line = await get(b.recordQueryId, input.recordId, 1, true);
  const linked = (row: SemanticRecordDto, id: string) =>
    row.relationLabels?.[id]?.recordId ?? unavailable();
  const header = b.parent
    ? await get(b.parent.queryId, linked(line, b.parent.relationId), 0, true)
    : line;
  const target = async (role: CustodyBinding['kind']) => {
    const owner =
      relation(role.relationId).sourceEntityId === line.entityId
        ? line
        : header;
    return get(role.queryId, linked(owner, role.relationId), 2, role === b.lot);
  };
  const holder = await target(b.holder);
  const obligor =
    b.obligor.relationId === b.holder.relationId &&
    b.obligor.queryId === b.holder.queryId
      ? holder
      : await target(b.obligor);
  const kind = await target(b.kind);
  const lot = b.lot && (await target(b.lot));
  if (lot) {
    const position = await get(
      b.position.queryId,
      linked(lot, b.event.positionRelationId),
      3,
    );
    if (
      position.withheldFieldIds?.includes(b.aggregateFieldId) ||
      position.values[b.aggregateFieldId] == null
    )
      return unavailable();
  }
  if (
    line.revision !== input.expectedRevision ||
    (b.parent && header.revision !== input.arguments.parentRevision) ||
    kind.revision !== input.arguments.kindRevision ||
    header.values[b.eligibleState.fieldId] !== b.eligibleState.value
  )
    return unavailable();
  const value = line.values[b.quantityFieldId];
  const quantity =
    typeof value === 'string' && /^[1-9]\d*$/u.test(value)
      ? Number(value)
      : value;
  const effectiveAt = SavedDateTimeSchema.safeParse(
    line.values[b.effectiveFieldId],
  ).data;
  const countUnit = kind.values[b.countUnitFieldId];
  const reason = b.reasonFieldId ? line.values[b.reasonFieldId] : undefined;
  if (
    typeof quantity !== 'number' ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    !effectiveAt ||
    typeof countUnit !== 'string' ||
    !countUnit.trim() ||
    (b.reasonFieldId && (typeof reason !== 'string' || !reason.trim()))
  )
    return unavailable();
  // Issuing the first lot has no parent row to get. Authorize both complete
  // reads through their released queries, including on issue and replay.
  const positionRead = registeredQueryFromPinnedView(
    request.view,
    b.position.queryId,
  );
  const rollup =
    positionRead?.rollups?.find((r) => r.fieldId === b.aggregateFieldId) ??
    unavailable();
  const outputReads = [];
  for (const queryId of [b.position.listQueryId, rollup.lineQueryId]) {
    const query = registeredQueryFromPinnedView(request.view, queryId);
    if (
      query?.queryType !== 'list' ||
      query.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const result = await service.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        [query.legalEntityScope.operand.parameterId]: company,
        limit: 1,
      },
    });
    if (result.outcome !== 'exact') return unavailable();
    outputReads.push({
      permission: query.permissionId,
      resource: query.sourceEntityId,
    });
  }
  const position = entity(b.position.entityId),
    event = entity(b.event.entityId);
  if (!position.confirmedFact || !event.confirmedFact) return unavailable();
  const pos = b.position,
    ev = b.event;
  const dateCells = Object.fromEntries(
    Object.entries(dateTimeScalars(ev.dateFieldId, effectiveAt)).map(
      ([fieldId, value]) => [column(event, fieldId), value],
    ),
  );
  return {
    positionType: pos.entityId,
    eventType: ev.entityId,
    partyType: holder.entityId,
    holderId: holder.recordId,
    obligorId: obligor.recordId,
    kindType: kind.entityId,
    kindId: kind.recordId,
    sourceType: header.entityId,
    sourceId: header.recordId,
    lineType: line.entityId,
    lineId: line.recordId,
    ...(lot && { lotId: lot.recordId }),
    action: b.action,
    direction: b.direction,
    quantity,
    effectiveAt,
    countUnit,
    maximumLines: b.maximumLines,
    ...(typeof reason === 'string' && { reason }),
    outputReads,
    writePermission: request.definition.permissionId,
    reads,
    projection: {
      position: {
        table: position.physicalTableName,
        cells: {
          [relation(pos.holderRelationId).relationColumn.physicalName]:
            holder.recordId,
          [relation(pos.kindRelationId).relationColumn.physicalName]:
            kind.recordId,
          [column(position, pos.directionFieldId)]: b.direction,
        },
      },
      event: {
        table: event.physicalTableName,
        positionColumn: relation(ev.positionRelationId).relationColumn
          .physicalName,
        lotColumn: column(event, ev.lotFieldId),
        cells: {
          ...dateCells,
          [column(event, ev.deltaFieldId)]:
            b.action === 'issue' ? quantity : -quantity,
          [column(event, ev.actionFieldId)]: b.action,
          [column(event, ev.actorFieldId)]: request.context.principalId,
          [column(event, ev.sourceFieldId)]: header.recordId,
          [column(event, ev.lineFieldId)]: line.recordId,
        },
      },
    },
  };
}

class CustodyExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = CUSTODY_CAPABILITY;
  readonly #prepared = new WeakMap<Authorization, Prepared>();
  constructor(
    private readonly service: Service,
    private readonly storage: StorageTargetPayloadV1,
  ) {}

  async prepareAuthorization(request: Prepare): Promise<Authorization> {
    if (
      trustedContextForRequestRuntimeView(request.view) !== request.context ||
      !parsePinnedOperationCatalog(
        request.view.projections.operation.payload,
      ).includes(request.definition)
    )
      return unavailable();
    const binding = request.definition.custody,
      input = Input.safeParse(request.input).data,
      scope = request.readBackDefinition.legalEntityScope;
    if (
      !input ||
      !binding ||
      scope?.cardinality !== 'exactlyOne' ||
      request.readBackDefinition.queryId !== binding.recordQueryId ||
      request.definition.effect.capability.targetId !== this.capabilityId
    )
      return unavailable();
    // A grant revoked during any of the reads changes the epoch and refuses at consumption.
    const version = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      async (client) => {
        const row = (
          await client.query<{ version: string }>(
            'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
            [request.context.tenantId, request.context.environmentId],
          )
        ).rows[0]!;
        return currentPolicyVersionOf(row.version);
      },
    );
    let effect: Prepared['effect'];
    try {
      effect = await readEffect(
        this.service,
        this.storage,
        request,
        binding,
        input,
      );
    } catch (e) {
      if (
        e instanceof SemanticQueryPolicyDeniedError ||
        (e instanceof ModuleRuntimeInterpreterError &&
          e.code === 'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND')
      )
        return unavailable();
      throw e;
    }
    const company = input.arguments.companyId;
    const authorization = {
      decisionInput: { legalEntityId: company },
      legalEntityReadScopeIds: [company],
      readBackArguments: {
        recordId: input.recordId,
        [scope.operand.parameterId]: company,
      },
    };
    this.#prepared.set(authorization, {
      request,
      input,
      policyVersion: version,
      effect,
    });
    return authorization;
  }

  async execute(req: Execute): Promise<SemanticOperationResultEnvelope> {
    const p = this.#prepared.get(req.authorization);
    this.#prepared.delete(req.authorization);
    if (
      !p ||
      p.request.view !== req.view ||
      p.request.context !== req.context ||
      p.request.definition !== req.definition ||
      p.request.input !== req.input ||
      p.request.inputDigest !== req.inputDigest ||
      p.request.idempotencyKey !== req.idempotencyKey ||
      p.request.readBackDefinition !== req.readBackDefinition ||
      p.policyVersion !== req.policyVersion
    )
      return unavailable();
    const grant = this.service.verifyConfirmation?.(
      req.view,
      req.definition,
      req.input,
      req.confirmationGrant ?? null,
    );
    const actor = await this.service.actorIssuer.issue(req.context);
    const human =
      actor.actor.approvingHumanId ??
      (actor.actor.executionPrincipal.kind === 'HUMAN'
        ? req.context.principalId
        : null);
    if (!grant || !human || !this.service.approvalPool) return unavailable();
    const { companyId } = p.input.arguments;
    const { releaseId, contentHash: releaseContentHash } = req.view.release;
    const actionId = req.definition.operationId,
      idempotencyKey = req.idempotencyKey,
      inputDigest = req.inputDigest;
    await this.service.approvalPool.query(
      'SELECT platform.custody_attest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
      [
        grant,
        req.context.tenantId,
        req.context.environmentId,
        companyId,
        req.context.principalId,
        human,
        releaseId,
        req.view.pointer.fence,
        req.policyVersion,
        actionId,
        idempotencyKey,
        inputDigest,
        req.channel,
        p.effect,
      ],
    );
    const args = [grant, companyId, idempotencyKey, inputDigest, p.effect];
    const result = await new PostgresTrustService(this.service.pool)
      .executeIdempotentAcceptedMutation(
        req.context,
        actor,
        {
          actionId,
          idempotencyKey,
          inputDigest,
          releaseId,
          releaseContentHash,
        },
        async (client) => {
          const row = (
            await client.query<{
              event_id: string;
              invocation_id: string;
              position_id: string;
            }>('SELECT * FROM platform.custody_append($1,$2,$3,$4,$5)', args)
          ).rows[0]!;
          const metadata = {
            event: { classification: 'INTERNAL' as const, value: row.event_id },
            position: {
              classification: 'INTERNAL' as const,
              value: row.position_id,
            },
          };
          return {
            mutationResult: { eventId: row.event_id },
            command: {
              actionId,
              releaseId,
              releaseContentHash,
              invocationId: row.invocation_id,
              channel: req.channel,
              correlationId: randomUUID(),
              causationId: null,
              metadata,
              policy: {
                decision: 'ALLOW',
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
                policyVersion: req.policyVersion,
                evaluatorVersion: req.policyEvaluatorVersion,
                relevantInputs: metadata,
              },
              change: {
                recordId: p.effect.sourceId,
                recordType: p.effect.sourceType,
                revision:
                  p.input.arguments.parentRevision ?? p.input.expectedRevision,
                changeDocumentId: randomUUID(),
                changes: [
                  {
                    fieldId: 'custodyEvent',
                    classification: 'INTERNAL',
                    oldState: { state: 'ABSENT' },
                    newState: { state: 'VALUE', value: row.event_id },
                  },
                ],
              },
              event: {
                eventType: actionId.replace(':operation.', ':event.'),
                eventSchemaVersion: 'northstar.custody/v1',
                eventId: randomUUID(),
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey: row.invocation_id,
              },
            },
          };
        },
        undefined,
        async (client) => {
          await client.query(
            'SELECT platform.custody_lock($1,$2,$3,$4,$5)',
            args,
          );
        },
      )
      .catch((error: unknown) => {
        if (error instanceof Error && error.message === 'custody.unavailable')
          return unavailable();
        throw error;
      });
    const back = await this.service.queryGateway
      .invoke(req.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: req.readBackDefinition.queryId,
        arguments: req.authorization.readBackArguments,
      })
      .catch((error: unknown) => {
        if (error instanceof SemanticQueryPolicyDeniedError) return null;
        throw error;
      });
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: actionId,
      outcome: 'succeeded',
      readBack: back?.records[0] ?? null,
      unsupportedReason: null,
      trust: {
        invocationId: result.invocationId,
        changeDocumentId: result.changeDocumentId,
        domainEventId: result.domainEventId,
        outboxId: result.outboxId,
      },
    };
  }
}

export const CUSTODY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: CUSTODY_CAPABILITY,
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'custody.unavailable',
    },
    create(service) {
      return new CustodyExecutor(
        service,
        service.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as StorageTargetPayloadV1,
      );
    },
  };
