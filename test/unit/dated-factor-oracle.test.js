"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const dated_factor_oracle_js_1 = require("../helpers/dated-factor-oracle.js");
// FX-RATES: the oracle the PostgreSQL lookup is compared to. The fixture is in
// the shape of a Bank of Canada Valet response; it is never fetched.
const fixture = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/bank-of-canada/valet-fx-2026-01.json', 'utf8'));
const observations = (0, dated_factor_oracle_js_1.readValetObservations)(fixture);
const rows = observations.map((o, i) => ({
    id: `boc-${i}`,
    company: null,
    kind: 'currency',
    from: o.from,
    to: o.to,
    date: o.date,
    factor: o.factor,
    source: 'bankOfCanada',
    revision: 1,
}));
const usd = (day, company = 'A') => ({
    company,
    kind: 'currency',
    from: 'USD',
    to: 'CAD',
    day,
    source: 'bankOfCanada',
});
(0, node_test_1.default)('the Valet fixture reads exactly, business days only', () => {
    strict_1.default.equal(observations.length, 22);
    strict_1.default.deepEqual(observations.slice(0, 2).map((o) => [o.seriesId, o.date, o.factor]), [
        ['FXUSDCAD', '2026-01-02', '1.374100000000'],
        ['FXEURCAD', '2026-01-02', '1.506800000000'],
    ]);
    strict_1.default.ok(!observations.some((o) => o.date === '2026-01-03'));
    strict_1.default.throws(() => (0, dated_factor_oracle_js_1.readValetObservations)({ seriesDetail: { USDCAD: {} }, observations: [] }), /unknown Valet series/u);
});
(0, node_test_1.default)('factors are exact: no rounding, no float, no zero', () => {
    strict_1.default.equal((0, dated_factor_oracle_js_1.canonicalFactor)('1.3741'), '1.374100000000');
    strict_1.default.equal((0, dated_factor_oracle_js_1.canonicalFactor)('0.000000000001'), '0.000000000001');
    for (const bad of ['1.3741000000001', '0', '0.0', '-1.2', '1e3', ' 1.2', ''])
        strict_1.default.throws(() => (0, dated_factor_oracle_js_1.canonicalFactor)(bad), RangeError, bad);
});
(0, node_test_1.default)('a weekend or holiday reads the last business day, within the age limit', () => {
    const saturday = (0, dated_factor_oracle_js_1.lookupFactor)(rows, usd('2026-01-03'));
    strict_1.default.ok('row' in saturday);
    strict_1.default.equal(saturday.row.date, '2026-01-02');
    strict_1.default.equal(saturday.row.factor, '1.374100000000');
    const lastFresh = (0, dated_factor_oracle_js_1.lookupFactor)(rows, usd('2026-01-21'));
    strict_1.default.ok('row' in lastFresh);
    strict_1.default.equal(lastFresh.row.date, '2026-01-16');
});
(0, node_test_1.default)('a stale or missing rate is refused, never 1', () => {
    strict_1.default.deepEqual((0, dated_factor_oracle_js_1.lookupFactor)(rows, usd('2026-01-22')), {
        refusal: 'ledger.rateStale',
    });
    strict_1.default.deepEqual((0, dated_factor_oracle_js_1.lookupFactor)(rows, usd('2026-01-01')), {
        refusal: 'ledger.rateMissing',
    });
    strict_1.default.deepEqual((0, dated_factor_oracle_js_1.lookupFactor)(rows, { ...usd('2026-01-05'), from: 'CAD', to: 'USD' }), { refusal: 'ledger.rateMissing' });
    strict_1.default.deepEqual((0, dated_factor_oracle_js_1.lookupFactor)(rows, { ...usd('2026-01-05'), to: 'USD' }), {
        refusal: 'ledger.rateInvalid',
    });
    strict_1.default.deepEqual((0, dated_factor_oracle_js_1.lookupFactor)(rows, { ...usd('2026-01-05'), source: 'manual' }), { refusal: 'ledger.rateMissing' });
});
(0, node_test_1.default)('the latest revision answers; a company row precedes the shared row on its date', () => {
    const corrected = [
        ...rows,
        { ...rows[2], id: 'fix', revision: 2, factor: '1.375000000000' },
        {
            ...rows[2],
            id: 'own',
            company: 'A',
            factor: '1.400000000000',
        },
    ];
    const forB = (0, dated_factor_oracle_js_1.lookupFactor)(corrected, usd('2026-01-05', 'B'));
    strict_1.default.ok('row' in forB);
    strict_1.default.equal(forB.row.id, 'fix');
    const forA = (0, dated_factor_oracle_js_1.lookupFactor)(corrected, usd('2026-01-05', 'A'));
    strict_1.default.ok('row' in forA);
    strict_1.default.equal(forA.row.id, 'own');
    strict_1.default.equal((0, dated_factor_oracle_js_1.civilDay)('2026-01-05') - (0, dated_factor_oracle_js_1.civilDay)('2026-01-02'), 3);
});
