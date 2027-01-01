import { namesField } from '../../canonical-model/src/item-costs.js';
import { startingValueFields } from '../../canonical-model/src/starting-value-schema.js';
import {
  ROLE_READS_POLICY_INPUT_KIND,
  companyRoleKey,
  ownRule,
  type CompiledRoleRead,
  type HeldRole,
  type OwnRecordsPlan,
} from '../../canonical-model/src/role-reads.js';
import {
  authorizeCurrentPolicy,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import { followed, markUpsOf, workedOut } from './agreed-prices.js';
import { pinnedRecordReadQuery } from './record-read-state.js';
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
  const entries = payload?.roleReads ?? [];
  const { formerStarts, formerCopies, formerUnread } = view;
  const key = formerUnread ?? formerStarts ?? formerCopies;
  const former = [formerStarts, formerCopies, formerUnread];
  return entries.length && key
    ? withFormer(
        view,
        key,
        former.flatMap((one) => one ?? []),
        entries,
      )
    : entries;
}

const extended = new WeakMap<
  object,
  {
    readonly sources: readonly unknown[];
    readonly rows: readonly CompiledRoleRead[];
  }
>();

type Field = { readonly fieldId: string };
type FieldOwner = Field & { readonly entityId: string };

/**
 * Follow a hidden value to the record that shows each answer. A copy can
 * lead to a formula on a linked record and a total on a third record. Each
 * has its own readers. Never infer the type from the spelling of an ID.
 */
function ownersOf(
  view: RequestRuntimeView,
  former: readonly FieldOwner[],
): ReadonlyMap<string, string | null> {
  const owners = new Map<string, string | null>();
  const note = (entityId: string | undefined, fieldId: string) => {
    if (!entityId || !fieldId) return;
    const before = owners.get(fieldId);
    owners.set(
      fieldId,
      before === undefined || before === entityId ? entityId : null,
    );
  };
  for (const field of former) note(field.entityId, field.fieldId);
  for (const start of view.formerStarts ?? [])
    for (const id of startingValueFields(start)) note(start.entityId, id);
  const { query, operation, formulaRule } = view.projections;
  const { queries = [] } = query.payload as {
    readonly queries?: readonly {
      readonly sourceEntityId: string;
      readonly selections?: readonly Field[];
      readonly rollups?: readonly Field[];
      readonly derivedTotals?: readonly Field[];
    }[];
  };
  for (const q of queries) {
    for (const field of q.selections ?? [])
      note(q.sourceEntityId, field.fieldId);
    for (const field of q.rollups ?? []) note(q.sourceEntityId, field.fieldId);
    for (const field of q.derivedTotals ?? [])
      note(q.sourceEntityId, field.fieldId);
  }
  const { operations = [] } = operation.payload as {
    readonly operations?: readonly {
      readonly effect?: { readonly entity?: { readonly targetId?: string } };
      readonly inputContract?: {
        readonly fields?: readonly Field[];
        readonly derivedFields?: readonly Field[];
        readonly resolvedValues?: readonly Parameters<
          typeof startingValueFields
        >[0][];
      };
    }[];
  };
  for (const op of operations) {
    const entityId = op.effect?.entity?.targetId;
    for (const field of op.inputContract?.fields ?? [])
      note(entityId, field.fieldId);
    for (const field of op.inputContract?.derivedFields ?? [])
      note(entityId, field.fieldId);
    for (const rule of op.inputContract?.resolvedValues ?? [])
      for (const id of startingValueFields(rule)) note(entityId, id);
  }
  const display = formulaRule?.payload as
    | {
        readonly calculatedFields?: readonly {
          readonly declaration: FieldOwner;
        }[];
      }
    | undefined;
  for (const { declaration } of display?.calculatedFields ?? [])
    note(declaration.entityId, declaration.fieldId);
  return owners;
}

/**
 * A value that started from a hidden field under a rule of an older release
 * is still stored, with its evidence, and so is what a step or a button of one
 * copied from it. The release no longer says so; what it tells is hidden from
 * the role all the same.
 */
function withFormer(
  view: RequestRuntimeView,
  key: object,
  former: readonly FieldOwner[],
  entries: readonly CompiledRoleRead[],
): readonly CompiledRoleRead[] {
  // A rollback or a second release can share some earlier rows. The
  // projection deciding who reads each answer has to match as well.
  const sources = [
    view.projections.query.payload,
    view.projections.operation.payload,
    view.projections.surface.payload,
    view.projections.formulaRule?.payload,
    view.formerStarts,
    view.formerCopies,
    view.formerUnread,
  ];
  const before = extended.get(key);
  if (before && before.sources.every((part, index) => part === sources[index]))
    return before.rows;
  const all = new Map<string, CompiledRoleRead>(
    entries.map((one) => [`${one.roleKey} ${one.entityId}`, one]),
  );
  let owners: ReturnType<typeof ownersOf> | undefined;
  for (const roleKey of new Set(entries.map((one) => one.roleKey))) {
    const mine = entries.filter((one) => one.roleKey === roleKey);
    const known = new Set(mine.flatMap(({ hiddenFieldIds }) => hiddenFieldIds));
    if (known.size === 0) continue;
    const hidden = new Set([
      ...known,
      ...(view.formerUnread ?? []).map(({ fieldId }) => fieldId),
    ]);
    followed(
      hidden,
      workedOut(
        view,
        new Set(mine.flatMap(({ shownFieldIds = [] }) => shownFieldIds)),
      ),
    );
    const added = new Map<string, string[]>();
    for (const fieldId of hidden) {
      if (known.has(fieldId)) continue;
      owners ??= ownersOf(view, former);
      const owner = owners.get(fieldId);
      if (!owner)
        throw new Error(
          'The record type of a protected field could not be verified.',
        );
      const ids = added.get(owner) ?? [];
      ids.push(fieldId);
      added.set(owner, ids);
    }
    for (const [entityId, more] of added) {
      const at = `${roleKey} ${entityId}`;
      const entry = all.get(at) ?? {
        roleKey,
        entityId,
        hiddenFieldIds: [],
        own: null,
      };
      all.set(at, {
        ...entry,
        hiddenFieldIds: [...entry.hiddenFieldIds, ...more],
      });
    }
  }
  const found = Object.freeze([...all.values()]);
  extended.set(key, { sources, rows: found });
  return found;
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
  const somewhere = await placesWhereRead(policy, view, entityId, companies);
  // Every role is asked, so that `kept` meets them all.
  return (kept) => somewhere((roles) => roles.map(kept).every(Boolean));
}

/**
 * Whether `held` is true of the roles that read the type, by the company's
 * own keys, in some company the read is about. Not known: true.
 */
async function placesWhereRead(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  entityId: string,
  companies: AskedCompanies,
): Promise<(held: (roleKeys: readonly string[]) => boolean) => boolean> {
  const heldRoleGroups = await rolesThatRead(policy, view, entityId);
  return heldRoleGroups
    ? (held) => somewhereHeld(heldRoleGroups, companies, held)
    : () => true;
}

/** The person's roles that read the type, in their groups; none when it is not
 * known. */
async function rolesThatRead(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  entityId: string,
): Promise<readonly (readonly HeldRole[])[] | undefined> {
  // READ-RIGHT-1: the query that reads a record of the type, never another one
  // of it (its bookings) that asks another right. Customize refuses a choice
  // on a type without one, so nobody loses anything by the stricter answer.
  const read = pinnedRecordReadQuery(view, entityId);
  if (!read) return undefined;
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
  return heldRoleGroups;
}

/**
 * MARKUP-UNSEEN-1: whether some role of the person reads this type where the
 * read is about. A table that no role of theirs reads (the mark-ups of last
 * year) tells them nothing, though no entry hides it. Not known: yes.
 */
export async function mayReadType(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  entityId: string | undefined,
  companies: AskedCompanies,
): Promise<boolean> {
  if (entityId === undefined) return true;
  const { queries } = view.projections.query.payload as {
    readonly queries: readonly { readonly lifecycle?: string }[];
  };
  // A type the release no longer reads at all is read by nobody.
  if (
    !namesField(
      queries.filter(({ lifecycle }) => lifecycle === 'active'),
      new Set([entityId]),
    )
  )
    return false;
  const groups = await rolesThatRead(policy, view, entityId);
  return (
    !groups ||
    groups.some((roles) =>
      roles.some(
        ({ legalEntityId }) =>
          legalEntityId === null ||
          companies.length === 0 ||
          companies.some(
            (id) => id.toLowerCase() === legalEntityId.toLowerCase(),
          ),
      ),
    )
  );
}

/** The rule itself, over the roles that read the type. */
export function everyHeldRoleKept(
  groups: readonly (readonly HeldRole[])[],
  companies: AskedCompanies,
  kept: (roleKey: string) => boolean,
): boolean {
  return somewhereHeld(groups, companies, (roles) =>
    roles.map(kept).every(Boolean),
  );
}

function somewhereHeld(
  groups: readonly (readonly HeldRole[])[],
  companies: AskedCompanies,
  held: (roleKeys: readonly string[]) => boolean,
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
        // Every company is looked at, so that `held` meets every role.
        asked
          .map((company) =>
            held(
              roles
                .filter(
                  (_, at) => heldIn[at] === null || heldIn[at] === company,
                )
                .map(({ roleKey }) => companyRoleKey(roleKey)),
            ),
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
    const ownOf = (roleKey: string) => ruleOf(ofType, roleKey);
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
              keepers.some((one) => ownOf(one.roleKey) !== ownOf(roleKey))),
        )
      )
        hidden.push(fieldId);
    }
  }
  return hidden;
}

/**
 * Which records of a type are own to one role; undefined: it reads them all.
 * RECORD-TREE-6: two roles are compared by the whole rule, never by the link
 * alone: with one link, one of them may pass down a tree.
 */
const ruleOf = (
  ofType: readonly CompiledRoleRead[],
  roleKey: string,
): string | undefined => {
  const own = ofType.find((one) => one.roleKey === roleKey)?.own;
  return own ? ownRule(own) : undefined;
};

/**
 * Whether somebody with these roles, all of which read the type, is shown a
 * price without its cost. A role that is shown it on its own records only
 * counts when all the others read no more than the same own ones.
 */
export function rolesShowPrice(
  ofType: readonly CompiledRoleRead[],
  fieldId: string,
  roles: readonly string[],
): boolean {
  const own = (roleKey: string) => ruleOf(ofType, roleKey);
  return roles.some(
    (role) =>
      ofType.some(
        (one) => one.roleKey === role && one.shownFieldIds?.includes(fieldId),
      ) &&
      (own(role) === undefined ||
        roles.every((other) => own(other) === own(role))),
  );
}

/** The prices some role of the release is shown without their cost. */
export const tickedPrices = (view: RequestRuntimeView): ReadonlySet<string> =>
  new Set(
    roleReadsOfView(view).flatMap(({ shownFieldIds = [] }) => shownFieldIds),
  );

/**
 * The prices made of a cost that this person sees through a role the company
 * shows them to, in every company the read is about. What all their roles give
 * TOGETHER decides: with the mark-up of the price the cost could be worked
 * out, so whoever sees that, through whichever role, is not shown the price.
 */
export async function pricesShownToRoles(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  companies: AskedCompanies = NO_COMPANY,
): Promise<ReadonlySet<string>> {
  const entries = roleReadsOfView(view);
  const shown = new Set<string>();
  for (const entityId of new Set(
    entries.filter((one) => one.shownFieldIds).map((one) => one.entityId),
  )) {
    const ofType = entries.filter((one) => one.entityId === entityId);
    const somewhere = await placesWhereRead(policy, view, entityId, companies);
    for (const fieldId of new Set(
      ofType.flatMap(({ shownFieldIds = [] }) => shownFieldIds),
    ))
      if (!somewhere((roles) => !rolesShowPrice(ofType, fieldId, roles))) {
        const markUp = markUpsOf(view, fieldId);
        const unseen = await fieldsHiddenFromRoles(
          policy,
          view,
          [...markUp.keys()],
          companies,
        );
        const seen = [...markUp].filter(([id]) => !unseen.includes(id));
        const read = await Promise.all(
          [...new Set(seen.map(([, type]) => type))].map((type) =>
            mayReadType(policy, view, type, companies),
          ),
        );
        if (!read.includes(true)) shown.add(fieldId);
      }
  }
  return shown;
}

/** The types of which this person reads only their own records, with how. */
export type OwnRecords = ReadonlyMap<string, readonly OwnRecordsPlan[]>;

/**
 * Two roles kept to their own records by different rules hold the person to
 * both: a record must be theirs by each. That is the stricter answer.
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
    const rules = new Map(
      ofType
        .filter(({ roleKey }) => held.size === 0 || held.has(roleKey))
        .map(({ own }) => [ownRule(own!), own!] as const),
    );
    plans.set(entityId, [...rules.values()]);
  }
  return plans;
}

/**
 * The same as the page of each record asks it: a record of a type that all
 * companies share stands in none, so its page asks every company of the person,
 * also where it is named beside a record of one company.
 */
export async function ownRecordsAsOpened(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  company: string | null,
): Promise<OwnRecords> {
  if (company === null) return ownRecordsFor(policy, view);
  const shared = new Set(
    roleReadsOfView(view).flatMap(({ entityId, own }) =>
      own && !pinnedRecordReadQuery(view, entityId)?.legalEntityScope
        ? [entityId]
        : [],
    ),
  );
  const here = await ownRecordsFor(policy, view, [company]);
  if (!shared.size) return here;
  return new Map([
    ...[...here].filter(([entityId]) => !shared.has(entityId)),
    ...[...(await ownRecordsFor(policy, view))].filter(([entityId]) =>
      shared.has(entityId),
    ),
  ]);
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
        .every((plan) => cut.some((one) => ownRule(one) === ownRule(plan)))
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
          own?.parentRelationId === undefined &&
          own !== null &&
          ownRule(own) === ownRule(line.own!),
      )?.entityId) ??
    null
  );
}
