"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exact_unit_quantity_js_1 = require("../../packages/postgres-provider/src/exact-unit-quantity.js");
const commercial_amounts_js_1 = require("../../packages/postgres-provider/src/commercial-amounts.js");
const line = (quantity, unitPrice, discountPercent = null, taxRatePercent = undefined) => {
    const amounts = (0, commercial_amounts_js_1.lineAmounts)({
        quantity,
        unitPrice,
        discountPercent,
        taxRatePercent,
    });
    return amounts
        ? [(0, commercial_amounts_js_1.formatCents)(amounts.amountCents), (0, commercial_amounts_js_1.formatCents)(amounts.taxCents)]
        : null;
};
(0, node_test_1.default)('ruling B: a line is quantity × price less its discount, taxed on top, each rounded half up to cents', () => {
    // 3 × 12.50 = 37.50; 5% tax = 1.875 → 1.88 (half up).
    strict_1.default.deepEqual(line('3', '12.5', null, '5'), ['37.50', '1.88']);
    // A 10% discount: 37.50 × 0.9 = 33.75; tax 1.6875 → 1.69.
    strict_1.default.deepEqual(line('3', '12.5', '10', '5'), ['33.75', '1.69']);
    // The line is rounded before its tax: 1 × 0.335 → 0.34, 13% of 0.34 = 0.0442 → 0.04.
    strict_1.default.deepEqual(line('1', '0.335', null, '13'), ['0.34', '0.04']);
    // Exact decimals as the store returns them (scale 18) are the same values.
    strict_1.default.deepEqual(line('3.000000000000000000', '12.500000000000000000', '10.000000000000000000', '5.000000000000000000'), ['33.75', '1.69']);
    // A fractional quantity: 2.5 × 3.99 = 9.975 → 9.98.
    strict_1.default.deepEqual(line('2.5', '3.99'), ['9.98', '0.00']);
    // No tax code: untaxed. A 100% discount: free, and untaxed by amount.
    strict_1.default.deepEqual(line('4', '2'), ['8.00', '0.00']);
    strict_1.default.deepEqual(line('4', '2', '100', '5'), ['0.00', '0.00']);
});
(0, node_test_1.default)('a figure that cannot be stated is null, never a guessed zero', () => {
    strict_1.default.equal(line('3', null), null, 'an unpriced line');
    strict_1.default.equal(line('3', '12.5', '101'), null, 'a discount above 100%');
    strict_1.default.equal(line('3', '12.5', '-1'), null, 'a negative discount');
    strict_1.default.equal(line('-3', '12.5'), null, 'a negative quantity');
    strict_1.default.equal(line('3', '-12.5'), null, 'a negative price');
    strict_1.default.equal(line('3', '12.5', null, null), null, 'a code without a rate');
    strict_1.default.equal(line('3', 'abc'), null, 'not a decimal');
});
(0, node_test_1.default)('charges are cents with their own tax; an absent charge is zero', () => {
    const charge = (amount, rate) => {
        const amounts = (0, commercial_amounts_js_1.chargeAmounts)(amount, rate);
        return amounts
            ? [(0, commercial_amounts_js_1.formatCents)(amounts.amountCents), (0, commercial_amounts_js_1.formatCents)(amounts.taxCents)]
            : null;
    };
    strict_1.default.deepEqual(charge('25', '5'), ['25.00', '1.25']);
    strict_1.default.deepEqual(charge('19.995', '12'), ['20.00', '2.40']);
    strict_1.default.deepEqual(charge(null, '5'), ['0.00', '0.00']);
    strict_1.default.deepEqual(charge('10', undefined), ['10.00', '0.00']);
    strict_1.default.equal(charge('-1', '5'), null);
    strict_1.default.equal(charge('10', null), null);
});
(0, node_test_1.default)('exact decimal helpers round half up and compare by value', () => {
    strict_1.default.deepEqual((0, commercial_amounts_js_1.parseExact)('12.500'), { units: 12500n, scale: 3 });
    strict_1.default.equal((0, commercial_amounts_js_1.parseExact)(' 1e3 '), null);
    strict_1.default.equal((0, commercial_amounts_js_1.toCents)(12345n, 3), 1235n);
    strict_1.default.equal((0, commercial_amounts_js_1.toCents)(12344n, 3), 1234n);
    strict_1.default.equal((0, commercial_amounts_js_1.toCents)(-12345n, 3), -1235n);
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(5n), '0.05');
    strict_1.default.equal((0, commercial_amounts_js_1.formatCents)(-1234n), '-12.34');
    strict_1.default.equal((0, commercial_amounts_js_1.sameExact)('12.5', '12.500000000000000000'), true);
    strict_1.default.equal((0, commercial_amounts_js_1.sameExact)('12.5', '12.51'), false);
    strict_1.default.equal((0, commercial_amounts_js_1.sameExact)('12.5', null), false);
});
(0, node_test_1.default)('PAYABLES (PY-G): a purchase line three-way match compares what is billed with what was received, and states nothing for a withheld side', () => {
    const unit = 10n ** 18n;
    const match = (received, billed) => {
        const { toBill, status } = (0, commercial_amounts_js_1.threeWayMatch)(received, billed);
        return [toBill === null ? null : toBill / unit, status];
    };
    // Nothing received nor billed.
    strict_1.default.deepEqual(match(0n, 0n), [0n, 'Not received']);
    // Received and not yet (or not all) billed: the rest is left to bill.
    strict_1.default.deepEqual(match(3n * unit, 0n), [3n, 'Received, not billed']);
    strict_1.default.deepEqual(match(3n * unit, 2n * unit), [1n, 'Received, not billed']);
    // Billed exactly what was received.
    strict_1.default.deepEqual(match(2n * unit, 2n * unit), [0n, 'Matched']);
    // A receipt corrected after billing leaves the line billed above what was
    // received; nothing is left to bill and nothing is refused (PY-G).
    strict_1.default.deepEqual(match(unit, 2n * unit), [0n, 'Billed above received']);
    strict_1.default.deepEqual(match(0n, unit), [0n, 'Billed above received']);
    // A fraction of a unit counts as it is.
    strict_1.default.deepEqual((0, commercial_amounts_js_1.threeWayMatch)(unit / 2n, 0n), {
        toBill: unit / 2n,
        status: 'Received, not billed',
    });
    // A withheld receipt or bill read is not a zero.
    strict_1.default.deepEqual(match(null, unit), [null, null]);
    strict_1.default.deepEqual(match(unit, null), [null, null]);
    strict_1.default.deepEqual(match(null, null), [null, null]);
});
(0, node_test_1.default)('SALES-EXTRAS credit: a positive limit in cents sets one; an order totals its lines and charges or states nothing', () => {
    strict_1.default.equal((0, commercial_amounts_js_1.creditLimitCents)('100'), 10000n);
    strict_1.default.equal((0, commercial_amounts_js_1.creditLimitCents)('250.005000000000000000'), 25001n);
    // Empty, zero, negative or unreadable: no limit.
    for (const value of [null, undefined, '', '0', '0.000', '-5', 'ten'])
        strict_1.default.equal((0, commercial_amounts_js_1.creditLimitCents)(value), null, String(value));
    // 4 × 10.00 taxed 5% = 42.00, freight 25.00 taxed 5% = 26.25.
    strict_1.default.equal((0, commercial_amounts_js_1.orderTotalCents)([
        {
            quantity: '4',
            unitPrice: '10',
            discountPercent: null,
            taxRatePercent: '5',
        },
    ], [
        { amount: '25', taxRatePercent: '5' },
        { amount: null, taxRatePercent: undefined },
    ]), 6825n);
    // An unpriced line, or a charge whose rate cannot be read, is no total.
    strict_1.default.equal((0, commercial_amounts_js_1.orderTotalCents)([
        {
            quantity: '4',
            unitPrice: null,
            discountPercent: null,
            taxRatePercent: undefined,
        },
    ], []), null);
    strict_1.default.equal((0, commercial_amounts_js_1.orderTotalCents)([], [{ amount: '25', taxRatePercent: null }]), null);
});
(0, node_test_1.default)('SALES-EXTRAS credit: the position compares open balances and confirmed orders with the limit in one currency', () => {
    const position = (input) => (0, commercial_amounts_js_1.creditPosition)({
        hold: false,
        limitCents: 10000n,
        sameCurrency: true,
        openBalanceCents: 2100n,
        onOrderCents: 6300n,
        ...input,
    });
    strict_1.default.deepEqual(position({}), {
        limitCents: 10000n,
        openBalanceCents: 2100n,
        onOrderCents: 6300n,
        availableCents: 1600n,
        status: 'Within limit',
    });
    strict_1.default.equal(position({ onOrderCents: 8000n }).status, 'Over limit');
    strict_1.default.equal(position({ onOrderCents: 8000n }).availableCents, -100n);
    // Exactly at the limit is within it.
    strict_1.default.equal(position({ onOrderCents: 7900n }).status, 'Within limit');
    strict_1.default.equal(position({ hold: true }).status, 'On hold');
    strict_1.default.deepEqual([
        position({ limitCents: null }).status,
        position({ limitCents: null }).availableCents,
    ], ['No limit', null]);
    // A limit in another currency is not compared: nothing is converted.
    strict_1.default.deepEqual([
        position({ sameCurrency: false }).status,
        position({ sameCurrency: false }).availableCents,
    ], ['Limit in another currency', null]);
    // A withheld or unstated figure states no availability, never a zero.
    strict_1.default.deepEqual([
        position({ openBalanceCents: null }).status,
        position({ openBalanceCents: null }).availableCents,
    ], [null, null]);
    strict_1.default.equal(position({ onOrderCents: null, hold: true }).status, 'On hold');
});
const storage = { enteredPlaces: 18, basePlaces: 18, precision: 38, scale: 18 };
(0, node_test_1.default)('A reciprocal must divide exactly even at eighteen places', () => {
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('3', '1', '3', storage), { base: '1' });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('1', '1', '3', storage), { refusal: 'UNIT_CONVERSION_NOT_EXACT' }, 'a recurring quotient was saved');
});
(0, node_test_1.default)('Zero cannot supply an absent conversion', () => {
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('0', '1', '1', storage), { base: '0' });
    for (const member of [
        undefined,
        null,
        '',
        '0',
        '-1',
        '1.5',
        '1'.repeat(39),
    ]) {
        strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('0', member, '1', storage), { refusal: 'UNIT_CONVERSION_UNAVAILABLE' }, 'zero hid an unavailable conversion');
        strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('0', '1', member, storage), {
            refusal: 'UNIT_CONVERSION_UNAVAILABLE',
        });
    }
});
(0, node_test_1.default)('A converted quantity must fit the destination and stock precision', () => {
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('5000000000000000000', '24', '1', storage), { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' }, 'an overflowing quantity reached storage');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('99.99', '1', '1', {
        ...storage,
        precision: 4,
        scale: 2,
    }), { base: '99.99' });
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('100', '1', '1', { ...storage, precision: 4, scale: 2 }), { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' });
});
(0, node_test_1.default)('Entered and base units each constrain exact places', () => {
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('0.125', '8', '1', { ...storage, enteredPlaces: 2 }), { refusal: 'UNIT_CONVERSION_NOT_EXACT' }, 'an entered precision violation was converted');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('0.125', '1', '1', { ...storage, basePlaces: 2 }), { refusal: 'UNIT_CONVERSION_NOT_EXACT' }, 'the base unit lost precision');
    strict_1.default.deepEqual((0, exact_unit_quantity_js_1.exactUnitQuantity)('-2.000', '3', '2', {
        ...storage,
        enteredPlaces: 0,
        basePlaces: 0,
    }), { base: '-3' });
});
