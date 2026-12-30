import { canonicalizeAndHash } from '@north-star/canonical-model';
import { readMergeCosts } from './document-stock-cost-inputs.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { add, display, exact, zero, } from './inventory-valuation.js';
import { uuidV5 } from './linked-step-runner.js';
/** One line out of the old part and one into the other, at each place. */
export const mergeLines = (seed, names, pair, held) => held.flatMap((h) => {
    const line = (side, itemId) => {
        const name = [...names, h.location, side].join('|');
        return {
            id: uuidV5(seed, 'line|' + name),
            transactionLineId: uuidV5(seed, 'companion|' + name),
            itemId,
            locationId: h.location,
            unitId: h.unit,
            quantity: (side === 'out' ? '-' : '') + display(h.quantity, 18, true),
        };
    };
    return [line('out', pair.duplicateId), line('in', pair.keepId)];
});
/** The reviewed movements of a plan, at one instant, for the cost book. */
export const proposedAt = (transactionId, lines, instant) => lines.map((line) => ({
    id: line.id,
    item: line.itemId,
    unit: line.unitId,
    quantity: line.quantity,
    effectiveAt: instant,
    recordedAt: instant,
    sourceType: 'documentStock',
    sourceId: transactionId,
    sourceLine: line.id,
    role: 'adjustment',
    reversal: null,
}));
/** The line that enters, to the line it left: the same location. */
export function mergePairs(lines) {
    const out = new Map(lines
        .filter((l) => l.quantity.startsWith('-'))
        .map((l) => [l.locationId, l.id]));
    return new Map(lines
        .filter((l) => !l.quantity.startsWith('-'))
        .map((l) => [l.id, out.get(l.locationId)]));
}
export const mergeLineDigest = (company, pair, lines) => canonicalizeAndHash({
    schema: 'northstar.record-merge-stock/v1',
    company,
    duplicateId: pair.duplicateId,
    keepId: pair.keepId,
    lines,
}).contentHash;
/** LOT-SERIAL-2: which of these items are kept by lot or serial number. */
export async function trackedItems(client, entity, ids) {
    const tracking = entity.columns.find((c) => c.canonicalFieldId.endsWith(':field.item_tracking'));
    if (!tracking)
        return [];
    const { rows } = await client.query(`SELECT record_id::text AS id FROM north_star_module."${entity.physicalTableName}"
      WHERE record_id=ANY($1::uuid[]) AND "${tracking.physicalName}"::text ~ '_(batch|unit)$'`, [ids]);
    return rows.map((row) => row.id);
}
/** The stock actions with a cost whose every read this person holds, asked of
 * the database; `first` is tried before the others. */
export async function costedActions(client, storage, company, releaseId, first = null) {
    const actions = (storage.documentStock?.operations ?? []).filter((op) => op.block.costing === 'movingAverage');
    const readable = [];
    for (const action of [...actions].sort((a, b) => Number(b.operationId === first) - Number(a.operationId === first))) {
        const { rows } = await client.query('SELECT north_star_internal.inventory_book_history($1,$2,$3) IS NOT NULL AS readable', [action.operationId, company, releaseId]);
        if (rows[0]?.readable)
            readable.push(action);
    }
    return readable;
}
/**
 * Does this company keep its stock in the books? Asked of the database's own
 * gate for stock documents, which refuses a document nobody reviewed only in
 * such a company. It then accepts no stock adjustment either.
 */
export async function stockInBooks(client, company) {
    await client.query('SAVEPOINT stock_in_books');
    try {
        await client.query("SELECT north_star_internal.stock_check_document($1,'00000000-0000-0000-0000-000000000000')", [company]);
        await client.query('RELEASE SAVEPOINT stock_in_books');
        return false;
    }
    catch (error) {
        if (!(error instanceof Error) ||
            error.message !== 'stockAccounting.valuedRefused')
            throw error;
        await client.query('ROLLBACK TO SAVEPOINT stock_in_books');
        await client.query('RELEASE SAVEPOINT stock_in_books');
        return true;
    }
}
/** Why goods could not go on, for the person who brought them back. */
const notCarried = (why) => new InventoryPostingError('INVENTORY_RETURN_NOT_CARRIED', `These goods went out as an item that was merged into another one, and they could not be taken in there: ${why} Nothing was changed.`);
const REASONS = {
    INVENTORY_MERGE_CURRENCY: 'the two items were bought in different currencies, and this company keeps stock in its books.',
    INVENTORY_MERGE_COST_UNKNOWN: 'the value of the stock of the item that stayed is not known exactly. Correct its receipts or counts first.',
};
/** What one return brings on to the part that stayed, read as the module role
 * after the return's own movements, in its transaction. */
export async function planCarry(client, context, back) {
    const { duplicateId, keepId, company, storage, releaseId } = back;
    // LOT-SERIAL-2: a merge's pair carries no lot or serial number.
    const items = storage.entities.find((e) => e.entityId === back.entityId);
    if ((await trackedItems(client, items, [duplicateId, keepId])).length)
        throw notCarried('one of the two is kept by lot or serial number, and which number these goods get is not known. Take them in on a document that names the item that stayed.');
    const pair = { duplicateId, keepId };
    const places = new Map();
    const returned = back.movements.filter((m) => m.itemId === duplicateId);
    for (const m of returned)
        places.set(m.locationId, {
            location: m.locationId,
            unit: m.unitId,
            quantity: add(places.get(m.locationId)?.quantity ?? zero, exact(m.quantityDelta)),
        });
    const entity = storage.entities.find((e) => e.entityId === back.entityId);
    const { rows } = await client.query(`SELECT revision::text FROM north_star_module."${entity.physicalTableName}" WHERE record_id=$1`, [duplicateId]);
    const seed = uuidV5(back.transactionId, 'carry|' + duplicateId);
    const transactionId = uuidV5(seed, 'transaction');
    const lines = mergeLines(seed, [keepId], pair, [...places.values()]);
    const [action] = await costedActions(client, storage, company, releaseId, back.operationId);
    if (!action)
        throw notCarried('no stock action with a cost is switched on, or you may not see what stock cost. Ask somebody who may see it to take them back.');
    const reads = action.reads;
    const pairs = mergePairs(lines);
    const costs = async (reader, proposed) => {
        try {
            return await readMergeCosts(reader, storage, context, action, company, proposed, releaseId, pairs);
        }
        catch (error) {
            const why = error instanceof InventoryPostingError
                ? REASONS[error.code]
                : undefined;
            throw why ? notCarried(why) : error;
        }
    };
    // After every movement of the return in the book's own order.
    const instant = returned
        .flatMap((m) => [m.effectiveAt, m.recordedAt])
        .concat(new Date().toISOString())
        .sort()
        .at(-1);
    const priced = await costs(client, proposedAt(transactionId, lines, new Date(Date.parse(instant) + 1).toISOString()));
    return {
        transactionId,
        requestKey: uuidV5(seed, 'request'),
        revision: Number(rows[0].revision),
        lines,
        digest: mergeLineDigest(company, pair, lines),
        costDigest: priced.digest,
        reads,
        costs,
        reviewed: {
            merge: { into: keepId, carry: back.transactionId },
            costDigest: priced.digest,
            figuresDigest: priced.figuresDigest,
            ...(priced.stockJournal ? { stockJournal: true } : {}),
            lineEntity: back.entityId,
            lines: lines.map(({ id, itemId, locationId, unitId, quantity }) => ({
                id,
                itemId,
                locationId,
                unitId,
                quantity,
            })),
        },
    };
}
