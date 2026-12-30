/**
 * OUTSIDE-1, a guest of the public site: the key in the browser, whom a key
 * counts as, and what a press says when nobody can tell whether it was done.
 * Hosts and words are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import {
  readSiteKeys,
  siteAddresses,
} from '../../apps/api/src/site-address.js';
import {
  guestCookie,
  guestKeyOf,
  knownGuests,
  newGuestKey,
  unsureOf,
  type GuestSaid,
  type SiteGuests,
} from '../../apps/api/src/site-guest.js';
import { siteHandler, type SiteReader } from '../../apps/api/src/site-http.js';
import { SITE_LIMITS, siteGate } from '../../apps/api/src/site-limits.js';

const HOST = 'shop.harbour.test';
const VIEW = 'shop.north:view.zibbets';
const RECORD = randomUUID();
const addresses = siteAddresses(
  readSiteKeys(`1 ${'ab'.repeat(32)}`, Date.now()),
  HOST,
  Date.now,
);
const what = addresses.write('basket', [VIEW, RECORD]);
const site = {
  state: 'open' as const,
  language: 'en',
  door: 'door',
  name: 'Harbour Tools',
  look: null,
  first: 'home',
  baskets: [VIEW],
};
const cookieOf = (key: Buffer) => guestCookie(key).split(';')[0]!;

interface Got {
  readonly status: number;
  readonly cookie: string | undefined;
  readonly body: string;
}
async function asking(
  answers: Partial<SiteGuests>,
  run: (
    ask: (path: string, cookie?: string, form?: string) => Promise<Got>,
    calls: string[],
    failures: string[],
  ) => Promise<void>,
) {
  const calls: string[] = [];
  const failures: string[] = [];
  const told = (name: string) => () => {
    calls.push(name);
  };
  const kept = (): Promise<GuestSaid> => Promise.resolve('kept');
  const guests: SiteGuests = {
    begin: kept,
    keep: kept,
    kept: (key) =>
      Promise.resolve({
        ...site,
        guest: key !== null,
        again: false,
        days: 30,
        lines: [],
      }),
    empty: () => Promise.resolve(),
    ...answers,
  };
  const server = createServer(
    siteHandler({
      host: HOST,
      reader: () =>
        ({
          site: () => (told('site')(), Promise.resolve(site)),
          page: () =>
            Promise.resolve({ door: 'door', title: 'Home', parts: [] }),
        }) as unknown as SiteReader,
      guests: () => ({
        begin: (...given) => (told('begin')(), guests.begin(...given)),
        keep: (...given) => (told('keep')(), guests.keep(...given)),
        kept: (...given) => (told('kept')(), guests.kept(...given)),
        empty: (...given) => (told('empty')(), guests.empty(...given)),
      }),
      addresses,
      gate: siteGate(),
      from: () => '192.0.2.7',
      takenMs: 5_000,
      failed: (code) => failures.push(code),
    }),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  try {
    await run(
      (path, cookie, form) =>
        new Promise((resolve, reject) => {
          request(
            {
              port,
              host: '127.0.0.1',
              path,
              method: form === undefined ? 'GET' : 'POST',
              headers: {
                host: HOST,
                ...(cookie && { cookie }),
                ...(form !== undefined && {
                  origin: `https://${HOST}`,
                  'content-type': 'application/x-www-form-urlencoded',
                }),
              },
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () =>
                resolve({
                  status: res.statusCode!,
                  cookie: res.headers['set-cookie']?.[0],
                  body: Buffer.concat(chunks).toString('utf8'),
                }),
              );
            },
          )
            .on('error', reject)
            .end(form);
        }),
      calls,
      failures,
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
const press = (more: Record<string, string> = {}) =>
  new URLSearchParams({ what, ...more }).toString();
const failing = (code: string, sent: boolean) => () =>
  Promise.reject(Object.assign(new Error('a value'), { code, sent }));

test('a key has one spelling, and two of them or anything else is none', () => {
  const read = (cookie?: string) =>
    guestKeyOf({ headers: { cookie } } as unknown as IncomingMessage);
  const key = newGuestKey();
  assert.equal(key.length, 32);
  const one = cookieOf(key);
  assert.deepEqual(read(`other=1; ${one}`), key);
  for (const none of [
    undefined,
    '',
    `${one}; ${one}`,
    `${one}x`,
    one.slice(0, -1),
    one.replace('__Host-', ''),
  ])
    assert.equal(read(none), null, none);
  // The last letter holds two bits that say nothing.
  const letters =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const last = letters.indexOf(one.at(-1)!);
  assert.equal(read(one.slice(0, -1) + letters[last + 1]), null);
});

test('only a key that the database knows counts as somebody, and so many of them', () => {
  const known = knownGuests(2);
  const [a, b, c] = [newGuestKey(), newGuestKey(), newGuestKey()];
  assert.equal(known.of(a), null);
  for (const one of [a, b, a, c]) known.add(one);
  assert.ok(known.of(a) && known.of(c));
  assert.equal(known.of(b), null);
  assert.ok(!known.of(a)!.includes(a.toString('base64url')));
  known.forget(a);
  assert.equal(known.of(a), null);
});

test('whoever makes up keys is counted by the address, and a guest is not shut out by their neighbours', () =>
  asking({}, async (ask) => {
    const key = cookieOf(newGuestKey());
    assert.equal((await ask('/b/', key)).status, 200);
    let went = 0;
    for (let n = 0; n < SITE_LIMITS.page.address + 9; n += 1)
      if ((await ask('/', cookieOf(newGuestKey()))).status === 200) went += 1;
    assert.equal(went, SITE_LIMITS.page.address);
    assert.equal((await ask('/', key)).status, 200);
  }));

test('a press that failed says that nothing was kept, one that nobody can tell of says so, and both hold on to what matters', async () => {
  // Refused by the database, or never sent: nothing was done.
  for (const [code, sent] of [
    ['55P03', true],
    ['57014', true],
    ['ECONNREFUSED', false],
    ['LATE', false],
  ] as const) {
    assert.equal(unsureOf({ code, sent }), false, code);
    await asking(
      { begin: failing(code, sent), keep: failing(code, sent) },
      async (ask, calls, failures) => {
        const first = await ask('/b/keep', undefined, press());
        assert.equal(first.status, 503);
        assert.match(first.body, /Nothing was kept or changed\./u);
        assert.ok(first.body.includes(`name="what" value="${what}"`));
        assert.equal(first.cookie, undefined);
        const later = await ask(
          '/b/keep',
          cookieOf(newGuestKey()),
          press({ many: '7' }),
        );
        assert.match(later.body, /name="many" value="7"/u);
        assert.deepEqual(calls, ['begin', 'keep']);
        assert.deepEqual(failures, [code, code]);
      },
    );
  }
  // The answer was lost: it may stand there, so its key goes to the browser.
  for (const code of ['ECONNRESET', 'EPIPE'])
    await asking({ begin: failing(code, true) }, async (ask) => {
      const lost = await ask('/b/keep', undefined, press());
      assert.match(lost.body, /We cannot tell whether that was done\./u);
      assert.match(lost.cookie ?? '', /^__Host-basket=[\w-]{43};/u);
    });
});

test('to be forgotten, and the answer was lost: nobody can tell, and the same press stands there again', async () => {
  const cookie = cookieOf(newGuestKey());
  for (const code of ['ECONNRESET', 'EPIPE'])
    await asking({ empty: failing(code, true) }, async (ask, _, failures) => {
      const lost = await ask('/b/forget', cookie, '');
      assert.equal(lost.status, 503);
      assert.match(lost.body, /We cannot tell whether that was done\./u);
      assert.doesNotMatch(lost.body, /Nothing was kept or changed/u);
      assert.match(lost.body, /<form method="post" action="\/b\/forget">/u);
      assert.match(lost.body, /href="\/b\/"/u);
      // The browser keeps its key, or the press could do nothing.
      assert.equal(lost.cookie, undefined);
      assert.deepEqual(failures, [code]);
    });
  // Refused by the database, or never sent: nothing was done.
  for (const [code, sent] of [
    ['55P03', true],
    ['ECONNREFUSED', false],
  ] as const)
    await asking({ empty: failing(code, sent) }, async (ask) => {
      const { status, body } = await ask('/b/forget', cookie, '');
      assert.equal(status, 503);
      assert.match(body, /Nothing was kept or changed\./u);
      assert.doesNotMatch(body, /We cannot tell/u);
    });
});

test('a basket that cannot be read can be emptied from its page', async () => {
  const cookie = cookieOf(newGuestKey());
  for (const kept of [
    failing('57014', true),
    () => Promise.resolve({ state: 'shortly' as const, language: 'en' }),
  ])
    await asking({ kept }, async (ask, calls) => {
      const unread = await ask('/b/', cookie);
      assert.equal(unread.status, 503);
      assert.match(unread.body, /Back shortly\./u);
      assert.match(
        unread.body,
        /<form method="post" action="\/b\/forget"><button[^>]*>Empty and forget me</u,
      );
      const gone = await ask('/b/forget', cookie, '');
      assert.equal(gone.status, 200);
      assert.match(gone.body, /we have forgotten it/u);
      assert.match(gone.cookie ?? '', /Max-Age=0$/u);
      assert.deepEqual(calls, ['kept', 'empty']);
      // Without a key there is nothing to empty.
      assert.doesNotMatch((await ask('/b/')).body, /<form/u);
    });
});

test('too many presses say that nothing was kept, and the thirty-first of a guest is not asked of the database', () =>
  asking({}, async (ask, calls) => {
    const key = cookieOf(newGuestKey());
    await ask('/b/', key);
    const { guest } = SITE_LIMITS.basket;
    for (let n = 0; n < guest; n += 1) await ask('/b/keep', key, press());
    const over = await ask('/b/keep', key, press({ many: '3' }));
    assert.equal(over.status, 429);
    assert.match(over.body, /Too many at once\. Try again in a minute\./u);
    assert.match(over.body, /Nothing was kept or changed\./u);
    assert.match(over.body, /name="many" value="3"/u);
    assert.doesNotMatch(over.body, /Harbour/u);
    // The first look, by which the site knows the key, and these.
    assert.equal(calls.length, 1 + guest);
  }));

test('an address begins so many guests, and one that was not made is not counted', () => {
  const { address } = SITE_LIMITS.begun;
  let said: GuestSaid = 'gone';
  return asking({ begin: () => Promise.resolve(said) }, async (ask) => {
    for (let n = 0; n < address; n += 1)
      assert.equal((await ask('/b/keep', undefined, press())).status, 409);
    said = 'kept';
    for (let n = 0; n < address; n += 1)
      assert.equal((await ask('/b/keep', undefined, press())).status, 303);
    assert.equal((await ask('/b/keep', undefined, press())).status, 429);
  });
});

test('what is too long, or no form, is nothing', () =>
  asking({}, async (ask, calls) => {
    const long = await ask(
      '/b/keep',
      undefined,
      press({ more: 'x'.repeat(9_000) }),
    ).catch(() => null);
    assert.ok(long === null || long.status === 404);
    for (const path of ['/b/other', '/b/keep/', '/b/keep?what=1'])
      assert.equal((await ask(path, undefined, press())).status, 404);
    assert.equal((await ask('/b/keep')).status, 404);
    assert.deepEqual(calls, []);
  }));
