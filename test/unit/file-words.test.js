"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FILL-FROM-FILE-2: the two shared answers every reader of a file uses: which
// currency a text names, and how a number is written.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_words_mjs_1 = require("../../packages/runtime/src/file-words.mjs");
(0, node_test_1.default)('one reader says which currency a text names', () => {
    for (const [text, named] of [
        ['Fee (USD)', ['USD']],
        ['monthly_fee_usd', ['USD']],
        ['monthlyFeeUSD', ['USD']],
        ['Total USD,300.00', ['USD']],
        ['usd', ['USD']],
        ['US$ 100', ['USD']],
        ['Canadian dollars', ['CAD']],
        ['3,50 €', ['EUR']],
        ['AUD/CAD', ['AUD', 'CAD']],
        // Shared by several currencies: the sign, never a guess.
        ['$ 100', ['$']],
        ['100 dollars', ['$']],
        ['¥100', ['¥']],
        ['100 kr', ['kr']],
        // Codes that are words count only where they cannot be words.
        ['TRY', ['TRY']],
        ['100 TRY', ['TRY']],
        ['Fee (try)', ['TRY']],
        ['fee_try', ['TRY']],
        ['All fees', []],
        ['ALL FEES', []],
        ['Bob', []],
        ['Cadillac', []],
        ['', []],
    ])
        strict_1.default.deepEqual((0, file_words_mjs_1.currenciesNamed)(text), named, `a sign several currencies share was guessed, or a name was missed (${text})`);
});
(0, node_test_1.default)('one reader says how a number is written, and "1.200" stays open', () => {
    for (const [text, dot, comma] of [
        ['1.200', '1.200', '1200'],
        ['1,200', '1200', '1.200'],
        ['1200', '1200', '1200'],
        ['1 200', '1200', '1200'],
        ['3,50 €', null, '3.50'],
        ['+3,50', null, '3.50'],
        ['1,5 kg', null, '1.5'],
        ['1.234,56 EUR', null, '1234.56'],
        ['1,234.50', '1234.50', null],
        ['1.234.567', null, '1234567'],
        ['0.500', '0.500', null],
        ['(1.200)', '-1.200', '-1200'],
        ['500-', '-500', '-500'],
    ])
        strict_1.default.deepEqual((0, file_words_mjs_1.numberReadings)(text), { dot, comma }, `an open number was settled by a guess (${text})`);
    for (const text of ['', 'INV-204', '03.04.2026', 'v2.1', '15%', '1,2,3'])
        strict_1.default.equal((0, file_words_mjs_1.numberReadings)(text), null, text);
});
(0, node_test_1.default)('a style is proved by numbers with one reading, and by none that disagree', () => {
    for (const [values, style] of [
        [['1.200'], null],
        [['1.200', '1,200', '1200'], null],
        [['1.200', '1.25'], 'dot'],
        [['1.200', '3,50 €'], 'comma'],
        [['size 10,5 wide'], 'comma'],
        [['2.1', '1.200', '3,50 €'], null],
        [['v2.1', '03.04.2026'], null],
        [[], null],
    ])
        strict_1.default.equal((0, file_words_mjs_1.numberStyle)(values), style, values.join(' '));
    // A generator is read once.
    strict_1.default.equal((0, file_words_mjs_1.numberStyle)(['2.1', '3,5'].values()), null);
});
(0, node_test_1.default)('hostile text is answered at once', () => {
    const started = performance.now();
    for (const text of ['1.', '1 ', '$', 'us ', ' ', 'usd', '1,5 '])
        for (const long of [text.repeat(16_000), 'x' + text.repeat(16_000)]) {
            (0, file_words_mjs_1.currenciesNamed)(long);
            (0, file_words_mjs_1.numberReadings)(long);
            (0, file_words_mjs_1.numberStyle)([long]);
        }
    strict_1.default.ok(performance.now() - started < 1_000);
});
