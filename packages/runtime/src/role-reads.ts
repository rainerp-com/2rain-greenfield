import { namesField } from '../../canonical-model/src/item-costs.js';
import {
  ROLE_READS_POLICY_INPUT_KIND,
  companyRoleKey,
  type CompiledRoleRead,
  type HeldRole,
  type OwnRecordsPlan,
} from '../../canonical-model/src/role-reads.js';
import {
  authorizeCurrentPolicy,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import { QUERY_POLICY_INPUT_VERSION } from './semantic-query-gateway.js';

/**
 * READ-SCOPE-1: what the company keeps from the roles this person holds. The
 * release says which role is kept from what; the policy says, live, which
 * roles let the person read the type, and in which company.
 *
 * Rights add up, as everywhere else: another role that lets the person read
 * the same type without the restriction lifts it. A role that does not read
 * the type lifts nothing. It is judged in the company the read is about; a
 * read that names none gets the stricter answer of every company they have.
 */

/** The companies a read is about; empty when it names none. */
export type AskedCompanies = readonly string[];
const NO_COMPANY: AskedCompanies = Object.freeze([]);

/** The entries of the release; none in an application without them. */
export function roleReadsOfView(
  view: RequestRuntimeView,
): readonly CompiledRoleRead[] {
  const payload = view.projections.query.payload as {
    readonly roleReads?: readonly CompiledRoleRead[];
  } | null;
  return payload?.roleReads ?? [];
}

/** The type's own read, whose permission a person must hold to see it. */
function readOf(view: RequestRuntimeView, entityId: string) {
  const { queries } = view.projections.query.payload as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly queryType: string;
      readonly lifecycle: string;
      readonly permissionId: string;
      readonly sourceEntityId: string;
      readonly readModel?: unknown;
    }[];
  };
  return queries.find(
    (query) =>
      query.queryType === 'get' &&
      query.lifecycle === 'active' &&
      query.sourceEntityId === entityId &&
      query.readModel === undefined,
  );
}

/**
 * Whether each of the person's roles that reads the type is kept from it by
 * `kept`. An answer that does not say which roles they are counts as kept:
 * too little is shown then, never too much. An AI employee, scheduled work
 * and a workflow come as several groups, and one kept group is enough.
 */
async function everyRoleKept(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  entityId: string,
  companies: AskedCompanies,
): Promise<(kept: (roleKey: string) => boolean) => boolean> {
  const read = readOf(view, entityId);
  if (!read) return () => true;
  const { heldRoleGroups } = await authorizeCurrentPolicy(
    policy,
    view,
    read.permissionId,
    Object.freeze({
      arguments: Object.freeze({}),
      kind: ROLE_READS_POLICY_INPUT_KIND,
      queryId: read.queryId,
      requestId: view.requestId,
      schemaVersion: QUERY_POLICY_INPUT_VERSION,
    }),
  );
  return heldRoleGroups
    ? (kept) => everyHeldRoleKept(heldRoleGroups, companies, kept)
    : () => true;
}

/** The rule itself, over the roles that read the type. */
export function everyHeldRoleKept(
  groups: readonly (readonly HeldRole[])[],
  companies: AskedCompanies,
  kept: (roleKey: string) => boolean,
): boolean {
  return groups
    .map((roles) => {
      const heldIn = roles.map(
        ({ legalEntityId }) => legalEntityId?.toLowerCase() ?? null,
      );
      const asked: readonly (string | null)[] = companies.length
        ? companies.map((id) => id.toLowerCase())
        : [...new Set(heldIn)];
      return (
        asked.length === 0 ||
        // Every company is looked at, so that `kept` meets every role.
        asked
          .map((company) =>
            roles
              .filter((_, at) => heldIn[at] === null || heldIn[at] === company)
              .map(({ roleKey }) => kept(companyRoleKey(roleKey)))
              .every(Boolean),
          )
          .includes(true)
      );
    })
    .includes(true);
}

/** Every field some role of the release does not see. */
export function roleHiddenFieldIds(
  view: RequestRuntimeView,
): ReadonlySet<string> {
  return new Set(
    roleReadsOfView(view).flatMap(({ hiddenFieldIds }) => hiddenFieldIds),
  );
}

/**
 * The fields among those `named` that are hidden from this person. A role
 * that shows the field only on the person's own records does not lift it for
 * a role that reads them all.
 */
export async function fieldsHiddenFromRoles(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  named: unknown,
  companies: AskedCompanies = NO_COMPANY,
): Promise<readonly string[]> {
  const entries = roleReadsOfView(view);
  const hidden: string[] = [];
  const asked = new Set(
    entries
      .filter(({ hiddenFieldIds }) =>
        namesField(named, new Set(hiddenFieldIds)),
      )
      .map(({ entityId }) => entityId),
  );
  for (const entityId of asked) {
    const ofType = entries.filter((one) => one.entityId === entityId);
    const ownOf = (roleKey: string) =>
      ofType.find((one) => one.roleKey === roleKey)?.own?.relationId;
    const allKept = await everyRoleKept(policy, view, entityId, companies);
    for (const fieldId of new Set(
      ofType.flatMap(({ hiddenFieldIds }) => hiddenFieldIds),
    )) {
      const keepers = ofType.filter(({ hiddenFieldIds }) =>
        hiddenFieldIds.includes(fieldId),
      );
      if (
        allKept(
          (roleKey) =>
            keepers.some((one) => one.roleKey === roleKey) ||
            (ownOf(roleKey) !== undefined &&
              keepers.some((one) => one.own?.relationId !== ownOf(roleKey))),
        )
      )
        hidden.push(fieldId);
    }
  }
  return hidden;
}

/** The types of which this person reads only their own records, with how. */
export type OwnRecords = ReadonlyMap<string, readonly OwnRecordsPlan[]>;

/**
 * Two roles kept to their own records by different links hold the person to
 * both: a record must name them in each. That is the stricter answer.
 */
export async function ownRecordsFor(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  companies: AskedCompanies = NO_COMPANY,
): Promise<OwnRecords> {
  const entries = roleReadsOfView(view).filter(({ own }) => own !== null);
  const plans = new Map<string, readonly OwnRecordsPlan[]>();
  for (const entityId of new Set(entries.map((one) => one.entityId))) {
    const ofType = entries.filter((one) => one.entityId === entityId);
    const held = new Set<string>();
    const allKept = await everyRoleKept(policy, view, entityId, companies);
    if (
      !allKept((roleKey) => {
        const kept = ofType.some((one) => one.roleKey === roleKey);
        if (kept) held.add(roleKey);
        return kept;
      })
    )
      continue;
    const links = new Map(
      ofType
        .filter(({ roleKey }) => held.size === 0 || held.has(roleKey))
        .map(({ own }) => [own!.relationId, own!] as const),
    );
    plans.set(entityId, [...links.values()]);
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

/**
 * The figures that a role of the release may miss: hidden fields, and totals
 * over records of which it sees only its own. A page says of these that they
 * are not shown for the role; never a zero, never a part.
 */
export function keptFromRoles(view: RequestRuntimeView): ReadonlySet<string> {
  const entries = roleReadsOfView(view);
  const kept = new Set(roleHiddenFieldIds(view));
  const cut = new Set(
    entries.filter(({ own }) => own).map(({ entityId }) => entityId),
  );
  if (cut.size === 0) return kept;
  const { queries } = view.projections.query.payload as {
    readonly queries: readonly {
      readonly rollups?: readonly {
        readonly fieldId: string;
        readonly lineEntityId: string;
        readonly aggregandTotal?: { readonly lineEntityId: string };
      }[];
      readonly derivedTotals?: readonly { readonly fieldId: string }[];
    }[];
  };
  for (const { rollups = [], derivedTotals = [] } of queries) {
    for (const { fieldId, lineEntityId, aggregandTotal } of rollups)
      if (
        cut.has(lineEntityId) ||
        (aggregandTotal && cut.has(aggregandTotal.lineEntityId))
      )
        kept.add(fieldId);
    // In evaluation order, so one made of another is met after it.
    for (const total of derivedTotals)
      if (namesField({ ...total, fieldId: null }, kept))
        kept.add(total.fieldId);
  }
  return kept;
}

/** Whether any role of the release sees only its own records of some type. */
export const hasOwnRecords = (view: RequestRuntimeView): boolean =>
  roleReadsOfView(view).some(({ own }) => own !== null);

/**
 * The type whose records a line link leads to, when some role sees only its
 * own of them; a link of another kind tells nothing of the record it names.
 */
export function ownedLinkTarget(
  view: RequestRuntimeView,
  relationId: string,
): string | null {
  const entries = roleReadsOfView(view);
  const line = entries.find(({ own }) => own?.parentRelationId === relationId);
  return (
    (line &&
      entries.find(
        ({ roleKey, own }) =>
          roleKey === line.roleKey &&
          own?.relationId === line.own!.relationId &&
          own.parentRelationId === undefined,
      )?.entityId) ??
    null
  );
}
