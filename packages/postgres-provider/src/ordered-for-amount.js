import { stillToPay, } from '../../canonical-model/src/ordered-for.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import { LineStockStorage } from './line-stock-guard.js';
import { fieldOf, getOf, inBatches, queryOf, } from './line-stock-position-read.js';
import { cell, readLines, readRecord } from './record-invoiced-read.js';
import { moduleRead } from './stock-numbers-read.js';
/** More documents than a page reads whole are withheld, never added in part. */
const MAXIMUM_DOCUMENTS = 25;
/** By order line; undefined when the orders of this type keep no price. */
export async function stillToPayOf(pool, queries, view, company, storage, order, facts) {
    const has = (entityId, fieldId) => storage.entities
        .find((e) => e.entityId === entityId)
        ?.columns.some((c) => c.canonicalFieldId === fieldId) === true;
    const amountField = fieldOf(order.lineEntityId, 'amount');
    const priceField = fieldOf(order.lineEntityId, 'unit_price');
    const priced = [amountField, priceField].filter((id) => has(order.lineEntityId, id));
    if (!priced.length || !facts.length)
        return undefined;
    const withheld = new Map(facts.map((one) => [one.orderLineId, 'withheld']));
    try {
        const orderIds = [...new Set(facts.map(({ orderId }) => orderId))];
        if (orderIds.length > MAXIMUM_DOCUMENTS)
            return withheld;
        const lines = new Map();
        const currencies = new Map();
        const currencyField = fieldOf(order.entityId, 'currency');
        await inBatches(orderIds, async (orderId) => {
            for (const line of await readLines(queries, view, company, order.lineEntityId, order.parent, orderId))
                lines.set(line.recordId, line);
            const head = has(order.entityId, currencyField)
                ? await readRecord(queries, view, company, {
                    entityId: order.entityId,
                    recordId: orderId,
                })
                : null;
            currencies.set(orderId, head && cell(head, currencyField));
        });
        const billed = await billedOf(pool, queries, view, company, storage, order, facts.map(({ orderLineId }) => orderLineId));
        if (billed === 'withheld')
            return withheld;
        return new Map(facts.map((one) => {
            const line = lines.get(one.orderLineId);
            if (!line)
                return [one.orderLineId, 'withheld'];
            const [amount = null, price = null] = [amountField, priceField].map((id) => (priced.includes(id) ? cell(line, id) : null));
            const currency = currencies.get(one.orderId) ?? null;
            const bills = billed.get(one.orderLineId) ?? [];
            // An amount in another currency is not taken off, nor converted.
            if (bills.some((bill) => bill.quantity === null && bill.currency !== currency))
                return [one.orderLineId, 'otherCurrency'];
            const open = stillToPay({
                status: one.status,
                ordered: one.ordered,
                received: one.received,
                amount,
                price,
                billed: bills,
            });
            return [
                one.orderLineId,
                open === null ? null : { currency, amount: open },
            ];
        }));
    }
    catch {
        return withheld;
    }
}
/** What issued bills charge of these order lines, by order line. */
async function billedOf(pool, queries, view, company, storage, order, orderLineIds) {
    const at = new LineStockStorage(storage);
    const { receipt } = order;
    const found = [];
    const types = invoiceTypesOf(view.projections.operation.payload, '')
        .map(({ item }) => item)
        .filter((item) => item.direction === 'payable' && !item.credits);
    for (const item of types) {
        const line = at.entity(item.lines.entityId);
        const named = storage.relations.flatMap((r) => r.sourceEntityId !== line.entityId
            ? []
            : r.targetEntityId === order.lineEntityId
                ? [`b.${at.relation(line, r.relationId)}`]
                : receipt && r.targetEntityId === receipt.lineEntityId
                    ? [
                        `(SELECT a.${at.relation(at.entity(receipt.lineEntityId), receipt.lineOriginRelationId)}
                    FROM ${at.table(at.entity(receipt.lineEntityId))} a
                   WHERE a.${at.id(at.entity(receipt.lineEntityId))} = b.${at.relation(line, r.relationId)}
                     AND a.${at.company(at.entity(receipt.lineEntityId))} = b.${at.company(line)})`,
                    ]
                    : []);
        if (!named.length)
            continue;
        // Asked before anything is looked for: the answer to somebody who may not
        // read bills is the same whether or not one is there.
        for (const queryId of [
            getOf(item.entityId),
            getOf(item.lines.entityId),
            queryOf(item.lines.entityId),
        ])
            if ((await queries.previewEligibility(view, queryId, company)) !==
                'eligible')
                return 'withheld';
        const { rows } = await moduleRead(pool, view, (client) => client.query(`SELECT b.${at.relation(line, item.lines.relationId)}::text AS bill,
                b.${at.id(line)}::text AS line, o.id::text AS ordered
           FROM ${at.table(line)} b
           JOIN unnest($1::uuid[]) o(id) ON o.id IN (${named.join(', ')})
          WHERE b.${at.company(line)} = $2::uuid AND b.${at.archived(line)} IS NULL`, [orderLineIds, company]));
        found.push(...rows.map((row) => ({
            entityId: item.entityId,
            billId: row.bill,
            lineId: row.line,
            orderLineId: row.ordered,
        })));
    }
    const bills = [...new Map(found.map((one) => [one.billId, one])).values()];
    if (bills.length > MAXIMUM_DOCUMENTS)
        return 'withheld';
    const charged = new Map();
    for (const { entityId, billId } of bills) {
        const item = types.find((one) => one.entityId === entityId);
        const head = await readRecord(queries, view, company, {
            entityId,
            recordId: billId,
        });
        if (!head)
            return 'withheld';
        const state = cell(head, item.stateFieldId);
        if (head.archived ||
            state === item.states.draft ||
            state === item.states.void)
            continue;
        const lineEntityId = item.lines.entityId;
        const quantity = fieldOf(lineEntityId, 'quantity');
        const counted = storage.entities
            .find((e) => e.entityId === lineEntityId)
            ?.columns.some((c) => c.canonicalFieldId === quantity);
        const rows = new Map((await readLines(queries, view, company, lineEntityId, item.lines.relationId, billId)).map((row) => [row.recordId, row]));
        for (const one of found.filter((x) => x.billId === billId)) {
            const row = rows.get(one.lineId);
            if (!row)
                return 'withheld';
            const mine = charged.get(one.orderLineId) ?? [];
            charged.set(one.orderLineId, mine);
            mine.push({
                quantity: counted ? cell(row, quantity) : null,
                amount: cell(row, item.lines.amountFieldId),
                currency: cell(head, item.currencyFieldId),
            });
        }
    }
    return charged;
}
