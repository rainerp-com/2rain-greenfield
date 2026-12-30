"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ModelItem = void 0;
exports.modelSplit = modelSplit;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const reduce = (n, d) => {
    const g = gcd(n < 0n ? -n : n, d) || 1n;
    return [n / g, d / g];
};
const plus = ([a, b], [c, d]) => reduce(a * d + c * b, b * d);
const times = ([a, b], n, d) => reduce(a * n, b * d);
const halfUp = ([n, d]) => (2n * n + d) / (2n * d);
class ModelItem {
    onHand = 0n;
    cents = 0n;
    events = [];
    /** `unitCost` in ten-thousandths of a dollar. */
    receive(id, quantity, unitCost, day) {
        const cents = halfUp([quantity * unitCost, 100n]);
        const line = { id, quantity, unitCost, cents, sent: 0n, sentCents: 0n };
        this.onHand += quantity;
        this.cents += cents;
        this.events.push({ kind: 'in', line, day });
        return line;
    }
    take(quantity, day) {
        const cents = quantity === this.onHand
            ? this.cents
            : halfUp([this.cents * quantity, this.onHand]);
        const slip = { quantity, cents, back: 0n, backCents: 0n };
        this.onHand -= quantity;
        this.cents -= cents;
        this.events.push({ kind: 'out', slip, day });
        return slip;
    }
    putBack(slip, part, day) {
        const due = halfUp([slip.cents * (slip.back + part), slip.quantity]);
        const cents = due - slip.backCents;
        slip.back += part;
        slip.backCents = due;
        this.onHand += part;
        this.cents += cents;
        this.events.push({ kind: 'back', slip, part, day });
        return cents;
    }
    /** Goods of one arrival leave at its own cents: what stays of it is its quantity at its cost, rounded once. */
    leaving(line, part) {
        const stays = line.quantity - line.sent - part;
        return line.cents - line.sentCents - halfUp([stays * line.unitCost, 100n]);
    }
    /** Whether the rest could be stated: never less than nothing, and nothing on no goods. */
    sound(units, cents) {
        return units > 0n ? cents >= 0n : units === 0n && cents === 0n;
    }
    send(line, part, day) {
        const cents = this.leaving(line, part);
        line.sent += part;
        line.sentCents += cents;
        this.onHand -= part;
        this.cents -= cents;
        this.events.push({ kind: 'sent', line, part, day });
        return cents;
    }
    /** Goods taken since this place in the book that are not all back. */
    outSince(place) {
        return this.events
            .slice(place)
            .some((e) => e.kind === 'out' && e.slip.back < e.slip.quantity);
    }
    /**
     * The cents of `share`, added to `line` now, that are still in stock. Each
     * unit in stock carries alike; a unit taken carries its part out and brings
     * it back; goods sent to the supplier carry nothing, and when nothing is
     * left in stock the rest belongs to the units that are out.
     */
    staying(line, share) {
        let held = 0n;
        let stays = [0n, 1n];
        const out = new Map();
        const minus = (a, b) => plus(a, [-b[0], b[1]]);
        for (const event of this.events) {
            if (event.kind === 'in') {
                held += event.line.quantity;
                if (event.line.id === line)
                    stays = [share, 1n];
            }
            else if (event.kind === 'out') {
                const { quantity } = event.slip;
                const carries = times(stays, quantity, held);
                stays = minus(stays, carries);
                out.set(event.slip, { units: quantity, carries });
                held -= quantity;
            }
            else if (event.kind === 'back') {
                const of = out.get(event.slip);
                const brings = times(of.carries, event.part, of.units);
                stays = plus(stays, brings);
                of.carries = minus(of.carries, brings);
                of.units -= event.part;
                if (!of.units)
                    out.delete(event.slip);
                held += event.part;
            }
            else
                held -= event.part;
            if (held === 0n && stays[0] > 0n) {
                const units = [...out.values()].reduce((sum, o) => sum + o.units, 0n);
                for (const of of out.values())
                    of.carries = plus(of.carries, times(stays, of.units, units));
                stays = [0n, 1n];
            }
        }
        return halfUp(stays);
    }
}
exports.ModelItem = ModelItem;
/** Whole cents by largest remainder; equal remainders to the earlier line. */
function modelSplit(total, weights) {
    const whole = weights.reduce((a, b) => a + b, 0n);
    const parts = weights.map((w, at) => ({
        at,
        base: (total * w) / whole,
        rest: (total * w) % whole,
    }));
    let open = total - parts.reduce((a, p) => a + p.base, 0n);
    for (const part of [...parts].sort((a, b) => a.rest === b.rest ? a.at - b.at : a.rest > b.rest ? -1 : 1))
        if (open > 0n) {
            part.base += 1n;
            open -= 1n;
        }
    return parts.map((p) => p.base);
}
