/**
 * OUTSIDE-1, the limits of the public site: who is counted, how often one
 * address may ask, how many questions the database gets at once, and how long a
 * connection may take. The times are those of the test, but where a real
 * connection is slow.
 */
import assert from 'node:assert/strict';
import { createServer, request, type IncomingMessage } from 'node:http';
import type { Server } from 'node:https';
import { connect, type AddressInfo, type Socket } from 'node:net';
import test from 'node:test';

import { clientAddressOf } from '../../apps/api/src/client-address.js';
import {
  readSiteKeys,
  siteAddresses,
} from '../../apps/api/src/site-address.js';
import { siteHandler, type SiteReader } from '../../apps/api/src/site-http.js';
import {
  SITE_LIMITS,
  siteGate,
  sourcesOf,
} from '../../apps/api/src/site-limits.js';
import {
  boundServer,
  serverTimes,
  SITE_CONNECTIONS,
} from '../../apps/api/src/site-server.js';

type Bounds = NonNullable<Parameters<typeof serverTimes>[0]>;
const HOST = 'shop.harbour.test';
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** One question that is answered at once. */
const passes = async (
  gate: ReturnType<typeof siteGate>,
  address: string,
  asked: 'page' | 'picture' = 'page',
) => {
  const leave = await gate.enter(asked, address);
  leave?.();
  return leave !== null;
};

test('an address is counted as itself, and an IPv6 network of 64 bits as one', () => {
  assert.deepEqual(sourcesOf('192.0.2.7'), { own: '192.0.2.7', network: null });
  for (const one of ['2001:db8:1:2::1', '2001:db8:1:2:ffff:0:0:9'])
    assert.deepEqual(sourcesOf(one), {
      own: '2001:db8:1:2/64',
      network: '2001:db8:1/48',
    });
  assert.equal(sourcesOf('2001:db8::1').own, '2001:db8:0:0/64');
  assert.equal(sourcesOf('::1').own, '0:0:0:0/64');
});

test('the address of a visitor is that of the connection, and only our own server in front may say another', () => {
  const asked = (peer: string | undefined, says: Record<string, string>) =>
    clientAddressOf(new Set(['10.0.0.7']))({
      socket: { remoteAddress: peer },
      headers: says,
    } as unknown as IncomingMessage);
  const says = {
    'x-real-ip': '198.51.100.9',
    'x-forwarded-for': '198.51.100.10',
    forwarded: 'for=198.51.100.11',
  };
  assert.equal(asked('192.0.2.7', says), '192.0.2.7');
  assert.equal(asked('::ffff:192.0.2.7', says), '192.0.2.7');
  assert.equal(asked('10.0.0.7', says), '198.51.100.9');
  assert.equal(asked('::ffff:10.0.0.7', says), '198.51.100.9');
  // One that does not say it, or says no address, is not guessed.
  assert.equal(asked('10.0.0.7', {}), null);
  assert.equal(asked('10.0.0.7', { 'x-real-ip': 'somebody' }), null);
  assert.equal(asked(undefined, says), null);
});

test('so many a minute of one address and of one network, pages and pictures apart, and then again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = siteGate();
  const { page, picture } = SITE_LIMITS;
  const through = async (many: number, address: (n: number) => string) => {
    let went = 0;
    for (let n = 0; n < many; n += 1)
      if (await passes(gate, address(n))) went += 1;
    return went;
  };
  assert.equal(
    await through(page.address + 9, () => '192.0.2.7'),
    page.address,
  );
  // Nobody else is held for it, nor are the pictures of the pages they have.
  assert.ok(await passes(gate, '192.0.2.8'));
  assert.ok(await passes(gate, '192.0.2.7', 'picture'));
  // One house, however many addresses it makes for itself.
  assert.equal(
    await through(page.address + 9, (n) => `2001:db8:1:2::${n.toString(16)}`),
    page.address,
  );
  // One network of 48 bits, a house at a time; what one house is refused is not
  // counted against its neighbours.
  assert.equal(
    await through(page.network, (n) => `2001:db8:1:${(n + 9).toString(16)}::1`),
    page.network - page.address,
  );
  assert.ok(await passes(gate, '2001:db8:2:1::1'));
  assert.ok(picture.address > page.address);
  t.mock.timers.tick(SITE_LIMITS.minuteMs);
  for (const address of ['192.0.2.7', '2001:db8:1:2::1'])
    assert.ok(await passes(gate, address), address);
});

test('the database gets so many questions at once, and one address does not fill the queue for all', async () => {
  const gate = siteGate({ ...SITE_LIMITS, waitMs: 100 });
  const { atOnce, open, waiting } = SITE_LIMITS.page;
  const enter = (address: string) => gate.enter('page', address);
  // One address: ten that run or wait, and no eleventh.
  const first = Array.from({ length: open }, () => enter('192.0.2.7'));
  assert.equal(
    await Promise.race([enter('192.0.2.7'), pause(20).then(() => 'waits')]),
    null,
    'an eleventh question of one address took a place in the queue',
  );
  const running = await Promise.all(first.slice(0, atOnce));
  let came = 0;
  const others = Array.from({ length: waiting - (open - atOnce) }, (_, n) =>
    enter(`198.51.100.${String(n)}`).then((leave) => {
      if (leave) came += 1;
      return leave;
    }),
  );
  // The queue is full: whoever comes now takes the last place of the address that
  // has the most there.
  const last = enter('203.0.113.1');
  assert.equal(
    await Promise.race([first.at(-1), pause(20).then(() => 'waits')]),
    null,
  );
  others.push(
    last.then((leave) => {
      if (leave) came += 1;
      return leave;
    }),
  );
  assert.equal(came, 0);
  // Places go to the others, who have nothing else there, and of the first
  // address one waits on behind them, though it came before them.
  for (const leave of running) leave!();
  await pause(1);
  assert.equal(came, atOnce);
  // Nobody waits longer than the time for it, and a place is free after all.
  const rest = await Promise.all(others);
  assert.equal(rest.filter(Boolean).length, atOnce);
  const kept = await Promise.all(first.slice(atOnce));
  assert.equal(kept.filter(Boolean).length, 0);
  for (const leave of rest) leave?.();
  const again = await Promise.all(
    Array.from({ length: atOnce }, (_, n) => enter(`203.0.113.${String(n)}`)),
  );
  assert.ok(again.every(Boolean));
});

test('a rush that lasts leaves the database to the staff: one question at a time once its share is used up', async () => {
  let time = 0;
  const { rushMs, lasting, page } = SITE_LIMITS;
  const gate = siteGate({ ...SITE_LIMITS, waitMs: 20 }, () => time);
  let n = 0;
  const enter = () => gate.enter('page', `198.51.100.${String((n += 1))}`);
  /** How many of six that come together are let in, and give their place back
   * after so long. */
  const six = async (takes: number) => {
    const all = await Promise.all(Array.from({ length: 6 }, enter));
    const places = all.filter((leave) => leave !== null);
    time += takes;
    for (const leave of places) leave();
    return places.length;
  };
  // Six at once are a rush as every page brings one.
  assert.equal(await six(100), page.atOnce);
  assert.equal(await six(rushMs), page.atOnce);
  // Now it is used up, and stays so while they go on.
  for (let round = 0; round < 3; round += 1) {
    const one = (await enter())!;
    time += 50;
    // Nor does another come beside one that runs, though time went by.
    assert.equal(await six(0), 0, String(round));
    one();
  }
  // The other kind has its one as well.
  const picture = await gate.enter('picture', '203.0.113.7');
  assert.ok(picture);
  picture();
  // However long it went on, it comes back with quiet, and as one rush alone.
  time += (4 * rushMs) / lasting;
  assert.equal(await six(rushMs), page.atOnce);
  assert.equal(await six(0), 1);
});

test('beside whoever asks all they may in a rush that lasts, also as a hundred guests of one address, another who asks once in two seconds gets their answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const STEP = 100;
  const MINUTES = 2;
  const ASKED = (MINUTES * SITE_LIMITS.minuteMs) / 2_000;
  const settled = () => new Promise((done) => setImmediate(done));
  /** How many of what the visitor asked were answered, and the most questions
   * that ran at once. */
  const beside = async (
    asked: 'basket' | 'page' | 'picture',
    who: 'address' | 'guests' | 'network',
    takes: number,
    atOnce: boolean,
  ) => {
    let time = 0;
    // Nothing comes back: it is a rush that lasts from the beginning.
    const gate = siteGate(
      { ...SITE_LIMITS, rushMs: 0, lasting: 0 },
      () => time,
    );
    const running = new Set<{ until: number; leave: () => void }>();
    let most = 0;
    let got = 0;
    const ask = (
      address: string,
      ms: number,
      count = 0,
      guest: string | null = null,
    ) =>
      void gate.enter(asked, address, guest).then((leave) => {
        if (!leave) return;
        got += count;
        running.add({ until: time + ms, leave });
        most = Math.max(most, running.size);
      });
    // What is asked of a basket counts for the address as well.
    const aMinute =
      who === 'guests' && asked !== 'basket'
        ? SITE_LIMITS[asked].guests
        : SITE_LIMITS[asked][who === 'guests' ? 'address' : who];
    const each = (aMinute * STEP) / SITE_LIMITS.minuteMs;
    let due = 0;
    let n = 0;
    while (time < MINUTES * SITE_LIMITS.minuteMs) {
      if (!atOnce) due += each;
      else if (time % SITE_LIMITS.minuteMs === 0) due = aMinute;
      for (; due >= 1; due -= 1) {
        n += 1;
        ask(
          who !== 'network'
            ? '192.0.2.7'
            : `2001:db8:1:${(n % 300).toString(16)}::1`,
          takes,
          0,
          who === 'guests' ? `guest ${String(n % 100)}` : null,
        );
      }
      if (time % 2_000 === 0) ask('198.51.100.9', 200, 1);
      await settled();
      time += STEP;
      for (const one of running)
        if (one.until <= time) {
          running.delete(one);
          one.leave();
        }
      t.mock.timers.tick(STEP);
      await settled();
    }
    for (const { leave } of running) leave();
    return { got, most };
  };
  for (const asked of ['page', 'picture', 'basket'] as const)
    for (const who of ['network', 'address', 'guests'] as const)
      for (const takes of [200, 2_000])
        for (const atOnce of [false, true]) {
          const { got, most } = await beside(asked, who, takes, atOnce);
          const what = `${asked}, one ${who}, ${String(takes)} ms${atOnce ? ', all at once' : ''}`;
          t.diagnostic(`${what}: ${String(got)} of ${String(ASKED)}`);
          assert.ok(
            got >= ASKED * 0.9,
            `${what}: only ${String(got)} of ${String(ASKED)} were answered`,
          );
          assert.equal(most, 1, what);
        }
});

test('a guest is counted as themselves, all of one address together within a bound, and in the basket for the address too', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = siteGate();
  const { page, basket } = SITE_LIMITS;
  const through = async (
    many: number,
    guest: (n: number) => string | null,
    asked: 'basket' | 'page' = 'page',
    address = '192.0.2.7',
  ) => {
    let went = 0;
    for (let n = 0; n < many; n += 1) {
      const leave = await gate.enter(asked, address, guest(n));
      leave?.();
      if (leave) went += 1;
    }
    return went;
  };
  // Behind an address that others have used up a guest still looks round.
  assert.equal(await through(page.address + 9, () => null), page.address);
  assert.equal(await through(page.guest + 9, () => 'one'), page.guest);
  // And whoever makes many of them gets no more than all of them may.
  assert.equal(
    await through(page.guests + 9, (n) => `more ${String(n % 90)}`),
    page.guests - page.guest,
  );
  assert.equal(
    await through(basket.guest + 9, () => 'one', 'basket'),
    basket.guest,
  );
  assert.equal(
    await through(basket.address + 9, (n) => `more ${String(n)}`, 'basket'),
    basket.address - basket.guest,
  );
  assert.equal(await through(1, () => null, 'basket', '192.0.2.8'), 1);
});

test('no rush of visitors shuts the basket, and no basket the pages', async () => {
  let time = 0;
  const gate = siteGate(
    { ...SITE_LIMITS, waitMs: 20, rushMs: 0, lasting: 0 },
    () => time,
  );
  const kinds = ['page', 'picture', 'basket'] as const;
  for (const full of kinds) {
    // One runs and every place to wait for it is taken.
    const first = (await gate.enter(full, '192.0.2.1'))!;
    const waiting = Array.from({ length: SITE_LIMITS[full].waiting }, (_, n) =>
      gate.enter(full, `198.51.100.${String(n)}`),
    );
    for (const other of kinds.filter((one) => one !== full)) {
      const leave = await gate.enter(other, '203.0.113.7');
      assert.ok(leave, `${full} shuts ${other}`);
      leave();
    }
    time += 1;
    first();
    for (const one of waiting) (await one)?.();
  }
});

test('an address and a network begin so many guests an hour, and a few cannot use up the day of all', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = siteGate();
  const { address, network, hourMs, day } = SITE_LIMITS.begun;
  const through = (many: number, from: (n: number) => string) =>
    Array.from({ length: many }, (_, n) => gate.begin(from(n))).filter(Boolean)
      .length;
  assert.equal(
    through(address + 9, () => '192.0.2.7'),
    address,
  );
  assert.equal(
    through(network + 9, (n) => `2001:db8:1:${n.toString(16)}::1`),
    network,
  );
  // One that was not made after all is not counted.
  const undo = gate.begin('192.0.2.8')!;
  undo();
  assert.equal(
    through(address + 9, () => '192.0.2.8'),
    address,
  );
  // Half of the day is used up by many: from then on a tenth of its own each.
  const each = (n: number) => `10.0.${String(n >> 8)}.${String(n & 255)}`;
  const before = 2 * address + network;
  assert.equal(through(day / 2 - before, each), day / 2 - before);
  assert.equal(
    through(9, () => '203.0.113.1'),
    address / 10,
  );
  assert.equal(
    through(20, (n) => `2001:db8:2:${n.toString(16)}::1`),
    network / 10,
  );
  assert.equal(
    through(day, (n) => `10.1.${String(n >> 8)}.${String(n & 255)}`),
    day / 2 - address / 10 - network / 10,
  );
  t.mock.timers.tick(hourMs);
  assert.equal(gate.begin('203.0.113.9'), null);
  t.mock.timers.tick(23 * hourMs);
  assert.ok(gate.begin('203.0.113.9'));
});

test('a day of new guests ends once, at its own time, also when its first guest was not made after all', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = siteGate();
  const { hourMs, day } = SITE_LIMITS.begun;
  let come = 0;
  const from = () => {
    come += 1;
    return `10.${String(come >> 16)}.${String((come >> 8) & 255)}.${String(come & 255)}`;
  };
  const through = (many: number) =>
    Array.from({ length: many }, () => gate.begin(from())).filter(Boolean)
      .length;
  // The day begins with one that was not made; five hours later come others.
  gate.begin(from())!();
  t.mock.timers.tick(5 * hourMs);
  assert.equal(through(day + 1), day);
  t.mock.timers.tick(19 * hourMs - 1);
  assert.equal(through(1), 0);
  // It ends at its own time, and the next one begins with its first guest.
  t.mock.timers.tick(1);
  assert.equal(through(day), day);
  // Where a second end of the first day would have stood.
  t.mock.timers.tick(5 * hourMs);
  assert.equal(through(1), 0);
  t.mock.timers.tick(19 * hourMs);
  assert.equal(through(1), 1);
});

test('no more than so many addresses are kept, and none after its minute', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = siteGate({ ...SITE_LIMITS, counted: 2 });
  const over = async (address: string) => {
    for (let n = 0; n < SITE_LIMITS.page.address; n += 1)
      await passes(gate, address);
    return !(await passes(gate, address));
  };
  assert.ok(await over('192.0.2.1'));
  assert.ok(await over('192.0.2.2'));
  // The third is not counted: held by the number at once alone.
  assert.ok(!(await over('192.0.2.3')));
  t.mock.timers.tick(SITE_LIMITS.minuteMs);
  assert.ok(await over('192.0.2.3'));
});

/** The site over HTTP with a reader that counts, bound as `staff site` is. */
async function bound(
  run: (at: {
    port: number;
    calls: () => number;
    most: () => number;
    written: string[];
    stop: () => Promise<void>;
  }) => Promise<void>,
  {
    bounds = SITE_CONNECTIONS as Bounds,
    trusted = [] as string[],
    picture = Buffer.from('small'),
    takes = 0,
  } = {},
) {
  let calls = 0;
  let now = 0;
  let most = 0;
  const written: string[] = [];
  const ask = async <T>(answer: T): Promise<T> => {
    calls += 1;
    most = Math.max(most, (now += 1));
    if (takes) await pause(takes);
    now -= 1;
    return answer;
  };
  const reader: SiteReader = {
    site: () =>
      ask({
        state: 'open',
        language: 'en',
        door: 'door',
        name: 'Harbour Tools',
        look: null,
        first: 'home',
      }),
    page: () => ask({ door: 'door', title: 'Home', parts: [] }),
    records: () => ask(null),
    record: () => ask(null),
    picture: () => ask(picture),
  };
  const servers = new Set(trusted);
  const server = createServer(
    serverTimes(bounds),
    siteHandler({
      host: HOST,
      reader: () => reader,
      addresses,
      gate: siteGate(),
      from: clientAddressOf(servers),
      takenMs: bounds.takenMs,
      failed: (code) => written.push(code),
    }),
  );
  const { stop } = boundServer(server as unknown as Server, servers, bounds);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  let stopped: Promise<void> | undefined;
  const once = () => (stopped ??= stop());
  try {
    await run({
      port: (server.address() as AddressInfo).port,
      calls: () => calls,
      most: () => most,
      written,
      stop: once,
    });
  } finally {
    server.closeAllConnections();
    await once();
  }
}
const addresses = siteAddresses(
  readSiteKeys(`1 ${'ab'.repeat(32)}`, Date.now()),
  HOST,
  Date.now,
);
const PICTURE = `/p/${addresses.write('picture', ['door', 'view', 'one', 'f'])}`;
interface Got {
  readonly status: number;
  readonly headers: Record<string, unknown>;
  readonly body: string;
}
const get = (port: number, path = '/', headers: Record<string, string> = {}) =>
  new Promise<Got>((resolve, reject) => {
    request(
      {
        port,
        host: '127.0.0.1',
        path,
        agent: false,
        headers: { host: HOST, ...headers },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () =>
          resolve({
            status: res.statusCode!,
            headers: { ...res.headers, date: undefined },
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    )
      .on('error', reject)
      .end();
  });

test('whoever asks too often reads one sentence with a time, the same for everything, and the database is not asked', () =>
  bound(async ({ port, calls, written }) => {
    const { address } = SITE_LIMITS.page;
    // A visitor who says to be somebody else each time is still the same one.
    for (let n = 0; n < address; n += 1)
      assert.equal(
        (
          await get(port, '/', {
            'x-real-ip': `198.51.100.${String(n)}`,
            'x-forwarded-for': `198.51.100.${String(n)}`,
          })
        ).status,
        200,
      );
    const asked = calls();
    const over = await get(port, '/', { 'x-real-ip': '203.0.113.9' });
    assert.deepEqual([over.status, over.headers['retry-after']], [429, '60']);
    assert.match(over.body, /<h1>Too many at once\. Try again in a minute\.</u);
    assert.doesNotMatch(over.body, /Harbour/u);
    // Neither whose site it is nor whether something is there makes a difference.
    for (const [path, headers] of [
      ['/nobody-has-this', {}],
      ['/r/1.wrong', {}],
      ['/', { host: 'shop.nobody.test' }],
    ] as const)
      assert.deepEqual(await get(port, path, headers), over, path);
    assert.equal(calls(), asked);
    // Nothing of it is written down.
    assert.deepEqual(written, []);
  }));

test('behind our own server each visitor is counted, by what that server says', () =>
  bound(
    async ({ port, written }) => {
      const as = (address: string) => get(port, '/', { 'x-real-ip': address });
      for (let n = 0; n < SITE_LIMITS.page.address; n += 1)
        await as('198.51.100.9');
      assert.equal((await as('198.51.100.9')).status, 429);
      assert.equal((await as('198.51.100.10')).status, 200);
      // One that does not say who asks is told to whoever runs it.
      assert.equal((await get(port)).status, 503);
      assert.deepEqual(written, ['ADDRESS']);
    },
    { trusted: ['127.0.0.1'] },
  ));

test('ten thousand calls bring the database no more questions at once than a few, and those of one address no more than its number', async () => {
  const { page } = SITE_LIMITS;
  let at = 0;
  const sent = async (port: number, many: number, by: () => string) => {
    const seen = new Map<number, number>();
    await Promise.all(
      Array.from({ length: 40 }, async () => {
        while (at < many) {
          at += 1;
          const { status } = await get(port, '/', { 'x-real-ip': by() });
          seen.set(status, (seen.get(status) ?? 0) + 1);
        }
      }),
    );
    return seen;
  };
  await bound(
    async ({ port, calls, most }) => {
      const seen = await sent(port, 10_000, () => '198.51.100.9');
      assert.equal(seen.get(200), page.address);
      // A page asks twice here: for the site, and for itself.
      assert.equal(calls(), page.address * 2);
      assert.ok(most() <= page.atOnce, `${String(most())} questions at once`);
      // From many addresses as well.
      at = 0;
      let n = 0;
      await sent(port, 400, () => `203.0.113.${String((n += 1) % 250)}`);
      assert.equal(most(), page.atOnce);
    },
    { trusted: ['127.0.0.1'], takes: 2 },
  );
});

const opened = (port: number) =>
  new Promise<Socket>((resolve) => {
    const socket = connect(port, '127.0.0.1', () => resolve(socket));
    socket.on('error', () => undefined);
  });
const ended = (socket: Socket, within: number) =>
  Promise.race([
    new Promise<true>((done) =>
      socket.closed ? done(true) : socket.once('close', () => done(true)),
    ),
    pause(within).then(() => false as const),
  ]);

test('one address holds so many connections, all together hold so many, and our own server is no visitor', async () => {
  const bounds = { ...SITE_CONNECTIONS, address: 3, all: 5 };
  for (const [trusted, holds] of [
    [[], 3],
    [['127.0.0.1'], 5],
  ] as const)
    await bound(
      async ({ port }) => {
        const all = [];
        for (let n = 0; n < 8; n += 1) all.push(await opened(port));
        await pause(100);
        assert.equal(all.filter(({ closed }) => !closed).length, holds);
        // One that goes makes room for another.
        all[0]!.destroy();
        await pause(50);
        const next = await opened(port);
        assert.equal(await ended(next, 100), false);
        for (const one of [...all, next]) one.destroy();
      },
      { bounds, trusted: [...trusted] },
    );
});

test('a connection that says nothing, or says it slowly, ends, and so does an answer that nobody takes', () =>
  bound(
    async ({ port }) => {
      const silent = await opened(port);
      const slow = await opened(port);
      slow.write('GET / HTTP/1.1\r\nhost: ');
      const drip = setInterval(() => slow.write('x'), 100);
      const reader = await opened(port);
      reader.pause();
      reader.write(`GET ${PICTURE} HTTP/1.1\r\nhost: ${HOST}\r\n\r\n`);
      try {
        // A node that is told nothing closes; a reader that is paused learns of
        // the end only when it reads.
        for (const one of [silent, slow]) one.resume();
        assert.ok(await ended(silent, 5_000), 'silent');
        assert.ok(await ended(slow, 5_000), 'slow');
        // Its time is over for certain: read before, it would get all of it.
        await pause(1_500);
        let took = 0;
        reader.on('data', (chunk: Buffer) => (took += chunk.length));
        reader.resume();
        assert.ok(await ended(reader, 5_000), 'reader');
        assert.ok(took < 30_000_000, 'the whole answer was still sent');
      } finally {
        clearInterval(drip);
        for (const one of [silent, slow, reader]) one.destroy();
      }
      assert.equal((await get(port)).status, 200);
    },
    {
      bounds: { ...SITE_CONNECTIONS, arriveMs: 500, takenMs: 500 },
      picture: Buffer.alloc(30_000_000),
    },
  ));

test('a stop waits for what is being answered, and no longer than its time', async () => {
  const bounds = { ...SITE_CONNECTIONS, stopMs: 400 };
  // What is nearly done is done.
  await bound(
    async ({ port, stop }) => {
      const asked = get(port);
      await pause(60);
      const from = performance.now();
      await stop();
      assert.equal((await asked).status, 200);
      assert.ok(performance.now() - from < bounds.stopMs);
    },
    { bounds, takes: 60 },
  );
  // Whoever does not read on holds nobody.
  await bound(
    async ({ port, stop }) => {
      const reader = await opened(port);
      reader.pause();
      reader.write(`GET ${PICTURE} HTTP/1.1\r\nhost: ${HOST}\r\n\r\n`);
      await pause(100);
      const from = performance.now();
      await stop();
      const took = performance.now() - from;
      assert.ok(took >= bounds.stopMs - 50 && took < 3_000, String(took));
      reader.destroy();
    },
    { bounds, picture: Buffer.alloc(30_000_000) },
  );
});
