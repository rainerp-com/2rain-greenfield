import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import { requireSharedListResult, SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { MAXIMUM_RELATION_TARGETS, registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import { billedTo, money, } from './record-invoiced-read.js';
/**
 * More linked records of one type are said to be too many, never cut off; and
 * the bookings of more records than this are said not to be known.
 */
export const MAXIMUM_LINKED_RECORDS = 50;
const unavailable = () => {
    throw new Error('LINKED_FIGURES_UNAVAILABLE');
};
const listOf = (entityId) => `${entityId.replace(':entity.', ':query.')}_list`;
/**
 * The links people make between records, read from the release, and the type
 * each line table belongs to.
 */
function linksOf(view) {
    const operations = view.projections.operation.payload.operations ?? [];
    const surfaces = view.projections.surface.payload.surfaces ?? [];
    // A record's own lines are the record.
    const own = new Set(surfaces.flatMap(({ composition }) => (composition?.children ?? []).flatMap(({ parent }) => parent?.ownership === 'parentScopedChild' && parent.relationId
        ? [parent.relationId]
        : [])));
    const costs = new Set();
    const posting = (value, cost = false) => {
        if (typeof value === 'string') {
            if (cost)
                costs.add(value);
        }
        else if (typeof value === 'object' && value !== null)
            for (const [key, part] of Object.entries(value))
                posting(part, cost || key.startsWith('costObject'));
    };
    posting(operations);
    const links = new Map();
    const headerOf = new Map();
    for (const { effect, inputContract } of operations) {
        const from = effect?.entity?.targetId;
        if (effect?.kind !== 'createRecordEffect' || !from)
            continue;
        for (const relation of inputContract?.relationInputs ?? [])
            if (relation.targetEntityId && own.has(relation.relationId))
                headerOf.set(from, relation.targetEntityId);
            else if (relation.targetEntityId)
                links.set(relation.relationId, {
                    from,
                    to: relation.targetEntityId,
                    relationId: relation.relationId,
                    posts: costs.has(relation.relationId) ||
                        // A stock slip or its return.
                        relation.archiveBehavior === 'retainReference',
                });
    }
    return { links: [...links.values()], headerOf };
}
function bookingSlots(view) {
    const slots = new Map();
    for (const { booking } of view.projections.operation.payload.operations ?? [])
        if (booking?.slotId && booking.ownerEntity && booking.resourceEntity)
            slots.set(booking.slotId, {
                slotId: booking.slotId,
                owner: booking.ownerEntity,
                resource: booking.resourceEntity,
                member: booking.memberEntity ?? slots.get(booking.slotId)?.member,
            });
    return [...slots.values()];
}
const books = (slot, entityId) => slot.resource === entityId || slot.member === entityId;
/**
 * The other cost-collecting types whose records can link to this type, and
 * every type that belongs here in some way and is not counted, with why.
 */
export function linkingCostTypes(view, entityId) {
    const collecting = new Map((view.projections.query.payload.ledgerCostObjects?.types ?? []).map((type) => [type.entityId, type.read?.queryId]));
    if (collecting.size < 2 || !collecting.has(entityId))
        return { types: [], leftOut: [] };
    const { links, headerOf } = linksOf(view);
    const direct = links.filter((link) => link.to === entityId);
    const types = [...collecting].flatMap(([from, getQueryId]) => {
        const relationIds = direct
            .filter((link) => link.from === from)
            .map((link) => link.relationId)
            .sort();
        // A type that links to itself is left out: a record could count itself.
        return relationIds.length && from !== entityId
            ? [{ entityId: from, getQueryId, relationIds }]
            : [];
    });
    if (!types.length)
        return { types, leftOut: [] };
    const leftOut = new Map();
    for (const { from, posts } of direct)
        if (from === entityId)
            leftOut.set(from, 'itself');
        else if (!collecting.has(from) && !posts)
            leftOut.set(from, 'noCost');
    // Lines that name a record belong to their own record, and that is the type
    // people know. What is only posted for a record (an invoice line, a slip)
    // does not make its document a linked record.
    const typeOf = ({ from, posts }) => posts ? from : (headerOf.get(from) ?? from);
    const reached = new Set([
        entityId,
        ...direct.flatMap((link) => [link.from, typeOf(link)]),
    ]);
    for (const slot of bookingSlots(view))
        if (books(slot, entityId) && !reached.has(slot.owner))
            leftOut.set(slot.owner, 'booksOnly');
    for (const at of reached)
        for (const link of links) {
            const from = typeOf(link);
            if (link.to !== at || reached.has(from))
                continue;
            reached.add(from);
            // A type that neither collects cost nor is billed holds no figure.
            if ((collecting.has(from) || billedTo(view, from).size) &&
                !leftOut.has(from))
                leftOut.set(from, 'chain');
        }
    return {
        types,
        leftOut: [...leftOut]
            .map(([from, reason]) => ({ entityId: from, reason }))
            .sort((a, b) => (a.entityId < b.entityId ? -1 : 1)),
    };
}
const added = (parts) => [...new Set(parts.map((part) => part.currency))].sort().map((currency) => {
    const own = parts.filter((part) => part.currency === currency);
    return {
        currency,
        amount: money(own.reduce((total, part) => total + decimalUnits(part.amount), 0n), Math.max(...own.map((part) => part.amount.split('.')[1]?.length ?? 0))),
    };
});
const EVER = { from: '0001-01-01T00:00:00Z', until: '9999-12-30T00:00:00Z' };
/** The read of one record's own bookings, where the release has one. */
function usageQueryOf(view, entityId) {
    const found = view.projections.query.payload.queries?.find((query) => query.sourceEntityId === entityId &&
        query.lifecycle === 'active' &&
        query.readModel?.binding === BOOKING_USAGE_BINDING &&
        query.readModel.resultFields?.usage);
    return (found && {
        queryId: found.queryId,
        fieldId: found.readModel.resultFields.usage,
        scope: registeredSemanticQueryFromPinnedView(view, found.queryId)
            ?.legalEntityScope,
    });
}
export function recordLinkedFiguresRead(queries, invoicedOf) {
    /**
     * The records of one type, or null when there are too many: those that link
     * here by any of `scopes`, or every one when there is no scope.
     */
    const recordIds = async (view, company, entityId, scopes, left = []) => {
        const queryId = listOf(entityId);
        const definition = registeredSemanticQueryFromPinnedView(view, queryId);
        if (definition?.queryType !== 'list' ||
            definition.sourceEntityId !== entityId ||
            definition.legalEntityScope?.cardinality !== 'exactlyOne')
            return unavailable();
        const ids = [];
        for (const scope of scopes) {
            let cursor = null;
            do {
                const read = requireSharedListResult(await queries.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId,
                    arguments: {
                        [definition.legalEntityScope.operand.parameterId]: company,
                        // An archived record keeps what was posted to it.
                        includeArchived: true,
                        list: {
                            schemaVersion: SHARED_LIST_QUERY_VERSION,
                            cursor,
                            matchMode: 'substring',
                            pageSize: definition.maximumResultCount,
                            search: '',
                            sort: [],
                            relationLabels: [],
                            ...(scope && { referenceScope: scope }),
                        },
                    },
                }));
                const applied = read.listCoverage.referenceScope;
                if (applied?.relationId !== scope?.relationId ||
                    applied?.recordId !== scope?.recordId ||
                    read.records.some((row) => row.entityId !== entityId))
                    return unavailable();
                // Two links of one record to this one are still one record.
                for (const { recordId } of read.records)
                    if (!ids.includes(recordId) && !left.includes(recordId))
                        ids.push(recordId);
                if (ids.length > MAXIMUM_LINKED_RECORDS)
                    return null;
                const next = read.listCoverage.nextCursor;
                if (read.listCoverage.hasMore &&
                    (!read.records.length || next === null || next === cursor))
                    return unavailable();
                cursor = next;
            } while (cursor !== null);
        }
        return ids;
    };
    /**
     * Bookings of this record by records of one type that do not link to it,
     * through the bookings read the person may use on those records' own pages.
     * A live booking says what it booked. An ended one does not, so it is never
     * guessed: the answer is then not certain, unless its record names another
     * record of this type, where it is counted by the rule the page states.
     */
    const unlinkedBookings = async (view, company, type, record, linked) => {
        const unknown = { known: 0, certain: false };
        const slots = new Map(bookingSlots(view)
            .filter((slot) => slot.owner === type.entityId)
            .map((slot) => [slot.slotId, slot]));
        const usage = usageQueryOf(view, type.entityId);
        if (!usage)
            return unknown;
        try {
            if ((await queries.previewEligibility(view, usage.queryId, company)) !==
                'eligible')
                return unknown;
            const ids = await recordIds(view, company, type.entityId, [undefined], linked);
            if (!ids)
                return unknown;
            const read = async (recordId, ask) => {
                const result = await queries.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: usage.queryId,
                    arguments: {
                        recordId,
                        ...(usage.scope && {
                            [usage.scope.operand.parameterId]: usage.scope.cardinality === 'exactlyOne' ? company : [company],
                        }),
                        usage: ask,
                    },
                });
                const row = result.records[0];
                const answer = row?.values[usage.fieldId];
                if (result.outcome !== 'exact' ||
                    row?.recordId !== recordId ||
                    !Array.isArray(answer?.bookings))
                    return unavailable();
                return answer.bookings;
            };
            const namesAnother = async (recordId) => {
                if (!type.getQueryId)
                    return false;
                const scope = registeredSemanticQueryFromPinnedView(view, type.getQueryId)?.legalEntityScope;
                const relations = type.relationIds.slice(0, MAXIMUM_RELATION_TARGETS);
                const [row] = (await queries.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: type.getQueryId,
                    arguments: {
                        recordId,
                        includeArchived: true,
                        relationTargets: relations,
                        ...(scope && { [scope.operand.parameterId]: company }),
                    },
                })).records;
                if (row?.recordId !== recordId)
                    return unavailable();
                const named = relations.map((relationId) => row.relationLabels?.[relationId]?.recordId);
                return (!named.includes(record.recordId) && named.some((id) => id != null));
            };
            const found = await inBatches(ids, async (recordId) => {
                try {
                    const could = (await read(recordId, EVER)).filter(({ state, slotId }) => {
                        const slot = slots.get(slotId);
                        // A role this release no longer has could have booked anything.
                        return (state !== 'cancelled' && (!slot || books(slot, record.entityId)));
                    });
                    if (!could.length)
                        return { known: 0, certain: true };
                    const live = new Map((await read(recordId, { live: true })).map((booking) => [
                        booking.bookingId,
                        booking,
                    ]));
                    const said = could.map(({ bookingId, slotId }) => slots.get(slotId)?.resource === record.entityId
                        ? live.get(bookingId)?.resourceId
                        : undefined);
                    const known = said.filter((id) => id === record.recordId).length;
                    const ended = could.filter(({ bookingId }) => !live.has(bookingId));
                    const unsaid = said.filter((id) => !id).length;
                    return {
                        known,
                        certain: !unsaid ||
                            (unsaid === ended.length && (await namesAnother(recordId))),
                    };
                }
                catch {
                    return unknown;
                }
            });
            return {
                known: found.reduce((total, one) => total + one.known, 0),
                certain: found.every((one) => one.certain),
            };
        }
        catch {
            return unknown;
        }
    };
    const figuresOf = async (view, company, type, record) => {
        const { getQueryId, relationIds } = type;
        const booking = bookingSlots(view).some((slot) => slot.owner === type.entityId && books(slot, record.entityId));
        const said = (status) => ({
            entityId: type.entityId,
            relationIds,
            ...(booking && { unlinkedBookings: { known: 0, certain: false } }),
            status,
            records: 0,
            invoiced: null,
            cost: null,
            partsNotIncluded: 0,
            putBacksWaiting: 0,
        });
        if (!getQueryId)
            return said('withheld');
        try {
            // Asked before anything is looked for: the answer to somebody who may
            // not open these records is the same whether or not there are any.
            for (const queryId of [getQueryId, listOf(type.entityId)])
                if ((await queries.previewEligibility(view, queryId, company)) !==
                    'eligible')
                    return said('withheld');
            const ids = await recordIds(view, company, type.entityId, relationIds.map((relationId) => ({
                relationId,
                recordId: record.recordId,
            })));
            if (!ids)
                return said('tooMany');
            const scope = registeredSemanticQueryFromPinnedView(view, getQueryId)?.legalEntityScope;
            if (scope?.cardinality === 'nonEmptySet')
                return said('withheld');
            const read = await inBatches(ids, async (linkedId) => {
                const result = await queries.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: getQueryId,
                    arguments: {
                        recordId: linkedId,
                        includeArchived: true,
                        ...(scope && { [scope.operand.parameterId]: company }),
                    },
                });
                const row = result.records[0];
                if (result.outcome !== 'exact' || row?.recordId !== linkedId)
                    return unavailable();
                const posted = row.costObjectProfitAndLoss;
                const invoiced = await invoicedOf(view, company, row);
                // PARTS-BY-SECTION-1: what its lines took for the very record this
                // table stands on is that record's own cost already.
                const { partsFor } = row;
                const here = (currency) => partsFor?.status === 'available'
                    ? partsFor.taken
                        .filter((one) => one.record === record.recordId && one.currency === currency)
                        .reduce((total, one) => total + decimalUnits(one.amount), 0n)
                    : 0n;
                return {
                    cost: posted?.status === 'available' &&
                        posted.totals &&
                        partsFor?.status !== 'withheld'
                        ? posted.totals.map(({ currency, cost }) => ({
                            currency,
                            amount: money(decimalUnits(cost) - here(currency), cost.split('.')[1]?.length ?? 0),
                        }))
                        : null,
                    partsNotIncluded: posted?.status === 'available' ? (posted.partsNotIncluded ?? 0) : 0,
                    putBacksWaiting: posted?.status === 'available' ? (posted.putBacksWaiting ?? 0) : 0,
                    // Null: nothing bills this type, and nothing was found billed.
                    invoiced: invoiced === null
                        ? []
                        : invoiced.status === 'ready'
                            ? invoiced.totals.map((total) => ({
                                currency: total.currency,
                                amount: total.invoiced,
                            }))
                            : null,
                };
            });
            // One record nobody may read leaves the whole figure out.
            const whole = (key) => {
                const parts = [];
                for (const one of read) {
                    const amounts = one[key];
                    if (!amounts)
                        return null;
                    parts.push(...amounts);
                }
                return added(parts);
            };
            const count = (key) => read.reduce((total, one) => total + one[key], 0);
            return {
                entityId: type.entityId,
                relationIds,
                ...(booking && {
                    unlinkedBookings: await unlinkedBookings(view, company, type, record, ids),
                }),
                status: 'ready',
                records: ids.length,
                invoiced: whole('invoiced'),
                cost: whole('cost'),
                partsNotIncluded: count('partsNotIncluded'),
                putBacksWaiting: count('putBacksWaiting'),
            };
        }
        catch {
            return said('withheld');
        }
    };
    return async (view, company, record) => {
        const { types, leftOut } = linkingCostTypes(view, record.entityId);
        const figures = [];
        for (const type of types)
            figures.push(await figuresOf(view, company, type, record));
        return { types: figures, leftOut };
    };
}
