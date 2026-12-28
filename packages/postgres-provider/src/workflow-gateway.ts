import { LINKED_RULE_READ_POLICY_INPUT_KIND } from '../../canonical-model/src/formula-validation.js';
import {
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import {
  MalformedSemanticOperationRequestError,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
  SemanticOperationPolicyDeniedError,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryGateway,
  SemanticQueryPolicyDeniedError,
  type QueryPolicyNarrowingGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  CURRENT_POLICY_RUNTIME_BINDINGS,
  currentPolicyBindingsFromPermissions,
  extractLegalEntityScope,
  PostgresCurrentPolicyGateway,
  PostgresSemanticQueryDenialRecorder,
} from './current-policy.js';
import {
  ModuleRuntimeInterpreterError,
  PostgresModuleRuntimeInterpreter,
} from './module-runtime-interpreter.js';
import { FOLLOW_UP_OPEN } from './due-follow-up.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import {
  sha256,
  WorkflowPermanentEffectFailure,
  WorkflowEffectRefusal,
  WorkflowEffectSkipped,
  WorkflowRemedyRefused,
  type WorkflowGateway,
  type WorkflowRunPin,
} from './workflow-execution.js';
import { storageOf } from './charge-so-far.js';
import {
  companyQueriesOf,
  companyQueryDesign,
  type CompanyQueryDesign,
} from './company-query-read.js';
import { answerCompanyQueriesOf } from './company-query-source.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import { readEngine } from './workflow-engine-reads.js';
import type { WorkflowCall } from './workflow-sdk.js';

/** The worker gets only the same Semantic gateways a request would use. */
export class PostgresWorkflowGateway implements WorkflowGateway {
  readonly #loader: PostgresRequestRuntimeViewService;
  readonly #entryPolicy: PostgresCurrentPolicyGateway;
  /** The last design whose own queries were asked for; one walk of it. */
  #design: { readonly root: string; readonly of: CompanyQueryDesign } | null =
    null;

  constructor(
    private readonly pool: Pool,
    /** The same capability-declared write invariants a request's writer gets. */
    private readonly writeInvariants: readonly ModuleWriteInvariantProvider[],
    /**
     * G13 fix round 3 (B3): the deployment's read-ingress query policy
     * narrowing (`null`: none configured). Left out, a dispatch's rule read of
     * a total is unreadable (fail closed), never read as "no narrowing".
     */
    private readonly queryPolicyNarrowing?: QueryPolicyNarrowingGateway | null,
    /** Whether a company's own programs may run here: the composition's word,
     * and silence is no (`whoMayAsk`). */
    private readonly companyCodeHere = false,
  ) {
    this.#loader = new PostgresRequestRuntimeViewService(pool);
    this.#entryPolicy = new PostgresCurrentPolicyGateway(pool, []);
  }

  loadView(
    principal: Pick<
      TrustedRequestContext,
      'tenantId' | 'environmentId' | 'principalId'
    >,
  ): Promise<RequestRuntimeView> {
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async () => principal),
      this.#loader,
      this.#entryPolicy,
    );
    return entry.run({}, (view) => view);
  }

  async withRemedyAuthority<T>(
    operator: TrustedRequestContext,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return withTrustedRequestTransaction(
      this.pool,
      operator,
      async (client) => {
        await client.query(
          'SELECT * FROM platform.lock_release_activation_authority_epoch($1)',
          [operator.tenantId],
        );
        const { rows } = await client.query<{ eligible: boolean }>(
          `SELECT eligible FROM platform.release_approver_eligibility_events
           WHERE tenant_id = $1 AND principal_id = $2
           ORDER BY policy_version DESC LIMIT 1`,
          [operator.tenantId, operator.principalId],
        );
        if (!rows[0]?.eligible)
          throw new WorkflowRemedyRefused('Workflow remedy permission refused');
        return work(client);
      },
    );
  }

  async dispatch(
    run: WorkflowRunPin,
    call: Extract<WorkflowCall, { kind: 'query' | 'operation' }>,
    idempotencyKey: string,
  ): Promise<ImmutableJsonValue> {
    const declared =
      call.kind === 'query'
        ? [...run.grants.queries, ...(run.grants.reads ?? [])]
        : run.grants.operations;
    if (!declared.includes(call.id))
      throw new WorkflowEffectRefusal('definition-grant-refused');
    const scope = {
      tenantId: run.tenant_id,
      environmentId: run.environment_id,
    };
    const [actor, approver] = await Promise.all([
      this.loadView({ ...scope, principalId: run.automation_principal_id }),
      this.loadView({ ...scope, principalId: run.approver_id }),
    ]);
    for (const view of [actor, approver]) {
      if (
        view.release.releaseId !== run.release_id ||
        view.release.contentHash !== run.release_root ||
        view.pointer.pointerId !== run.pointer_id ||
        String(view.pointer.fence) !== run.execution_fence
      ) {
        throw new WorkflowEffectRefusal('stale-release-pin');
      }
    }

    const definition = await this.#loadDefinition(actor, scope);
    const bindings = currentPolicyBindingsFromPermissions(
      definition.permissions,
    );
    const operations = parsePinnedOperationCatalog(
      actor.projections.operation.payload,
    );
    const current = new PostgresCurrentPolicyGateway(
      this.pool,
      bindings,
      operations,
    );
    const activationPolicy = new PostgresCurrentPolicyGateway(
      this.pool,
      bindings,
      operations,
      (binding, liveRole, liveCompany) =>
        run.approver_grants.some(
          ([permission, resource, company, role]) =>
            permission === binding.permissionId &&
            resource === binding.resourceId &&
            company === liveCompany &&
            role === liveRole,
        ),
    );
    const byPermission = new Map(
      [...CURRENT_POLICY_RUNTIME_BINDINGS, ...bindings].map(
        (binding) => [binding.permissionId, binding] as const,
      ),
    );
    const intersection: CurrentPolicyGateway = {
      readCurrentVersion: (subject) => current.readCurrentVersion(subject),
      authorize: async (request) => {
        const binding = byPermission.get(request.permissionId);
        // Validation reads have their own policy input. A shared read needs a
        // global grant even when the enclosing write belongs to a company.
        const scope = extractLegalEntityScope(
          binding?.scopeMode === 'membershipOnly'
            ? null
            : request.decisionInput,
        );
        // SHARED-NAMES-1: a workflow reads whole records or nothing. The shared
        // names of its own role are never an answer to it.
        const {
          decision,
          decisionVersion,
          policyVersion,
          heldRoleGroups,
          sharedRecord,
        } = await current.authorize(request);
        const actorDecision = { decision, decisionVersion, policyVersion };
        // ROLE-LINE-1: only the rule of a line takes a tick for an answer; it
        // needs one, or the read itself, on both sides.
        const { decisionInput } = request;
        const ofRule =
          asObject(decisionInput).kind === LINKED_RULE_READ_POLICY_INPUT_KIND;
        if (
          !binding ||
          scope.status !== 'valid' ||
          !scope.legalEntityIds.every((id) => id === run.legal_entity_id) ||
          (actorDecision.decision !== 'ALLOW' &&
            !(ofRule && sharedRecord === true))
        )
          return { ...actorDecision, decision: 'DENY' };
        const human = await authorizeCurrentPolicy(
          activationPolicy,
          approver,
          request.permissionId,
          request.decisionInput,
        );
        if (ofRule)
          return {
            ...actorDecision,
            decision: 'DENY',
            ...((human.decision === 'ALLOW' || human.sharedRecord === true) &&
              human.policyVersion === actorDecision.policyVersion && {
                sharedRecord: true as const,
              }),
          };
        return {
          ...actorDecision,
          // READ-SCOPE-1: a workflow is kept from what its own roles are kept
          // from, and from what the person who approved it is.
          ...(heldRoleGroups &&
            human.heldRoleGroups && {
              heldRoleGroups: [...heldRoleGroups, ...human.heldRoleGroups],
            }),
          decision:
            human.decision === 'ALLOW' &&
            human.policyVersion === actorDecision.policyVersion
              ? 'ALLOW'
              : 'DENY',
        };
      },
    };
    const actorIssuer = new TrustedActorEnvelopeIssuer({
      async resolve(context) {
        if (context.principalId !== run.automation_principal_id)
          throw new Error('Workflow attribution principal mismatch');
        return {
          executionPrincipal: {
            kind: 'AUTOMATION',
            principalId: context.principalId,
          },
          subject: null,
          initiatingHumanId: null,
          approvingHumanId: null,
          delegation: null,
        };
      },
    });
    const interpreter = new PostgresModuleRuntimeInterpreter(
      this.pool,
      actorIssuer,
      [],
      undefined,
      undefined,
      {
        workflowRunId: run.run_id,
        writeInvariants: this.writeInvariants,
        validationReadPolicy: async (releaseId) => {
          if (releaseId !== run.release_id)
            throw new WorkflowEffectRefusal('stale-release-pin');
          return intersection;
        },
      },
    );
    if (this.queryPolicyNarrowing !== undefined)
      interpreter.observeQueryPolicyNarrowing(this.queryPolicyNarrowing);
    try {
      if (call.kind === 'query' && run.grants.reads?.includes(call.id)) {
        const queryGateway = new SemanticQueryGateway(
          intersection,
          interpreter,
        );
        // A company's own query, by this gateway alone: each list beneath it
        // is asked of the robot and of the approver together, and whole.
        answerCompanyQueriesOf(queryGateway, async (view) => {
          if (this.#design?.root !== run.release_root)
            this.#design = {
              root: run.release_root,
              of: companyQueryDesign(definition),
            };
          const storage = await storageOf(this.pool, view);
          return companyQueriesOf({
            pool: this.pool,
            view,
            gateway: queryGateway,
            design: this.#design.of,
            ask: (company) =>
              restsAsker(
                { gateway: queryGateway, policy: intersection },
                view,
                company,
              ),
            storage: () => storage,
            here: this.companyCodeHere,
            run: true,
          });
        });
        const read = await readEngine(
          { pool: this.pool, queryGateway, policy: intersection },
          actor,
          run.legal_entity_id,
          call.id,
          call.input as Readonly<Record<string, ImmutableJsonValue>>,
        );
        if (read === 'withheld')
          throw new WorkflowEffectRefusal('current-policy-refused');
        return read;
      }
      if (call.kind === 'query') {
        const registered = registeredSemanticQueryFromPinnedView(
          actor,
          call.id,
        );
        if (registered && 'readModel' in registered && registered.readModel)
          throw new WorkflowEffectRefusal('unsupported-read-model');
        const denialRecorder = new PostgresSemanticQueryDenialRecorder(
          this.pool,
          actorIssuer,
          this.pool,
          'WORKFLOW',
        );
        const company = registered?.legalEntityScope?.operand.parameterId;
        const selected = company && asObject(call.input)[company];
        if (
          !company ||
          (selected !== run.legal_entity_id &&
            !(
              Array.isArray(selected) &&
              selected.length === 1 &&
              selected[0] === run.legal_entity_id
            ))
        ) {
          await denialRecorder.recordDenied({
            context: trustedContextForRequestRuntimeView(actor),
            policyVersion: actor.entryPolicyVersion,
            queryId: call.id,
            view: actor,
          });
          throw new WorkflowEffectRefusal('query-company-scope-refused');
        }
        const gateway = new SemanticQueryGateway(
          intersection,
          interpreter,
          undefined,
          undefined,
          undefined,
          denialRecorder,
        );
        const request = {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: call.id,
          arguments: call.input,
        };
        const result =
          registered.queryType === 'aggregate'
            ? await gateway.invokeAggregate(actor, request)
            : await gateway.invoke(actor, request);
        return (
          'records' in result
            ? { outcome: result.outcome, records: result.records }
            : { outcome: result.outcome, value: result.value }
        ) as ImmutableJsonValue;
      }

      const operation = operations.find(
        (definition) => definition.operationId === call.id,
      );
      const proof = run.unattended_operations[call.id];
      if (
        operation?.tier !== 'o0' ||
        operation.confirmation !== 'none' ||
        operation.effect.kind !== 'createRecordEffect' ||
        !operation.inputContract ||
        !proof ||
        proof.releaseRoot !== run.release_root ||
        proof.operationDigest !== sha256(canonicalize(operation)) ||
        proof.inputContractDigest !==
          sha256(canonicalize(operation.inputContract)) ||
        !Array.isArray(proof.reachableWriteEntities) ||
        proof.reachableWriteEntities.length !== 1 ||
        proof.reachableWriteEntities[0] !== operation.effect.entity.targetId ||
        !Array.isArray(proof.tierBIntersections) ||
        proof.tierBIntersections.length !== 0
      ) {
        throw new WorkflowEffectRefusal('confirmation-required');
      }
      const input = asObject(call.input);
      const denial =
        'legalEntityId' in input && input.legalEntityId !== run.legal_entity_id
          ? {
              code: 'WORKFLOW_OPERATION_COMPANY_SCOPE_REFUSED',
              reason: 'operation-company-scope-refused',
            }
          : 'relations' in input &&
              Object.entries(asObject(input.relations)).some(
                ([relationId, value]) =>
                  value !== run.trigger_record_id ||
                  !linksTriggerType(operation, relationId, run.record_type),
              )
            ? {
                code: 'WORKFLOW_OPERATION_RECEIPT_LINK_REFUSED',
                reason: 'operation-receipt-link-refused',
              }
            : null;
      if (denial) {
        await interpreter.recordNonAccepted({
          channel: 'WORKFLOW',
          context: trustedContextForRequestRuntimeView(actor),
          failureCode: denial.code,
          operationId: call.id,
          outcome: 'DENIED',
          policyDecision: 'DENY',
          policyVersion: actor.entryPolicyVersion,
          view: actor,
        });
        throw new WorkflowPermanentEffectFailure(denial.reason);
      }
      const mediation = new SemanticOperationMediationAuthority();
      const gateway = new SemanticOperationGateway(
        intersection,
        interpreter,
        mediation,
      );
      const result = await gateway.invoke(
        actor,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: call.id,
          input: call.input,
          idempotencyKey,
          confirmationGrant: null,
        },
        mediation.issueInvocation(actor, 'WORKFLOW'),
      );
      return {
        outcome: result.outcome,
        readBack: result.readBack,
      } as ImmutableJsonValue;
    } catch (error) {
      if (
        error instanceof SemanticQueryPolicyDeniedError ||
        error instanceof SemanticOperationPolicyDeniedError
      )
        throw new WorkflowEffectRefusal('current-policy-refused');
      if (
        error instanceof ModuleRuntimeInterpreterError &&
        (error.code === 'WORKFLOW_STALE_FENCE' ||
          error.code === 'WORKFLOW_POLICY_CHANGED' ||
          error.code === 'WORKFLOW_APPROVAL_LAPSED' ||
          error.code === 'WORKFLOW_RUN_NOT_RUNNABLE')
      )
        throw new WorkflowEffectRefusal(
          error.code === 'WORKFLOW_STALE_FENCE'
            ? 'stale-release-pin'
            : error.code === 'WORKFLOW_RUN_NOT_RUNNABLE'
              ? 'run-not-runnable'
              : error.code === 'WORKFLOW_APPROVAL_LAPSED'
                ? 'approval-no-longer-stands'
                : 'current-policy-refused',
        );
      if (
        error instanceof ModuleRuntimeInterpreterError &&
        error.code === FOLLOW_UP_OPEN
      )
        throw new WorkflowEffectSkipped(error.message);
      if (
        call.kind === 'operation' &&
        (error instanceof MalformedSemanticOperationRequestError ||
          (error instanceof ModuleRuntimeInterpreterError &&
            (error.code !== 'MODULE_PROVIDER_FAILURE' ||
              /^(22|23)/.test(error.providerMetadata?.sqlstate ?? ''))))
      )
        throw new WorkflowPermanentEffectFailure(error.code, { cause: error });
      throw error;
    }
  }

  async #loadDefinition(
    view: RequestRuntimeView,
    scope: { tenantId: string; environmentId: string },
  ) {
    const context = await new AuthenticatedRequestEntryAdapter(async () => ({
      ...scope,
      principalId: view.principalId,
    })).enter({});
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const row = (
        await client.query<{ desired_state: Buffer }>(
          `SELECT revision.desired_state
           FROM platform.tenant_releases AS release
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
          WHERE release.tenant_id = $1 AND release.environment_id = $2
            AND release.release_id = $3 AND release.content_hash = $4`,
          [
            scope.tenantId,
            scope.environmentId,
            view.release.releaseId,
            view.release.contentHash,
          ],
        )
      ).rows[0];
      if (!row) throw new WorkflowEffectRefusal('unavailable-release-artifact');
      return parseNormalizedApplicationPackageJson(row.desired_state);
    });
  }
}

function asObject(
  value: ImmutableJsonValue | undefined,
): Readonly<Record<string, ImmutableJsonValue>> {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Readonly<Record<string, ImmutableJsonValue>>;
  throw new WorkflowEffectRefusal('invalid-effect-input');
}

/**
 * ADR-0073 A1 "Unattended links": a general trigger's run may link only the
 * record that started it, through a relation whose declared target type is the
 * trigger's record type, so an equal ID on another type is never linked. The
 * receipt member keeps its value-only check (persisted behaviour).
 */
function linksTriggerType(
  operation: { readonly inputContract?: unknown },
  relationId: string,
  recordType: string | null,
): boolean {
  if (recordType === null) return true;
  const inputs = (operation.inputContract as { relationInputs?: unknown })
    ?.relationInputs;
  return (
    Array.isArray(inputs) &&
    inputs.some(
      (entry: { relationId?: unknown; targetEntityId?: unknown }) =>
        entry.relationId === relationId && entry.targetEntityId === recordType,
    )
  );
}
