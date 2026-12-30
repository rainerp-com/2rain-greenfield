"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIVERSAL-CALCULATIONS-1: one calculation language (the derived-value
 * terms) with least, greatest, explicit rounding, if/else and weekday and
 * weekend-day counts; the Customize formula editor's text, the compile's
 * typing and cycle refusal, and the three proofs evaluated by the server's
 * own evaluator. Silent-harm claims carry expected-red controls
 * (test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const derived_calculation_js_1 = require("../../packages/canonical-model/src/derived-calculation.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const universal_calculations_fixture_js_1 = require("../helpers/universal-calculations-fixture.js");
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
const fixture = (0, universal_calculations_fixture_js_1.calculationsAuthored)();
const bound = (() => {
    const result = bind(fixture);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
})();
const round = (text, scale, mode) => (0, line_totals_js_1.canonicalDecimalText)((0, derived_calculation_js_1.roundExact)((0, line_totals_js_1.exactOf)(text), scale, mode), scale);
// ----------------------------------------------------------- the language
(0, node_test_1.default)('explicit rounding: half even rounds a tie to the even neighbour; the other modes as named', () => {
    strict_1.default.equal(round('2.345', 2, 'halfEven'), '2.34');
    strict_1.default.equal(round('2.355', 2, 'halfEven'), '2.36');
    strict_1.default.equal(round('-2.345', 2, 'halfEven'), '-2.34');
    strict_1.default.equal(round('2.3451', 2, 'halfEven'), '2.35');
    strict_1.default.equal(round('153.945', 2, 'halfEven'), '153.94');
    strict_1.default.equal(round('153.945', 2, 'halfAwayFromZero'), '153.95');
    strict_1.default.equal(round('-153.945', 2, 'halfAwayFromZero'), '-153.95');
    strict_1.default.equal(round('2.301', 2, 'ceiling'), '2.31');
    strict_1.default.equal(round('-2.309', 2, 'ceiling'), '-2.3');
    strict_1.default.equal(round('2.309', 2, 'floor'), '2.3');
    strict_1.default.equal(round('-2.301', 2, 'floor'), '-2.31');
    strict_1.default.equal(round('2.5', 0, 'halfEven'), '2');
    strict_1.default.equal(round('3.5', 0, 'halfEven'), '4');
    strict_1.default.equal(round('7', 2, 'halfEven'), '7');
});
(0, node_test_1.default)('weekdays and weekend days in [from, to) match a day-by-day count', () => {
    const day = (text) => Date.parse(`${text}T00:00:00Z`) / 86_400_000;
    // Friday 18 December 2026 to Monday 21 December: Fri, Sat, Sun.
    strict_1.default.equal((0, derived_calculation_js_1.countDays)(day('2026-12-18'), day('2026-12-21'), 'weekdays'), 1);
    strict_1.default.equal((0, derived_calculation_js_1.countDays)(day('2026-12-18'), day('2026-12-21'), 'weekendDays'), 2);
    strict_1.default.equal((0, derived_calculation_js_1.countDays)(day('2026-12-21'), day('2026-12-18'), 'weekdays'), 0);
    for (let from = day('2026-01-01'); from < day('2026-01-15'); from += 1)
        for (let length = 0; length < 40; length += 1) {
            let weekend = 0;
            for (let d = from; d < from + length; d += 1) {
                const weekday = new Date(d * 86_400_000).getUTCDay();
                if (weekday === 0 || weekday === 6)
                    weekend += 1;
            }
            strict_1.default.equal((0, derived_calculation_js_1.countDays)(from, from + length, 'weekendDays'), weekend);
            strict_1.default.equal((0, derived_calculation_js_1.countDays)(from, from + length, 'weekdays'), length - weekend);
        }
});
// ------------------------------------------------------------- the editor
(0, node_test_1.default)('the formula editor reads every proof and prints it back to the same term', () => {
    for (const [entity, target, text] of universal_calculations_fixture_js_1.FORMULAS) {
        const picker = entity === universal_calculations_fixture_js_1.LINES ? universal_calculations_fixture_js_1.LINE_PICKER : universal_calculations_fixture_js_1.HEADER_PICKER;
        const parsed = (0, index_js_2.parseFormula)(text, picker);
        strict_1.default.equal(parsed.status, 'parsed', `${target}: ${JSON.stringify(parsed)}`);
        const term = parsed.term;
        const again = (0, index_js_2.parseFormula)((0, index_js_2.formulaText)(term, picker), picker);
        strict_1.default.deepEqual(again, parsed, target);
    }
    strict_1.default.deepEqual((0, index_js_2.parseFormula)('max([Hours] - 8, 0)', universal_calculations_fixture_js_1.HEADER_PICKER), {
        status: 'parsed',
        term: {
            kind: 'greatest',
            left: {
                kind: 'arithmetic',
                operator: 'subtract',
                left: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('hours') },
                right: { kind: 'decimalLiteral', value: '8' },
            },
            right: { kind: 'decimalLiteral', value: '0' },
        },
    });
});
(0, node_test_1.default)('the formula editor refuses with sentences an owner can act on', () => {
    const refused = (text) => {
        const parsed = (0, index_js_2.parseFormula)(text, universal_calculations_fixture_js_1.HEADER_PICKER);
        strict_1.default.equal(parsed.status, 'refused', text);
        return parsed.message;
    };
    strict_1.default.match(refused('[Hourz] * 2'), /There is no field named “Hourz”\. You can use \[Customer discount\], \[Revenue\]/u);
    strict_1.default.equal(refused('min([Hours], 8'), 'Expected “)” at the end.');
    strict_1.default.equal(refused('min([Hours])'), 'min() takes 2 values.');
    strict_1.default.equal(refused('round([Hours], 2, nearest)'), 'round() rounds half_even, half_up, up or down at character 19.');
    strict_1.default.match(refused('if([Hours], 1, 2)'), /A condition compares two values with =, <>, <, <=, > or >=/u);
    strict_1.default.match(refused('sqrt([Hours])'), /“sqrt” is not a function/u);
    strict_1.default.equal(refused('[Hours] $ 2'), '“$” at character 9 is not part of a formula.');
    strict_1.default.equal(refused(''), 'Type a formula.');
    strict_1.default.match(refused('header[Hours]'), /The header has no number named “Hours”/u);
});
(0, node_test_1.default)('the visual editor and the AI drafter propose the same change: one member, one placed declaration', () => {
    // What a drafter returns as JSON for "overtime = hours over 8".
    const drafted = {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: universal_calculations_fixture_js_1.CONTRACT,
        value: {
            kind: 'derived',
            fieldId: (0, universal_calculations_fixture_js_1.h)('overtime_hours'),
            expression: {
                kind: 'greatest',
                left: {
                    kind: 'arithmetic',
                    operator: 'subtract',
                    left: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('hours') },
                    right: { kind: 'decimalLiteral', value: '8' },
                },
                right: { kind: 'decimalLiteral', value: '0' },
            },
        },
    };
    const typed = (0, universal_calculations_fixture_js_1.formulaMember)([
        universal_calculations_fixture_js_1.CONTRACT,
        'Overtime hours',
        'max([Hours] - 8, 0)',
    ]);
    strict_1.default.deepEqual(typed, drafted);
    const a = (0, universal_calculations_fixture_js_1.applyCalculations)([drafted]);
    const b = (0, universal_calculations_fixture_js_1.applyCalculations)([typed]);
    strict_1.default.equal(a.status, 'applied');
    strict_1.default.deepEqual(a, b);
});
// ------------------------------------------------------------ the compile
(0, node_test_1.default)('a release with a calculation takes rung 134; the binder orders the chain', () => {
    strict_1.default.equal((0, derived_calculation_js_1.declaresCalculation)(fixture), true);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(fixture).includes(derived_calculation_js_1.CALCULATION_OPERATION_READER));
    strict_1.default.ok(derived_calculation_js_1.CALCULATION_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const order = [...bound.derived.get(universal_calculations_fixture_js_1.LINES)].map((entry) => entry.fieldId);
    strict_1.default.deepEqual(order.indexOf((0, universal_calculations_fixture_js_1.l)('weekend_days')) < order.indexOf((0, universal_calculations_fixture_js_1.l)('billable_weekdays')), true);
    strict_1.default.deepEqual(order.indexOf((0, universal_calculations_fixture_js_1.l)('rental_gross')) < order.indexOf((0, universal_calculations_fixture_js_1.l)('rental_net')), true);
});
(0, node_test_1.default)('the compile refuses a calculation it cannot type, with the owner sentence', () => {
    const refusedWith = (members, message) => {
        const applied = (0, universal_calculations_fixture_js_1.applyCalculations)([universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY, ...members]);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        const result = bind(applied.authored);
        strict_1.default.equal(result.status, 'refused', JSON.stringify(members));
        strict_1.default.match(result.message, message);
    };
    refusedWith([
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Labour',
            'if([Hours] > 8, [Labour rate], [Hours])',
        ]),
    ], /Both results of an if\/else have the same currency/u);
    refusedWith([(0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Labour', 'max([Labour rate], [Hours])'])], /The smaller or larger of two values compares amounts of the same currency/u);
    refusedWith([(0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Commission', 'round([Revenue], 3, half_even)'])], /A rounding is applied once: round to no more than the 2 decimal places/u);
    refusedWith([
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Labour',
            'if([Revenue] > [Hours], [Labour rate], 0)',
        ]),
    ], /A condition compares amounts of the same currency/u);
});
(0, node_test_1.default)('a cycle of formulas is refused by name, never evaluated', () => {
    const applied = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Regular hours', 'min([Overtime hours], 8)']),
        (0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Overtime hours', 'max([Regular hours] - 8, 0)']),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.equal(result.status, 'refused', 'a cycle of formulas was accepted');
    strict_1.default.match(result.message, /Derived values cannot read each other in a circle: \S+_(regular|overtime)_hours -> \S+_(regular|overtime)_hours -> \S+_(regular|overtime)_hours\./u);
});
// ------------------------------------------------------------- the proofs
const evaluate = (entity, values) => (0, line_totals_js_1.evaluateDerivedChain)([...bound.derived.get(entity)], values).values;
(0, node_test_1.default)('weekend rental: minimum duration, weekend rate and the header customer discount, half even', () => {
    const values = evaluate(universal_calculations_fixture_js_1.LINES, {
        [(0, universal_calculations_fixture_js_1.l)('start')]: '2026-12-18', // Friday
        [(0, universal_calculations_fixture_js_1.l)('end')]: '2026-12-21', // Monday: Fri + Sat + Sun
        [(0, universal_calculations_fixture_js_1.l)('minimum_days')]: '5',
        [(0, universal_calculations_fixture_js_1.l)('weekday_rate')]: '40.35',
        [(0, universal_calculations_fixture_js_1.l)('weekend_rate')]: '25',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_fixture_js_1.PARENT, (0, universal_calculations_fixture_js_1.h)('customer_discount'))]: '10',
    });
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('weekend_days')], '2');
    // max(1 weekday, 5 minimum - 2 weekend days) = 3
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('billable_weekdays')], '3');
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('rental_gross')], '171.05');
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('discount_share')], '0.1');
    // 171.05 x 0.9 = 153.945: half even keeps 153.94 (half up would be 153.95)
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('rental_net')], '153.94');
    const longer = evaluate(universal_calculations_fixture_js_1.LINES, {
        [(0, universal_calculations_fixture_js_1.l)('start')]: '2026-12-14', // Monday
        [(0, universal_calculations_fixture_js_1.l)('end')]: '2026-12-28', // two full weeks
        [(0, universal_calculations_fixture_js_1.l)('minimum_days')]: '5',
        [(0, universal_calculations_fixture_js_1.l)('weekday_rate')]: '40',
        [(0, universal_calculations_fixture_js_1.l)('weekend_rate')]: '25',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_fixture_js_1.PARENT, (0, universal_calculations_fixture_js_1.h)('customer_discount'))]: '0',
    });
    strict_1.default.equal(longer[(0, universal_calculations_fixture_js_1.l)('billable_weekdays')], '10');
    strict_1.default.equal(longer[(0, universal_calculations_fixture_js_1.l)('rental_net')], '500');
});
(0, node_test_1.default)('commission is a percent of the margin, zero when the margin is not positive', () => {
    const positive = evaluate(universal_calculations_fixture_js_1.CONTRACT, {
        [(0, universal_calculations_fixture_js_1.h)('revenue')]: '1000.5',
        [(0, universal_calculations_fixture_js_1.h)('cost')]: '600.25',
        [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1',
    });
    strict_1.default.equal(positive[(0, universal_calculations_fixture_js_1.h)('margin')], '400.25');
    strict_1.default.equal(positive[(0, universal_calculations_fixture_js_1.h)('commission')], '40.02'); // 40.025, half even
    const loss = evaluate(universal_calculations_fixture_js_1.CONTRACT, {
        [(0, universal_calculations_fixture_js_1.h)('revenue')]: '1000.5',
        [(0, universal_calculations_fixture_js_1.h)('cost')]: '1200',
        [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1',
    });
    strict_1.default.equal(loss[(0, universal_calculations_fixture_js_1.h)('margin')], '-199.5');
    strict_1.default.equal(loss[(0, universal_calculations_fixture_js_1.h)('commission')], '0');
    const unknown = evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1' });
    strict_1.default.equal(unknown[(0, universal_calculations_fixture_js_1.h)('commission')], null, 'an empty margin is never a silent 0');
});
(0, node_test_1.default)('labour: hours x rate with overtime at 1.5 after 8 hours', () => {
    const overtime = evaluate(universal_calculations_fixture_js_1.CONTRACT, {
        [(0, universal_calculations_fixture_js_1.h)('hours')]: '10.5',
        [(0, universal_calculations_fixture_js_1.h)('labour_rate')]: '30.33',
    });
    strict_1.default.equal(overtime[(0, universal_calculations_fixture_js_1.h)('regular_hours')], '8');
    strict_1.default.equal(overtime[(0, universal_calculations_fixture_js_1.h)('overtime_hours')], '2.5');
    // The overtime rate is stored at cents (45.495 -> 45.5) and read as stored.
    strict_1.default.equal(overtime[(0, universal_calculations_fixture_js_1.h)('overtime_rate')], '45.5');
    strict_1.default.equal(overtime[(0, universal_calculations_fixture_js_1.h)('labour')], '356.39'); // 242.64 + 113.75
    const short = evaluate(universal_calculations_fixture_js_1.CONTRACT, {
        [(0, universal_calculations_fixture_js_1.h)('hours')]: '6',
        [(0, universal_calculations_fixture_js_1.h)('labour_rate')]: '30.33',
    });
    strict_1.default.equal(short[(0, universal_calculations_fixture_js_1.h)('overtime_hours')], '0');
    strict_1.default.equal(short[(0, universal_calculations_fixture_js_1.h)('labour')], '181.98');
});
(0, node_test_1.default)('the live sample result is the stored value: the preview evaluates the placed declaration', () => {
    const samples = {
        [(0, universal_calculations_fixture_js_1.h)('revenue')]: '1000.5',
        [(0, universal_calculations_fixture_js_1.h)('cost')]: '600.25',
        [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1',
        [(0, universal_calculations_fixture_js_1.h)('margin')]: '400.25',
    };
    const stored = evaluate(universal_calculations_fixture_js_1.CONTRACT, samples)[(0, universal_calculations_fixture_js_1.h)('commission')];
    const parsed = (0, index_js_2.parseFormula)('round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)', universal_calculations_fixture_js_1.HEADER_PICKER);
    strict_1.default.equal(parsed.status, 'parsed');
    strict_1.default.deepEqual((0, index_js_2.previewFormula)(parsed.term, { precision: 18, scale: 2 }, samples), { status: 'value', value: stored });
    // A division nested in a larger formula keeps the places Customize gives
    // it (the value's places plus the literal multiplier's), in the preview too.
    const nested = (0, index_js_2.parseFormula)('[Revenue] / [Cost] * 100', universal_calculations_fixture_js_1.HEADER_PICKER);
    strict_1.default.deepEqual((0, index_js_2.previewFormula)(nested.term, { precision: 18, scale: 2 }, samples), { status: 'value', value: '166.68' });
});
(0, node_test_1.default)('the release review names each calculation in words', () => {
    const before = (0, universal_calculations_fixture_js_1.applyCalculations)([universal_calculations_fixture_js_1.HEADER_LIFECYCLE, universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY]);
    const diff = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: before.authored,
        storage: [],
        to: fixture,
    }).text;
    strict_1.default.match(diff, /the larger of \(“Hours” − 8\) and 0/u);
    strict_1.default.match(diff, /rounded half to even to 2 decimal places/u);
    strict_1.default.match(diff, /if “Margin” is more than 0 then/u);
    strict_1.default.match(diff, /the weekend days \(Saturday and Sunday\) from “Start” up to “End”/u);
    void universal_calculations_fixture_js_1.field;
    void universal_calculations_fixture_js_1.formulaMembers;
});
// ------------------------------------------------------------ the screen
(0, node_test_1.default)('the Customize formula editor checks with samples, then drafts one addDerivedValue member', () => {
    const target = {
        entityId: universal_calculations_fixture_js_1.CONTRACT,
        label: 'Contract',
        operationIds: [],
        fields: [
            {
                fieldId: (0, universal_calculations_fixture_js_1.h)('hours'),
                label: 'Hours',
                valueType: {
                    kind: 'decimal',
                    precision: 18,
                    scale: 2,
                    currency: null,
                    unit: null,
                },
            },
            {
                fieldId: (0, universal_calculations_fixture_js_1.h)('overtime_hours'),
                label: 'Overtime hours',
                valueType: {
                    kind: 'decimal',
                    precision: 18,
                    scale: 2,
                    currency: null,
                    unit: null,
                },
            },
            { fieldId: (0, universal_calculations_fixture_js_1.h)('name'), label: 'Name', valueType: { kind: 'text' } },
        ],
    };
    strict_1.default.match((0, customize_screen_js_1.formulaSelector)([target]), /name="formula"/u);
    const form = (0, customize_screen_js_1.formulaForm)(target);
    strict_1.default.match(form, /<code>\[Hours\]<\/code>/u);
    strict_1.default.doesNotMatch(form, /\[Name\]/u, 'a text field is not offered to a formula');
    const input = {
        entity: universal_calculations_fixture_js_1.CONTRACT,
        fieldId: (0, universal_calculations_fixture_js_1.h)('overtime_hours'),
        formula: 'max([Hours] - 8, 0)',
        [`sample:${(0, universal_calculations_fixture_js_1.h)('hours')}`]: '10.5',
    };
    const checked = (0, customize_screen_js_1.formulaSubmission)(target, { ...input, step: 'check' });
    strict_1.default.equal(checked.status, 'form');
    strict_1.default.match(checked.html, /data-formula-sample="2\.5"/u);
    const wrong = (0, customize_screen_js_1.formulaSubmission)(target, {
        ...input,
        formula: '[Hourz]',
        step: 'draft',
    });
    strict_1.default.equal(wrong.status, 'form');
    strict_1.default.match(wrong.html, /There is no field named “Hourz”/u);
    const drafted = (0, customize_screen_js_1.formulaSubmission)(target, { ...input, step: 'draft' });
    strict_1.default.equal(drafted.status, 'draft');
    strict_1.default.deepEqual(drafted.member, (0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Overtime hours', 'max([Hours] - 8, 0)']));
    strict_1.default.match(drafted.preview, /Overtime hours = max\(\[Hours\] - 8, 0\)/u);
});
// ------------------------------------------------- review fix round (S1..L4)
(0, node_test_1.default)('S1: a quotient under round is rounded once, by the owner mode: 1.00 / 8 half even is 0.12; 2.00 / 3 down is 0.66', () => {
    const values = evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '1.00' });
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('eighth_share')], '0.12', 'double rounding: the quotient was rounded half up before half even');
    const thirds = evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '2.00' });
    strict_1.default.equal(thirds[(0, universal_calculations_fixture_js_1.h)('third_share')], '0.66', 'double rounding: the quotient was rounded half up before down');
    // A negative tie, and the other modes, straight from the exact quotient.
    strict_1.default.equal(evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '-1' })[(0, universal_calculations_fixture_js_1.h)('eighth_share')], '-0.12');
    strict_1.default.equal(evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '-2' })[(0, universal_calculations_fixture_js_1.h)('third_share')], '-0.67');
    // Through an if/else and a min/max under the round, the same single rounding.
    const branch = (formula, amount) => {
        const parsed = (0, index_js_2.parseFormula)(formula, universal_calculations_fixture_js_1.HEADER_PICKER);
        strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
        return (0, index_js_2.previewFormula)(parsed.term, { precision: 18, scale: 2 }, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: amount });
    };
    strict_1.default.deepEqual(branch('round(if([Split amount] > 0, [Split amount] / 8, 0), 2, half_even)', '1'), { status: 'value', value: '0.12' });
    strict_1.default.deepEqual(branch('round(max([Split amount] / 8, 0.01), 2, half_even)', '1'), { status: 'value', value: '0.12' });
    strict_1.default.deepEqual(branch('round(min([Split amount] / 3, 100), 2, up)', '2'), {
        status: 'value',
        value: '0.67',
    });
});
(0, node_test_1.default)('S1: the editor sample check shows the single-rounded quotient the system stores', () => {
    const stored = evaluate(universal_calculations_fixture_js_1.CONTRACT, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '1.00' })[(0, universal_calculations_fixture_js_1.h)('eighth_share')];
    const parsed = (0, index_js_2.parseFormula)('round([Split amount] / 8, 2, half_even)', universal_calculations_fixture_js_1.HEADER_PICKER);
    strict_1.default.deepEqual((0, index_js_2.previewFormula)(parsed.term, { precision: 18, scale: 2 }, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '1.00' }), { status: 'value', value: stored });
    strict_1.default.equal(stored, '0.12');
});
(0, node_test_1.default)('S1: a quotient inside a larger calculation under a round is refused, never rounded twice', () => {
    const applied = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Commission rate',
            'round([Revenue] / [Cost] * 100, 2, half_even)',
        ]),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.equal(result.status, 'refused', 'a quotient rounded twice under a round was accepted');
    strict_1.default.match(result.message, /A rounding is applied once: round the division itself/u);
});
// A total of the lines' rental net, and a derived total over it:
// round(total x 0.105, places).
const RENTAL_TOTAL = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: universal_calculations_fixture_js_1.CONTRACT,
    value: {
        kind: 'total',
        label: 'Total',
        relationId: universal_calculations_fixture_js_1.PARENT,
        operator: 'sum',
        aggregandFieldId: (0, universal_calculations_fixture_js_1.l)('rental_net'),
    },
};
const derivedTotal = (label, places, scale) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: universal_calculations_fixture_js_1.CONTRACT,
    value: {
        kind: 'derivedTotal',
        label,
        scale,
        expression: {
            kind: 'round',
            operand: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'value', label: 'Total' },
                right: { kind: 'decimalLiteral', value: '0.105' },
            },
            scale: places,
            rounding: 'halfEven',
        },
    },
});
(0, node_test_1.default)('L1: a derived total refuses a rounding finer than its own places', () => {
    const finer = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...(0, universal_calculations_fixture_js_1.formulaMembers)(universal_calculations_fixture_js_1.FORMULAS.filter(([entity]) => entity === universal_calculations_fixture_js_1.LINES)),
        RENTAL_TOTAL,
        derivedTotal('Total commission', 4, 2),
    ]);
    // Customize's apply runs the compile's binder on the package, so the
    // binder's refusal reaches the owner at draft.
    const result = finer.status === 'applied'
        ? bind(finer.authored)
        : finer;
    strict_1.default.equal(result.status, 'refused', 'a derived total rounded finer than its places was accepted');
    strict_1.default.match(result.message, /A rounding is applied once: round to no more than the 2 decimal places/u);
    const fits = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...(0, universal_calculations_fixture_js_1.formulaMembers)(universal_calculations_fixture_js_1.FORMULAS.filter(([entity]) => entity === universal_calculations_fixture_js_1.LINES)),
        RENTAL_TOTAL,
        derivedTotal('Total commission', 2, 2),
    ]);
    strict_1.default.equal(fits.status, 'applied', JSON.stringify(fits));
    const ok = bind(fits.authored);
    strict_1.default.equal(ok.status, 'bound', JSON.stringify(ok));
});
(0, node_test_1.default)('L2: a name two fields share up to case or spaces is refused with both labels', () => {
    const picker = [
        { label: 'Rate', fieldId: (0, universal_calculations_fixture_js_1.h)('rate_a') },
        { label: 'rate ', fieldId: (0, universal_calculations_fixture_js_1.h)('rate_b') },
        { label: 'Hours', fieldId: (0, universal_calculations_fixture_js_1.h)('hours') },
    ];
    const parsed = (0, index_js_2.parseFormula)('[Hours] * [rate]', picker);
    strict_1.default.equal(parsed.status, 'refused', 'an ambiguous field name resolved silently to the first field');
    strict_1.default.match(parsed.message, /could be \[Rate\] or \[rate \]/u);
});
(0, node_test_1.default)('L3: every term prints to text that re-reads to the same term (hours stay hours)', () => {
    const picker = [
        { label: 'Start', fieldId: (0, universal_calculations_fixture_js_1.h)('start') },
        { label: 'End', fieldId: (0, universal_calculations_fixture_js_1.h)('end') },
        { label: 'Cost', fieldId: (0, universal_calculations_fixture_js_1.h)('cost') },
        { label: 'Quantity', fieldId: (0, universal_calculations_fixture_js_1.h)('quantity') },
    ];
    const terms = [
        {
            kind: 'duration',
            unit: 'hours',
            from: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('start') },
            to: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('end') },
            scale: 2,
            rounding: 'ceiling',
        },
        {
            kind: 'duration',
            unit: 'days',
            from: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('start') },
            to: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('end') },
            scale: 0,
            rounding: 'halfAwayFromZero',
        },
        {
            kind: 'shift',
            unit: 'days',
            from: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('start') },
            amount: { kind: 'decimalLiteral', value: '365' },
        },
        {
            kind: 'arithmetic',
            operator: 'divide',
            left: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('cost') },
            right: { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.h)('quantity') },
            scale: 4,
        },
    ];
    for (const term of terms) {
        const text = (0, index_js_2.formulaText)(term, picker);
        const reread = (0, index_js_2.parseFormula)(text, picker);
        strict_1.default.equal(reread.status, 'parsed', `${text}: ${JSON.stringify(reread)}`);
        strict_1.default.deepEqual(reread.term, term, `printing changed the term: ${text}`);
    }
    strict_1.default.equal((0, index_js_2.formulaText)(terms[0], picker), 'duration([Start], [End], hours, 2, up)');
    strict_1.default.equal((0, index_js_2.formulaText)(terms[1], picker), 'days([Start], [End])');
});
(0, node_test_1.default)('a leading minus negates any value: -[Margin] is -1 x [Margin]', () => {
    const parsed = (0, index_js_2.parseFormula)('max(-[Margin], 0)', universal_calculations_fixture_js_1.HEADER_PICKER);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    const preview = (0, index_js_2.previewFormula)(parsed.term, { precision: 18, scale: 2 }, { [(0, universal_calculations_fixture_js_1.h)('margin')]: '-12.5' });
    strict_1.default.deepEqual(preview, { status: 'value', value: '12.5' });
    const grouped = (0, index_js_2.parseFormula)('-([Revenue] - [Cost])', universal_calculations_fixture_js_1.HEADER_PICKER);
    strict_1.default.equal(grouped.status, 'parsed', JSON.stringify(grouped));
    const applied = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Margin', '-([Cost] - [Revenue])']),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
});
(0, node_test_1.default)('a field read only inside an if condition is a dependency: ordered before, and a cycle through it refused', () => {
    // Declared reader first: the binder must order Overtime hours before it.
    const applied = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Labour',
            'if([Overtime hours] > 0, [Labour rate] * 2, [Labour rate])',
        ]),
        (0, universal_calculations_fixture_js_1.formulaMember)([universal_calculations_fixture_js_1.CONTRACT, 'Overtime hours', 'max([Hours] - 8, 0)']),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const chain = [...result.binding.derived.get(universal_calculations_fixture_js_1.CONTRACT)];
    const values = (0, line_totals_js_1.evaluateDerivedChain)(chain, {
        [(0, universal_calculations_fixture_js_1.h)('hours')]: '10',
        [(0, universal_calculations_fixture_js_1.h)('labour_rate')]: '30',
    }).values;
    strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('labour')], '60', 'stale amount: a field compared in a condition was not a dependency');
    const cycle = (0, universal_calculations_fixture_js_1.applyCalculations)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Regular hours',
            'if([Overtime hours] > 0, 8, [Hours])',
        ]),
        (0, universal_calculations_fixture_js_1.formulaMember)([
            universal_calculations_fixture_js_1.CONTRACT,
            'Overtime hours',
            'max([Hours] - [Regular hours], 0)',
        ]),
    ]);
    strict_1.default.equal(cycle.status, 'applied', JSON.stringify(cycle));
    const refused = bind(cycle.authored);
    strict_1.default.equal(refused.status, 'refused', 'a cycle through an if condition was accepted');
});
