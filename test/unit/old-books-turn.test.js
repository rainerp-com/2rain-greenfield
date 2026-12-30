"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-IN-1: how a list of old books becomes months. No database is asked: the
 * figures are worked out here by hand, from three accounts of an invented shop.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const old_books_step_js_1 = require("../../packages/postgres-provider/src/old-books-step.js");
const list = (way, months) => ({
    way,
    records: months.map(([month, rows]) => ({
        day: `${month}-01`,
        currency: 'CAD',
        good: true,
        lines: rows.map(([of, amount]) => ({
            of,
            side: amount < 0 ? 1 : 0,
            amount: Math.abs(amount).toFixed(2),
        })),
    })),
});
/** The books start on 1 May; the year on 1 January. */
const now = (stood) => ({
    booksStart: '2026-05-01',
    yearFrom: '2026-01-01',
    day: '2026-04-30',
    closedThrough: null,
    over: true,
    open: true,
    stockChosen: false,
    standing: [{ currency: 'CAD', entryNumber: 4 }],
    left: [],
    months: [],
    accounts: [],
    stood: stood.map(([code, amount]) => ({ code, amount: String(amount) })),
});
const END = [
    ['1000', 4600.5],
    ['4000', -900.5],
    ['3000', -3700],
];
const turn = (of, held = END) => (0, old_books_step_js_1.turnedMonths)(of, of.records.map((_, at) => at), 'CAD', now(held));
/** The mark of where all accounts stand, by hand. */
const mark = (...rows) => (0, node_crypto_1.createHash)('sha256').update(rows.join('\n')).digest('hex');
const why = (of, at) => {
    const found = of.records.find((one) => one.at === at);
    return 'why' in found ? found.why : 'it came in';
};
const amounts = (of) => of.records.map((one) => 'why' in one
    ? one.why
    : [
        one.day,
        ...one.lines.map(({ from, side, amount }) => `${from.join('/')} ${side ? '-' : ''}${amount}`),
    ]);
const STOOD = list('stood', [
    [
        '2026-01',
        [
            ['1000', 4000],
            ['3000', -3700],
            ['4000', -300],
        ],
    ],
    [
        '2026-02',
        [
            ['1000', 4100.5],
            ['3000', -3700],
            ['4000', -400.5],
        ],
    ],
    // The deposit came and went: its account is not in the next month.
    [
        '2026-03',
        [
            ['1000', 4600.5],
            ['2100', -500],
            ['3000', -3700],
            ['4000', -400.5],
        ],
    ],
    [
        '2026-04',
        [
            ['1000', 4600.5],
            ['3000', -3700],
            ['4000', -900.5],
        ],
    ],
]);
(0, node_test_1.default)('where accounts stood: each month is what moved since the one before', () => {
    const turned = turn(STOOD);
    strict_1.default.deepEqual(amounts(turned), [
        ['2026-01-31', '0/0 4000', '0/1 -3700', '0/2 -300'],
        ['2026-02-28', '1/0 100.5', '1/2 -100.5'],
        ['2026-03-31', '2/0 500', '2/1 -500'],
    ]);
    const [, , march] = turned.records;
    strict_1.default.ok(march && 'told' in march);
    strict_1.default.equal(march.told.stood, mark('1000 4600.5', '2100 -500', '3000 -3700', '4000 -400.5'));
    strict_1.default.match(turned.says.join(' '), /April 2026 is not booked\. On 30 April 2026 it says the same of all 3 accounts/u);
});
(0, node_test_1.default)('what moved: the balances before go into the first month', () => {
    const turned = turn(list('moved', [
        [
            '2025-12',
            [
                ['1000', 3700],
                ['3000', -3700],
            ],
        ],
        [
            '2026-01',
            [
                ['1000', 300],
                ['4000', -300],
            ],
        ],
        [
            '2026-02',
            [
                ['1000', 100.5],
                ['4000', -100.5],
            ],
        ],
        [
            '2026-03',
            [
                ['1000', 500],
                ['2100', -500],
            ],
        ],
        [
            '2026-04',
            [
                ['2100', 500],
                ['4000', -500],
            ],
        ],
    ]));
    strict_1.default.deepEqual(amounts(turned), [
        ['2026-01-31', '1/0 4000', '0/1 -3700', '1/1 -300'],
        ['2026-02-28', '2/0 100.5', '2/1 -100.5'],
        ['2026-03-31', '3/0 500', '3/1 -500'],
    ]);
    // The same books, so every month ends with the same mark.
    strict_1.default.deepEqual(turned.records.map((one) => 'told' in one && one.told.stood), turn(STOOD).records.map((one) => 'told' in one && one.told.stood));
    strict_1.default.match(turned.says[0], /December 2025 are where each account stood before/u);
});
(0, node_test_1.default)('movements without what stood before are found at the end', () => {
    const turned = turn(list('moved', [
        [
            '2026-01',
            [
                ['1000', 300],
                ['4000', -300],
            ],
        ],
        [
            '2026-02',
            [
                ['1000', 100.5],
                ['4000', -100.5],
            ],
        ],
        [
            '2026-03',
            [
                ['1000', 500],
                ['2100', -500],
            ],
        ],
        [
            '2026-04',
            [
                ['2100', 500],
                ['4000', -500],
            ],
        ],
    ]));
    strict_1.default.match(why(turned, 3), /1000 is 900\.50 CAD in the list and 4,600\.50 here/u);
    strict_1.default.match(why(turned, 3), /3000 is 0\.00 CAD in the list and 3,700\.00 credit here/u);
    strict_1.default.match(why(turned, 3), /The rows of January 2026 were read as where each account stood before/u);
    strict_1.default.match(why(turned, 0), /Held back: another month of this list is wrong/u);
});
(0, node_test_1.default)('the other reading of the same list is found too', () => {
    strict_1.default.match(why(turn({ ...STOOD, way: 'moved' }), 3), /1000 is 17,301\.50 CAD in the list and 4,600\.50 here/u);
});
(0, node_test_1.default)('a gap, a month after the start, one of another year, one that is uneven', () => {
    const without = (month) => turn({ ...STOOD, records: STOOD.records.filter((_, at) => at !== month) });
    strict_1.default.match(why(without(1), 1), /February 2026 is missing before it/u);
    strict_1.default.match(why(without(3), 0), /The list ends with March 2026\. It has to go through April 2026/u);
    const more = (month, rows) => turn({
        ...STOOD,
        records: [...STOOD.records, ...list('stood', [[month, rows]]).records],
    });
    const same = [
        ['1000', 1],
        ['3000', -1],
    ];
    strict_1.default.match(why(more('2026-05', same), 4), /May 2026 comes after that\. Leave it out/u);
    strict_1.default.match(why(more('2025-12', same), 4), /that year begins on 1 January 2026/u);
    strict_1.default.match(why(more('2026-04', [['1000', 1]]), 4), /Debit and credit of April 2026 are 1\.00 CAD apart/u);
});
(0, node_test_1.default)('without the balances nothing is held against anything', () => {
    const none = (0, old_books_step_js_1.turnedMonths)(STOOD, [0, 1, 2, 3], 'CAD', {
        ...now(END),
        standing: [],
    });
    strict_1.default.match(why(none, 0), /balances of 30 April 2026 in CAD are not in yet\. Bring them in first/u);
});
(0, node_test_1.default)('a month in which nothing moved makes no journal, and is said', () => {
    const turned = turn({
        ...STOOD,
        records: STOOD.records.map((one, at) => at === 1 ? { ...STOOD.records[0], day: one.day } : one),
    });
    strict_1.default.equal(turned.records.length, 2);
    strict_1.default.match(turned.says.join(' '), /Nothing moved in February 2026/u);
});
