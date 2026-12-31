import type { Pool } from 'pg';
import {
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  publishedStockAccess,
  type PublishedStockAccess,
  type StockAccessDecision,
  type StockAccessRefusal,
} from '../../customization/src/published-stock-access.js';
import {
  authorizeCurrentPolicy,
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  legalEntityReadScopePolicyInput,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyDecision,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView as IssuedRequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  QUERY_POLICY_INPUT_VERSION,
  registeredSemanticQueryFromPinnedView,
} from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  isStaffRequest,
  joinOrOpenReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';
import { servingPointersSql } from './verified-release-generation.js';
import { WHOLE_ID_ANY_CASE } from '../../canonical-model/src/record-id.js';

/**
 * BUILDER-STAFF-ACCESS-READ-1: the stock setup plan
 * (`publishedStockAccess`) decided by the current-policy evaluator for the
 * signed-in caller of `view`, on the release `view` pins, for one company.
 *
 * - The release definition is read inside the request's read snapshot and
 *   only when the view's pointer, fence, release and content hash are the
 *   serving, admitted release; any other release is refused. As in the
 *   Builder preview, only a caller who may propose customizations sees it.
 * - Operations are decided by `previewTaskEligibility`, the gateway's own
 *   advisory check (operation boundary, the operation's permission, its
 *   role narrowing and the company). Reads are decided as the query gateway
 *   decides a query: the query boundary, then the query's own permission,
 *   with the company bound to the query's declared company operand.
 * - Every decision is made in one read snapshot. A policy change during it
 *   reruns or refuses (`withReadSnapshot`); a decision reporting another
 *   policy version than the snapshot's refuses.
 *
 * Nothing is granted, stored or chosen for anyone, no record is read, and a
 * decision is about the permission, not any individual record: a filtered
 * query or a company-restricted answer can still withhold rows.
 */

export type StockAccessReadRefusal =
  | StockAccessRefusal
  | 'caller.notStaff'
  | 'company.invalid'
  | 'release.notCurrent'
  | 'release.mismatch'
  | 'policy.mixed';

export type PublishedStockAccessRead =
  | {
      readonly status: 'refused';
      readonly reason: StockAccessReadRefusal;
      readonly nodeId: string;
    }
  | {
      readonly status: 'evaluated';
      readonly releaseId: string;
      readonly contentHash: string;
      readonly policyVersion: string;
      readonly legalEntityId: string;
      /** The company read scope decision for `legalEntityId`. */
      readonly companyScope: 'ALLOW' | 'DENY';
      /** Decisions are per permission; they never promise a given record. */
      readonly recordAccess: 'notGuaranteed';
      /** Allowed reads whose rows a filter or a company restriction narrows. */
      readonly conditionalReads: readonly string[];
      readonly plan: Extract<PublishedStockAccess, { status: 'listed' }>;
    };

/** The evaluator calls one plan needs; the real ones are bound below. */
export interface StockAccessEvaluator {
  operationEligible(operationId: string): Promise<boolean>;
  query(
    permissionId: string,
    input: ImmutableJsonValue,
  ): Promise<CurrentPolicyDecision>;
  companyScope(): Promise<CurrentPolicyDecision>;
  /** The company operand a query declares in the pinned catalog. */
  pinnedQuery(
    queryId: string,
  ): { permissionId: string; companyParameterId: string | null } | null;
  readonly requestId: string;
}

export async function readPublishedStockAccess(
  deps: {
    readonly pool: Pool;
    readonly currentPolicy: CurrentPolicyGateway;
    readonly operations: Pick<
      SemanticOperationGateway,
      'previewTaskEligibility'
    >;
  },
  view: IssuedRequestRuntimeView,
  operationId: string,
  legalEntityId: string,
): Promise<PublishedStockAccessRead> {
  // Throws unless `view` was issued from a trusted request context.
  const context = trustedContextForRequestRuntimeView(view);
  if (!isStaffRequest(context)) return refused('caller.notStaff', '');
  if (
    typeof legalEntityId !== 'string' ||
    !WHOLE_ID_ANY_CASE.test(legalEntityId)
  )
    return refused('company.invalid', '');
  return joinOrOpenReadSnapshot(deps.pool, async () => {
    const source = await withTrustedRequestRead(
      deps.pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{ desired_state: Buffer }>(
          `SELECT revision.desired_state
           FROM ${servingPointersSql} AS pointer
           JOIN platform.tenant_releases AS release
             ON release.tenant_id = pointer.tenant_id
            AND release.environment_id = pointer.environment_id
            AND release.release_id = pointer.release_id
           JOIN platform.tenant_release_admissions AS admission
             ON admission.tenant_id = release.tenant_id
            AND admission.environment_id = release.environment_id
            AND admission.release_id = release.release_id
            AND admission.verification_evidence_id = release.verification_evidence_id
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id
            AND revision.revision_id = release.app_package_revision_id
          WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2
            AND pointer.pointer_id = $3 AND pointer.fence = $4
            AND pointer.release_id = $5 AND release.content_hash = $6
            AND pointer.physical_release_id = pointer.release_id
            AND pointer.physical_fence = pointer.fence
            AND EXISTS (SELECT FROM platform.customization_permission_roles())`,
          [
            context.tenantId,
            context.environmentId,
            view.pointer.pointerId,
            view.pointer.fence,
            view.release.releaseId,
            view.release.contentHash,
          ],
        );
        if (rows.length !== 1) return null;
        return {
          definition: rows[0]!.desired_state,
          policyVersion: currentPolicyVersionOf(snapshot.policyVersion),
        };
      },
    );
    if (!source) return refused('release.notCurrent', view.release.releaseId);
    const definition = parseNormalizedApplicationPackageJson(
      source.definition,
    ) as VersionedNormalizedApplicationPackage;
    const result = await evaluateStockAccess(
      definition,
      operationId,
      legalEntityId,
      source.policyVersion,
      {
        requestId: view.requestId,
        operationEligible: async (id) =>
          (await deps.operations.previewTaskEligibility(
            view,
            [id],
            legalEntityId,
          )) === 'eligible',
        query: (permissionId, input) =>
          authorizeCurrentPolicy(deps.currentPolicy, view, permissionId, input),
        companyScope: () =>
          authorizeCurrentPolicy(
            deps.currentPolicy,
            view,
            LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
            legalEntityReadScopePolicyInput(view, legalEntityId),
          ),
        pinnedQuery: (queryId) => {
          const pinned = registeredSemanticQueryFromPinnedView(view, queryId);
          return pinned
            ? {
                permissionId: pinned.permissionId,
                companyParameterId:
                  pinned.legalEntityScope?.operand.parameterId ?? null,
              }
            : null;
        },
      },
    );
    return result.status === 'refused'
      ? result
      : Object.freeze({
          ...result,
          releaseId: view.release.releaseId,
          contentHash: view.release.contentHash,
        });
  });
}

/**
 * Decide every requirement of one plan with `ask`, all at `policyVersion`.
 * A requirement is allowed only when every check behind it allows.
 */
export async function evaluateStockAccess(
  definition: VersionedNormalizedApplicationPackage,
  operationId: string,
  legalEntityId: string,
  policyVersion: string,
  ask: StockAccessEvaluator,
): Promise<
  | Extract<PublishedStockAccessRead, { status: 'refused' }>
  | Omit<
      Extract<PublishedStockAccessRead, { status: 'evaluated' }>,
      'releaseId' | 'contentHash'
    >
> {
  const plan = publishedStockAccess(definition, operationId, []);
  if (plan.status === 'refused') return plan;
  const versions = new Set<string>([policyVersion]);
  const decided = (decision: CurrentPolicyDecision) => {
    versions.add(decision.policyVersion);
    return decision.decision === 'ALLOW';
  };
  const conditional = new Set<string>();
  const allowed = new Map<string, boolean>();
  const key = (permissionId: string, resourceId: string) =>
    permissionId + ' ' + resourceId;

  for (const group of ['execute', 'return'] as const)
    for (const requirement of plan.requirements[group] ?? []) {
      let ok = true;
      for (const id of requirement.because)
        if (!(await ask.operationEligible(id))) ok = false;
      const k = key(requirement.permissionId, requirement.resourceId);
      allowed.set(k, (allowed.get(k) ?? true) && ok);
    }

  for (const requirement of plan.requirements.read) {
    // Every released query this permission guards on its type.
    const queries = definition.queries
      .filter(
        (q) =>
          q.lifecycle === 'active' &&
          q.permission.targetId === requirement.permissionId &&
          q.sourceEntity.targetId === requirement.resourceId,
      )
      .sort((a, b) => (a.queryId < b.queryId ? -1 : 1));
    let ok = queries.length > 0;
    for (const query of queries) {
      const pinned = ask.pinnedQuery(query.queryId);
      if (!pinned || pinned.permissionId !== requirement.permissionId)
        return refused('release.mismatch', query.queryId);
      const args = Object.freeze(
        pinned.companyParameterId
          ? { [pinned.companyParameterId]: legalEntityId }
          : {},
      );
      const input = (kind: string) =>
        Object.freeze({
          arguments: args,
          kind,
          queryId: query.queryId,
          requestId: ask.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        });
      const boundary = await ask.query(
        QUERY_BOUNDARY_PERMISSION_ID,
        input('semanticQueryPolicyInput'),
      );
      const own = await ask.query(
        requirement.permissionId,
        input('registeredSemanticQueryPolicyInput'),
      );
      // Record both versions before combining, so a denial cannot hide one.
      const boundaryAllows = decided(boundary);
      const ownAllows = decided(own);
      if (!boundaryAllows || !ownAllows) ok = false;
      if (
        own.companyListLegalEntityIds !== undefined ||
        !(
          'filter' in query &&
          query.filter.kind === 'booleanPredicate' &&
          query.filter.value === true
        )
      )
        conditional.add(requirement.permissionId);
    }
    allowed.set(key(requirement.permissionId, requirement.resourceId), ok);
  }

  const scope = await ask.companyScope();
  const companyScope = decided(scope) ? 'ALLOW' : 'DENY';
  if (versions.size !== 1)
    return refused('policy.mixed', [...versions].sort().join(' '));

  const decisions: StockAccessDecision[] = [...allowed].map(([k, ok]) => {
    const [permissionId, resourceId] = k.split(' ') as [string, string];
    return {
      permissionId,
      resourceId,
      decision: ok ? 'ALLOW' : 'DENY',
      policyVersion,
    };
  });
  const decidedPlan = publishedStockAccess(definition, operationId, decisions);
  if (decidedPlan.status === 'refused') return decidedPlan;
  return Object.freeze({
    status: 'evaluated' as const,
    policyVersion,
    legalEntityId,
    companyScope,
    recordAccess: 'notGuaranteed' as const,
    conditionalReads: Object.freeze(
      [...conditional]
        .filter((id) => allowed.get(key(id, resourceOf(decidedPlan, id))))
        .sort(),
    ),
    plan: decidedPlan,
  });
}

function resourceOf(
  plan: Extract<PublishedStockAccess, { status: 'listed' }>,
  permissionId: string,
) {
  return (
    plan.requirements.read.find((r) => r.permissionId === permissionId)
      ?.resourceId ?? ''
  );
}

function refused(
  reason: StockAccessReadRefusal,
  nodeId: string,
): Extract<PublishedStockAccessRead, { status: 'refused' }> {
  return Object.freeze({ status: 'refused', reason, nodeId });
}
