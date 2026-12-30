import { namesField } from '../../canonical-model/src/item-costs.js';
import { ROLE_READS_POLICY_INPUT_KIND, companyRoleKey, } from '../../canonical-model/src/role-reads.js';
import { authorizeCurrentPolicy, } from './request-runtime-view.js';
import { followed, markUpsOf, workedOut } from './agreed-prices.js';
import { pinnedRecordReadQuery } from './record-read-state.js';
import { QUERY_POLICY_INPUT_VERSION } from './semantic-query-gateway.js';
const NO_COMPANY = Object.freeze([]);
/** The entries of the release; none in an application without them. */
export function roleReadsOfView(view) {
    const payload = view.projections.query.payload;
    const entries = payload?.roleReads ?? [];
    return entries.length && view.formerStarts
        ? withFormerStarts(view, view.formerStarts, entries)
        : entries;
}
const extended = new WeakMap();
/**
 * A value that started from a hidden field under a rule of an older release
 * is still stored, with its evidence. The release no longer says so; what it
 * tells is hidden from the role all the same.
 */
function withFormerStarts(view, starts, entries) {
    const before = extended.get(starts);
    if (before)
        return before;
    const all = new Map(entries.map((one) => [`${one.roleKey} ${one.entityId}`, one]));
    for (const roleKey of new Set(entries.map((one) => one.roleKey))) {
        const mine = entries.filter((one) => one.roleKey === roleKey);
        const known = new Set(mine.flatMap(({ hiddenFieldIds }) => hiddenFieldIds));
        if (known.size === 0)
            continue;
        const hidden = new Set(known);
        followed(hidden, workedOut(view, new Set(mine.flatMap(({ shownFieldIds = [] }) => shownFieldIds))));
        const more = [...hidden].filter((id) => !known.has(id));
        // What is added up from them elsewhere is judged by the type they are on.
        for (const entityId of new Set(more.length ? starts.map((one) => one.entityId) : [])) {
            const key = `${roleKey} ${entityId}`;
            const entry = all.get(key) ?? {
                roleKey,
                entityId,
                hiddenFieldIds: [],
                own: null,
            };
            all.set(key, {
                ...entry,
                hiddenFieldIds: [...entry.hiddenFieldIds, ...more],
            });
        }
    }
    const found = Object.freeze([...all.values()]);
    extended.set(starts, found);
    return found;
}
/**
 * Whether each of the person's roles that reads the type is kept from it by
 * `kept`. An answer that does not say which roles they are counts as kept:
 * too little is shown then, never too much. An AI employee, scheduled work
 * and a workflow come as several groups, and one kept group is enough.
 */
async function everyRoleKept(policy, view, entityId, companies) {
    const somewhere = await placesWhereRead(policy, view, entityId, companies);
    // Every role is asked, so that `kept` meets them all.
    return (kept) => somewhere((roles) => roles.map(kept).every(Boolean));
}
/**
 * Whether `held` is true of the roles that read the type, by the company's
 * own keys, in some company the read is about. Not known: true.
 */
async function placesWhereRead(policy, view, entityId, companies) {
    const heldRoleGroups = await rolesThatRead(policy, view, entityId);
    return heldRoleGroups
        ? (held) => somewhereHeld(heldRoleGroups, companies, held)
        : () => true;
}
/** The person's roles that read the type, in their groups; none when it is not
 * known. */
async function rolesThatRead(policy, view, entityId) {
    // READ-RIGHT-1: the query that reads a record of the type, never another one
    // of it (its bookings) that asks another right. Customize refuses a choice
    // on a type without one, so nobody loses anything by the stricter answer.
    const read = pinnedRecordReadQuery(view, entityId);
    if (!read)
        return undefined;
    const { heldRoleGroups } = await authorizeCurrentPolicy(policy, view, read.permissionId, Object.freeze({
        arguments: Object.freeze({}),
        kind: ROLE_READS_POLICY_INPUT_KIND,
        queryId: read.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
    }));
    return heldRoleGroups;
}
/**
 * MARKUP-UNSEEN-1: whether some role of the person reads this type where the
 * read is about. A table that no role of theirs reads (the mark-ups of last
 * year) tells them nothing, though no entry hides it. Not known: yes.
 */
async function mayReadType(policy, view, entityId, companies) {
    if (entityId === undefined)
        return true;
    const { queries } = view.projections.query.payload;
    // A type the release no longer reads at all is read by nobody.
    if (!namesField(queries.filter(({ lifecycle }) => lifecycle === 'active'), new Set([entityId])))
        return false;
    const groups = await rolesThatRead(policy, view, entityId);
    return (!groups ||
        groups.some((roles) => roles.some(({ legalEntityId }) => legalEntityId === null ||
            companies.length === 0 ||
            companies.some((id) => id.toLowerCase() === legalEntityId.toLowerCase()))));
}
/** The rule itself, over the roles that read the type. */
export function everyHeldRoleKept(groups, companies, kept) {
    return somewhereHeld(groups, companies, (roles) => roles.map(kept).every(Boolean));
}
function somewhereHeld(groups, companies, held) {
    return groups
        .map((roles) => {
        const heldIn = roles.map(({ legalEntityId }) => legalEntityId?.toLowerCase() ?? null);
        const asked = companies.length
            ? companies.map((id) => id.toLowerCase())
            : [...new Set(heldIn)];
        return (asked.length === 0 ||
            // Every company is looked at, so that `held` meets every role.
            asked
                .map((company) => held(roles
                .filter((_, at) => heldIn[at] === null || heldIn[at] === company)
                .map(({ roleKey }) => companyRoleKey(roleKey))))
                .includes(true));
    })
        .includes(true);
}
/** Every field some role of the release does not see. */
export function roleHiddenFieldIds(view) {
    return new Set(roleReadsOfView(view).flatMap(({ hiddenFieldIds }) => hiddenFieldIds));
}
/**
 * The fields among those `named` that are hidden from this person. A role
 * that shows the field only on the person's own records does not lift it for
 * a role that reads them all.
 */
export async function fieldsHiddenFromRoles(policy, view, named, companies = NO_COMPANY) {
    const entries = roleReadsOfView(view);
    const hidden = [];
    const asked = new Set(entries
        .filter(({ hiddenFieldIds }) => namesField(named, new Set(hiddenFieldIds)))
        .map(({ entityId }) => entityId));
    for (const entityId of asked) {
        const ofType = entries.filter((one) => one.entityId === entityId);
        const ownOf = (roleKey) => ofType.find((one) => one.roleKey === roleKey)?.own?.relationId;
        const allKept = await everyRoleKept(policy, view, entityId, companies);
        for (const fieldId of new Set(ofType.flatMap(({ hiddenFieldIds }) => hiddenFieldIds))) {
            const keepers = ofType.filter(({ hiddenFieldIds }) => hiddenFieldIds.includes(fieldId));
            if (allKept((roleKey) => keepers.some((one) => one.roleKey === roleKey) ||
                (ownOf(roleKey) !== undefined &&
                    keepers.some((one) => one.own?.relationId !== ownOf(roleKey)))))
                hidden.push(fieldId);
        }
    }
    return hidden;
}
/**
 * Whether somebody with these roles, all of which read the type, is shown a
 * price without its cost. A role that is shown it on its own records only
 * counts when all the others read no more than the same own ones.
 */
export function rolesShowPrice(ofType, fieldId, roles) {
    const own = (roleKey) => ofType.find((one) => one.roleKey === roleKey)?.own?.relationId;
    return roles.some((role) => ofType.some((one) => one.roleKey === role && one.shownFieldIds?.includes(fieldId)) &&
        (own(role) === undefined ||
            roles.every((other) => own(other) === own(role))));
}
/** The prices some role of the release is shown without their cost. */
export const tickedPrices = (view) => new Set(roleReadsOfView(view).flatMap(({ shownFieldIds = [] }) => shownFieldIds));
/**
 * The prices made of a cost that this person sees through a role the company
 * shows them to, in every company the read is about. What all their roles give
 * TOGETHER decides: with the mark-up of the price the cost could be worked
 * out, so whoever sees that, through whichever role, is not shown the price.
 */
export async function pricesShownToRoles(policy, view, companies = NO_COMPANY) {
    const entries = roleReadsOfView(view);
    const shown = new Set();
    for (const entityId of new Set(entries.filter((one) => one.shownFieldIds).map((one) => one.entityId))) {
        const ofType = entries.filter((one) => one.entityId === entityId);
        const somewhere = await placesWhereRead(policy, view, entityId, companies);
        for (const fieldId of new Set(ofType.flatMap(({ shownFieldIds = [] }) => shownFieldIds)))
            if (!somewhere((roles) => !rolesShowPrice(ofType, fieldId, roles))) {
                const markUp = markUpsOf(view, fieldId);
                const unseen = await fieldsHiddenFromRoles(policy, view, [...markUp.keys()], companies);
                const seen = [...markUp].filter(([id]) => !unseen.includes(id));
                const read = await Promise.all([...new Set(seen.map(([, type]) => type))].map((type) => mayReadType(policy, view, type, companies)));
                if (!read.includes(true))
                    shown.add(fieldId);
            }
    }
    return shown;
}
/**
 * Two roles kept to their own records by different links hold the person to
 * both: a record must name them in each. That is the stricter answer.
 */
export async function ownRecordsFor(policy, view, companies = NO_COMPANY) {
    const entries = roleReadsOfView(view).filter(({ own }) => own !== null);
    const plans = new Map();
    for (const entityId of new Set(entries.map((one) => one.entityId))) {
        const ofType = entries.filter((one) => one.entityId === entityId);
        const held = new Set();
        const allKept = await everyRoleKept(policy, view, entityId, companies);
        if (!allKept((roleKey) => {
            const kept = ofType.some((one) => one.roleKey === roleKey);
            if (kept)
                held.add(roleKey);
            return kept;
        }))
            continue;
        const links = new Map(ofType
            .filter(({ roleKey }) => held.size === 0 || held.has(roleKey))
            .map(({ own }) => [own.relationId, own]));
        plans.set(entityId, [...links.values()]);
    }
    return plans;
}
/**
 * The same as the page of each record asks it: a record of a type that all
 * companies share stands in none, so its page asks every company of the person,
 * also where it is named beside a record of one company.
 */
export async function ownRecordsAsOpened(policy, view, company) {
    if (company === null)
        return ownRecordsFor(policy, view);
    const shared = new Set(roleReadsOfView(view).flatMap(({ entityId, own }) => own && !pinnedRecordReadQuery(view, entityId)?.legalEntityScope
        ? [entityId]
        : []));
    const here = await ownRecordsFor(policy, view, [company]);
    if (!shared.size)
        return here;
    return new Map([
        ...[...here].filter(([entityId]) => !shared.has(entityId)),
        ...[...(await ownRecordsFor(policy, view))].filter(([entityId]) => shared.has(entityId)),
    ]);
}
/**
 * Whether a read of `dependent` beside `outer` would add up, or tell of,
 * records that are not the person's own. The lines of a record the person may
 * see are all theirs, so a record's own lines may be read beside it.
 */
export function readsOthersRecords(own, outer, dependent) {
    const cut = own.get(dependent);
    return (cut !== undefined &&
        !(own.has(outer) &&
            cut.every((plan) => plan.parentRelationId !== undefined) &&
            own
                .get(outer)
                .every((plan) => cut.some((one) => one.relationId === plan.relationId))));
}
/**
 * The figures that a role of the release may miss: hidden fields, and totals
 * over records of which it sees only its own. A page says of these that they
 * are not shown for the role; never a zero, never a part.
 */
export function keptFromRoles(view) {
    const entries = roleReadsOfView(view);
    const kept = new Set(roleHiddenFieldIds(view));
    const cut = new Set(entries.filter(({ own }) => own).map(({ entityId }) => entityId));
    if (cut.size === 0)
        return kept;
    const { queries } = view.projections.query.payload;
    for (const { rollups = [], derivedTotals = [] } of queries) {
        for (const { fieldId, lineEntityId, aggregandTotal } of rollups)
            if (cut.has(lineEntityId) ||
                (aggregandTotal && cut.has(aggregandTotal.lineEntityId)))
                kept.add(fieldId);
        // In evaluation order, so one made of another is met after it.
        for (const total of derivedTotals)
            if (namesField({ ...total, fieldId: null }, kept))
                kept.add(total.fieldId);
    }
    return kept;
}
/** Whether any role of the release sees only its own records of some type. */
export const hasOwnRecords = (view) => roleReadsOfView(view).some(({ own }) => own !== null);
/**
 * The type whose records a line link leads to, when some role sees only its
 * own of them; a link of another kind tells nothing of the record it names.
 */
export function ownedLinkTarget(view, relationId) {
    const entries = roleReadsOfView(view);
    const line = entries.find(({ own }) => own?.parentRelationId === relationId);
    return ((line &&
        entries.find(({ roleKey, own }) => roleKey === line.roleKey &&
            own?.relationId === line.own.relationId &&
            own.parentRelationId === undefined)?.entityId) ??
        null);
}
