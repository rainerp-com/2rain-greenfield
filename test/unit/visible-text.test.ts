import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../../apps/web/src/html.js';
import {
  bodyRows,
  decodeEntities,
  pageText,
  scriptElements,
  visibleText,
  withoutElement,
  withoutTags,
} from '../helpers/visible-text.js';

// CODE-SCAN-CLEAN-1: the shared reader tests use for served HTML. Tags are
// dropped as the old `/<[^>]+>/gu` dropped them, then references are decoded
// once, so escaped text reads back exactly as it was written.

function* inputs(alphabet: readonly string[], count: number, seed: number) {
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

test('tags are dropped exactly as the old expression dropped them', () => {
  const alphabet = ['<', '>', '<b>', '</td>', 'a', ' ', '"', '&amp;', 'é'];
  for (const html of inputs(alphabet, 20_000, 3))
    assert.equal(withoutTags(html), html.split(/<[^>]+>/u).join(''), html);
});

test('escaped text reads back as written, decoded once', () => {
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
    assert.equal(decodeEntities(escapeHtml(text)), text, text);
    assert.equal(
      visibleText(`<td><span>${escapeHtml(text)}</span></td>`),
      text,
    );
  }
  // Decoding twice would turn these into markup or a quote; once does not.
  assert.equal(decodeEntities('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
  assert.equal(decodeEntities('&amp;#39;'), '&#39;');
  assert.equal(decodeEntities('&amp;quot;'), '&quot;');
  assert.equal(
    decodeEntities('R&#38;D &#x41; &unknown; & x;'),
    'R&D A &unknown; & x;',
  );
  assert.equal(
    decodeEntities('&#0; &#xD800; &#99999999;'),
    '&#0; &#xD800; &#99999999;',
  );
  assert.equal(
    visibleText('<b>Bolts &amp; nuts</b> <i>&lt;M8&gt;</i>'),
    'Bolts & nuts <M8>',
  );
});

test('script elements are found in any case and with a spaced end tag', () => {
  assert.deepEqual(
    scriptElements('<p>no scripts</p><scripted>x</scripted>'),
    [],
  );
  assert.deepEqual(
    scriptElements(
      '<script>a</script><SCRIPT type="m">b</script >c<Script\nsrc="x"></sCrIpT>',
    ),
    [
      { openTag: '<script>', body: 'a' },
      { openTag: '<SCRIPT type="m">', body: 'b' },
      { openTag: '<Script\nsrc="x">', body: '' },
    ],
  );
  // A script with no end tag runs to the end, as a browser reads it.
  assert.deepEqual(scriptElements('<script>x</scriptx>y'), [
    { openTag: '<script>', body: 'x</scriptx>y' },
  ]);
});

test('the readers stay fast on long input', () => {
  const long = 200_000;
  for (const run of [
    () => visibleText('<'.repeat(long) + 'a'),
    () => visibleText('&'.repeat(long) + ';'),
    () => scriptElements('<s'.repeat(long) + '<script>' + 'x'.repeat(long)),
  ]) {
    const started = performance.now();
    run();
    assert.ok(performance.now() - started < 500);
  }
});

// SCAN-CLEAN-2: the whole-page reader and the table-row reader of the page
// helpers.
test('a page reads without its styles and scripts, decoded once', () => {
  assert.equal(
    pageText(
      '<style >p{}</STYLE ><p>A&amp;quot;B</p><SCRIPT type="x">no()</script >' +
        '<stylesheet>kept</stylesheet>\n  <b>&#39;C&#39;</b>',
    ),
    " A&quot;B kept 'C' ",
  );
});

test('a row of cells that never ends is read at once', () => {
  const row = '<tr role="row">';
  assert.deepEqual(
    bodyRows(
      `${row}<th>Head</th></tr>${row}<td>1</td><td>2</td></tr>${row}<td>3</td></tr>`,
    ),
    ['<td>1</td><td>2</td>', '<td>3</td>'],
  );
  const started = performance.now();
  assert.deepEqual(bodyRows(row + '<td</td>'.repeat(100_000)), []);
  assert.ok(performance.now() - started < 500);
});

test('a script goes whole, whatever the case of its tag and the spaces in it', () => {
  for (const script of [
    '<script>one</script>',
    '<SCRIPT src="x">one</SCRIPT >',
    '<script>a < b</script\n>',
  ]) {
    assert.equal(withoutElement(`a${script}b`, 'script'), 'a b');
    assert.equal(withoutElement(`a${script}b`, 'script', ''), 'ab');
  }
  assert.equal(
    withoutElement('<scr<script>one</script>ipt>two', 'script', ''),
    '<script>two',
  );
  assert.equal(withoutElement('<scripted>one', 'script', ''), '<scripted>one');
});
