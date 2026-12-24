import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';

import type { RaisedCreateLines } from './module-runtime-interpreter.js';
import {
  type SemanticOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
  type RegisteredCapabilityOperationExecutor,
  type RegisteredCapabilityOperationDefinition,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type {
  SemanticQueryGateway,
  SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import type { CurrentPolicyPermissionBinding } from './current-policy.js';

export interface PinnedCapabilityProjection {
  readonly contentHash: string;
  readonly payload: unknown;
}

export interface PostgresCapabilityOperationExecutorContext {
  readonly approvalPool?: Pool;
  readonly verifyConfirmation?: SemanticOperationMediationAuthority['assertConfirmationGrant'];
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  readonly currentInstant: () => string;
  readonly pool: Pool;
  readonly projection: (familyId: string) => PinnedCapabilityProjection;
  readonly queryGateway: SemanticQueryGateway;
  /** Only the serving ingress can affirm that no live read filters apply. */
  readonly unfilteredQueries?: boolean;
  /** COUNT-BOOKS-1: absent, a count posts into the books; a deployment says
   * `closed` until that is opened there. */
  readonly stockDifferences?: 'closed';
  readonly releaseContentHash: string;
  readonly releaseId: string;
  /**
   * X5-DOCGEN (N1): the interpreter's create with server-built lines, bound
   * by the serving composition only. Release verification supplies none, so
   * a capability that needs it refuses there with its declared refusal.
   */
  readonly raisedCreate?: (
    request: SemanticOperationExecutionRequest,
    raised: RaisedCreateLines,
  ) => Promise<SemanticOperationResultEnvelope>;
}

export interface CapabilityVerificationRefusalExpectation {
  readonly code: string;
  readonly reason: string;
}

/** Product assembly supplies module-owned factories; generic code knows IDs only. */
export interface PostgresCapabilityOperationExecutorFactory {
  readonly capabilityId: string;
  /** Runs the declared writer under the generic edit's locks, validations and trust receipt. */
  readonly applyStagedChange?: (input: {
    client: PoolClient;
    storage: StorageTargetPayloadV1;
    view: RequestRuntimeView;
    context: TrustedRequestContext;
    definition: RegisteredCapabilityOperationDefinition;
    updateOperationId: string;
    entityId: string;
    company: string | null;
    recordId: string;
    expectedRevision: number;
    patch: Readonly<Record<string, unknown>>;
    write: () => Promise<void>;
  }) => Promise<void>;
  readonly singleUseConfirmation?: boolean;
  readonly statedTotalPreview?: {
    readonly entity: string;
    readonly read: SemanticQueryReadModelExecutor;
  };
  readonly verificationRefusal: CapabilityVerificationRefusalExpectation;
  /**
   * Permissions the capability's own engine checks in its storage, beyond the
   * operation's declared permission. A role granted the permission of an
   * operation whose effect names this capability receives these too, in the
   * same grant pass (`capabilityEngineGrants`), so the engine's check and the
   * gateway's check read grants written together. Without one the engine
   * refuses; without the operation permission the gateway refuses.
   */
  readonly engineGrants?: readonly CurrentPolicyPermissionBinding[];
  /**
   * Owner ruling 2026-12-18: no role receives the permission of an operation
   * whose effect is this capability implicitly. A published role's "all"
   * skips it (`staff_selected_grants`, 0192, reading the `explicit_only`
   * column of `platform.capability_engine_grants`, mirrored in
   * CAPABILITY_ENGINE_GRANTS and `staffRoleGrants`); the local demo's full
   * role does not receive it. Only a role that names the permission, or the
   * owner seat (which names every permission), holds it; the local demo's
   * manager, the owner's stand-in, holds it unless `localDemoOwnerWithheld`.
   */
  readonly explicitRoleOnly?: boolean;
  /**
   * STOCK-ACCOUNT-SETUP-1: the local demo's manager is not given this
   * explicit-only permission either; a test that needs a holder names it on
   * a fixture role. Meaningful only with `explicitRoleOnly`.
   */
  readonly localDemoOwnerWithheld?: boolean;
  create(
    context: PostgresCapabilityOperationExecutorContext,
  ): RegisteredCapabilityOperationExecutor;
}

export function capabilityMediationAuthority(
  factories: readonly PostgresCapabilityOperationExecutorFactory[],
  storedGrants?: ConstructorParameters<
    typeof SemanticOperationMediationAuthority
  >[1],
) {
  return new SemanticOperationMediationAuthority(
    new Set(
      factories
        .filter((factory) => factory.singleUseConfirmation)
        .map((factory) => factory.capabilityId),
    ),
    storedGrants,
  );
}

export function createRegisteredCapabilityExecutors(
  factories: readonly PostgresCapabilityOperationExecutorFactory[],
  requiredCapabilityIds: ReadonlySet<string>,
  context: PostgresCapabilityOperationExecutorContext,
): readonly RegisteredCapabilityOperationExecutor[] {
  const seen = new Set<string>();
  const executors: RegisteredCapabilityOperationExecutor[] = [];
  for (const factory of factories) {
    if (seen.has(factory.capabilityId)) {
      throw new TypeError(
        `capability executor factory is duplicated: ${factory.capabilityId}`,
      );
    }
    seen.add(factory.capabilityId);
    if (!requiredCapabilityIds.has(factory.capabilityId)) continue;
    const executor = factory.create(context);
    if (executor.capabilityId !== factory.capabilityId) {
      throw new TypeError(
        `capability executor factory changed its registered identity: ${factory.capabilityId}`,
      );
    }
    executors.push(executor);
  }
  return Object.freeze(
    executors.toSorted((left, right) =>
      left.capabilityId.localeCompare(right.capabilityId),
    ),
  );
}

/** One projection reader for deciding which exact-ID factories are load-bearing. */
export function registeredCapabilityIdsFromOperationCatalog(
  value: unknown,
): ReadonlySet<string> {
  if (!isRecord(value) || !Array.isArray(value.operations)) {
    throw new TypeError('compiled operation catalog is invalid');
  }
  return new Set(
    value.operations.flatMap((operation) =>
      isRecord(operation) &&
      isRecord(operation.effect) &&
      operation.effect.kind === 'registeredCapabilityEffect' &&
      isRecord(operation.effect.capability) &&
      typeof operation.effect.capability.targetId === 'string'
        ? [operation.effect.capability.targetId]
        : [],
    ),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface CapabilityOperationReference {
  readonly lifecycle?: string;
  readonly permission: { readonly targetId: string };
  readonly effect: {
    readonly kind: string;
    readonly capability?: { readonly targetId: string };
  };
}

/**
 * The engine grants owed to a role that holds `held`: for every active
 * released operation whose effect is a registered capability and whose
 * declared permission the role holds, that capability's `engineGrants`, once
 * per permission. Keyed by capability and declared permission only, so it
 * names no module, entity or operation.
 */
export function capabilityEngineGrants(
  operations: readonly CapabilityOperationReference[],
  held: readonly CurrentPolicyPermissionBinding[],
  factories: readonly PostgresCapabilityOperationExecutorFactory[],
  reads?: {
    readonly queries: readonly {
      readonly lifecycle?: string;
      readonly permission: { readonly targetId: string };
      readonly readModel?:
        | {
            readonly capability: { readonly targetId: string };
            readonly binding: string;
          }
        | undefined;
    }[];
    readonly registrations: readonly {
      readonly capabilityId: string;
      readonly binding: string;
      readonly engineGrants: readonly CurrentPolicyPermissionBinding[];
    }[];
  },
): CurrentPolicyPermissionBinding[] {
  const heldIds = new Set(held.map((binding) => binding.permissionId));
  const owed = new Map<string, CurrentPolicyPermissionBinding>();
  const add = (
    grants: readonly CurrentPolicyPermissionBinding[] | undefined,
  ) => {
    for (const grant of grants ?? [])
      if (!heldIds.has(grant.permissionId)) owed.set(grant.permissionId, grant);
  };
  const actions = new Map(
    factories.map((factory) => [factory.capabilityId, factory.engineGrants]),
  );
  for (const op of operations) {
    if (
      op.lifecycle !== 'retired' &&
      heldIds.has(op.permission.targetId) &&
      op.effect.kind === 'registeredCapabilityEffect'
    ) {
      add(actions.get(op.effect.capability?.targetId ?? ''));
    }
  }
  // Read bindings may reach only the registered reader's grants. A query that
  // merely names a command capability cannot inherit its writer permissions.
  for (const query of reads?.queries ?? []) {
    if (
      query.lifecycle === 'retired' ||
      !heldIds.has(query.permission.targetId) ||
      !query.readModel
    )
      continue;
    const grant = reads?.registrations.find(
      (r) =>
        r.capabilityId === query.readModel?.capability.targetId &&
        r.binding === query.readModel.binding,
    );
    add(grant?.engineGrants);
  }
  return [...owed.values()];
}
