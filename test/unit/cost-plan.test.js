"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** MADE-PLAN-1, part 2: the plan of a record's cost beside what it cost. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cost_plan_js_1 = require("../../packages/canonical-model/src/cost-plan.js");
const cad = (minor) => ({ currency: 'CAD', scale: 2, minor });
const standing = (more = {}) => ({
    status: 'available',
    names: { p: 'P · Tube', q: 'Q · Plate', r: 'R · Bolt' },
    plan: {
        day: '2027-02-02',
        lines: [
            {
                item: 'p',
                quantity: '12',
                unit: '2',
                from: 'standard',
                ...cad('2400'),
            },
            { item: 'q', quantity: '4', unit: '5', from: 'average', ...cad('2000') },
        ],
    },
    parts: [
        { item: 'p', quantity: '13', ...cad('2600') },
        { item: 'q', quantity: '4', ...cad('2200') },
    ],
    later: [],
    other: [cad('1000')],
    notCounted: [],
    ...more,
});
(0, node_test_1.default)('44.00 planned, 58.00 so far: 14.00 more, line by line', () => {
    const { rows } = (0, cost_plan_js_1.costPlanWords)(standing());
    strict_1.default.deepEqual(rows, [
        ['P · Tube', '12', 'CAD 24.00', '13', 'CAD 26.00', 'CAD 2.00 more'],
        ['Q · Plate', '4', 'CAD 20.00', '4', 'CAD 22.00', 'CAD 2.00 more'],
        [
            'Supplier bills and later costs',
            '—',
            'Not planned',
            '—',
            'CAD 10.00',
            'CAD 10.00 more',
        ],
        ['Total CAD', '', 'CAD 44.00', '', 'CAD 58.00', 'CAD 14.00 more'],
    ]);
});
(0, node_test_1.default)('a part nobody took yet costs nothing so far; one nobody planned is more', () => {
    const { rows } = (0, cost_plan_js_1.costPlanWords)(standing({
        parts: [{ item: 'r', quantity: '2', ...cad('150') }],
        other: [],
    }));
    strict_1.default.deepEqual(rows[0].slice(3), ['0', 'CAD 0.00', 'CAD 24.00 less']);
    strict_1.default.deepEqual(rows[2], [
        'R · Bolt',
        '0',
        'Not planned',
        '2',
        'CAD 1.50',
        'CAD 1.50 more',
    ]);
    strict_1.default.equal(rows.at(-1).at(-1), 'CAD 42.50 less');
});
(0, node_test_1.default)('without a cost of one item the plan has no total, and says which', () => {
    const some = standing();
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)({
        ...some,
        plan: {
            ...some.plan,
            lines: [some.plan.lines[0], { item: 'q', quantity: '4' }],
        },
    });
    strict_1.default.equal(rows[1][2], 'Not known');
    strict_1.default.deepEqual(rows.at(-1).slice(2), ['—', '', 'CAD 58.00', '—']);
    strict_1.default.ok(notes.some((n) => /No cost was known then for Q · Plate/u.test(n)));
});
(0, node_test_1.default)('a cost that is not in the books yet makes no total either', () => {
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({
        parts: [
            { item: 'p', quantity: '13', currency: null, scale: null, minor: null },
        ],
        other: [],
    }));
    strict_1.default.equal(rows[0][4], 'Not in the books yet');
    strict_1.default.equal(rows.at(-1)[4], '—');
    strict_1.default.ok(notes.some((n) => /P · Tube is not in the books yet/u.test(n)));
});
(0, node_test_1.default)('two currencies are never added up', () => {
    const { rows } = (0, cost_plan_js_1.costPlanWords)(standing({ other: [{ currency: 'USD', scale: 2, minor: '1000' }] }));
    strict_1.default.deepEqual(rows.slice(-2).map((r) => [r[0], r[4]]), [
        ['Total CAD', 'CAD 48.00'],
        ['Total USD', 'USD 10.00'],
    ]);
});
(0, node_test_1.default)('who may not see costs, and a record without a plan, are told so', () => {
    strict_1.default.deepEqual((0, cost_plan_js_1.costPlanWords)({ status: 'withheld' }), {
        rows: [],
        notes: [
            'What it was planned to cost and what it cost is not shown to you.',
        ],
    });
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({ plan: null }));
    strict_1.default.match(notes[0], /No plan was kept/u);
    strict_1.default.deepEqual(rows.at(-1).slice(2), ['—', '', 'CAD 58.00', '—']);
    strict_1.default.ok(notes.some((n) => /Hours and overhead are in neither/u.test(n)));
});
/** The owner's amounts: 12 of P at 2.00 and 4 of Q at 5.00; 56.25 spent. */
const spent = {
    parts: [
        { item: 'p', quantity: '12', ...cad('2400') },
        { item: 'q', quantity: '4', ...cad('2225') },
    ],
};
const first = standing().plan;
const [p, q] = [first.lines[0], first.lines[1]];
(0, node_test_1.default)('opened again at other prices: still 12.25 more than the first plan, the later one beside it', () => {
    const dearer = {
        day: '2027-03-03',
        lines: [
            { ...p, unit: '3', ...cad('3600') },
            { ...q, unit: '5.5625', ...cad('2225') },
        ],
    };
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({ ...spent, later: [dearer] }));
    strict_1.default.deepEqual(rows.at(-1), [
        'Total CAD',
        '',
        'CAD 44.00',
        '',
        'CAD 56.25',
        'CAD 12.25 more',
    ]);
    strict_1.default.ok(notes.includes('Plan changed on 2027-03-03: CAD 14.25 more than the first (one P · Tube at CAD 3.00, not CAD 2.00; one Q · Plate at CAD 5.5625, not CAD 5.00). The cost is still compared with the first.'), notes.join('\n'));
    // Nothing changed, and Q used up so that nobody knows its cost any more.
    strict_1.default.ok((0, cost_plan_js_1.costPlanWords)(standing({ later: [{ ...first, day: '2027-03-04' }] })).notes.includes('Opened again on 2027-03-04: the plan was the same.'));
    const gone = (0, cost_plan_js_1.costPlanWords)(standing({
        ...spent,
        later: [{ day: '2027-03-05', lines: [p, { item: 'q', quantity: '4' }] }],
    }));
    strict_1.default.equal(gone.rows.at(-1).at(-1), 'CAD 12.25 more');
    strict_1.default.ok(gone.notes.some((n) => /2027-03-05: the difference is not known \(/u.test(n)));
});
(0, node_test_1.default)('a part added when it was opened again is extra, and named with its day', () => {
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({
        parts: [...spent.parts, { item: 'r', quantity: '2', ...cad('150') }],
        later: [
            {
                day: '2027-03-03',
                lines: [
                    { ...p, quantity: '13', ...cad('2600') },
                    { item: 'r', quantity: '2', unit: '0.75', ...cad('150') },
                ],
            },
        ],
    }));
    strict_1.default.deepEqual(rows[2].slice(1), [
        '0',
        'Not planned',
        '2',
        'CAD 1.50',
        'CAD 1.50 more',
    ]);
    strict_1.default.ok(notes.some((n) => /CAD 16\.50 less than the first \(P · Tube 13 instead of 12; Q · Plate taken off; R · Bolt added, 2\)/u.test(n)), notes.join('\n'));
});
(0, node_test_1.default)('work on the lines is named with its hours and is never a saving', () => {
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({
        parts: [
            { item: 'p', quantity: '12', ...cad('2400') },
            { item: 'q', quantity: '4', ...cad('2000') },
        ],
        other: [],
        names: { p: 'P · Tube', q: 'Q · Plate', w: 'W · Welding' },
        plan: {
            ...first,
            lines: [
                p,
                q,
                { item: 'w', quantity: '6', left: 'notStocked', measure: 'HR' },
            ],
        },
    }), { label: 'Hours clocked', hours: '5.50' });
    strict_1.default.equal(rows.length, 3, 'work is a row of the comparison');
    strict_1.default.deepEqual(rows.at(-1).slice(2), [
        'CAD 44.00',
        '',
        'CAD 44.00',
        'CAD 0.00',
    ]);
    strict_1.default.ok(notes.includes('Not in this comparison, because it is not kept in stock: W · Welding (6 HR). Clocked on this record so far: 5.50 (Hours clocked).'), notes.join('\n'));
});
(0, node_test_1.default)('a line in another unit has no known cost and is named', () => {
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({
        plan: {
            ...first,
            lines: [p, { item: 'q', quantity: '2', left: 'unit', measure: 'BOX' }],
        },
    }));
    strict_1.default.deepEqual(rows[1].slice(1, 3), ['2 BOX', 'Not known']);
    strict_1.default.equal(rows.at(-1)[2], '—');
    strict_1.default.ok(notes.some((n) => /Q · Plate stands on a line in BOX/u.test(n)));
    strict_1.default.ok(!notes.some((n) => /Fill in a standard cost/u.test(n)));
});
(0, node_test_1.default)('two items that became one are one row', () => {
    const { rows } = (0, cost_plan_js_1.costPlanWords)(standing({
        plan: { ...first, lines: [p, { ...q, item: 'p' }] },
        parts: [{ item: 'p', quantity: '16', ...cad('4625') }],
        other: [],
    }));
    strict_1.default.deepEqual(rows[0].slice(1), [
        '12 + 4',
        'CAD 44.00',
        '16',
        'CAD 46.25',
        'CAD 2.25 more',
    ]);
});
(0, node_test_1.default)('a change of the hours of work is a change of the plan', () => {
    const work = (quantity) => ({
        item: 'w',
        quantity,
        left: 'notStocked',
        measure: 'HR',
    });
    const { notes } = (0, cost_plan_js_1.costPlanWords)(standing({
        names: { p: 'P · Tube', q: 'Q · Plate', w: 'W · Welding' },
        plan: { ...first, lines: [p, q, work('6')] },
        later: [{ day: '2027-03-03', lines: [p, q, work('8')] }],
    }));
    strict_1.default.ok(notes.includes('Plan changed on 2027-03-03: its cost is the same (W · Welding 8 HR instead of 6 HR). The cost is still compared with the first.'), notes.join('\n'));
});
(0, node_test_1.default)('opened first without any part, it says so', () => {
    const { rows, notes } = (0, cost_plan_js_1.costPlanWords)(standing({ ...spent, plan: { ...first, lines: [] }, later: [first] }));
    strict_1.default.equal(rows.at(-1).at(-1), 'CAD 56.25 more');
    strict_1.default.ok(notes.some((n) => /^It had no parts when it was opened first/u.test(n)));
    strict_1.default.ok(notes.some((n) => /CAD 44\.00 more than the first/u.test(n)));
});
