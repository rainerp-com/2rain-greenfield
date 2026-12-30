"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * P2P-1: the pure match engine against a separate reference implementation
 * (rational numbers over BigInt, rounding written independently), driven by
 * the design's §5 examples and the design read's amendments 5-7, then by a
 * seeded property run of 10,000 random documents. Every red names the
 * invariant it guards.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ratio = (text) => {
    const [whole, fraction = ''] = text.split('.');
    return { n: BigInt(whole + fraction), d: 10n ** BigInt(fraction.length) };
};
const times = (a, b) => ({ n: a.n * b.n, d: a.d * b.d });
const minus = (a, b) => ({
    n: a.n * b.d - b.n * a.d,
    d: a.d * b.d,
});
/** floor(x + 1/2) for x >= 0: half up, which is half away from zero here. */
const roundHalfUp = (x) => (2n * x.n + x.d) / (2n * x.d);
const off = (pct) => minus({ n: 1n, d: 1n }, times(ratio(pct ?? '0'), { n: 1n, d: 100n }));
function oracleLine(line, basis, twoWay, scale) {
    const orderOnly = line.lineClass != null && twoWay.includes(line.lineClass);
    const cost = basis === 'deliveryCostElseOrder' && !orderOnly
        ? line.delivery?.unitCost
        : undefined;
    const expectedNet = cost != null
        ? ratio(cost)
        : times(ratio(line.order.unitPrice), off(line.order.discountPercent));
    const chargedNet = times(ratio(line.unitPrice), off(line.discountPercent));
    const minor = { n: 10n ** BigInt(scale), d: 1n };
    const charged = roundHalfUp(times(times(ratio(line.quantity), chargedNet), minor));
    const expected = roundHalfUp(times(times(ratio(line.quantity), expectedNet), minor));
    return { charged, expected, chargedNet, expectedNet };
}
// ---------------------------------------------------------------- helpers
const OFF = {
    revision: 1,
    pricePercent: null,
    lineAbsoluteMinor: null,
    documentAbsoluteMinor: null,
    absoluteCurrency: null,
    holdFavourable: true,
};
const tolerance = (over = {}) => ({
    ...OFF,
    ...over,
});
const goods = (lineId, quantity, unitPrice, expected, extra = {}) => ({
    lineId,
    quantity,
    unitPrice,
    order: { lineId: `o-${lineId}`, unitPrice: expected, currency: 'CAD' },
    delivery: { lineId: `d-${lineId}`, currency: 'CAD' },
    ...extra,
});
/** The stored amount a line's own arithmetic makes, by the oracle. */
const ownAmount = (line, scale) => roundHalfUp(times(times(ratio(line.quantity), times(ratio(line.unitPrice), off(line.discountPercent))), { n: 10n ** BigInt(scale), d: 1n }));
const doc = (lines, over = {}) => {
    const moneyScale = over.moneyScale ?? 2;
    return {
        matchId: 'northstar.app:match.custom_mill_bill',
        version: 1,
        currency: 'CAD',
        moneyScale,
        priceBasis: 'deliveryCostElseOrder',
        deliveryDeclared: true,
        twoWayClasses: ['freight', 'service'],
        tolerance: OFF,
        ...over,
        lines: lines.map((line) => ({
            ...line,
            amountMinor: line.amountMinor ?? ownAmount(line, moneyScale),
        })),
    };
};
function evaluated(input) {
    const result = (0, index_js_1.matchVariance)(input);
    strict_1.default.ok(result.ok, JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
    return result;
}
/** `message` names the refusal, so a red says which one was lost. */
function refused(input, message) {
    const result = (0, index_js_1.matchVariance)(input);
    strict_1.default.ok(!result.ok, message);
    return result;
}
// ------------------------------------------------------------- §5 examples
(0, node_test_1.default)('I1: a variance is charged minus expected line amounts, both rounded, never the unit difference times quantity', () => {
    const result = evaluated(doc([goods('a', '7', '1.115', '1.113')]));
    const [line] = result.lines;
    strict_1.default.equal(line.chargedMinor, 781n);
    strict_1.default.equal(line.expectedMinor, 779n);
    strict_1.default.equal(line.varianceMinor, 2n, 'the variance came from the unit difference, not the rounded line amounts');
    strict_1.default.equal(result.totalVarianceMinor, 2n);
});
(0, node_test_1.default)('I3: a 4.00% difference holds beyond 2% and passes within 5%; exactly at the limit passes', () => {
    const line = goods('a', '105', '10.40', '10.00');
    const held = evaluated(doc([line], { tolerance: tolerance({ pricePercent: '2' }) }));
    strict_1.default.equal(held.totalVarianceMinor, 4200n);
    strict_1.default.equal(held.outcome, 'held');
    strict_1.default.deepEqual(held.lines[0].held, ['pricePercent']);
    strict_1.default.equal(evaluated(doc([line], { tolerance: tolerance({ pricePercent: '5' }) }))
        .outcome, 'within');
    strict_1.default.equal(evaluated(doc([line], { tolerance: tolerance({ pricePercent: '4' }) }))
        .outcome, 'within', 'a difference exactly at the limit held');
});
(0, node_test_1.default)('tolerance off is not tolerance zero: null never holds, 0 holds any difference, equal prices always pass', () => {
    const differs = goods('a', '3', '10.01', '10.00');
    const same = goods('a', '3', '10.00', '10.00');
    strict_1.default.equal(evaluated(doc([differs])).outcome, 'within');
    strict_1.default.equal(evaluated(doc([differs], { tolerance: tolerance({ pricePercent: '0' }) }))
        .outcome, 'held', 'a zero price tolerance let a difference through');
    strict_1.default.equal(evaluated(doc([same], { tolerance: tolerance({ pricePercent: '0' }) }))
        .outcome, 'within', 'a zero price tolerance held equal prices');
    const absolute = tolerance({
        lineAbsoluteMinor: 0n,
        absoluteCurrency: 'CAD',
    });
    strict_1.default.deepEqual(evaluated(doc([differs], { tolerance: absolute })).lines[0].held, ['lineAbsolute']);
    strict_1.default.equal(evaluated(doc([same], { tolerance: absolute })).outcome, 'within');
    // An absolute limit in another currency is not this document's limit.
    strict_1.default.equal(evaluated(doc([differs], { tolerance: { ...absolute, absoluteCurrency: 'USD' } })).outcome, 'within');
});
(0, node_test_1.default)('a tolerance holds per line: +42.00 and -42.00 on two lines hold within a 2% line limit', () => {
    const result = evaluated(doc([goods('a', '105', '10.40', '10.00'), goods('b', '105', '9.60', '10.00')], { tolerance: tolerance({ pricePercent: '2' }) }));
    strict_1.default.equal(result.totalVarianceMinor, 0n);
    strict_1.default.equal(result.outcome, 'held', 'offsetting lines passed on the total');
    strict_1.default.deepEqual(result.lines.map((l) => l.held), [['pricePercent'], ['pricePercent']]);
});
(0, node_test_1.default)('a document total limit holds the sum of line variances', () => {
    const t = tolerance({ documentAbsoluteMinor: 500n, absoluteCurrency: 'CAD' });
    const lines = [
        goods('a', '10', '10.30', '10.00'),
        goods('b', '10', '10.30', '10.00'),
    ];
    const result = evaluated(doc(lines, { tolerance: t }));
    strict_1.default.equal(result.totalVarianceMinor, 600n);
    strict_1.default.deepEqual(result.documentHeld, ['documentAbsolute']);
    strict_1.default.equal(result.outcome, 'held');
    strict_1.default.equal(evaluated(doc(lines.slice(0, 1), { tolerance: t })).outcome, 'within');
    strict_1.default.equal(evaluated(doc(lines, { tolerance: { ...t, documentAbsoluteMinor: 600n } }))
        .outcome, 'within', 'a document total exactly at its limit held');
});
(0, node_test_1.default)('the document limit never nets: an undercharge does not offset an overcharge, whatever the favourable setting', () => {
    // +30.00 and -25.00 against a 10.00 document limit, no line limits.
    const lines = [
        goods('a', '10', '13.00', '10.00'),
        goods('b', '10', '7.50', '10.00'),
    ];
    const limit = tolerance({
        documentAbsoluteMinor: 1000n,
        absoluteCurrency: 'CAD',
        holdFavourable: false,
    });
    const off = evaluated(doc(lines, { tolerance: limit }));
    strict_1.default.equal(off.totalVarianceMinor, 500n);
    strict_1.default.deepEqual(off.documentHeld, ['documentAbsolute'], 'an undercharge offset an overcharge on the document total');
    const on = evaluated(doc(lines, { tolerance: { ...limit, holdFavourable: true } }));
    strict_1.default.deepEqual(on.documentHeld, ['documentAbsolute']);
    // Within the limit each way: neither sum exceeds 30.00.
    strict_1.default.equal(evaluated(doc(lines, {
        tolerance: {
            ...limit,
            holdFavourable: true,
            documentAbsoluteMinor: 3000n,
        },
    })).outcome, 'within', 'each sum exactly at the document limit held');
    // Favourable holds on: an undercharge beyond the limit holds on its own sum.
    strict_1.default.deepEqual(evaluated(doc(lines.slice(1), {
        tolerance: {
            ...limit,
            holdFavourable: true,
            documentAbsoluteMinor: 2400n,
        },
    })).documentHeld, ['documentAbsolute']);
    strict_1.default.equal(evaluated(doc(lines.slice(1), {
        tolerance: { ...limit, documentAbsoluteMinor: 2400n },
    })).outcome, 'within');
});
(0, node_test_1.default)('a favourable variance holds by default and passes when the owner turns it off', () => {
    const cheaper = goods('a', '105', '10.00', '10.40');
    const on = tolerance({
        pricePercent: '2',
        lineAbsoluteMinor: 100n,
        documentAbsoluteMinor: 100n,
        absoluteCurrency: 'CAD',
    });
    const held = evaluated(doc([cheaper], { tolerance: on }));
    strict_1.default.equal(held.totalVarianceMinor, -4200n);
    strict_1.default.deepEqual(held.lines[0].held, ['pricePercent', 'lineAbsolute']);
    strict_1.default.deepEqual(held.documentHeld, ['documentAbsolute']);
    const passed = evaluated(doc([cheaper], { tolerance: { ...on, holdFavourable: false } }));
    strict_1.default.equal(passed.outcome, 'within', 'a favourable-only variance held');
    // Turning favourable holds off never passes an unfavourable one.
    strict_1.default.equal(evaluated(doc([goods('a', '105', '10.80', '10.40')], {
        tolerance: { ...on, holdFavourable: false },
    })).outcome, 'held');
});
(0, node_test_1.default)('an expected unit of 0 holds any charge, even with every limit off; free and charged free pass', () => {
    const free = evaluated(doc([goods('a', '4', '1.00', '0')]));
    strict_1.default.deepEqual(free.lines[0].held, ['expectedZero'], 'free goods charged did not hold for expectedZero');
    strict_1.default.equal(free.outcome, 'held', 'free goods were charged without a hold');
    strict_1.default.equal(evaluated(doc([goods('a', '4', '0', '0')])).outcome, 'within');
});
(0, node_test_1.default)('the expected price is the order net of its discount; the charge is net of its own; tax never enters', () => {
    const result = evaluated(doc([
        goods('a', '3', '9.00', '10.00', {
            order: {
                lineId: 'o-a',
                unitPrice: '10.00',
                discountPercent: '10',
                currency: 'CAD',
            },
        }),
    ], { tolerance: tolerance({ pricePercent: '0' }) }));
    strict_1.default.equal(result.lines[0].expectedMinor, 2700n, 'the order discount was ignored');
    strict_1.default.equal(result.outcome, 'within', 'equal net prices held at zero tolerance');
    const discounted = evaluated(doc([goods('a', '3', '10.00', '9.00', { discountPercent: '10' })]));
    strict_1.default.equal(discounted.lines[0].chargedMinor, 2700n);
    strict_1.default.equal(discounted.totalVarianceMinor, 0n);
});
(0, node_test_1.default)('the delivery cost is expected when declared, else the order price; a two-way class always uses the order', () => {
    const costed = goods('a', '10', '10.00', '10.00', {
        delivery: { lineId: 'd-a', unitCost: '9.50', currency: 'CAD' },
    });
    const viaCost = evaluated(doc([costed]));
    strict_1.default.equal(viaCost.lines[0].expectedFrom, 'delivery');
    strict_1.default.equal(viaCost.totalVarianceMinor, 500n);
    const viaOrder = evaluated(doc([costed], { priceBasis: 'order' }));
    strict_1.default.equal(viaOrder.lines[0].expectedFrom, 'order');
    strict_1.default.equal(viaOrder.totalVarianceMinor, 0n);
    const freight = evaluated(doc([
        goods('f', '1', '120.00', '100.00', {
            lineClass: 'freight',
            delivery: null,
        }),
    ]));
    strict_1.default.equal(freight.lines[0].expectedFrom, 'order');
    strict_1.default.equal(freight.totalVarianceMinor, 2000n);
});
(0, node_test_1.default)('a refusal is not a variance: a missing source, another currency or unit, or a quantity over the cap', () => {
    strict_1.default.equal(refused(doc([goods('a', '1', '1', '1', { order: null })]), 'a line without its order line was evaluated').code, 'MATCH_SOURCE_REQUIRED');
    strict_1.default.equal(refused(doc([goods('a', '1', '1', '1', { delivery: null })]), 'a goods line without its delivery line was evaluated').code, 'MATCH_SOURCE_REQUIRED');
    strict_1.default.equal(refused(doc([
        goods('a', '1', '1', '1', {
            order: { lineId: 'o-a', unitPrice: '1', currency: 'USD' },
        }),
    ]), 'an order in another currency was matched').code, 'MATCH_CURRENCY_MISMATCH');
    strict_1.default.equal(refused(doc([
        goods('a', '1', '1', '1', {
            delivery: { lineId: 'd-a', unitCost: '1', currency: 'USD' },
        }),
    ]), 'a delivery in another currency was matched').code, 'MATCH_CURRENCY_MISMATCH');
    strict_1.default.equal(refused(doc([
        goods('a', '1', '1', '1', {
            unit: 'kg',
            order: { lineId: 'o-a', unitPrice: '1', unit: 'lb', currency: 'CAD' },
        }),
    ]), 'a line in another unit than its order line was matched').code, 'MATCH_UNIT_MISMATCH');
    // I4: received 100, returned 20, nothing billed: 80 remain; 100 refuses.
    strict_1.default.equal(refused(doc([goods('a', '100', '10.00', '10.00', { remainingQuantity: '80' })]), 'a line over its cap was evaluated').code, 'MATCH_QUANTITY_OVER_CAP');
    const exact = evaluated(doc([goods('a', '80', '10.00', '10.00', { remainingQuantity: '80.000' })]));
    strict_1.default.equal(exact.lines[0].chargedMinor, 80000n);
    for (const bad of [
        goods('a', '-1', '1', '1', { amountMinor: 0n }),
        goods('a', '1', '1e3', '1', { amountMinor: 0n }),
        goods('a', '1', '1', '1', { discountPercent: '100.01', amountMinor: 0n }),
    ])
        strict_1.default.equal(refused(doc([bad]), 'a malformed line was evaluated').code, 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refused(doc([]), 'a document without lines was evaluated').code, 'MATCH_INPUT_INVALID');
});
(0, node_test_1.default)('I1: the charge is the stored line amount; one its own arithmetic does not make refuses, never passes', () => {
    // Mill bill line: 10 x 10.00 against an order at 10.00, Amount typed 5,000.00.
    const typed = refused(doc([goods('a', '10', '10.00', '10.00', { amountMinor: 500000n })], {
        tolerance: tolerance({ pricePercent: '0' }),
    }), 'a stored amount its own quantity and price do not make was matched');
    strict_1.default.equal(typed.code, 'MATCH_AMOUNT_MISMATCH');
    strict_1.default.equal(typed.lineId, 'a');
    strict_1.default.match(typed.message, /500000 minor units.+make 10000/u);
    strict_1.default.equal(refused(doc([goods('a', '7', '1.115', '1.113', { amountMinor: 780n })]), 'a stored amount one minor unit off was matched').code, 'MATCH_AMOUNT_MISMATCH');
    const stored = evaluated(doc([goods('a', '7', '1.115', '1.113', { amountMinor: 781n })]));
    strict_1.default.equal(stored.lines[0].chargedMinor, 781n);
    strict_1.default.equal(stored.chargedTotalMinor, 781n);
    strict_1.default.equal(refused(doc([{ ...goods('a', '1', '1', '1'), amountMinor: 100 }]), 'a line amount that is not in minor units was evaluated').code, 'MATCH_INPUT_INVALID');
});
(0, node_test_1.default)('I4: the cap is summed per source line: two lines over one delivery line refuse; on two lines they pass', () => {
    strict_1.default.equal(refused(doc([goods('a', '100', '10.00', '10.00', { remainingQuantity: '80' })]), 'a line over its cap was evaluated').code, 'MATCH_QUANTITY_OVER_CAP');
    // Delivered 100, returned 20: 80 left on delivery line d1.
    const on = (lineId, quantity, deliveryLine) => goods(lineId, quantity, '10.00', '10.00', {
        delivery: { lineId: deliveryLine, currency: 'CAD' },
        remainingQuantity: '80',
    });
    const both = refused(doc([on('a', '50', 'd1'), on('b', '50', 'd1')]), "two lines over one delivery line's cap were evaluated");
    strict_1.default.equal(both.code, 'MATCH_QUANTITY_OVER_CAP');
    strict_1.default.equal(both.lineId, 'b');
    strict_1.default.match(both.message, /take 100 together; only 80 are left/u);
    strict_1.default.equal(evaluated(doc([on('a', '50', 'd1'), on('b', '30', 'd1')]))
        .chargedTotalMinor, 80000n);
    strict_1.default.equal(evaluated(doc([on('a', '50', 'd1'), on('b', '50', 'd2')])).outcome, 'within');
    // Two-way lines share their order line's cap.
    const freight = (lineId) => goods(lineId, '1', '5.00', '5.00', {
        lineClass: 'freight',
        delivery: null,
        order: { lineId: 'o-f', unitPrice: '5.00', currency: 'CAD' },
        remainingQuantity: '1',
    });
    strict_1.default.equal(refused(doc([freight('f1'), freight('f2')]), "two freight lines over one order line's cap were evaluated").code, 'MATCH_QUANTITY_OVER_CAP');
    // One source line stated with two remaining figures: the caller is wrong.
    strict_1.default.equal(refused(doc([
        on('a', '10', 'd1'),
        { ...on('b', '10', 'd1'), remainingQuantity: '70' },
    ]), 'two remaining figures for one delivery line were evaluated').code, 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refused(doc([
        on('a', '10', 'd1'),
        { ...on('b', '10', 'd1'), remainingQuantity: null },
    ]), 'a remaining figure stated on one of two lines was evaluated').code, 'MATCH_INPUT_INVALID');
});
(0, node_test_1.default)('I4: a malformed remaining quantity refuses MATCH_INPUT_INVALID, never switches the cap off', () => {
    for (const remainingQuantity of ['-5', '1e3', 'eighty'])
        strict_1.default.equal(refused(doc([goods('a', '100', '10.00', '10.00', { remainingQuantity })]), `a remaining quantity of ${remainingQuantity} was evaluated`).code, 'MATCH_INPUT_INVALID');
});
(0, node_test_1.default)('I4: two freight lines on two different order lines each take their own cap', () => {
    const freight = (lineId, orderLine) => goods(lineId, '1', '5.00', '5.00', {
        lineClass: 'freight',
        delivery: null,
        order: { lineId: orderLine, unitPrice: '5.00', currency: 'CAD' },
        remainingQuantity: '1',
    });
    const result = (0, index_js_1.matchVariance)(doc([freight('f1', 'o-f1'), freight('f2', 'o-f2')]));
    strict_1.default.ok(result.ok && result.outcome === 'within', 'two freight lines on two order lines were refused as one cap');
});
(0, node_test_1.default)('an undercharge sum exactly at the document limit is within, favourable holds on', () => {
    // -25.00 against a 25.00 document limit.
    const result = evaluated(doc([goods('b', '10', '7.50', '10.00')], {
        tolerance: tolerance({
            documentAbsoluteMinor: 2500n,
            absoluteCurrency: 'CAD',
            holdFavourable: true,
        }),
    }));
    strict_1.default.equal(result.totalVarianceMinor, -2500n);
    strict_1.default.equal(result.outcome, 'within', 'an undercharge sum exactly at the document limit held');
});
(0, node_test_1.default)('malformed input refuses MATCH_INPUT_INVALID: a line named twice, a negative limit, a version or revision not a whole number from 1', () => {
    const line = goods('a', '1', '1.00', '1.00');
    strict_1.default.equal(refused(doc([line, goods('a', '2', '1.00', '1.00')]), 'a line named twice was evaluated').code, 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refused(doc([line], {
        tolerance: tolerance({
            lineAbsoluteMinor: -1n,
            absoluteCurrency: 'CAD',
        }),
    }), 'a negative line limit was evaluated').code, 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refused(doc([line], {
        tolerance: tolerance({
            documentAbsoluteMinor: -1n,
            absoluteCurrency: 'CAD',
        }),
    }), 'a negative document limit was evaluated').code, 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refused(doc([line], { tolerance: tolerance({ pricePercent: '-1' }) }), 'a negative price limit was evaluated').code, 'MATCH_INPUT_INVALID');
    const cases = [
        [
            { tolerance: tolerance({ revision: -1 }) },
            'a negative tolerance revision was evaluated',
        ],
        [
            { tolerance: tolerance({ revision: 0 }) },
            'a zero tolerance revision was evaluated',
        ],
        [
            { tolerance: tolerance({ revision: 1.5 }) },
            'a fractional tolerance revision did not refuse',
        ],
        [
            { tolerance: tolerance({ revision: Number.NaN }) },
            'a NaN tolerance revision did not refuse',
        ],
        [{ version: 1.5 }, 'a fractional rule version did not refuse'],
        [{ version: 0 }, 'a zero rule version was evaluated'],
    ];
    for (const [over, message] of cases) {
        let result;
        try {
            result = (0, index_js_1.matchVariance)(doc([line], over));
        }
        catch {
            result = 'threw';
        }
        strict_1.default.ok(result !== 'threw' && !result.ok, message);
        strict_1.default.equal(result.code, 'MATCH_INPUT_INVALID', message);
    }
});
const digest = (input) => evaluated(input).varianceDigest;
(0, node_test_1.default)('the digest binds what is approved: an edited price, quantity or tolerance moves it; line order does not', () => {
    const lines = [
        goods('a', '105', '10.40', '10.00'),
        goods('b', '3', '2.00', '2.00'),
    ];
    const base = digest(doc(lines));
    strict_1.default.match(base, /^[a-f0-9]{64}$/u);
    strict_1.default.equal(digest(doc([...lines].reverse())), base);
    strict_1.default.notEqual(digest(doc([goods('a', '105', '10.50', '10.00'), lines[1]])), base, 'an edited price kept the approved digest');
    strict_1.default.notEqual(digest(doc([goods('a', '106', '10.40', '10.00'), lines[1]])), base, 'an edited quantity kept the approved digest');
    strict_1.default.notEqual(digest(doc(lines, { tolerance: tolerance({ revision: 2 }) })), base, 'a tolerance edit kept the approved digest');
    strict_1.default.notEqual(digest(doc(lines, { version: 2 })), base, 'a rule version edit kept the approved digest');
    strict_1.default.notEqual(digest(doc([
        goods('a', '105', '10.40', '10.00', {
            order: { lineId: 'o-a', unitPrice: '10.10', currency: 'CAD' },
        }),
        lines[1],
    ])), base, 'a source price edit kept the approved digest');
});
(0, node_test_1.default)('the digest moves with each field it binds, one field at a time', () => {
    const lines = [
        goods('a', '105', '10.40', '10.00'),
        goods('b', '3', '2.00', '2.00'),
    ];
    const base = digest(doc(lines));
    strict_1.default.notEqual(digest(doc(lines, { matchId: 'northstar.app:match.custom_other_bill' })), base, 'a rule ID edit kept the approved digest');
    const usd = (line) => ({
        ...line,
        order: { ...line.order, currency: 'USD' },
        delivery: { ...line.delivery, currency: 'USD' },
    });
    strict_1.default.notEqual(digest(doc(lines.map(usd), { currency: 'USD' })), base, 'a currency edit kept the approved digest');
    // A tiny quantity hides a price, discount or quantity edit from every
    // rounded amount, so only the edited field moves.
    const tiny = (extra = {}, lineId = 't') => goods(lineId, '0.001', '1.00', '1.00', extra);
    const alone = (draft, field, value) => {
        const result = evaluated(doc([draft]));
        const [line] = result.lines;
        strict_1.default.deepEqual([line.chargedMinor, line.expectedMinor], [0n, 0n], 'the tiny line moved a rounded amount');
        // The edit reached the result: only the digest is under test below.
        if (field !== undefined)
            strict_1.default.equal(line[field], value, `the edit did not reach ${field}`);
        return result.varianceDigest;
    };
    const tinyBase = alone(tiny());
    const edits = [
        [tiny({}, 'u'), 'lineId', 'u', 'a line ID edit kept the approved digest'],
        [
            { ...tiny(), quantity: '0.002' },
            'quantity',
            '0.002',
            'a lone quantity edit kept the approved digest',
        ],
        [
            tiny({ unitPrice: '1.01' }),
            'unitPrice',
            '1.01',
            'a lone line price edit kept the approved digest',
        ],
        [
            tiny({ discountPercent: '1' }),
            'discountPercent',
            '1',
            'a line discount edit kept the approved digest',
        ],
        [
            tiny({ order: { lineId: 'o-t', unitPrice: '1.01', currency: 'CAD' } }),
            'expectedUnit',
            '1.01',
            'an expected price edit kept the approved digest',
        ],
        [
            tiny({
                order: {
                    lineId: 'o-t',
                    unitPrice: '1.00',
                    discountPercent: '1',
                    currency: 'CAD',
                },
            }),
            'expectedDiscountPercent',
            '1',
            'an order discount edit kept the approved digest',
        ],
    ];
    for (const [draft, field, value, message] of edits)
        strict_1.default.notEqual(alone(draft, field, value), tinyBase, message);
    // Only the line variances differ: the same lines at 2 and 3 minor digits.
    const pair = [
        goods('a', '1', '1.0051', '1.0049'),
        goods('b', '1', '1.0046', '1.0054'),
    ];
    const cents = evaluated(doc(pair));
    const mills = evaluated(doc(pair, { moneyScale: 3 }));
    strict_1.default.deepEqual([
        cents.lines.map((l) => l.varianceMinor),
        mills.lines.map((l) => l.varianceMinor),
        cents.totalVarianceMinor,
        mills.totalVarianceMinor,
    ], [[1n, -1n], [0n, 0n], 0n, 0n], 'the two-scale example lost its line variances');
    strict_1.default.notEqual(mills.varianceDigest, cents.varianceDigest, 'a line variance edit kept the approved digest');
});
const LINE_FIELDS = [
    'lineId',
    'quantity',
    'unitPrice',
    'discountPercent',
    'expectedUnit',
    'expectedDiscountPercent',
    'varianceMinor',
];
(0, node_test_1.default)('the digest is sha256 of exactly the documented recipe; a dropped field is named', () => {
    const input = doc([
        goods('a', '105', '10.40', '10.00', { discountPercent: '1' }),
        goods('b', '3', '2.00', '2.00', {
            order: {
                lineId: 'o-b',
                unitPrice: '2.00',
                discountPercent: '5',
                currency: 'CAD',
            },
        }),
    ], { tolerance: tolerance({ revision: 7 }), version: 3 });
    const result = evaluated(input);
    const recipe = {
        digestVersion: 'documentMatch/v1',
        matchId: input.matchId,
        version: input.version,
        currency: input.currency,
        toleranceRevision: input.tolerance.revision,
        totalVarianceMinor: String(result.totalVarianceMinor),
        lines: result.lines.map((line) => LINE_FIELDS.map((field) => String(line[field]))),
    };
    const hash = (value) => (0, node_crypto_1.createHash)('sha256').update((0, index_js_1.canonicalize)(value)).digest('hex');
    if (result.varianceDigest === hash(recipe))
        return;
    const dropped = [
        ...Object.keys(recipe)
            .filter((key) => key !== 'lines')
            .filter((key) => {
            const rest = Object.fromEntries(Object.entries(recipe).filter(([other]) => other !== key));
            return hash(rest) === result.varianceDigest;
        }),
        ...LINE_FIELDS.filter((_, i) => hash({
            ...recipe,
            lines: recipe.lines.map((tuple) => tuple.filter((__, j) => j !== i)),
        }) === result.varianceDigest).map((field) => `line ${field}`),
    ];
    strict_1.default.fail(dropped.length > 0
        ? `the digest dropped ${dropped.join(', ')}`
        : 'the digest is not the documented recipe');
});
(0, node_test_1.default)('receiptCap: the allowance is on the ordered quantity, floored to scale, before a closure', () => {
    strict_1.default.equal((0, index_js_1.receiptCap)('100', '5', null, 0), '105');
    strict_1.default.equal((0, index_js_1.receiptCap)('100', '5', '10', 0), '95', 'the allowance was taken after the closure');
    strict_1.default.equal((0, index_js_1.receiptCap)('7', '5', null, 0), '7', 'the allowance was rounded up');
    strict_1.default.equal((0, index_js_1.receiptCap)('7', '5', null, 2), '7.35');
    strict_1.default.equal((0, index_js_1.receiptCap)('7', '5', '0.5', 2), '6.85');
    strict_1.default.equal((0, index_js_1.receiptCap)('100', null, null, 4), '100.0000');
    strict_1.default.equal((0, index_js_1.receiptCap)('100', '0', null, 0), '100');
    strict_1.default.equal((0, index_js_1.receiptCap)('10', '0', '11', 0), null);
    strict_1.default.equal((0, index_js_1.receiptCap)('1.25', '5', null, 1), null);
    strict_1.default.equal((0, index_js_1.receiptCap)('-1', '5', null, 0), null);
});
// ------------------------------------------------------- property (seeded)
function prng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function randomDecimals(seed) {
    const random = prng(seed);
    const pick = (n) => Math.floor(random() * n);
    const decimal = (whole, places) => {
        const w = String(pick(whole));
        if (places === 0)
            return w;
        const p = pick(places + 1);
        return p === 0
            ? w
            : `${w}.${Array.from({ length: p }, () => String(pick(10))).join('')}`;
    };
    return { random, pick, decimal };
}
const above = (x, limit) => x.n * limit.d > limit.n * x.d;
(0, node_test_1.default)('property: 10,000 random documents agree with the oracle line by line, and the sum identity holds exactly', () => {
    const { random, pick, decimal } = randomDecimals(20261211);
    for (let run = 0; run < 10_000; run += 1) {
        const scale = [0, 2, 2, 3][pick(4)];
        const basis = random() < 0.5 ? 'order' : 'deliveryCostElseOrder';
        const drafts = Array.from({ length: 1 + pick(6) }, (_, i) => ({
            lineId: `l${String(pick(1000))}-${String(i)}`,
            lineClass: random() < 0.2 ? 'freight' : null,
            quantity: decimal(500, 4),
            unitPrice: decimal(2000, 4),
            discountPercent: random() < 0.3 ? decimal(100, 2) : null,
            order: {
                lineId: `o${String(i)}`,
                unitPrice: decimal(2000, 4),
                discountPercent: random() < 0.3 ? decimal(100, 2) : null,
                currency: 'CAD',
            },
            delivery: {
                lineId: `d${String(i)}`,
                unitCost: random() < 0.5 ? decimal(2000, 4) : null,
                currency: 'CAD',
            },
        }));
        const holdFavourable = random() < 0.5;
        const input = doc(drafts, {
            moneyScale: scale,
            priceBasis: basis,
            tolerance: tolerance({
                pricePercent: random() < 0.8 ? decimal(10, 2) : null,
                lineAbsoluteMinor: random() < 0.5 ? BigInt(pick(5000)) : null,
                documentAbsoluteMinor: random() < 0.5 ? BigInt(pick(20000)) : null,
                absoluteCurrency: [null, 'CAD', 'USD'][pick(3)],
                holdFavourable,
            }),
        });
        const t = input.tolerance;
        const absolutes = t.absoluteCurrency === 'CAD';
        const result = evaluated(input);
        let stored = 0n;
        let expected = 0n;
        let variance = 0n;
        let unfavourable = 0n;
        let favourable = 0n;
        let anyLineHeld = false;
        for (const line of input.lines) {
            const want = oracleLine(line, basis, input.twoWayClasses, scale);
            const got = result.lines.find((l) => l.lineId === line.lineId);
            const where = `${line.lineId} run ${String(run)}`;
            strict_1.default.equal(got.chargedMinor, line.amountMinor, `charged ${where}`);
            strict_1.default.equal(got.chargedMinor, want.charged, `charged ${where}`);
            strict_1.default.equal(got.expectedMinor, want.expected, `expected ${where}`);
            const v = want.charged - want.expected;
            strict_1.default.equal(got.varianceMinor, v, `variance ${where}`);
            // Price: |charged net - expected net| > p% of expected net, counted
            // below expectation only when favourable holds are on.
            const difference = minus(want.chargedNet, want.expectedNet);
            const isFavourable = difference.n < 0n;
            const free = want.expectedNet.n === 0n;
            const priceHold = !free &&
                t.pricePercent !== null &&
                (!isFavourable || holdFavourable) &&
                above({
                    n: difference.n < 0n ? -difference.n : difference.n,
                    d: difference.d,
                }, times(times(ratio(t.pricePercent), { n: 1n, d: 100n }), want.expectedNet));
            const freeHold = free && (want.chargedNet.n !== 0n || v !== 0n);
            const lineHold = absolutes &&
                t.lineAbsoluteMinor !== null &&
                (v > 0n || holdFavourable) &&
                (v < 0n ? -v : v) > t.lineAbsoluteMinor;
            const side = `${isFavourable ? 'favourable' : 'unfavourable'}${holdFavourable ? '' : ' (favourable holds off)'}`;
            strict_1.default.equal(got.held.includes('pricePercent'), priceHold, `price hold ${side} ${where}`);
            strict_1.default.equal(got.held.includes('expectedZero'), freeHold, `free-goods hold ${where}`);
            strict_1.default.equal(got.held.includes('lineAbsolute'), lineHold, `line limit hold ${side} ${where}`);
            anyLineHeld ||= priceHold || freeHold || lineHold;
            stored += line.amountMinor;
            expected += want.expected;
            variance += got.varianceMinor;
            if (v > 0n)
                unfavourable += v;
            else
                favourable -= v;
        }
        const documentHold = absolutes &&
            t.documentAbsoluteMinor !== null &&
            (unfavourable > t.documentAbsoluteMinor ||
                (holdFavourable && favourable > t.documentAbsoluteMinor));
        strict_1.default.equal(result.documentHeld.includes('documentAbsolute'), documentHold, `document limit hold ${t.documentAbsoluteMinor === unfavourable ||
            t.documentAbsoluteMinor === favourable
            ? 'at the limit'
            : unfavourable > 0n && favourable > 0n
                ? 'with both directions'
                : 'one direction'} run ${String(run)}`);
        strict_1.default.equal(result.outcome, anyLineHeld || documentHold ? 'held' : 'within', `outcome run ${String(run)}`);
        strict_1.default.equal(result.chargedTotalMinor, stored);
        strict_1.default.equal(result.expectedTotalMinor, expected);
        strict_1.default.equal(result.totalVarianceMinor, variance, 'the document variance is not the sum of its line variances');
        // I1: sum of variances = the stored goods subtotal - sum of expected.
        strict_1.default.equal(result.totalVarianceMinor, stored - expected, 'the variances do not reconcile to the stored subtotal');
    }
});
/** The cap, written independently over rationals. */
function oracleCap(ordered, pct, closed, scale) {
    const shape = /^\d+(?:\.\d+)?$/u;
    const places = (text) => (text.split('.')[1] ?? '').length;
    if (!shape.test(ordered) ||
        (pct !== null && !shape.test(pct)) ||
        (closed !== null && !shape.test(closed)) ||
        places(ordered) > scale ||
        (closed !== null && places(closed) > scale))
        return null;
    const unit = { n: 10n ** BigInt(scale), d: 1n };
    const at = (x) => {
        const scaled = times(x, unit);
        return scaled.n / scaled.d;
    };
    const q = ratio(ordered);
    const allowance = times(times(q, ratio(pct ?? '0')), { n: 1n, d: 100n });
    const cap = at(q) + at(allowance) - (closed === null ? 0n : at(ratio(closed)));
    if (cap < 0n)
        return null;
    const digits = String(cap).padStart(scale + 1, '0');
    return scale === 0
        ? digits
        : `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
(0, node_test_1.default)('property: receiptCap agrees with an independent rational oracle on 5,000 random inputs', () => {
    const { random, pick, decimal } = randomDecimals(20261212);
    for (let run = 0; run < 5_000; run += 1) {
        const scale = pick(5);
        const ordered = decimal(1000, scale + 1);
        const pct = random() < 0.2 ? null : decimal(30, 3);
        const closed = random() < 0.4 ? null : decimal(1100, scale + 1);
        const args = JSON.stringify([ordered, pct, closed, scale]);
        strict_1.default.equal((0, index_js_1.receiptCap)(ordered, pct, closed, scale), oracleCap(ordered, pct, closed, scale), `receiptCap${args} disagrees with the oracle`);
    }
});
