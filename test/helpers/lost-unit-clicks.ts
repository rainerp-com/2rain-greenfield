/**
 * LOST-UNIT-1B in a real browser: a person reports a hired unit lost on the
 * order's own page, reads every figure, says yes, finds the invoice and what
 * the later order says, and takes it all back.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

import { chromium, type Page } from '@playwright/test';

import type { LostWorld } from './lost-unit-world.js';
import { at } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

export async function lostBrowser(baseUrl: string) {
  const browser = await chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
  });
  const context = await browser.newContext();
  await context.addCookies([
    { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const said = async () =>
    (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
  const press = async (name: string | RegExp, timeout = 180_000) => {
    const button = page
      .locator('main')
      .locator('button, a')
      .filter({
        visible: true,
        hasText:
          typeof name === 'string'
            ? new RegExp(`^\\s*${name}\\s*$`, 'u')
            : name,
      })
      .first();
    await button.waitFor().catch(async () => {
      assert.fail(`no ${String(name)}: ${(await said()).slice(0, 2500)}`);
    });
    await button.click({ timeout });
    await page.waitForLoadState('load', { timeout });
    return said();
  };
  const open = async (type: string, recordId: string) => {
    await page.goto(`${baseUrl}/?surface=northstar.app:surface.${type}_list`);
    await page.locator(`main a[href*="${recordId}"]`).first().click();
    await page.waitForLoadState('load');
    return said();
  };
  return { browser, page, said, press, open, baseUrl };
}
export type LostBrowser = Awaited<ReturnType<typeof lostBrowser>>;

/** The owner says in Customize what “Undo report lost” takes back. */
export async function chooseUndo({ page, said, press, baseUrl }: LostBrowser) {
  // The choices of a design this large take their time, as the presses below do.
  await page.goto(`${baseUrl}/?customize`, { timeout: 180_000 });
  const form = page.locator('form', {
    has: page.locator('legend', {
      hasText: 'A move on Rental orders also does a step on a linked record',
    }),
  });
  await form.evaluate((element) => {
    for (let up: Element | null = element; up; up = up.parentElement)
      if (up instanceof HTMLDetailsElement) up.open = true;
  });
  await form
    .locator('select[name="move"]')
    .selectOption({ label: 'Undo report lost · Lost → Agreed' });
  await form
    .locator('select[name="step"]')
    .selectOption({ label: 'Take back Report lost, after Undo report lost' });
  await form
    .getByRole('button', { name: 'Review linked step' })
    .click({ timeout: 180_000 });
  await page.waitForLoadState('load');
  assert.match(await said(), /It takes back, all of it or none/u);
  // The yes tries every act of the new version on the database first: 75 s on a
  // quiet machine for this design, and more than 180 s on a busy one.
  await press('Approve', 600_000);
  await press('Activate now');
}

export async function lostJourney(
  w: LostWorld,
  { page, press, open }: LostBrowser,
  shot?: (page: Page, name: string) => Promise<void>,
) {
  const unit = await w.unit('Loader 1');
  const rental = await w.out('Hire 1', unit, 10);
  const later = await w.agreedRental(w.make, 'Later hire', at(20), at(25));
  await w.book(later, unit, at(20), at(25));
  const stock = await w.stock();
  const known = new Set<unknown>((await w.bills()).map(({ id }) => id));

  await open(TYPES.rental, rental);
  await press('Report lost');
  await page.getByLabel('Lost on').fill(w.day(-3));
  await shot?.(page, 'asked');
  const read = await press(/^\s*(?:Review|Continue|Next)/u);
  await shot?.(page, 'review');
  for (const words of [
    /Loader 1 is out since/u,
    /It is booked for later: Rental orders Later hire/u,
    /11825\.00/u,
    /9400\.00/u,
    /Loader 1 11,300\.00 CAD/u,
    /25\.00 CAD/u,
    /weekly rate 400\.00 \+ daily rate 100\.00.* 500\.00 CAD/u,
    /do Write off on what is booked\. Fleet units Loader 1 becomes “Lost”/u,
    /add a line for it to Losses/u,
  ])
    assert.match(read, words);
  assert.deepEqual(await w.stock(), stock, 'the review moved it');
  await press(/^\s*Confirm/u);
  assert.equal(await w.state(TYPES.rental, rental), 'lost');
  const done = await open(TYPES.rental, rental);
  await shot?.(page, 'done');
  assert.match(done, /“Undo report lost” takes all of it back at once/u);
  assert.match(done, /Fleet unit is lost: Loader 1 was out from/u);
  assert.match(
    await open(TYPES.rental, later),
    /Needs another Fleet unit: Loader 1 is lost/u,
  );
  await shot?.(page, 'later');
  const [bill] = await w.bills(known);
  assert.equal(Number(bill!.total), 11825);
  assert.match(await open(TYPES.invoice, bill!.id), /11,?825\.00/u);

  await open(TYPES.rental, rental);
  const back = await press('Undo report lost');
  await shot?.(page, 'undo');
  assert.match(back, new RegExp(`${bill!.number!} is made void`, 'u'));
  await press(/^\s*Confirm/u);
  assert.equal(await w.state(TYPES.rental, rental), 'agreed');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
  assert.deepEqual(await w.stock(), stock);
  assert.equal((await w.bills(known))[0]!.state, 'void');
}
