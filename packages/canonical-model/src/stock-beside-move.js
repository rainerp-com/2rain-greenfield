import { stockOfType } from './record-fact.js';
const ruleOf = (effect) => effect.kind === 'transitionStateEffect'
    ? effect.conditions?.find((c) => c.nobodyHas && c.stockLeaves)
    : undefined;
export function stockBesideMove(operations, given) {
    const move = given;
    if (move.kind !== 'transitionStateEffect')
        return null;
    const own = ruleOf(move);
    // The moves by which it got to where this one starts.
    const away = own
        ? [own]
        : operations.flatMap((operation) => {
            const { lifecycle, effect } = operation;
            const rule = lifecycle !== 'retired' &&
                effect?.entity?.targetId === move.entity?.targetId &&
                effect?.stateFieldId === move.stateFieldId &&
                effect?.toStateId === move.fromStateId
                ? ruleOf(effect)
                : undefined;
            return rule ? [rule] : [];
        });
    if (!away.length)
        return null;
    const stock = stockOfType(operations, move.entity?.targetId ?? '');
    if (!stock)
        return null;
    const slips = new Set(away.map((rule) => rule.stockLeaves));
    return {
        way: own ? 'leaves' : 'after',
        by: slips.size === 1 ? [...slips][0] : null,
        item: stock.item,
        location: stock.location,
    };
}
const SLIPS = {
    sale: 'slip of the sale',
    adjustment: 'stock adjustment of -1',
    either: 'slip (that of the sale, or else a stock adjustment of -1)',
};
/**
 * Nothing links a slip to the thing, and any kind of slip may have taken it out:
 * so it is never said that one is missing or is there. `item` and `place` are null for a person who may not read them.
 */
export function stockBesideMoveWords({ way, by }, subject, move, item, place) {
    const slip = SLIPS[by ?? 'either'];
    const what = `${subject} is also stock${item ? `: 1 of ${item}` : ''}${place ? `${item ? '' : ':'} kept at ${place} by its own record` : ''}.`;
    return way === 'leaves'
        ? `${what} “${move}” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a ${slip}. If one has, do not make a second.`
        : `${what} “${move}” changes no stock. Only if the thing itself comes back with this, and a slip took it out, reverse that slip. If it stays away, leave the stock as it is.`;
}
