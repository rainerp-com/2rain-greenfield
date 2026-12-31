/**
 * OUTSIDE-1, `staff site`: the addresses of the public site, its key file, what
 * it answers and with which headers, and all that its process loads. The
 * records are made up and answered as the visitor's functions answer; those
 * functions themselves are in `outside-site`, on PostgreSQL.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type IncomingMessage,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import {
  OLD_KEY_DAYS,
  readSiteKeys,
  siteAddresses,
  type SitePurpose,
} from '../../apps/api/src/site-address.js';
import {
  pictureCaching,
  siteHandler,
  type SiteReader,
} from '../../apps/api/src/site-http.js';
import { siteGate, type SiteGate } from '../../apps/api/src/site-limits.js';
import { siteSettings } from '../../apps/api/src/site-main.js';
import type {
  PageAnswer,
  RecordAnswer,
  SiteAnswer,
} from '../../apps/api/src/site-pages.js';
import { serverTimes } from '../../apps/api/src/site-server.js';
import {
  MOST_ASKED,
  MOST_CHOICES,
  MOST_LABEL,
  MOST_SEARCHED,
} from '../../apps/web/src/outside-seek.js';
import { MAX_OUTSIDE_NARROWS } from '../../packages/canonical-model/src/outside-view.js';
import { LabelSchema } from '../../packages/canonical-model/src/schemas.js';
import { loadedBy } from '../helpers/loaded-by.js';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const DAY = 86_400_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const HOST = 'shop.harbour.test';
const newKey = () => randomBytes(32).toString('hex');
const [FIRST, SECOND] = [newKey(), newKey()];
const at = (file: string, host = HOST, now = NOW) =>
  siteAddresses(readSiteKeys(file, NOW), host, () => now);

test('an address holds the record enciphered, is the same each time, and any change to it is nothing', () => {
  const addresses = at(`1 ${FIRST}`);
  const [view, record] = ['shop.north:view.what_we_rent', randomUUID()];
  const address = addresses.write('record', [view, record]);
  assert.equal(address, at(`1 ${FIRST}`).write('record', [view, record]));
  assert.deepEqual(addresses.read('record', address), {
    parts: [view, record],
    old: false,
  });
  const bytes = Buffer.from(address.slice(2), 'base64url');
  for (const part of [record, record.replaceAll('-', ''), view, 'rent', HOST])
    for (const text of [
      address,
      bytes.toString('latin1'),
      bytes.toString('hex'),
    ])
      assert.ok(!text.includes(part), part);
  // Another record, view, purpose or host has another address from the start.
  const others = [
    addresses.write('record', [view, randomUUID()]),
    addresses.write('record', [`${view}s`, record]),
    addresses.write('picture', [view, record]),
    at(`1 ${FIRST}`, 'shop.eastern.test').write('record', [view, record]),
    at(`1 ${SECOND}`).write('record', [view, record]),
  ];
  assert.equal(
    new Set([address, ...others].map((one) => one.slice(0, 18))).size,
    6,
  );
  for (let bit = 0; bit < bytes.length * 8; bit += 1) {
    const changed = Buffer.from(bytes);
    changed[bit >> 3]! ^= 1 << (bit & 7);
    assert.equal(
      addresses.read('record', `1.${changed.toString('base64url')}`),
      null,
      String(bit),
    );
  }
  for (const wrong of [
    '',
    address.slice(0, -1),
    `${address}A`,
    address.replace('1.', '2.'),
    address.replace('1.', '01.'),
    `1.${record}`,
    '1.____________________________',
  ])
    assert.equal(addresses.read('record', wrong), null, wrong);
});

test('an address of another purpose, view or host is nothing', () => {
  const parts = ['view', randomUUID()];
  const addresses = at(`1 ${FIRST}`);
  const purposes: SitePurpose[] = ['record', 'picture', 'next page'];
  for (const written of purposes)
    for (const read of purposes)
      assert.equal(
        addresses.read(read, addresses.write(written, parts)) !== null,
        written === read,
        `${written} as ${read}`,
      );
  assert.equal(
    at(`1 ${FIRST}`, 'shop.eastern.test').read(
      'record',
      addresses.write('record', parts),
    ),
    null,
  );
  // Each part has its length before it: moved letters are another address.
  assert.notEqual(
    addresses.write('record', ['ab', 'c']),
    addresses.write('record', ['a', 'bc']),
  );
});

test('an old key reads until its day and leads on, and a stolen one ends at once', () => {
  const parts = ['view', randomUUID()];
  const old = at(`1 ${FIRST}`).write('record', parts);
  const changed = `2 ${SECOND}\n1 ${FIRST} 2027-03-01\n`;
  assert.deepEqual(at(changed).read('record', old), { parts, old: true });
  assert.ok(at(changed).write('record', parts).startsWith('2.'));
  // The day it names counts whole.
  const last = Date.parse('2027-03-02T00:00:00Z');
  assert.ok(at(changed, HOST, last - 1).read('record', old));
  assert.equal(at(changed, HOST, last).read('record', old), null);
  assert.equal(at(`2 ${SECOND}`).read('record', old), null);
});

test('a key file that is not what it should be is refused, and no word of a key is said', () => {
  const day = (days: number) =>
    new Date(NOW + days * DAY).toISOString().slice(0, 10);
  readSiteKeys(`2 ${SECOND}\n1 ${FIRST} ${day(OLD_KEY_DAYS)}`, NOW);
  for (const file of [
    '',
    FIRST,
    `1 ${FIRST.slice(1)}`,
    `0 ${FIRST}`,
    `1 ${FIRST} ${day(1)}`,
    `2 ${SECOND}\n1 ${FIRST}`,
    `1 ${SECOND}\n1 ${FIRST} ${day(1)}`,
    `2 ${SECOND}\n1 ${FIRST} ${day(OLD_KEY_DAYS + 2)}`,
    `2 ${SECOND}\n1 ${FIRST} 2027-13-45`,
  ])
    assert.throws(
      () => readSiteKeys(file, NOW),
      (error: Error) =>
        error.name === 'SiteKeyRefusal' &&
        ![FIRST, SECOND].some((key) => error.message.includes(key.slice(1, 9))),
      file.replaceAll(/[0-9a-f]{40,}/gu, 'key'),
    );
});

test('the site does not start on or below a domain that passkeys belong to', () => {
  const given = {
    SITE_ORIGIN: 'https://shop.harbour.test',
    SITE_RESTORE_NUMBER: randomUUID(),
    STAFF_RP_ID: 'staff.test',
    CONTACT_RP_ID: 'contacts.test',
  };
  assert.equal(siteSettings(given).origin.host, HOST);
  for (const domains of [
    { STAFF_RP_ID: 'harbour.test' },
    { STAFF_RP_ID: HOST },
    { STAFF_RP_ID: 'Harbour.test' },
    { CONTACT_RP_ID: 'harbour.test' },
  ])
    assert.throws(
      () => siteSettings({ ...given, ...domains }),
      /domain that passkeys belong to/u,
      JSON.stringify(domains),
    );
  // A name that only ends in the same letters is no host below it.
  siteSettings({ ...given, STAFF_RP_ID: 'bour.test' });
  for (const wrong of [
    { STAFF_RP_ID: undefined },
    { SITE_ORIGIN: 'http://shop.harbour.test' },
    { SITE_ORIGIN: 'https://shop.harbour.test/' },
    { SITE_RESTORE_NUMBER: 'one' },
  ])
    assert.throws(() => siteSettings({ ...given, ...wrong }), {
      name: 'SiteRefusal',
    });
  // Started by hand it takes no login that is not its own, and does not say it.
  siteSettings({
    ...given,
    SITE_VISITOR_DATABASE_URL: 'x',
    SITE_GUEST_DATABASE_URL: 'x',
  });
  for (const other of ['STAFF_RUNTIME_DATABASE_URL', 'PGPASSWORD', 'PGUSER'])
    assert.throws(
      () => siteSettings({ ...given, [other]: 'hunter2' }),
      (error: Error) =>
        error.message.includes(`holds ${other}.`) &&
        !error.message.includes('hunter2'),
      other,
    );
  assert.deepEqual(
    [
      ...siteSettings({
        ...given,
        SITE_PROXY_ADDRESSES: '10.0.0.7, ::ffff:10.0.0.8,2001:DB8::1',
      }).proxies,
    ],
    ['10.0.0.7', '10.0.0.8', '2001:db8::1'],
  );
  assert.throws(
    () => siteSettings({ ...given, SITE_PROXY_ADDRESSES: 'proxy.test' }),
    /list of IP addresses/u,
  );
});

const DOOR = randomUUID();
const RECORD = randomUUID();
const VIEW = 'shop.north:view.zibbets';
const COPY = Buffer.from('a small picture');
const OPEN: SiteAnswer = {
  state: 'open',
  language: 'en',
  door: DOOR,
  name: 'Harbour <Tools>',
  look: null,
  first: 'our-zibbets',
};
const PAGE: PageAnswer = {
  door: DOOR,
  title: 'Our zibbets',
  parts: [
    { kind: 'words', text: '# For a day' },
    { kind: 'records', view: VIEW, as: 'cards', title: 'Zibbets', alone: true },
    { kind: 'records', view: VIEW, as: 'table', title: 'Again', alone: true },
    { kind: 'page', title: 'About us', address: 'about-us' },
  ],
};
/** The first value has no word, and two values are called the same. */
const ZIBBET: RecordAnswer = {
  id: RECORD,
  fields: [
    { label: 'Size', kind: 'enum' },
    { label: 'Name', kind: 'text', value: 'Mixer' },
    { label: 'Rent', kind: 'exactDecimal' },
    { label: 'Rent', kind: 'exactDecimal', value: '9.5', unit: 'CAD' },
    {
      label: 'Due back',
      kind: 'dateTime',
      value: '2026-12-11T00:00:00+00:00',
      local: '2026-12-10T17:00:00',
    },
  ],
  pictures: [{ field: 'f'.repeat(32), label: 'Photo' }],
};
const FULL: RecordAnswer = {
  id: randomUUID(),
  fields: [
    { label: 'Size', kind: 'enum', value: 'Large' },
    { label: 'Name', kind: 'text', value: 'Pump' },
    { label: 'Rent', kind: 'exactDecimal', value: '7', unit: 'CAD' },
    { label: 'Rent', kind: 'exactDecimal', value: '8', unit: 'CAD' },
  ],
};

interface Got {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}
/** A site of these answers, asked over HTTP; `calls`: what it asked for. */
async function asking(
  answers: Partial<SiteReader>,
  run: (
    get: (
      path: string,
      headers?: Record<string, string>,
      method?: string,
    ) => Promise<Got>,
    calls: string[],
    failures: string[],
    /** Of each answer, how long it still has. */
    lefts: (() => number)[],
  ) => Promise<void>,
  file = `1 ${FIRST}`,
  {
    gate = siteGate(),
    from = () => '192.0.2.7',
    takenMs = 5_000,
  }: {
    readonly gate?: SiteGate;
    readonly from?: (req: IncomingMessage) => string | null;
    readonly takenMs?: number;
  } = {},
) {
  const calls: string[] = [];
  const failures: string[] = [];
  const lefts: (() => number)[] = [];
  const all: SiteReader = {
    site: () => Promise.resolve(OPEN),
    page: (address) => Promise.resolve(address === 'our-zibbets' ? PAGE : null),
    records: () =>
      Promise.resolve({
        records: [ZIBBET, FULL],
        more: true,
      }),
    record: (_door, view, record) =>
      Promise.resolve(view === VIEW && record === RECORD ? ZIBBET : null),
    picture: (_door, view, record) =>
      Promise.resolve(view === VIEW && record === RECORD ? COPY : null),
    ...answers,
  };
  const reader = (left: () => number) => {
    lefts.push(left);
    return Object.fromEntries(
      Object.entries(all).map(([name, ask]) => [
        name,
        (...given: unknown[]) => {
          calls.push(
            [
              name,
              ...given.map((one) =>
                typeof one === 'object' && one ? JSON.stringify(one) : one,
              ),
            ].join(' '),
          );
          return (ask as (...with_: unknown[]) => Promise<unknown>)(...given);
        },
      ]),
    ) as unknown as SiteReader;
  };
  const server = createServer(
    serverTimes(),
    siteHandler({
      host: HOST,
      reader,
      addresses: at(file),
      gate,
      from,
      takenMs,
      failed: (code) => failures.push(code),
    }),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  try {
    await run(
      (path, headers = {}, method = 'GET') =>
        new Promise((resolve, reject) => {
          request(
            {
              port,
              host: '127.0.0.1',
              path,
              method,
              headers: { host: HOST, ...headers },
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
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
        }),
      calls,
      failures,
      lefts,
    );
  } finally {
    server.close();
  }
}
const hrefs = (html: string) =>
  [...html.matchAll(/(?:href|src)="([^"]*)"/gu)].map(([, one]) => one!);

test('a page shows what the reader gives, and no ID of ours stands in it', () =>
  asking({}, async (get, calls) => {
    const { status, headers, body } = await get('/');
    assert.equal(status, 200);
    assert.deepEqual(body, (await get('/our-zibbets')).body);
    // Two parts of one view are read once.
    assert.deepEqual(calls.slice(0, 3), [
      'site',
      'page our-zibbets',
      `records ${DOOR} ${VIEW}  {}`,
    ]);
    assert.match(body, /<header class="outside-head">Harbour &lt;Tools&gt;/u);
    assert.match(body, /<h1>For a day<\/h1>/u);
    assert.match(body, /9\.50 CAD/u);
    assert.match(body, /Dec 10, 2026, 17:00/u);
    assert.doesNotMatch(body, /There are more|<form/u);
    assert.ok(hrefs(body).includes('/about-us'));
    for (const ours of [
      RECORD,
      DOOR,
      VIEW,
      'shop.north',
      'zibbets"',
      'ffffffff',
    ])
      assert.ok(!body.replaceAll('/our-zibbets', '').includes(ours), ours);
    // What has no word is left out, the record has no other name for it, and
    // the second of two equal labels keeps its place.
    assert.match(body, /<h3><a href="\/r\/[^"]+">Without a name<\/a><\/h3>/u);
    const card = /<li>(?:(?!<\/li>).)*Without a name.*?<\/li>/su.exec(body)![0];
    assert.doesNotMatch(card, /Size/u);
    const row = /<tr><td><img.*?<\/tr>/su.exec(body)![0];
    assert.deepEqual(
      [...row.matchAll(/<td>(.*?)<\/td>/gsu)]
        .map(([, cell]) => cell!.replaceAll(/<[^>]*>/gu, ''))
        .slice(1),
      ['Without a name', 'Mixer', '', '9.50 CAD', 'Dec 10, 2026, 17:00'],
    );
    // Nothing from elsewhere, no script, nothing kept, and nobody is told where
    // somebody came from.
    assert.doesNotMatch(body, /<script|https?:|style="/u);
    assert.deepEqual(
      [
        headers['cache-control'],
        headers['referrer-policy'],
        headers['x-content-type-options'],
        headers['content-security-policy'],
        headers['set-cookie'],
        headers['strict-transport-security'],
      ],
      [
        'no-store',
        'no-referrer',
        'nosniff',
        "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        undefined,
        'max-age=31536000',
      ],
    );
    const one = await get(hrefs(body).find((to) => to.startsWith('/r/'))!);
    assert.equal(one.status, 200);
    assert.equal(calls.at(-1), `record ${DOOR} ${VIEW} ${RECORD}`);
    assert.match(one.body, /<h1>Without a name<\/h1>/u);
    assert.ok(!one.body.includes(RECORD));
    // Only what is asked for is sent.
    const head = await get('/', {}, 'HEAD');
    assert.deepEqual([head.status, head.body], [200, '']);
  }));

test('a wrong address, a hidden record, a closed site and a host nobody has are answered alike', async () => {
  let same: Got | undefined;
  const alike = (got: Got, what: string) => {
    assert.equal(got.status, 404, what);
    same ??= got;
    assert.deepEqual(got, same, what);
  };
  await asking({}, async (get, calls) => {
    const { body } = await get('/');
    const [record, picture] = ['/r/', '/p/'].map((kind) =>
      hrefs(body).find((to) => to.startsWith(kind)),
    ) as [string, string];
    const hidden = at(`1 ${FIRST}`).write('record', [VIEW, randomUUID()]);
    alike(await get(`/r/${hidden}`), 'a record that is not shown');
    assert.match(calls.at(-1)!, /^record /u);
    for (const [what, path] of Object.entries({
      'a changed address': `${record.slice(0, -2)}AA`,
      'a picture as a record': picture.replace('/p/', '/r/'),
      'a record as a picture': record.replace('/r/', '/p/'),
      'another page': '/nobody-has-this',
      'an ID': `/r/${RECORD}`,
      'a way up': '/../etc/passwd',
      'a page in two': '/our-zibbets/more',
      'capital letters': '/Our-Zibbets',
      'the kind alone': '/r/',
      'a style that is not there': '/assets/none.css',
    }))
      alike(await get(path), what);
    alike(await get('/', { host: 'shop.eastern.test' }), 'another host');
    alike(await get('/', {}, 'POST'), 'a press');
    // The same picture under another door, as after another yes.
    alike(
      await get(
        `/p/${at(`1 ${FIRST}`).write('picture', [randomUUID(), VIEW, RECORD, 'f'.repeat(32)])}`,
      ),
      'a picture of another door',
    );
    assert.doesNotMatch(same!.body, /Harbour/u);
  });
  const { write } = at(`1 ${FIRST}`);
  for (const site of [null, { state: 'none', language: 'en' } as const])
    await asking({ site: () => Promise.resolve(site) }, async (get, calls) => {
      for (const path of [
        '/',
        '/our-zibbets',
        `/r/${write('record', [VIEW, RECORD])}`,
      ])
        alike(await get(path), `${JSON.stringify(site)} ${path}`);
      assert.deepEqual([...new Set(calls)], ['site']);
    });
});

test('while a design is checked, or the database is away, the site says that it comes back', async () => {
  const seen: Got[] = [];
  await asking(
    { site: () => Promise.resolve({ state: 'shortly', language: 'en' }) },
    async (get) => void seen.push(await get('/our-zibbets')),
  );
  const away = Object.assign(new Error('no word of 1 Test Street'), {
    code: '57P01',
  });
  await asking(
    { records: () => Promise.reject(away) },
    async (get, _calls, failures) => {
      seen.push(await get('/'));
      // Its number is written down and never its words.
      assert.deepEqual(failures, ['57P01']);
    },
  );
  assert.deepEqual(seen[0], seen[1]);
  const [{ status, headers, body }] = seen as [Got];
  assert.deepEqual(
    [status, headers['retry-after'], headers['cache-control']],
    [503, '30', 'no-store'],
  );
  assert.match(body, /Back shortly\./u);
});

test('a browser may keep a picture for five minutes and is told “unchanged” only after it was asked for again; one of a customer is kept nowhere', async () => {
  assert.equal(pictureCaching('customer'), 'no-store');
  let shown = true;
  await asking(
    { picture: () => Promise.resolve(shown ? COPY : null) },
    async (get, calls) => {
      const address = hrefs((await get('/')).body).find((to) =>
        to.startsWith('/p/'),
      )!;
      const { status, headers, body } = await get(address);
      assert.deepEqual(
        [status, headers['content-type'], headers['cache-control'], body],
        [200, 'image/jpeg', 'private, max-age=300', COPY.toString()],
      );
      const mark = headers.etag!;
      assert.equal(
        mark,
        `"${createHash('sha256').update(COPY).digest('base64url')}"`,
      );
      calls.length = 0;
      const again = await get(address, { 'if-none-match': mark });
      assert.deepEqual([again.status, again.body], [304, '']);
      assert.deepEqual(calls, [
        'site',
        `picture ${DOOR} ${VIEW} ${RECORD} ${'f'.repeat(32)}`,
      ]);
      shown = false;
      assert.equal((await get(address, { 'if-none-match': mark })).status, 404);
    },
  );
});

test('an address of an old key leads to the new one, and says so only of what is still shown', () =>
  asking(
    {},
    async (get) => {
      const old = at(`1 ${FIRST}`);
      const { status, headers } = await get(
        `/r/${old.write('record', [VIEW, RECORD])}`,
      );
      assert.equal(status, 301);
      assert.match(headers.location!, /^\/r\/2\./u);
      assert.equal((await get(headers.location!)).status, 200);
      assert.equal(
        (await get(`/r/${old.write('record', [VIEW, randomUUID()])}`)).status,
        404,
      );
    },
    `2 ${SECOND}\n1 ${FIRST} 2027-03-01`,
  ));

test('an error while an answer is sent ends that answer alone', () => {
  // It can be digested and measured, and not sent.
  const torn = new DataView(new ArrayBuffer(8)) as unknown as Buffer;
  return asking(
    { picture: () => Promise.resolve(torn) },
    async (get, _calls, failures) => {
      const { body } = await get('/');
      const picture = hrefs(body).find((to) => to.startsWith('/p/'))!;
      const beside = get('/');
      await assert.rejects(get(picture));
      assert.deepEqual(failures, ['SEND']);
      assert.equal((await beside).body, body);
      assert.equal((await get('/')).body, body);
    },
  );
});

test('two pictures of one name are both shown, each in its place, and one that is missing leaves its gap', async () => {
  const [front, back] = ['a'.repeat(32), 'b'.repeat(32)] as const;
  const photo = (field: string) => ({ field, label: 'Photo' });
  const named = (name: string, ...fields: string[]): RecordAnswer => ({
    id: randomUUID(),
    fields: [{ label: 'Name', kind: 'text', value: name }],
    pictures: fields.map(photo),
  });
  // The first record has only the second picture.
  const records = [named('Saw', back), named('Vise', front, back)];
  await asking(
    { records: () => Promise.resolve({ records, more: false }) },
    async (get) => {
      const { body } = await get('/');
      const addresses = at(`1 ${FIRST}`);
      const fields = (text: string) =>
        [
          ...text.matchAll(
            /src="\/p\/([^"]+)"|<td>–<\/td>|<span class="outside-picture">/gu,
          ),
        ].map(([, one]) =>
          one ? addresses.read('picture', one)!.parts[3] : null,
        );
      const cards = [...body.matchAll(/<li>.*?<\/li>/gsu)].map(([one]) =>
        fields(one),
      );
      assert.deepEqual(cards, [
        [null, back],
        [front, back],
      ]);
      const table = [...body.matchAll(/<tr><td>.*?<\/tr>/gsu)].map(([one]) =>
        fields(one),
      );
      assert.deepEqual(table, cards);
    },
  );
});

/** The same page, whose zibbets people can look further in. */
const LOOKING: PageAnswer = {
  ...PAGE,
  parts: PAGE.parts.map((part) =>
    part.kind === 'records'
      ? {
          ...part,
          search: true,
          narrow: [
            { name: 'Size', label: 'Size', words: ['Large', 'Small <b>'] },
            { name: 'Size (2)', label: 'Size' },
          ],
        }
      : part,
  ),
};
const decoded = (html: string) => html.replaceAll('&amp;', '&');

test('“Show more” goes on from the last record by an address of its own, and holds what was asked and nothing of ours', () =>
  asking({ page: () => Promise.resolve(LOOKING) }, async (get, calls) => {
    const asked = 'list=1&find=big+mixer&by%3ASize=Large&by%3ASize+%282%29=no';
    const { body } = await get(`/our-zibbets?${asked}`);
    const what = JSON.stringify({
      search: 'big mixer',
      by: { Size: 'Large', 'Size (2)': 'no' },
    });
    assert.equal(calls.at(-1), `records ${DOOR} ${VIEW}  ${what}`);
    // The form shows what was asked, every word escaped.
    assert.match(
      body,
      /<input type="search" name="find" maxlength="80" value="big mixer">/u,
    );
    assert.match(body, /<option value="Large" selected>Large<\/option>/u);
    assert.match(body, /<option value="Small &lt;b&gt;">Small &lt;b&gt;</u);
    assert.match(body, /<option value="no" selected>No<\/option>/u);
    // Once on a page, though the view stands there twice.
    assert.equal(body.match(/<form/gu)!.length, 1);
    assert.equal(body.match(/ id="list-1"/gu)!.length, 1);
    assert.ok(body.indexOf('<form') < body.indexOf('<h2>Again'));
    const [next, again] = [
      ...decoded(body).matchAll(/<a href="([^"]*)">Show more<\/a>/gu),
    ].map(([, to]) => to!);
    assert.equal(next, again);
    assert.ok(next!.startsWith(`/our-zibbets?${asked}&after=1.`));
    assert.ok(next!.endsWith('#list-1'));
    const after = new URL(next!, 'https://x.test').searchParams.get('after')!;
    assert.deepEqual(at(`1 ${FIRST}`).read('next page', after)?.parts, [
      VIEW,
      FULL.id,
    ]);
    for (const ours of [FULL.id, RECORD, DOOR, VIEW])
      assert.ok(!body.includes(ours), ours);
    const on = await get(next!.split('#')[0]!);
    assert.equal(calls.at(-1), `records ${DOOR} ${VIEW} ${FULL.id} ${what}`);
    assert.match(
      decoded(on.body),
      new RegExp(
        `<a href="/our-zibbets\\?${asked.replaceAll('+', '\\+')}#list-1">From the beginning</a>`,
        'u',
      ),
    );
    // It is no address of a record, and one of a record is none of it.
    assert.equal((await get(`/r/${after}`)).status, 404);
  }));

test('an address to go on from that is wrong, or of a record that is not shown any more, begins the list again in the same words', async () => {
  const { write } = at(`1 ${FIRST}`);
  const pages: string[] = [];
  let changed = false;
  await asking(
    {
      page: () => Promise.resolve(LOOKING),
      records: () =>
        Promise.resolve({
          records: [ZIBBET],
          more: false,
          ...(changed && { changed: true as const }),
        }),
    },
    async (get, calls) => {
      const plain = await get('/our-zibbets');
      for (const after of [
        '',
        '1.wrong',
        RECORD,
        write('record', [VIEW, RECORD]),
        write('next page', ['shop.north:view.others', RECORD]),
        at(`1 ${FIRST}`, 'shop.eastern.test').write('next page', [
          VIEW,
          RECORD,
        ]),
      ]) {
        const { body } = await get(
          `/our-zibbets?${new URLSearchParams({ list: '1', after }).toString()}`,
        );
        assert.equal(calls.at(-1), `records ${DOOR} ${VIEW}  {}`, after);
        pages.push(body);
      }
      changed = true;
      const gone = await get(
        `/our-zibbets?list=1&after=${write('next page', [VIEW, randomUUID()])}`,
      );
      pages.push(gone.body);
      assert.equal(new Set(pages).size, 1);
      assert.match(pages[0]!, /This list has changed, so it begins again\./u);
      assert.doesNotMatch(plain.body, /has changed/u);
    },
  );
});

test('what an address asks and the page does not offer is not looked at', () =>
  asking({ page: () => Promise.resolve(LOOKING) }, async (get, calls) => {
    const asks = async (query: string) => {
      await get(`/our-zibbets?${query}`);
      return calls.at(-1)!.replace(`records ${DOOR} ${VIEW} `, '');
    };
    for (const query of [
      '',
      'find=x',
      'list=0&find=x',
      'list=2&find=x',
      'list=1x&find=x',
      'list=1&by:Size=Later&by:Name=Mixer&by:Size+(2)=Yes&secret=1',
      'list=1&find=%00%0A+',
      `list=1&find=x&by:Size=${'y'.repeat(MOST_ASKED)}`,
      '%ff%fe=%zz&list',
    ])
      assert.equal(await asks(query), ' {}', query.slice(0, 60));
    assert.equal(
      await asks(
        `list=1&find=a%00b%09%09c+${encodeURIComponent('é'.repeat(100))}`,
      ),
      ` ${JSON.stringify({ search: `a b c ${'é'.repeat(74)}` })}`,
    );
    // A view that offers nothing is not asked anything.
    await asking({}, async (plain, plainly) => {
      await plain('/our-zibbets?list=1&find=x&by:Size=Large');
      assert.equal(plainly.at(-1), `records ${DOOR} ${VIEW}  {}`);
    });
  }));

test('the longest names, words and search that a design and a form allow are asked whole, and nothing of it is dropped', async () => {
  assert.equal(MOST_CHOICES, MAX_OUTSIDE_NARROWS);
  const long = (letter: string) => letter.repeat(MOST_LABEL / letter.length);
  assert.ok(LabelSchema.safeParse(long('語')).success);
  assert.ok(!LabelSchema.safeParse(`${long('語')}語`).success);
  const names = ['', ' (2)', ' (15)', ' (16)'].map(
    (twin) => `${long('語')}${twin}`,
  );
  const narrow = names.map((name) => ({
    name,
    label: long('語'),
    words: [long('字'), long('𠀀')],
  }));
  const page: PageAnswer = {
    ...PAGE,
    parts: LOOKING.parts.map((part) =>
      part.kind === 'records' ? { ...part, narrow } : part,
    ),
  };
  await asking({ page: () => Promise.resolve(page) }, async (get, calls) => {
    const search = '𠀀'.repeat(MOST_SEARCHED);
    const by = Object.fromEntries(names.map((name) => [name, long('字')]));
    const query = new URLSearchParams([
      ['list', '1'],
      ['find', search],
      ...Object.entries(by).map(([name, word]) => [`by:${name}`, word]),
    ] as [string, string][]);
    const { status, body } = await get(`/our-zibbets?${query.toString()}`);
    assert.equal(status, 200);
    const asks = JSON.stringify({ search, by });
    assert.equal(calls.at(-1), `records ${DOOR} ${VIEW}  ${asks}`);
    // And the page after it, which says where it goes on as well.
    const next = /<a href="([^"#]*)[^"]*">Show more/u.exec(decoded(body))![1]!;
    assert.ok(next.length > 18_000 && next.length < MOST_ASKED);
    assert.equal((await get(next)).status, 200);
    assert.equal(calls.at(-1), `records ${DOOR} ${VIEW} ${FULL.id} ${asks}`);
  });
});

test('all questions of one answer share its two seconds', () =>
  asking(
    { records: () => pause(60).then(() => ({ records: [], more: false })) },
    async (get, _calls, _failures, lefts) => {
      await get('/');
      const [left] = lefts;
      assert.equal(lefts.length, 1);
      assert.ok(left!() <= 1_945, String(left!()));
      // The next answer begins with all of it.
      await get('/');
      assert.ok(lefts[1]!() > left!());
    },
  ));

test('styles and fonts are the same for everybody and kept for a year', () =>
  asking({ site: () => Promise.resolve(null) }, async (get) => {
    const sheets = hrefs((await get('/')).body).filter((to) =>
      to.endsWith('.css'),
    );
    assert.equal(sheets.length, 2);
    for (const sheet of sheets) {
      const { status, headers } = await get(sheet, {
        'accept-encoding': 'gzip, br',
      });
      assert.deepEqual(
        [status, headers['content-encoding'], headers['cache-control']],
        [200, 'br', 'public, max-age=31536000, immutable'],
      );
    }
  }));

test('the process of the site loads what is on this list and nothing else', () => {
  assert.deepEqual(loadedBy('apps/api/src/site-main.ts'), [
    'apps/api/src/client-address.ts',
    'apps/api/src/database-settings.ts',
    'apps/api/src/same-origin.ts',
    'apps/api/src/site-address.ts',
    'apps/api/src/site-guest.ts',
    'apps/api/src/site-http.ts',
    'apps/api/src/site-limits.ts',
    'apps/api/src/site-main.ts',
    'apps/api/src/site-pages.ts',
    'apps/api/src/site-server.ts',
    'apps/api/src/site-settings.ts',
    'apps/web/src/design-tokens.ts',
    'apps/web/src/html.ts',
    'apps/web/src/look-attributes.ts',
    'apps/web/src/outside-parts.ts',
    'apps/web/src/outside-seek.ts',
    'apps/web/src/outside-words.ts',
    'apps/web/src/surface-assets.ts',
    'node:crypto',
    'node:fs',
    'node:fs/promises',
    'node:https',
    'node:module',
    'node:net',
    'node:path',
    'node:url',
    'node:zlib',
    'packages/canonical-model/src/brand-colour.ts',
    'packages/canonical-model/src/company-look.ts',
    'packages/canonical-model/src/linear-text.ts',
    'packages/canonical-model/src/money-text.ts',
    'packages/postgres-provider/src/pool-client-errors.ts',
    'pg',
    'zod',
  ]);
});
