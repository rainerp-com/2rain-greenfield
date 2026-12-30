/**
 * QUANTITY-1: the one account of a record's line: asked, booked, taken, put
 * back, billed, credited, still to take, still to bill, still to order. Pure:
 * it writes and decides nothing. `line-account-read.ts` fills it.
 *
 * One meaning each:
 * - asked      what the line orders now;
 * - booked     what live holds keep for the line, not yet taken;
 * - taken      what confirmed slips took of the item the line names now, what
 *              came back included;
 * - putBack    what of that is back in stock; `out` is taken less putBack;
 * - closed     what came back and is not sent again;
 * - billed     what live bills, draft and issued, charge for of those slips;
 *              what credit notes take back is not off it;
 * - credited   what issued credit notes take back of that BY QUANTITY. One
 *              without a quantity is money given back with no goods named: it
 *              is in `moneyBack`, in cents, and settles no goods;
 * - overBilled billed, not credited, and back in stock: a credit is due;
 * - kept       credited, and never came back: out, and no button bills it again;
 * - toTake     asked less out less closed; below zero, that much is to put back;
 * - toBill     out, and on no live bill;
 * - toOrder    what `stillToOrder` (ordered-for.ts) says, never a second rule.
 *
 * So, whatever happened: out = billed - credited - overBilled + kept + toBill.
 *
 * A figure that is not known says why and is never 0. A line billed whole has
 * no billed quantity. Quantities of two units are never added or compared:
 * slips count in the item's base unit, so once something was taken for a line in
 * another unit, what is still to take is not known.
 */
import { decimalUnits, lineStockPosition, unitsDecimal, } from './line-stock.js';
import { stillToOrder } from './ordered-for.js';
import { loweredCredits, openAmounts, } from './return-credit.js';
const above0 = (units) => (units > 0n ? units : 0n);
/** A stored decimal arrives at its column's scale; its value is kept. */
const units = (value) => decimalUnits(value.includes('.') ? value.replace(/\.?0+$/u, '') : value);
const sum = (all, of) => all.reduce((total, one) => total + of(one), 0n);
const backOf = (line) => units(line.returned ? line.quantity : (line.returnedQuantity ?? '0'));
const outOf = (line) => line.moved === undefined
    ? units(line.quantity) - backOf(line)
    : units(line.moved);
const creditedOf = (claim) => sum(claim.credits, (c) => (c.quantity === null ? 0n : units(c.quantity)));
/** The live bill lines of one record line, for the one rule about credits
 * without a quantity (`loweredCredits`). */
const billedLines = (claims) => claims.map((claim) => ({
    lineId: claim.billLineId,
    invoiceId: '',
    quantity: claim.quantity === null ? null : units(claim.quantity),
    cents: BigInt(claim.amountMinor ?? '0'),
    credits: claim.credits.map((stored) => ({
        stored,
        quantity: stored.quantity === null ? null : units(stored.quantity),
        cents: BigInt(stored.amountMinor),
        issued: stored.at,
    })),
}));
/** The account of every line, in the order the lines are given. */
export function lineAccounts(facts) {
    const taken = facts.slipLines.filter((s) => s.slipState === 'taken');
    // Take's own rule says which slips are this line's, and what it still owes.
    const position = new Map(lineStockPosition(facts.lines, taken).lines.map((p) => [p.lineId, p]));
    return facts.lines.map((line) => {
        const base = line.baseUnit;
        const other = line.unit !== null && line.unit !== '' && line.unit !== base;
        const known = (from, quantity, unit = base) => ({ quantity: unitsDecimal(quantity), unit, from });
        const not = (from, why) => ({
            quantity: null,
            why,
            from,
        });
        const ofLine = taken.filter((s) => s.hostLineId === line.lineId);
        const mine = ofLine.filter((s) => s.itemId === line.itemId);
        const strays = ofLine.filter((s) => s.itemId !== line.itemId);
        const read = mine.every((s) => s.moved !== undefined)
            ? 'movements'
            : 'slips';
        const claims = facts.claims?.filter((c) => c.lineId === line.lineId);
        const whole = claims?.some((c) => c.slipLineId === null) ?? false;
        const claimOf = (slip) => claims?.filter((c) => c.slipLineId === slip.slipLineId) ?? [];
        /** Of one slip line: charged for, less what was credited of it. */
        const charged = (slip) => sum(claimOf(slip), (c) => units(c.quantity ?? '0') - creditedOf(c));
        const bills = (from, of) => !claims
            ? not(from, 'notShown')
            : whole
                ? not(from, 'billedWhole')
                : known(from, of());
        // A bill of the whole line names no goods: what it charges for of any
        // item, and what was given back of it, is not known.
        const named = claims && !whole ? claims : undefined;
        const billed = named && billedLines(named);
        return {
            lineId: line.lineId,
            lineNumber: line.lineNumber,
            asked: known('line', units(line.quantity ?? '0'), line.unit ?? base),
            booked: facts.holds === null
                ? not('holds', 'notShown')
                : known('holds', units(facts.holds.get(line.lineId) ?? '0')),
            taken: known('slips', sum(mine, (s) => units(s.quantity))),
            putBack: known('slips', sum(mine, backOf)),
            out: known(read, sum(mine, outOf)),
            closed: known('slips', sum(mine, (s) => units(s.notAgain ?? '0'))),
            // Nothing taken: all it asks, in its own unit, and nothing was mixed.
            toTake: other && mine.length
                ? not('slips', 'otherUnit')
                : known('slips', units(position.get(line.lineId).outstanding), other ? line.unit : base),
            billed: bills('bills', () => sum(mine.flatMap(claimOf), (c) => units(c.quantity ?? '0'))),
            credited: bills('credits', () => sum(mine.flatMap(claimOf), creditedOf)),
            overBilled: bills('bills', () => sum(mine, (s) => above0(charged(s) - outOf(s)))),
            kept: bills('credits', () => sum(mine, (s) => claimOf(s).length ? above0(outOf(s) - charged(s)) : 0n)),
            // A slip line is billed once: with a live bill nothing of it is left.
            toBill: bills(read, () => sum(mine, (s) => (claimOf(s).length ? 0n : above0(outOf(s))))),
            moneyBack: billed
                ? sum(openAmounts(billed).filter((a) => a.left > 0n), (a) => a.left)
                : null,
            lowered: billed ? loweredCredits(billed) : null,
            apart: {
                out: unitsDecimal(sum(strays, outOf)),
                billed: named ? unitsDecimal(sum(strays, charged)) : null,
                overBilled: named
                    ? unitsDecimal(sum(strays, (s) => above0(charged(s) - outOf(s))))
                    : null,
            },
        };
    });
}
/**
 * What each line still has to be ordered. Lines share free stock, so it is
 * asked of all of them at once; the rule is `stillToOrder`'s. A line whose
 * need or holds are not known has no answer.
 */
export function accountsToOrder(accounts, about, free) {
    const asked = accounts.map((account) => {
        const at = about.get(account.lineId);
        if (!at)
            return 'notShown';
        const owed = at.fromStock ? account.toTake : undefined;
        if (owed?.quantity === null)
            return owed.why;
        if (account.booked.quantity === null)
            return account.booked.why;
        // What is held, free and on order counts in the item's base unit.
        if (owed && owed.unit !== account.booked.unit)
            return 'otherUnit';
        return {
            fromStock: at.fromStock,
            owed: owed?.quantity ?? at.toCome ?? '0',
            held: account.booked.quantity,
            orders: at.orders,
            shelf: at.shelf,
        };
    });
    const answers = stillToOrder(asked.flatMap((one) => (typeof one === 'string' ? [] : [one])), free);
    let at = 0;
    return asked.map((one, k) => typeof one === 'string'
        ? { quantity: null, why: one, from: 'orders' }
        : {
            quantity: answers[at++],
            unit: accounts[k].toTake.quantity === null
                ? null
                : accounts[k].toTake.unit,
            from: 'orders',
        });
}
