"use strict";
/**
 * SCHED-SPREAD-1: an independent reference for Spread (design §11 oracle 1).
 * Written from the design text, not from `packages/domain/src/schedules/spread.ts`:
 * days come from `Date.UTC`, every quantity is an exact rational, and the
 * floor is taken once per cumulative. It shares no code with Spread.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.Q = void 0;
exports.oracleMonthEnds = oracleMonthEnds;
exports.oracleEqualPeriods = oracleEqualPeriods;
exports.oracleDaily = oracleDaily;
exports.oracleDecliningBalance = oracleDecliningBalance;
exports.oracleReleases = oracleReleases;
exports.oracleAddDays = oracleAddDays;
/** An exact rational with a positive denominator. */
class Q {
    n;
    d;
    constructor(n, d = 1n) {
        if (d === 0n)
            throw new Error('zero denominator');
        if (d < 0n)
            [n, d] = [-n, -d];
        const g = gcd(n < 0n ? -n : n, d);
        this.n = n / g;
        this.d = d / g;
    }
    plus(o) {
        return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
    }
    minus(o) {
        return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
    }
    times(o) {
        return new Q(this.n * o.n, this.d * o.d);
    }
    over(o) {
        return new Q(this.n * o.d, this.d * o.n);
    }
    gt(o) {
        return this.n * o.d > o.n * this.d;
    }
    floor() {
        const q = this.n / this.d;
        return this.n < 0n && q * this.d !== this.n ? q - 1n : q;
    }
}
exports.Q = Q;
function gcd(a, b) {
    while (b)
        [a, b] = [b, a % b];
    return a === 0n ? 1n : a;
}
const q = (n, d = 1n) => new Q(BigInt(n), BigInt(d));
const DAY = 86_400_000;
const utc = (date) => {
    const [y, m, d] = date.split('-').map(Number);
    const value = Date.UTC(2000, m - 1, d);
    // Date.UTC maps years 0-99 to 1900+; set the year explicitly.
    const at = new Date(value);
    at.setUTCFullYear(y);
    return at.getTime() / DAY;
};
const iso = (day) => {
    const at = new Date(day * DAY);
    return `${String(at.getUTCFullYear()).padStart(4, '0')}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`;
};
const lastOfMonth = (y, m0) => {
    const at = new Date(0);
    at.setUTCFullYear(y, m0 + 1, 0);
    return at.getTime() / DAY;
};
/** Month ends from the start's month for `count` months. */
function oracleMonthEnds(start, count) {
    const [y, m] = start.split('-').map(Number);
    return Array.from({ length: count }, (_, k) => iso(lastOfMonth(y, m - 1 + k)));
}
function oracleEqualPeriods(total, start, n) {
    return oracleMonthEnds(start, n).map((through, k) => ({
        through,
        cumulative: q(total)
            .times(q(k + 1, n))
            .floor(),
    }));
}
function oracleDaily(total, start, end) {
    const s = utc(start);
    const last = utc(end) - 1;
    const days = utc(end) - s;
    const out = [];
    const [y, m] = start.split('-').map(Number);
    for (let k = 0;; k += 1) {
        const day = Math.min(lastOfMonth(y, m - 1 + k), last);
        out.push({
            through: iso(day),
            cumulative: q(total)
                .times(q(day - s + 1, days))
                .floor(),
        });
        if (day === last)
            return out;
    }
}
/** Declining balance by the design text, rationals throughout. */
function oracleDecliningBalance(input) {
    const base = input.cost - input.salvage;
    const throughs = oracleMonthEnds(input.start, input.life);
    const out = [];
    let switched;
    let opening = q(input.cost);
    // monthlyCompound: the remaining value B_k = cost x (1 - rate/12)^k, carried.
    const keep = q(1).minus(input.rate.over(q(12)));
    let remainingValue = q(input.cost);
    for (let k = 1; k <= input.life; k += 1) {
        const before = out[k - 2] ?? 0n;
        if ((k - 1) % 12 === 0)
            opening = q(input.cost - before);
        let c;
        if (switched) {
            c =
                switched.at +
                    q(base - switched.at)
                        .times(q(k - switched.from + 1, input.life - switched.from + 1))
                        .floor();
        }
        else {
            if (input.formula === 'monthlyCompound')
                remainingValue = remainingValue.times(keep);
            const yearStart = q(input.cost).minus(opening).floor();
            let value = input.formula === 'yearlyOpeningValue'
                ? q(yearStart).plus(opening.times(input.rate).times(q(((k - 1) % 12) + 1, 12)))
                : q(input.cost).minus(remainingValue);
            if (value.gt(q(base)))
                value = q(base);
            c = value.floor();
            const straight = q(base - before, input.life - k + 1);
            if (input.switchToStraightLine && straight.gt(q(c - before))) {
                switched = { from: k, at: before };
                c = before + straight.floor();
            }
        }
        if (k === input.life)
            c = base;
        out.push(c);
    }
    return out.map((cumulative, i) => ({ through: throughs[i], cumulative }));
}
/** Releases (design §2.3): the cumulative is floor(T x released so far / q). */
function oracleReleases(total, denominator, releases) {
    let released = q(0);
    return releases.map((release) => {
        released = released.plus(q(release.numerator, denominator));
        return {
            through: release.through,
            cumulative: q(total).times(released).floor(),
        };
    });
}
/** A civil date `days` after `date` (Date.UTC arithmetic). */
function oracleAddDays(date, days) {
    return iso(utc(date) + days);
}
