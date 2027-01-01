import { designInUse } from '../../canonical-model/src/parts-away.js';
import { randomBytes } from 'node:crypto';
import { LINKED_RULE_READ_POLICY_INPUT_KIND } from '../../canonical-model/src/formula-validation.js';
import {
  isCompanyEntity,
  ITEM_COST_POLICY_INPUT_KIND,
} from '@north-star/canonical-model';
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
  type RegisteredOperationDefinition,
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
  WorkflowTryLater,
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
import { mayReadRestsWhole, readEngine } from './workflow-engine-reads.js';
import {
  clockView,
  clockViewProblem,
} from '../../canonical-model/src/clock-start.js';
import { viewRests } from '../../canonical-model/src/notice-source.js';
import { pagesOf } from './notice-read.js';
import type { ClockEach, ClockFound } from './workflow-clock-found.js';
import { startedForPerson } from './workflow-person-run.js';
import { recordWithLines } from './record-with-lines.js';
import { PaperNotYet, type WorkflowPapers } from './workflow-papers.js';
import { paperLineTypes } from '../../canonical-model/src/paper-fill.js';
import type { WorkflowCall } from './workflow-sdk.js';

/** What is asked with the rights of a run: a call of its body, or, before there
 * is a run, the records its clock looks for. */
type Asked =
  | Extract<WorkflowCall, { kind: 'query' | 'operation' | 'readPaper' }>
  | {
      readonly kind: 'find';
      readonly id: string;
      readonly named: NonNullable<ReturnType<typeof clockView>>;
      readonly start: (recordIds: readonly string[]) => Promise<void>;
    };

/** How often one look at a view begins anew when a right moved under it. */
const LOOKS = 5;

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
    /** BILL-IN-1: the part that reads papers; without it none is read. */
    private readonly papers?: WorkflowPapers,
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

  /**
   * START-1: the records a clock starts a run for: those that a saved view finds
   * now, in the one company of the clock, asked with the rights a run of it has.
   * A view of which the person is told a part is not asked: a record that is
   * kept from them would pass for one that did happen.
   */
  async found(
    run: WorkflowRunPin,
    each: ClockEach,
    /** Each page as it is read: a long view is gone through to its end. */
    start: (recordIds: readonly string[]) => Promise<void>,
  ): Promise<ClockFound> {
    // What has started already is not started again: a look may begin anew.
    for (let look = 1; ; look += 1)
      try {
        return await this.#found(run, each, start);
      } catch (error) {
        if (!(error instanceof WorkflowTryLater) || look === LOOKS) throw error;
      }
  }

  async #found(
    run: WorkflowRunPin,
    { recordTypeId, viewId }: ClockEach,
    start: (recordIds: readonly string[]) => Promise<void>,
  ): Promise<ClockFound> {
    const view = await this.loadView({
      tenantId: run.tenant_id,
      environmentId: run.environment_id,
      principalId: run.trigger_principal_id,
    });
    const named = clockView(
      {
        ...(view.projections.surface.payload as object),
        ...(view.projections.query.payload as object),
      },
      recordTypeId,
      viewId,
    );
    if (!named || clockViewProblem(named.view)) return { why: 'viewGone' };
    try {
      return (await this.#asked(
        run,
        { kind: 'find', id: named.queryId, named, start },
        '',
      )) as unknown as ClockFound;
    } catch (error) {
      if (
        error instanceof WorkflowEffectRefusal &&
        error.message !== 'stale-release-pin'
      )
        return { why: 'noRight' };
      throw error;
    }
  }

  async dispatch(
    run: WorkflowRunPin,
    call: Extract<WorkflowCall, { kind: 'query' | 'operation' | 'readPaper' }>,
    idempotencyKey: string,
  ): Promise<ImmutableJsonValue> {
    return this.#asked(run, call, idempotencyKey);
  }

  async #asked(
    run: WorkflowRunPin,
    call: Asked,
    idempotencyKey: string,
  ): Promise<ImmutableJsonValue> {
    const loaded: { version?: string } = {};
    try {
      return await this.#ask(run, call, idempotencyKey, loaded);
    } catch (error) {
      if (
        startedForPerson(run) &&
        error instanceof WorkflowEffectRefusal &&
        error.message === 'current-policy-refused'
      ) {
        // Some right of somebody that moved since the rights were loaded, before
        // the question or between it and the write, also gives no: for a run by
        // the clock it is asked anew, and only an answer of no as they stand now
        // stops it.
        const now = await this.loadView({
          tenantId: run.tenant_id,
          environmentId: run.environment_id,
          principalId: run.trigger_principal_id,
        });
        if (
          loaded.version !== undefined &&
          now.entryPolicyVersion !== loaded.version
        )
          throw new WorkflowTryLater('a right moved while it was asked', {
            cause: error,
          });
        throw new WorkflowEffectRefusal('clock-person-no-right', {
          cause: error,
        });
      }
      throw error;
    }
  }

  async #ask(
    run: WorkflowRunPin,
    call: Asked,
    idempotencyKey: string,
    /** Which state of everybody's rights it was asked with. */
    loaded: { version?: string },
  ): Promise<ImmutableJsonValue> {
    const fill =
      call.kind === 'readPaper'
        ? run.grants.papers?.find(
            ({ recordTypeId }) => recordTypeId === call.as,
          )
        : undefined;
    const declared =
      call.kind === 'operation'
        ? run.grants.operations
        : [...run.grants.queries, ...(run.grants.reads ?? [])];
    if (call.kind === 'readPaper' ? !fill : !declared.includes(call.id))
      throw new WorkflowEffectRefusal('definition-grant-refused');
    const scope = {
      tenantId: run.tenant_id,
      environmentId: run.environment_id,
    };
    // START-1 (ADR-0073, 11 December 2026): a run that a clock began has the
    // rights of today of the person whose clock it is, cut to what whoever
    // approved the workflow held on the day it went live. It READS as that
    // person, so that "own records only" finds theirs, and WRITES as its robot,
    // for them. Any other run has its robot's, within what its approver may today.
    const byClock = startedForPerson(run);
    const [actor, approver] = await Promise.all([
      this.loadView({ ...scope, principalId: run.automation_principal_id }),
      this.loadView({
        ...scope,
        principalId: byClock ? run.trigger_principal_id : run.approver_id,
      }),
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

    const reader = byClock ? approver : actor;
    loaded.version = reader.entryPolicyVersion;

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
    // PROGRAMS-ROLE-1: a list that all companies share, by the mark for exactly
    // this list on the role of the robot: the rule of an app, not a second one.
    const markedForPrograms = new PostgresCurrentPolicyGateway(
      this.pool,
      bindings,
      operations,
      undefined,
      undefined,
      { companyId: run.legal_entity_id },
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
    // READ-SCOPE-1: what the approver was kept from that day stays kept from
    // the run, beside what the person is kept from today.
    const frozenRoles = byClock
      ? await this.#frozenRoleKeys(run)
      : new Map<string, string>();
    const byPerson: CurrentPolicyGateway['authorize'] = async (request) => {
      const answer = await authorizeCurrentPolicy(
        current,
        approver,
        request.permissionId,
        request.decisionInput,
      );
      const binding = byPermission.get(request.permissionId);
      const membership = binding?.scopeMode === 'membershipOnly';
      const asked = extractLegalEntityScope(
        membership ? null : request.decisionInput,
      );
      // By permission and resource, for every company or for the run's: which
      // role gave it says nothing about somebody else.
      const frozen = run.approver_grants.filter(
        ([permission, resource, company]) =>
          permission === binding?.permissionId &&
          resource === binding.resourceId &&
          (company === null || company === run.legal_entity_id),
      );
      const { decision, decisionVersion, policyVersion, heldRoleGroups } =
        answer;
      const approverRoles = frozen.map(([, , company, role]) => {
        const roleKey = frozenRoles.get(role);
        // Not known what was kept from them: nothing is read on their word.
        if (roleKey === undefined)
          throw new WorkflowEffectRefusal('current-policy-refused');
        return { roleKey, legalEntityId: company };
      });
      const cut =
        asked.status !== 'valid' ||
        !asked.legalEntityIds.every((id) => id === run.legal_entity_id) ||
        !frozen.some(
          ([, , company]) =>
            company === null || membership || asked.legalEntityIds.length > 0,
        );
      return {
        decision: cut ? 'DENY' : decision,
        decisionVersion,
        policyVersion,
        // ROLE-LINE-1: a tick answers the rule of a line and nothing else; a
        // shared name (SHARED-NAMES-1) is never an answer to a workflow.
        ...(!cut &&
          answer.sharedRecord === true &&
          asObject(request.decisionInput).kind ===
            LINKED_RULE_READ_POLICY_INPUT_KIND && {
            sharedRecord: true as const,
          }),
        ...(heldRoleGroups && {
          heldRoleGroups: [...heldRoleGroups, approverRoles],
        }),
      };
    };
    const intersection: CurrentPolicyGateway = {
      readCurrentVersion: (subject) => current.readCurrentVersion(subject),
      authorize: async (request) => {
        if (byClock) return byPerson(request);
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
        // ROLE-LINE-1: only the rule of a line takes a tick for an answer; it
        // needs one, or the read itself, on both sides.
        const { decisionInput } = request;
        const { kind } = asObject(decisionInput);
        const ofRule = kind === LINKED_RULE_READ_POLICY_INPUT_KIND;
        // Never the list of companies, nor what an item costs. The approver is
        // asked below as for any other read: for all companies.
        const marked =
          decision !== 'ALLOW' &&
          !ofRule &&
          kind !== ITEM_COST_POLICY_INPUT_KIND &&
          binding?.action === 'read' &&
          binding.scopeMode !== 'membershipOnly' &&
          !isCompanyEntity(binding.resourceId) &&
          scope.status === 'valid' &&
          scope.legalEntityIds.length === 0
            ? await markedForPrograms.authorize(request)
            : null;
        const actorDecision = {
          decision:
            marked?.decision === 'ALLOW' &&
            marked.policyVersion === policyVersion
              ? marked.decision
              : decision,
          decisionVersion,
          policyVersion,
        };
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
        if (
          byClock &&
          call.kind !== 'operation' &&
          call.kind !== 'readPaper' &&
          context.principalId === run.trigger_principal_id
        )
          return {
            executionPrincipal: {
              kind: 'HUMAN',
              principalId: context.principalId,
            },
            subject: null,
            initiatingHumanId: context.principalId,
            approvingHumanId: null,
            delegation: null,
          };
        if (context.principalId !== run.automation_principal_id)
          throw new Error('Workflow attribution principal mismatch');
        return {
          executionPrincipal: {
            kind: 'AUTOMATION',
            principalId: context.principalId,
          },
          subject: null,
          initiatingHumanId: byClock ? run.trigger_principal_id : null,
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
        // One call makes a record with its lines; each has a key of its own.
        ...(call.kind === 'readPaper' && { workflowEffect: idempotencyKey }),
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
      if (call.kind === 'readPaper') {
        if (!this.papers || (run.kind !== 'mail' && run.kind !== 'file'))
          throw new WorkflowEffectRefusal('no-reader-of-papers');
        // Each create a paper reaches was proven at the approval, as one that a
        // body names is: made without a yes of its own, and touching no more.
        for (const one of operations)
          if (
            one.effect.kind === 'createRecordEffect' &&
            paperTypes(definition, call.as).has(one.effect.entity.targetId) &&
            !provenAlone(run, one)
          )
            throw new WorkflowEffectRefusal('confirmation-required');
        const mediation = new SemanticOperationMediationAuthority();
        const operationGateway = new SemanticOperationGateway(
          intersection,
          interpreter,
          mediation,
        );
        const queries = new SemanticQueryGateway(intersection, interpreter);
        return (await this.papers.step({
          runId: run.run_id,
          effect: idempotencyKey,
          company: run.legal_entity_id,
          from:
            run.kind === 'mail'
              ? { kind: 'mail', messageId: run.event_id }
              : {
                  kind: 'file',
                  fileId: run.event_id,
                  recordTypeId: run.record_type!,
                  recordId: run.trigger_record_id!,
                },
          file: call.file,
          fill: fill!,
          person: reader,
          robot: actor,
          design: definition as never,
          operations,
          storage: await storageOf(this.pool, actor),
          queries,
          writer: (kept) =>
            recordWithLines(
              this.pool,
              operationGateway,
              queries,
              mediation,
              PAPER_KEY,
              undefined,
              undefined,
              kept,
            ),
        })) as unknown as ImmutableJsonValue;
      }
      if (call.kind === 'find') {
        const queryGateway = new SemanticQueryGateway(
          intersection,
          interpreter,
        );
        const query = registeredSemanticQueryFromPinnedView(reader, call.id);
        const { view, list } = call.named;
        if (
          !query ||
          !(await mayReadRestsWhole(
            { gateway: queryGateway, policy: intersection },
            reader,
            [viewRests(view, list, call.id)],
            run.legal_entity_id,
          ))
        )
          throw new WorkflowEffectRefusal('current-policy-refused');
        const pages = pagesOf(
          { view: reader, company: run.legal_entity_id, queryGateway },
          query as never,
          { view, list },
        );
        let found = 0;
        for (let cursor: string | null = null, more = true; more;) {
          const page: Awaited<ReturnType<typeof pages>> = await pages(
            cursor,
            query.maximumResultCount,
          );
          found += page.records.length;
          await call.start(page.records.map(({ recordId }) => recordId));
          cursor = page.listCoverage.nextCursor;
          more = cursor !== null;
        }
        return { found };
      }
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
          reader,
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
          reader,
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
        // PROGRAMS-ROLE-1: a list that all companies share names none. It is asked
        // whole, by the mark of the robot's role and as its approver.
        const shared =
          registered !== undefined &&
          !registered.legalEntityScope &&
          !isCompanyEntity(registered.sourceEntityId);
        const marked =
          shared &&
          (
            await authorizeCurrentPolicy(
              markedForPrograms,
              actor,
              registered.permissionId,
              { kind: 'registeredSemanticQueryPolicyInput' },
            )
          ).decision === 'ALLOW';
        if (
          !(marked && !byClock) &&
          (!company ||
            (selected !== run.legal_entity_id &&
              !(
                Array.isArray(selected) &&
                selected.length === 1 &&
                selected[0] === run.legal_entity_id
              )))
        ) {
          await denialRecorder.recordDenied({
            context: trustedContextForRequestRuntimeView(reader),
            policyVersion: reader.entryPolicyVersion,
            queryId: call.id,
            view: reader,
          });
          throw new WorkflowEffectRefusal(
            shared && !byClock
              ? 'current-policy-refused'
              : 'query-company-scope-refused',
          );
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
            ? await gateway.invokeAggregate(reader, request)
            : await gateway.invoke(reader, request);
        return (
          'records' in result
            ? { outcome: result.outcome, records: result.records }
            : { outcome: result.outcome, value: result.value }
        ) as ImmutableJsonValue;
      }

      const operation = operations.find(
        (definition) => definition.operationId === call.id,
      );
      if (!operation || !provenAlone(run, operation)) {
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
      if (error instanceof PaperNotYet)
        throw new WorkflowTryLater('the paper is being read', { cause: error });
      if (
        error instanceof SemanticQueryPolicyDeniedError ||
        error instanceof SemanticOperationPolicyDeniedError
      )
        throw new WorkflowEffectRefusal('current-policy-refused');
      if (
        error instanceof ModuleRuntimeInterpreterError &&
        error.code === 'WORKFLOW_PERSON_BUSY'
      )
        throw new WorkflowTryLater(error.message, { cause: error });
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

  /** The keys of the roles that the approver's rights came from, those taken
   * away since with them. */
  async #frozenRoleKeys(run: WorkflowRunPin): Promise<Map<string, string>> {
    const context = await new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: run.tenant_id,
      environmentId: run.environment_id,
      principalId: run.automation_principal_id,
    })).enter({});
    const { rows } = await withTrustedRequestTransaction(
      this.pool,
      context,
      (client) =>
        client.query<{ role_id: string; role_key: string }>(
          'SELECT role_id, role_key FROM platform.workflow_approved_roles($1, $2)',
          // Where the approver's rights of that day were read (`approver_grants`).
          [run.pointer_id, run.initial_fence],
        ),
    );
    return new Map(rows.map(({ role_id, role_key }) => [role_id, role_key]));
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
      return designInUse(
        parseNormalizedApplicationPackageJson(row.desired_state),
      );
    });
  }
}

/** Of this host alone: it marks what one look of a paper showed. */
const PAPER_KEY = randomBytes(32);
/** The record type of a paper and its kinds of lines. */
const paperTypes = (design: unknown, recordTypeId: string) =>
  new Set([recordTypeId, ...paperLineTypes(design as never, recordTypeId)]);

/** Whether this very create was proven, for this release, to be one that is made
 * without a person's yes and writes one record type and nothing beside it. */
function provenAlone(
  run: WorkflowRunPin,
  operation: RegisteredOperationDefinition,
): boolean {
  const proof = run.unattended_operations[operation.operationId];
  return (
    operation.tier === 'o0' &&
    operation.confirmation === 'none' &&
    operation.effect.kind === 'createRecordEffect' &&
    operation.inputContract !== undefined &&
    proof !== undefined &&
    proof.releaseRoot === run.release_root &&
    proof.operationDigest === sha256(canonicalize(operation)) &&
    proof.inputContractDigest ===
      sha256(canonicalize(operation.inputContract)) &&
    Array.isArray(proof.reachableWriteEntities) &&
    proof.reachableWriteEntities.length === 1 &&
    proof.reachableWriteEntities[0] === operation.effect.entity.targetId &&
    Array.isArray(proof.tierBIntersections) &&
    proof.tierBIntersections.length === 0
  );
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
