import assert from 'node:assert/strict';
import test from 'node:test';

import {
  pageBatchedRead,
  readPageRows,
} from '../../packages/postgres-provider/src/charge-page.js';

test('CHARGE-FAST-1: between two rows of a page that asked together, other requests are served', async () => {
  const order: string[] = [];
  let open = true;
  const others = () => {
    order.push('other');
    if (open) setImmediate(others);
  };
  setImmediate(others);
  const ids = ['1', '2', '3', '4', '5'];
  let asked = 0;
  const rows = await readPageRows(ids, 2, async (id) => {
    const answer = await pageBatchedRead(
      'use',
      id,
      async (keys) => {
        asked += 1;
        return new Map(keys.map((key) => [key, `use of ${key}`]));
      },
      () => Promise.reject(new Error('a page asks together')),
    );
    order.push(id);
    return answer;
  });
  open = false;
  assert.equal(asked, 1);
  assert.deepEqual(
    [...rows],
    ids.map((id) => [id, `use of ${id}`]),
  );
  for (const [k, id] of ids.slice(1).entries())
    assert.ok(
      order.slice(order.indexOf(ids[k]!), order.indexOf(id)).includes('other'),
      `row ${id} held up the other requests: ${order.join(' ')}`,
    );
});
