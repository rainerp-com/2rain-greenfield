"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.billable = exports.neverAbove = void 0;
exports.after = after;
exports.afterwards = afterwards;
exports.standIn = standIn;
exports.walk = walk;
const credited = (m, claim, but) => m.credits
    .filter((c) => c.live && c.claim === claim && c.at !== but)
    .reduce((n, c) => n + c.quantity, 0);
/** A live claim, less its credits, is more than its slip has out. */
const over = (m, claim, but) => {
    const c = m.claims[claim];
    return c.live && c.quantity - credited(m, claim, but) > m.slips[c.slip];
};
const liveOn = (m, slip) => m.claims.findIndex((c) => c.live && c.slip === slip);
/**
 * The truth: of what is live now, no press billed more than was out then. Goods
 * that come back later make a bill too high, but nobody billed them twice.
 */
const neverAbove = (m) => m.claims.every((last, k) => !last.live ||
    m.claims
        .slice(0, k + 1)
        .reduce((n, c, at) => n + (c.live ? c.quantity - credited(m, at) : 0), 0) <= last.seen.reduce((n, out) => n + out, 0));
exports.neverAbove = neverAbove;
/** Nothing live is more than what is out, and all that is out is claimed. */
const billable = (m) => m.claims.every((_, k) => !over(m, k)) &&
    m.slips.every((out, slip) => out === 0 || liveOn(m, slip) >= 0);
exports.billable = billable;
/** The state after one step, or undefined when it is refused. */
function after(m, step) {
    const edits = m.edits ?? 0;
    switch (step.kind) {
        case 'ship':
            return { ...m, edits: edits + 1, slips: [...m.slips, step.quantity] };
        case 'edit':
            return { ...m, edits: edits + 1, ordered: step.ordered };
        case 'back':
            return {
                ...m,
                slips: m.slips.map((out, k) => k === step.slip ? out - step.quantity : out),
            };
        case 'issue': {
            const drafts = m.claims.filter((c) => c.live && !c.issued);
            if (!drafts.length ||
                drafts.some((c) => c.edits !== edits || c.quantity > m.slips[c.slip]))
                return undefined;
            const bill = 1 + Math.max(0, ...m.claims.map((c) => c.bill));
            return {
                ...m,
                claims: m.claims.map((c) => drafts.includes(c) ? { ...c, issued: true, bill } : c),
            };
        }
        case 'press': {
            const gone = (c) => c.live && !c.issued && m.slips[c.slip] === 0;
            const old = (c) => c.live &&
                !c.issued &&
                !gone(c) &&
                (c.edits !== edits || c.quantity !== m.slips[c.slip]);
            const fresh = m.slips.flatMap((out, slip) => {
                const at = liveOn(m, slip);
                return out > 0 && (at < 0 || old(m.claims[at])) ? [slip] : [];
            });
            // Goods on an issued bill came back and nobody credited or voided it.
            const blocked = m.claims.some((c, k) => c.issued && over(m, k));
            const drafted = blocked ? [] : fresh;
            if (!drafted.length && !m.claims.some(gone))
                return undefined;
            return {
                ...m,
                claims: [
                    ...m.claims.map((c) => gone(c) || (!blocked && old(c)) ? { ...c, live: false } : c),
                    ...drafted.map((slip) => ({
                        slip,
                        quantity: m.slips[slip],
                        issued: false,
                        live: true,
                        edits,
                        bill: 0,
                        seen: m.slips,
                    })),
                ],
            };
        }
        case 'credit': {
            const claim = liveOn(m, step.slip);
            const c = m.claims[claim];
            return !c?.issued || step.quantity > c.quantity - credited(m, claim)
                ? undefined
                : {
                    ...m,
                    credits: [
                        ...m.credits,
                        {
                            at: step.at,
                            claim,
                            quantity: step.quantity,
                            live: true,
                        },
                    ],
                };
        }
        case 'voidCredit': {
            const c = m.credits.find((x) => x.at === step.credit && x.live);
            if (!c)
                return undefined;
            const next = {
                ...m,
                credits: m.credits.map((x) => (x === c ? { ...x, live: false } : x)),
            };
            return (0, exports.neverAbove)(next) ? next : undefined;
        }
        case 'voidBill': {
            const bill = m.claims[liveOn(m, step.slip)];
            if (!bill?.issued ||
                m.claims.some((c, k) => c.bill === bill.bill && credited(m, k) > 0))
                return undefined;
            return {
                ...m,
                claims: m.claims.map((c) => c.issued && c.bill === bill.bill ? { ...c, live: false } : c),
            };
        }
    }
}
/**
 * A void may be refused although it would have done no harm: goods of its bill
 * line are back without it, and something else of the order line is billed.
 * Voiding that other bill opens the way. Nothing else is refused without need.
 */
const carefully = (m, step) => {
    if (step.kind !== 'voidCredit')
        return false;
    const c = m.credits.find((x) => x.at === step.credit && x.live);
    return (!!c &&
        over(m, c.claim, c.at) &&
        m.claims.some((x, k) => x.live && k !== c.claim));
};
/**
 * The states that agree with what was accepted. One step alone must be
 * answered as the model answers it. Of two at once either may come first, and
 * one that met the other half way may be refused and changes nothing.
 */
function afterwards(model, steps, accepted) {
    const orders = steps.length > 1
        ? [
            [0, 1],
            [1, 0],
        ]
        : [[0]];
    return orders.flatMap((order) => {
        let m = model;
        for (const k of order) {
            const next = after(m, steps[k]);
            if (accepted[k]) {
                if (!next)
                    return [];
                m = next;
            }
            else if (next && steps.length === 1 && !carefully(m, steps[k]))
                return [];
        }
        return [m];
    });
}
/**
 * One credit stands in for another, and both are voided: the second void would
 * leave 10 billed for 8. Every size of it is refused at the void that does it.
 */
function* standIn(model, back = 2) {
    yield [{ kind: 'ship', quantity: 7 }];
    yield [{ kind: 'press' }];
    yield [{ kind: 'issue' }];
    yield [{ kind: 'back', slip: 0, quantity: back }];
    yield [{ kind: 'credit', slip: 0, quantity: back, at: 101 }];
    yield [{ kind: 'ship', quantity: 3 }];
    yield [{ kind: 'press' }];
    yield [{ kind: 'issue' }];
    yield [{ kind: 'credit', slip: 0, quantity: back, at: 102 }];
    yield [{ kind: 'voidCredit', credit: 101 }];
    yield [{ kind: 'voidCredit', credit: 102 }];
    // Without the bill that took its place the same void goes through.
    if (model().credits.some((c) => c.at === 102 && c.live)) {
        yield [{ kind: 'voidBill', slip: 1 }];
        yield [{ kind: 'voidCredit', credit: 102 }];
    }
}
/** `length` turns from a fixed seed, each of one step or of two at once. */
function* walk(seed, length, model) {
    let state = seed * 2_654_435_761;
    const below = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 1) >>> 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const pick = (all) => all[below(all.length)];
    let made = 0;
    const steps = (m) => {
        const issued = m.claims.filter((c) => c.live && c.issued);
        const out = m.slips.flatMap((n, slip) => (n > 0 ? [slip] : []));
        const back = out.length ? pick(out) : undefined;
        return [
            { kind: 'press' },
            { kind: 'press' },
            ...(m.claims.some((c) => c.live && !c.issued)
                ? [{ kind: 'issue' }, { kind: 'issue' }]
                : []),
            ...(back === undefined
                ? []
                : [
                    {
                        kind: 'back',
                        slip: back,
                        quantity: 1 + below(m.slips[back]),
                    },
                ]),
            ...(issued.length
                ? [1, 2].map(() => {
                    const c = pick(issued);
                    made += 1;
                    return {
                        kind: 'credit',
                        slip: c.slip,
                        quantity: 1 + below(Math.min(3, c.quantity) + 1),
                        at: made,
                    };
                })
                : []),
            ...(issued.length
                ? [{ kind: 'voidBill', slip: pick(issued).slip }]
                : []),
            ...m.credits
                .filter((c) => c.live)
                .map((c) => ({ kind: 'voidCredit', credit: c.at })),
        ];
    };
    const owed = (m) => m.ordered - m.slips.reduce((n, q) => n + q, 0);
    yield [{ kind: 'ship', quantity: 4 }];
    yield [{ kind: 'press' }];
    yield [{ kind: 'issue' }];
    for (let k = 3; k < length; k += 1) {
        const m = model();
        if (owed(m) > 0 && below(4) === 0) {
            yield [{ kind: 'ship', quantity: 1 + below(Math.min(4, owed(m))) }];
            continue;
        }
        if (below(12) === 0) {
            yield [{ kind: 'edit', ordered: 10 + below(4) }];
            continue;
        }
        const all = steps(m);
        const first = pick(all);
        const other = pick(all);
        const slipOf = (s) => (s.kind === 'back' ? s.slip : undefined);
        yield below(2) === 0 &&
            (other !== first || first.kind === 'press') &&
            (slipOf(first) === undefined || slipOf(first) !== slipOf(other))
            ? [first, other]
            : [first];
    }
}
