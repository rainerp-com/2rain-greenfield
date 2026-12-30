import { orderStockFieldId } from '../../canonical-model/src/order-action.js';
import { readMergeCosts } from './document-stock-cost-inputs.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { add, display, exact, fraction, neg, zero, } from './inventory-valuation.js';
import { uuidV5 } from './linked-step-runner.js';
import { costedActions, mergeLineDigest, mergeLines, mergePairs, proposedAt, stockInBooks, trackedItems, } from './record-merge-carry.js';
import { openReferenceSql, } from './record-merge-references.js';
const NOTHING = {
    guards: [],
    open: [],
    plan: null,
    laterReturns: null,
};
const refused = (guard) => ({
    ...NOTHING,
    guards: [guard],
});
const quoted = (name) => '"' + name.replaceAll('"', '""') + '"';
/** The storage of on-hand stock, when `entity` is the item it is kept for. */
function stockOf(release, entity) {
    const { storage } = release;
    const movement = storage.entities.find((e) => e.factStorage);
    const itemColumn = movement?.factStorage?.fieldColumns.itemId;
    const isItem = storage.relations.some((r) => r.sourceEntityId === movement?.entityId &&
        r.targetEntityId === entity.entityId &&
        r.relationColumn.physicalName === itemColumn);
    if (!movement || !isItem)
        return null;
    const namespace = entity.entityId.split(':')[0];
    const balance = storage.entities.find((e) => e.entityId === namespace + ':entity.posted_stock_balance');
    const column = (of, family, name) => of?.columns.find((c) => c.canonicalFieldId ===
        orderStockFieldId(undefined, namespace, family, name))?.physicalName;
    const names = {
        item: column(balance, 'posted_stock_balance', 'item_id'),
        location: column(balance, 'posted_stock_balance', 'location_id'),
        unit: column(balance, 'posted_stock_balance', 'unit_id'),
        quantity: column(balance, 'posted_stock_balance', 'posted_quantity'),
        baseUnit: column(entity, 'item', 'base_unit'),
    };
    if (!balance?.legalEntity ||
        !names.item ||
        !names.location ||
        !names.unit ||
        !names.quantity ||
        !names.baseUnit)
        return null;
    return {
        balance,
        company: balance.legalEntity.column,
        item: names.item,
        location: names.location,
        unit: names.unit,
        quantity: names.quantity,
        baseUnit: names.baseUnit,
        policy: column(entity, 'item', 'inventory_policy'),
        count: storage.entities.find((e) => e.entityId === namespace + ':entity.stock_count_line'),
    };
}
/**
 * Did goods come in or go out on a document, and not all of them back? The
 * merge leaves those documents alone; the preview says what becomes of a
 * return that is made on one of them later.
 */
async function returnable(client, release, itemId) {
    const movement = release.storage.entities.find((e) => e.factStorage);
    const column = (name) => movement.columns.find((c) => c.canonicalFieldId.endsWith(':field.inventory_movement_' + name))?.physicalName;
    const names = {
        company: movement.legalEntity?.column,
        item: column('item_id'),
        quantity: column('quantity_delta'),
        role: column('posting_role'),
        reversal: column('reversal_of_movement_id'),
    };
    if (Object.values(names).some((name) => name === undefined))
        return { land: false, refused: true, sendBack: false, inBooks: true };
    const at = (alias, name) => alias + '.' + quoted(name);
    const id = quoted(movement.recordIdentity.column);
    const { rows } = await client.query([
        'SELECT DISTINCT ' + at('m', names.company) + '::text AS company,',
        at('m', names.role) + "::text ~ '_issue$' AS slip,",
        at('m', names.role) + "::text ~ '_receive$' AS received",
        'FROM north_star_module.' + quoted(movement.physicalTableName),
        'm WHERE ' + at('m', names.item) + '::text=$1',
        'AND ' + at('m', names.reversal) + ' IS NULL',
        'AND ' +
            at('m', names.role) +
            "::text ~ '_(receipt|shipment|issue|receive)$'",
        'AND abs(' + at('m', names.quantity) + ')>coalesce((SELECT',
        'abs(sum(' +
            at('b', names.quantity) +
            ')) FROM north_star_module.' +
            quoted(movement.physicalTableName),
        'b WHERE ' + at('b', names.reversal) + '::text=m.' + id + '::text),0)',
    ].join(' '), [itemId]);
    const sendBack = rows.some((row) => row.received) &&
        !!release.storage.documentStock?.operations.some((op) => op.block.effect === 'sendBack');
    const taken = rows.filter((row) => !row.received);
    if (!taken.length && !sendBack)
        return null;
    const costed = release.storage.documentStock?.operations.some((op) => op.block.costing === 'movingAverage');
    let inBooks = false;
    for (const company of new Set(rows.map((row) => row.company)))
        inBooks ||= await stockInBooks(client, company);
    return {
        land: !!costed && taken.some((row) => row.slip),
        refused: taken.some((row) => !row.slip || !costed),
        sendBack,
        inBooks,
    };
}
const GUARD_OF = {
    INVENTORY_MERGE_CURRENCY: 'stockCurrency',
    INVENTORY_DOCUMENT_UNAVAILABLE: 'stockCost',
    INVENTORY_STOCK_ACTION_NOT_ENABLED: 'stockCost',
};
/** The value the lines out of the duplicate give up, by currency. */
function valuesOf(lines, costs) {
    const totals = new Map();
    let uncosted = zero;
    for (const line of lines) {
        if (!line.quantity.startsWith('-'))
            continue;
        const cost = costs[line.id];
        uncosted = add(uncosted, neg(fraction(BigInt(cost.unvaluedQuantityDelta.n), BigInt(cost.unvaluedQuantityDelta.d))));
        for (const c of cost.components) {
            const known = totals.get(c.currency);
            totals.set(c.currency, {
                scale: c.minorScale,
                value: add(known?.value ?? zero, fraction(-BigInt(c.minorDelta), 10n ** BigInt(c.minorScale))),
            });
        }
    }
    return {
        uncosted: display(uncosted, 18, true),
        values: [...totals]
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([currency, t]) => currency + ' ' + display(t.value, t.scale)),
    };
}
/** Read as the module role, in the caller's transaction. */
export async function readMergeStock(client, context, release, releaseId, entity, pair) {
    const stock = stockOf(release, entity);
    if (!stock)
        return NOTHING;
    const { rows: items } = await client.query([
        'SELECT ' + quoted(entity.recordIdentity.column) + '::text AS id,',
        quoted(stock.baseUnit) + '::text AS unit,',
        (stock.policy ? quoted(stock.policy) + '::text' : 'NULL::text') +
            ' AS policy',
        'FROM north_star_module.' + quoted(entity.physicalTableName),
        'WHERE ' + quoted(entity.recordIdentity.column) + '=ANY($1::uuid[])',
    ].join(' '), [[pair.duplicateId, pair.keepId]]);
    const duplicate = items.find((i) => i.id === pair.duplicateId);
    const keep = items.find((i) => i.id === pair.keepId);
    if (!duplicate || !keep)
        return NOTHING;
    // Its old code is about to find the other part: never in another unit.
    if (duplicate.unit !== keep.unit)
        return refused('stockUnit');
    // Nor by lot or serial number, with nothing on hand either: goods put back
    // later could not say which number they are.
    if ((await trackedItems(client, entity, [pair.duplicateId, pair.keepId])).length)
        return refused('stockNumbered');
    const { rows: held } = await client.query([
        'SELECT ' + quoted(stock.company) + '::text AS company,',
        quoted(stock.location) + '::text AS location,',
        quoted(stock.unit) + '::text AS unit,',
        quoted(stock.quantity) + '::text AS quantity',
        'FROM north_star_module.' + quoted(stock.balance.physicalTableName),
        'WHERE ' + quoted(stock.item) + '::text=$1',
        'AND ' + quoted(stock.quantity) + '<>0 ORDER BY 1,2',
    ].join(' '), [pair.duplicateId]);
    const laterReturns = await returnable(client, release, pair.duplicateId);
    if (!held.length)
        return { ...NOTHING, laterReturns };
    if (new Set(held.map((h) => h.company)).size > 1)
        return refused('stockCompanies');
    if (held.some((h) => h.quantity.startsWith('-')))
        return refused('stockNegative');
    if (keep.policy?.endsWith('_non_stocked'))
        return refused('stockNotStocked');
    const company = held[0].company;
    // A count of the part that stays has read what is there: finish it first.
    const counted = stock.count &&
        openReferenceSql(release, stock.count, entity.entityId, [pair.keepId], 200);
    const open = counted
        ? (await client.query(counted.text, counted.values)).rows.map((row) => ({
            entityId: counted.holder,
            recordId: row.id,
            company: row.company,
        }))
        : [];
    const transactionId = uuidV5(pair.duplicateId, 'merge|' + company);
    const lines = mergeLines(pair.duplicateId, [pair.keepId, company], pair, held.map((h) => ({ ...h, quantity: exact(h.quantity) })));
    const now = new Date().toISOString();
    for (const action of await costedActions(client, release.storage, company, releaseId)) {
        try {
            const priced = await readMergeCosts(client, release.storage, context, action, company, proposedAt(transactionId, lines, now), releaseId, mergePairs(lines));
            return {
                guards: [],
                open,
                laterReturns,
                plan: {
                    company,
                    transactionId,
                    unitId: held[0].unit,
                    lines,
                    digest: mergeLineDigest(company, pair, lines),
                    costDigest: priced.digest,
                    figuresDigest: priced.figuresDigest,
                    stockJournal: priced.stockJournal,
                    dependencies: action,
                    quantity: display(held.reduce((sum, h) => add(sum, exact(h.quantity)), zero), 18, true),
                    locations: held.length,
                    ...valuesOf(lines, priced.costs),
                },
            };
        }
        catch (error) {
            if (!(error instanceof InventoryPostingError))
                throw error;
            return refused(GUARD_OF[error.code] ?? 'stockValue');
        }
    }
    // Nobody enabled a stock action with a cost, or this person may not see one.
    return refused('stockCost');
}
/**
 * Received from the record that is merged away, on a finished receipt from
 * which this design can still send goods back: in a company with its stock in
 * the books the supplier's credit for them names the supplier the goods came
 * from, and that is the archived one. The receipt names it, or what the
 * receipt was made for (an order).
 */
export async function creditsOldSupplier(client, release, finished) {
    const { documentStock, relations } = release.storage;
    const operations = documentStock?.operations ?? [];
    const receipts = new Set(operations.flatMap(({ block }) => {
        if (block.effect !== 'sendBack')
            return [];
        const arrival = operations.find((one) => one.operationId === block.receiveOperation);
        return arrival ? [arrival.block.header.entity] : [];
    }));
    if (!receipts.size)
        return false;
    const madeFor = new Set(relations.flatMap((r) => receipts.has(r.sourceEntityId) ? [r.targetEntityId] : []));
    const companies = new Set(finished.flatMap(({ entityId, holder }) => holder.company && (receipts.has(entityId) || madeFor.has(entityId))
        ? [holder.company]
        : []));
    for (const company of companies)
        if (await stockInBooks(client, company))
            return true;
    return false;
}
