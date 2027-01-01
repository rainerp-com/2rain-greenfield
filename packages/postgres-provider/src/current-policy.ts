import {
  heldRights,
  recordWriterPolicyClient,
  recordWriterRights,
} from './record-writer-transaction.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  CURRENT_POLICY_DECISION_VERSION,
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  invocationDecisionReadOf,
  trustedContextForCurrentPolicyDecision,
  trustedContextForCurrentPolicySubject,
  type CurrentPolicyDecision,
  type CurrentPolicyDecisionRequest,
  type CurrentPolicyGateway,
  type CurrentPolicySubject,
  type ImmutableJsonValue,
} from '@north-star/runtime/request-runtime-view';
import {
  OPERATION_BOUNDARY_PERMISSION_ID,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  COMPANY_LIST_QUERY,
  QUERY_BOUNDARY_PERMISSION_ID,
  type SemanticQueryDenialRecorder,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  BANK_READ_GRANT,
  COMPANY_PAGE_GRANT,
  PRESS_TICK_NAMES,
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
  hasSharedName,
  isCompanyEntity,
  pressTickGrant,
  pressOfOperation,
  pressTickOf,
  ITEM_COST_POLICY_INPUT_KIND,
  sharedRecordPermissionId,
  programSharedReadPermissionId,
  type PressTick,
  type SharedPressList,
} from '@north-star/canonical-model';
import { LINKED_RULE_READ_POLICY_INPUT_KIND } from '../../canonical-model/src/formula-validation.js';
import { ROLE_READS_POLICY_INPUT_KIND } from '../../canonical-model/src/role-reads.js';
import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type {
  AgentDelegationClaim,
  ProgramCallClaim,
  StandingAuthorityClaim,
} from '@north-star/runtime';
import { ruleByActor, whoActs } from '@north-star/runtime';

import {
  POLICY_DECISION_EVIDENCE_VERSION,
  type EvidenceMetadataInput,
} from '../../platform-runtime/src/trust/contracts.js';
import {
  failReadSnapshot,
  readSnapshotAcceptsReads,
  withTrustedRequestCheck,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
  type ReadSnapshotHandle,
} from './request-context.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

export const CURRENT_POLICY_EVALUATOR_VERSION =
  'northstar.postgres-current-policy/v1' as const;

export interface CurrentPolicyPermissionBinding {
  readonly action: string;
  readonly permissionId: string;
  readonly resourceId: string;
  readonly scopeMode?: 'membershipOnly' | 'resource';
}

export const CURRENT_POLICY_RUNTIME_BINDINGS = Object.freeze([
  Object.freeze({
    action: 'invoke',
    permissionId: QUERY_BOUNDARY_PERMISSION_ID,
    resourceId: 'northstar.runtime:gateway.semantic-query',
    scopeMode: 'membershipOnly',
  }),
  Object.freeze({
    action: 'invoke',
    permissionId: OPERATION_BOUNDARY_PERMISSION_ID,
    resourceId: 'northstar.runtime:gateway.semantic-operation',
    scopeMode: 'membershipOnly',
  }),
  Object.freeze({
    action: 'read',
    permissionId: LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
    resourceId: 'northstar.runtime:scope.legal-entity',
    scopeMode: 'resource',
  }),
] as const satisfies readonly CurrentPolicyPermissionBinding[]);

/**
 * LOOK-ONLY-1: rights to read that a box on a role brings, asked beside the acts
 * of a source. The evaluator knows them; unlike the list above nobody is seated
 * with them, the owner of an installation included. No operation asks one.
 */
const TICKED_READ_BINDINGS = Object.freeze([
  Object.freeze({
    action: 'read',
    permissionId: BANK_READ_GRANT[0],
    resourceId: BANK_READ_GRANT[1],
    scopeMode: 'resource',
  }),
] as const satisfies readonly CurrentPolicyPermissionBinding[]);

/**
 * CONNECT-1: enabling or configuring a company's address provider. The
 * settings route and platform.address_configure check this grant live in a
 * membership that covers the company. The local demo grants it to the manager.
 */
export const MAP_VIEWPORT_READ_BINDING = Object.freeze({
  action: 'read',
  permissionId: 'northstar.runtime:permission.map_viewport_read',
  resourceId: 'northstar.runtime:connector.map_viewport',
  scopeMode: 'resource',
} as const satisfies CurrentPolicyPermissionBinding);

export const ADDRESS_CONNECTOR_CONFIGURE_BINDING = Object.freeze({
  action: 'configure',
  permissionId: 'northstar.runtime:permission.connector_configure',
  resourceId: 'northstar.runtime:connector.address',
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * Exact evaluator contracts required by the receiving extension. These are
 * independent of its business tables: when the declarations arrive, the
 * compiler verifies these same action/id/resource triples and the live
 * evaluator remains deny-by-default until an administrator grants them.
 */
export const RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS = Object.freeze([
  receiptBinding('archive', 'goods_receipt_archive', 'goods_receipt'),
  receiptBinding('create', 'goods_receipt_create', 'goods_receipt'),
  receiptBinding('archive', 'goods_receipt_line_archive', 'goods_receipt_line'),
  receiptBinding('create', 'goods_receipt_line_create', 'goods_receipt_line'),
  receiptBinding('read', 'goods_receipt_line_read', 'goods_receipt_line'),
  receiptBinding('restore', 'goods_receipt_line_restore', 'goods_receipt_line'),
  receiptBinding('update', 'goods_receipt_line_update', 'goods_receipt_line'),
  receiptBinding('transition', 'goods_receipt_post', 'goods_receipt'),
  receiptBinding('transition', 'goods_receipt_return', 'goods_receipt'),
  receiptBinding('read', 'goods_receipt_read', 'goods_receipt'),
  receiptBinding('restore', 'goods_receipt_restore', 'goods_receipt'),
  receiptBinding('update', 'goods_receipt_update', 'goods_receipt'),
  receiptBinding(
    'transition',
    'purchase_order_line_amend',
    'purchase_order_line',
  ),
  receiptBinding(
    'read',
    'purchase_order_received_read',
    'purchase_order_received',
  ),
] as const satisfies readonly CurrentPolicyPermissionBinding[]);

export class CurrentPolicyBindingError extends Error {
  override readonly name = 'CurrentPolicyBindingError';
}

type PolicyContext = ReturnType<typeof trustedContextForCurrentPolicyDecision>;
const recordCompanyPolicyClient = new AsyncLocalStorage<{
  pool: Pool;
  client: PoolClient;
  context: PolicyContext;
}>();

/** Run the live policy read on the connection holding the business row lock. */
export function withRecordCompanyPolicyClient<T>(
  pool: Pool,
  client: PoolClient,
  context: PolicyContext,
  decide: () => Promise<T>,
): Promise<T> {
  return recordCompanyPolicyClient.run({ pool, client, context }, decide);
}

interface GrantRow {
  grant_role_id: string | null;
  role_key: string | null;
  legal_entity_id: string | null;
  policy_version: string;
  /** SHARED-NAMES-1: this same role also carries the shared names mark. */
  shared_names?: boolean;
  /** ROLE-CHOICES-1: not the asked permission but the tick for its type. */
  record_mark?: boolean;
  /** ROLE-SHARED-1: not the asked permission but the tick for this press. */
  press_mark?: boolean;
}

const SHARED_NAMES_BINDING = Object.freeze({
  action: 'read',
  permissionId: SHARED_NAMES_PERMISSION_ID,
  resourceId: SHARED_NAMES_RESOURCE_ID,
} as const satisfies CurrentPolicyPermissionBinding);

/**
 * SHARED-NAMES-1: the only decision inputs whose refusal may say that the
 * record's name can be seen. All are reads; an operation, an operation's
 * eligibility and a capability never are, nor is a figure or a total.
 */
const SHARED_NAME_READ_KINDS: ReadonlySet<string> = new Set([
  'registeredSemanticListReferencePolicyInput',
  'registeredSemanticListRelationPolicyInput',
  'registeredSemanticListSearchChildPolicyInput',
  'registeredSemanticQueryPolicyInput',
]);
/** ROLE-CHOICES-1: the same reads, and the filter of a pick list. */
const SHARED_RECORD_READ_KINDS: ReadonlySet<string> = new Set([
  ...SHARED_NAME_READ_KINDS,
  LINKED_RULE_READ_POLICY_INPUT_KIND,
  'registeredSemanticListRelatedFilterPolicyInput',
]);
/** The tick that shows whole records of the type a read is about. */
const recordMarkOf = (
  binding: CurrentPolicyPermissionBinding,
): string | null =>
  binding.action === 'read' && binding.scopeMode !== 'membershipOnly'
    ? sharedRecordPermissionId(binding.resourceId)
    : null;

/** DOOR-1: a program's own mark for the type, in the place of a person's. */
const recordMarkFor = (
  binding: CurrentPolicyPermissionBinding,
  program: boolean,
): string | null =>
  !program
    ? recordMarkOf(binding)
    : binding.action === 'read' && binding.scopeMode !== 'membershipOnly'
      ? programSharedReadPermissionId(binding.resourceId)
      : null;

/**
 * ROLE-SHARED-1: the press or the company page this decision is about, when a
 * tick opens it, and the company it NAMES. Null: no tick has anything to say,
 * or no company is named, and then the answer is what it always was. The
 * company is never looked for among those the person has.
 */
function tickAsked(
  input: ImmutableJsonValue,
  binding: CurrentPolicyPermissionBinding | undefined,
  pressList: SharedPressList | undefined,
  /** What the press is in this release; its engine is read from it. */
  operation: RegisteredOperationDefinition | undefined,
): {
  readonly tick: PressTick;
  /** The marks that open it, by permission and resource; any of them. */
  readonly marks: readonly (readonly [string, string])[];
  /** Null: a page asks in which companies, before it draws a form. */
  readonly companyId: string | null;
} | null {
  if (!binding || binding.scopeMode === 'membershipOnly' || !isRecord(input))
    return null;
  // The company's own page is about the company it opens.
  if (
    input.kind === 'registeredSemanticQueryPolicyInput' &&
    binding.action === 'read' &&
    isCompanyEntity(binding.resourceId)
  ) {
    const named = isRecord(input.arguments) ? input.arguments.recordId : null;
    const { pressTick } = input;
    const press = PRESS_TICK_NAMES.find((tick) => tick === pressTick);
    return typeof named === 'string' && uuid(named)
      ? {
          tick: 'prepareMonth',
          // LOOK-ONLY-1: or by the ticks that close the books on this page, or
          // open the page alone.
          // Read back by a press, only by the tick of that press.
          marks: press
            ? [pressTickGrant(press)]
            : [
                pressTickGrant('prepareMonth'),
                pressTickGrant('closeMonth'),
                COMPANY_PAGE_GRANT,
              ],
          companyId: named.toLowerCase(),
        }
      : null;
  }
  if (
    (input.kind !== 'registeredSemanticOperationPolicyInput' &&
      input.kind !== 'semanticOperationEligibilityPolicyInput') ||
    typeof input.operationId !== 'string'
  )
    return null;
  // Named by the press itself, never read out of what was posted.
  const tick = pressTickOf(
    {
      ...(operation && pressOfOperation(operation)),
      operationId: input.operationId,
      entityId: binding.resourceId,
      verb: binding.action,
    },
    pressList,
  );
  if (
    tick &&
    input.kind === 'semanticOperationEligibilityPolicyInput' &&
    input.pressCompanies === true
  )
    return { tick, marks: [pressTickGrant(tick)], companyId: null };
  const named = input.pressCompanyId;
  return tick && typeof named === 'string' && uuid(named)
    ? {
        tick,
        marks: [pressTickGrant(tick)],
        companyId: named.toLowerCase(),
      }
    : null;
}

/**
 * AI-EMPLOYEE-S1: managing AI employees (create, assign a role, stop, edit
 * settings) is checked live in SQL (0156 ai_require_owner), in a tenant-wide
 * membership; an AI employee is refused it whatever role it holds. The local
 * demo grants it to the manager.
 */
export const AI_EMPLOYEE_MANAGE_BINDING = Object.freeze({
  action: 'manage',
  permissionId: 'northstar.runtime:permission.ai_employee_manage',
  resourceId: 'northstar.runtime:gateway.ai-employee',
} as const satisfies CurrentPolicyPermissionBinding);

/** Live, deny-by-default authorization over explicit evaluator bindings. */
export class PostgresCurrentPolicyGateway implements CurrentPolicyGateway {
  readonly #bindings: ReadonlyMap<string, CurrentPolicyPermissionBinding>;
  readonly #operations: ReadonlyMap<string, RegisteredOperationDefinition>;
  readonly #restrictedPermissions: ReadonlySet<string>;

  constructor(
    private readonly pool: Pool,
    bindings: readonly CurrentPolicyPermissionBinding[],
    operations: readonly RegisteredOperationDefinition[] = [],
    private readonly grantCeiling?: (
      binding: CurrentPolicyPermissionBinding,
      roleId: string,
      companyId: string | null,
    ) => boolean,
    /** ROLE-SHARED-2: what a tick may write; without it the contacts' list. */
    private readonly pressList?: SharedPressList,
    /** PROGRAMS-ROLE-1: asked for the robot of a workflow, in the company of its
     * run: its role is one for programs, so it is held to the rule of an app. */
    private readonly robotOf?: { readonly companyId: string },
  ) {
    const byId = new Map<string, CurrentPolicyPermissionBinding>();
    for (const binding of [
      ...CURRENT_POLICY_RUNTIME_BINDINGS,
      ...TICKED_READ_BINDINGS,
      ...bindings,
    ]) {
      if (
        !canonicalId(binding.permissionId) ||
        !canonicalId(binding.resourceId) ||
        binding.action.trim() === '' ||
        byId.has(binding.permissionId)
      ) {
        throw new CurrentPolicyBindingError(
          `current policy binding is invalid or duplicated: ${binding.permissionId}`,
        );
      }
      byId.set(binding.permissionId, Object.freeze({ ...binding }));
    }
    this.#bindings = byId;
    this.#operations = new Map(
      operations.map((operation) => [operation.operationId, operation]),
    );
    this.#restrictedPermissions = new Set(
      operations
        .filter((operation) => operation.excludedRoleKeys)
        .map((operation) => operation.permissionId),
    );
  }

  async readCurrentVersion(subject: CurrentPolicySubject) {
    const context = trustedContextForCurrentPolicySubject(subject);
    const locked = recordWriterPolicyClient(this.pool, context);
    if (locked)
      return Object.freeze({
        policyVersion: await livePolicyVersion(locked, context),
      });
    return withTrustedRequestRead(this.pool, context, async (client, held) => {
      // Inside a page's read snapshot the epoch is the snapshot's own.
      if (held !== null)
        return Object.freeze({
          policyVersion: policyVersion(held.policyVersion),
        });
      const result = await client.query<{ policy_version: string }>(
        `SELECT COALESCE(
           (SELECT policy_version::text
              FROM platform.current_policy_epochs
             WHERE tenant_id = $1 AND environment_id = $2),
           '0'
         ) AS policy_version`,
        [context.tenantId, context.environmentId],
      );
      return Object.freeze({
        policyVersion: policyVersion(result.rows[0]?.policy_version),
      });
    });
  }

  async authorize(
    request: CurrentPolicyDecisionRequest,
  ): Promise<CurrentPolicyDecision> {
    const context = trustedContextForCurrentPolicyDecision(request);
    const heldRecord = recordCompanyPolicyClient.getStore();
    const lockedClient =
      heldRecord?.pool === this.pool && heldRecord.context === context
        ? heldRecord.client
        : recordWriterPolicyClient(this.pool, context);
    const binding = this.#bindings.get(request.permissionId);
    // A gateway boundary checks membership before the operation is resolved.
    // Only the resource decision receives the server-bound company operand.
    const scope = extractLegalEntityScope(
      binding?.scopeMode === 'membershipOnly' ? null : request.decisionInput,
    );
    const input = request.decisionInput;
    const operation =
      isRecord(input) && typeof input.operationId === 'string'
        ? this.#operations.get(input.operationId)
        : undefined;
    const { deny: missingOperation, excluded } = roleNarrowingOf(
      operation,
      this.#restrictedPermissions.has(request.permissionId),
      request.permissionId,
    );
    // DOOR-1: ruled for every kind of actor. SCHED-3A: work with nobody present
    // is decided live too, every time. A program is held to its own role, in
    // its one company, by the same reads as a person.
    const nobody = { agent: null, standing: null, program: null };
    const { robotOf } = this;
    const {
      agent,
      standing,
      program: app,
    } = ruleByActor<{
      readonly agent: AgentDelegationClaim | null;
      readonly standing: StandingAuthorityClaim | null;
      readonly program: ProgramCallClaim | null;
    }>(context, {
      person: () => nobody,
      aiEmployee: (claim) => ({ ...nobody, agent: claim }),
      scheduledRun: (claim) => ({ ...nobody, standing: claim }),
      program: (claim) => ({ ...nobody, program: claim }),
    });
    const program: Pick<ProgramCallClaim, 'companyId'> | null =
      app ?? robotOf ?? null;
    // The ticks of a person's role (a name, a press) open nothing for a program.
    const asked = program
      ? null
      : tickAsked(input, binding, this.pressList, operation);
    const recordMark = binding
      ? recordMarkFor(binding, program !== null)
      : null;
    const reusable =
      !agent && !standing && reusableReadDecision(request.decisionInput);
    // BATCH-249G (ruling on S1): a decision taken before its invocation's
    // door shares that invocation's one live read of the person's grants --
    // read after the invocation began, in a transaction of its own outside
    // any page snapshot, released before anything is decided. Never for an
    // AI employee (its off switch is read in each decision), never under a
    // grant ceiling (a narrowed delegation), never on a record write's held
    // client, and never where a page snapshot answers a read decision today.
    const invocationRead =
      agent || standing || lockedClient || this.grantCeiling
        ? null
        : reusable && readSnapshotAcceptsReads(this.pool)
          ? null
          : invocationDecisionReadOf(request);
    // COPY-RECORD-1: a record with its lines holds the epoch these grants are
    // read at until it commits, so they are read once for all of its lines. With
    // the same exceptions: those are asked of the database every time.
    const heldGrants =
      lockedClient && !agent && !standing && !this.grantCeiling
        ? heldRights(this.pool, context, () =>
            readLiveGrantsAtEpoch(lockedClient, context),
          )
        : null;
    // BULK-1: a record of a piece of a bulk job, on the client that writes it:
    // one live read for the record. Never for an AI employee or work with
    // nobody present, never under a grant ceiling, as above.
    const ofRecord =
      agent || standing || !lockedClient || this.grantCeiling
        ? undefined
        : recordWriterRights(this.pool, context);
    const recordGrants =
      ofRecord && lockedClient
        ? async () =>
            liveGrantsFor(
              await ofRecord.read(
                () => liveEpoch(lockedClient, context),
                () => readLiveGrantsAtEpoch(lockedClient, context),
              ),
              context,
            )
        : null;
    const sharedGrants = invocationRead
      ? async () =>
          liveGrantsFor(
            await invocationRead.shared(() =>
              withTrustedRequestTransaction(this.pool, context, (client) =>
                readLiveGrantsAtEpoch(client, context),
              ),
            ),
            context,
          )
      : heldGrants
        ? async () => liveGrantsFor(await heldGrants(), context)
        : recordGrants;
    if (!binding || missingOperation || scope.status === 'invalid') {
      return Object.freeze({
        decision: 'DENY' as const,
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: sharedGrants
          ? policyVersion((await sharedGrants()).epoch)
          : lockedClient
            ? await livePolicyVersion(lockedClient, context)
            : await this.#readVersion(context),
      });
    }

    // SPEED-1 (ADR-0071): a read decision inside a page's read snapshot is
    // computed from the principal's grants, read once per snapshot; any other
    // decision -- an invocation, a capability's, one outside a page -- reads
    // live grants. A record mutation uses its own write transaction so the
    // owner stays locked while those grants are evaluated; a read decision
    // made inside that write (G16: a rule's linked-record grant) is decided
    // live on the same locked client, never on a second pool connection.
    // An AI employee's decisions are always live (never a snapshot's memo):
    // its off switch and the person's grants are read in each decision.
    // GENERATE-POOL-1: live, but on the connection the caller already holds
    // where it lent it: Generate decides each read of its quote, and a second
    // connection for each decision could stand still for everybody.
    const live =
      agent || standing
        ? withTrustedRequestCheck
        : withTrustedRequestTransaction;
    const transaction =
      reusable && !lockedClient
        ? withTrustedRequestRead
        : <T>(
            pool: Pool,
            trusted: typeof context,
            run: (client: PoolClient, held: null) => Promise<T>,
          ) =>
            lockedClient
              ? run(lockedClient, null)
              : live(pool, trusted, (client) => run(client, null));
    const grantRows = async (
      client: PoolClient,
      held: ReadSnapshotHandle | null,
    ): Promise<{ readonly rows: readonly GrantRow[] }> =>
      held
        ? {
            rows: snapshotGrantRows(
              await held.memoAtEpoch(
                `current-policy-grants:${context.tenantId}:${context.environmentId}:${context.principalId}`,
                () => readPrincipalGrants(client, context),
              ),
              binding,
              held.policyVersion,
              recordMark,
              asked?.marks,
            ),
          }
        : await client.query<GrantRow>(
            `WITH policy_version AS (
           SELECT COALESCE(
             (SELECT policy_version
                FROM platform.current_policy_epochs
               WHERE tenant_id = $1 AND environment_id = $2),
             0
           ) AS value
         )
         SELECT permission_grant.role_id AS grant_role_id,
                role.role_key,
                membership.legal_entity_id,
                policy_version.value::text AS policy_version,
                EXISTS (
                  SELECT FROM platform.current_policy_permission_grants AS mark
                   WHERE mark.tenant_id = role.tenant_id
                     AND mark.environment_id = role.environment_id
                     AND mark.role_id = role.role_id
                     AND mark.permission_id = $6
                     AND mark.resource_id = $7
                     AND mark.revoked_at IS NULL) AS shared_names,
                permission_grant.permission_id = $8 AS record_mark,
                permission_grant.permission_id = ANY($9::text[]) AS press_mark
           FROM policy_version
           LEFT JOIN platform.current_policy_memberships AS membership
             ON membership.tenant_id = $1
            AND membership.environment_id = $2
            AND membership.principal_id = $3
            AND membership.revoked_at IS NULL
           LEFT JOIN platform.current_policy_roles AS role
             ON role.tenant_id = membership.tenant_id
            AND role.environment_id = membership.environment_id
            AND role.role_id = membership.role_id
            AND role.revoked_at IS NULL
           LEFT JOIN platform.current_policy_permission_grants AS permission_grant
             ON permission_grant.tenant_id = role.tenant_id
            AND permission_grant.environment_id = role.environment_id
            AND permission_grant.role_id = role.role_id
            AND ((permission_grant.permission_id IN ($4, $8)
                  AND permission_grant.resource_id = $5)
              OR (permission_grant.permission_id, permission_grant.resource_id) IN (SELECT * FROM unnest($9::text[], $10::text[])))
            AND permission_grant.revoked_at IS NULL`,
            [
              context.tenantId,
              context.environmentId,
              context.principalId,
              binding.permissionId,
              binding.resourceId,
              SHARED_NAMES_PERMISSION_ID,
              SHARED_NAMES_RESOURCE_ID,
              recordMark,
              (asked?.marks ?? []).map(([id]) => id),
              (asked?.marks ?? []).map(([, resource]) => resource),
            ],
          );
    const evaluate = async (
      result: { readonly rows: readonly GrantRow[] },
      client: PoolClient | null,
    ) => {
      const version = policyVersion(result.rows[0]?.policy_version);
      // ROLE-CHOICES-1: a tick is never the permission that was asked for.
      const granted = result.rows.filter(
        (row) => row.record_mark !== true && row.press_mark !== true,
      );
      const liveRows = (rows: readonly GrantRow[]) =>
        rows.filter(
          (row) =>
            row.grant_role_id !== null &&
            (!this.grantCeiling ||
              this.grantCeiling(
                binding,
                row.grant_role_id,
                row.legal_entity_id,
              )) &&
            (!excluded ||
              (row.role_key !== null && !excluded.includes(row.role_key))),
        );
      const membershipsOf = (rows: readonly GrantRow[]) =>
        liveRows(rows).map((row) => row.legal_entity_id?.toLowerCase() ?? null);
      const memberships = membershipsOf(granted);
      // COST-HIDDEN-1: an item's cost is one figure for every company, so the
      // question names none and a refusal says where this read is held. Only
      // companies the decision itself would allow by name are listed.
      const askedOfCosts =
        isRecord(input) &&
        input.kind === ITEM_COST_POLICY_INPUT_KIND &&
        scope.legalEntityIds.length === 0;
      const heldIn = (ids: readonly (string | null)[]) =>
        askedOfCosts
          ? {
              heldLegalEntityIds: Object.freeze(
                [...new Set(ids.filter((id) => id !== null))].sort(),
              ),
            }
          : {};
      // READ-SCOPE-1: which live roles hold this read, and where. An AI
      // employee and scheduled work read what both sides may, so each side is
      // a group of its own. Always asked of `granted`: a tick (ROLE-CHOICES-1)
      // is not this read, so it lifts nothing another role is kept from.
      const askedOfRoles =
        isRecord(input) && input.kind === ROLE_READS_POLICY_INPUT_KIND;
      const rolesIn = (...groups: readonly (readonly GrantRow[])[]) =>
        askedOfRoles
          ? {
              heldRoleGroups: Object.freeze(
                groups.map((rows) =>
                  Object.freeze(
                    liveRows(rows).map((row) =>
                      Object.freeze({
                        roleKey: row.role_key ?? '',
                        legalEntityId: row.legal_entity_id,
                      }),
                    ),
                  ),
                ),
              ),
            }
          : {};
      if (agent) {
        if (!client)
          throw new CurrentPolicyBindingError(
            "an AI employee's decision is read live, never from a shared read",
          );
        // AI-EMPLOYEE-S1: an AI employee acting for a person holds live
        // role(AI) ∩ live grants(person) ∩ the issuance's company, and only
        // while SQL says it may act (active, not stopped, issuance open).
        const live = await client.query<{ live: boolean }>(
          'SELECT platform.ai_employee_may_act($1, $2, $3) AS live',
          [agent.issuanceId, agent.humanId, agent.companyId],
        );
        const personRows = (
          await client.query<GrantRow>(
            `SELECT grant_role_id, role_key, legal_entity_id, $4::text AS policy_version
                 FROM platform.ai_employee_person_grants($1, $2, $3)`,
            [
              agent.issuanceId,
              binding.permissionId,
              binding.resourceId,
              version,
            ],
          )
        ).rows;
        const person = membershipsOf(personRows);
        const company = agent.companyId.toLowerCase();
        const covers = (granted: readonly (string | null)[]) =>
          granted.includes(null) || granted.includes(company);
        const both =
          live.rows[0]?.live === true && covers(memberships) && covers(person);
        const companyList =
          binding.permissionId === COMPANY_LIST_QUERY.permissionId &&
          binding.resourceId === COMPANY_LIST_QUERY.sourceEntityId &&
          binding.action === 'read' &&
          isRecord(input) &&
          input.kind === COMPANY_LIST_QUERY.policyInputKind &&
          input.queryId === COMPANY_LIST_QUERY.queryId;
        if (companyList)
          return Object.freeze({
            decision: both ? ('ALLOW' as const) : ('DENY' as const),
            decisionVersion: CURRENT_POLICY_DECISION_VERSION,
            policyVersion: version,
            companyListLegalEntityIds: Object.freeze(both ? [company] : []),
          });
        const allowed =
          binding.scopeMode === 'membershipOnly'
            ? both
            : scope.legalEntityIds.length === 0
              ? both && memberships.includes(null) && person.includes(null)
              : both &&
                scope.legalEntityIds.every(
                  (id) => id.toLowerCase() === company,
                );
        return Object.freeze({
          decision: allowed ? ('ALLOW' as const) : ('DENY' as const),
          decisionVersion: CURRENT_POLICY_DECISION_VERSION,
          policyVersion: version,
          ...(allowed ? {} : heldIn(both ? [company] : [])),
          ...rolesIn(granted, personRows),
        });
      }
      if (standing) {
        if (!client)
          throw new CurrentPolicyBindingError(
            "scheduled work's decision is read live, never from a shared read",
          );
        // SCHED-3A: one SQL function answers the holder's live rights ∩ the
        // authority's list ∩ its company, while the work is leased. A robot has
        // no rights of its own; an AI employee needs its own role as well.
        const operationId =
          isRecord(input) && typeof input.operationId === 'string'
            ? input.operationId
            : null;
        const { rows } = await client.query<
          GrantRow & { readonly executor_is_ai: boolean }
        >(
          `SELECT grant_role_id, role_key, legal_entity_id, executor_is_ai, $6::text AS policy_version
             FROM platform.standing_authority_grants($1, $2, $3, $4, $5)`,
          [
            standing.holderId,
            standing.companyId,
            binding.permissionId,
            binding.resourceId,
            operationId,
            version,
          ],
        );
        const company = standing.companyId.toLowerCase();
        const holder = membershipsOf(rows);
        // DAILY-STEP: a record that belongs to no company may be read, never
        // written, and only by the rule a person is held to: a membership
        // without a company. A type one company owns is refused by its storage
        // when no company is named. The list of companies stays closed.
        const sharedRead =
          scope.legalEntityIds.length === 0 &&
          binding.action === 'read' &&
          isRecord(input) &&
          input.kind !== 'semanticOperationEligibilityPolicyInput' &&
          reusableReadDecision(input) &&
          binding.resourceId !== COMPANY_LIST_QUERY.sourceEntityId &&
          holder.includes(null);
        // The person holds it and whoever does the work may use it: in every
        // company, or in the run's own.
        const everywhere =
          rows.every((row) => !row.executor_is_ai) ||
          memberships.includes(null);
        const held =
          holder.length > 0 && (everywhere || memberships.includes(company));
        const allowed =
          held &&
          (everywhere || !sharedRead) &&
          // A decision that names no company is never taken for a run, except
          // the gateway's own door, which grants nothing by itself, and a read
          // of a shared record.
          (binding.scopeMode === 'membershipOnly' ||
            sharedRead ||
            (scope.legalEntityIds.length > 0 &&
              scope.legalEntityIds.every(
                (id) => id.toLowerCase() === company,
              )));
        return Object.freeze({
          decision: allowed ? ('ALLOW' as const) : ('DENY' as const),
          decisionVersion: CURRENT_POLICY_DECISION_VERSION,
          policyVersion: version,
          ...(allowed ? {} : heldIn(held ? [company] : [])),
          ...rolesIn(
            rows,
            ...(rows.some((row) => row.executor_is_ai) ? [granted] : []),
          ),
        });
      }
      if (program) {
        // DOOR-1: a program's role holds in its one company. The database lets
        // no membership of a program name none or another; one that does counts
        // for nothing here either. DOOR-2: of acts its role holds only those that
        // the design lets an app do alone (0404), always for its own company.
        const company = program.companyId.toLowerCase();
        const own =
          // The robot of a workflow may have a role in each company; an app is in one.
          app
            ? memberships.length > 0 &&
              memberships.every((id) => id === company)
            : memberships.includes(company);
        const ofCompanies =
          binding.resourceId === COMPANY_LIST_QUERY.sourceEntityId;
        const companyList =
          ofCompanies &&
          binding.permissionId === COMPANY_LIST_QUERY.permissionId &&
          binding.action === 'read' &&
          isRecord(input) &&
          input.kind === COMPANY_LIST_QUERY.policyInputKind &&
          input.queryId === COMPANY_LIST_QUERY.queryId;
        if (companyList)
          return Object.freeze({
            decision: own ? ('ALLOW' as const) : ('DENY' as const),
            decisionVersion: CURRENT_POLICY_DECISION_VERSION,
            policyVersion: version,
            companyListLegalEntityIds: Object.freeze(own ? [company] : []),
          });
        // A type every company shares, by the mark for exactly this type and
        // the read itself. A type one company owns is refused by its storage
        // when no company is named, whatever is marked (as for scheduled work).
        const sharedRead =
          scope.legalEntityIds.length === 0 &&
          isRecord(input) &&
          input.kind !== 'semanticOperationEligibilityPolicyInput' &&
          reusableReadDecision(input) &&
          !ofCompanies &&
          result.rows.some(
            (row) =>
              row.record_mark === true &&
              row.grant_role_id !== null &&
              row.legal_entity_id?.toLowerCase() === company &&
              // Both in one role: two roles never add up to it.
              granted.some((read) => read.grant_role_id === row.grant_role_id),
          );
        const allowed =
          own &&
          (binding.scopeMode === 'membershipOnly'
            ? binding.permissionId === QUERY_BOUNDARY_PERMISSION_ID ||
              binding.permissionId === OPERATION_BOUNDARY_PERMISSION_ID
            : binding.action !== 'read'
              ? scope.legalEntityIds.length > 0 &&
                scope.legalEntityIds.every((id) => id.toLowerCase() === company)
              : scope.legalEntityIds.length === 0
                ? sharedRead
                : scope.legalEntityIds.every(
                    (id) => id.toLowerCase() === company,
                  ));
        return Object.freeze({
          decision: allowed ? ('ALLOW' as const) : ('DENY' as const),
          decisionVersion: CURRENT_POLICY_DECISION_VERSION,
          policyVersion: version,
          ...(allowed ? {} : heldIn(own ? [company] : [])),
          ...rolesIn(granted),
        });
      }
      const global = memberships.includes(null);
      // Only the company list can turn scoped grants into a row restriction.
      // Use the grant rows that passed all live policy checks above.
      if (
        !global &&
        binding.permissionId === COMPANY_LIST_QUERY.permissionId &&
        binding.resourceId === COMPANY_LIST_QUERY.sourceEntityId &&
        binding.action === 'read' &&
        isRecord(input) &&
        input.kind === COMPANY_LIST_QUERY.policyInputKind &&
        input.queryId === COMPANY_LIST_QUERY.queryId
      ) {
        const companyIds = memberships.filter((id) => id !== null);
        return Object.freeze({
          decision:
            companyIds.length > 0 ? ('ALLOW' as const) : ('DENY' as const),
          decisionVersion: CURRENT_POLICY_DECISION_VERSION,
          policyVersion: version,
          companyListLegalEntityIds: Object.freeze(
            [...new Set(companyIds)].sort(),
          ),
        });
      }
      // ROLE-LINE-1: a rule asks in the company of its record, for a tick held
      // there; a shared record's own read counts in every company or not.
      const askedOfRule =
        isRecord(input) && input.kind === LINKED_RULE_READ_POLICY_INPUT_KIND;
      const allowed =
        binding.scopeMode === 'membershipOnly'
          ? memberships.length > 0
          : askedOfRule || scope.legalEntityIds.length === 0
            ? global
            : global ||
              scope.legalEntityIds.every((id) => memberships.includes(id));
      // SHARED-NAMES-1: still a refusal. It says that the record's name may
      // be seen, when one live role holds both this read and the mark. A
      // workflow's ceiling is asked for the mark as for any other grant.
      const namesOnly =
        !allowed &&
        binding.action === 'read' &&
        binding.scopeMode !== 'membershipOnly' &&
        hasSharedName(binding.resourceId) &&
        scope.legalEntityIds.length === 0 &&
        isRecord(input) &&
        typeof input.kind === 'string' &&
        SHARED_NAME_READ_KINDS.has(input.kind) &&
        liveRows(granted).some(
          (row) =>
            row.shared_names === true &&
            (!this.grantCeiling ||
              this.grantCeiling(
                SHARED_NAMES_BINDING,
                row.grant_role_id!,
                row.legal_entity_id,
              )),
        );
      // ROLE-CHOICES-1: still a refusal, for a tick of exactly this type held
      // in a live role; where a company is named, held in that company.
      const markId = recordMark;
      const sharedRecord =
        !allowed &&
        markId !== null &&
        isRecord(input) &&
        typeof input.kind === 'string' &&
        SHARED_RECORD_READ_KINDS.has(input.kind) &&
        result.rows.some(
          (row) =>
            row.record_mark === true &&
            row.grant_role_id !== null &&
            (row.legal_entity_id === null ||
              scope.legalEntityIds.every(
                (id) => id === row.legal_entity_id!.toLowerCase(),
              )) &&
            (!this.grantCeiling ||
              this.grantCeiling(
                { ...binding, permissionId: markId },
                row.grant_role_id,
                row.legal_entity_id,
              )),
        );
      // ROLE-SHARED-1: still a refusal, for a press that names a company where
      // a live role of this person holds the tick of exactly this press. Never
      // under a ceiling: what a person approved for a workflow is no press.
      const pressRows =
        !allowed && asked !== null && !this.grantCeiling
          ? result.rows.filter(
              (row) =>
                row.press_mark === true &&
                row.grant_role_id !== null &&
                // A tick adds to a role and lifts no restriction of it.
                !(
                  excluded &&
                  (row.role_key === null || excluded.includes(row.role_key))
                ),
            )
          : [];
      const pressed =
        asked !== null &&
        asked.companyId !== null &&
        pressRows.some(
          (row) => row.legal_entity_id?.toLowerCase() === asked.companyId,
        );
      const ownPage = pressed && binding.action === 'read';
      return Object.freeze({
        decision: allowed ? ('ALLOW' as const) : ('DENY' as const),
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: version,
        ...(pressed && !ownPage
          ? {
              rolePress: Object.freeze({
                tick: asked!.tick,
                companyId: asked!.companyId!,
              }),
            }
          : {}),
        ...(!allowed && asked?.companyId === null
          ? {
              pressCompanyIds: Object.freeze(
                [
                  ...new Set(
                    pressRows.flatMap((row) =>
                      row.legal_entity_id === null
                        ? []
                        : [row.legal_entity_id.toLowerCase()],
                    ),
                  ),
                ].sort(),
              ),
            }
          : {}),
        ...(namesOnly ? { namesOnly: true as const } : {}),
        ...(sharedRecord || ownPage ? { sharedRecord: true as const } : {}),
        ...(allowed ? {} : heldIn(memberships)),
        ...rolesIn(granted),
      });
    };
    if (sharedGrants) {
      const live = await sharedGrants();
      return evaluate(
        {
          rows: snapshotGrantRows(
            live.grants,
            binding,
            live.epoch,
            recordMark,
            asked?.marks,
          ),
        },
        null,
      );
    }
    return transaction(this.pool, context, async (client, held) =>
      evaluate(await grantRows(client, held), client),
    );
  }

  async #readVersion(
    context: ReturnType<typeof trustedContextForCurrentPolicyDecision>,
  ): Promise<string> {
    return withTrustedRequestRead(this.pool, context, async (client, held) => {
      if (held !== null) return policyVersion(held.policyVersion);
      return livePolicyVersion(client, context);
    });
  }
}

/**
 * The operation role narrowing of one permission decision (ADR-0071 C1):
 * a permission that some operation narrows is denied outside an active
 * operation that carries it, and a decision through that operation excludes
 * its role keys. The gateway above and X30's approval authority
 * (`operationRoleNarrowing`) apply this one rule.
 */
function roleNarrowingOf(
  operation: RegisteredOperationDefinition | undefined,
  restricted: boolean,
  permissionId: string,
): {
  readonly deny: boolean;
  readonly excluded: readonly string[] | undefined;
} {
  return {
    deny:
      restricted &&
      (operation?.permissionId !== permissionId ||
        operation.lifecycle !== 'active'),
    excluded:
      operation?.permissionId === permissionId
        ? operation.excludedRoleKeys
        : undefined,
  };
}

/**
 * X30-APPROVAL-BLOCK (X3): the narrowing a release's catalog puts on one
 * permission, decided through `operationId` (the requested operation) or
 * through none (a decider permission). `deny` means no role may hold it.
 */
export function operationRoleNarrowing(
  operations: readonly RegisteredOperationDefinition[],
  permissionId: string,
  operationId: string | null,
): { readonly deny: boolean; readonly excluded: readonly string[] | null } {
  const narrowing = roleNarrowingOf(
    operationId === null
      ? undefined
      : operations.find((candidate) => candidate.operationId === operationId),
    operations.some(
      (candidate) =>
        candidate.excludedRoleKeys !== undefined &&
        candidate.permissionId === permissionId,
    ),
    permissionId,
  );
  return { deny: narrowing.deny, excluded: narrowing.excluded ?? null };
}

const livePolicyVersion = async (
  client: PoolClient,
  context: PolicyContext,
): Promise<string> => policyVersion(await liveEpoch(client, context));

async function liveEpoch(
  client: PoolClient,
  context: PolicyContext,
): Promise<string> {
  const result = await client.query<{ policy_version: string }>(
    `SELECT COALESCE(
           (SELECT policy_version::text
              FROM platform.current_policy_epochs
             WHERE tenant_id = $1 AND environment_id = $2),
           '0'
         ) AS policy_version`,
    [context.tenantId, context.environmentId],
  );
  return result.rows[0]?.policy_version ?? '0';
}

export class PostgresSemanticQueryDenialRecorder implements SemanticQueryDenialRecorder {
  readonly #trust: PostgresTrustService;

  constructor(
    pool: Pool,
    private readonly actorIssuer: TrustedActorEnvelopeIssuer,
    /**
     * SPEED-1: the connections denial evidence is written on. Given its own
     * pool, a denial is committed at once -- durably, before the request is
     * answered, its failure the request's -- without ending a page's read
     * snapshot on `pool` or competing with the page for a connection.
     */
    evidencePool: Pool = pool,
    private readonly channel: 'UI' | 'WORKFLOW' = 'UI',
  ) {
    this.#trust = new PostgresTrustService(evidencePool);
  }

  async recordDenied(
    request: Parameters<SemanticQueryDenialRecorder['recordDenied']>[0],
  ) {
    try {
      await this.#record(request);
    } catch (error) {
      // Unrecorded evidence fails the page, not just the section that read.
      failReadSnapshot(error);
      throw error;
    }
  }

  async #record(
    request: Parameters<SemanticQueryDenialRecorder['recordDenied']>[0],
  ) {
    const actor = await this.actorIssuer.issue(request.context);
    const metadata: EvidenceMetadataInput = Object.freeze({
      queryId: Object.freeze({
        classification: 'INTERNAL' as const,
        value: request.queryId,
      }),
      requestKind: Object.freeze({
        classification: 'INTERNAL' as const,
        value: 'semantic-query',
      }),
    });
    await this.#trust.recordNonAcceptedInvocation(
      request.context,
      actor,
      Object.freeze({
        actionId: request.queryId,
        causationId: null,
        // DOOR-1: whatever the composition says, a program came by the door.
        channel:
          whoActs(request.context).kind === 'program' ? 'API' : this.channel,
        correlationId: randomUUID(),
        failureCode: 'SEMANTIC_QUERY_POLICY_DENIED',
        invocationId: randomUUID(),
        metadata,
        outcome: 'DENIED',
        policy: Object.freeze({
          decision: 'DENY',
          evaluatorVersion: CURRENT_POLICY_EVALUATOR_VERSION,
          policyVersion: request.policyVersion,
          relevantInputs: metadata,
          schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
        }),
        releaseContentHash: request.view.release.contentHash,
        releaseId: request.view.release.releaseId,
      }),
    );
  }
}

export function currentPolicyBindingsFromPermissions(
  permissions: readonly Readonly<{
    action: string;
    permissionId: string;
    resource: { targetId: string };
  }>[],
): readonly CurrentPolicyPermissionBinding[] {
  return Object.freeze(
    permissions.map((permission) =>
      Object.freeze({
        action: permission.action,
        permissionId: permission.permissionId,
        resourceId: permission.resource.targetId,
      }),
    ),
  );
}

/**
 * The decision inputs a page's reads make (query, list, legal-entity scope and
 * the advisory eligibility preview). Only these may be decided from the
 * snapshot's grants; an operation's or a capability's decision never is.
 */
const REUSABLE_READ_DECISION_KINDS: ReadonlySet<string> = new Set([
  COMPANY_LIST_QUERY.policyInputKind,
  'legalEntityReadScopePolicyInput',
  // ADR-0094: a get's on-read total, read under its lines' list query.
  'registeredSemanticDependentReadPolicyInput',
  ITEM_COST_POLICY_INPUT_KIND,
  LINKED_RULE_READ_POLICY_INPUT_KIND,
  ROLE_READS_POLICY_INPUT_KIND,
  'registeredSemanticListFiguresPolicyInput',
  'registeredSemanticListProgressPolicyInput',
  'registeredSemanticListReferencePolicyInput',
  'registeredSemanticListRelatedFilterPolicyInput',
  'registeredSemanticListRelationPolicyInput',
  'registeredSemanticListSearchChildPolicyInput',
  'registeredSemanticListSupplyPolicyInput',
  'registeredSemanticQueryPolicyInput',
  'semanticOperationEligibilityPolicyInput',
  'semanticQueryPolicyInput',
]);

function reusableReadDecision(input: ImmutableJsonValue): boolean {
  return (
    isRecord(input) &&
    typeof input.kind === 'string' &&
    REUSABLE_READ_DECISION_KINDS.has(input.kind)
  );
}

interface PrincipalGrant {
  readonly legalEntityId: string | null;
  readonly permissionId: string;
  readonly resourceId: string;
  readonly roleId: string;
  readonly roleKey: string;
}

interface LiveGrantRead {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly principalId: string;
  /** The raw epoch, as a single decision's statement returns it. */
  readonly epoch: string;
  readonly grants: readonly PrincipalGrant[];
}

/**
 * BATCH-249G: one invocation's shared live read -- the live epoch and every
 * live grant the principal holds, in one statement (one snapshot of the
 * database), with the same three revocation checks as `readPrincipalGrants`.
 */
async function readLiveGrantsAtEpoch(
  client: PoolClient,
  context: PolicyContext,
): Promise<LiveGrantRead> {
  const result = await client.query<{
    policy_version: string;
    grant_role_id: string | null;
    role_key: string | null;
    legal_entity_id: string | null;
    permission_id: string | null;
    resource_id: string | null;
  }>(
    `WITH policy_version AS (
       SELECT COALESCE(
         (SELECT policy_version
            FROM platform.current_policy_epochs
           WHERE tenant_id = $1 AND environment_id = $2),
         0
       ) AS value
     )
     SELECT policy_version.value::text AS policy_version,
            granted.grant_role_id, granted.role_key, granted.permission_id,
            granted.resource_id, granted.legal_entity_id
       FROM policy_version
       LEFT JOIN (
         SELECT permission_grant.role_id AS grant_role_id,
                role.role_key,
                permission_grant.permission_id,
                permission_grant.resource_id,
                membership.legal_entity_id
           FROM platform.current_policy_memberships AS membership
           JOIN platform.current_policy_roles AS role
             ON role.tenant_id = membership.tenant_id
            AND role.environment_id = membership.environment_id
            AND role.role_id = membership.role_id
            AND role.revoked_at IS NULL
           JOIN platform.current_policy_permission_grants AS permission_grant
             ON permission_grant.tenant_id = role.tenant_id
            AND permission_grant.environment_id = role.environment_id
            AND permission_grant.role_id = role.role_id
            AND permission_grant.revoked_at IS NULL
          WHERE membership.tenant_id = $1
            AND membership.environment_id = $2
            AND membership.principal_id = $3
            AND membership.revoked_at IS NULL
       ) AS granted ON true`,
    [context.tenantId, context.environmentId, context.principalId],
  );
  return Object.freeze({
    tenantId: context.tenantId,
    environmentId: context.environmentId,
    principalId: context.principalId,
    epoch: result.rows[0]?.policy_version ?? '0',
    grants: Object.freeze(
      result.rows
        .filter((row) => row.grant_role_id !== null)
        .map((row) =>
          Object.freeze({
            legalEntityId: row.legal_entity_id,
            permissionId: row.permission_id!,
            resourceId: row.resource_id!,
            roleId: row.grant_role_id!,
            roleKey: row.role_key!,
          }),
        ),
    ),
  });
}

/** A shared read answers only the identity it was read for. */
function liveGrantsFor(read: unknown, context: PolicyContext): LiveGrantRead {
  const live = read as LiveGrantRead;
  if (
    live.tenantId !== context.tenantId ||
    live.environmentId !== context.environmentId ||
    live.principalId !== context.principalId
  )
    throw new CurrentPolicyBindingError(
      'a shared policy read answered another identity',
    );
  return live;
}

/**
 * Every live grant the principal holds, through a live membership of a live
 * role: the same three revocation checks as the per-decision statement.
 */
async function readPrincipalGrants(
  client: PoolClient,
  context: ReturnType<typeof trustedContextForCurrentPolicyDecision>,
): Promise<readonly PrincipalGrant[]> {
  const result = await client.query<{
    grant_role_id: string;
    role_key: string;
    legal_entity_id: string | null;
    permission_id: string;
    resource_id: string;
  }>(
    `SELECT permission_grant.role_id AS grant_role_id,
            role.role_key,
            permission_grant.permission_id,
            permission_grant.resource_id,
            membership.legal_entity_id
       FROM platform.current_policy_memberships AS membership
       JOIN platform.current_policy_roles AS role
         ON role.tenant_id = membership.tenant_id
        AND role.environment_id = membership.environment_id
        AND role.role_id = membership.role_id
        AND role.revoked_at IS NULL
       JOIN platform.current_policy_permission_grants AS permission_grant
         ON permission_grant.tenant_id = role.tenant_id
        AND permission_grant.environment_id = role.environment_id
        AND permission_grant.role_id = role.role_id
        AND permission_grant.revoked_at IS NULL
      WHERE membership.tenant_id = $1
        AND membership.environment_id = $2
        AND membership.principal_id = $3
        AND membership.revoked_at IS NULL`,
    [context.tenantId, context.environmentId, context.principalId],
  );
  return Object.freeze(
    result.rows.map((row) =>
      Object.freeze({
        legalEntityId: row.legal_entity_id,
        permissionId: row.permission_id,
        resourceId: row.resource_id,
        roleId: row.grant_role_id,
        roleKey: row.role_key,
      }),
    ),
  );
}

/** The per-decision statement's rows, computed from the snapshot's grants. */
function snapshotGrantRows(
  grants: readonly PrincipalGrant[],
  binding: CurrentPolicyPermissionBinding,
  snapshotPolicyVersion: string,
  recordMark: string | null,
  marks: readonly (readonly [string, string])[] = [],
): {
  grant_role_id: string | null;
  role_key: string | null;
  legal_entity_id: string | null;
  policy_version: string;
  shared_names?: boolean;
  record_mark?: boolean;
  press_mark?: boolean;
}[] {
  const isPress = (grant: PrincipalGrant) =>
    marks.some(
      ([id, resource]) =>
        grant.permissionId === id && grant.resourceId === resource,
    );
  const marked = new Set(
    grants
      .filter(
        (grant) =>
          grant.permissionId === SHARED_NAMES_PERMISSION_ID &&
          grant.resourceId === SHARED_NAMES_RESOURCE_ID,
      )
      .map((grant) => grant.roleId),
  );
  const rows = grants
    .filter(
      (grant) =>
        isPress(grant) ||
        ((grant.permissionId === binding.permissionId ||
          grant.permissionId === recordMark) &&
          grant.resourceId === binding.resourceId),
    )
    .map((grant) => ({
      grant_role_id: grant.roleId,
      role_key: grant.roleKey,
      legal_entity_id: grant.legalEntityId,
      policy_version: snapshotPolicyVersion,
      shared_names: marked.has(grant.roleId),
      record_mark: grant.permissionId === recordMark,
      press_mark: isPress(grant),
    }));
  return rows.length > 0
    ? rows
    : [
        {
          grant_role_id: null,
          role_key: null,
          legal_entity_id: null,
          policy_version: snapshotPolicyVersion,
        },
      ];
}

function receiptBinding(
  action: string,
  permission: string,
  resource: string,
): CurrentPolicyPermissionBinding {
  return Object.freeze({
    action,
    permissionId: `northstar.app:permission.${permission}`,
    resourceId: `northstar.app:entity.${resource}`,
    scopeMode: 'resource' as const,
  });
}

type ScopeResult =
  | { readonly legalEntityIds: readonly string[]; readonly status: 'valid' }
  | { readonly legalEntityIds: readonly []; readonly status: 'invalid' };

export function extractLegalEntityScope(
  input: ImmutableJsonValue,
): ScopeResult {
  const candidates: string[] = [];
  let invalid = false;
  const visit = (value: ImmutableJsonValue, key: string | null): void => {
    if (invalid) return;
    const scopedKey =
      key === 'legalEntityId' ||
      key === 'legal_entity_id' ||
      key?.endsWith('_legal_entity_id') === true ||
      key?.endsWith('_legal_entity_scope') === true;
    if (scopedKey) {
      const values = Array.isArray(value) ? value : [value];
      if (
        values.length === 0 ||
        values.some((member) => typeof member !== 'string' || !uuid(member))
      ) {
        invalid = true;
        return;
      }
      candidates.push(
        ...(values as string[]).map((member) => member.toLowerCase()),
      );
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((member) => visit(member, null));
    } else if (isRecord(value)) {
      Object.entries(value).forEach(([memberKey, member]) =>
        visit(member, memberKey),
      );
    }
  };
  visit(input, null);
  if (invalid) return { legalEntityIds: [], status: 'invalid' };
  return {
    legalEntityIds: Object.freeze([...new Set(candidates)].sort()),
    status: 'valid',
  };
}

function policyVersion(value: string | undefined): string {
  return `northstar.current-policy/${value ?? '0'}`;
}

/** The policy version this gateway reports for a raw epoch value. */
export const currentPolicyVersionOf = policyVersion;

/** Whether `value` is a version this gateway reported. */
export function isCurrentPolicyVersion(value: string): boolean {
  return /^northstar\.current-policy\/\d+$/u.test(value);
}

function canonicalId(value: string): boolean {
  return /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/.test(
    value,
  );
}

function uuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isRecord(value: unknown): value is Record<string, ImmutableJsonValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
