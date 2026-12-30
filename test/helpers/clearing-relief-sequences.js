"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEQUENCES = void 0;
exports.checkReliefSequences = checkReliefSequences;
const strict_1 = __importDefault(require("node:assert/strict"));
const clearing_relief_js_1 = require("../../packages/canonical-model/src/clearing-relief.js");
const gcd = (a, b) => {
    let [x, y] = [a < 0n ? -a : a, b];
    while (y !== 0n)
        [x, y] = [y, x % y];
    return x;
};
const frac = (n, d) => {
    const g = gcd(n, d) || 1n;
    return { n: n / g, d: d / g };
};
const fromText = (text) => {
    const [whole, fraction = ''] = text.split('.');
    return frac(BigInt(whole + fraction), 10n ** BigInt(fraction.length));
};
const sub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
/** Exact share Rm x q / Rq as a fraction. */
const exactShare = (rm, q, rq) => frac(rm * q.n * rq.d, q.d * rq.n);
const oracleHalfUp = (x) => {
    const floor = x.n / x.d;
    const rest = x.n - floor * x.d;
    return 2n * rest >= x.d ? floor + 1n : floor;
};
/** |c - exact| <= 1/2 minor unit. */
const withinHalf = (c, x) => {
    const diff = c * x.d - x.n;
    return 2n * (diff < 0n ? -diff : diff) <= x.d;
};
// Property: random partial bills and interleaved voids against the oracle
// ---------------------------------------------------------------------------
function rng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
exports.SEQUENCES = 10_000;
function checkReliefSequences(observe) {
    const random = rng(0xbc0);
    const pick = (n) => Math.floor(random() * n);
    const big = (n) => BigInt(pick(n));
    const seen = { voids: 0, zeroRelief: 0, scale18: 0, tinyAmounts: 0 };
    for (let run = 0; run < exports.SEQUENCES; run += 1) {
        // Quantities at scale 0..18; amounts often of 1-3 minor units.
        const scale = [0, 0, 2, 3, 18][pick(5)] ?? 0;
        const unit = 10n ** BigInt(scale);
        const qDigits = 1n + big(scale === 0 ? 12 : 4_000_000);
        const quantity = toText(qDigits, scale);
        const amount = pick(3) === 0 ? 1n + big(3) : big(5_000_000);
        const entitlement = { quantity, amountMinor: amount };
        if (scale === 18)
            seen.scale18 += 1;
        if (amount <= 3n)
            seen.tinyAmounts += 1;
        const stored = [];
        // Oracle state, kept independently.
        let oq = fromText(quantity);
        let om = amount;
        const steps = 1 + pick(9);
        for (let step = 0; step <= steps; step += 1) {
            const live = stored
                .map((s, i) => [s, i])
                .filter(([s]) => s.live);
            if (step < steps && live.length > 0 && pick(4) === 0) {
                const [s, i] = live[pick(live.length)];
                stored[i] = { ...s, live: false };
                oq = sub(oq, frac(-fromText(s.quantity).n, fromText(s.quantity).d));
                om += s.clearingMinor;
                seen.voids += 1;
                continue;
            }
            const remaining = (0, clearing_relief_js_1.remainingOf)(entitlement, stored);
            strict_1.default.equal(remaining.minor, om, `run ${run}: Rm`);
            strict_1.default.deepEqual(fromText(remaining.quantity), oq, `run ${run}: Rq`);
            if (oq.n === 0n) {
                strict_1.default.equal(om, 0n, `run ${run}: Rq = 0 implies Rm = 0`);
                break;
            }
            // The last step bills everything open, so every run ends at Rq = 0.
            const rqDigits = (oq.n * unit) / oq.d;
            const qBill = step === steps || rqDigits <= 1n
                ? rqDigits
                : 1n +
                    BigInt(pick(Number(rqDigits > 9000000n ? 9000000n : rqDigits)));
            if (qBill === 0n)
                break;
            const billed = toText(qBill, scale);
            const base = big(5_000_000);
            const tax = pick(2) === 0 ? 0n : big(400_000);
            const split = (0, clearing_relief_js_1.splitBillLine)(remaining, {
                quantity: billed,
                baseMinor: base,
                nonRecoverableTaxMinor: tax,
            });
            const share = exactShare(om, fromText(billed), oq);
            strict_1.default.equal(split.clearingMinor, oracleHalfUp(share), `run ${run}: relief`);
            strict_1.default.ok(withinHalf(split.clearingMinor, share), `run ${run}: one rounding`);
            strict_1.default.ok(split.clearingMinor >= 0n && split.clearingMinor <= om, `run ${run}: 0 <= c <= Rm`);
            strict_1.default.equal(split.lineCostMinor, base + tax, `run ${run}: line cost`);
            strict_1.default.equal(split.clearingMinor + split.priceVarianceMinor + split.taxVarianceMinor, split.lineCostMinor, `run ${run}: I3`);
            observe?.(remaining, billed, split.clearingMinor, split.after);
            stored.push({
                quantity: billed,
                clearingMinor: split.clearingMinor,
                live: true,
            });
            if (split.clearingMinor === 0n && qBill < rqDigits)
                seen.zeroRelief += 1;
            oq = sub(oq, fromText(billed));
            om -= split.clearingMinor;
            strict_1.default.equal(split.after.minor, om);
            strict_1.default.deepEqual(fromText(split.after.quantity), oq);
        }
        // I1: whatever was voided and rebilled, a fully billed receipt has
        // relieved exactly A through its live settlements.
        const open = (0, clearing_relief_js_1.remainingOf)(entitlement, stored);
        strict_1.default.equal(open.quantity, '0', `run ${run}: ends fully billed`);
        const liveClearing = stored
            .filter((s) => s.live)
            .reduce((sum, s) => sum + s.clearingMinor, 0n);
        strict_1.default.equal(liveClearing, amount, `run ${run}: I1 live clearing = A`);
    }
    // The corpus reaches the cases amendment 8 names, or it proves nothing.
    for (const [what, count] of Object.entries(seen)) {
        strict_1.default.ok(count > 100, `corpus covers ${what}: ${count}`);
    }
}
function toText(digits, scale) {
    if (scale === 0)
        return digits.toString();
    const text = digits.toString().padStart(scale + 1, '0');
    const fraction = text.slice(-scale).replace(/0+$/, '');
    const whole = text.slice(0, -scale);
    return fraction === '' ? whole : `${whole}.${fraction}`;
}
