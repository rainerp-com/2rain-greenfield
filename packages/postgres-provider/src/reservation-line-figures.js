import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import { requireSharedListResult, SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
class Unavailable extends Error {
    reason;
    constructor(reason, message) {
        super(message);
        this.reason = reason;
    }
}
const unavailable = (reason, message) => {
    throw new Unavailable(reason, message);
};
const isRow = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const MAXIMUM_ROWS = 1000;
function settlementOf(view, lines) {
    const payload = view.projections.operation.payload;
    const operations = isRow(payload) && Array.isArray(payload.operations)
        ? payload.operations
        : [];
    const found = operations
        .filter((op) => isRow(op) && op.lifecycle !== 'retired' && op.lineStock !== undefined)
        .map((op) => stockSettlementRead(payload, String(op.operationId)))
        .filter((read) => read !== null &&
        read.direction === 'demand' &&
        read.hostParentRelationId === lines);
    if (found.length !== 1)
        unavailable('binding', 'The release states no single stock settlement.');
    const read = found[0];
    if (read.direction !== 'demand')
        return unavailable('binding', 'The settlement is not a demand.');
    // The slip line's unit, as the released issue posting names its role.
    const take = operations.find((op) => isRow(op) && op.operationId === read.operationId);
    const issueId = isRow(take.lineStock) && isRow(take.lineStock.slip)
        ? take.lineStock.slip.issueOperation
        : undefined;
    const issue = operations.filter((op) => isRow(op) && op.lifecycle !== 'retired' && op.operationId === issueId);
    const posting = issue.length === 1 ? issue[0].documentPosting : undefined;
    const unit = isRow(posting) && isRow(posting.roles) ? posting.roles.unit : undefined;
    if (typeof unit !== 'string')
        unavailable('binding', 'The release states no slip line unit.');
    return { ...read, lineUnitFieldId: unit };
}
function exactQuantity(raw, otherwise) {
    if (typeof raw !== 'string')
        return unavailable('quantity', otherwise);
    try {
        return fulfillmentQuantity(raw);
    }
    catch {
        return unavailable('quantity', otherwise);
    }
}
/** Net taken from stock for the read line, as the release settles it. */
async function shippedOf(input) {
    const { gateway, view, release, line } = input;
    if (view.release.releaseId !== line.releaseId ||
        view.release.releaseId !== release.releaseId ||
        view.release.contentHash !== release.contentHash)
        unavailable('release', 'The release changed. Read the line again.');
    if (input.queryPolicyNarrowing !== 'none')
        unavailable('narrowed', 'Rows may be withheld from this reader, so no total is stated.');
    const s = settlementOf(view, input.lines);
    const company = line.legalEntityId;
    const catalog = view.projections.query.payload;
    const queries = isRow(catalog) && Array.isArray(catalog.queries)
        ? catalog.queries.filter(isRow)
        : [];
    /** The entity's one active plain get, with the fields it selects. */
    const getOf = (entityId) => {
        const rows = queries.filter((q) => q.sourceEntityId === entityId &&
            q.queryType === 'get' &&
            q.lifecycle === 'active' &&
            q.readModel === undefined);
        const query = rows.length === 1
            ? registeredSemanticQueryFromPinnedView(view, String(rows[0].queryId))
            : undefined;
        if (!query ||
            query.queryType !== 'get' ||
            query.readModel ||
            query.legalEntityScope?.cardinality !== 'exactlyOne')
            unavailable('binding', `The release has no single read of ${entityId}.`);
        const selected = new Set((Array.isArray(rows[0].selections) ? rows[0].selections : []).flatMap((sel) => isRow(sel) && typeof sel.fieldId === 'string' ? [sel.fieldId] : []));
        return { query: query, selected };
    };
    const relationOf = (relationId, source) => {
        if (release.storage.relations.filter((r) => r.relationId === relationId && r.sourceEntityId === source).length !== 1)
            unavailable('binding', `The release does not link ${relationId}.`);
    };
    /** What the current pass has read, record by record and list by list. */
    let facts = [];
    /** One live record, its selected fields and requested links, or refuse. */
    const get = async (entityId, recordId, fields, links) => {
        const { query, selected } = getOf(entityId);
        if (fields.some((f) => !selected.has(f)))
            unavailable('binding', `The release's read of ${entityId} lacks a value.`);
        for (const link of links)
            relationOf(link, entityId);
        const result = await gateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                includeArchived: false,
                ...(links.length ? { relationTargets: [...links] } : {}),
                [query.legalEntityScope.operand.parameterId]: company,
            },
        });
        const [record, ...more] = result.records;
        if (result.outcome !== 'exact' ||
            !record ||
            more.length ||
            record.recordId.toLowerCase() !== recordId ||
            record.entityId !== entityId ||
            record.archived)
            unavailable('missing', `A record of ${entityId} is not available.`);
        const stated = {};
        for (const link of links) {
            const label = record.relationLabels?.[link];
            if (!label ||
                (label.recordId !== null && typeof label.recordId !== 'string'))
                unavailable('incomplete', `A read did not state ${link}.`);
            stated[link] = label.recordId?.toLowerCase() ?? null;
        }
        if (fields.some((f) => !Object.hasOwn(record.values, f)))
            unavailable('incomplete', `A read of ${entityId} did not state a value.`);
        facts.push(JSON.stringify([
            entityId,
            recordId,
            record.revision,
            fields.map((f) => record.values[f]),
            links.map((l) => stated[l]),
        ]));
        return { record: record, links: stated };
    };
    /** Every row of a list scoped to one referencing record, or to one parent, or refuse. */
    const referencing = async (queryId, entityId, relationId, recordId, through = 'referenceScope') => {
        const query = registeredSemanticQueryFromPinnedView(view, queryId);
        if (!query ||
            query.queryType !== 'list' ||
            query.readModel ||
            query.sourceEntityId !== entityId ||
            query.legalEntityScope?.cardinality !== 'exactlyOne')
            unavailable('binding', `The release has no list of ${entityId}.`);
        // Repeated reads cannot reveal records excluded by the list itself.
        if (query.tier !== 'q0' ||
            query.filter.kind !== 'booleanPredicate' ||
            query.filter.value !== true)
            unavailable('narrowed', 'A released filter may hide shipments or returns.');
        relationOf(relationId, entityId);
        const records = [];
        let cursor = null;
        let total = null;
        do {
            const page = requireSharedListResult(await gateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    includeArchived: false,
                    [query.legalEntityScope.operand.parameterId]: company,
                    list: {
                        schemaVersion: SHARED_LIST_QUERY_VERSION,
                        cursor,
                        matchMode: 'substring',
                        pageSize: 100,
                        search: '',
                        sort: [],
                        relationLabels: [],
                        [through]: { relationId, recordId },
                    },
                },
            }));
            const coverage = page.listCoverage;
            if (coverage[through]?.relationId !== relationId ||
                coverage[through].recordId !== recordId ||
                coverage.truncatedByMaximum ||
                coverage.includeArchived ||
                coverage.pageOffset !== records.length ||
                (total !== null && coverage.totalCount !== total) ||
                (coverage.hasMore &&
                    (!page.records.length || coverage.nextCursor === cursor)))
                unavailable('incomplete', 'A list was not read completely.');
            total = coverage.totalCount;
            records.push(...page.records);
            if (records.length > MAXIMUM_ROWS)
                unavailable('incomplete', 'Too many records to count exactly.');
            cursor = coverage.nextCursor;
        } while (cursor !== null);
        // Stable totals and offsets alone do not rule out overlapping pages.
        const ids = records.map((record) => record.recordId.toLowerCase());
        if (new Set(ids).size !== records.length)
            unavailable('incomplete', 'A record appeared twice in the list.');
        if (records.length !== total)
            unavailable('incomplete', 'A list was not read completely.');
        facts.push(JSON.stringify([queryId, relationId, recordId, ids]));
        return records;
    };
    // ---- the order and line, at the read line's revisions
    const versions = async () => {
        const order = await get(s.hostEntityId, line.orderId, [], []);
        const host = await get(s.hostLineEntityId, line.lineId, [], [s.hostParentRelationId]);
        if (host.links[s.hostParentRelationId] !== line.orderId)
            unavailable('identity', 'The line belongs to another order.');
        if (order.record.revision !== line.orderRevision ||
            host.record.revision !== line.lineRevision)
            unavailable('changed', 'The order changed since the line was read.');
    };
    /** One full pass: every fact read afresh, nothing carried over. */
    const collect = async () => {
        facts = [];
        await versions();
        // ---- every slip line taken from this line, and its slip
        const slipLines = await referencing(s.lineQueryId, s.lineEntityId, s.lineOriginRelationId, line.lineId);
        const unitFieldId = s.lineUnitFieldId;
        // Per slip: null when nothing of it is out, else what is back of its lines.
        const slipCancelled = new Map();
        const backOf = (slipId) => {
            let known = slipCancelled.get(slipId);
            if (!known) {
                known = (async () => {
                    const slip = await get(s.slipEntityId, slipId, [s.slipStateFieldId], [s.slipHostRelationId]);
                    if (slip.links[s.slipHostRelationId] !== line.orderId)
                        unavailable('identity', 'A slip of this line is on another order.');
                    if (slip.record.values[s.slipStateFieldId] !== s.takenState)
                        return null;
                    const returned = new Map();
                    // A full return of the slip to this order cancels what it took.
                    for (const back of await referencing(s.returnQueryId, s.returnEntityId, s.returnSlipRelationId, slipId)) {
                        const read = await get(s.returnEntityId, back.recordId.toLowerCase(), [s.returnStateFieldId], [s.returnSlipRelationId, s.returnHostRelationId]);
                        if (read.links[s.returnSlipRelationId] !== slipId ||
                            read.links[s.returnHostRelationId] !== line.orderId)
                            unavailable('identity', 'A return of this slip is elsewhere.');
                        if (read.record.values[s.returnStateFieldId] !== s.returnedState)
                            continue;
                        // RETURN-PART-1: only a return with its own lines leaves any out.
                        const own = s.returnLine;
                        const parts = own
                            ? await referencing(own.queryId, own.entityId, own.parentRelationId, back.recordId.toLowerCase(), 'parentScope')
                            : [];
                        if (!own || !parts.length)
                            return null;
                        for (const part of parts) {
                            const stated = await get(own.entityId, part.recordId.toLowerCase(), [
                                own.quantityFieldId,
                                ...(own.closedFieldId ? [own.closedFieldId] : []),
                            ], [own.parentRelationId, own.originalLineRelationId]);
                            const original = stated.links[own.originalLineRelationId];
                            if (stated.links[own.parentRelationId] !==
                                back.recordId.toLowerCase() ||
                                !original)
                                unavailable('identity', 'A return line is elsewhere.');
                            // RETURN-PART-2: what is back and not owed again leaves the line
                            // settled for that much.
                            const closed = own.closedFieldId === undefined
                                ? null
                                : (stated.record.values[own.closedFieldId] ?? null);
                            returned.set(original, (returned.get(original) ?? 0n) +
                                exactQuantity(stated.record.values[own.quantityFieldId], 'A return line has no exact quantity.') -
                                (closed === null
                                    ? 0n
                                    : exactQuantity(closed, 'A return line has no exact quantity.')));
                        }
                    }
                    return returned;
                })();
                slipCancelled.set(slipId, known);
            }
            return known;
        };
        let shipped = 0n;
        for (const listed of slipLines) {
            const read = await get(s.lineEntityId, listed.recordId.toLowerCase(), [s.lineQuantityFieldId, unitFieldId], [s.lineOriginRelationId, s.lineParentRelationId, s.lineItemRelationId]);
            if (read.links[s.lineOriginRelationId] !== line.lineId ||
                read.links[s.lineItemRelationId] !== line.itemId ||
                read.record.values[unitFieldId] !== line.unit)
                unavailable('identity', 'A slip line of this line is of another item.');
            const slipId = read.links[s.lineParentRelationId];
            if (!slipId)
                unavailable('missing', 'A slip line has no slip.');
            const returned = await backOf(slipId);
            if (!returned)
                continue;
            const quantity = exactQuantity(read.record.values[s.lineQuantityFieldId], 'A slip line has no exact quantity.');
            const back = returned.get(listed.recordId.toLowerCase()) ?? 0n;
            if (quantity < 0n || back < 0n || back > quantity)
                unavailable('quantity', 'A slip line takes less than nothing.');
            shipped += quantity - back;
        }
        return { shipped, facts: facts.join('\n') };
    };
    // ---- the same facts again, every second read after every first
    const first = await collect();
    const again = await collect();
    if (again.facts !== first.facts)
        unavailable('changed', 'What this line has taken changed while it was read.');
    return first.shipped;
}
/** Whether the release can link a reservation to this line at all. */
function reservationsReach(storage, lineEntityId, ns) {
    return storage.relations.some((r) => r.sourceEntityId === `${ns}:entity.reservation` &&
        r.targetEntityId === lineEntityId);
}
const failure = (error) => {
    if (error instanceof Unavailable)
        return {
            status: 'unavailable',
            reason: error.reason,
            message: error.message,
        };
    if (error instanceof SemanticQueryPolicyDeniedError)
        return {
            status: 'unavailable',
            reason: 'access',
            message: 'You cannot read what this line has taken.',
        };
    if (error instanceof Error)
        return {
            status: 'unavailable',
            reason: 'incomplete',
            message: 'What this line has taken could not be read completely.',
        };
    throw error;
};
export async function readReservationLineFigures(input) {
    let shipped;
    try {
        shipped = {
            status: 'available',
            quantity: fulfillmentDecimal(await shippedOf(input)),
        };
    }
    catch (error) {
        shipped = failure(error);
    }
    let held;
    try {
        const s = settlementOf(input.view, input.lines);
        const ns = s.hostLineEntityId.split(':')[0];
        held = reservationsReach(input.release.storage, s.hostLineEntityId, ns)
            ? {
                status: 'unavailable',
                reason: 'binding',
                message: 'Reading what reservations hold for this line is not built.',
            }
            : {
                status: 'unavailable',
                reason: 'reservationsCannotReferenceLine',
                message: 'Reservations in this release cannot refer to this line, so what they hold for it is not known.',
            };
    }
    catch (error) {
        held = failure(error);
    }
    return Object.freeze({
        shipped,
        held,
        figures: shipped.status === 'available' && held.status === 'available'
            ? Object.freeze({
                releaseId: input.line.releaseId,
                legalEntityId: input.line.legalEntityId,
                orderId: input.line.orderId,
                orderRevision: input.line.orderRevision,
                lineId: input.line.lineId,
                lineRevision: input.line.lineRevision,
                itemId: input.line.itemId,
                unit: input.line.unit,
                shipped: shipped.quantity,
                held: held.quantity,
            })
            : null,
    });
}
