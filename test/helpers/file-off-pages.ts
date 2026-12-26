/**
 * FILE-OFF-1 on the pages, by clicking: Ben adds two photos, takes one off
 * with a reason and puts it back; Ana does the same with a file of the panel;
 * what holds a file is said in words.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

import { chromium, type Page } from '@playwright/test';

import { COMPANY, type FileOffWorld, NS, PIXEL } from './file-off-world.js';

type Target = Awaited<ReturnType<FileOffWorld['record']>>;

const addressOf = (w: FileOffWorld, { surfaceId, recordId }: Target) => {
  const url = new URL('/', w.app.baseUrl);
  const local = surfaceId.slice(`${NS}surface.`.length, -'_detail'.length);
  url.searchParams.set('surface', surfaceId);
  url.searchParams.set('record', recordId);
  url.searchParams.set(
    `${NS}parameter.${local}_get_legal_entity_scope`,
    COMPANY,
  );
  return url;
};

/** Closed, a record's page is as before: no section and no word of it. */
export async function closedPage(w: FileOffWorld, at: Target) {
  const page = await fetch(addressOf(w, at), {
    headers: { cookie: 'northstar-demo-actor=manager' },
  });
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /data-documents=/u);
  assert.doesNotMatch(html, /<section[^>]* data-files-off/u);
}

export async function clickedPages(w: FileOffWorld) {
  const browser = await chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
  });
  const as = async (actor: string, at: Target): Promise<Page> => {
    const context = await browser.newContext();
    await context.addCookies([
      { name: 'northstar-demo-actor', value: actor, url: w.app.baseUrl },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(addressOf(w, at).href);
    return page;
  };
  try {
    const at = await w.record('Repairs', 'J-15');
    const ben = await as('buyer', at);
    const off = ben.locator('section[data-files-off]');
    const tiles = ben.locator('[data-files-grid] [data-file-link]');
    assert.equal(await off.isVisible(), false, 'nothing was taken off yet');
    await ben.locator('[data-files-input]').setInputFiles(
      ['front.png', 'plate.png'].map((name) => ({
        name,
        mimeType: 'image/png',
        buffer: PIXEL,
      })),
    );
    await ben.getByRole('button', { name: 'Take off plate.png' }).click();
    assert.match(await off.innerText(), /Why is “plate\.png” taken off\?/u);
    await off.getByRole('textbox').fill('wrong machine');
    await off.getByRole('button', { name: 'Take off', exact: true }).click();
    await off.getByRole('link', { name: 'Open plate.png' }).waitFor();
    await ben.waitForFunction(
      () =>
        document.querySelectorAll('[data-files-grid] [data-file-link]')
          .length === 1,
    );
    assert.match(
      await off.innerText(),
      /taken off by Ben Okafor: wrong machine/u,
    );
    assert.equal(await tiles.getAttribute('data-file-name'), 'front.png');

    // Ana reads it too, opens the file from there and puts it back.
    const ana = await as('manager', at);
    const seen = ana.locator('section[data-files-off]');
    const link = seen.getByRole('link', { name: 'Open plate.png' });
    const opened = await ana.request.get((await link.getAttribute('href'))!);
    assert.deepEqual(await opened.body(), PIXEL);
    await seen.getByRole('button', { name: 'Put back plate.png' }).click();
    await ana.waitForFunction(
      () =>
        document.querySelectorAll('[data-files-grid] [data-file-link]')
          .length === 2,
    );
    assert.match(await seen.innerText(), /put back by Ana Ruiz/u);

    // Ben's page is an old one now: he is told, and sees what stands.
    await off.getByRole('button', { name: 'Put back plate.png' }).click();
    await off.getByText('Somebody changed this file a moment ago').waitFor();
    assert.match(await off.innerText(), /put back by Ana Ruiz/u);

    // A file without a place of its own, and an invoice that holds it.
    const bill = await w.invoice();
    await w.owner.at(bill.at).add('front.png', false);
    const number = await bill.issue();
    const sheet = await as('manager', bill.at);
    await sheet.locator('details[data-documents] > summary').click();
    await sheet.getByRole('button', { name: 'Take off front.png' }).click();
    const held = sheet.locator('section[data-files-off]');
    await held.getByRole('textbox').fill('not this one');
    await held.getByRole('button', { name: 'Take off', exact: true }).click();
    await held
      .getByText(`“front.png” stays: invoice ${number} was issued with it.`)
      .waitFor();
    await held.getByRole('button', { name: 'Keep it' }).click();
    assert.equal(await held.isVisible(), false);
  } finally {
    await browser.close();
  }
}
