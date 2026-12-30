"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const linear_text_js_1 = require("../../packages/canonical-model/src/linear-text.js");
const buying_orders_js_1 = require("../../packages/canonical-model/src/buying-orders.js");
const docgen_capability_executor_js_1 = require("../../packages/postgres-provider/src/docgen-capability-executor.js");
const line_words_js_1 = require("../../packages/canonical-model/src/line-words.js");
const taken_billing_words_js_1 = require("../../packages/canonical-model/src/taken-billing-words.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const logical_field_js_1 = require("../../packages/canonical-model/src/logical-field.js");
const guide_tour_js_1 = require("../../apps/web/src/guide-tour.js");
const control_semantics_js_1 = require("../../apps/web/src/control-semantics.js");
const stock_numbers_js_1 = require("../../apps/web/src/stock-numbers.js");
const formula_text_js_1 = require("../../packages/customization/src/formula-text.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
// HARDEN-1: code scanning's slow-on-long-input regular expressions were
// replaced by linear scans. Each replacement gives the old expression's result
// on many inputs and stays fast on a long one.
// A small deterministic generator, so a failure names a reproducible input.
function* inputs(alphabet, count, seed = 7) {
    let state = seed;
    const next = () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state;
    };
    yield '';
    for (const character of alphabet)
        yield character.repeat(5);
    for (let index = 0; index < count; index += 1) {
        const length = next() % 24;
        let text = '';
        for (let at = 0; at < length; at += 1)
            text += alphabet[next() % alphabet.length];
        yield text;
    }
}
const ALPHABET = ['0', '0', '_', '_', 'a', 'Z', '9', '.', ' ', '-', 'é', '😀'];
(0, node_test_1.default)('the linear trims give the old regular expressions’ results', () => {
    for (const text of inputs(ALPHABET, 20_000)) {
        strict_1.default.equal((0, linear_text_js_1.withoutTrailing)(text, '0'), text.replace(/0+$/u, ''), text);
        strict_1.default.equal((0, linear_text_js_1.withoutEdges)(text, '_'), text.replaceAll(/^_+|_+$/gu, ''), text);
    }
});
// CODE-SCAN-CLEAN-1: the same scans now serve the rate-table decimal compare
// and the release verifier's parenthesis trim.
(0, node_test_1.default)('the leading trim and the two-character edge trim give the old results', () => {
    for (const text of inputs([...ALPHABET, '(', '(', ')', ')'], 20_000, 19)) {
        strict_1.default.equal((0, linear_text_js_1.withoutLeading)(text, '0'), text.replace(/^0+/u, ''), text);
        strict_1.default.equal((0, linear_text_js_1.withoutEdges)(text, '(', ')'), text.replaceAll(/^\(+|\)+$/gu, ''), text);
    }
});
(0, node_test_1.default)('the rate-table decimal compare gives the old results', () => {
    const oldDecimal = (value) => {
        const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
        if (!match)
            return undefined;
        const fraction = (match[3] ?? '').replace(/0+$/u, '');
        const units = BigInt(match[2] + fraction);
        return { units: match[1] ? -units : units, scale: fraction.length };
    };
    const oldCompare = (a, b) => {
        const x = oldDecimal(a);
        const y = oldDecimal(b);
        if (!x || !y)
            return undefined;
        const scale = Math.max(x.scale, y.scale);
        const left = x.units * 10n ** BigInt(scale - x.scale);
        const right = y.units * 10n ** BigInt(scale - y.scale);
        return left < right ? -1 : left > right ? 1 : 0;
    };
    const values = [
        ...inputs(['0', '0', '1', '5', '9', '.', '-', ' ', 'e'], 600, 23),
    ];
    for (const a of values)
        for (const b of values.slice(0, 60))
            strict_1.default.equal((0, document_generation_js_1.compareDecimal)(a, b), oldCompare(a, b), a + ' | ' + b);
    strict_1.default.equal((0, document_generation_js_1.compareDecimal)('10.10', '10.1'), 0);
    strict_1.default.equal((0, document_generation_js_1.compareDecimal)('2.500', '2.49'), 1);
});
(0, node_test_1.default)('the rewritten callers give the old results', () => {
    const oldUnitId = (namespace, unitLabel) => {
        const local = unitLabel
            .normalize('NFKD')
            .toLowerCase()
            .replace(/[^a-z0-9]+/gu, '_')
            .replace(/^_+|_+$/gu, '')
            .slice(0, 40);
        return `${namespace}:capability.unit_${local || 'unit'}`;
    };
    for (const label of inputs([...ALPHABET, 'K', 'g', '/', '²'], 5_000, 11))
        strict_1.default.equal((0, logical_field_js_1.logicalUnitId)('ns', label), oldUnitId('ns', label), label);
    const oldDecimal = (coefficient, scale) => {
        const sign = coefficient < 0n ? '-' : '';
        const digits = String(coefficient < 0n ? -coefficient : coefficient).padStart(scale + 1, '0');
        if (!scale)
            return sign + digits;
        const fraction = digits.slice(-scale).replace(/0+$/u, '');
        const text = digits.slice(0, -scale) + (fraction ? `.${fraction}` : '');
        return text === '0' ? '0' : sign + text;
    };
    for (const digits of inputs(['0', '0', '0', '1', '5', '9'], 5_000, 13))
        for (const scale of [0, 1, 2, 4, 9, 30]) {
            const coefficient = BigInt(digits || '0') * (digits.length % 2 ? -1n : 1n);
            strict_1.default.equal((0, line_totals_js_1.canonicalDecimalText)(coefficient, scale), oldDecimal(coefficient, scale), digits + '@' + String(scale));
        }
    const oldBanner = (html, banner) => {
        const open = /<body[^>]*>/u.exec(html);
        if (!open || !html.includes('</body>'))
            return html;
        const at = open.index + open[0].length;
        const end = html.lastIndexOf('</body>');
        if (end < at)
            return html;
        return (html.slice(0, at) +
            banner +
            html.slice(at, end) +
            `<script>${guide_tour_js_1.GUIDE_TOUR_SCRIPT}</script>` +
            html.slice(end));
    };
    for (const html of inputs(['<body', '<body ', '>', '</body>', 'x', '<', 'class="a"', '<bod'], 20_000, 17))
        strict_1.default.equal((0, guide_tour_js_1.withGuideTourBanner)({ html }, '[B]').html, oldBanner(html, '[B]'), html);
});
(0, node_test_1.default)('the linear forms stay fast on long input', () => {
    const long = 200_000;
    const cases = [
        () => (0, linear_text_js_1.withoutTrailing)('0'.repeat(long) + '1', '0'),
        () => (0, linear_text_js_1.withoutEdges)('a' + '_'.repeat(long) + 'a', '_'),
        () => (0, linear_text_js_1.withoutEdges)('(' + ')'.repeat(long) + '(', '(', ')'),
        () => (0, document_generation_js_1.compareDecimal)('1.' + '0'.repeat(long) + '1', '1'),
        () => (0, logical_field_js_1.logicalUnitId)('ns', 'a' + '_'.repeat(long) + 'a'),
        () => (0, line_totals_js_1.canonicalDecimalText)(10n ** 5000n + 1n, 4000),
        () => (0, guide_tour_js_1.withGuideTourBanner)({ html: '<body'.repeat(long) + '</body>' }, ''),
    ];
    for (const run of cases) {
        const started = performance.now();
        run();
        strict_1.default.ok(performance.now() - started < 500, 'a linear form took ' + String(performance.now() - started) + ' ms');
    }
});
// SCAN-CLEAN-1: the same trim now serves exact amounts on the server.
(0, node_test_1.default)('exact amounts keep their value, to the character', () => {
    for (const text of ['-0', '-0.00', '0.00', '10', '100.50', '7', ''])
        strict_1.default.equal((0, linear_text_js_1.withoutTrailing)(text, '0'), text.replace(/0+$/u, ''), text);
    const amount = {
        columns: [
            {
                canonicalFieldId: 'amount',
                fieldContract: { fieldKind: 'moneyFieldType' },
            },
        ],
    };
    for (const [stored, value] of [
        ['-0', '-0'],
        ['-0.00', '0'],
        ['0.00', '0'],
        ['10', '10'],
        ['10.00', '10'],
        ['100.50', '100.5'],
        ['7', '7'],
        ['', ''],
    ])
        strict_1.default.equal((0, docgen_capability_executor_js_1.inputValue)(amount, 'amount', stored), value, stored);
    for (const [given, kept] of [
        ['-0', '0'],
        ['0.00', '0'],
        ['10', '10'],
        ['100.50', '100.5'],
        ['-2.000', '-2'],
    ])
        strict_1.default.equal((0, buying_orders_js_1.exactDecimal)((0, buying_orders_js_1.exactUnits)(given)), kept, given);
});
(0, node_test_1.default)('a long run of zeros is trimmed at once', () => {
    const zeros = '0'.repeat(200_000);
    const started = performance.now();
    strict_1.default.equal((0, linear_text_js_1.withoutTrailing)(`1.${zeros}1`, '0'), `1.${zeros}1`);
    strict_1.default.equal((0, linear_text_js_1.withoutTrailing)(`1.${zeros}`, '0'), '1.');
    strict_1.default.ok(performance.now() - started < 500);
});
(0, node_test_1.default)('BATCH-273: a typed price keeps its value, and a long run of zeros costs nothing', () => {
    for (const [typed, kept] of [
        ['12.500', '12.5'],
        ['5.00', '5'],
        ['100.0', '100'],
        ['-0.00', '0'],
        ['-3.10', '-3.1'],
        ['0.05', '0.05'],
    ])
        strict_1.default.equal((0, module_runtime_interpreter_js_1.enteredDecimal)(typed), kept, typed);
    const started = performance.now();
    const long = `1.${'0'.repeat(200_000)}1`;
    strict_1.default.equal((0, module_runtime_interpreter_js_1.enteredDecimal)(long), long);
    strict_1.default.ok(performance.now() - started < 500);
});
(0, node_test_1.default)('SCAN-CLEAN-2: a long run of zeros costs a sentence nothing', () => {
    for (const [stored, shown] of [
        ['12.500', '12.5'],
        ['5.00', '5'],
        ['10.0', '10'],
        ['100', '100'],
        ['0.000', '0'],
        ['-3.10', '-3.1'],
        ['1.', '1.'],
    ])
        strict_1.default.equal((0, taken_billing_words_js_1.plainDecimal)(stored), shown, stored);
    const long = `1.${'0'.repeat(200_000)}1`;
    const started = performance.now();
    strict_1.default.equal((0, taken_billing_words_js_1.plainDecimal)(long), long);
    strict_1.default.ok(performance.now() - started < 500);
});
(0, node_test_1.default)('SCAN-CLEAN-2: field IDs are found in a long design text at once', () => {
    const field = 'shop.parts:field.note_a';
    const found = (text) => [
        ...(0, line_words_js_1.wordFieldIds)({ formulaRule: [{ text }] }, [field]),
    ];
    // A field a formula reads is not among the words.
    const kept = (text) => !found(text).includes(field);
    strict_1.default.ok(kept(`sum(${field}) + 1`));
    strict_1.default.ok(kept(`9.${field}`));
    strict_1.default.ok(!kept('shop.parts:field.note_b and words'));
    const started = performance.now();
    strict_1.default.ok(kept(`${'a'.repeat(100_000)} ${field}`));
    strict_1.default.ok(performance.now() - started < 500);
});
// SCAN-CLEAN-2, after the review: four older places of the same shape. The
// request cap bounds their text, and 64 KiB already held the server seconds.
function keptAndFast(trim, values) {
    for (const [given, kept] of values)
        strict_1.default.equal(trim(given), kept, given);
    const long = `0.${'0'.repeat(65_000)}1`;
    const started = performance.now();
    strict_1.default.equal(trim(long), long);
    const took = performance.now() - started;
    strict_1.default.ok(took < 500, 'it took ' + String(took) + ' ms');
}
(0, node_test_1.default)('SCAN-CLEAN-2: a typed decimal keeps its value, and zeros cost nothing', () => {
    keptAndFast(control_semantics_js_1.canonicalDecimal, [
        ['12.500', '12.5'],
        [' 007.00 ', '7'],
        ['-0.00', '0'],
        ['+3.10', '3.1'],
        ['.50', '0.5'],
        ['1.', '1'],
        ['100', '100'],
        ['1,5', null],
    ]);
});
(0, node_test_1.default)('SCAN-CLEAN-2: a lot quantity keeps its value, and zeros cost nothing', () => {
    keptAndFast(stock_numbers_js_1.plainDecimal, [
        ['12.500', '12.5'],
        [' 007.00 ', '7'],
        ['0.000', '0'],
        ['100', '100'],
        ['1.', null],
    ]);
});
(0, node_test_1.default)('SCAN-CLEAN-2: a formula number keeps its value, and zeros cost nothing', () => {
    keptAndFast((text) => (0, formula_text_js_1.literal)(text, false), [
        ['12.500', '12.5'],
        ['007.00', '7'],
        ['100', '100'],
    ]);
    strict_1.default.equal((0, formula_text_js_1.literal)('0.00', true), '0');
    strict_1.default.equal((0, formula_text_js_1.literal)('3.10', true), '-3.1');
});
(0, node_test_1.default)('SCAN-CLEAN-2: a posted quantity keeps its value, and zeros cost nothing', () => {
    keptAndFast((text) => (0, inventory_posting_capability_executor_js_1.canonicalDecimal)(text, 'line.quantity'), [
        ['12.500', '12.5'],
        ['5.00', '5'],
        ['100', '100'],
        ['-0.00', '0'],
        ['-3.10', '-3.1'],
    ]);
});
