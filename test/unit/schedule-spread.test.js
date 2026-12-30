"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const spread_js_1 = require("../../packages/domain/src/schedules/spread.js");
const schedule_spread_oracle_js_1 = require("../helpers/schedule-spread-oracle.js");
const cents = (lines) => lines.map((line) => line.amountMinor);
const sum = (values) => values.reduce((a, b) => a + b, 0n);
const refuses = (code, run) => strict_1.default.throws(run, (error) => error instanceof spread_js_1.ScheduleSpreadRefusal && error.code === code, `must refuse with ${code}`);
/** Seeded PRNG (mulberry32): the property runs are reproducible. */
function prng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const bigTotal = (r) => {
    const digits = int(r, 1, 12);
    return BigInt(Math.max(1, Math.floor(r() * 10 ** digits)));
};
const randomDate = (r) => {
    const y = int(r, 1999, 2101);
    const m = int(r, 1, 12);
    const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const max = m === 2 && leap ? 29 : lengths[m - 1];
    const d = r() < 0.3 ? max : int(r, 1, max);
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
const assertMatchesOracle = (lines, oracle, label) => {
    strict_1.default.deepEqual(lines.map((l) => [l.through, l.cumulativeMinor]), oracle.map((o) => [o.through, o.cumulative]), `${label}: Spread must equal the rational oracle`);
};
// Golden table A (design §2.1): ADR-0093 daily, CAD 1,200.00 over
// [2027-01-15, 2028-01-15), month-end grid. Every one of the 13 lines.
(0, node_test_1.default)('golden A: daily 1,200.00 over 365 days pins all 13 lines', () => {
    const lines = (0, spread_js_1.spreadDaily)({
        totalMinor: 120000n,
        start: '2027-01-15',
        endExclusive: '2028-01-15',
    });
    strict_1.default.equal(lines[0].amountMinor, 5589n, 'January must be 55.89 (17 days, the 31st inclusive)');
    strict_1.default.equal(sum(cents(lines)), 120000n, 'golden A must sum to 1,200.00');
    strict_1.default.deepEqual(lines.map((l) => [l.through, l.amountMinor, l.cumulativeMinor]), [
        ['2027-01-31', 5589n, 5589n],
        ['2027-02-28', 9205n, 14794n],
        ['2027-03-31', 10192n, 24986n],
        ['2027-04-30', 9863n, 34849n],
        ['2027-05-31', 10192n, 45041n],
        ['2027-06-30', 9863n, 54904n],
        ['2027-07-31', 10191n, 65095n],
        ['2027-08-31', 10192n, 75287n],
        ['2027-09-30', 9863n, 85150n],
        ['2027-10-31', 10192n, 95342n],
        ['2027-11-30', 9863n, 105205n],
        ['2027-12-31', 10192n, 115397n],
        ['2028-01-14', 4603n, 120000n],
    ], 'golden A lines must match the design table');
});
// Golden table B (design §2.1, amendment 7, ruling: in service on the 1st,
// full-month convention). All 36 lines; line 2 is 277.78 and line 5 277.77.
const GOLDEN_B = [
    27777n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27777n,
    27778n,
    27778n,
    27778n,
    27778n,
];
(0, node_test_1.default)('golden B: straight line 10,000.00 over 36 months pins all 36 lines', () => {
    const lines = (0, spread_js_1.spreadStraightLine)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-01',
        convention: 'fullMonth',
    });
    strict_1.default.deepEqual(cents(lines), GOLDEN_B, 'golden B lines must be pinned');
    strict_1.default.equal(lines[1].amountMinor, 27778n);
    strict_1.default.equal(lines[4].amountMinor, 27777n);
    strict_1.default.equal(lines[9].cumulativeMinor, 277777n, 'after 10 months 2,777.77');
    strict_1.default.equal(lines[35].cumulativeMinor, 1000000n, 'after 36 exactly 10,000');
    strict_1.default.equal(lines[0].through, '2027-01-31');
    strict_1.default.equal(lines[35].through, '2029-12-31');
    for (const amount of cents(lines))
        strict_1.default.ok(amount === 27777n || amount === 27778n, 'every equal-periods line must be floor(T/n) or floor(T/n)+1');
});
(0, node_test_1.default)('golden B, mid-month start (amendment 8): full month counts the first month whole; actual days is daily', () => {
    const full = (0, spread_js_1.spreadStraightLine)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-15',
        convention: spread_js_1.DEPRECIATION_CONVENTION_RECOMMENDED,
    });
    strict_1.default.equal(spread_js_1.DEPRECIATION_CONVENTION_RECOMMENDED, 'fullMonth');
    strict_1.default.deepEqual(cents(full), GOLDEN_B);
    strict_1.default.equal(full[0].through, '2027-01-31');
    const days = (0, spread_js_1.spreadStraightLine)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-15',
        convention: 'actualDays',
    });
    strict_1.default.equal(days.length, 37);
    strict_1.default.equal(days[0].amountMinor, 15510n, '17 of 1,096 days: 155.10');
    strict_1.default.equal(days[36].through, '2030-01-14');
    strict_1.default.equal(days[36].cumulativeMinor, 1000000n);
    assertMatchesOracle(days, (0, schedule_spread_oracle_js_1.oracleDaily)(1000000n, '2027-01-15', '2030-01-15'), 'actual days');
});
(0, node_test_1.default)('golden C: full-month disposal after 10 months leaves 2,777.77 and a 777.77 gain', () => {
    const lines = (0, spread_js_1.spreadStraightLine)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-01',
        convention: 'fullMonth',
    });
    const standing = (0, spread_js_1.linesBeforeDisposal)(lines, '2027-11-20', 'fullMonth');
    strict_1.default.equal(standing.length, 10, 'the disposal month counts none');
    const accumulated = sum(cents(standing));
    strict_1.default.equal(accumulated, 277777n, 'accumulated must be 2,777.77');
    strict_1.default.equal(800000n - (1000000n - accumulated), 77777n, 'gain 777.77');
    strict_1.default.equal((0, spread_js_1.linesBeforeDisposal)(lines, '2027-11-01', 'fullMonth').length, 10);
    strict_1.default.equal((0, spread_js_1.linesBeforeDisposal)(lines, '2027-10-31', 'fullMonth').length, 9);
});
// Review finding 1: a month cut of an actual-days schedule would drop the days
// before the disposal day (10,000.00 / 36 from 2027-01-15, disposed 2027-11-20:
// 2,645.98 instead of 2,819.34). Only the full-month cut is defined.
(0, node_test_1.default)('disposal under actual days is refused, never cut by whole months', () => {
    const lines = (0, spread_js_1.spreadStraightLine)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-15',
        convention: 'actualDays',
    });
    refuses('SPREAD_CONVENTION_UNSUPPORTED', () => (0, spread_js_1.linesBeforeDisposal)(lines, '2027-11-20', 'actualDays'));
});
(0, node_test_1.default)('declining balance (ruled): yearly rate x opening value / 12, the Recommended formula', () => {
    strict_1.default.equal(spread_js_1.DECLINING_BALANCE_FORMULA_RECOMMENDED, 'yearlyOpeningValue');
    const lines = (0, spread_js_1.spreadDecliningBalance)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-01',
        yearlyRate: '0.30',
        formula: 'yearlyOpeningValue',
        switchToStraightLine: false,
    });
    const amounts = cents(lines);
    strict_1.default.deepEqual(amounts.slice(0, 35), [
        ...Array(12).fill(25000n),
        ...Array(12).fill(17500n),
        ...Array(11).fill(12250n),
    ], 'year 1 250.00 a month on 10,000; year 2 175.00 on 7,000; year 3 122.50 on 4,900');
    strict_1.default.equal(lines[23].cumulativeMinor, 510000n);
    strict_1.default.equal(sum(amounts), 1000000n, 'the last month of life must take the remainder to salvage');
    strict_1.default.equal(amounts[35], 355250n);
});
(0, node_test_1.default)('declining balance (design text): monthly compounding 250.00, 243.75, 237.65', () => {
    const lines = (0, spread_js_1.spreadDecliningBalance)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 120,
        inService: '2027-01-01',
        yearlyRate: '0.30',
        formula: 'monthlyCompound',
        switchToStraightLine: false,
    });
    strict_1.default.deepEqual(cents(lines).slice(0, 3), [25000n, 24375n, 23765n]);
    strict_1.default.deepEqual(lines.slice(0, 3).map((l) => l.cumulativeMinor), [25000n, 49375n, 73140n]);
    strict_1.default.equal(lines[119].cumulativeMinor, 1000000n);
});
(0, node_test_1.default)('declining balance switches to straight line when that is larger', () => {
    const lines = (0, spread_js_1.spreadDecliningBalance)({
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 60,
        inService: '2027-01-01',
        yearlyRate: '0.30',
        formula: 'yearlyOpeningValue',
        switchToStraightLine: true,
    });
    strict_1.default.equal(lines[23].amountMinor, 17500n, 'year 2 stays declining');
    strict_1.default.equal(lines[24].amountMinor, 13611n, '4,900.00 over 36: 136.11');
    strict_1.default.equal(lines[59].cumulativeMinor, 1000000n);
    for (const amount of cents(lines).slice(24))
        strict_1.default.ok(amount === 13611n || amount === 13612n);
});
// Review finding 4: at month 39 straight line over the rest (57 over 19 = 3)
// EQUALS the declining amount (3), so it does not switch; month 40 is the
// declining 0.04, where switching on equality would give 0.03.
(0, node_test_1.default)('declining balance does not switch when straight line only equals the declining amount', () => {
    const lines = (0, spread_js_1.spreadDecliningBalance)({
        costMinor: 756n,
        salvageMinor: 0n,
        lifeMonths: 57,
        inService: '2027-01-01',
        yearlyRate: '0.79',
        formula: 'monthlyCompound',
        switchToStraightLine: true,
    });
    strict_1.default.equal(lines[37].cumulativeMinor, 699n, 'before month 39: 6.99');
    strict_1.default.equal(lines[38].amountMinor, 3n, 'month 39: 57 over 19 = 3 = declining');
    strict_1.default.deepEqual([lines[39].amountMinor, lines[39].cumulativeMinor], [4n, 706n], 'equality must not switch: month 40 stays declining at 0.04');
    strict_1.default.equal(lines[56].cumulativeMinor, 756n);
});
(0, node_test_1.default)('declining balance never crosses salvage', () => {
    const lines = (0, spread_js_1.spreadDecliningBalance)({
        costMinor: 1000000n,
        salvageMinor: 100000n,
        lifeMonths: 36,
        inService: '2027-01-01',
        yearlyRate: '1',
        formula: 'yearlyOpeningValue',
        switchToStraightLine: false,
    });
    for (const line of lines)
        strict_1.default.ok(line.cumulativeMinor <= 900000n && line.amountMinor >= 0n, 'accumulated depreciation must never exceed cost - salvage');
    strict_1.default.equal(lines[35].cumulativeMinor, 900000n);
});
(0, node_test_1.default)('milestone and progress releases: 33.3%, 66.7%, 100% of 1,000.00 is 333.00, 334.00, 333.00', () => {
    const lines = (0, spread_js_1.spreadReleases)({
        totalMinor: 100000n,
        denominator: 1000n,
        releases: [
            { through: '2027-02-10', numerator: 333n },
            { through: '2027-03-05', numerator: 334n },
            { through: '2027-03-05', numerator: 333n },
        ],
    });
    strict_1.default.deepEqual(cents(lines), [33300n, 33400n, 33300n]);
    strict_1.default.equal(lines[2].cumulativeMinor, 100000n);
    const partial = (0, spread_js_1.spreadReleases)({
        totalMinor: 100n,
        denominator: 3n,
        releases: [{ through: '2027-02-10', numerator: 1n }],
    });
    strict_1.default.deepEqual(cents(partial), [33n], 'an incomplete schedule floors');
});
(0, node_test_1.default)('manual amounts must sum exactly to the total', () => {
    const lines = (0, spread_js_1.spreadManual)({
        totalMinor: 10000n,
        lines: [
            { through: '2027-01-31', amountMinor: 2500n },
            { through: '2027-02-28', amountMinor: 0n },
            { through: '2027-06-30', amountMinor: 7500n },
        ],
    });
    strict_1.default.deepEqual(lines.map((l) => l.cumulativeMinor), [2500n, 2500n, 10000n]);
});
// Design control C2: equal periods of 100.00 over 3 must sum to 100.00.
(0, node_test_1.default)('C2: equal periods of 100.00 over 3 months sum to 100.00 (33.33, 33.33, 33.34)', () => {
    const lines = (0, spread_js_1.spreadEqualPeriods)({
        totalMinor: 10000n,
        start: '2027-01-31',
        periods: 3,
    });
    strict_1.default.equal(sum(cents(lines)), 10000n, 'C2: Σ must be exactly 100.00');
    strict_1.default.deepEqual(lines.map((l) => [l.through, l.amountMinor]), [
        ['2027-01-31', 3333n],
        ['2027-02-28', 3333n],
        ['2027-03-31', 3334n],
    ], 'CAD 100.00 over 3 months: 33.33, 33.33, 33.34');
});
// Review finding 3: every arm of the dispatch equals the direct call.
(0, node_test_1.default)('spreadSchedule dispatches each method to its own calculation', () => {
    const daily = {
        totalMinor: 120000n,
        start: '2027-01-15',
        endExclusive: '2028-01-15',
    };
    const equal = { totalMinor: 10000n, start: '2027-01-31', periods: 3 };
    const straight = {
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-15',
        convention: 'actualDays',
    };
    const declining = {
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 60,
        inService: '2027-01-01',
        yearlyRate: '0.30',
        formula: 'monthlyCompound',
        switchToStraightLine: true,
    };
    const releases = {
        totalMinor: 100000n,
        denominator: 1000n,
        releases: [
            { through: '2027-02-10', numerator: 333n },
            { through: '2027-03-05', numerator: 667n },
        ],
    };
    const manual = {
        totalMinor: 100n,
        lines: [
            { through: '2027-01-31', amountMinor: 30n },
            { through: '2027-02-28', amountMinor: 70n },
        ],
    };
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'daily', ...daily }), (0, spread_js_1.spreadDaily)(daily), 'daily arm');
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'equalPeriods', ...equal }), (0, spread_js_1.spreadEqualPeriods)(equal), 'equalPeriods arm');
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'straightLine', ...straight }), (0, spread_js_1.spreadStraightLine)(straight), 'straightLine arm');
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'decliningBalance', ...declining }), (0, spread_js_1.spreadDecliningBalance)(declining), 'decliningBalance arm');
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'releases', ...releases }), (0, spread_js_1.spreadReleases)(releases), 'releases arm');
    strict_1.default.deepEqual((0, spread_js_1.spreadSchedule)({ method: 'manual', ...manual }), (0, spread_js_1.spreadManual)(manual), 'manual arm');
    refuses('SPREAD_CONVENTION_UNSUPPORTED', () => (0, spread_js_1.spreadSchedule)({ method: 'nope' }));
});
(0, node_test_1.default)('negative and zero inputs are refused by name', () => {
    const sl = {
        costMinor: 1000000n,
        salvageMinor: 0n,
        lifeMonths: 36,
        inService: '2027-01-01',
        convention: 'fullMonth',
    };
    const db = {
        ...sl,
        yearlyRate: '0.30',
        formula: 'yearlyOpeningValue',
        switchToStraightLine: false,
    };
    refuses('SPREAD_TOTAL_NEGATIVE', () => (0, spread_js_1.equalPeriodAmounts)(-100n, 3));
    refuses('SPREAD_TOTAL_ZERO', () => (0, spread_js_1.equalPeriodAmounts)(0n, 3));
    refuses('SPREAD_PERIODS_NOT_POSITIVE', () => (0, spread_js_1.equalPeriodAmounts)(100n, 0));
    refuses('SPREAD_PERIODS_NOT_POSITIVE', () => (0, spread_js_1.equalPeriodAmounts)(100n, -2));
    refuses('SPREAD_PERIODS_NOT_POSITIVE', () => (0, spread_js_1.equalPeriodAmounts)(100n, 1.5));
    refuses('SPREAD_PERIODS_TOO_MANY', () => (0, spread_js_1.equalPeriodAmounts)(100n, 1201));
    refuses('SPREAD_TOTAL_NEGATIVE', () => (0, spread_js_1.spreadDaily)({
        totalMinor: -1n,
        start: '2027-01-01',
        endExclusive: '2027-02-01',
    }));
    refuses('SPREAD_RANGE_EMPTY', () => (0, spread_js_1.spreadDaily)({
        totalMinor: 1n,
        start: '2027-01-01',
        endExclusive: '2027-01-01',
    }));
    refuses('SPREAD_DATE_INVALID', () => (0, spread_js_1.spreadDaily)({
        totalMinor: 1n,
        start: '2027-02-29',
        endExclusive: '2027-04-01',
    }));
    refuses('SPREAD_TOTAL_NEGATIVE', () => (0, spread_js_1.spreadStraightLine)({ ...sl, costMinor: -1n }));
    refuses('SPREAD_TOTAL_ZERO', () => (0, spread_js_1.spreadStraightLine)({ ...sl, costMinor: 0n }));
    refuses('SPREAD_SALVAGE_NEGATIVE', () => (0, spread_js_1.spreadStraightLine)({ ...sl, salvageMinor: -1n }));
    refuses('SPREAD_SALVAGE_NOT_BELOW_COST', () => (0, spread_js_1.spreadStraightLine)({ ...sl, salvageMinor: 1000000n }));
    refuses('SPREAD_PERIODS_NOT_POSITIVE', () => (0, spread_js_1.spreadStraightLine)({ ...sl, lifeMonths: 0 }));
    refuses('SPREAD_RATE_INVALID', () => (0, spread_js_1.spreadDecliningBalance)({ ...db, yearlyRate: '0' }));
    refuses('SPREAD_RATE_INVALID', () => (0, spread_js_1.spreadDecliningBalance)({ ...db, yearlyRate: '-0.3' }));
    refuses('SPREAD_RATE_INVALID', () => (0, spread_js_1.spreadDecliningBalance)({ ...db, yearlyRate: '1.01' }));
    refuses('SPREAD_CONVENTION_UNSUPPORTED', () => (0, spread_js_1.spreadDecliningBalance)({ ...db, convention: 'actualDays' }));
    refuses('SPREAD_AMOUNT_NEGATIVE', () => (0, spread_js_1.spreadManual)({
        totalMinor: 100n,
        lines: [
            { through: '2027-01-31', amountMinor: 101n },
            { through: '2027-02-28', amountMinor: -1n },
        ],
    }));
    refuses('SPREAD_MANUAL_SUM_MISMATCH', () => (0, spread_js_1.spreadManual)({
        totalMinor: 100n,
        lines: [{ through: '2027-01-31', amountMinor: 99n }],
    }));
    refuses('SPREAD_MANUAL_EMPTY', () => (0, spread_js_1.spreadManual)({ totalMinor: 100n, lines: [] }));
    refuses('SPREAD_DATES_NOT_INCREASING', () => (0, spread_js_1.spreadManual)({
        totalMinor: 100n,
        lines: [
            { through: '2027-02-28', amountMinor: 50n },
            { through: '2027-01-31', amountMinor: 50n },
        ],
    }));
    refuses('SPREAD_DATES_NOT_INCREASING', () => (0, spread_js_1.spreadManual)({
        totalMinor: 100n,
        lines: [
            { through: '2027-01-31', amountMinor: 50n },
            { through: '2027-01-31', amountMinor: 50n },
        ],
    }));
    refuses('SPREAD_DATES_NOT_INCREASING', () => (0, spread_js_1.spreadReleases)({
        totalMinor: 100n,
        denominator: 10n,
        releases: [
            { through: '2027-02-28', numerator: 5n },
            { through: '2027-01-31', numerator: 5n },
        ],
    }));
    refuses('SPREAD_AMOUNT_NOT_MINOR_UNITS', () => (0, spread_js_1.equalPeriodAmounts)(100, 3));
    refuses('SPREAD_AMOUNT_NOT_MINOR_UNITS', () => (0, spread_js_1.spreadStraightLine)({ ...sl, salvageMinor: 0 }));
    refuses('SPREAD_AMOUNT_NOT_MINOR_UNITS', () => (0, spread_js_1.spreadManual)({
        totalMinor: 100n,
        lines: [{ through: '2027-01-31', amountMinor: 100 }],
    }));
    refuses('SPREAD_RELEASE_NOT_POSITIVE', () => (0, spread_js_1.spreadReleases)({
        totalMinor: 100n,
        denominator: 10n,
        releases: [{ through: '2027-01-31', numerator: 0n }],
    }));
    refuses('SPREAD_RELEASE_NOT_POSITIVE', () => (0, spread_js_1.spreadReleases)({
        totalMinor: 100n,
        denominator: 10n,
        releases: [{ through: '2027-01-31', numerator: -1n }],
    }));
    refuses('SPREAD_RELEASE_EXCEEDS_TOTAL', () => (0, spread_js_1.spreadReleases)({
        totalMinor: 100n,
        denominator: 10n,
        releases: [
            { through: '2027-01-31', numerator: 6n },
            { through: '2027-02-28', numerator: 5n },
        ],
    }));
});
(0, node_test_1.default)('property: equal periods, every line floor(T/n) or floor(T/n)+1, cumulative exact, total exact', () => {
    const r = prng(20261211);
    for (let i = 0; i < 600; i += 1) {
        const total = bigTotal(r);
        const n = int(r, 1, i % 10 === 0 ? 1200 : 480);
        const start = randomDate(r);
        const lines = (0, spread_js_1.spreadEqualPeriods)({ totalMinor: total, start, periods: n });
        const low = total / BigInt(n);
        strict_1.default.equal(lines.length, n);
        strict_1.default.equal(sum(cents(lines)), total, `Σ must be T (${total}/${n})`);
        for (const amount of cents(lines))
            strict_1.default.ok(amount === low || amount === low + 1n, `${total}/${n}`);
        assertMatchesOracle(lines, (0, schedule_spread_oracle_js_1.oracleEqualPeriods)(total, start, n), 'equal');
    }
});
(0, node_test_1.default)('property: daily over random ranges equals the rational oracle and sums to T', () => {
    const r = prng(93);
    let compared = 0;
    for (let i = 0; i < 400; i += 1) {
        const total = bigTotal(r);
        const start = randomDate(r);
        // The end is drawn after the start, within 99 years (at most 1,189 lines).
        const end = (0, schedule_spread_oracle_js_1.oracleAddDays)(start, int(r, 1, r() < 0.5 ? 800 : 36159));
        const lines = (0, spread_js_1.spreadDaily)({ totalMinor: total, start, endExclusive: end });
        strict_1.default.equal(sum(cents(lines)), total);
        strict_1.default.ok(cents(lines).every((amount) => amount >= 0n));
        assertMatchesOracle(lines, (0, schedule_spread_oracle_js_1.oracleDaily)(total, start, end), 'daily');
        compared += 1;
    }
    strict_1.default.equal(compared, 400, 'every daily case must reach the oracle');
});
(0, node_test_1.default)('property: declining balance equals the rational oracle, stays above salvage and ends on it', () => {
    const r = prng(7);
    for (let i = 0; i < 300; i += 1) {
        const cost = bigTotal(r) + 1n;
        const salvage = r() < 0.5 ? 0n : cost / BigInt(int(r, 2, 20));
        const life = int(r, 1, 240);
        const percent = int(r, 1, 100);
        const formula = r() < 0.5 ? 'yearlyOpeningValue' : 'monthlyCompound';
        const switchToStraightLine = r() < 0.5;
        const start = randomDate(r);
        const lines = (0, spread_js_1.spreadDecliningBalance)({
            costMinor: cost,
            salvageMinor: salvage,
            lifeMonths: life,
            inService: start,
            yearlyRate: (percent / 100).toFixed(2),
            formula,
            switchToStraightLine,
        });
        const base = cost - salvage;
        strict_1.default.equal(sum(cents(lines)), base);
        strict_1.default.ok(cents(lines).every((amount) => amount >= 0n));
        strict_1.default.ok(lines.every((l) => l.cumulativeMinor <= base));
        assertMatchesOracle(lines, (0, schedule_spread_oracle_js_1.oracleDecliningBalance)({
            cost,
            salvage,
            life,
            start,
            rate: new schedule_spread_oracle_js_1.Q(BigInt(percent), 100n),
            formula,
            switchToStraightLine,
        }), 'declining');
    }
});
(0, node_test_1.default)('property: releases equal the rational oracle and never lose or double a cent', () => {
    const r = prng(11);
    let compared = 0;
    for (let i = 0; i < 300; i += 1) {
        const total = bigTotal(r);
        const denominator = BigInt(int(r, 1, 1000));
        const releases = [];
        let left = denominator;
        let through = randomDate(r);
        while (left > 0n) {
            const take = BigInt(int(r, 1, Number(left)));
            releases.push({ through, numerator: take });
            left -= take;
            through = (0, schedule_spread_oracle_js_1.oracleAddDays)(through, int(r, 0, 40));
        }
        const lines = (0, spread_js_1.spreadReleases)({ totalMinor: total, denominator, releases });
        strict_1.default.equal(sum(cents(lines)), total);
        strict_1.default.ok(cents(lines).every((amount) => amount >= 0n));
        assertMatchesOracle(lines, (0, schedule_spread_oracle_js_1.oracleReleases)(total, denominator, releases), 'releases');
        compared += 1;
    }
    strict_1.default.equal(compared, 300, 'every release case must reach the oracle');
});
