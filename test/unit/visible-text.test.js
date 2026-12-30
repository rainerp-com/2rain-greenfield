"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const html_js_1 = require("../../apps/web/src/html.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
// CODE-SCAN-CLEAN-1: the shared reader tests use for served HTML. Tags are
// dropped as the old `/<[^>]+>/gu` dropped them, then references are decoded
// once, so escaped text reads back exactly as it was written.
function* inputs(alphabet, count, seed) {
    let state = seed;
    const next = () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state;
    };
    yield '';
    for (let index = 0; index < count; index += 1) {
        const length = next() % 20;
        let text = '';
        for (let at = 0; at < length; at += 1)
            text += alphabet[next() % alphabet.length];
        yield text;
    }
}
(0, node_test_1.default)('tags are dropped exactly as the old expression dropped them', () => {
    const alphabet = ['<', '>', '<b>', '</td>', 'a', ' ', '"', '&amp;', 'é'];
    for (const html of inputs(alphabet, 20_000, 3))
        strict_1.default.equal((0, visible_text_js_1.withoutTags)(html), html.split(/<[^>]+>/u).join(''), html);
});
(0, node_test_1.default)('escaped text reads back as written, decoded once', () => {
    const alphabet = [
        '&',
        '<',
        '>',
        '"',
        "'",
        'a',
        ';',
        '#',
        '3',
        '9',
        'amp',
        ' ',
        '😀',
    ];
    for (const text of inputs(alphabet, 20_000, 5)) {
        strict_1.default.equal((0, visible_text_js_1.decodeEntities)((0, html_js_1.escapeHtml)(text)), text, text);
        strict_1.default.equal((0, visible_text_js_1.visibleText)(`<td><span>${(0, html_js_1.escapeHtml)(text)}</span></td>`), text);
    }
    // Decoding twice would turn these into markup or a quote; once does not.
    strict_1.default.equal((0, visible_text_js_1.decodeEntities)('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
    strict_1.default.equal((0, visible_text_js_1.decodeEntities)('&amp;#39;'), '&#39;');
    strict_1.default.equal((0, visible_text_js_1.decodeEntities)('&amp;quot;'), '&quot;');
    strict_1.default.equal((0, visible_text_js_1.decodeEntities)('R&#38;D &#x41; &unknown; & x;'), 'R&D A &unknown; & x;');
    strict_1.default.equal((0, visible_text_js_1.decodeEntities)('&#0; &#xD800; &#99999999;'), '&#0; &#xD800; &#99999999;');
    strict_1.default.equal((0, visible_text_js_1.visibleText)('<b>Bolts &amp; nuts</b> <i>&lt;M8&gt;</i>'), 'Bolts & nuts <M8>');
});
(0, node_test_1.default)('script elements are found in any case and with a spaced end tag', () => {
    strict_1.default.deepEqual((0, visible_text_js_1.scriptElements)('<p>no scripts</p><scripted>x</scripted>'), []);
    strict_1.default.deepEqual((0, visible_text_js_1.scriptElements)('<script>a</script><SCRIPT type="m">b</script >c<Script\nsrc="x"></sCrIpT>'), [
        { openTag: '<script>', body: 'a' },
        { openTag: '<SCRIPT type="m">', body: 'b' },
        { openTag: '<Script\nsrc="x">', body: '' },
    ]);
    // A script with no end tag runs to the end, as a browser reads it.
    strict_1.default.deepEqual((0, visible_text_js_1.scriptElements)('<script>x</scriptx>y'), [
        { openTag: '<script>', body: 'x</scriptx>y' },
    ]);
});
(0, node_test_1.default)('the readers stay fast on long input', () => {
    const long = 200_000;
    for (const run of [
        () => (0, visible_text_js_1.visibleText)('<'.repeat(long) + 'a'),
        () => (0, visible_text_js_1.visibleText)('&'.repeat(long) + ';'),
        () => (0, visible_text_js_1.scriptElements)('<s'.repeat(long) + '<script>' + 'x'.repeat(long)),
    ]) {
        const started = performance.now();
        run();
        strict_1.default.ok(performance.now() - started < 500);
    }
});
// SCAN-CLEAN-2: the whole-page reader and the table-row reader of the page
// helpers.
(0, node_test_1.default)('a page reads without its styles and scripts, decoded once', () => {
    strict_1.default.equal((0, visible_text_js_1.pageText)('<style >p{}</STYLE ><p>A&amp;quot;B</p><SCRIPT type="x">no()</script >' +
        '<stylesheet>kept</stylesheet>\n  <b>&#39;C&#39;</b>'), " A&quot;B kept 'C' ");
});
(0, node_test_1.default)('a row of cells that never ends is read at once', () => {
    const row = '<tr role="row">';
    strict_1.default.deepEqual((0, visible_text_js_1.bodyRows)(`${row}<th>Head</th></tr>${row}<td>1</td><td>2</td></tr>${row}<td>3</td></tr>`), ['<td>1</td><td>2</td>', '<td>3</td>']);
    const started = performance.now();
    strict_1.default.deepEqual((0, visible_text_js_1.bodyRows)(row + '<td</td>'.repeat(100_000)), []);
    strict_1.default.ok(performance.now() - started < 500);
});
