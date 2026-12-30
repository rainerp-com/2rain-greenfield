/**
 * PAY-ONLINE-1: the door a service knocks at, over this machine's own address. Whatever is
 * refused is refused alike, too much is not read, and our own trouble says "come again".
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { paymentDoor } from '../../apps/api/src/payment-door.js';
import type { Heard } from '../../packages/postgres-provider/src/payment-listener.js';

test('the door says kept, refused or later, and nothing else', async () => {
  const heard: { address: string; body: string; sign: string | undefined }[] =
    [];
  let next: Heard | Error = 'kept';
  let broke = 0;
  const door = paymentDoor(
    (address, headers, body) => {
      heard.push({
        address,
        body: Buffer.from(body).toString('utf8'),
        sign: headers['x-sign'],
      });
      return next instanceof Error
        ? Promise.reject(next)
        : Promise.resolve(next);
    },
    () => {
      broke += 1;
    },
  );
  await new Promise<void>((ready) => door.listen(0, '127.0.0.1', ready));
  const base = `http://127.0.0.1:${String((door.address() as AddressInfo).port)}`;
  const knock = async (path: string, init: RequestInit) => {
    const answer = await fetch(base + path, init);
    return {
      status: answer.status,
      text: await answer.text(),
      headers: [...answer.headers.keys()].filter((name) => name !== 'date'),
    };
  };
  try {
    const address = randomUUID();
    const post = {
      method: 'POST',
      body: '{"a":1}',
      headers: { 'X-Sign': 's' },
    };
    const kept = await knock(`/in/${address}`, post);
    assert.deepEqual([kept.status, kept.text], [200, 'kept']);
    assert.deepEqual(heard, [{ address, body: '{"a":1}', sign: 's' }]);
    next = 'refused';
    const no = await knock(`/in/${address}`, post);
    assert.deepEqual([no.status, no.text], [400, 'refused']);
    heard.length = 0;
    for (const [path, init] of [
      ['/in/not-an-address', post],
      [`/in/${address}?x=1`, post],
      [`/in/${address}/`, post],
      ['/', post],
      [`/in/${address}`, { method: 'GET' }],
      [`/in/${address}`, { method: 'PUT', body: 'x' }],
    ] as const)
      assert.deepEqual(await knock(path, init), no, path);
    // Too much is not handed on.
    const long = await knock(`/in/${address}`, {
      method: 'POST',
      body: 'x'.repeat(65_537),
    }).catch(() => no);
    assert.deepEqual(long, no);
    assert.deepEqual(heard, []);
    next = 'later';
    assert.equal((await knock(`/in/${address}`, post)).status, 429);
    assert.equal(broke, 0);
    next = new Error('a secret of ours');
    const ours = await knock(`/in/${address}`, post);
    assert.deepEqual([ours.status, ours.text, broke], [429, 'later', 1]);
  } finally {
    await new Promise((done) => door.close(done));
  }
});
