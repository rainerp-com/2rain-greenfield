// postgres-suite: postgres-736 (estimate 260 s)
/**
 * PAGES-1 over HTTP: what stands on a company's own page and what does not, in
 * whose company, and what a frame of our own site is answered. The record types
 * are made up; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { after, before, beforeEach } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { secureResponse } from '../../apps/api/src/staff-protocol.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { ownPageChoices } from '../../packages/canonical-model/src/own-page.js';
import {
  COMPANY,
  firstPageWorld,
  JOB,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import {
  CLIENT,
  DESK,
  HELPER,
  OFFICE,
  ROUND,
  STAGE,
  YARD,
  wideRelease,
} from '../helpers/own-page-world.js';
import { surface } from '../helpers/first-page-fixture.js';

const N = 'northstar.app:';
const LIST = surface(`${ROUND}_list`);
const LIST_COMPANY = `${N}parameter.${ROUND}_list_legal_entity_scope`;
const GET_COMPANY = `${N}parameter.${ROUND}_get_legal_entity_scope`;
const AT = `list ${LIST}`;
let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let rounds: string[];
let elsewhere: string;
before(async () => {
  const release = wideRelease();
  w = await firstPageWorld('own-pages', release);
  rounds = [];
  for (const name of ['North', 'South', 'East'])
    rounds.push(await w.made(ROUND, { name, leaves: '2026-12-12' }));
  elsewhere = await w.made(
    ROUND,
    { name: 'Of the other' },
    {},
    w.ana,
    w.companyB,
  );
  await w.made(
    JOB,
    {
      name: 'Fence',
      value: '1',
      priority: `${N}option.${JOB}_priority_high`,
    },
    { technician: w.ben.worker },
  );
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(() => app?.close());
// Each begins as somebody of the office, whatever the one before it left.
beforeEach(() => w.holdsOnly(w.ben, { key: OFFICE, may: () => true }));

const FRAMED = {
  'sec-fetch-dest': 'iframe',
  'sec-fetch-site': 'same-origin',
};
const get = async (
  path: string,
  headers: Record<string, string> = {},
  form?: Record<string, string>,
) => {
  const response = await fetch(app.baseUrl + path, {
    headers: {
      cookie: 'northstar-demo-actor=buyer',
      ...(form && { origin: app.baseUrl }),
      ...headers,
    },
    redirect: 'manual',
    ...(form && { method: 'POST', body: new URLSearchParams(form) }),
  });
  const html = await response.text();
  return {
    status: response.status,
    to: response.headers.get('location'),
    policy: response.headers.get('content-security-policy') ?? '',
    html,
    main: html.slice(html.indexOf('<main'), html.lastIndexOf('</main>')),
    keys: [...html.matchAll(/data-first-page-part="([^"]+)"/gu)].map(
      ([, key]) => key!,
    ),
  };
};
const address = (
  more: Record<string, string> = {},
  company: string = COMPANY,
) => `/?${new URLSearchParams({ own: YARD, company, ...more }).toString()}`;
const unescaped = (text: string) =>
  text.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
const all = () => true;
const recordPage = (id: string, company: string = COMPANY) =>
  `/?${new URLSearchParams({ surface: surface(`${ROUND}_detail`), record: id, [GET_COMPANY]: company }).toString()}`;
/** Without the one line in which a list says, here as on its own page, which
 * fields it leaves out for the role. */
const withoutNote = (html: string) =>
  html.replaceAll(/<p[^>]*data-withheld-fields>[^<]*<\/p>/gu, '');
/** The rows of one part, as the page names them. */
const rowsOf = (html: string, key: string) =>
  [
    ...(html.split(`data-first-page-part="${key}"`)[1] ?? '')
      .split('</section></section>')[0]!
      .split('data-own-place=')[0]!
      .matchAll(/data-record-id="([^"]+)"/gu),
  ].map(([, id]) => id!);

test('the page opens first for its role, with every part, and says plain words as words', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  const first = await get('/');
  assert.equal(first.status, 303);
  assert.equal(first.to, address());
  const page = await get(address());
  assert.equal(page.status, 200);
  assert.match(page.main, /<h1[^>]*>Yard<\/h1>/u);
  // One first heading: the lists of the page give theirs up.
  assert.equal(page.main.match(/<h1/gu)?.length, 1);
  assert.match(page.main, /first &lt;b&gt;stands&lt;\/b&gt; on top/u);
  assert.equal(page.keys.length, 10, page.keys.join('\n'));
  assert.doesNotMatch(page.main, /could not be read/u);
});

test('one list twice on a page: every name inside one is its own', async () => {
  const { main } = await get(address());
  const ids = [...main.matchAll(/ id="([^"]+)"/gu)].map(([, id]) => id!);
  assert.equal(new Set(ids).size, ids.length, 'an id stands twice');
  const places = main.split('data-own-place="').slice(1);
  assert.ok(places.length >= 9);
  for (const part of places.filter((one) => one.includes('data-own-list'))) {
    const place = part.slice(0, part.indexOf('"'));
    const here = part.split('</section></section>')[0]!;
    const own = new Set(
      [...here.matchAll(/ id="([^"]+)"/gu)].map(([, id]) => id!),
    );
    for (const [, id] of here.matchAll(
      / (?:form|for|aria-labelledby)="([^"]+)"/gu,
    ))
      for (const one of id!.split(' ')) {
        assert.ok(one.endsWith(`-${place}`), one);
        assert.ok(own.has(one), `${one} names nothing in its own list`);
      }
    // Every form says where it is sent, and it is never this page.
    for (const [form] of here.matchAll(/<form\b[^>]*>/gu))
      assert.match(form, / action="\/(?:"|\?surface=)/u, form);
  }
  // Both lists of rounds have their boxes and their own bar.
  assert.equal(
    places.filter(
      (one) =>
        one.includes(`data-own-list="${LIST}"`) &&
        /class="bulk-bar"/u.test(one),
    ).length,
    2,
  );
});

test('a role that is kept from a field does not meet what rests on it, not by name', async () => {
  await w.holdsOnly(w.ben, { key: HELPER, may: all });
  const { main, status, keys } = await get(address());
  assert.equal(status, 200);
  assert.doesNotMatch(withoutNote(main), /Urgent|Priority|_priority|_urgent/u);
  assert.doesNotMatch(main, /could not be read/u);
  assert.ok(keys.includes(AT));
  // Nor the way to a page of another role.
  assert.doesNotMatch(main, /custom_desk|Desk/u);
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(`custom_rounds`) && !id.endsWith('item_read'),
  });
  const less = await get(address());
  assert.equal(less.status, 200);
  assert.doesNotMatch(less.main, /custom_rounds|Rounds|Price \(CAD\)/u);
});

test('a page of another role, and one that is not there, are the same answer', async () => {
  await w.holdsOnly(w.ben, { key: HELPER, may: all });
  const of = (page: string) =>
    get(`/?${new URLSearchParams({ own: page, company: COMPANY }).toString()}`);
  const theirs = await of(DESK);
  const none = await of(`${N}page.custom_none`);
  assert.equal(theirs.status, 404);
  assert.equal(theirs.main, none.main);
  assert.equal(theirs.status, none.status);
  assert.doesNotMatch(theirs.html, /Desk/u);
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  const desk = await of(DESK);
  assert.equal(desk.status, 200);
  // It stands in the group of the menu that the company chose.
  assert.match(
    desk.html,
    /<details class="navigation-group" data-current="true">(?:(?!<\/details>).)*data-nav-id="northstar\.app:page\.custom_desk"/su,
  );
});

test('a second company gets nothing of the first: neither rows nor a role held elsewhere', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  const other = await get(address({}, w.companyB));
  assert.deepEqual(rowsOf(other.main, AT), [elsewhere]);
  assert.doesNotMatch(other.main, /North|South/u);
  const first = await get(address());
  assert.deepEqual([...rowsOf(first.main, AT)].sort(), [...rounds].sort());
  assert.doesNotMatch(first.main, /Of the other/u);
  // Somebody who has the role in the other company alone has no page here.
  await w.holdsOnly(w.ben, { key: 'nobody', may: all });
  await w.alsoHolds(w.ben, OFFICE, w.companyB);
  assert.equal((await get(address({}, w.companyB))).status, 200);
  assert.equal((await get(address())).status, 404);
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
});

test('one company for the whole page: the state and the record of another are dropped', async () => {
  const state = new URLSearchParams({
    [LIST_COMPANY]: w.companyB,
    q: 'North',
  }).toString();
  const other = await get(address({ [`at.${AT}`]: state }));
  assert.equal(rowsOf(other.main, AT).length, 3, 'a state of B narrowed A');
  const beside = await get(
    address({ show: recordPage(elsewhere, w.companyB).slice(2) }),
  );
  assert.doesNotMatch(beside.main, new RegExp(elsewhere, 'u'));
  assert.doesNotMatch(beside.main, /<iframe/u);
  // Everything that names a company names this one.
  const theirs = await get(
    address({
      [`at.${AT}`]: 'q=North',
      show: recordPage(rounds[0]!).slice(2),
    }),
  );
  const named = [
    ...unescaped(theirs.main).matchAll(/legal_entity_scope(?:=|%3D)([\w-]+)/gu),
  ].map(([, id]) => id);
  assert.ok(named.length > 10);
  assert.deepEqual([...new Set(named)], [COMPANY]);
  assert.equal(rowsOf(theirs.main, AT).length, 1);
  assert.match(theirs.main, /<iframe[^>]*src="[^"]*custom_rounds_detail/u);
  // A record without a company in the link is opened in the page's own.
  const bare = await get(
    address({
      show: new URLSearchParams({
        surface: surface(`${ROUND}_detail`),
        record: elsewhere,
      }).toString(),
    }),
  );
  assert.match(
    unescaped(bare.main),
    new RegExp(`<iframe[^>]*src="[^"]*legal_entity_scope=${COMPANY}`, 'u'),
  );
});

test('an address says how a list is read and nothing else', async () => {
  const at = (state: string) => get(address({ [`at.${AT}`]: state }));
  for (const state of [
    'typing=on',
    `only=${rounds[0]!}`,
    'export=csv',
    'drawing=wall',
    'onlyTicked=1',
  ]) {
    const { main, status } = await at(state);
    assert.equal(status, 200, state);
    assert.equal(rowsOf(main, AT).length, 3, state);
    assert.doesNotMatch(main, /data-list-typing="on"/u, state);
    // What is as the page has it is not kept in the address either.
    assert.doesNotMatch(main, /data-own-address="[^"]*at\./u, state);
  }
  // A list state of a part that is not on the page says nothing.
  const strange = await get(address({ 'at.list a.b:surface.c': 'q=x' }));
  assert.doesNotMatch(strange.main, /data-own-address="[^"]*at\./u);
  // A record page or form alone stands beside the page.
  for (const show of [
    'customize=',
    `surface=${encodeURIComponent(LIST)}`,
    `surface=${encodeURIComponent(surface(`${ROUND}_detail`))}`,
    '//elsewhere.test/',
  ])
    assert.doesNotMatch((await get(address({ show }))).main, /<iframe/u, show);
});

test('a tile and a bar name the lists they filter; the list says by what', async () => {
  const page = await get(address());
  const tile = page.main
    .split('data-first-page-part="card')[1]!
    .split('</li>')[0]!;
  assert.match(tile, /data-own-filters="/u);
  const bar =
    /<a href="([^"]+)" data-own-filters="([^"]+)" aria-label="Loading: 3"/u.exec(
      page.main,
    );
  assert.ok(bar, 'the bar leads nowhere');
  const pressed = await get(unescaped(bar[1]!));
  assert.match(pressed.main, /class="own-narrowed"[^>]*>Status: Loading /u);
  assert.match(pressed.main, /data-own-filters="[^"]+" aria-current="true"/u);
  assert.equal(rowsOf(pressed.main, AT).length, 3);
  const none = await get(
    address({
      [`at.${AT}`]: new URLSearchParams({
        is: `${STAGE}~${N}state.${ROUND}_back`,
      }).toString(),
    }),
  );
  assert.equal(rowsOf(none.main, AT).length, 0);
  // The same address works on the list's own page.
  const own = await get(
    `/?${new URLSearchParams({ surface: LIST, [LIST_COMPANY]: COMPANY, view: 'all', is: `${STAGE}~${N}state.${ROUND}_back` }).toString()}`,
  );
  assert.match(own.main, /Only where Status is Back\./u);
  assert.match(own.main, /data-list-total="0"/u);
  // A column that is not shown to somebody narrows nothing and is not named.
  await w.holdsOnly(w.ben, { key: HELPER, may: all });
  const jobs = `/?${new URLSearchParams({ surface: surface(`${JOB}_list`), [`${N}parameter.${JOB}_list_legal_entity_scope`]: COMPANY, view: 'all', is: `${N}field.${JOB}_priority~${N}option.${JOB}_priority_low` }).toString()}`;
  const hidden = await get(jobs);
  assert.match(hidden.main, /data-list-total="1"/u);
  assert.doesNotMatch(hidden.main, /data-only-with|_priority/u);
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  assert.match((await get(jobs)).main, /data-list-total="0"/u);
});

test('a person who may not see the field is not told by what the sender’s list was narrowed', async () => {
  const jobs = `list ${surface(`${JOB}_list`)}`;
  const urgent = `${N}field.${JOB}_priority~${N}option.${JOB}_priority_low`;
  const said = async (state: Record<string, string>) => {
    const { main } = await get(
      address({ [`at.${jobs}`]: new URLSearchParams(state).toString() }),
    );
    const part = main.split(`data-first-page-part="${jobs}"`)[1] ?? '';
    return {
      main,
      rows: rowsOf(main, jobs).length,
      words: /class="own-narrowed"[^>]*>([^<]*)/u.exec(
        part.split('data-own-place=')[0]!,
      )?.[1],
    };
  };
  const view = (await get(address())).keys
    .find((key) => key.startsWith(`${jobs} view=`))!
    .split('view=')[1]!;
  const office = await said({ is: urgent });
  assert.match(office.words ?? '', /^Priority: Low/u);
  assert.equal(office.rows, 0);
  assert.match((await said({ view })).words ?? '', /^Urgent/u);
  await w.holdsOnly(w.ben, { key: HELPER, may: all });
  for (const state of [{ is: urgent }, { view }, { is: urgent, view }]) {
    const helper = await said(state as Record<string, string>);
    assert.equal(helper.words, undefined, 'words over a list that shows all');
    assert.equal(helper.rows, 1);
    assert.doesNotMatch(
      withoutNote(helper.main),
      /Urgent|Priority|_priority|_urgent/u,
    );
    // The address the page goes on with says nothing of it either.
    assert.doesNotMatch(helper.main, /data-own-address="[^"]*at\./u);
  }
  // What they may see still narrows, and is said.
  const found = await said({ is: urgent, q: 'Nothing like it' });
  assert.match(found.words ?? '', /^Found by “Nothing like it” $/u);
  assert.equal(found.rows, 0);
});

test('nor is one who may not see it in another company, where all companies share the records', async () => {
  const clients = `list ${surface(`${CLIENT}_list`)}`;
  for (const [name, credit] of [
    ['Alder', 'open'],
    ['Birch', 'on_hold'],
  ] as const)
    // Of no company, so none is said.
    assert.equal(
      (
        await w.invokeAs(w.ana, `${CLIENT}_create`, {
          recordId: randomUUID(),
          values: {
            [`${N}field.${CLIENT}_name`]: name,
            [`${N}field.${CLIENT}_credit`]: `${N}option.${CLIENT}_credit_${credit}`,
          },
          relations: {},
        })
      ).outcome,
      'succeeded',
    );
  const said = async (state: Record<string, string>) => {
    const { main } = await get(
      address(
        {
          own: DESK,
          [`at.${clients}`]: new URLSearchParams(state).toString(),
        },
        w.companyB,
      ),
    );
    return {
      main,
      rows: rowsOf(main, clients).length,
      words: /class="own-narrowed"[^>]*>([^<]*)/u.exec(
        main
          .split(`data-first-page-part="${clients}"`)[1]!
          .split('data-own-place=')[0]!,
      )?.[1],
    };
  };
  const held = {
    is: `${N}field.${CLIENT}_credit~${N}option.${CLIENT}_credit_on_hold`,
  };
  const views = await get(
    `/?${new URLSearchParams({ surface: surface(`${CLIENT}_list`) }).toString()}`,
  );
  const view = /view=([^"&]*held_back)/u.exec(unescaped(views.html))![1]!;
  const inView = { view: decodeURIComponent(view) };
  const office = await said(held);
  assert.match(office.words ?? '', /^Credit: On hold/u);
  assert.equal(office.rows, 1);
  assert.match((await said(inView)).words ?? '', /^Held back/u);
  // A helper in the first company, and of the office in the second one.
  await w.holdsOnly(w.ben, { key: HELPER, may: all });
  await w.alsoHolds(w.ben, OFFICE, w.companyB);
  for (const state of [held, inView, { ...held, ...inView }]) {
    const both = await said(state as Record<string, string>);
    assert.equal(both.words, undefined, 'words over a list that shows all');
    assert.equal(both.rows, 2);
    assert.doesNotMatch(
      withoutNote(both.main),
      /Credit|On hold|Held back|_credit|_held_back/u,
    );
    assert.doesNotMatch(both.main, /data-own-address="[^"]*at\./u);
  }
});

test('a list that finds the one exact record shows it on the page', async () => {
  const find = `list ${surface('custom_find_anything_list')}`;
  const search = async (q: string) => {
    const page = await get(
      address({
        own: DESK,
        [`at.${find}`]: new URLSearchParams({ q }).toString(),
      }),
    );
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.main, /could not be read/u, q);
    // This list alone: the one after it shows the clients of an earlier test.
    const part = page.main
      .split(`data-first-page-part="${find}"`)[1]!
      .split('data-own-place=')[0]!;
    assert.match(part, /type="search"/u);
    // The record opens beside the page.
    return [
      ...part.matchAll(/data-own-open="[^"]*record=([\w-]+)[^"]*"/gu),
    ].map(([, id]) => id);
  };
  const one = await w.made(ROUND, { name: 'Quillfeather' });
  assert.deepEqual([...new Set(await search('Quillfea'))], [one]);
  // Asked twice, as a page that is loaded again asks it.
  for (let n = 0; n < 2; n += 1)
    assert.deepEqual([...new Set(await search('Quillfeather'))], [one]);
  // The list's own page still opens it at once.
  const own = await get(
    `/?${new URLSearchParams({ surface: surface('custom_find_anything_list'), q: 'Quillfeather' }).toString()}`,
  );
  assert.equal(own.status, 303);
  await w.act(w.ana, ROUND, 'archive', one);
});

test('the list shows what the bar counted, or the bar says why it does not filter', async () => {
  // One job is urgent and one is not; both are open.
  const other = await w.made(
    JOB,
    { name: 'Gate', value: '1', priority: `${N}option.${JOB}_priority_low` },
    { technician: w.ben.worker },
  );
  try {
    const desk = (more: Record<string, string> = {}) =>
      get(address({ own: DESK, ...more }));
    const page = await desk();
    const urgent = page.keys.find((key) => key.includes(`${JOB}_list view=`))!;
    assert.equal(rowsOf(page.main, urgent).length, 1);
    const bar =
      /<a href="([^"]+)" data-own-filters="[^"]+" aria-label="Open: (\d+)"/u.exec(
        page.main,
      );
    assert.ok(bar, 'the bar leads nowhere');
    const pressed = await get(unescaped(bar[1]!));
    assert.equal(rowsOf(pressed.main, urgent).length, Number(bar[2]));
    assert.match(
      pressed.main,
      /class="own-narrowed"[^>]*>All records · Status: Open /u,
    );
    // Rounds by day: a list is not kept to a day, so no bar pretends to.
    const byDay = page.main
      .split('Rounds by day</a>')[1]!
      .split('data-own-place=')[0]!;
    assert.doesNotMatch(byDay, /data-own-filters/u);
    assert.match(
      byDay,
      /A bar does not filter the list on this page, because the list cannot be kept to what the bars go by\./u,
    );
    assert.equal(page.main.match(/data-own-bars-apart/gu)?.length, 1);
  } finally {
    await w.act(w.ana, JOB, 'archive', other);
  }
});

test('framed-page-is-bare: a record in a frame of ours, and only there', async () => {
  const open = await get(recordPage(rounds[0]!));
  assert.match(open.policy, /frame-ancestors 'none'/u);
  const framed = await get(recordPage(rounds[0]!), FRAMED);
  assert.equal(framed.status, 200);
  assert.match(framed.policy, /frame-ancestors 'self'/u);
  assert.doesNotMatch(framed.policy, /'none'; frame|frame-src/u);
  assert.match(framed.main, /North/u);
  for (const away of [
    'class="sidebar"',
    'class="topbar"',
    'data-assistant',
    'class="shell-account',
    'data-time-clock',
    'data-guide',
    'localDemoActAs',
  ])
    assert.ok(!framed.html.includes(away), away);
  // Light or dark is remembered by it.
  assert.match(framed.html, /<nav hidden data-principal="[^"]+"/u);
  // The same body as on its own page, button for button.
  const buttons = (html: string) =>
    [...html.matchAll(/<button\b[^>]*>(?:(?!<\/button>).)*/gsu)].map(([one]) =>
      one.replace(/<[^>]+>/gu, '').trim(),
    );
  assert.ok(buttons(framed.main).includes('Leave'));
  assert.deepEqual(buttons(framed.main), buttons(open.main));
  for (const headers of [
    { 'sec-fetch-dest': 'iframe' },
    { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'same-origin' },
    { 'sec-fetch-site': 'same-origin' },
  ])
    assert.match(
      (await get(recordPage(rounds[0]!), headers as never)).policy,
      /frame-ancestors 'none'/u,
      JSON.stringify(headers),
    );
});

test('behind the sign-in: a frame of ours is answered, an ended session and the sign-in are not', async () => {
  const { runtime } = app;
  let session: 'open' | 'ended' | 'none' = 'open';
  const identityOrigin = 'https://identity.test';
  const server = createSurfaceRuntimeServer(
    runtime.entry,
    {
      queryGateway: runtime.queryGateway,
      operationGateway: runtime.operationGateway,
      operationMediation: runtime.operationMediation,
      heldRoles: runtime.heldRoles,
    } as never,
    undefined,
    undefined,
    {
      // As `erpTransport` answers: every answer of its own refuses each frame.
      staffTransport: (_request: IncomingMessage, response: ServerResponse) => {
        secureResponse(response);
        if (session === 'ended') throw new Error('refused');
        if (session === 'open')
          return Promise.resolve({ csrf: 'token-of-the-form', identityOrigin });
        response.end('<!doctype html><h1>Staff sign-in</h1>');
        return Promise.resolve(null);
      },
    } as never,
  );
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const ask = async (headers: Record<string, string>, body?: string) => {
    const response = await fetch(base + recordPage(rounds[0]!), {
      headers: { cookie: 'northstar-demo-actor=buyer', ...headers },
      ...(body !== undefined && {
        method: 'POST',
        body: new URLSearchParams(body),
      }),
    });
    return {
      status: response.status,
      policy: response.headers.get('content-security-policy') ?? '',
      html: await response.text(),
    };
  };
  try {
    const framed = await ask(FRAMED);
    assert.equal(framed.status, 200);
    assert.match(framed.policy, /frame-ancestors 'self'/u);
    // Every form of the frame has the session's own token.
    const forms = framed.html.match(/<form\b[^>]*method="post"[^>]*>/gu) ?? [];
    assert.ok(forms.length > 0);
    assert.equal(
      framed.html.match(/name="_csrf" value="token-of-the-form"/gu)?.length,
      forms.length,
    );
    // CARD-1: a script of every page looks for the button "Sign out"; the frame
    // itself has none.
    assert.doesNotMatch(
      framed.html.replace(/<script\b[\s\S]*?<\/script>/gu, ''),
      /signout|Manage sign-in/u,
    );
    assert.match((await ask({})).policy, /frame-ancestors 'none'/u);
    // A press without the token is refused, in a frame too.
    const pressed = await ask(FRAMED, 'compositionAction=x');
    assert.equal(pressed.status, 403);
    assert.match(pressed.policy, /frame-ancestors 'none'/u);
    for (const now of ['ended', 'none'] as const) {
      session = now;
      const refused = await ask(FRAMED);
      assert.match(refused.policy, /frame-ancestors 'none'/u, now);
      assert.doesNotMatch(refused.html, /North/u);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('what does not belong beside a page opens the whole window', async () => {
  for (const path of [
    '/',
    address(),
    '/?customize',
    `/?surface=${encodeURIComponent(LIST)}&${LIST_COMPANY}=${COMPANY}`,
    `${recordPage(rounds[0]!)}&customize=activation`,
    '/?recordApprovals',
    '/?guide',
  ]) {
    const { html, status } = await get(path, FRAMED);
    assert.equal(status, 200, path);
    assert.equal(
      unescaped(/data-own-away="([^"]*)"/u.exec(html)?.[1] ?? 'not away'),
      path,
    );
    assert.match(html, /target="_top"/u);
    assert.doesNotMatch(html, /North/u);
  }
  // A press is answered in the frame, and so is one that is refused.
  const press = await get(`${recordPage(rounds[0]!)}`, FRAMED, {
    compositionAction: 'northstar.app:action.none',
  });
  assert.match(press.policy, /frame-ancestors 'self'/u);
  assert.doesNotMatch(press.html, /class="sidebar"/u);
});

test('the page may hold a frame of ours alone, in one directive', async () => {
  const { policy } = await get(address());
  assert.equal(policy.match(/frame-src/gu)?.length, 1);
  assert.match(policy, /frame-src 'self'$/u);
  assert.match(policy, /frame-ancestors 'none'/u);
  assert.doesNotMatch((await get(recordPage(rounds[0]!))).policy, /frame-src/u);
});

test('one part that cannot be read says so, and the others stand', async () => {
  const { name } = await w.storedAt(rounds[0]!);
  await w.admin.query(
    `ALTER TABLE north_star_module.${name} RENAME TO ${name}_away`,
  );
  try {
    const { main, status, keys } = await get(address());
    assert.equal(status, 200);
    assert.match(main, /data-own-failed/u);
    assert.ok(
      keys.some((key) => key.includes(`${JOB}_list`)),
      keys.join(),
    );
    // Which one it is stands nowhere.
    for (const [failed] of main.matchAll(/<p[^>]*data-own-failed>[^<]*/gu))
      assert.doesNotMatch(failed, /Rounds|custom_rounds/u);
  } finally {
    await w.admin.query(
      `ALTER TABLE north_star_module.${name}_away RENAME TO ${name}`,
    );
  }
  assert.doesNotMatch((await get(address())).main, /data-own-failed/u);
});

test('the assistant is told the page and its company, however long the address is', async () => {
  const long = await get(
    address({
      [`at.${AT}`]: new URLSearchParams({ q: 'n'.repeat(200) }).toString(),
    }),
  );
  const tells = unescaped(/data-page-tells="([^"]+)"/u.exec(long.main)![1]!);
  assert.ok(tells.length < 400, String(tells.length));
  assert.equal(new URLSearchParams(tells).get('own'), YARD);
  assert.ok([...new URLSearchParams(tells).values()].includes(COMPANY));
});

test('the menu names a page only to who has a role of it', async () => {
  const anywhere = recordPage(rounds[0]!);
  assert.match(
    (await get(anywhere)).html,
    /data-nav-id="northstar\.app:page\.custom_yard"/u,
  );
  await w.holdsOnly(w.ben, { key: 'nobody', may: all });
  assert.doesNotMatch((await get(anywhere)).html, /page\.custom_/u);
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
});

test('every part a page can show is one of the listed kinds', () => {
  assert.ok(ownPageChoices({}).length === 0);
});
