"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const clearing_relief_js_1 = require("../../packages/canonical-model/src/clearing-relief.js");
const clearing_relief_sequences_js_1 = require("../helpers/clearing-relief-sequences.js");
const refusal = (code) => (error) => error instanceof clearing_relief_js_1.ClearingReliefRefusal && error.code === code;
const E = (quantity, amountMinor) => ({
    quantity,
    amountMinor,
});
// ---------------------------------------------------------------------------
// Worked examples (design note §3.4)
// ---------------------------------------------------------------------------
(0, node_test_1.default)('example A: two partial bills clear 80.00 exactly with 6.35 variance', () => {
    const e1 = E('10', 8000n);
    const b1 = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(e1, []), {
        quantity: '6',
        baseMinor: 4890n,
        nonRecoverableTaxMinor: 342n,
    });
    strict_1.default.equal(b1.clearingMinor, 4800n);
    strict_1.default.equal(b1.lineCostMinor, 5232n, 'line cost carries frozen PST');
    strict_1.default.equal(b1.varianceMinor, 432n);
    strict_1.default.equal(b1.priceVarianceMinor, 90n);
    strict_1.default.equal(b1.taxVarianceMinor, 342n);
    strict_1.default.deepEqual(b1.after, { quantity: '4', minor: 3200n });
    const stored = [
        { quantity: '6', clearingMinor: b1.clearingMinor, live: true },
    ];
    const b2 = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(e1, stored), {
        quantity: '4',
        baseMinor: 3180n,
        nonRecoverableTaxMinor: 223n,
    });
    strict_1.default.equal(b2.clearingMinor, 3200n);
    strict_1.default.equal(b2.varianceMinor, 203n);
    strict_1.default.equal(b2.priceVarianceMinor, -20n);
    strict_1.default.equal(b1.clearingMinor + b2.clearingMinor, 8000n, 'GRNI nets to 0.00');
    strict_1.default.equal(b1.varianceMinor + b2.varianceMinor, 635n);
    strict_1.default.deepEqual(b2.after, { quantity: '0', minor: 0n });
});
(0, node_test_1.default)('example B: 100.00 over three single-unit bills relieves 3333, 3334, 3333', () => {
    const e = E('3', 10000n);
    const stored = [];
    const reliefs = [];
    const variances = [];
    for (let index = 0; index < 3; index += 1) {
        const split = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(e, stored), {
            quantity: '1',
            baseMinor: 3333n,
            nonRecoverableTaxMinor: 0n,
        });
        reliefs.push(split.clearingMinor);
        variances.push(split.varianceMinor);
        stored.push({
            quantity: '1',
            clearingMinor: split.clearingMinor,
            live: true,
        });
    }
    strict_1.default.deepEqual(reliefs, [3333n, 3334n, 3333n], 'half up on 6667/2');
    strict_1.default.deepEqual(variances, [0n, -1n, 0n]);
    strict_1.default.equal(reliefs.reduce((a, b) => a + b, 0n), 10000n, 'a fully billed receipt relieved exactly A');
});
(0, node_test_1.default)('one bill for the whole receipt relieves exactly A, never a rounded unit cost times q', () => {
    const whole = 'whole receipt must relieve exactly A';
    strict_1.default.equal((0, clearing_relief_js_1.clearingRelief)({ quantity: '3', minor: 10000n }, '3'), 10000n, whole);
    strict_1.default.equal((0, clearing_relief_js_1.clearingRelief)({ quantity: '7', minor: 100n }, '7'), 100n, whole);
    strict_1.default.equal((0, clearing_relief_js_1.clearingRelief)({ quantity: '3', minor: 100n }, '2'), 67n, 'share 66.67 rounds to 67');
});
(0, node_test_1.default)('example C: a lower price credits variance', () => {
    const split = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(E('10', 8000n), []), {
        quantity: '10',
        baseMinor: 7500n,
        nonRecoverableTaxMinor: 0n,
    });
    strict_1.default.equal(split.clearingMinor, 8000n);
    strict_1.default.equal(split.varianceMinor, -500n);
});
(0, node_test_1.default)('example D: a void restores exactly the stored settlement and the rebill clears to zero', () => {
    const e1 = E('10', 8000n);
    const stored = [
        { quantity: '6', clearingMinor: 4800n, live: false },
        { quantity: '4', clearingMinor: 3200n, live: true },
    ];
    const open = (0, clearing_relief_js_1.remainingOf)(e1, stored);
    strict_1.default.deepEqual(open, { quantity: '6', minor: 4800n }, 'void gave back 6 and 4,800');
    const b3 = (0, clearing_relief_js_1.splitBillLine)(open, {
        quantity: '6',
        baseMinor: 4800n,
        nonRecoverableTaxMinor: 336n,
    });
    strict_1.default.equal(b3.clearingMinor, 4800n);
    strict_1.default.equal(b3.varianceMinor, 336n, 'rebill variance is its frozen PST');
    strict_1.default.deepEqual(b3.after, { quantity: '0', minor: 0n });
});
// ---------------------------------------------------------------------------
// I3: b = c + price variance + tax variance, exactly
// ---------------------------------------------------------------------------
(0, node_test_1.default)('I3: line cost equals relief plus price variance plus tax variance', () => {
    const split = (0, clearing_relief_js_1.splitBillLine)({ quantity: '2.5', minor: 1001n }, { quantity: '1.25', baseMinor: 777n, nonRecoverableTaxMinor: 54n });
    strict_1.default.equal(split.lineCostMinor, 831n, 'line cost includes non-recoverable tax');
    strict_1.default.equal(split.clearingMinor + split.priceVarianceMinor + split.taxVarianceMinor, split.lineCostMinor);
    strict_1.default.equal(split.varianceMinor, split.lineCostMinor - split.clearingMinor);
});
// ---------------------------------------------------------------------------
// Corrected I2 (read amendment 8)
// ---------------------------------------------------------------------------
(0, node_test_1.default)('corrected I2: amount exhausted before quantity leaves the rest billable at relief 0', () => {
    const e = E('10', 500n);
    const first = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(e, []), {
        quantity: '9.99',
        baseMinor: 499n,
        nonRecoverableTaxMinor: 0n,
    });
    strict_1.default.equal(first.clearingMinor, 500n, '499.5 rounds half up');
    strict_1.default.deepEqual(first.after, { quantity: '0.01', minor: 0n });
    const second = (0, clearing_relief_js_1.splitBillLine)((0, clearing_relief_js_1.remainingOf)(e, [{ quantity: '9.99', clearingMinor: 500n, live: true }]), { quantity: '0.01', baseMinor: 1n, nonRecoverableTaxMinor: 0n });
    strict_1.default.equal(second.clearingMinor, 0n, 'relief 0; the line goes wholly to variance');
    strict_1.default.equal(second.varianceMinor, 1n);
    strict_1.default.deepEqual(second.after, { quantity: '0', minor: 0n });
});
(0, node_test_1.default)('corrected I2: quantity exhausted with amount still open refuses by name', () => {
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('1', 5n), [
        { quantity: '1', clearingMinor: 4n, live: true },
    ]), refusal('billClaim.entitlementInconsistent'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '0', minor: 1n }, '1'), refusal('billClaim.entitlementInconsistent'));
});
// ---------------------------------------------------------------------------
// Refusals
// ---------------------------------------------------------------------------
(0, node_test_1.default)('a bill for more than is open refuses and relieves nothing', () => {
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '4', minor: 3200n }, '4.000000000000000001'), refusal('billClaim.quantityExceedsRemaining'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '4', minor: 3200n }, '5'), refusal('billClaim.quantityExceedsRemaining'));
});
(0, node_test_1.default)('a fully billed line, a zero or malformed quantity and negative money refuse by name', () => {
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '0', minor: 0n }, '1'), refusal('billClaim.entitlementExhausted'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '2', minor: 10n }, '0'), refusal('billClaim.quantityInvalid'));
    for (const bad of ['-1', '1e3', '1.', '.5', '01', ' 1', '0x1', '']) {
        strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '2', minor: 10n }, bad), refusal('billClaim.quantityInvalid'), bad);
    }
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '2', minor: 10n }, 1), refusal('billClaim.quantityInvalid'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('2', -1n), []), refusal('billClaim.amountInvalid'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('2', 10), []), refusal('billClaim.amountInvalid'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.splitBillLine)({ quantity: '2', minor: 10n }, { quantity: '1', baseMinor: 5n, nonRecoverableTaxMinor: -1n }), refusal('billClaim.amountInvalid'));
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('2', 10n), [
        { quantity: '3', clearingMinor: 1n, live: true },
    ]), refusal('billClaim.entitlementInconsistent'));
    // BC-0 review finding 2: the negative-money limbs of claim 4.
    strict_1.default.throws(() => (0, clearing_relief_js_1.splitBillLine)({ quantity: '2', minor: 10n }, { quantity: '1', baseMinor: -5n, nonRecoverableTaxMinor: 0n }), refusal('billClaim.amountInvalid'), 'a negative line base refuses');
    strict_1.default.throws(() => (0, clearing_relief_js_1.clearingRelief)({ quantity: '2', minor: -1n }, '1'), refusal('billClaim.amountInvalid'), 'a negative open amount refuses');
});
(0, node_test_1.default)('stored settlements with negative, non-bigint, excess or unit-less money refuse by name', () => {
    // Review finding 2: a negative stored clearing would raise Rm above A, and
    // the next full bill would relieve more than the receipt credited.
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '1', clearingMinor: -1n, live: true },
    ]), refusal('billClaim.amountInvalid'), 'a negative stored clearing refuses');
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '1', clearingMinor: 1, live: true },
    ]), refusal('billClaim.amountInvalid'), 'a non-bigint stored clearing refuses');
    // Quantity in range, money above A: refused by the settled-money bound.
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '1', clearingMinor: 501n, live: true },
    ]), refusal('billClaim.entitlementInconsistent'), 'live settled money above A refuses');
    // Review finding 3: no units, yet 2.00 of clearing relieved.
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '0', clearingMinor: 200n, live: true },
    ]), refusal('billClaim.entitlementInconsistent'), 'a zero-quantity settlement carrying money refuses');
    strict_1.default.throws(() => (0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '0.000', clearingMinor: 1n, live: true },
    ]), refusal('billClaim.entitlementInconsistent'), 'a zero-quantity settlement at any scale refuses');
    // A voided one is not read at all, and money-free zero rows stay harmless.
    strict_1.default.deepEqual((0, clearing_relief_js_1.remainingOf)(E('10', 500n), [
        { quantity: '0', clearingMinor: 200n, live: false },
        { quantity: '0', clearingMinor: 0n, live: true },
    ]), { quantity: '10', minor: 500n });
});
(0, node_test_1.default)('roundHalfUpRatio rounds exact halves up and refuses a non-positive denominator', () => {
    strict_1.default.equal((0, clearing_relief_js_1.roundHalfUpRatio)(5n, 2n), 3n, 'exact half rounds up');
    strict_1.default.equal((0, clearing_relief_js_1.roundHalfUpRatio)(7n, 3n), 2n);
    strict_1.default.equal((0, clearing_relief_js_1.roundHalfUpRatio)(8n, 3n), 3n);
    strict_1.default.equal((0, clearing_relief_js_1.roundHalfUpRatio)(0n, 9n), 0n);
    strict_1.default.throws(() => (0, clearing_relief_js_1.roundHalfUpRatio)(1n, 0n), RangeError);
});
// ---------------------------------------------------------------------------
(0, node_test_1.default)(`property: ${clearing_relief_sequences_js_1.SEQUENCES} seeded sequences of partial bills and voids match the oracle to the cent`, () => {
    (0, clearing_relief_sequences_js_1.checkReliefSequences)();
});
