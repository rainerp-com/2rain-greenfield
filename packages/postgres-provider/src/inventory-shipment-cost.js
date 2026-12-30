import { lineAmounts } from './commercial-amounts.js';
import { add, divide, display, exact, fraction, multiply, neg, zero, } from './inventory-valuation.js';
export const emptyRelief = () => ({
    quantity: zero,
    unvalued: zero,
    pools: new Map(),
    complete: true,
});
export function sumRelief(a, b) {
    const pools = new Map(a.pools);
    for (const [currency, pool] of b.pools) {
        const old = pools.get(currency) ?? { quantity: zero, value: zero };
        pools.set(currency, {
            quantity: add(old.quantity, pool.quantity),
            value: add(old.value, pool.value),
        });
    }
    return {
        quantity: add(a.quantity, b.quantity),
        unvalued: add(a.unvalued, b.unvalued),
        pools,
        complete: a.complete && b.complete,
    };
}
export function scaleRelief(cost, ratio) {
    return {
        complete: cost.complete,
        quantity: multiply(cost.quantity, ratio),
        unvalued: multiply(cost.unvalued, ratio),
        pools: new Map([...cost.pools].map(([currency, pool]) => [
            currency,
            {
                quantity: multiply(pool.quantity, ratio),
                value: multiply(pool.value, ratio),
            },
        ])),
    };
}
/** Costs follow posted shipment lineage, including the original-effect compensation. */
export function deriveShipmentCosts(movements, replay, sources, orderSources) {
    const shipmentLines = new Map();
    const shipments = new Map();
    const orderLines = new Map();
    const orders = new Map();
    const append = (map, id, cost) => map.set(id, sumRelief(map.get(id) ?? emptyRelief(), cost));
    for (const movement of movements) {
        if (movement.sourceType !== 'shipment')
            continue;
        const source = sources.get(movement.sourceLine);
        const order = source && orderSources.get(source.orderLine);
        const effect = replay.effects.get(movement.id);
        if (!source ||
            !order ||
            !effect ||
            !source.posted ||
            source.shipment !== movement.sourceId ||
            source.item !== movement.item ||
            source.unit !== movement.unit ||
            order.item !== movement.item ||
            order.unit !== movement.unit)
            throw new Error('Shipment cost lineage is incomplete');
        const relieved = scaleRelief({
            ...effect,
            complete: replay.items.get(movement.item)?.complete === true &&
                replay.items.get(movement.item)?.landedComplete !== false,
        }, fraction(-1n));
        append(shipmentLines, movement.sourceLine, relieved);
        append(shipments, source.shipment, relieved);
        append(orderLines, source.orderLine, relieved);
        append(orders, order.order, relieved);
    }
    return { shipmentLines, shipments, orderLines, orders };
}
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function relievedCostFigures(cost) {
    const pools = [...cost.pools]
        .filter(([, p]) => p.quantity.n || p.value.n)
        .sort(([a], [b]) => compare(a, b));
    return {
        cost_of_goods: cost.complete
            ? pools
                .map(([currency, pool]) => `${currency} ${display(pool.value, 2)}`)
                .join(' · ') || '0.00'
            : null,
        cost_unvalued_quantity: cost.complete
            ? display(cost.unvalued, 18, true)
            : null,
        cost_coverage: !cost.complete
            ? 'Unstated: incomplete cost coverage'
            : cost.quantity.n === 0n
                ? 'No net shipped quantity'
                : cost.unvalued.n !== 0n
                    ? 'Unvalued quantity'
                    : pools.length > 1
                        ? 'Multiple cost currencies'
                        : 'Fully valued',
    };
}
/** A margin needs all units valued in the document currency; zero known cost counts. */
export function productMargin(cost, currency, revenue) {
    if (!cost.complete ||
        cost.unvalued.n !== 0n ||
        revenue === null ||
        cost.quantity.n <= 0n)
        return null;
    let value = zero;
    for (const [poolCurrency, pool] of cost.pools) {
        if (pool.quantity.n === 0n && pool.value.n === 0n)
            continue;
        if (poolCurrency !== currency)
            return null;
        value = add(value, pool.value);
    }
    return `${currency} ${display(add(revenue, neg(value)), 2)}`;
}
export function shippedProductRevenue(order, sources, costs) {
    let revenue = zero;
    for (const [id, source] of sources) {
        if (source.order !== order)
            continue;
        const cost = costs.get(id);
        if (!cost || cost.quantity.n === 0n)
            continue;
        const amounts = lineAmounts({
            quantity: display(cost.quantity, 18, true),
            unitPrice: source.unitPrice,
            discountPercent: source.discountPercent,
            taxRatePercent: undefined,
        });
        if (!amounts)
            return null;
        revenue = add(revenue, fraction(amounts.amountCents, 100n));
    }
    return revenue;
}
/** Live invoice quantities consume net shipment coverage per order line, not FIFO cost layers. */
export function deriveInvoiceCosts(invoices, lines, shipped) {
    const used = new Map();
    const result = new Map();
    for (const invoice of [...invoices].sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id))) {
        if (!invoice.live)
            continue;
        let cost = emptyRelief();
        let revenue = zero;
        let coverage = null;
        const billedLines = lines.filter((l) => l.invoice === invoice.id);
        if (!billedLines.length) {
            cost = { ...cost, complete: false };
            coverage = 'Unstated: live invoice lines are absent';
        }
        for (const line of billedLines) {
            const quantity = exact(line.quantity);
            if (quantity.n <= 0n)
                throw new Error('Invalid invoice cost quantity');
            const available = shipped.get(line.orderLine);
            const consumed = add(used.get(line.orderLine) ?? zero, quantity);
            used.set(line.orderLine, consumed);
            const amount = exact(line.amount);
            if (amount.n < 0n)
                throw new Error('Invalid invoice product amount');
            revenue = add(revenue, amount);
            if (!available ||
                available.quantity.n <= 0n ||
                add(available.quantity, neg(consumed)).n < 0n) {
                coverage = 'Unstated: billed above net shipped quantity';
                cost = { ...cost, complete: false };
            }
            else
                cost = sumRelief(cost, scaleRelief(available, divide(quantity, available.quantity)));
        }
        result.set(invoice.id, { cost, revenue, coverage });
    }
    return result;
}
