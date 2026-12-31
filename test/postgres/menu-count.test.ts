// postgres-suite: postgres-879 (estimate 200 s)
/**
 * MENU-COUNT-1 over HTTP, on types a company made: whose rows a number in the
 * menu tells, when it is asked, and what happens when one cannot be counted.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { performance } from 'node:perf_hooks';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { HELPER } from '../helpers/first-page-fixture.js';
import {
  COMPANY,
  firstPageWorld,
  JOB,
  MACHINE,
  OFFICE,
  TECHNICIAN,
  technicianMay,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import {
  fullMenuRelease,
  JOBS,
  MACHINES,
  menuCountRelease,
  READY,
  ROUNDS,
} from '../helpers/menu-count-fixture.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let urgentJob: string;
const may = () => true;
const URGENT = `northstar.app:option.${JOB}_priority_high`;
before(async () => {
  w = await firstPageWorld('menu-count', menuCountRelease());
  await w.made(MACHINE, { name: 'Loader' });
  await w.round('North round', '2026-12-01');
  await w.round('South round', '2026-12-01');
  const job = (name: string, more: object, technician: string) =>
    w.made(JOB, { name, value: '1', ...more }, { technician });
  await job('Pump of Ben', {}, w.ben.worker);
  await job('Gate of Ana', {}, w.ana.worker);
  urgentJob = await job('Fence of Ana', { priority: URGENT }, w.ana.worker);
  // Two of the other company: they stand in no number of this one.
  for (const name of ['Wall', 'Roof'])
    await w.made(
      JOB,
      { name, value: '1', priority: URGENT },
      {},
      w.ana,
      w.companyB,
    );
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: menuCountRelease(),
  });
});
after(() => app?.close());

/** What Ben's browser gets. Each session is a sign-in of its own. */
const headers = { cookie: 'northstar-demo-actor=buyer' };
type Counts = Record<string, { text: string; full: string }>;
const ask = async (
  company: string | null = COMPANY,
  baseUrl = app.baseUrl,
  of: string | null = w.ben.principal,
) => {
  const response = await fetch(
    `${baseUrl}/?${new URLSearchParams({ menuCounts: '', ...(company && { company }) }).toString()}`,
    { headers: { ...headers, ...(of && { 'x-rain-menu-of': of }) } },
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/u);
  return (await response.json()) as { age: number; counts: Counts };
};
/** The person presses something: here a form nobody sent them. */
const press = async (baseUrl = app.baseUrl) => {
  const response = await fetch(`${baseUrl}/`, {
    method: 'POST',
    headers: {
      ...headers,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: '',
    redirect: 'manual',
  });
  await response.text();
};
const texts = async (company?: string | null) => {
  await press();
  const { counts } = await ask(company);
  return Object.fromEntries(
    Object.entries(counts).map(([entry, { text }]) => [entry, text]),
  );
};
/** A page of the company, with the menu in it. */
const HERE = `/?surface=${MACHINES}&northstar.app:parameter.${MACHINE}_list_legal_entity_scope=${COMPANY}`;
const page = async (path = HERE) => {
  const response = await fetch(app.baseUrl + path, { headers });
  const html = await response.text();
  assert.equal(response.status, 200, html.slice(0, 400));
  return html;
};
const kept = (html: string) =>
  /data-menu-counts-now="([^"]+)"/u.exec(html)?.[1];

test('each number is of the rows this person would see on opening that view', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  assert.deepEqual(await texts(), {
    [JOBS]: '3',
    [MACHINES]: '1',
    [ROUNDS]: '1',
    [READY]: '2',
  });
  // A technician is kept to their own jobs, and has no list of rounds.
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  assert.deepEqual(await texts(), { [JOBS]: '1' });
  // The helper has the same jobs; how urgent one is, is kept from them, so
  // nothing says that there is a number of urgent ones.
  await w.holdsOnly(w.ben, { key: HELPER, may });
  assert.deepEqual(await texts(), {
    [JOBS]: '1',
    [ROUNDS]: '1',
    [READY]: '2',
  });
});

test('a list that is not theirs to open gives no number, and no page tells of one', async () => {
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes('custom_rounds'),
  });
  const shown = await texts();
  assert.ok(!(READY in shown), 'a number of a list they may not open');
  assert.equal(shown[JOBS], '3');
  await press();
  const html = await page();
  assert.match(html, /data-menu-counts="/u);
  assert.equal(kept(html), undefined, 'the page waited for its numbers');
  assert.doesNotMatch(html, /menu-count-|"menuCounts"/u);
  // Whoever has no counted entry in their menu gets a page as without any.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !/custom_|item_/u.test(id),
  });
  assert.deepEqual(await texts(), {});
  assert.doesNotMatch(
    await page(`/?surface=northstar.app:surface.legal_entity_list`),
    /data-menu-counts="/u,
  );
});

test('a company has its own numbers, and one that is not theirs has none', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  assert.deepEqual(await texts(w.companyB), { [JOBS]: '2', [MACHINES]: '2' });
  assert.deepEqual(await texts('00000000-0000-4000-8000-000000000000'), {});
  // The right in the other company alone gives no number here.
  await w.holdsOnly(w.ben, { key: OFFICE, may: technicianMay });
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET legal_entity_id = $2
      WHERE principal_id = $1 AND revoked_at IS NULL`,
    [w.ben.principal, w.companyB],
  );
  assert.deepEqual(await texts(), {}, 'rows of a company that is not theirs');
  assert.equal((await texts(w.companyB))[JOBS], '2');
});

test('from page to page nothing is counted again, until this person presses something', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  await press();
  assert.equal((await ask()).counts[JOBS]?.text, '3');
  assert.match(kept(await page()) ?? '', /&quot;text&quot;:&quot;3&quot;/u);
  // Somebody else's record is told a little later, not on the next page.
  const more = await w.made(JOB, { name: 'Shed', value: '1' });
  assert.match(kept(await page()) ?? '', /&quot;text&quot;:&quot;3&quot;/u);
  // What the assistant's panel reads by itself on each page is no press.
  const panel = await fetch(`${app.baseUrl}/?assistant=employees`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: '{}',
  });
  await panel.text();
  assert.ok(kept(await page()), 'a page that asks for its panel is a press');
  await press();
  assert.equal(kept(await page()), undefined);
  assert.equal((await ask()).counts[JOBS]?.text, '4');
  // Another right: what was kept is of no use, although nobody pressed.
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  assert.equal(kept(await page()), undefined, 'numbers of an older right');
  assert.equal((await ask()).counts[JOBS]?.text, '1');
  await w.act(w.ana, JOB, 'archive', more);
});

test('a page somebody else left open in this browser gets no number of this person', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  assert.match(
    await page(),
    new RegExp(`data-principal="${w.ben.principal}"`, 'u'),
  );
  assert.ok((await ask()).counts[JOBS]);
  // Neither those that are kept nor any that would be counted.
  for (const again of [false, true]) {
    if (again) await press();
    for (const of of [w.ana.principal, null])
      assert.deepEqual((await ask(COMPANY, app.baseUrl, of)).counts, {});
  }
});

test('zero is told where the company asked for it, and nowhere else', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  await w.act(w.ana, JOB, 'archive', urgentJob);
  const shown = await texts();
  assert.ok(!(MACHINES in shown));
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  const [own] = (await w.list(w.ben, JOB)).records;
  await w.act(w.ana, JOB, 'archive', own!.recordId);
  assert.deepEqual(await texts(), { [JOBS]: '0' });
});

test('one that fails or takes too long shows no number, and keeps none of the others', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  const { name } = await w.storedAt(await w.round('West round', '2026-12-01'));
  const away = (from: string, to: string) =>
    w.admin.query(`ALTER TABLE north_star_module.${from} RENAME TO ${to}`);
  await away(name, 'menu_count_away');
  try {
    assert.deepEqual(await texts(), { [JOBS]: '1', [ROUNDS]: '1' });
  } finally {
    await away('menu_count_away', name);
  }
  assert.equal((await texts())[READY], '3');
  // Somebody holds the table: the count of it ends by itself.
  const holder = await w.admin.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(
      `LOCK TABLE north_star_module.${name} IN ACCESS EXCLUSIVE MODE`,
    );
    const from = performance.now();
    const shown = await texts();
    const took = performance.now() - from;
    assert.deepEqual(shown, { [JOBS]: '1', [ROUNDS]: '1' });
    assert.ok(took < 8_000, `${String(took)} ms`);
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
});

test('the numbers of a menu need one connection at a time', async () => {
  await press();
  const { counts } = await onPoolOfOne('the numbers of the menu', () => ask());
  assert.equal(counts[JOBS]?.text, '1');
  assert.equal(counts[ROUNDS]?.full, '1');
});

test('a press that is held open costs a menu of twelve none of its numbers, nor does a talk with the assistant', async () => {
  const world = await firstPageWorld('menu-count-full', fullMenuRelease());
  await world.holdsOnly(world.ben, { key: OFFICE, may });
  const talk = new AbortController();
  const full = await startComposedApplication({
    databaseUrl: world.world.databaseUrl,
    port: 0,
    tenantSlug: world.world.tenantSlug,
    compiledApplication: fullMenuRelease(),
    // It thinks for as long as the test runs. A run that goes on without its
    // page (batch 293) is waited for at the close, so it ends with the talk.
    assistantModel: () =>
      new Promise((_, ends) => {
        talk.signal.addEventListener('abort', () => {
          ends(new Error('the test is over'));
        });
      }),
  });
  /** All numbers of the menu, asked anew, and how long they took. */
  const menu = async () => {
    await press(full.baseUrl);
    const from = performance.now();
    const { counts } = await ask(COMPANY, full.baseUrl, world.ben.principal);
    assert.equal(Object.keys(counts).length, 12, JSON.stringify(counts));
    return performance.now() - from;
  };
  try {
    await menu();
    const alone = await menu();
    const held = request(full.baseUrl, {
      method: 'POST',
      headers: { ...headers, 'content-length': '5' },
    });
    held.on('error', () => undefined);
    held.flushHeaders();
    await once(held, 'socket');
    await new Promise((sent) => setTimeout(sent, 200));
    const beside = await menu();
    // Thirteen questions that each stood back would take 3.9 seconds more.
    assert.ok(
      beside >= 300 && beside < alone + 2_000,
      `${String(beside)} ms, ${String(alone)} alone`,
    );
    held.destroy();
    const answer = await fetch(`${full.baseUrl}/?assistant=ask`, {
      method: 'POST',
      headers: {
        ...headers,
        origin: full.baseUrl,
        'x-northstar-assistant': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'How many jobs?', page: HERE.slice(1) }),
      signal: talk.signal,
    });
    assert.equal(answer.status, 200);
    const stream = answer.body!.getReader();
    const first = new TextDecoder().decode((await stream.read()).value);
    assert.match(first, /"type":"conversation"/u);
    const during = await menu();
    assert.ok(during < alone + 2_000, `${String(during)} ms beside a talk`);
  } finally {
    talk.abort();
    await full.close();
  }
});
