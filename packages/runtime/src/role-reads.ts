import { namesField } from '../../canonical-model/src/item-costs.js';
import type {
  CompiledRoleRead,
  OwnRecordsPlan,
} from '../../canonical-model/src/role-reads.js';
import {
  ROLE_READS_POLICY_INPUT_KIND,
  companyRoleKey,
} from '../../canonical-model/src/role-reads.js';
import {
  authorizeCurrentPolicy,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  QUERY_POLICY_INPUT_VERSION,
} from './semantic-query-gateway.js';

/**
 * READ-SCOPE-1: what the company keeps from the roles this person holds. The
 * release says which role is kept from what; the policy says, live, which
 * roles the person has. Somebody with two roles is held to both entries, in
 * every company: a restriction is never lifted by another role.
 */

/** The entries of the release; none in an application without them. */
export function roleReadsOfView(
  view: RequestRuntimeView,
): readonly CompiledRoleRead[] {
  const payload = view.projections.query.payload as {
    readonly roleReads?: readonly CompiledRoleRead[];
  } | null;
  return payload?.roleReads ?? [];
}

/**
 * The entries that hold for this person. An answer that does not say which
 * roles they have (a workflow's, or one of an older kind) counts as all of
 * them: too little is shown then, never too much.
 */
export async function roleReadsFor(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  entries: readonly CompiledRoleRead[] = roleReadsOfView(view),
): Promise<readonly CompiledRoleRead[]> {
  if (entries.length === 0) return entries;
  const { heldRoleKeys } = await authorizeCurrentPolicy(
    policy,
    view,
    QUERY_BOUNDARY_PERMISSION_ID,
    Object.freeze({
      arguments: Object.freeze({}),
      kind: ROLE_READS_POLICY_INPUT_KIND,
      queryId: 'northstar.runtime:query.held-roles',
      requestId: view.requestId,
      schemaVersion: QUERY_POLICY_INPUT_VERSION,
    }),
  );
  if (heldRoleKeys === undefined) return entries;
  const held = new Set(heldRoleKeys.map(companyRoleKey));
  return entries.filter(({ roleKey }) => held.has(roleKey));
}

/** Every field some role of the release does not see. */
export function roleHiddenFieldIds(
  view: RequestRuntimeView,
): ReadonlySet<string> {
  return new Set(
    roleReadsOfView(view).flatMap(({ hiddenFieldIds }) => hiddenFieldIds),
  );
}

/** The hidden fields of this person, asked only when `named` names one. */
export async function fieldsHiddenFromRoles(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  named: unknown,
): Promise<readonly string[]> {
  const asked = roleReadsOfView(view).filter(({ hiddenFieldIds }) =>
    namesField(named, new Set(hiddenFieldIds)),
  );
  return (await roleReadsFor(policy, view, asked)).flatMap(
    ({ hiddenFieldIds }) => hiddenFieldIds,
  );
}

/** The types of which this person reads only their own records, with how. */
export type OwnRecords = ReadonlyMap<string, readonly OwnRecordsPlan[]>;

export async function ownRecordsFor(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
): Promise<OwnRecords> {
  const plans = new Map<string, OwnRecordsPlan[]>();
  const add = (plan: OwnRecordsPlan) => {
    const known = plans.get(plan.entityId) ?? [];
    if (!known.some((one) => one.relationId === plan.relationId))
      plans.set(plan.entityId, [...known, Object.freeze(plan)]);
  };
  const asked = roleReadsOfView(view).filter(({ own }) => own !== null);
  for (const { own } of await roleReadsFor(policy, view, asked)) {
    const { entityId, relationId, lines } = own!;
    add({ kind: 'ownRecordsPlan', entityId, relationId });
    for (const line of lines)
      add({
        kind: 'ownRecordsPlan',
        entityId: line.entityId,
        relationId,
        parentRelationId: line.parentRelationId,
      });
  }
  return plans;
}

/**
 * Whether a read of `dependent` beside `outer` would add up, or tell of,
 * records that are not the person's own. The lines of a record the person may
 * see are all theirs, so a record's own lines may be read beside it.
 */
export function readsOthersRecords(
  own: OwnRecords,
  outer: string,
  dependent: string,
): boolean {
  const cut = own.get(dependent);
  return (
    cut !== undefined &&
    !(
      own.has(outer) &&
      cut.every((plan) => plan.parentRelationId !== undefined) &&
      own
        .get(outer)!
        .every((plan) => cut.some((one) => one.relationId === plan.relationId))
    )
  );
}

/** Whether any role of the release sees only its own records of some type. */
export const hasOwnRecords = (view: RequestRuntimeView): boolean =>
  roleReadsOfView(view).some(({ own }) => own !== null);

/** The restricted type a link leads to, when it is such a record's own line
 * link; a link of another kind tells nothing of the record it names. */
export function ownedLinkTarget(
  view: RequestRuntimeView,
  relationId: string,
): string | null {
  for (const { own } of roleReadsOfView(view))
    if (
      own?.lines.some(({ parentRelationId }) => parentRelationId === relationId)
    )
      return own.entityId;
  return null;
}
