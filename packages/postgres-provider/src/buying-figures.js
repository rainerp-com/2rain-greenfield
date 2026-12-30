/**
 * BUY-FROM-LIST-1 and MADE-PLAN-1: the arithmetic of what must be bought or
 * made, over the figures of the stock lists. What is read beside them, and the
 * one press that makes the drafts, are in `buying-orders.ts`; the lists and
 * the acts over their ticked rows in `buying-needs.ts`.
 */
import { exactDecimal, exactUnits, itemFlowFigureIds, MadePlanRefusal, partsFor, planMade, proposedQuantity, } from '../../canonical-model/src/index.js';
/** Items of one company looked at. More are never left out in silence. */
export const MOST_ITEMS = 2000;
const text = (value) => typeof value === 'string' && value !== '' ? value : null;
const plain = (value) => value === null ? null : exactDecimal(exactUnits(value));
/** A row of either stock list, by the figures both compute alike; null when
 * a figure is not there, so nothing is worked out from a guess. */
export function buyingItem(record, list, namespace) {
    const ids = itemFlowFigureIds(namespace, list);
    const value = (id) => text(record.values[id]);
    const field = (local) => value(`${namespace}:field.item_${local}`);
    const usable = value(ids.usable);
    const projected = value(ids.projected);
    if (usable === null || projected === null)
        return null;
    return {
        itemId: record.recordId,
        sku: field('sku') ?? '',
        name: field('name') ?? 'Item without a name',
        unit: field('base_unit') ?? '',
        usable: plain(usable),
        onOrder: plain(value(ids.onOrder) ?? value(ids.incoming) ?? '0'),
        promised: plain(value(ids.committed) ?? value(ids.openDemand) ?? '0'),
        projected: plain(projected),
        minimum: plain(value(`${namespace}:list_figure.${list}_reorder_point`)),
        upTo: plain(field('reorder_up_to')),
    };
}
export function buyingRow(item, facts) {
    // The worklist reads an open line in another unit as if it were in the item's
    // own; here it counts for what it is.
    const more = (figure) => exactDecimal(exactUnits(figure) + exactUnits(facts.onOrderMore));
    const counted = {
        ...item,
        onOrder: more(item.onOrder),
        projected: more(item.projected),
    };
    return {
        ...counted,
        facts,
        // Beside a line nobody can count, no quantity is known to be missing.
        proposed: facts.uncounted.length
            ? '0'
            : proposedQuantity({ ...counted, drafted: facts.drafted }),
        supplierId: facts.preferredSupplierId ?? facts.suppliers[0]?.supplierId ?? null,
    };
}
/** "3 EA", or "6 of 10 EA" when the other four arrived already. */
export const lineCount = (line, unit) => `${line.quantity}${line.ordered === undefined ? '' : ` of ${line.ordered}`}${unit ? ` ${unit}` : ''}`;
/** "1 BOX on Order 5": the lines nobody can count in the item's own unit. */
export const uncountedWords = (lines) => lines.map((l) => `${lineCount(l, l.unit)} on ${l.order}`).join(', ');
/** Why an item is not proposed, or null. */
export const notProposed = ({ name, unit, facts }) => facts.uncounted.length
    ? `${name} is not proposed: ${uncountedWords(facts.uncounted)} cannot be counted in ${unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
    : null;
/** Why no price stands beside a line yet. */
export const noPriceWords = (supplier) => supplier?.noPrice === 'otherUnit'
    ? 'Bought from this supplier only in another unit: type the price of one'
    : supplier?.noPrice === 'notShown'
        ? 'The last order from this supplier shows you no price'
        : 'No price from this supplier yet';
/** The plan over the worklist's figures, or the sentence that stands instead. */
export function madePage(items, facts, read, into) {
    if ('refused' in read)
        return read;
    const own = [...items.values()].map((item) => {
        const fact = facts.get(item.itemId);
        const row = buyingRow(item, fact);
        return {
            itemId: item.itemId,
            name: item.name,
            usable: item.usable,
            onOrder: row.onOrder,
            promised: exactDecimal(exactUnits(item.promised) +
                exactUnits(read.promisedMore.get(item.itemId) ?? '0')),
            drafted: fact.drafted,
            leadDays: fact.leadTimeDays,
            uncounted: read.uncounted.get(item.itemId) ??
                (fact.uncounted.length ? uncountedWords(fact.uncounted) : null),
            stocked: item.stocked,
        };
    });
    try {
        const planned = planMade({ ...read, items: own });
        return {
            rows: new Map(planned.map((plan) => [
                plan.itemId,
                {
                    plan,
                    item: items.get(plan.itemId),
                    facts: facts.get(plan.itemId),
                },
            ])),
            parts: (listId, quantity) => partsFor(read.lists, listId, quantity, into.partPlaces).map((p) => {
                const item = items.get(p.itemId);
                return {
                    itemId: p.itemId,
                    item: (item?.name ?? 'An item').slice(0, 240),
                    unit: item?.unit ?? '',
                    quantity: p.quantity,
                };
            }),
        };
    }
    catch (error) {
        if (error instanceof MadePlanRefusal)
            return { refused: error.message };
        throw error;
    }
}
export const itemName = ({ item }) => item.sku ? `${item.sku} · ${item.name}` : item.name;
/** The latest day, or why there is none; a day that is gone is said to be. */
export function latestWords({ plan, item }, today) {
    if (plan.missing === '0')
        return '—';
    const part = plan.undated !== '0' && plan.undated !== plan.missing
        ? `; ${plan.undated} of it has no day`
        : '';
    if (plan.latest !== null)
        return `${plan.latest}${plan.latest < today ? ' (late)' : ''}${part}`;
    return plan.noDay === 'noLead'
        ? `Not known: ${item.name} has no lead time. Needed by ${plan.neededBy}${part}`
        : 'Not known: no day is given';
}
export const unclearWords = ({ plan, item }) => plan.unclear === null
    ? ''
    : plan.unclear.kind === 'lists'
        ? `${item.name} has more than one parts list: ${plan.unclear.names.map((n) => `“${n}”`).join(', ')}. Mark one as the default, or archive the others.`
        : plan.unclear.kind === 'unit'
            ? `${plan.unclear.line} cannot be counted in ${item.unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
            : `${item.name} is not kept in stock, so it is not planned.`;
/** What a person read of one row: anything else, and nothing is made of it. */
export const planBasis = ({ plan }, page) => [
    plan.act,
    plan.missing,
    plan.neededBy ?? '',
    plan.latest ?? '',
    plan.unclear?.kind ?? '',
    plan.listId === null
        ? ''
        : page
            .parts(plan.listId, '1')
            .map((p) => `${p.itemId}:${p.quantity}`)
            .join(','),
].join('/');
/** A row of the plan as "Order from this list" reads one. */
export const plannedRow = (made, page) => ({
    ...buyingRow(made.item, made.facts),
    proposed: made.plan.unclear ? '0' : made.plan.missing,
    planned: planBasis(made, page),
});
