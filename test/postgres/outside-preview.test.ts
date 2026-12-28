// postgres-suite: postgres-835 (estimate 300 s)
/**
 * OUTSIDE-1, slice 2 and 3, over HTTP: which records a page for people outside
 * shows, looked at by staff before anybody else can. The record types are made
 * up in the test; the item is one of the shipped application.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  outsidePagesOf,
  outsideViewsOf,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  jobsView,
  machinesView,
  onTheSite,
  SITE,
  viewIdOf,
} from '../helpers/outside-fixture.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  entity,
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  roleReadsRelease,
  shop,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

type Json = Record<string, unknown>;
const ITEM_SITE = field('custom_item_show_on_the_site');
/** A role the design hides nothing from. */
const OFFICE = 'mechanic-driver';
const itemsView = {
  kind: 'declareOutsideView',
  entity: entity('item'),
  audience: 'everyone',
  title: 'What we sell',
  onlyWhen: ITEM_SITE,
  fields: [field('item_name')],
};
const store = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'everyone',
  title: 'Our machines',
  opensFirst: 'yes',
  texts: ['# Machines for a day\nAsk us for the days you need.'],
  parts: [
    'text 1',
    `cards ${viewIdOf(now, 'What we rent')}`,
    `table ${viewIdOf(now, 'What we sell')}`,
  ],
});
const mine = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'customer',
  title: 'Your account',
  parts: [
    `table ${viewIdOf(now, 'Your jobs')}`,
    `page ${outsidePagesOf(now)[0]!.pageId}`,
  ],
});
const CHANGES = [
  onTheSite,
  { ...onTheSite, entity: entity('item') },
  machinesView,
  itemsView,
  jobsView,
  store,
  mine,
  // The technician is kept to their own jobs, and from the yes of the site.
  ownJobs,
  hide(MACHINE, SITE),
];
const { authored } = shop(...CHANGES);
const release = roleReadsRelease(...CHANGES);
const pageId = (title: string) =>
  outsidePagesOf(authored).find((one) => one.title === title)!.pageId;
const viewId = (title: string) =>
  outsideViewsOf(authored).find((one) => one.title === title)!.viewId;

/** The column a field is stored in, as the release says it. */
const storedColumn = (fieldId: string): string => {
  for (const { canonicalBytes } of parseCompiledApplication(release).application
    .compiled.bundle.artifacts) {
    const found = new RegExp(
      `"canonicalId":"${fieldId}"[^}]*"objectKind":"column","physicalName":"(\\w+)"`,
      'u',
    ).exec(new TextDecoder().decode(canonicalBytes));
    if (found) return found[1]!;
  }
  throw new Error(`${fieldId} is stored nowhere`);
};

let w: Awaited<ReturnType<typeof roleReadsWorldOf>>;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
before(async () => {
  w = await roleReadsWorldOf('outside-preview', release);
  for (const [name, site] of [
    ['Loader', true],
    ['Digger <b>', true],
    ['Broken crane', false],
    ['Forgotten saw', undefined],
  ] as const)
    await w.made(MACHINE, {
      name,
      sell_price: '1250',
      purchase_price: '777',
      ...(site !== undefined && { show_on_the_site: site }),
    });
  const gone = await w.made(MACHINE, { name: 'Sold', show_on_the_site: true });
  const archived = await w.act(w.ana, MACHINE, 'archive', gone);
  assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
  for (const [name, technician, done] of [
    ['Fence', w.ben.worker, true],
    ['Gate', w.ben.worker, false],
    ['Roof', w.ana.worker, true],
    ['Nobody', null, true],
  ] as const) {
    const id = await w.made(
      JOB,
      { name, value: '80' },
      technician ? { technician } : {},
    );
    if (!done) continue;
    const { rows } = await w.admin.query<{ id: string }>(
      `SELECT value->>'operationId' AS id FROM jsonb_array_elements($1::jsonb) value WHERE value->>'label' = 'Finish'`,
      [JSON.stringify(authored.operations)],
    );
    const finished = await w.act(
      w.ana,
      JOB,
      rows[0]!.id.split(`${JOB}_`)[1]!,
      id,
    );
    assert.equal(finished.outcome, 'succeeded', JSON.stringify(finished));
  }
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(() => app?.close());

/** Ben looks at a page or at a view. */
const look = async (outside: string, more: Record<string, string> = {}) => {
  const response = await fetch(
    `${app.baseUrl}/?${new URLSearchParams({ outside, ...more }).toString()}`,
    {
      headers: { cookie: 'northstar-demo-actor=buyer' },
      redirect: 'manual',
    },
  );
  const html = await response.text();
  return {
    status: response.status,
    html,
    names: [...html.matchAll(/<h3>([^<]*)<\/h3>|<tr><td>([^<]*)<\/td>/gu)]
      .map(([, card, row]) => card ?? row!)
      .sort(),
  };
};
const all = { key: OFFICE, may: () => true };

test('a page for everyone shows what has the yes, and nothing else of it', async () => {
  await w.holdsOnly(w.ben, all);
  const page = await look(pageId('Our machines'));
  assert.equal(page.status, 200, page.html.slice(0, 600));
  assert.deepEqual(page.names, ['Digger &lt;b&gt;', 'Loader']);
  assert.match(page.html, /<h1>Machines for a day<\/h1>/u);
  assert.match(page.html, /1,250\.00|1250/u);
  assert.doesNotMatch(page.html, /777|Broken crane|Forgotten saw|Sold/u);
  assert.match(page.html, /Nobody outside can open this page/u);
  assert.ok(page.html.includes('href="/?customize"'));
  // The items are there too, and none has the yes.
  assert.match(page.html, /What we sell[\s\S]*There is nothing here/u);
  // It is a page of its own: no menu, no form, no script.
  assert.doesNotMatch(page.html, /<form|<script|surface-slot/u);
});

test('a type of all companies is shown by the same view', async () => {
  const column = storedColumn(ITEM_SITE);
  const { rows } = await w.admin.query<{ table: string }>(
    `SELECT table_name AS table FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = $1`,
    [column],
  );
  assert.equal(rows.length, 1, JSON.stringify(rows));
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    await client.query(
      `UPDATE north_star_module.${rows[0]!.table} SET ${column} = true`,
    );
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const { names, html } = await look(viewId('What we sell'));
  assert.ok(names.length > 0, html.slice(-1500));
});

test('a customer page asks whose it is, and then shows that one alone', async () => {
  const asked = await look(pageId('Your account'));
  assert.deepEqual(asked.names, []);
  assert.match(asked.html, /choose whose page to look at/u);
  assert.match(asked.html, />Ben Okafor worker/u);
  const choices = [
    ...asked.html.matchAll(/href="([^"]*customer=([^"&]+)[^"]*)"/gu),
  ].map(([, , id]) => id);
  // A job of nobody offers nobody, and one that is not done says nothing.
  assert.deepEqual(
    [...new Set(choices)].sort(),
    [w.ana.worker, w.ben.worker].sort(),
  );
  const ben = await look(pageId('Your account'), { customer: w.ben.worker });
  assert.deepEqual(ben.names, ['Fence']);
  assert.match(ben.html, /aria-current="true">Ben Okafor worker/u);
  // The button to the next page keeps whose page it is.
  assert.match(
    ben.html,
    new RegExp(`outside-button" href="[^"]*customer=${w.ben.worker}`, 'u'),
  );
  const nobody = await look(pageId('Your account'), {
    customer: '00000000-0000-4000-8000-000000000009',
  });
  assert.deepEqual(nobody.names, []);
});

test('looking never shows a person more than they may see', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
  // Kept to their own jobs: the other customer is not there.
  const asked = await look(pageId('Your account'));
  assert.ok(asked.html.includes(`customer=${w.ben.worker}`));
  assert.ok(!asked.html.includes(w.ana.worker));
  const other = await look(pageId('Your account'), {
    customer: w.ana.worker,
  });
  assert.deepEqual(other.names, []);
  // The yes is kept from them, so what has it would tell them.
  const machines = await look(viewId('What we rent'));
  assert.deepEqual(machines.names, []);
  assert.match(machines.html, /cannot be shown just now/u);
  // Whoever may not open the type gets nothing, and no wrong nothing.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(`custom_machines`),
  });
  const closed = await look(viewId('What we rent'));
  assert.deepEqual(closed.names, []);
  assert.match(closed.html, /cannot be shown just now/u);
  assert.equal((await look('northstar.app:outside_page.none')).status, 404);
});

test('a page needs one database connection at a time', async () => {
  await w.holdsOnly(w.ben, all);
  const page = await onPoolOfOne('a page for outsiders', () =>
    look(pageId('Our machines')),
  );
  assert.equal(page.names.length > 1, true);
});
