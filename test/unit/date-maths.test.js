"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X7-DATE-MATHS: date-time maths in the one derived-value expression language
 * (durations, shifts, derived date and date-time targets) and two date-times
 * compared in a validation. Each discriminating test names the check whose
 * removal reds it (test/evidence/X7-DATE-MATHS.expected-red.json).
 *
 * The zone is America/Toronto: clocks skip 02:00-03:00 on 2026-03-08 and
 * repeat 01:00-02:00 on 2026-11-01.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const date_maths_js_1 = require("../../packages/canonical-model/src/date-maths.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const formula_validation_js_1 = require("../../packages/runtime/src/formula-validation.js");
const date_maths_fixture_js_1 = require("../helpers/date-maths-fixture.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const ZONE = 'America/Toronto';
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
const fixture = (0, date_maths_fixture_js_1.dateMathsAuthored)();
const bound = (() => {
    const result = bind(fixture);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
})();
const lines = bound.derived.get(line_totals_fixture_js_1.LINES);
function refuses(authored, message, reason) {
    const result = bind(authored);
    strict_1.default.equal(result.status, 'refused', reason);
    strict_1.default.equal(result.status === 'refused' && result.message, message, reason);
}
/** The fixture with one derivation replaced. */
function withDerivation(fieldId, expression) {
    const authored = (0, date_maths_fixture_js_1.dateMathsAuthored)({ validation: false });
    authored.derivedDecimals = [
        ...authored.derivedDecimals.filter((entry) => entry.fieldId !== fieldId),
        { ...date_maths_fixture_js_1.hoursDerivation, fieldId, expression },
    ];
    return authored;
}
/** A company-captured date-time, resolved as typed entry in Toronto. */
function at(civil, offsetSeconds, zone = ZONE) {
    const entry = (0, date_time_field_js_1.resolveTypedEntry)(civil, zone, offsetSeconds);
    strict_1.default.ok(entry.status === 'resolved', JSON.stringify(entry));
    return {
        schemaVersion: 'northstar.date-time-value/v1',
        instant: entry.instant,
        civil: entry.civil,
        offsetSeconds: entry.offsetSeconds,
        zone,
        tzdbVersion: '2025a',
        zoneSource: {
            kind: 'companyBusinessCalendar',
            companyId: '00000000-0000-4000-8000-000000000001',
            calendarId: 'calendar',
            dayBoundary: '00:00:00.000',
        },
    };
}
const derive = (values) => (0, line_totals_js_1.evaluateDerivedChain)(lines, values);
(0, node_test_1.default)('X7 binder: date maths binds in evaluation order and raises operation reader 19', () => {
    const order = lines.map(({ fieldId }) => fieldId);
    strict_1.default.ok(order.indexOf(date_maths_fixture_js_1.HOURS) < order.indexOf(date_maths_fixture_js_1.CHARGE), 'a charge that reads hours is evaluated before them');
    const byId = new Map(lines.map((entry) => [entry.fieldId, entry]));
    strict_1.default.equal(byId.get(date_maths_fixture_js_1.WARRANTY_END)?.valueType, 'date');
    strict_1.default.equal(byId.get(date_maths_fixture_js_1.DUE_BACK)?.valueType, 'dateTime');
    strict_1.default.equal(byId.get(date_maths_fixture_js_1.HOURS)?.valueType, undefined);
    strict_1.default.equal(bound.dateMaths, true);
    const floors = (0, line_totals_js_1.lineTotalsReaderFloors)((0, index_js_1.normalizeApplicationPackage)(fixture));
    strict_1.default.equal(floors?.dateMaths, true);
    strict_1.default.equal(line_totals_js_1.DATE_MATHS_OPERATION_READER, 19);
    // The pinned list reads back exactly; an older reader's shape refuses.
    const pinned = JSON.parse(JSON.stringify(lines));
    strict_1.default.deepEqual((0, line_totals_js_1.parseCompiledDerivedFields)(pinned), lines);
    const forged = pinned.map((entry) => entry.valueType
        ? { ...entry, scale: 2 }
        : entry);
    strict_1.default.equal((0, line_totals_js_1.parseCompiledDerivedFields)(forged), null);
});
(0, node_test_1.default)('X7 evaluator: hours are rounded once from the exact elapsed time, and the charge reads the rounded hours', () => {
    const { values } = derive({
        [date_maths_fixture_js_1.OUT]: at('2026-03-02T09:00'),
        [date_maths_fixture_js_1.BACK]: at('2026-03-03T10:20'),
        [date_maths_fixture_js_1.HOURLY_RATE]: '12.5',
    });
    // 25 h 20 min = 25.333... h stores 25.33; 25.33 x 12.5 = 316.625 -> 316.63.
    strict_1.default.equal(values[date_maths_fixture_js_1.HOURS], '25.33');
    strict_1.default.equal(values[date_maths_fixture_js_1.CHARGE], '316.63');
    // A part day is a whole day charged (ceiling).
    strict_1.default.equal(values[date_maths_fixture_js_1.DAYS_CHARGED], '2');
    // 1 h 29 min 30 s is 1.49 h: rounded once to the hour it is 1, where
    // rounding to the minute first (90) and then to the hour would give 2.
    const once = (0, line_totals_js_1.evaluateDerivedChain)([
        {
            ...lines.find(({ fieldId }) => fieldId === date_maths_fixture_js_1.HOURS),
            scale: 0,
            expression: (0, date_maths_fixture_js_1.duration)('hours', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.BACK), 0),
        },
    ], {
        [date_maths_fixture_js_1.OUT]: at('2026-03-02T09:00'),
        [date_maths_fixture_js_1.BACK]: at('2026-03-02T10:29:30'),
    });
    strict_1.default.equal(once.values[date_maths_fixture_js_1.HOURS], '1');
});
(0, node_test_1.default)('X7 evaluator: an absent date or date-time withholds every value that reads it, never zero', () => {
    const { values } = derive({
        [date_maths_fixture_js_1.OUT]: at('2026-03-02T09:00'),
        [date_maths_fixture_js_1.BACK]: null,
        [date_maths_fixture_js_1.HOURLY_RATE]: '12.5',
        [date_maths_fixture_js_1.SOLD]: null,
        [date_maths_fixture_js_1.WARRANTY_DAYS]: '365',
    });
    strict_1.default.equal(values[date_maths_fixture_js_1.HOURS], null, 'an absent return was counted as zero');
    strict_1.default.equal(values[date_maths_fixture_js_1.DAYS_CHARGED], null, 'an absent return was counted as zero');
    strict_1.default.equal(values[date_maths_fixture_js_1.CHARGE], null, 'a charge was priced from no hours');
    strict_1.default.equal(values[date_maths_fixture_js_1.WARRANTY_END], null, 'an absent sale date became a date');
    // The due-back date-time still derives from the hand-out alone.
    strict_1.default.equal(values[date_maths_fixture_js_1.DUE_BACK].civil, '2026-03-04T09:00:00.000');
});
(0, node_test_1.default)('X7 evaluator: across the fall-back change a civil day is one day charged, not two', () => {
    // 09:00 EDT to 09:00 EST is 25 elapsed hours but one day on the clock.
    const { values } = derive({
        [date_maths_fixture_js_1.OUT]: at('2026-10-31T09:00'),
        [date_maths_fixture_js_1.BACK]: at('2026-11-01T09:00'),
        [date_maths_fixture_js_1.HOURLY_RATE]: '1',
    });
    strict_1.default.equal(values[date_maths_fixture_js_1.HOURS], '25');
    strict_1.default.equal(values[date_maths_fixture_js_1.DAYS_CHARGED], '1', 'civil days were counted from elapsed time (a 25-hour day charged as two)');
    // Two date-times captured in different zones have no one clock for days.
    const crossed = derive({
        [date_maths_fixture_js_1.OUT]: at('2026-03-02T09:00'),
        [date_maths_fixture_js_1.BACK]: at('2026-03-03T09:00', undefined, 'America/Vancouver'),
    });
    strict_1.default.equal(crossed.outcomes.get(date_maths_fixture_js_1.DAYS_CHARGED)?.kind, 'zoneMismatch');
});
(0, node_test_1.default)('X7 fix round F1: civil days count whole resolved-boundary days; an hour inside the repeated fall-back hour is one day charged, not zero', () => {
    // Fall back: the first 01:30 (EDT) to the second 01:30 (EST) is one hour
    // of a 25-hour civil day. Ceiling charges one day, never zero.
    const first = at('2026-11-01T01:30', -14_400);
    const second = at('2026-11-01T01:30', -18_000);
    strict_1.default.ok(Date.parse(second.instant) > Date.parse(first.instant));
    const repeated = derive({ [date_maths_fixture_js_1.OUT]: first, [date_maths_fixture_js_1.BACK]: second });
    strict_1.default.equal(repeated.values[date_maths_fixture_js_1.DAYS_CHARGED], '1', 'an hour inside a repeated wall time was charged as zero civil days');
});
(0, node_test_1.default)('X7 fix round F1: across the spring gap, a return at the next resolved boundary is one civil day, not two', () => {
    // Spring forward: 02:30 to the next day's 02:30, which the clocks skip and
    // which resolves to 03:00 EDT, is exactly one civil day, not two.
    const gap = derive({
        [date_maths_fixture_js_1.OUT]: at('2026-03-07T02:30'),
        [date_maths_fixture_js_1.BACK]: at('2026-03-08T03:00'),
    });
    strict_1.default.equal(gap.values[date_maths_fixture_js_1.DAYS_CHARGED], '1', 'a return at the gap-resolved boundary was charged as two civil days');
    // The remainder is a fraction of its own day: 12 h of the 25-hour fall-back
    // day is 0.48 day, and backwards is negative, rounded once by the mode.
    const fraction = (from, to, scale) => (0, line_totals_js_1.evaluateDerivedChain)([
        {
            ...lines.find(({ fieldId }) => fieldId === date_maths_fixture_js_1.DAYS_CHARGED),
            scale,
            expression: (0, date_maths_fixture_js_1.duration)('days', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.BACK), scale, 'floor'),
        },
    ], { [date_maths_fixture_js_1.OUT]: from, [date_maths_fixture_js_1.BACK]: to }).values[date_maths_fixture_js_1.DAYS_CHARGED];
    strict_1.default.equal(fraction(at('2026-11-01T00:00'), at('2026-11-01T11:00'), 2), '0.48');
    strict_1.default.equal(fraction(at('2026-03-04T09:00'), at('2026-03-02T09:00'), 0), '-2');
    strict_1.default.equal(fraction(at('2026-03-04T09:00'), at('2026-03-02T08:00'), 0), '-3');
});
(0, node_test_1.default)('X7 fix round F2: a derived value reads a changed operand or keeps its stored value; a new tz database alone is no change', () => {
    const out = at('2026-10-31T09:00');
    strict_1.default.ok((0, line_totals_js_1.sameStoredOperand)(out, { ...out, tzdbVersion: '2026f' }));
    strict_1.default.ok(!(0, line_totals_js_1.sameStoredOperand)(out, at('2026-10-31T10:00')));
    strict_1.default.ok((0, line_totals_js_1.sameStoredOperand)('12.50', '12.5'));
    strict_1.default.ok(!(0, line_totals_js_1.sameStoredOperand)(null, '0'));
    const due = lines.find(({ fieldId }) => fieldId === date_maths_fixture_js_1.DUE_BACK);
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(due, new Set([(0, line_totals_fixture_js_1.l)('item')])), false);
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(due, new Set([date_maths_fixture_js_1.OUT])), true);
    const charge = lines.find(({ fieldId }) => fieldId === date_maths_fixture_js_1.CHARGE);
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(charge, new Set([date_maths_fixture_js_1.HOURS])), true);
});
(0, node_test_1.default)('X7 fix round F3: a civil date in years 0001-0099 is rebuilt in its own century', () => {
    strict_1.default.equal((0, date_maths_js_1.wallTimeInstant)(Date.parse('0099-12-31T12:00:00.000Z'), 'UTC'), Date.parse('0099-12-31T12:00:00.000Z'), 'a year 0-99 was rebuilt as 1900-1999');
    const early = (0, date_time_field_js_1.resolveTypedEntry)('0100-01-01T12:00', 'UTC');
    strict_1.default.ok(early.status === 'resolved', JSON.stringify(early));
    strict_1.default.equal(early.instant, '0100-01-01T12:00:00.000Z');
    const ninetyNine = (0, date_time_field_js_1.resolveTypedEntry)('0099-12-31T12:00', 'UTC');
    strict_1.default.ok(ninetyNine.status === 'resolved', JSON.stringify(ninetyNine));
    strict_1.default.equal(ninetyNine.instant, '0099-12-31T12:00:00.000Z', 'a year 0-99 was rebuilt as 1900-1999');
    const before = derive({ [date_maths_fixture_js_1.OUT]: at('0100-01-01T12:00', undefined, 'UTC') })
        .values[date_maths_fixture_js_1.DUE_BACK];
    // The due-back shift is two civil days forward from 0100-01-01.
    strict_1.default.equal(before.instant, '0100-01-03T12:00:00.000Z');
});
(0, node_test_1.default)('X7 shift: a civil day into the DST gap resolves to the first valid instant after it; into a repeated hour, to the earlier one', () => {
    // 2026-03-06 02:30 + 2 days = 2026-03-08 02:30, which the clocks skip.
    const gap = derive({ [date_maths_fixture_js_1.OUT]: at('2026-03-06T02:30') }).values[date_maths_fixture_js_1.DUE_BACK];
    strict_1.default.equal(gap.instant, '2026-03-08T07:00:00.000Z', 'a wall time in the DST gap did not resolve to the first instant after it');
    strict_1.default.equal(gap.civil, '2026-03-08T03:00:00.000');
    strict_1.default.equal(gap.offsetSeconds, -14_400);
    // 2026-10-30 01:30 + 2 days = 2026-11-01 01:30, which happens twice.
    const repeat = derive({ [date_maths_fixture_js_1.OUT]: at('2026-10-30T01:30') }).values[date_maths_fixture_js_1.DUE_BACK];
    strict_1.default.equal(repeat.instant, '2026-11-01T05:30:00.000Z', 'a repeated wall time did not resolve to the earlier instant');
    strict_1.default.equal(repeat.offsetSeconds, -14_400);
    // The capture is the operand's: same zone and company calendar.
    strict_1.default.deepEqual(repeat.zoneSource, at('2026-10-30T01:30').zoneSource);
    strict_1.default.equal((0, date_maths_js_1.wallTimeInstant)(Date.UTC(2026, 2, 8, 2, 59, 59, 999), ZONE), Date.UTC(2026, 2, 8, 7));
});
(0, node_test_1.default)('X7 shift: a date moves on the calendar, and past year 9999 is an overflow', () => {
    const leap = derive({ [date_maths_fixture_js_1.SOLD]: '2028-02-28', [date_maths_fixture_js_1.WARRANTY_DAYS]: '1' });
    strict_1.default.equal(leap.values[date_maths_fixture_js_1.WARRANTY_END], '2028-02-29');
    const year = derive({ [date_maths_fixture_js_1.SOLD]: '2026-03-01', [date_maths_fixture_js_1.WARRANTY_DAYS]: '365' });
    strict_1.default.equal(year.values[date_maths_fixture_js_1.WARRANTY_END], '2027-03-01');
    const back = derive({ [date_maths_fixture_js_1.SOLD]: '2026-03-01', [date_maths_fixture_js_1.WARRANTY_DAYS]: '-1' });
    strict_1.default.equal(back.values[date_maths_fixture_js_1.WARRANTY_END], '2026-02-28');
    const far = derive({ [date_maths_fixture_js_1.SOLD]: '9999-12-31', [date_maths_fixture_js_1.WARRANTY_DAYS]: '1' });
    strict_1.default.equal(far.outcomes.get(date_maths_fixture_js_1.WARRANTY_END)?.kind, 'overflow');
});
(0, node_test_1.default)('X7 binder: a date and a date-time are never converted', () => {
    refuses(withDerivation(date_maths_fixture_js_1.HOURS, (0, date_maths_fixture_js_1.duration)('days', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.SOLD), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT), 0)), 'A duration reads two dates or two date-times; a date and a date-time are never converted.', 'a duration between a date and a date-time was admitted');
    refuses(withDerivation(date_maths_fixture_js_1.WARRANTY_END, (0, date_maths_fixture_js_1.shift)('hours', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT), (0, date_maths_fixture_js_1.lit)('2'))), 'A derived date fills a date field, and a derived date-time a date-time field.', 'a date-time was stored in a date field');
    // Mixed operands in a validation refuse too.
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, date_maths_fixture_js_1.dateMathsAuthored)());
    const mixed = (0, formula_validation_bindings_js_1.bindLiteralValidation)({
        ...date_maths_fixture_js_1.backAfterOut,
        predicate: {
            ...date_maths_fixture_js_1.backAfterOut.predicate,
            right: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: date_maths_fixture_js_1.SOLD,
                select: 'value',
            },
        },
    }, normalized);
    strict_1.default.equal(mixed.status, 'refused');
});
(0, node_test_1.default)('X7 binder: a duration is rounded once, no finer than the field it fills', () => {
    refuses(withDerivation(date_maths_fixture_js_1.HOURS, (0, date_maths_fixture_js_1.duration)('hours', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.BACK), 4)), 'A duration is rounded once: declare its scale no finer than the field it fills.', 'a duration finer than its field was admitted (rounded twice)');
});
(0, node_test_1.default)('X7 binder: per-record zones, number positions, fractions and absence defaults refuse by name', () => {
    refuses(withDerivation(date_maths_fixture_js_1.HOURS, (0, date_maths_fixture_js_1.duration)('days', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.LOCAL_START), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.BACK), 0)), 'Civil days between per-record-zone date-times is a named gap; use hours.', 'civil days on a per-record zone');
    refuses(withDerivation(date_maths_fixture_js_1.DUE_BACK, (0, date_maths_fixture_js_1.shift)('days', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.LOCAL_START), (0, date_maths_fixture_js_1.lit)('1'))), 'Moving a per-record-zone date-time by civil days is a named gap; use hours.', 'a civil-day shift on a per-record zone');
    refuses(withDerivation(date_maths_fixture_js_1.HOURS, {
        kind: 'arithmetic',
        operator: 'add',
        left: (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.OUT),
        right: (0, date_maths_fixture_js_1.lit)('1'),
    }), 'A date or date-time is not a number: measure it with a duration.', 'a date-time read as a number');
    refuses(withDerivation(date_maths_fixture_js_1.WARRANTY_END, (0, date_maths_fixture_js_1.shift)('days', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.SOLD), (0, date_maths_fixture_js_1.lit)('1.5'))), 'Move a date by a whole number: a whole-number field or literal, with no currency or unit.', 'a fractional shift');
    refuses(withDerivation(date_maths_fixture_js_1.WARRANTY_END, (0, date_maths_fixture_js_1.shift)('hours', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.SOLD), (0, date_maths_fixture_js_1.lit)('1'))), 'A date moves by whole days; hours and minutes need a date-time.', 'a date moved by hours');
    refuses(withDerivation(date_maths_fixture_js_1.HOURS, (0, date_maths_fixture_js_1.duration)('hours', (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.SOLD), (0, date_maths_fixture_js_1.f)(date_maths_fixture_js_1.WARRANTY_END), 0)), 'A date has no time of day: measure between dates in days.', 'hours between dates');
    const defaulted = (0, date_maths_fixture_js_1.dateMathsAuthored)({ validation: false });
    defaulted.derivedDecimals = defaulted.derivedDecimals.map((entry) => entry.fieldId === date_maths_fixture_js_1.HOURS
        ? { ...entry, absentAs: [{ fieldId: date_maths_fixture_js_1.BACK, value: '0' }] }
        : entry);
    refuses(defaulted, 'An absence default is a number; an absent date or date-time stays absent.', 'an absent date-time defaulted');
});
(0, node_test_1.default)('X7 fix round F4: a fractional absence default on a whole-number shift amount refuses at compile', () => {
    const withDefault = (value) => {
        const authored = (0, date_maths_fixture_js_1.dateMathsAuthored)({ validation: false });
        authored.derivedDecimals = authored.derivedDecimals.map((entry) => entry.fieldId === date_maths_fixture_js_1.WARRANTY_END
            ? { ...entry, absentAs: [{ fieldId: date_maths_fixture_js_1.WARRANTY_DAYS, value }] }
            : entry);
        return authored;
    };
    const fractional = bind(withDefault('0.5'));
    strict_1.default.equal(fractional.status, 'refused', 'a fractional default on a whole-number shift amount compiled');
    strict_1.default.match(fractional.status === 'refused' ? fractional.message : '', /^An absence default fits its operand: 0\.5 needs at most 0 decimal places/u);
    // A whole default binds, and a row that omits the amount moves by it.
    const whole = bind(withDefault('30'));
    strict_1.default.ok(whole.status === 'bound', JSON.stringify(whole));
    const chain = whole.binding.derived.get(line_totals_fixture_js_1.LINES);
    strict_1.default.equal((0, line_totals_js_1.evaluateDerivedChain)(chain, { [date_maths_fixture_js_1.SOLD]: '2026-03-01', [date_maths_fixture_js_1.WARRANTY_DAYS]: null })
        .values[date_maths_fixture_js_1.WARRANTY_END], '2026-03-31');
});
(0, node_test_1.default)('X7 validation: two date-times compare by instant; a literal or the business date refuses', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, date_maths_fixture_js_1.dateMathsAuthored)());
    const bound = (0, formula_validation_bindings_js_1.bindLiteralValidation)(date_maths_fixture_js_1.backAfterOut, normalized);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const refusals = (back) => (0, formula_validation_js_1.observeValidationRefusals)([bound.binding], {
        operationId: (0, line_totals_fixture_js_1.op)('lines_create'),
        businessDate: '2026-03-02',
        values: { [date_maths_fixture_js_1.OUT]: at('2026-11-01T01:30', -14_400), [date_maths_fixture_js_1.BACK]: back },
    }).map(({ ruleId }) => ruleId);
    // In the repeated hour, 01:15 EST (06:15Z) is after 01:30 EDT (05:30Z)
    // although its civil text sorts first: instants are compared, not text.
    strict_1.default.deepEqual(refusals(at('2026-11-01T01:15', -18_000)), []);
    strict_1.default.deepEqual(refusals(at('2026-11-01T01:15', -14_400)), [
        date_maths_fixture_js_1.backAfterOut.ruleId,
    ]);
    const businessDate = (0, formula_validation_bindings_js_1.bindLiteralValidation)({
        ...date_maths_fixture_js_1.backAfterOut,
        predicate: {
            ...date_maths_fixture_js_1.backAfterOut.predicate,
            right: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: 'northstar.runtime:field.business_date',
                select: 'value',
            },
        },
    }, normalized);
    strict_1.default.equal(businessDate.status, 'refused');
});
(0, node_test_1.default)('X7 compiler: date maths compiles, raises the operation floor to 19, and pins the targets out of every input', () => {
    // The composed fixture also declares the commerce readers, which sit above
    // date maths; isolate it so the floor measures date maths alone.
    const result = (0, line_totals_fixture_js_1.compileRental)((0, without_stated_total_js_1.withoutCommerceReaders)((0, date_maths_fixture_js_1.dateMathsAuthored)()));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    const reference = result.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.equal(reference.requiredRuntimeCapability.minimumVersion, line_totals_js_1.DATE_MATHS_OPERATION_READER, 'date maths did not raise the operation floor');
    const decode = (hash) => JSON.parse(new TextDecoder().decode(result.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    const operations = (chunks.length
        ? chunks.map(({ contentHash }) => decode(contentHash))
        : [manifest]).flatMap((part) => part.operations ?? []);
    const create = operations.find(({ operationId }) => operationId === (0, line_totals_fixture_js_1.op)('lines_create'));
    const derivedIds = create.inputContract.derivedFields.map((d) => d.fieldId);
    for (const id of [date_maths_fixture_js_1.HOURS, date_maths_fixture_js_1.DAYS_CHARGED, date_maths_fixture_js_1.CHARGE, date_maths_fixture_js_1.WARRANTY_END, date_maths_fixture_js_1.DUE_BACK])
        strict_1.default.ok(derivedIds.includes(id), id);
    strict_1.default.ok(create.inputContract.fields.every(({ fieldId }) => !derivedIds.includes(fieldId)), 'a derived date or date-time is offered as input');
});
