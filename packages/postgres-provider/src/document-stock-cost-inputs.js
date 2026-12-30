import { orderStockFieldId } from '../../canonical-model/src/order-action.js';
import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { escapeIdentifier as quote } from 'pg';
import inputs from '../../canonical-model/src/stock-cost-inputs.json' with { type: 'json' };
import { allocateLandedCharges, } from './inventory-landed-cost.js';
import { compareCostMovements, exact, } from './inventory-valuation.js';
import { addedCostEntries, freezeMergeCosts, freezeReceiptCosts, freezeStockCosts, stockLeft, costDigest, } from './document-stock-cost.js';
import { InventoryPostingError, STOCK_ACTION_NOT_ENABLED_SENTENCE, } from './inventory-posting-error.js';
import { costsNotSeen, unavailable, } from './document-stock.js';
import { readGatheredCost } from './document-stock-finish.js';
const required = (v) => v ?? unavailable();
// Resolve the exact columns selected by the cost reader before composing SQL.
export function stockCostColumns(storage, entity, source) {
    const namespace = entity.entityId.split(':')[0];
    return Object.entries(source.fields).map(([role, field]) => {
        const id = orderStockFieldId(storage.orderStockLines, namespace, source.family, field);
        const col = entity.columns.find((c) => c.canonicalFieldId === id);
        return [role, col?.physicalName ?? unavailable()];
    });
}
/** Project the pinned dependency columns as text (including numeric and bigint).
 * Both the permission decision and all operands belong to this one snapshot. */
async function readCostBook(client, storage, ctx, dependencies, company, first, releaseId, 
/** ROLE-CHOICES-1: a press may be worked out for who is not shown the cost. */
source) {
    const ns = dependencies.operationId.split(':')[0] + ':';
    // COST-HOME-1: a release with none of the built-in receipts, bills and orders
    // has nothing to read there; with any of them it must have them all.
    const builtIn = Object.values(inputs.sources).some(({ family }) => family !== inputs.sources.movements.family &&
        storage.entities.some((e) => e.entityId === ns + 'entity.' + family));
    const parts = Object.entries(inputs.sources).map(([name, source]) => {
        if (!builtIn && name !== 'movements')
            return `'[]'::jsonb AS ${quote(name)}`;
        const entityId = ns + 'entity.' + source.family;
        const entity = storage.entities.find((e) => e.entityId === entityId);
        if (!entity?.legalEntity ||
            !dependencies.reads.some((r) => r.entityId === entityId && r.permissionId))
            return unavailable();
        const project = (role, column) => quote(column) + '::text AS ' + quote(role);
        const columns = ['record_id::text AS id', 'revision::text'];
        for (const [role, column] of stockCostColumns(storage, entity, source)) {
            columns.push(project(role, column));
        }
        for (const [role, link] of Object.entries('links' in source ? source.links : {})) {
            const origin = name === 'costs' && role === 'orderLine'
                ? storage.orderReceiptOrigins?.[entityId]
                : undefined;
            const relationId = origin ?? ns + 'relation.' + source.family + '_' + link;
            const rel = storage.relations.find((r) => r.sourceEntityId === entityId && r.relationId === relationId);
            columns.push(project(role, rel?.relationColumn.physicalName ?? unavailable()));
        }
        return `(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.id),'[]') FROM
      (SELECT ${columns.join(',')} FROM north_star_module.${quote(entity.physicalTableName)}
       WHERE (tenant_id,environment_id,${quote(entity.legalEntity.column)})=($1,$2,$3) AND archived_at IS NULL) row) AS ${quote(name)}`;
    });
    const { rows: [snapshot], } = await client.query(`SELECT (book->>'stockJournal')::boolean AS "stockJournal",book->'facts' AS facts,book->'minorUnits' AS "minorUnits",book->'additions' AS additions,${parts.join(',')} FROM north_star_internal.${source}($4,$3,$5) book WHERE book IS NOT NULL`, [
        ctx.tenantId,
        ctx.environmentId,
        company,
        dependencies.operationId,
        releaseId,
    ]);
    if (!snapshot) {
        // No answer means an action nobody enabled, or a person who lacks a read its
        // cost needs. The database says which, and only to a person who holds them all.
        const { rows: [off], } = await client.query('SELECT north_star_internal.stock_action_not_enabled($1,$2,$3) AS off', [dependencies.operationId, company, releaseId]);
        // LOST-UNIT-2: that costs are the reason, and nothing of them.
        if (off?.off !== true)
            throw costsNotSeen();
        throw new InventoryPostingError('INVENTORY_STOCK_ACTION_NOT_ENABLED', STOCK_ACTION_NOT_ENABLED_SENTENCE);
    }
    // Without an added cost the approval bytes stay what they were.
    if (!snapshot.additions)
        delete snapshot.additions;
    const option = (s) => ns + 'option.' + s;
    const history = snapshot.movements.map((m) => ({
        id: m.id,
        item: required(m.item),
        unit: required(m.unit),
        quantity: required(m.quantity),
        effectiveAt: new Date(required(m.effectiveAt)).toISOString(),
        recordedAt: new Date(required(m.recordedAt)).toISOString(),
        sourceType: required(m.sourceType),
        sourceId: required(m.sourceId),
        sourceLine: required(m.sourceLine),
        role: m.role === option(inputs.options.transfer)
            ? 'transfer'
            : required(m.role),
        reversal: m.reversal ?? null,
    }));
    const receipts = new Map(), sources = new Map();
    const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
    const headers = byId(snapshot.receipts), costRows = byId(snapshot.costs), orders = byId(snapshot.orders), ordered = byId(snapshot.ordered);
    for (const m of history.filter((m) => m.sourceType === 'goodsReceipt')) {
        const line = costRows.get(m.sourceLine), h = headers.get(m.sourceId);
        if (!line ||
            !h ||
            h.state !== option(inputs.options.posted) ||
            line.receipt !== h.id ||
            line.item !== m.item ||
            line.unit !== m.unit)
            return unavailable();
        const known = line.status === option(inputs.options.known);
        if ((!known && line.status !== option(inputs.options.absent)) ||
            (known && (!line.currency || line.unitCost == null)))
            return unavailable();
        receipts.set(JSON.stringify([m.sourceId, m.sourceLine]), {
            item: m.item,
            unit: m.unit,
            known,
            currency: line.currency ?? null,
            unitCost: line.unitCost ?? null,
        });
        const orderLine = ordered.get(required(line.orderLine));
        if (!orderLine ||
            orderLine.item !== m.item ||
            orderLine.order !== h.order ||
            !orders.has(required(h.order)))
            return unavailable();
        sources.set(m.sourceLine, {
            orderLine: orderLine.id,
            item: m.item,
            unit: m.unit,
        });
    }
    const liveStates = inputs.options.live.map(option);
    const bills = snapshot.bills
        .filter((r) => liveStates.includes(required(r.state)))
        .map((r) => ({
        id: r.id,
        date: required(r.date),
        currency: required(r.currency),
        charges: required(r.charges),
        live: true,
    }));
    let charges = new Map(), invalidItems = new Map();
    if (bills.some((b) => exact(b.charges).n !== 0n)) {
        const live = new Set(bills.map((b) => b.id)), billRows = byId(snapshot.bills);
        const lines = snapshot.billed
            .filter((r) => live.has(required(r.bill)))
            .map((l) => {
            const bill = required(l.bill), orderLine = required(l.orderLine), orderedLine = ordered.get(orderLine);
            if (!orderedLine ||
                orderedLine.order !== billRows.get(bill)?.order ||
                orderedLine.item !== l.item)
                return unavailable();
            return {
                bill,
                orderLine,
                item: required(l.item),
                unit: required(l.unit),
                quantity: required(l.quantity),
            };
        });
        const result = allocateLandedCharges(history.filter((m) => compareCostMovements(m, first) < 0), receipts, sources, bills, lines);
        charges = result.grossCharges;
        invalidItems = result.invalidItems;
    }
    if (history.some((m) => m.sourceType === 'documentStock' &&
        !Object.hasOwn(snapshot.facts, m.id)))
        return unavailable();
    const facts = new Map(Object.entries(snapshot.facts).filter((entry) => entry[1] !== null));
    const added = addedCostEntries(snapshot.additions ?? []);
    history.push(...added.movements);
    for (const [id, cost] of added.facts)
        facts.set(id, cost);
    const inputsForBook = {
        history,
        receipts,
        charges,
        invalidItems,
        facts,
        minorUnits: snapshot.minorUnits,
    };
    return { snapshot, inputsForBook };
}
/** Preserve the original approval bytes outside enrolled books. */
function boundCosts(snapshot, costs) {
    const { stockJournal, ...valuation } = snapshot;
    return {
        stockJournal: stockJournal === true,
        digest: costDigest(stockJournal ? snapshot : valuation, costs),
        figuresDigest: createHash('sha256')
            .update(canonicalize(costs))
            .digest('hex'),
        costs,
    };
}
/**
 * MERGE-RECORDS-1: the cost a merged part's stock carries. The same book, and
 * the same relief, as an issue of that stock; each line that enters the part
 * that stays takes the exact opposite of the line that left.
 */
export async function readMergeCosts(client, storage, ctx, dependencies, company, proposed, releaseId, pairs) {
    const { snapshot, inputsForBook } = await readCostBook(client, storage, ctx, dependencies, company, proposed[0], releaseId, 'inventory_book_history');
    return boundCosts(snapshot, freezeMergeCosts(inputsForBook, proposed, pairs, snapshot.stockJournal === true));
}
/** ROLE-CHOICES-1: the cost is worked out for this person and not shown. */
export async function stockCostUnseen(client, operationId, company, releaseId) {
    const { rows } = await client.query('SELECT north_star_internal.stock_cost_unseen($1,$2,$3) AS unseen', [operationId, company, releaseId]);
    return rows[0]?.unseen !== false;
}
/**
 * DROP-SHIP-1: goods that leave with the arrival that brings them are booked
 * after it, also where both fall on one tick of the clock; and goods that go
 * back to the supplier after the put-back of this very transaction. Under the
 * module role; any other document keeps the instant it was given.
 */
export async function afterItsArrival(client, storage, ctx, lines, 
/** The document sends goods back to the supplier. */
sendsBack, instant) {
    const from = lines.flatMap(({ deliveredWith }) => deliveredWith ?? []);
    // Only an application with such a delivery can undo one: any other return to
    // a supplier asks nothing more than before.
    const undoes = sendsBack &&
        storage.relations.some((r) => r.relationId.endsWith('_delivered_with'));
    if (!from.length && !undoes)
        return instant;
    const movement = storage.entities.find((e) => e.factStorage);
    const column = (local) => quote(movement?.columns.find((c) => c.canonicalFieldId?.endsWith(`:field.inventory_movement_${local}`))?.physicalName ?? unavailable());
    const { rows } = await client.query(`SELECT max(${column('recorded_at')}) AS at FROM north_star_module.${quote(movement?.physicalTableName ?? unavailable())}
      WHERE tenant_id=$1 AND environment_id=$2 AND (${column('source_line')}=ANY($3::text[])
        OR (${column('item_id')}::text=ANY($4::text[]) AND xmin=pg_current_xact_id()::xid))`, [
        ctx.tenantId,
        ctx.environmentId,
        from,
        undoes ? lines.map(({ itemId }) => itemId) : [],
    ]);
    const came = rows[0]?.at;
    return came && came.valueOf() >= Date.parse(instant)
        ? new Date(came.valueOf() + 1).toISOString()
        : instant;
}
/**
 * DROP-SHIP-1: for each line that goes straight to the customer, the movement
 * that brought it in. Both belong to this very transaction, so nobody ever had
 * the goods on a shelf, and what they cost is what they came at. A slip that
 * names an arrival posted earlier is refused: its goods lie in stock.
 */
async function arrivedWith(client, storage, ctx, { history }, lines) {
    const named = lines.filter((line) => line.deliveredWith !== undefined);
    if (!named.length)
        return undefined;
    const refused = () => {
        throw new InventoryPostingError('INVENTORY_DELIVERY_REFUSED', 'These goods leave straight for the customer only with the arrival that brings them. Receive that arrival instead. Nothing was changed.');
    };
    if (named.length !== lines.length)
        return refused();
    const arrived = new Map(history
        .filter((m) => m.sourceType === 'documentStock' &&
        m.reversal === null &&
        exact(m.quantity).n > 0n)
        .map((m) => [m.sourceLine, m]));
    const movement = storage.entities.find((e) => e.factStorage);
    if (!movement)
        return unavailable();
    const pairs = new Map();
    for (const line of named) {
        const from = arrived.get(line.deliveredWith);
        const [mine, came] = [exact(line.quantity), exact(from?.quantity ?? '0')];
        if (from?.item !== line.itemId ||
            from.unit !== line.unitId ||
            mine.n * came.d !== came.n * mine.d)
            return refused();
        pairs.set(line.id, from.id);
    }
    const { rows } = await client.query(`SELECT record_id::text AS id FROM north_star_module.${quote(movement.physicalTableName)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])
        AND xmin=pg_current_xact_id()::xid`, [ctx.tenantId, ctx.environmentId, [...pairs.values()]]);
    return rows.length === new Set(pairs.values()).size &&
        rows.length === pairs.size
        ? pairs
        : refused();
}
export async function readStockCosts(client, storage, ctx, b, company, proposed, releaseId, lines, positions, 
/** The transaction the goods of a return came in with. */
original, document) {
    const { snapshot, inputsForBook } = await readCostBook(client, storage, ctx, b.dependencies, company, proposed[0], releaseId, 'inventory_press_history');
    const gathered = b.gathered
        ? await readGatheredCost(client, b, company, releaseId, proposed, lines, original, document)
        : undefined;
    if (gathered)
        snapshot.gathered = gathered.digest;
    // The cost of a finish comes off in the same transaction, right before its
    // goods leave, as the ledger places it: they go at the nothing they came at.
    if (gathered?.act === 'undo' && gathered.additions.length) {
        const { item, effectiveAt, recordedAt } = proposed[0];
        const off = addedCostEntries(gathered.additions.map(({ addition, amount }) => ({
            id: `undo:${addition}`,
            addition,
            movement: addition,
            item,
            effectiveAt,
            recordedAt: new Date(Date.parse(recordedAt) - 1).toISOString(),
            currency: required(gathered.currency),
            minorScale: gathered.scale ?? 0,
            minorDelta: `-${amount}`,
        })));
        inputsForBook.history = [...inputsForBook.history, ...off.movements];
        inputsForBook.facts = new Map([...inputsForBook.facts, ...off.facts]);
    }
    // An incoming price is supplied by the receipt's own reviewed columns.
    // Never derive it from a previous average or a purchase order estimate.
    // The book snapshot is absent unless an enrolled company explicitly
    // enabled this operation on this release. Keep its flag in the digest.
    const finished = gathered?.act === 'finish' ? gathered : undefined;
    const costs = b.price || finished
        ? freezeReceiptCosts(inputsForBook, proposed, new Map(lines.map((line) => [
            line.id,
            finished
                ? { unitCost: '0', currency: finished.currency }
                : {
                    unitCost: required(line.unitCost),
                    currency: required(line.currency),
                },
        ])))
        : freezeStockCosts(inputsForBook, proposed, positions, await arrivedWith(client, storage, ctx, inputsForBook, lines));
    return {
        ...boundCosts(snapshot, costs),
        // SUPPLIER-CREDIT-1: what stays, shown before a return is confirmed.
        left: positions ? stockLeft(inputsForBook, proposed, costs) : [],
        ...(gathered && { gathered }),
    };
}
export const readDocumentStockFacts = async (client, storage, queryId, record, company, releaseId) => {
    const projectsFacts = storage.documentStock?.operations.some((op) => 'factReadQueryId' in op &&
        op.factReadQueryId === queryId &&
        op.block.header.entity === record.entityId);
    if (!projectsFacts)
        return record;
    const { rows: [row], } = await client.query('SELECT north_star_internal.inventory_document_cost_read($1,$2,$3,$4,$5,$6) AS facts', [
        record.entityId,
        company,
        releaseId,
        queryId,
        record.recordId,
        record.revision,
    ]);
    return row?.facts ? { ...record, postingFacts: row.facts } : record;
};
