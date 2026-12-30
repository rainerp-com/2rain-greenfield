"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** BILLED-STANDS-1: which moves of billed work take it back, from marks alone. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_moves_js_1 = require("../../packages/canonical-model/src/billed-moves.js");
const work = {
    relationId: 'link',
    entityId: 'work',
    stateFieldId: 'stage',
};
const book = (moves, marks, buttons = []) => ({
    initial: moves[0][0],
    moves: moves.map(([from, to, how]) => ({
        from,
        to,
        cancels: how === 'cancels',
        waitsFor: how === 'waits' ? [work] : [],
    })),
    means: (state, meaning) => marks[state] === meaning,
    buttons,
    agreed: buttons,
});
const go = (of, from, to) => (0, billed_moves_js_1.billedMove)(of, {
    from,
    to,
    cancels: of.moves.some((m) => m.from === from && m.to === to && m.cancels),
});
const JOB = [
    ['draft', 'open'],
    ['open', 'draft'],
    ['open', 'done'],
    ['done', 'open'],
    ['done', 'closed'],
    ['closed', 'done'],
    ['open', 'off', 'cancels'],
    ['off', 'draft'],
];
const MARKS = { open: 'inProgress', done: 'success', closed: 'success' };
(0, node_test_1.default)('a job billed while open or done', () => {
    const job = book(JOB, MARKS, [['open', 'done']]);
    strict_1.default.equal(go(job, 'open', 'off'), 'cancels');
    strict_1.default.equal(go(job, 'open', 'draft'), 'turnsBack');
    strict_1.default.equal(go(job, 'done', 'closed'), 'closes');
    for (const [from, to] of [
        ['draft', 'open'],
        ['open', 'done'],
        ['done', 'open'],
        ['closed', 'done'],
        // Cancelled before this rule, and brought back.
        ['off', 'draft'],
        ['open', 'open'],
    ])
        strict_1.default.equal(go(job, from, to), null, `${from} to ${to}`);
});
(0, node_test_1.default)('finished work is reopened, also where nobody marked the stage', () => {
    for (const marks of [{ done: 'success' }, MARKS]) {
        const job = book(JOB, marks, [['done']]);
        strict_1.default.equal(go(job, 'done', 'open'), null, 'opening finished work again is called turning back');
    }
    // Two stages only: the first one is where the work is done.
    const two = book([
        ['open', 'done'],
        ['done', 'open'],
    ], { done: 'success' }, [undefined]);
    strict_1.default.equal(go(two, 'done', 'open'), null);
    strict_1.default.equal(go(two, 'open', 'done'), null, 'its button bills it there too');
});
/** Review round 1: ordinary designs, each with the marks an owner may give and
 * with none. Nothing in them says that the move takes work back. */
(0, node_test_1.default)('ordinary designs move as freely as before, with and without marks', () => {
    const LINE = [
        ['new', 'work'],
        ['work', 'ready'],
        ['ready', 'closed'],
    ];
    const marked = {
        work: 'inProgress',
        ready: 'success',
        closed: 'success',
        done: 'success',
    };
    const cases = [
        [
            'reopened, billed once done',
            [
                ['new', 'work'],
                ['work', 'done'],
                ['done', 'work'],
            ],
            [['done']],
            'done',
            'work',
            null,
            null,
        ],
        [
            'two stages, billed in every one',
            [
                ['work', 'done'],
                ['done', 'work'],
            ],
            [undefined],
            'done',
            'work',
            null,
            null,
        ],
        [
            'two stages, billed once done',
            [
                ['open', 'done'],
                ['done', 'open'],
            ],
            [['done']],
            'done',
            'open',
            null,
            null,
        ],
        [
            'a shortcut to the end is no way back',
            [...LINE, ['new', 'closed']],
            [['ready']],
            'ready',
            'closed',
            'closes',
            'closes',
        ],
        [
            'a pause some way goes round',
            [...LINE, ['new', 'hold'], ['ready', 'hold'], ['hold', 'work']],
            [['ready']],
            'ready',
            'hold',
            null,
            null,
        ],
        [
            'closed from work, with a shortcut: the rest is asked for',
            [
                ['new', 'work'],
                ['work', 'closed'],
                ['new', 'closed'],
            ],
            [['work']],
            'work',
            'closed',
            'closes',
            'closes',
        ],
        [
            'a pause every way back leads from',
            [
                ['new', 'work'],
                ['work', 'hold'],
                ['hold', 'work'],
                ['work', 'closed'],
            ],
            [['work']],
            'work',
            'hold',
            null,
            null,
        ],
        [
            'closed, and opened again: only a mark tells it from a pause',
            [...LINE, ['closed', 'ready']],
            [['ready']],
            'ready',
            'closed',
            'closes',
            null,
        ],
        [
            'unfinished work back to the start',
            [...LINE, ['work', 'new']],
            [['work', 'ready']],
            'work',
            'new',
            'turnsBack',
            'turnsBack',
        ],
    ];
    for (const [what, moves, buttons, from, to, withMarks, without] of cases) {
        strict_1.default.equal(go(book(moves, marked, buttons), from, to), withMarks, what);
        strict_1.default.equal(go(book(moves, {}, buttons), from, to), without, `${what}, without marks`);
    }
});
(0, node_test_1.default)('a move let go without a mark is told of, with a mark it is asked or refused', () => {
    const moves = [
        ['quote', 'agreed'],
        ['agreed', 'quote'],
        ['agreed', 'closed'],
        ['closed', 'agreed'],
    ];
    const told = (marks, from, to, more = moves) => {
        const of = book(more, marks, [['agreed']]);
        return [go(of, from, to), (0, billed_moves_js_1.toldMove)(of, { from, to, cancels: false })];
    };
    strict_1.default.deepEqual(told({}, 'agreed', 'closed'), [null, 'rest']);
    strict_1.default.deepEqual(told({ closed: 'success' }, 'agreed', 'closed'), 
    // Asked, or told where nothing at all is billed.
    ['closes', 'closes'], 'a marked end is not asked about');
    const marked = { closed: 'success' };
    strict_1.default.deepEqual(told(marked, 'agreed', 'quote'), [null, 'stands'], 'refused without the mark that says so');
    strict_1.default.deepEqual(told({ ...marked, agreed: 'inProgress' }, 'agreed', 'quote'), ['turnsBack', null]);
    // Back into work, where the rest is billed: nothing to say.
    strict_1.default.deepEqual(told({}, 'closed', 'agreed'), [null, null]);
    // Billed by what belongs to it: only a stage that leads back is told of.
    const deal = {
        ...book([...moves, ['agreed', 'built'], ['built', 'closed']], {}),
    };
    const say = (from, to) => (0, billed_moves_js_1.toldMove)(deal, { from, to, cancels: false });
    strict_1.default.equal(say('agreed', 'built'), null);
    strict_1.default.equal(say('built', 'closed'), 'rest');
});
(0, node_test_1.default)('closing asks only of the button that bills the agreed price', () => {
    const job = {
        ...book(JOB, MARKS, [['open', 'done'], undefined]),
        agreed: [['open', 'done']],
    };
    strict_1.default.equal(go(job, 'done', 'closed'), 'closes');
    strict_1.default.equal(go({ ...job, agreed: [undefined] }, 'done', 'closed'), null, 'the rest can still be billed there');
});
(0, node_test_1.default)('a contract without a bill button of its own', () => {
    const deal = book([
        ['quote', 'agreed'],
        ['agreed', 'quote'],
        ['agreed', 'delivered'],
        ['delivered', 'closed'],
        ['closed', 'agreed'],
    ], { agreed: 'inProgress', delivered: 'success', closed: 'success' });
    strict_1.default.equal(go(deal, 'agreed', 'quote'), 'turnsBack');
    strict_1.default.equal(go(deal, 'agreed', 'delivered'), null, 'more comes after it');
    strict_1.default.equal(go(deal, 'delivered', 'closed'), 'closes');
    strict_1.default.equal(go(deal, 'closed', 'agreed'), null);
});
(0, node_test_1.default)('an end that is marked as blocked is a cancelled one, a pause is not', () => {
    const job = book([
        ['new', 'busy'],
        ['busy', 'off'],
        ['busy', 'paused'],
        ['paused', 'busy'],
    ], { off: 'blocked', paused: 'blocked', busy: 'inProgress' });
    strict_1.default.equal(go(job, 'busy', 'off'), 'cancels');
    strict_1.default.notEqual(go(job, 'busy', 'paused'), 'cancels');
});
(0, node_test_1.default)('a stage rests on what every way there waits for', () => {
    const one = [
        ['part', 'work', 'waits'],
        ['work', 'done'],
        ['work', 'part'],
    ];
    const section = book(one, {});
    strict_1.default.deepEqual((0, billed_moves_js_1.restsOn)(section, 'work'), [work]);
    strict_1.default.deepEqual((0, billed_moves_js_1.restsOn)(section, 'done'), [work]);
    strict_1.default.deepEqual((0, billed_moves_js_1.restsOn)(section, 'part'), []);
    strict_1.default.deepEqual((0, billed_moves_js_1.restsOn)(section, 'elsewhere'), []);
    const another = book([...one, ['part', 'work']], {});
    strict_1.default.deepEqual((0, billed_moves_js_1.restsOn)(another, 'done'), [], 'one way waits for nothing');
});
(0, node_test_1.default)('the words name the bill and the way out', () => {
    strict_1.default.equal(billed_moves_js_1.BILLED_STANDS.refused('Cancel', 'stands', ['issued bill B-1'], true), '“Cancel” cannot go ahead: issued bill B-1 stands on this record or on what belongs to it. To go on, void it, or credit each of its lines in full first. Nothing was changed.');
    const rest = [
        { name: 'North', percent: '40', left: 'CAD 1,200.00' },
        { name: 'South', percent: '10', left: 'CAD 90.00' },
    ];
    strict_1.default.equal(billed_moves_js_1.BILLED_STANDS.rest(rest), 'Not billed yet: CAD 1,200.00 of North (40 % is billed) and CAD 90.00 of South (10 % is billed).');
    strict_1.default.match(billed_moves_js_1.BILLED_STANDS.laterShares(['House', 'Barn'], ['issued bill B-2'], false), /agreed price of House and Barn is billed on issued bill B-2.*void that one/u);
    const hidden = billed_moves_js_1.BILLED_STANDS.refused('Cancel', { behind: 'sections', work: 'work orders' }, null, false);
    strict_1.default.doesNotMatch(hidden, /B-/u);
    strict_1.default.match(hidden, /ask someone who may open bills/u);
    strict_1.default.match(hidden, /Make the new work orders for it first/u);
    strict_1.default.doesNotMatch(hidden, /credit/u, 'a credit this app does not have');
});
(0, node_test_1.default)('a yes to the rest needs its figures and a reason', () => {
    strict_1.default.deepEqual((0, billed_moves_js_1.billedRestYes)({ seen: 'a', reason: ' Stopped ' }), {
        seen: 'a',
        reason: 'Stopped',
    });
    for (const no of [
        null,
        'a',
        {},
        { seen: 'a', reason: ' ' },
        { reason: 'Stopped' },
        { seen: 'a', reason: 'x'.repeat(201) },
        { seen: 'a', reason: 'Stopped', more: 1 },
    ])
        strict_1.default.equal((0, billed_moves_js_1.billedRestYes)(no), null, JSON.stringify(no));
    const kept = (0, billed_moves_js_1.restKept)([{ name: 'North', percent: '40', left: 'CAD 1,200.00' }], 'Stopped');
    strict_1.default.equal((0, billed_moves_js_1.restKeptWords)(kept), 'A part of an agreed price will never be billed: Stopped');
    strict_1.default.doesNotMatch((0, billed_moves_js_1.restKeptWords)('broken'), /broken/u);
});
