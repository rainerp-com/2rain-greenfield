import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askingAlone,
  pageBatchedRead,
  pageSetRead,
  pageWait,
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

/** A question that writes down what it is asked, and answers `of <key>`. */
const asking = (log: string[]) => (scope: string, keys: readonly string[]) =>
  pageSetRead(scope, keys, (all) => {
    log.push(`${scope}: ${[...all].sort().join(' ')}`);
    return Promise.resolve(
      new Map(all.filter((k) => k !== 'none').map((k) => [k, `of ${k}`])),
    );
  });

test('CHARGE-SPEED-1: rows read inside rows ask with those of the other rows, and each gets its own keys alone', async () => {
  const log: string[] = [];
  const ask = asking(log);
  const rows = await readPageRows(['a', 'b'], 2, async (record) => {
    const lines = await readPageRows([`${record}1`, `${record}2`], 2, (line) =>
      ask('use', [line, 'none']),
    );
    return [...lines.values()].map((found) => [...found]);
  });
  assert.deepEqual(log, ['use: a1 a2 b1 b2 none']);
  assert.deepEqual(
    [...rows],
    [
      ['a', [[['a1', 'of a1']], [['a2', 'of a2']]]],
      ['b', [[['b1', 'of b1']], [['b2', 'of b2']]]],
    ],
  );
});

test('CHARGE-SPEED-1: a row that has more to ask first catches up, and then all ask together', async () => {
  const log: string[] = [];
  const ask = asking(log);
  await readPageRows(['1', '2', '3'], 3, async (id) => {
    await ask('names', [id]);
    await ask('use', [id]);
    await ask('names', [`${id}b`]);
    if (id === '2') await ask('names', [`${id}c`]);
    await ask('prices', [id]);
  });
  assert.deepEqual(log, [
    'names: 1 2 3',
    'use: 1 2 3',
    'names: 1b 2b 3b',
    'names: 2c',
    'prices: 1 2 3',
  ]);
});

test('CHARGE-SPEED-1: a row that waits for the turn of another holds up no question', async () => {
  const log: string[] = [];
  const ask = asking(log);
  let release!: () => void;
  const turn = new Promise<void>((resolve) => (release = resolve));
  const rows = await readPageRows(['1', '2'], 2, async (id) => {
    if (id === '2') await pageWait(turn);
    const found = await ask('use', [id]);
    if (id === '1') release();
    return found.get(id);
  });
  assert.deepEqual([...rows.values()], ['of 1', 'of 2']);
  assert.deepEqual(log, ['use: 1', 'use: 2']);
});

test('CHARGE-SPEED-1: asking alone, and outside a page, each asks for itself with the same answer', async () => {
  const log: string[] = [];
  const ask = asking(log);
  const read = () =>
    readPageRows(['1', '2'], 2, async (id) => (await ask('use', [id])).get(id));
  const together = await read();
  assert.deepEqual(log, ['use: 1 2']);
  log.length = 0;
  assert.deepEqual(await askingAlone(read), together);
  assert.deepEqual([...log].sort(), ['use: 1', 'use: 2']);
  log.length = 0;
  assert.equal((await ask('use', ['1'])).get('1'), 'of 1');
  assert.deepEqual(log, ['use: 1']);
  assert.equal((await ask('use', [])).size, 0);
  assert.equal(log.length, 1);
});

test('CHARGE-SPEED-1: more than one question takes is asked in parts, and a row that fails is told once all have ended', async () => {
  const log: string[] = [];
  const ask = asking(log);
  const ids = Array.from({ length: 60 }, (_, k) => `r${String(k)}`);
  const rows = await readPageRows(ids, 8, async (id) =>
    (await ask('use', [id])).get(id),
  );
  assert.deepEqual([...rows.keys()].sort(), [...ids].sort());
  assert.deepEqual(
    log.map((one) => one.split(' ').length - 1),
    [50, 10],
  );
  let ended = 0;
  await assert.rejects(
    readPageRows(['1', '2', '3'], 3, async (id) => {
      if (id === '1') throw new Error('one fails');
      await ask('use', [id]);
      ended += 1;
    }),
    /one fails/u,
  );
  assert.equal(ended, 2);
});
