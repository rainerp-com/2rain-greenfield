"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cca_catalog_js_1 = require("../../packages/domain/src/bookkeeping/cca-catalog.js");
const cca_js_1 = require("../../packages/domain/src/bookkeeping/cca.js");
// The independent oracle: billing's rational, written separately from cca.ts.
const fraction_js_1 = require("../../packages/domain/src/billing/fraction.js");
const calendarYear = (year) => ({
    taxYearStart: `${year}-01-01`,
    taxYearEnd: `${year + 1}-01-01`,
});
const pick = (r) => ({
    maximum: r.maximumMinor,
    claim: r.claimMinor,
    recapture: r.recaptureMinor,
    terminalLoss: r.terminalLossMinor,
    closing: r.closingUccMinor,
});
/** The refusal code, or "computed" when the year computes. */
const outcome = (run) => {
    try {
        run();
        return 'computed';
    }
    catch (error) {
        return error instanceof cca_js_1.CcaRefusal ? error.code : String(error);
    }
};
const year2027 = {
    classId: '8',
    currency: 'CAD',
    ...calendarYear(2027),
    openingUccMinor: 1000000n,
    additions: [{ costMinor: 500000n, availableForUseDay: '2027-03-01' }],
    disposals: [
        { proceedsMinor: 100000n, capitalCostMinor: 200000n, day: '2027-06-01' },
    ],
    propertyRemainsAtYearEnd: true,
};
const oracleD = (proceedsMinor) => (0, cca_js_1.ccaPoolSchedule)([
    {
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2017),
        additions: [{ costMinor: 5000000n, availableForUseDay: '2017-03-01' }],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    },
    {
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2018),
        additions: [],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    },
    {
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2019),
        additions: [],
        disposals: [
            { proceedsMinor, capitalCostMinor: 5000000n, day: '2019-06-30' },
        ],
        propertyRemainsAtYearEnd: false,
    },
]);
(0, node_test_1.default)('CCA-1 oracle D: truck 50,000.00 in class 10 at 30% under the half-year rule gives 7,500.00, 12,750.00, then recapture 5,250.00', () => {
    const [y1, y2, y3] = oracleD(3500000n);
    strict_1.default.deepEqual(pick(y1), {
        maximum: 750000n,
        claim: 750000n,
        recapture: 0n,
        terminalLoss: 0n,
        closing: 4250000n,
    });
    strict_1.default.equal(y1.firstYearAdjustment, '-2500000');
    strict_1.default.deepEqual(pick(y2), {
        maximum: 1275000n,
        claim: 1275000n,
        recapture: 0n,
        terminalLoss: 0n,
        closing: 2975000n,
    });
    strict_1.default.deepEqual(pick(y3), {
        maximum: 0n,
        claim: 0n,
        recapture: 525000n,
        terminalLoss: 0n,
        closing: 0n,
    });
    strict_1.default.equal(y1.confirmation, 'accountantToConfirm');
});
(0, node_test_1.default)('CCA-1 oracle D variant: proceeds 60,000.00 above cost deduct only the cost; recapture 20,250.00 and 10,000.00 is a capital gain', () => {
    const y3 = oracleD(6000000n)[2];
    strict_1.default.deepEqual({
        deducted: y3.deductedProceedsMinor,
        recapture: y3.recaptureMinor,
        aboveCost: y3.proceedsAboveCostMinor,
    }, { deducted: 5000000n, recapture: 2025000n, aboveCost: 1000000n });
});
(0, node_test_1.default)('CCA-1: the accelerated first-year factor reads the available-for-use day (truck in 2020: 22,500.00)', () => {
    const year = (0, cca_js_1.ccaPoolYear)({
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2020),
        openingUccMinor: 0n,
        additions: [{ costMinor: 5000000n, availableForUseDay: '2020-05-01' }],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    });
    strict_1.default.equal(year.maximumMinor, 2250000n);
    const ineligible = (0, cca_js_1.ccaPoolYear)({
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2020),
        openingUccMinor: 0n,
        additions: [
            {
                costMinor: 5000000n,
                availableForUseDay: '2020-05-01',
                acceleratedIneligible: true,
            },
        ],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    });
    strict_1.default.equal(ineligible.maximumMinor, 750000n);
});
(0, node_test_1.default)('CCA-1: the first-year factor applies to net additions, and proceeds reduce the lowest factor first', () => {
    // 2020: the accelerated group's factor is 1.5, the ineligible group's 0.5, so
    // gross additions (10,800.00) and highest-factor-first (10,200.00) each give
    // their own figure, distinct from the correct 11,400.00.
    const year = (0, cca_js_1.ccaPoolYear)({
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2020),
        openingUccMinor: 2000000n,
        additions: [
            { costMinor: 1000000n, availableForUseDay: '2020-02-01' },
            {
                costMinor: 1000000n,
                availableForUseDay: '2020-03-01',
                acceleratedIneligible: true,
            },
        ],
        disposals: [
            {
                proceedsMinor: 400000n,
                capitalCostMinor: 400000n,
                day: '2020-04-01',
            },
        ],
        propertyRemainsAtYearEnd: true,
    });
    // 20,000 + 20,000 − 4,000 = 36,000. Proceeds reduce the 0.5 group to 6,000
    // (−3,000); the 1.5 group keeps 10,000 (+5,000); base 38,000 × 30% = 11,400.
    strict_1.default.deepEqual({ adjustment: year.firstYearAdjustment, maximum: year.maximumMinor }, { adjustment: '200000', maximum: 1140000n });
});
(0, node_test_1.default)('CCA-1: a short tax year prorates the maximum by days over 365', () => {
    const year = (0, cca_js_1.ccaPoolYear)({
        classId: '8',
        currency: 'CAD',
        taxYearStart: '2027-01-01',
        taxYearEnd: '2027-07-01',
        openingUccMinor: 10000000n,
        additions: [],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    });
    // 100,000.00 × 20% × 181/365 = 9,917.808… → floor 9,917.80.
    strict_1.default.deepEqual({ fraction: year.shortYearFraction, maximum: year.maximumMinor }, { fraction: '181/365', maximum: 991780n });
});
(0, node_test_1.default)('CCA-1: a claim is optional and never above the maximum', () => {
    const input = {
        classId: '8',
        currency: 'CAD',
        ...calendarYear(2027),
        openingUccMinor: 1000000n,
        additions: [],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    };
    const full = (0, cca_js_1.ccaPoolYear)(input);
    strict_1.default.deepEqual([full.claimSource, full.claimMinor, full.closingUccMinor], ['maximum', 200000n, 800000n]);
    const partial = (0, cca_js_1.ccaPoolYear)({ ...input, claimMinor: 50000n });
    strict_1.default.deepEqual([partial.claimSource, partial.claimMinor, partial.closingUccMinor], ['person', 50000n, 950000n]);
    const none = (0, cca_js_1.ccaPoolYear)({ ...input, claimMinor: 0n });
    strict_1.default.equal(none.closingUccMinor, 1000000n);
    strict_1.default.throws(() => (0, cca_js_1.ccaPoolYear)({ ...input, claimMinor: 200001n }), (error) => error instanceof cca_js_1.CcaRefusal && error.code === 'cca.claimExceedsMaximum', 'a claim above the maximum is refused by name');
});
(0, node_test_1.default)('CCA-1: a class with no property left and a positive balance gives a terminal loss and no claim', () => {
    const input = {
        classId: '8',
        currency: 'CAD',
        ...calendarYear(2027),
        openingUccMinor: 1000000n,
        additions: [],
        disposals: [
            {
                proceedsMinor: 300000n,
                capitalCostMinor: 2000000n,
                day: '2027-05-01',
            },
        ],
        propertyRemainsAtYearEnd: false,
    };
    strict_1.default.deepEqual(pick((0, cca_js_1.ccaPoolYear)(input)), {
        maximum: 0n,
        claim: 0n,
        recapture: 0n,
        terminalLoss: 700000n,
        closing: 0n,
    });
    strict_1.default.throws(() => (0, cca_js_1.ccaPoolYear)({ ...input, claimMinor: 1n }), (error) => error instanceof cca_js_1.CcaRefusal && error.code === 'cca.claimNotAllowed');
    // Property left: no terminal loss; the pool continues.
    const continuing = (0, cca_js_1.ccaPoolYear)({ ...input, propertyRemainsAtYearEnd: true });
    strict_1.default.deepEqual([continuing.terminalLossMinor, continuing.closingUccMinor], [0n, 560000n]);
});
(0, node_test_1.default)('CCA-1 amendment 20: every class with its own rules is refused by name, never computed as a pool', () => {
    // Even a caller's rows that model the class as an ordinary pool cannot make it
    // compute: the refusal comes before any row lookup.
    const poolRowsForRefused = cca_catalog_js_1.CCA_REFUSED_CLASSES.map((entry) => ({ ...cca_catalog_js_1.CCA_CLASS_ROWS[0], classId: entry.classId }));
    const rowsWithRefused = [...cca_catalog_js_1.CCA_CLASS_ROWS, ...poolRowsForRefused];
    const base = {
        classId: '10',
        currency: 'CAD',
        ...calendarYear(2027),
        openingUccMinor: 0n,
        additions: [{ costMinor: 4000000n, availableForUseDay: '2027-02-01' }],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    };
    const codes = cca_catalog_js_1.CCA_REFUSED_CLASSES.map((entry) => {
        try {
            (0, cca_js_1.ccaPoolYear)({ ...base, classId: entry.classId }, rowsWithRefused);
            return `${entry.classId}: computed`;
        }
        catch (error) {
            strict_1.default.ok(error instanceof cca_js_1.CcaRefusal);
            strict_1.default.ok(error.message.includes(entry.rule), error.message);
            return `${entry.classId}: ${error.code}`;
        }
    });
    strict_1.default.deepEqual(codes, cca_catalog_js_1.CCA_REFUSED_CLASSES.map((entry) => `${entry.classId}: cca.classRuleNotModelled`));
    for (const id of ['10.1', '54', '13', '14', '12'])
        strict_1.default.ok(cca_catalog_js_1.CCA_REFUSED_CLASSES.some((entry) => entry.classId === id), id);
});
(0, node_test_1.default)('CCA-1 catalog: every rate, factor and date range is a data row marked accountant to confirm, and the factor ranges tile', () => {
    const ids = cca_catalog_js_1.CCA_CLASS_ROWS.map((row) => row.classId);
    strict_1.default.equal(new Set(ids).size, ids.length);
    for (const row of cca_catalog_js_1.CCA_CLASS_ROWS) {
        strict_1.default.equal(row.confirmation, 'accountantToConfirm');
        strict_1.default.match(row.rate, /^0\.\d+$/u);
        strict_1.default.ok(!cca_catalog_js_1.CCA_REFUSED_CLASSES.some((r) => r.classId === row.classId));
        const factors = row.firstYearFactors;
        strict_1.default.equal(factors[0].from, null, row.classId);
        strict_1.default.equal(factors.at(-1).to, null, row.classId);
        factors.forEach((factor, index) => {
            strict_1.default.equal(factor.confirmation, 'accountantToConfirm');
            if (index > 0)
                strict_1.default.equal(factor.from, factors[index - 1].to);
        });
    }
});
(0, node_test_1.default)('CCA-1 catalog version 1 is pinned row by row: class, rate, factor boundaries and factors, as the record lists them for the accountant', () => {
    const general = [
        [null, '2018-11-21', '0.5', '0.5'],
        ['2018-11-21', '2024-01-01', '1.5', '0.5'],
        ['2024-01-01', '2028-01-01', '1', '0.5'],
        ['2028-01-01', null, '0.5', '0.5'],
    ];
    const rates = [
        ['1', '0.04'],
        ['3', '0.05'],
        ['6', '0.10'],
        ['8', '0.20'],
        ['10', '0.30'],
        ['16', '0.40'],
        ['17', '0.08'],
        ['38', '0.30'],
        ['43', '0.30'],
        ['44', '0.25'],
        ['46', '0.30'],
        ['50', '0.55'],
    ];
    strict_1.default.equal(cca_catalog_js_1.CCA_CATALOG_VERSION, 1);
    strict_1.default.deepEqual(cca_catalog_js_1.CCA_CLASS_ROWS.map((row) => ({
        classId: row.classId,
        rate: row.rate,
        method: row.method,
        prorateShortYear: row.prorateShortYear,
        effective: [row.effectiveFrom, row.effectiveTo],
        factors: row.firstYearFactors.map((f) => [
            f.from,
            f.to,
            f.factor,
            f.ineligibleFactor,
        ]),
        catalogVersion: row.catalogVersion,
    })), rates.map(([classId, rate]) => ({
        classId,
        rate,
        method: 'decliningBalancePool',
        prorateShortYear: true,
        effective: [null, null],
        factors: general,
        catalogVersion: 1,
    })));
    strict_1.default.deepEqual(cca_catalog_js_1.CCA_REFUSED_CLASSES.map((entry) => [entry.classId, entry.catalogVersion]), [
        '10.1',
        '54',
        '13',
        '14',
        '14.1',
        '12',
        '29',
        '53',
        '43.1',
        '43.2',
        '55',
    ].map((id) => [id, 1]));
    strict_1.default.deepEqual([cca_catalog_js_1.CCA_SHORT_YEAR_DENOMINATOR_DAYS, cca_catalog_js_1.CCA_LONGEST_TAX_YEAR_DAYS], [365, 371]);
});
(0, node_test_1.default)('CCA-1 refusal cca.currencyNotCad: a non-CAD year is refused', () => {
    strict_1.default.equal(outcome(() => (0, cca_js_1.ccaPoolYear)({ ...year2027, currency: 'USD' })), 'cca.currencyNotCad');
});
(0, node_test_1.default)('CCA-1 refusal cca.classUnknownForDate: an unknown class, or a class with two rows for the year, is refused', () => {
    strict_1.default.equal(outcome(() => (0, cca_js_1.ccaPoolYear)({ ...year2027, classId: '99' })), 'cca.classUnknownForDate');
    const doubled = [...cca_catalog_js_1.CCA_CLASS_ROWS, cca_catalog_js_1.CCA_CLASS_ROWS[3]];
    strict_1.default.equal(cca_catalog_js_1.CCA_CLASS_ROWS[3].classId, '8');
    strict_1.default.equal(outcome(() => (0, cca_js_1.ccaPoolYear)(year2027, doubled)), 'cca.classUnknownForDate');
});
(0, node_test_1.default)('CCA-1 refusal cca.factorUnknownForDate: an addition day no first-year factor covers is refused', () => {
    const gap = {
        ...cca_catalog_js_1.CCA_CLASS_ROWS[3],
        firstYearFactors: cca_catalog_js_1.CCA_CLASS_ROWS[3].firstYearFactors.filter((factor) => factor.from !== '2024-01-01'),
    };
    strict_1.default.equal(outcome(() => (0, cca_js_1.ccaPoolYear)(year2027, [gap])), 'cca.factorUnknownForDate');
});
(0, node_test_1.default)('CCA-1 refusal cca.taxYearInvalid: a year under 1 day or over 371 days, or a malformed year day, is refused; 371 days computes', () => {
    const span = (taxYearStart, taxYearEnd) => outcome(() => (0, cca_js_1.ccaPoolYear)({
        ...year2027,
        taxYearStart,
        taxYearEnd,
        additions: [],
        disposals: [],
    }));
    strict_1.default.deepEqual({
        zero: span('2027-01-01', '2027-01-01'),
        negative: span('2027-01-02', '2027-01-01'),
        oneDay: span('2027-01-01', '2027-01-02'),
        days371: span('2027-01-01', '2028-01-07'),
        days372: span('2027-01-01', '2028-01-08'),
        malformedStart: span('2027-13-01', '2028-01-01'),
        malformedEnd: span('2027-01-01', '2028-02-30'),
    }, {
        zero: 'cca.taxYearInvalid',
        negative: 'cca.taxYearInvalid',
        oneDay: 'computed',
        days371: 'computed',
        days372: 'cca.taxYearInvalid',
        malformedStart: 'cca.taxYearInvalid',
        malformedEnd: 'cca.taxYearInvalid',
    });
});
(0, node_test_1.default)('CCA-1 refusal cca.dayInvalid: a malformed addition or disposal day is refused under its own name', () => {
    strict_1.default.deepEqual({
        addition: outcome(() => (0, cca_js_1.ccaPoolYear)({
            ...year2027,
            additions: [{ costMinor: 1n, availableForUseDay: '2027-02-30' }],
        })),
        disposal: outcome(() => (0, cca_js_1.ccaPoolYear)({
            ...year2027,
            disposals: [
                { proceedsMinor: 1n, capitalCostMinor: 1n, day: '2027-02-30' },
            ],
        })),
    }, { addition: 'cca.dayInvalid', disposal: 'cca.dayInvalid' });
});
(0, node_test_1.default)('CCA-1 refusal cca.dayOutsideTaxYear: an addition or disposal before the start or on the end day is refused', () => {
    const addition = (availableForUseDay) => outcome(() => (0, cca_js_1.ccaPoolYear)({
        ...year2027,
        additions: [{ costMinor: 1n, availableForUseDay }],
    }));
    const disposal = (day) => outcome(() => (0, cca_js_1.ccaPoolYear)({
        ...year2027,
        disposals: [{ proceedsMinor: 1n, capitalCostMinor: 1n, day }],
    }));
    strict_1.default.deepEqual({
        additionBefore: addition('2026-12-31'),
        additionFirstDay: addition('2027-01-01'),
        additionLastDay: addition('2027-12-31'),
        additionEnd: addition('2028-01-01'),
        disposalBefore: disposal('2026-12-31'),
        disposalLastDay: disposal('2027-12-31'),
        disposalEnd: disposal('2028-01-01'),
    }, {
        additionBefore: 'cca.dayOutsideTaxYear',
        additionFirstDay: 'computed',
        additionLastDay: 'computed',
        additionEnd: 'cca.dayOutsideTaxYear',
        disposalBefore: 'cca.dayOutsideTaxYear',
        disposalLastDay: 'computed',
        disposalEnd: 'cca.dayOutsideTaxYear',
    });
});
(0, node_test_1.default)('CCA-1 refusal cca.amountInvalid: a negative opening UCC, addition, proceeds, capital cost or claim is refused, never folded into the pool', () => {
    strict_1.default.deepEqual({
        opening: outcome(() => (0, cca_js_1.ccaPoolYear)({ ...year2027, openingUccMinor: -1n })),
        addition: outcome(() => (0, cca_js_1.ccaPoolYear)({
            ...year2027,
            additions: [
                { costMinor: -500000n, availableForUseDay: '2027-03-01' },
            ],
        })),
        proceeds: outcome(() => (0, cca_js_1.ccaPoolYear)({
            ...year2027,
            disposals: [
                { proceedsMinor: -1n, capitalCostMinor: 1n, day: '2027-06-01' },
            ],
        })),
        capitalCost: outcome(() => (0, cca_js_1.ccaPoolYear)({
            ...year2027,
            disposals: [
                { proceedsMinor: 1n, capitalCostMinor: -1n, day: '2027-06-01' },
            ],
        })),
        claim: outcome(() => (0, cca_js_1.ccaPoolYear)({ ...year2027, claimMinor: -1n })),
    }, {
        opening: 'cca.amountInvalid',
        addition: 'cca.amountInvalid',
        proceeds: 'cca.amountInvalid',
        capitalCost: 'cca.amountInvalid',
        claim: 'cca.amountInvalid',
    });
});
(0, node_test_1.default)('CCA-1 refusal cca.claimNotAllowed: a claim above 0 in a recapture year is refused; a claim of 0 is kept', () => {
    const recaptureYear = {
        ...year2027,
        additions: [],
        disposals: [
            {
                proceedsMinor: 1500000n,
                capitalCostMinor: 2000000n,
                day: '2027-06-01',
            },
        ],
    };
    const absent = (0, cca_js_1.ccaPoolYear)(recaptureYear);
    strict_1.default.deepEqual(pick(absent), {
        maximum: 0n,
        claim: 0n,
        recapture: 500000n,
        terminalLoss: 0n,
        closing: 0n,
    });
    strict_1.default.equal(outcome(() => (0, cca_js_1.ccaPoolYear)({ ...recaptureYear, claimMinor: 1n })), 'cca.claimNotAllowed');
    const zero = (0, cca_js_1.ccaPoolYear)({ ...recaptureYear, claimMinor: 0n });
    strict_1.default.deepEqual([zero.claimSource, zero.claimMinor, zero.recaptureMinor], ['person', 0n, 500000n]);
});
(0, node_test_1.default)('CCA-1 refusal: a schedule refuses non-consecutive years and a change of class', () => {
    const year = (y, classId = '8') => ({
        classId,
        currency: 'CAD',
        ...calendarYear(y),
        additions: [],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    });
    strict_1.default.deepEqual({
        gap: outcome(() => (0, cca_js_1.ccaPoolSchedule)([year(2017), year(2019)], 100n)),
        classChange: outcome(() => (0, cca_js_1.ccaPoolSchedule)([year(2017), year(2018, '10')], 100n)),
        consecutive: outcome(() => (0, cca_js_1.ccaPoolSchedule)([year(2017), year(2018)], 100n)),
    }, {
        gap: 'cca.taxYearInvalid',
        classChange: 'cca.taxYearInvalid',
        consecutive: 'computed',
    });
});
(0, node_test_1.default)('CCA-1: the maximum never exceeds the undepreciated amount, whatever the row (rate 1 under a 1.5 factor)', () => {
    const fullRate = {
        ...cca_catalog_js_1.CCA_CLASS_ROWS[0],
        classId: 'full-rate-test',
        rate: '1',
    };
    const year = (0, cca_js_1.ccaPoolYear)({
        classId: 'full-rate-test',
        currency: 'CAD',
        ...calendarYear(2020),
        openingUccMinor: 0n,
        additions: [{ costMinor: 1000000n, availableForUseDay: '2020-05-01' }],
        disposals: [],
        propertyRemainsAtYearEnd: true,
    }, [fullRate]);
    // base 15,000.00 × 100% = 15,000.00, capped at the 10,000.00 left.
    strict_1.default.deepEqual({ maximum: year.maximumMinor, closing: year.closingUccMinor }, { maximum: 1000000n, closing: 0n });
});
// ---- independent oracle over a generated grid ---------------------------------
function lcg(seed) {
    let state = seed >>> 0;
    return (limit) => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return state % limit;
    };
}
/** Billing's Fraction re-derives the maximum from the definitions, separately. */
function oracleMaximum(input, rate, days) {
    const factorOf = (day, ineligible) => {
        if (ineligible)
            return (0, fraction_js_1.decimal)('0.5');
        if (day < '2018-11-21')
            return (0, fraction_js_1.decimal)('0.5');
        if (day < '2024-01-01')
            return (0, fraction_js_1.decimal)('1.5');
        if (day < '2028-01-01')
            return (0, fraction_js_1.decimal)('1');
        return (0, fraction_js_1.decimal)('0.5');
    };
    const deducted = input.disposals.reduce((sum, d) => sum +
        (d.proceedsMinor < d.capitalCostMinor
            ? d.proceedsMinor
            : d.capitalCostMinor), 0n);
    const additions = input.additions.reduce((s, a) => s + a.costMinor, 0n);
    const undepreciated = input.openingUccMinor + additions - deducted;
    if (undepreciated < 0n)
        return { maximum: 0n, undepreciated };
    if (!input.propertyRemainsAtYearEnd && undepreciated > 0n)
        return { maximum: 0n, undepreciated };
    const tagged = input.additions
        .map((a) => ({
        f: factorOf(a.availableForUseDay, a.acceleratedIneligible ?? false),
        cost: a.costMinor,
    }))
        .sort((x, y) => x.f.compare(y.f));
    let left = deducted;
    let base = new fraction_js_1.Fraction(undepreciated);
    for (const { f, cost } of tagged) {
        const take = left < cost ? left : cost;
        left -= take;
        base = base.plus(f.minus((0, fraction_js_1.decimal)('1')).times(new fraction_js_1.Fraction(cost - take)));
    }
    if (base.n <= 0n)
        return { maximum: 0n, undepreciated };
    let allowance = base.times((0, fraction_js_1.decimal)(rate));
    if (days < 365)
        allowance = allowance.times(new fraction_js_1.Fraction(BigInt(days), 365n));
    return { maximum: allowance.n / allowance.d, undepreciated };
}
(0, node_test_1.default)('CCA-1 independent oracle: a generated grid agrees with a separate rational computation and keeps the pool identity', () => {
    const next = lcg(20_261_211);
    const classes = cca_catalog_js_1.CCA_CLASS_ROWS;
    for (let i = 0; i < 400; i += 1) {
        const row = classes[next(classes.length)];
        const year = 2015 + next(16);
        const short = next(4) === 0;
        const taxYearStart = `${year}-01-01`;
        const taxYearEnd = short
            ? `${year}-${String(2 + next(10)).padStart(2, '0')}-01`
            : `${year + 1}-01-01`;
        const day = () => `${year}-${String(1 + next(short ? 1 : 12)).padStart(2, '0')}-${String(1 + next(28)).padStart(2, '0')}`;
        const amount = () => BigInt(next(1_000_000_000)) + 1n;
        const input = {
            classId: row.classId,
            currency: 'CAD',
            taxYearStart,
            taxYearEnd,
            openingUccMinor: next(3) === 0 ? 0n : amount(),
            additions: Array.from({ length: next(4) }, () => ({
                costMinor: amount(),
                availableForUseDay: day(),
                acceleratedIneligible: next(3) === 0,
            })),
            disposals: Array.from({ length: next(3) }, () => ({
                proceedsMinor: amount(),
                capitalCostMinor: amount(),
                day: day(),
            })),
            propertyRemainsAtYearEnd: next(5) !== 0,
        };
        const days = (Date.parse(taxYearEnd) - Date.parse(taxYearStart)) / 86_400_000;
        const result = (0, cca_js_1.ccaPoolYear)(input);
        const oracle = oracleMaximum(input, row.rate, days);
        strict_1.default.equal(result.maximumMinor, oracle.maximum, `case ${i}`);
        // The pool identity, to the cent.
        strict_1.default.equal(result.openingUccMinor +
            result.additionsMinor -
            result.deductedProceedsMinor -
            result.claimMinor +
            result.recaptureMinor -
            result.terminalLossMinor, result.closingUccMinor, `identity, case ${i}`);
        strict_1.default.ok(result.closingUccMinor >= 0n, `case ${i}`);
        strict_1.default.ok(result.claimMinor <= result.maximumMinor, `case ${i}`);
    }
});
