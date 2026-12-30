"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-MONTH-1: which months of a repeating journal stand ready, from what is
 * stored, without a database; and what a person reads and types.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const repeat_months_source_js_1 = require("../../packages/canonical-model/src/repeat-months-source.js");
const repeat_months_read_js_1 = require("../../packages/postgres-provider/src/repeat-months-read.js");
const monthly_books_js_1 = require("../../packages/canonical-model/src/monthly-books.js");
const monthly_books_js_2 = require("../../apps/web/src/monthly-books.js");
const rent = (amount) => ({
    currency: 'CAD',
    memo: 'Rent',
    lines: [
        { account: '6000', side: 'D', amount },
        { account: '1010', side: 'C', amount },
    ],
});
const first = {
    version: 1,
    from: '2026-01-01',
    until: '2026-03-01',
    day: 1,
    journal: rent('2000'),
};
const at = (versions, today, made = {}, closedThrough = null, booksStart = '2020-01-01') => {
    const { months, next } = (0, monthly_books_js_1.repeatMonths)({
        versions,
        made,
        today,
        closedThrough,
        booksStart,
    });
    return {
        months: months.map((m) => `${m.day} ${m.state} ${(0, monthly_books_js_2.movedBy)(m.journal)}`),
        next,
    };
};
(0, node_test_1.default)('rent of 2,000.00 from January to March stands ready on its day', () => {
    strict_1.default.deepEqual(at([first], '2025-12-31'), {
        months: [],
        next: '2026-01-01',
    });
    strict_1.default.deepEqual(at([first], '2026-01-01'), {
        months: ['2026-01-01 due CAD 2,000.00'],
        next: '2026-02-01',
    });
    strict_1.default.deepEqual(at([first], '2026-07-01', { '2026-01-01': 'a' }), {
        months: [
            '2026-01-01 made CAD 2,000.00',
            '2026-02-01 due CAD 2,000.00',
            '2026-03-01 due CAD 2,000.00',
        ],
        next: null,
    });
});
(0, node_test_1.default)('a change and a stop count from their month; a closed month is named', () => {
    const dearer = {
        ...first,
        version: 2,
        from: '2026-03-01',
        until: '2026-12-01',
        journal: rent('2100'),
    };
    strict_1.default.deepEqual(at([first, dearer], '2026-03-01', {}, '2026-02-28').months, [
        '2026-01-01 closed CAD 2,000.00',
        '2026-02-01 closed CAD 2,000.00',
        '2026-03-01 due CAD 2,100.00',
    ]);
    const stopped = {
        version: 3,
        from: '2026-04-01',
        until: null,
        day: 1,
        journal: null,
    };
    strict_1.default.deepEqual(at([first, dearer, stopped], '2026-12-01'), {
        months: [
            '2026-01-01 due CAD 2,000.00',
            '2026-02-01 due CAD 2,000.00',
            '2026-03-01 due CAD 2,100.00',
        ],
        next: null,
    });
    // Taken up again later: the months between stay out.
    const again = {
        ...dearer,
        version: 4,
        from: '2026-06-01',
        until: '2026-06-01',
    };
    strict_1.default.deepEqual(at([first, dearer, stopped, again], '2026-12-01').months.at(-1), '2026-06-01 due CAD 2,100.00');
    strict_1.default.deepEqual((0, monthly_books_js_2.setUpWords)([first, dearer, stopped]), [
        'From January 2026 to February 2026, on day 1 of each month: CAD 2,000.00.',
        'Changed from March 2026 to March 2026, on day 1 of each month: CAD 2,100.00.',
        'Stopped from April 2026 on.',
    ], 'the page claims months that a later version took');
    strict_1.default.deepEqual((0, monthly_books_js_2.setUpWords)([first, dearer, stopped, again]).slice(2), [
        'Stopped from April 2026 to May 2026.',
        'Changed from June 2026 to June 2026, on day 1 of each month: CAD 2,100.00.',
    ]);
});
const year = {
    ...first,
    from: '2027-01-01',
    until: '2027-12-01',
};
const april = {
    ...year,
    version: 3,
    from: '2027-04-01',
    journal: rent('2100'),
};
(0, node_test_1.default)('a change of April does not undo a stop of June in silence', () => {
    const stop = {
        version: 2,
        from: '2027-06-01',
        until: null,
        day: 1,
        journal: null,
    };
    // The form opens with the month before the stop: nothing is undone then.
    strict_1.default.equal((0, monthly_books_js_2.lastMonthOf)([year, stop], '2027-04-01'), '2027-05');
    strict_1.default.equal((0, monthly_books_js_2.lastMonthOf)([year, stop], '2027-06-01'), '');
    const short = { ...april, until: '2027-05-01' };
    strict_1.default.deepEqual((0, monthly_books_js_1.undoneMonths)([year, stop], short, 1), []);
    // The stop still stands after it, and is still asked about.
    strict_1.default.deepEqual((0, monthly_books_js_2.setUpWords)([year, stop, short]), [
        'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
        'Changed from April 2027 to May 2027, on day 1 of each month: CAD 2,100.00.',
        'Stopped from June 2027 on.',
    ], 'the page claims months that a later version took');
    strict_1.default.equal((0, monthly_books_js_1.undoneMonths)([year, stop, short], { ...april, version: 4 }, 3).length, 7);
    // With December typed, seven months of 2,100.00 come back: 14,700.00.
    const undone = (0, monthly_books_js_1.undoneMonths)([year, stop], april, 1);
    strict_1.default.equal(undone.length, 7);
    const words = (0, monthly_books_js_2.undoneWords)([year, stop], april, 1);
    strict_1.default.deepEqual(words.slice(0, 2), [
        'It is stopped from June 2027 on. This change starts it again.',
        'June 2027: stopped as it is set up, CAD 2,100.00 on 1 June 2027 with this change.',
    ]);
    strict_1.default.equal(words.length, 8);
    // After that yes the page says what stands, and no stop that is gone.
    const versions = [year, stop, april];
    strict_1.default.deepEqual((0, monthly_books_js_2.setUpWords)(versions), [
        'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
        'Changed from April 2027 to December 2027, on day 1 of each month: CAD 2,100.00.',
    ], 'the page claims months that a later version took');
    strict_1.default.equal(at(versions, '2027-12-31').months.length, 12);
});
(0, node_test_1.default)('a change of April does not lower an increase agreed from September in silence', () => {
    const agreed = {
        ...year,
        version: 2,
        from: '2027-09-01',
        journal: rent('2200'),
    };
    strict_1.default.equal((0, monthly_books_js_2.lastMonthOf)([year, agreed], '2027-04-01'), '2027-12');
    const words = (0, monthly_books_js_2.undoneWords)([year, agreed], april, 1);
    strict_1.default.equal(words.length, 4);
    strict_1.default.equal(words[0], 'September 2027: CAD 2,200.00 on 1 September 2027 as it is set up, CAD 2,100.00 on 1 September 2027 with this change.');
    // Ended in August, the later months would be lost: that is said too.
    strict_1.default.equal((0, monthly_books_js_2.undoneWords)([year, agreed], { ...april, until: '2027-08-01' }, 1).at(-1), 'December 2027: CAD 2,200.00 on 1 December 2027 as it is set up, nothing with this change.');
    strict_1.default.deepEqual((0, monthly_books_js_2.setUpWords)([year, agreed, april]), [
        'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
        'Changed from April 2027 to December 2027, on day 1 of each month: CAD 2,100.00.',
    ], 'the page claims months that a later version took');
    // The same words in another order of their keys change nothing.
    const { currency, memo, lines } = agreed.journal;
    strict_1.default.deepEqual((0, monthly_books_js_1.undoneMonths)([year, agreed], {
        ...agreed,
        version: 3,
        from: '2027-08-01',
        journal: {
            lines: lines.map(({ account, side, amount }) => ({
                amount,
                side,
                account,
            })),
            memo,
            currency,
        },
    }, 1), []);
});
(0, node_test_1.default)('only the day is moved from September on: the increase agreed for September is not lost in silence', () => {
    const agreed = {
        ...year,
        version: 2,
        from: '2027-09-01',
        journal: rent('2200'),
    };
    // The form of April shows 2,000.00, the figures of the first version.
    const moved = { ...april, day: 5, journal: rent('2000') };
    for (const [from, months] of [
        ['2027-09-01', 4],
        ['2027-10-01', 3],
    ]) {
        const words = (0, monthly_books_js_2.undoneWords)([year, agreed], { ...moved, from }, 1);
        strict_1.default.equal(words.length, months, 'an agreed increase was lost without a word');
        strict_1.default.equal(words.at(-1), 'December 2027: CAD 2,200.00 on 1 December 2027 as it is set up, CAD 2,000.00 on 5 December 2027 with this change.');
    }
    // A change of the very figures the form showed asks nothing more.
    strict_1.default.deepEqual((0, monthly_books_js_2.undoneWords)([year], { ...moved, version: 2, from: '2027-09-01' }, 1), []);
    // A form that does not say what it showed asks about every month it changes.
    strict_1.default.equal((0, monthly_books_js_2.undoneWords)([year], { ...moved, version: 2, from: '2027-09-01' }, 0).length, 4);
});
(0, node_test_1.default)('JOURNAL-READY-1: what waits is named with its reason, and a tick says who gave it', () => {
    const all = (journal, inactive = [], more = {}) => {
        const read = {
            today: first.from,
            closedThrough: null,
            booksStart: '2020-01-01',
        };
        const versions = [{ ...first, journal }];
        return {
            ...read,
            total: 1,
            run: { runs: [], left: [] },
            repeats: [
                {
                    repeatId: 'r',
                    source: 'j',
                    removed: [],
                    versions,
                    byRun: null,
                    prepared: {},
                    ...(0, monthly_books_js_1.repeatMonths)({ ...read, versions, made: {}, inactive }),
                    ...more,
                },
            ],
        };
    };
    /** The months that are not simply ready, as the list says them. */
    const waitingWords = (now) => (0, repeat_months_read_js_1.repeatRows)(now, 'x').flatMap(({ values }) => values[repeat_months_source_js_1.REPEATS.state] === repeat_months_source_js_1.REPEAT_STATES.waits
        ? [
            `${values[repeat_months_source_js_1.REPEATS.name]}: ${values[repeat_months_source_js_1.REPEATS.month]} waits. ${values[repeat_months_source_js_1.REPEATS.note]}`,
        ]
        : []);
    strict_1.default.deepEqual(waitingWords(all(rent('2000'))), []);
    const stuck = all(rent('2000'), ['6000']);
    strict_1.default.equal((0, monthly_books_js_2.dueMonths)(stuck).length, 0, 'it stands ready all the same');
    strict_1.default.match(waitingWords(stuck)[0], /^Rent: January 2026 waits\. There is no active account 6000/u);
    const [debit, credit] = rent('2000').lines;
    strict_1.default.match(waitingWords(all({
        ...rent('2000'),
        lines: [{ ...debit, amount: '2000.01' }, credit],
    }))[0], /are not the same/u);
    const on = all(rent('2000'), [], {
        byRun: {
            state: 'on',
            by: 'Tom Example',
            since: '2026-01-05',
            from: '2026-01-01',
        },
        prepared: { d: { by: null } },
    });
    strict_1.default.match((0, monthly_books_js_2.byRunWords)(on.repeats[0]), /from January 2026 on\. .* Set up by Tom Example on 5 January 2026/u);
    strict_1.default.match((0, monthly_books_js_2.repeatRunWords)(on)[0], /No owner has given the daily run/u);
    strict_1.default.match((0, monthly_books_js_2.repeatPreparedWords)(on, 'd'), /^Prepared by the daily run\. Set up by somebody/u);
    strict_1.default.equal((0, monthly_books_js_2.repeatPreparedWords)(on, 'other'), null);
    strict_1.default.deepEqual((0, monthly_books_js_2.repeatRunWords)(all(rent('2000'))), []);
});
(0, node_test_1.default)('months before the books start are named, and never stand before a later one', () => {
    const early = { ...year, from: '2025-01-01', until: '2027-12-01' };
    const read = {
        versions: [early],
        made: {},
        today: '2027-06-15',
        closedThrough: null,
        booksStart: '2027-06-01',
    };
    const { months, next } = (0, monthly_books_js_1.repeatMonths)(read);
    strict_1.default.equal(months.filter((m) => m.state === 'before').length, 29);
    strict_1.default.deepEqual(months.filter((m) => m.state === 'due').map((m) => m.month), ['2027-06-01']);
    const repeat = {
        repeatId: 'r',
        source: 'j',
        removed: [],
        versions: [early],
        months,
        next,
        byRun: null,
        prepared: {},
    };
    const all = {
        ...read,
        total: 1,
        repeats: [repeat],
        run: { runs: [], left: [] },
    };
    const early29 = (0, repeat_months_read_js_1.repeatRows)(all, 'x').filter(({ values }) => values[repeat_months_source_js_1.REPEATS.state] === repeat_months_source_js_1.REPEAT_STATES.before);
    strict_1.default.deepEqual([early29.length, early29[0].values, early29.at(-1).values].map((one) => typeof one === 'number'
        ? one
        : [one[repeat_months_source_js_1.REPEATS.name], one[repeat_months_source_js_1.REPEATS.month], one[repeat_months_source_js_1.REPEATS.note]]), [
        29,
        ...['January 2025', 'May 2027'].map((month) => [
            'Rent',
            month,
            'The books start on 1 June 2027, so no journal is made.',
        ]),
    ]);
    // The journal it came from repeats already; the form's own set-up does not count.
    strict_1.default.equal((0, monthly_books_js_2.repeatsAlready)(all, 'j').length, 1);
    strict_1.default.equal((0, monthly_books_js_2.repeatsAlready)(all, 'j', 'r').length, 0);
    strict_1.default.equal((0, monthly_books_js_2.repeatsAlready)(all, 'other').length, 0);
    // Later than ten years after the first month, a change still counts.
    const later = {
        ...early,
        version: 2,
        from: '2035-01-01',
        until: '2036-01-01',
    };
    strict_1.default.equal(at([{ ...early, until: '2034-12-01' }, later], '2036-02-01').months.at(-1), '2036-01-01 due CAD 2,000.00');
});
(0, node_test_1.default)('the day of a month, over a leap year and the end of a year', () => {
    strict_1.default.equal((0, monthly_books_js_1.dayInMonth)('2028-02-01', 31), '2028-02-29');
    strict_1.default.equal((0, monthly_books_js_1.dayInMonth)('2027-02-01', 29), '2027-02-28');
    strict_1.default.equal((0, monthly_books_js_1.dayInMonth)('2027-04-01', 30), '2027-04-30');
    strict_1.default.equal((0, monthly_books_js_1.monthsOn)('2026-11-01', 3), '2027-02-01');
    strict_1.default.equal((0, monthly_books_js_1.monthsOn)('2026-01-01', -1), '2025-12-01');
});
(0, node_test_1.default)('what a person types is refused in words before anything is kept', () => {
    const typed = {
        repeatFrom: '2026-01',
        repeatUntil: '2026-12',
        repeatDay: '1',
        repeatMemo: 'Rent',
        repeatAmount_0: '95.50',
        repeatAmount_1: '95.5',
    };
    const good = (0, monthly_books_js_2.typedRepeat)(typed, rent('2000'));
    strict_1.default.ok('journal' in good);
    strict_1.default.deepEqual(good.journal.lines.map((l) => l.amount), ['95.5', '95.5']);
    for (const [change, why] of [
        [{ repeatAmount_1: '95.51' }, /CAD 95\.50 against CAD 95\.51/u],
        [{ repeatAmount_0: '0' }, /above 0/u],
        [{ repeatAmount_0: '1,000' }, /above 0/u],
        [{ repeatUntil: '2025-12' }, /before the first/u],
        [{ repeatUntil: '2036-01' }, /at most 120 months/u],
        [{ repeatDay: '32' }, /1 to 31/u],
        [{ repeatFrom: '2026-13' }, /first month/u],
    ]) {
        const bad = (0, monthly_books_js_2.typedRepeat)({ ...typed, ...change }, rent('2000'));
        strict_1.default.ok('problems' in bad, JSON.stringify(change));
        strict_1.default.match(bad.problems.join(' '), why);
    }
    strict_1.default.match((0, monthly_books_js_2.repeatRefusal)(new Error('ledger.closedBooks: 2026-02-28'), '2026-02-01'), /^February 2026 is closed: the books are closed through 28 February 2026/u);
    const account = new Error('ledger.repeatAccount: 6000');
    strict_1.default.match((0, monthly_books_js_2.repeatRefusal)(account), /Correct the account on the journal/u);
    strict_1.default.match((0, monthly_books_js_2.repeatRefusal)(account, undefined, true), /stop this one, and set up a new one/u);
});
(0, node_test_1.default)('amounts are added up for each currency', () => {
    strict_1.default.equal((0, monthly_books_js_2.sumWords)([
        { currency: 'CAD', amount: '100.10' },
        { currency: 'USD', amount: '5' },
        { currency: 'CAD', amount: '0.2' },
    ]), 'CAD 100.30 and USD 5.00');
    strict_1.default.equal((0, monthly_books_js_2.isDay)('2026-02-29'), false);
    strict_1.default.equal((0, monthly_books_js_2.isDay)('2028-02-29'), true);
});
(0, node_test_1.default)('a list of the months: what each one is, why, and what it moves', () => {
    const read = {
        today: '2027-06-15',
        closedThrough: '2027-04-30',
        booksStart: '2027-03-01',
    };
    const versions = [{ ...year, from: '2027-02-01', until: '2027-12-01' }];
    const made = { '2027-05-01': 'd1', '2027-04-01': 'd2' };
    const rows = (0, repeat_months_read_js_1.repeatRows)({
        ...read,
        total: 1,
        run: { runs: [], left: [] },
        repeats: [
            {
                repeatId: 'r',
                source: 'j',
                removed: ['d2'],
                versions,
                byRun: null,
                prepared: { d1: { by: null } },
                ...(0, monthly_books_js_1.repeatMonths)({ ...read, versions, made }),
            },
        ],
    }, 'acme.app:entity.draft').map(({ values }) => values);
    strict_1.default.deepEqual(rows.map((one) => [
        one[repeat_months_source_js_1.REPEATS.month],
        one[repeat_months_source_js_1.REPEATS.state].split('_')[1],
        one[repeat_months_source_js_1.REPEATS.draft],
        one[repeat_months_source_js_1.REPEATS.byRun],
    ]), [
        ['February 2027', 'before', null, 'false'],
        ['March 2027', 'closed', null, 'false'],
        ['April 2027', 'removed', 'acme.app:entity.draft d2', 'false'],
        ['May 2027', 'made', 'acme.app:entity.draft d1', 'true'],
        ['June 2027', 'ready', null, 'false'],
    ]);
    strict_1.default.match(rows[1][repeat_months_source_js_1.REPEATS.note], /^The books are closed through 30 April 2027, .* if the books are reopened\.$/u);
});
