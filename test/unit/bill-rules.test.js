"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** STAGE-BILLS-1: the arithmetic of a bill button's rules. Figures by hand. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_rules_js_1 = require("../../packages/canonical-model/src/bill-rules.js");
const bill_rules_read_js_1 = require("../../packages/postgres-provider/src/bill-rules-read.js");
const line = (id, agreed, fixed = null) => ({
    id,
    agreedMinor: agreed,
    fixedMinor: fixed,
});
const parts = (deposit, ...lines) => {
    const found = (0, bill_rules_js_1.depositParts)(deposit, lines);
    return {
        parts: lines.map(({ id }) => found.parts.get(id) ?? 0n),
        left: found.left,
    };
};
(0, node_test_1.default)('120.00 expected and 135.00 paid, 20 percent on top: 18.00 more', () => {
    strict_1.default.equal((0, bill_rules_js_1.withPercent)(12000n, '20'), 14400n);
    strict_1.default.equal((0, bill_rules_js_1.differenceOwed)(12000n, 13500n, '20'), 1800n);
    strict_1.default.equal((0, bill_rules_js_1.differenceOwed)(12000n, 11000n, '20'), -1200n);
    strict_1.default.equal((0, bill_rules_js_1.differenceOwed)(12000n, 12000n, '20'), 0n);
    // Not known yet is not 0.00.
    strict_1.default.equal((0, bill_rules_js_1.differenceOwed)(12000n, null, '20'), null);
    strict_1.default.equal((0, bill_rules_js_1.differenceOwed)(null, 13500n, '20'), null);
});
(0, node_test_1.default)('each price is rounded once, half a cent to even', () => {
    // 0.33 plus 25 percent is 0.4125; 0.10 plus 25 percent 0.125; 0.30 0.375.
    strict_1.default.equal((0, bill_rules_js_1.withPercent)(33n, '25'), 41n);
    strict_1.default.equal((0, bill_rules_js_1.withPercent)(10n, '25'), 12n);
    strict_1.default.equal((0, bill_rules_js_1.withPercent)(30n, '25'), 38n);
    strict_1.default.equal((0, bill_rules_js_1.withPercent)(10000n, '12.5'), 11250n);
});
(0, node_test_1.default)('a deposit of 1,000.00 against 4,000.00 and 6,000.00 is 400.00 and 600.00', () => {
    for (const order of [
        [400000n, 600000n],
        [600000n, 400000n],
    ])
        strict_1.default.deepEqual(parts(100000n, line('a', order[0]), line('b', order[1])), { parts: order.map((one) => one / 10n), left: 0n });
});
(0, node_test_1.default)('the last one takes the odd cents, and no part is lost', () => {
    strict_1.default.deepEqual(parts(100000n, line('a', 333333n), line('b', 333333n), line('c', 333334n)), { parts: [33333n, 33333n, 33334n], left: 0n });
    for (let deposit = 0n; deposit <= 300n; deposit += 1n) {
        const { parts: found, left } = parts(deposit, line('a', 100n), line('b', 101n), line('c', 99n));
        strict_1.default.equal(found.reduce((sum, one) => sum + one, left), deposit);
        strict_1.default.ok(found.every((one) => one >= 0n) && left >= 0n);
    }
});
(0, node_test_1.default)('a part on a bill stays; the open ones share what is left', () => {
    // 600.00 went with a section billed to 90 %; one of 2,000.00 comes later.
    strict_1.default.deepEqual(parts(100000n, line('b', 600000n, 60000n), line('a', 400000n), line('c', 200000n)), { parts: [60000n, 26666n, 13334n], left: 0n });
    // The deposit was lowered under what the bills took, or is more than the work.
    strict_1.default.deepEqual(parts(30000n, line('a', 400000n, 40000n)), {
        parts: [40000n],
        left: -10000n,
    });
    strict_1.default.deepEqual(parts(500000n, line('a', 400000n)), {
        parts: [400000n],
        left: 100000n,
    });
});
(0, node_test_1.default)('a mark is what the owner named, and when it is billed is a second fact', () => {
    const back = { kind: 'back' };
    const marks = {
        fieldId: 'f',
        agreed: ['total'],
        extra: ['extra', 'freight on top'],
        never: ['ours'],
        waits: [
            { optionId: 'freight', until: back },
            { optionId: 'freight on top', until: back },
        ],
    };
    strict_1.default.deepEqual(['total', 'extra', 'ours', 'freight', 'freight on top', 'other', null].map((option) => (0, bill_rules_js_1.lineMark)(marks, option)), [
        { kind: 'agreed' },
        { kind: 'extra' },
        { kind: 'never' },
        { kind: 'ordinary', until: back },
        { kind: 'extra', until: back },
        { kind: 'ordinary' },
        { kind: 'ordinary' },
    ]);
    strict_1.default.deepEqual((0, bill_rules_js_1.lineMark)(undefined, 'total'), { kind: 'ordinary' });
});
(0, node_test_1.default)('the line on the bill has the owner’s words, and never a cost', () => {
    strict_1.default.equal((0, bill_rules_js_1.differenceText)('Outside work', 80), 'Outside work, difference');
    strict_1.default.equal((0, bill_rules_js_1.differenceText)('Outside work', 80, 'came in higher'), 'Outside work, came in higher');
    const short = (0, bill_rules_js_1.differenceText)('A very long name of outside work', 30);
    strict_1.default.ok(short.length <= 30);
    strict_1.default.match(short, /…, difference$/u);
});
(0, node_test_1.default)('every door takes the keys that bill in one order, whatever they are called', () => {
    const keys = [
        'northstar.docgen.covers:z',
        'northstar.docgen.bill:y',
        'northstar.docgen.time:x',
        'northstar.docgen.draft:b',
        'northstar.docgen.shares:a',
        'northstar.due:0',
    ];
    strict_1.default.deepEqual([...keys].reverse().sort(bill_rules_read_js_1.billKeyOrder), keys);
    // By its text alone the draft would stand between the others.
    strict_1.default.notDeepEqual([...keys].sort(), keys);
});
