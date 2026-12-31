// postgres-suite: postgres-900 (estimate 280 s)
/**
 * ARRANGE-MENU-1 by clicking, in a real browser on the running application: a
 * company arranges its menu with lists of its own types and a page of its own,
 * reads what changes, approves it, meets it, and takes it back. Jobs, rounds
 * and machines are types a company made; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  arrangedMenu,
  ownPagesOf,
} from '../../packages/canonical-model/src/index.js';
import {
  COMPANY,
  firstPageWorld,
  JOB,
  MACHINE,
  OFFICE,
  PART,
  ROUND,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import {
  MORE,
  officeRole,
  surface,
  TRADES,
} from '../helpers/first-page-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { roleReadsRelease, shop } from '../helpers/role-reads-fixture.js';

const JOBS = surface(`${JOB}_list`);
const ROUNDS = surface(`${ROUND}_list`);
const MACHINES = surface(`${MACHINE}_list`);
const counter = {
  kind: 'declareFirstPage',
  title: 'Counter',
  roles: [OFFICE],
  parts: [PART.jobs],
};
const BASE = [...TRADES, ...MORE, officeRole, counter];
const release = roleReadsRelease(...BASE);
const design = shop(...BASE).authored;
const DESK = ownPagesOf(design)[0]!.pageId;
const [WAY] = arrangedMenu(design).toCustomize as [string];

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
before(async () => {
  w = await firstPageWorld('arrange-menu-clicks', release);
  await w.made(MACHINE, { name: 'Loader' });
  await w.made(JOB, { name: 'Pump', value: '1' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(20_000);
});
after(async () => {
  await clicks?.close();
  await app?.close();
});

const signIn = (actor: 'manager' | 'buyer') =>
  clicks.page
    .context()
    .addCookies([
      { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
    ]);
interface Menu {
  readonly top: readonly string[];
  readonly groups: readonly {
    readonly name: string;
    readonly links: readonly string[];
  }[];
}
/** The menu as somebody reads it: its groups, each with its links. As text: a
 * function of this file would name helpers the page has not. */
const menu = async (): Promise<Menu> => {
  await clicks.page.goto(app.baseUrl);
  return await clicks.page.evaluate<Menu>(`(() => {
    const links = (node) => [...node.querySelectorAll('a[data-nav-id]')].map((one) => one.dataset.navId);
    const tree = document.querySelector('.navigation-tree');
    return {
      top: [...tree.children].flatMap((one) => one.querySelector('details') ? [] : links(one)),
      groups: [...tree.querySelectorAll('details.navigation-group')].map((one) => ({
        name: one.querySelector('.nav-group-label').textContent.trim(),
        links: links(one),
      })),
    };
  })()`);
};
const open = async () => {
  const { page } = clicks;
  await signIn('manager');
  await page.goto(`${app.baseUrl}/?customize`);
  const form = page.locator('form', {
    has: page.locator('input[name="changeKind"][value="declareMenu"]'),
  });
  await form.getByRole('button', { name: 'Continue' }).click();
  await page.locator('[data-places]:not([hidden])').waitFor();
};
const thing = (id: string) =>
  clicks.page.locator(`[data-places-thing="${id}"]`);
const stands = async (id: string, place: string) =>
  await thing(id).locator('select').selectOption({ label: place });
const publish = async (says: readonly RegExp[]) => {
  const { page } = clicks;
  await page.waitForLoadState('load', { timeout: 180_000 });
  const read = await page.locator('main').innerText();
  for (const words of says) assert.match(read, words);
  for (const step of ['Approve', 'Activate now']) {
    await page
      .getByRole('button', { name: step, exact: true })
      .first()
      .click({ timeout: 180_000 });
    await page.waitForLoadState('load', { timeout: 180_000 });
  }
};
let first: Awaited<ReturnType<typeof menu>>;

test('a company arranges its menu by clicks and by keys, and a person meets it', async () => {
  const { page } = clicks;
  await signIn('buyer');
  first = await menu();
  await open();
  // A suggestion is a filled-in form; it is changed like any other.
  await page.getByRole('button', { name: 'Suggest a menu' }).click();
  await page.getByText('A suggestion. Change it as you like.').waitFor({
    state: 'attached',
  });
  await page
    .getByRole('button', { name: 'Begin again from the menu of now' })
    .click();
  // By keys alone: a new group, its name, and a list put into it.
  await page.getByRole('button', { name: 'New group' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Workshop');
  await thing(MACHINES).locator('select').focus();
  await stands(MACHINES, 'Workshop');
  await stands(JOBS, 'Workshop');
  await stands(DESK, 'Workshop');
  await thing(JOBS).getByRole('button', { name: 'Move Jobs up' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(
    await page.evaluate<string>(
      "document.activeElement.getAttribute('data-way')",
    ),
    'down',
    'the keyboard lost its place',
  );
  await stands(ROUNDS, 'No link');
  const preview = page.locator('[data-places-preview]');
  assert.match(
    await preview.innerText(),
    /Workshop\s+Jobs\s+Machines\s+Counter/u,
  );
  assert.match(await preview.innerText(), /Leaves the menu: Rounds\./u);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/form.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Draft change' }).click();
  await publish([
    /Now under “Workshop”: “Jobs”, “Machines”, “Counter”/u,
    /No link in the menu any more, for everybody: “Rounds”\. This is no right/u,
  ]);
  await signIn('buyer');
  const now = await menu();
  const group = now.groups.at(-1)!;
  assert.deepEqual(group, {
    name: 'Workshop',
    links: [JOBS, MACHINES, DESK],
  });
  const all = [...now.top, ...now.groups.flatMap(({ links }) => links)];
  assert.ok(!all.includes(ROUNDS));
  // Everything else stands where it stood, once.
  assert.equal(new Set(all).size, all.length);
});

test('hiding is no right: address, search and choice of a record work as before', async () => {
  const { page } = clicks;
  await w.made(ROUND, { name: 'North round' });
  await page.goto(
    `${app.baseUrl}/?surface=${ROUNDS}&northstar.app:parameter.${ROUND}_list_legal_entity_scope=${COMPANY}`,
  );
  await page.getByRole('link', { name: 'North round' }).first().click();
  await page.getByRole('heading', { name: 'North round' }).first().waitFor();
  // A list that this person may not open is not in the menu, whoever placed it.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id: string) => !id.includes(MACHINE),
  });
  const now = await menu();
  assert.ok(!now.groups.some(({ links }) => links.includes(MACHINES)));
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
});

test('a group is renamed on a phone, and the way back to Customize holds', async () => {
  const { page } = clicks;
  await page.setViewportSize({ width: 390, height: 800 });
  await open();
  assert.ok(
    await page.evaluate<boolean>(
      'document.documentElement.scrollWidth <= window.innerWidth + 1',
    ),
    'the form is wider than a phone',
  );
  const way = thing(WAY);
  assert.match(await way.innerText(), /it is how you open Customize/u);
  assert.ok(await way.locator('option', { hasText: 'No link' }).isDisabled());
  await page
    .locator('fieldset[data-places-group]', { has: thing(JOBS) })
    .getByLabel('Name', { exact: true })
    .fill('Yard work');
  await page.getByRole('button', { name: 'Draft change' }).click();
  await publish([/“Workshop” is now called “Yard work”/u]);
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal((await menu()).groups.at(-1)!.name, 'Yard work');
  assert.ok((await menu()).groups.some(({ links }) => links.includes(WAY)));
});

test('five links or fewer are drawn as they are arranged', async () => {
  const { page } = clicks;
  await open();
  const keep = new Set([WAY, JOBS, MACHINES]);
  for (const id of arrangedMenu(design).entries.keys()) {
    if (keep.has(id)) continue;
    const select = thing(id).locator('select');
    if (!(await select.locator('option[value="off"]').isDisabled()))
      await select.selectOption('off');
  }
  await page.getByRole('button', { name: 'Draft change' }).click();
  await publish([/No link in the menu any more/u]);
  const now = await menu();
  const all = [...now.top, ...now.groups.flatMap(({ links }) => links)];
  assert.deepEqual([...all].sort(), [...keep].sort());
});

test('the company takes the menu as it comes, and it is that of the beginning', async () => {
  await open();
  await clicks.page
    .getByRole('button', { name: 'Take the menu as it comes' })
    .click();
  await publish([/again as it comes/u]);
  await signIn('buyer');
  assert.deepEqual(await menu(), first);
});
