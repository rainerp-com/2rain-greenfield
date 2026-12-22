/**
 * COMPILE-PERF-3: the speed-ups below the compile path give the old answer
 * for every input, refusals included.
 *
 * - `parseStrictJson` parses by character codes first and falls back to the
 *   strict parser at anything irregular: the same values (null-prototype
 *   objects, key order, strings, numbers) and the same refusal text.
 * - `assertUnicodeScalarString` asks `isWellFormed` first: the same verdict.
 * - `copyPlainData` is `structuredClone` for plain data: the same values, the
 *   same shared and cyclic references, the clone's own answer otherwise.
 * - `canonicalize` never lets `JSON.stringify` call an own `toJSON` that the
 *   copy it stands for did not carry (review of COMPILE-PERF-2, item 1).
 */
import assert from 'node:assert/strict';
import { serialize } from 'node:v8';
import test from 'node:test';

import {
  assertUnicodeScalarString,
  canonicalize,
  copyPlainData,
} from '../../../packages/canonical-model/src/canonicalize.js';
import {
  parseStrictJson,
  parseStrictJsonWithoutFastPath,
} from '../../../packages/canonical-model/src/strict-json.js';

/**
 * Same value, same key order, same prototypes, all the way down, and the same
 * sharing: an object met again on the left is met again at the same place on
 * the right.
 */
function sameShape(
  left: unknown,
  right: unknown,
  path = '$',
  pairs = new Map<object, unknown>(),
): void {
  assert.equal(typeof left, typeof right, path);
  if (left === null || typeof left !== 'object') {
    assert.ok(Object.is(left, right), `${path}: ${String(left)}`);
    return;
  }
  assert.ok(right !== null && typeof right === 'object', path);
  if (pairs.has(left)) {
    assert.equal(pairs.get(left), right, `${path}: sharing`);
    return;
  }
  pairs.set(left, right);
  assert.equal(Array.isArray(left), Array.isArray(right), path);
  assert.equal(
    Object.getPrototypeOf(left),
    Object.getPrototypeOf(right),
    `${path}: prototype`,
  );
  const keys = Reflect.ownKeys(left);
  assert.equal(
    keys.map(String).join('\u0000'),
    Reflect.ownKeys(right).map(String).join('\u0000'),
    `${path}: keys`,
  );
  for (const key of keys)
    sameShape(
      (left as Record<PropertyKey, unknown>)[key],
      (right as Record<PropertyKey, unknown>)[key],
      `${path}.${String(key)}`,
      pairs,
    );
}

function outcome(run: () => unknown): { value?: unknown; error?: string } {
  try {
    return { value: run() };
  } catch (error) {
    // The refusal as a caller sees it: its name, message and diagnostics
    // (every own field), not the stack.
    const own = (value: unknown): unknown =>
      value !== null && typeof value === 'object'
        ? Object.fromEntries(
            Object.getOwnPropertyNames(value)
              .filter((key) => key !== 'stack')
              .map((key) => [
                key,
                own((value as Record<string, unknown>)[key]),
              ]),
          )
        : value;
    return { error: JSON.stringify(own(error)) };
  }
}

function assertSameParse(text: string): void {
  const fast = outcome(() => parseStrictJson(text).value);
  const strict = outcome(() => parseStrictJsonWithoutFastPath(text).value);
  assert.equal(fast.error, strict.error, text);
  if (!strict.error) sameShape(fast.value, strict.value, text);
  // Bytes decode first (a leading BOM is consumed by the decoder, as before).
  const bytes = new TextEncoder().encode(text);
  const fromBytes = outcome(() => parseStrictJson(bytes).value);
  const strictBytes = outcome(
    () => parseStrictJsonWithoutFastPath(bytes).value,
  );
  assert.equal(fromBytes.error, strictBytes.error, text);
  if (!strictBytes.error) sameShape(fromBytes.value, strictBytes.value, text);
}

test('COMPILE-PERF-3: the fast strict-JSON parse gives the strict parser’s value or refusal for every input', () => {
  const inputs = [
    '{}',
    '[]',
    ' { "b" : 1 , "a" : [ true , false , null , -0 , 0.5 , 1e3 , -12E-2 ] } ',
    '{"__proto__":{"x":1},"10":2,"9":3,"b":{"a":"é😀"}}',
    '"plain"',
    '"esc\\n\\u00e9\\"\\\\"',
    '"\\ud800"',
    '"\\ud83d\\ude00"',
    '{"a":1,"a":2}',
    '{"a":{"b":1,"b":2}}',
    '{"a":1,}',
    '[1,]',
    '[1 2]',
    '{"a" 1}',
    '{a:1}',
    '01',
    '-',
    '1.',
    '.5',
    '1e',
    '1e400',
    'tru',
    'nul',
    'true false',
    '"unterminated',
    '"tab\there"',
    '"bad \\x escape"',
    '\ufeff{}',
    '',
    '   ',
    '[[[[[]]]]]',
    '{"a":[{"b":[{"c":"d"}]}]}',
  ];
  for (const text of inputs) assertSameParse(text);
  // A deterministic differential over generated documents and one-character
  // corruptions of them.
  let seed = 11;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed;
  };
  const atoms = [
    '0',
    '-7',
    '3.25',
    '1e2',
    'true',
    'false',
    'null',
    '"x"',
    '"a\\"b"',
    '"é"',
  ];
  const make = (depth: number): string => {
    const pick = next() % (depth > 3 ? 3 : 5);
    if (pick < 3) return atoms[next() % atoms.length]!;
    if (pick === 3)
      return `[${Array.from({ length: next() % 4 }, () => make(depth + 1)).join(',')}]`;
    const keys = ['a', 'b', 'a', 'kind', '1', '__proto__'];
    return `{${Array.from({ length: next() % 4 }, () => `"${keys[next() % keys.length]!}":${make(depth + 1)}`).join(', ')}}`;
  };
  const noise = ['', ' ', ',', ':', '"', '\\', '{', '}', '[', ']', '-', 'e'];
  for (let round = 0; round < 3000; round += 1) {
    const text = make(0);
    assertSameParse(text);
    const at = next() % (text.length + 1);
    assertSameParse(
      text.slice(0, at) + noise[next() % noise.length]! + text.slice(at + 1),
    );
  }
});

test('COMPILE-PERF-3: the well-formed pre-check gives the scalar-string check’s verdict', () => {
  const loop = (value: string): boolean => {
    for (let index = 0; index < value.length; index += 1) {
      const unit = value.charCodeAt(index);
      if (unit >= 0xd800 && unit <= 0xdbff) {
        const following = value.charCodeAt(index + 1);
        if (!(following >= 0xdc00 && following <= 0xdfff)) return false;
        index += 1;
      } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
    }
    return true;
  };
  const units = [
    0x41, 0xe9, 0xd83d, 0xde00, 0xd800, 0xdfff, 0x20, 0xdbff, 0xdc00,
  ];
  let seed = 5;
  for (let round = 0; round < 5000; round += 1) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    const value = String.fromCharCode(
      ...Array.from(
        { length: seed % 6 },
        (_, index) => units[(seed >> (index * 3)) % units.length]!,
      ),
    );
    const accepted = outcome(() => assertUnicodeScalarString(value, '$.x'));
    assert.equal(
      accepted.error === undefined,
      loop(value),
      JSON.stringify(value),
    );
    if (accepted.error)
      assert.match(accepted.error, /CANON_UNICODE_LONE_SURROGATE/u);
  }
});

test('COMPILE-PERF-3: the plain-data copy is the structured clone, shared and cyclic references included', () => {
  const shared = { b: 1, a: [1, 2] };
  const cyclic: Record<string, unknown> = {
    list: [shared, shared, undefined, -0, 'é'],
    nested: { shared },
    '2': 'index key',
    nothing: undefined,
  };
  cyclic.self = cyclic;
  (cyclic.list as unknown[]).push(cyclic.list);
  const bare = Object.assign(Object.create(null) as object, {
    z: 1,
    a: { y: 2 },
  });
  // Shared without a cycle first, then a cycle.
  for (const value of [
    { left: shared, right: [shared, { again: shared }] },
    [[shared], shared],
    cyclic,
    bare,
    [],
    {},
    'text',
    7,
    null,
    undefined,
  ]) {
    const copied = copyPlainData(value);
    const cloned = structuredClone(value);
    assert.equal(
      Buffer.compare(serialize(copied), serialize(cloned)),
      0,
      'the copy serializes as the clone does',
    );
    sameShape(copied, cloned);
    if (value !== null && typeof value === 'object')
      assert.notEqual(copied, value);
  }
  const copied = copyPlainData(cyclic);
  assert.equal(copied.self, copied);
  const list = copied.list as unknown[];
  assert.equal(list[0], list[1]);
  assert.equal(list[0], (copied.nested as { shared: unknown }).shared);
  assert.equal(list[5], list);
  assert.notEqual(list[0], shared);
  // What the clone answers for other values, the copy answers too.
  const date = new Date(0);
  assert.deepEqual(copyPlainData({ when: date }), { when: date });
  assert.ok((copyPlainData({ when: date }).when as unknown) instanceof Date);
  const holes = [1, , 3]; // eslint-disable-line no-sparse-arrays
  assert.equal(1 in copyPlainData(holes), false);
  const extra = Object.assign([1], { label: 'x' });
  assert.equal(
    (copyPlainData(extra) as unknown as { label: string }).label,
    'x',
  );
  const proto = JSON.parse('{"__proto__":{"a":1}}') as Record<string, unknown>;
  assert.ok(Object.hasOwn(copyPlainData(proto), '__proto__'));
  assert.throws(() => copyPlainData({ f: () => 1 }), {
    name: 'DataCloneError',
  });
  assert.throws(() => copyPlainData({ s: Symbol('s') }), {
    name: 'DataCloneError',
  });
});

test('COMPILE-PERF-3: an own toJSON never prints in place of the value (review item 1)', () => {
  const list = [1, { b: 2, a: 1 }] as unknown[] & { toJSON?: () => string };
  list.toJSON = () => 'x';
  // The builder prints the entries; the (enumerable) function is not data.
  assert.equal(canonicalize(list), '[1,{"a":1,"b":2}]');
  const hidden = { a: 1, b: [2] };
  Object.defineProperty(hidden, 'toJSON', {
    value: () => 'x',
    enumerable: false,
  });
  assert.equal(canonicalize(hidden), '{"a":1,"b":[2]}');
  assert.equal(canonicalize({ outer: hidden }), '{"outer":{"a":1,"b":[2]}}');
  assert.throws(
    () => canonicalize({ toJSON: () => 'x' }),
    /CANON_VALUE_UNSUPPORTED/u,
  );
});
