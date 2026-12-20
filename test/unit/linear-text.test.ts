import test from 'node:test';
import assert from 'node:assert/strict';
import {
  withoutEdges,
  withoutTrailing,
} from '../../packages/canonical-model/src/linear-text.js';
import { canonicalDecimalText } from '../../packages/canonical-model/src/line-totals.js';
import { logicalUnitId } from '../../packages/canonical-model/src/logical-field.js';
import {
  GUIDE_TOUR_SCRIPT,
  withGuideTourBanner,
} from '../../apps/web/src/guide-tour.js';

// HARDEN-1: code scanning's slow-on-long-input regular expressions were
// replaced by linear scans. Each replacement gives the old expression's result
// on many inputs and stays fast on a long one.

// A small deterministic generator, so a failure names a reproducible input.
function* inputs(alphabet: readonly string[], count: number, seed = 7) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state;
  };
  yield '';
  for (const character of alphabet) yield character.repeat(5);
  for (let index = 0; index < count; index += 1) {
    const length = next() % 24;
    let text = '';
    for (let at = 0; at < length; at += 1)
      text += alphabet[next() % alphabet.length];
    yield text;
  }
}

const ALPHABET = ['0', '0', '_', '_', 'a', 'Z', '9', '.', ' ', '-', 'é', '😀'];

test('the linear trims give the old regular expressions’ results', () => {
  for (const text of inputs(ALPHABET, 20_000)) {
    assert.equal(withoutTrailing(text, '0'), text.replace(/0+$/u, ''), text);
    assert.equal(
      withoutEdges(text, '_'),
      text.replaceAll(/^_+|_+$/gu, ''),
      text,
    );
  }
});

test('the rewritten callers give the old results', () => {
  const oldUnitId = (namespace: string, unitLabel: string) => {
    const local = unitLabel
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '_')
      .replace(/^_+|_+$/gu, '')
      .slice(0, 40);
    return `${namespace}:capability.unit_${local || 'unit'}`;
  };
  for (const label of inputs([...ALPHABET, 'K', 'g', '/', '²'], 5_000, 11))
    assert.equal(logicalUnitId('ns', label), oldUnitId('ns', label), label);

  const oldDecimal = (coefficient: bigint, scale: number) => {
    const sign = coefficient < 0n ? '-' : '';
    const digits = String(
      coefficient < 0n ? -coefficient : coefficient,
    ).padStart(scale + 1, '0');
    if (!scale) return sign + digits;
    const fraction = digits.slice(-scale).replace(/0+$/u, '');
    const text = digits.slice(0, -scale) + (fraction ? `.${fraction}` : '');
    return text === '0' ? '0' : sign + text;
  };
  for (const digits of inputs(['0', '0', '0', '1', '5', '9'], 5_000, 13))
    for (const scale of [0, 1, 2, 4, 9, 30]) {
      const coefficient =
        BigInt(digits || '0') * (digits.length % 2 ? -1n : 1n);
      assert.equal(
        canonicalDecimalText(coefficient, scale),
        oldDecimal(coefficient, scale),
        digits + '@' + String(scale),
      );
    }

  const oldBanner = (html: string, banner: string) => {
    const open = /<body[^>]*>/u.exec(html);
    if (!open || !html.includes('</body>')) return html;
    const at = open.index + open[0].length;
    const end = html.lastIndexOf('</body>');
    if (end < at) return html;
    return (
      html.slice(0, at) +
      banner +
      html.slice(at, end) +
      `<script>${GUIDE_TOUR_SCRIPT}</script>` +
      html.slice(end)
    );
  };
  for (const html of inputs(
    ['<body', '<body ', '>', '</body>', 'x', '<', 'class="a"', '<bod'],
    20_000,
    17,
  ))
    assert.equal(
      withGuideTourBanner({ html }, '[B]').html,
      oldBanner(html, '[B]'),
      html,
    );
});

test('the linear forms stay fast on long input', () => {
  const long = 200_000;
  const cases = [
    () => withoutTrailing('0'.repeat(long) + '1', '0'),
    () => withoutEdges('a' + '_'.repeat(long) + 'a', '_'),
    () => logicalUnitId('ns', 'a' + '_'.repeat(long) + 'a'),
    () => canonicalDecimalText(10n ** 5000n + 1n, 4000),
    () => withGuideTourBanner({ html: '<body'.repeat(long) + '</body>' }, ''),
  ];
  for (const run of cases) {
    const started = performance.now();
    run();
    assert.ok(
      performance.now() - started < 500,
      'a linear form took ' + String(performance.now() - started) + ' ms',
    );
  }
});
