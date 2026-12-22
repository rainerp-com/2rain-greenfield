/**
 * CI-SPEED-1: the key of a prepared template database
 * (test/helpers/prepared-template.ts). A changed migration or a different
 * compiled application must never reuse a template made from the old bytes.
 * The PostgreSQL half (isolation, fresh install, a tampered template refused)
 * is test/postgres/prepared-world-template.test.ts.
 */
import assert from 'node:assert/strict';
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  migrationsDigest,
  plainJsonDigest,
  preparedTemplateKey,
} from '../helpers/prepared-template.js';

test('a changed migration gives a different template key', () => {
  const copy = mkdtempSync(join(tmpdir(), 'prepared-template-'));
  try {
    cpSync('db/migrations', copy, { recursive: true });
    const before = migrationsDigest(copy);
    assert.equal(before, migrationsDigest('db/migrations'));
    const last = readdirSync(copy).sort().at(-1)!;
    appendFileSync(join(copy, last), '\n-- one changed byte\n');
    const after = migrationsDigest(copy);
    assert.notEqual(after, before, 'a changed migration kept its digest');
    const application = plainJsonDigest({ release: 1 })!;
    assert.notEqual(
      preparedTemplateKey(application, after),
      preparedTemplateKey(application, before),
      'a changed migration reused the template key',
    );
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a different compiled application, even in key order only, gives a different key', () => {
  const migrations = migrationsDigest('db/migrations');
  const key = (value: unknown) =>
    preparedTemplateKey(plainJsonDigest(value)!, migrations);
  assert.equal(key({ a: 1, b: [2, 'x'] }), key({ a: 1, b: [2, 'x'] }));
  const shared = 'two different applications shared a template key';
  assert.notEqual(key({ a: 1, b: 2 }), key({ b: 2, a: 1 }), shared);
  assert.notEqual(key({ a: '1' }), key({ a: 1 }), shared);
  assert.notEqual(key([1, [2]]), key([[1], 2]), shared);
});

test('a value that is not plain JSON is never keyed, so its world opens the real way', () => {
  for (const value of [
    new Map([['a', 1]]),
    { a: new Uint8Array([1]) },
    { a: undefined },
    [Number.NaN],
    { a: () => 1 },
    // A hole in an array.
    new Array<number>(2),
  ])
    assert.equal(plainJsonDigest(value), undefined);
});
