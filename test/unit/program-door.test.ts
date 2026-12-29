/** DOOR-1: what the front and the answering process decide without a database. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { callTurns, readListAsked } from '../../apps/api/src/program-answer.js';
import {
  refusedCallCounter,
  sourceOf,
} from '../../apps/api/src/program-door.js';
import {
  isRuntimeLogin,
  worksAsRuntimeLogin,
} from '../../packages/postgres-provider/src/runtime-logins.js';
import { programRequestDigest } from '../../packages/runtime/src/program-call.js';

test('a source is one address, or one IPv6 network however it is written', () => {
  assert.equal(sourceOf('::ffff:192.0.2.7'), '192.0.2.7');
  assert.equal(sourceOf('192.0.2.7'), '192.0.2.7');
  for (const written of [
    '2001:db8:1:2:3:4:5:6',
    '2001:db8:1:2::9',
    '2001:0db8:0001:0002:ffff::',
  ])
    assert.equal(sourceOf(written), '2001:db8:1:2');
  assert.equal(sourceOf('::1'), '0:0:0:0');
  assert.equal(sourceOf(undefined), '');
});

test('a source waits after thirty refusals, for the rest of its minute', () => {
  let now = 1_000;
  const counter = refusedCallCounter(() => now);
  for (let time = 0; time < 29; time += 1) counter.refused('a');
  assert.equal(counter.wait('a'), 0);
  counter.refused('a');
  assert.equal(counter.wait('a'), 60);
  assert.equal(counter.wait('b'), 0);
  now += 59_500;
  assert.equal(counter.wait('a'), 1);
  now += 500;
  assert.equal(counter.wait('a'), 0);
});

test('the sources remembered are bounded', () => {
  const counter = refusedCallCounter(() => 0);
  for (let index = 0; index < 10_050; index += 1)
    counter.refused(String(index));
  assert.equal(counter.size, 10_000);
});

test('a call names a list, a record to go on after and a number, and nothing else', () => {
  const read = (value: unknown) =>
    readListAsked(new TextEncoder().encode(JSON.stringify(value)));
  const after = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(read({ list: 'a.b:query.c' }), {
    list: 'a.b:query.c',
    after: null,
    most: 200,
  });
  assert.deepEqual(read({ list: 'a.b:query.c', after, most: 1 }), {
    list: 'a.b:query.c',
    after,
    most: 1,
  });
  for (const wrong of [
    null,
    [],
    {},
    { list: 1 },
    { list: 'A list' },
    { list: 'a', most: 0 },
    { list: 'a', most: 201 },
    { list: 'a', most: 1.5 },
    { list: 'a', most: '1' },
    { list: 'a', after: 'x' },
    { list: 'a', company: after },
    { list: 'a', legalEntityId: after },
  ])
    assert.equal(read(wrong), null, JSON.stringify(wrong));
  assert.equal(readListAsked(Buffer.from('{')), null);
  assert.equal(readListAsked(Buffer.from([0xff, 0xfe])), null);
});

test('a pass is good for one method, one path and these very bytes', () => {
  const of = (method: string, path: string, body: string) =>
    programRequestDigest(method, path, Buffer.from(body)).toString('hex');
  const all = [
    of('POST', '/v1/a/list', '{}'),
    of('GET', '/v1/a/list', '{}'),
    of('POST', '/v1/b/list', '{}'),
    of('POST', '/v1/a/list', '{ }'),
  ];
  assert.equal(new Set(all).size, 4);
  assert.equal(all[0], of('POST', '/v1/a/list', '{}'));
});

test('so many calls at once, the rest in turn, and the overflow is told', async () => {
  const turns = callTurns(2, 1);
  const first = (await turns.take())!;
  const second = (await turns.take())!;
  let third: (() => void) | null | undefined;
  const waiting = turns.take().then((end) => {
    third = end;
  });
  assert.equal(await turns.take(), null);
  assert.equal(third, undefined);
  first();
  first();
  await waiting;
  assert.ok(third);
  second();
  third();
  assert.ok(await turns.take());
  assert.ok(await turns.take());
});

test('two logins and no other work with the rights of the application', () => {
  assert.ok(isRuntimeLogin('north_star_runtime'));
  assert.ok(isRuntimeLogin('north_star_program'));
  for (const other of ['north_star_door', 'postgres', undefined])
    assert.equal(isRuntimeLogin(other), false);
  assert.equal(
    worksAsRuntimeLogin('north_star_runtime', 'north_star_program'),
    false,
  );
  assert.equal(
    worksAsRuntimeLogin('north_star_module_runtime', 'north_star_program'),
    false,
  );
});
