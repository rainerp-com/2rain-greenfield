import { sharedRecordFieldIds, sharedRecordRelationIds, } from '../../canonical-model/src/role-choices.js';
import { fieldsWithheldFrom } from './agreed-prices.js';
import { ownRecordsFor } from './role-reads.js';
import { authorizeCurrentPolicy, legalEntityIdsFromIssuedReadScope, } from './request-runtime-view.js';
import { registeredQueryFromPinnedView, } from './semantic-query-gateway.js';
/** One request's questions; the same list is asked once. */
export function restsAsker({ gateway, policy, mayDo }, view, company) {
    const lists = new Map();
    const ownOf = (queryId) => {
        const known = lists.get(queryId);
        if (known)
            return known;
        const asked = (async () => {
            const list = registeredQueryFromPinnedView(view, queryId);
            // BOOKS-REPORT-1: a list that every company shares, or one whose figures
            // an engine works out, has no rows of one person to be kept to: it is
            // asked whole, as whoever opens it is.
            if (list && (list.readModel || !list.legalEntityScope))
                return (await gateway.previewEligibility(view, queryId, list.legalEntityScope ? company : null)) === 'eligible' &&
                    !(await gateway.previewOwnRecordsOnly(view, queryId, [
                        company,
                    ]))
                    ? []
                    : null;
            // Asked first without recording a denial.
            if ((await gateway.previewEligibility(view, queryId, company)) !==
                'eligible')
                return null;
            const entityId = list?.sourceEntityId;
            if (entityId === undefined)
                return null;
            const allowed = await gateway.authorizeOwnOrWholeType(view, { queryId, entityId }, company);
            return allowed &&
                allowed.scope.policyVersion === view.entryPolicyVersion &&
                legalEntityIdsFromIssuedReadScope(allowed.scope, view)[0] === company
                ? allowed.own
                : null;
        })();
        lists.set(queryId, asked);
        return asked;
    };
    /** What the person may have of it, or null when it is kept from them. */
    return async (rests) => {
        const own = new Map();
        for (const queryId of rests.queryIds) {
            const plans = await ownOf(queryId);
            if (!plans || (rests.wholeQueryIds?.includes(queryId) && plans.length))
                return null;
            own.set(queryId, plans);
        }
        if (rests.operationIds?.length &&
            !(await mayDo?.(view, rests.operationIds, company)))
            return null;
        for (const queryId of rests.readQueryIds ?? [])
            if ((await gateway.previewEligibility(view, queryId, company)) !==
                'eligible')
                return null;
        // TICK-ACT-1: a type every company shares has no list in a company, so it
        // stands here; who is kept to their own of it is kept to them all the same.
        if (rests.readQueryIds?.length) {
            const kept = await ownRecordsFor(policy, view, [company]);
            for (const queryId of rests.readQueryIds) {
                const entityId = registeredQueryFromPinnedView(view, queryId)?.sourceEntityId;
                const plans = entityId === undefined ? undefined : kept.get(entityId);
                if (plans?.length)
                    own.set(queryId, plans);
            }
        }
        for (const { queryId, fieldIds } of rests.names ?? [])
            if ((await gateway.previewEligibility(view, queryId, registeredQueryFromPinnedView(view, queryId)
                ?.legalEntityScope
                ? company
                : null, 'label', fieldIds)) !== 'eligible')
                return null;
        for (const permissionId of rests.permissionIds ?? [])
            if ((await authorizeCurrentPolicy(policy, view, permissionId, {
                legalEntityId: company,
            })).decision !== 'ALLOW')
                return null;
        // Where a link leads that the company added to a customer or an item is as
        // much a thing of that record as a field it added: a tick does not tell it.
        for (const { queryId, relationId } of rests.links ?? []) {
            const type = registeredQueryFromPinnedView(view, queryId)?.sourceEntityId;
            if (type === undefined ||
                (!sharedRecordRelationIds(type).has(relationId) &&
                    (await gateway.previewSharedRecord(view, queryId)) !== null))
                return null;
        }
        const names = rests.nameFieldIds ?? [];
        const asked = [...rests.fieldIds, ...names];
        const hidden = asked.length
            ? new Set(await fieldsWithheldFrom(policy, view, asked, undefined, [company]))
            : new Set();
        // BATCH-283: a role that opens a customer or an item by a tick alone is
        // shown some of its fields; what the company added, such as an address, is
        // kept from it on the record's page, and so from a list over an engine too.
        if (asked.length)
            for (const queryId of [
                ...rests.queryIds,
                ...(rests.readQueryIds ?? []),
            ]) {
                const type = registeredQueryFromPinnedView(view, queryId)?.sourceEntityId;
                if (type === undefined || sharedRecordFieldIds(type).size === 0)
                    continue;
                for (const fieldId of await gateway.previewWithheldFields(view, queryId, [company]))
                    hidden.add(fieldId);
            }
        if (rests.fieldIds.some((fieldId) => hidden.has(fieldId)))
            return null;
        return {
            own,
            hidden: new Set(names.filter((fieldId) => hidden.has(fieldId))),
        };
    };
}
