import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';
import {
  renderReferenceControl,
  renderReferenceLookup,
} from '../../apps/web/src/editor-controls.js';
import { buttonMenu } from '../../apps/web/src/page-look.js';
import { SURFACE_CLIENT_SCRIPT } from '../../apps/web/src/surface-client.js';

// SMALL-FIXES-269. The page's script is its last element, so on a slow line a
// person can type in a reference picker before the script has started: the
// `input` event is gone, and nothing else began a search. The server here sends
// the real control, holds the script back until the test has typed, and counts
// the searches.

const ROW = 'row-1';
const FIELD = 'northstar.app:field.order_customer';
type Context = Parameters<typeof renderReferenceLookup>[0];
const context = (
  lookup: { term: string; names: readonly string[] } | null,
  focus = '',
): Context =>
  ({
    row: { id: ROW, values: {} },
    field: {
      fieldId: FIELD,
      label: 'Customer',
      reference: { labelFieldIds: ['name'], detailFieldIds: [] },
    },
    noun: 'Customers',
    focus,
    generation: 0,
    seq: 0,
    selected: null,
    createOffered: false,
    lookup: lookup && {
      term: lookup.term,
      records: lookup.names.map((name, at) => ({
        recordId: `00000000-0000-4000-8000-00000000000${String(at)}`,
        values: { name },
      })),
      queryContinues: false,
      displayLimitReached: false,
    },
  }) as unknown as Context;

/** One picker, focused by the page when `focused`; the script waits. */
async function served(
  shown: { term: string; names: readonly string[] } | null,
  run: (page: Page, start: () => void, searches: string[]) => Promise<void>,
) {
  const searches: string[] = [];
  let held: ServerResponse | undefined;
  const server = createServer((request: IncomingMessage, response) => {
    if (request.method !== 'POST') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      const control = renderReferenceControl(context(shown));
      response.write(
        `<!doctype html><html lang="en"><head><title>Order</title><link rel="icon" href="data:,"></head><body><form id="draft-editor-form" method="post" action="/edit"></form>${control}<p id="draft-editor-live"></p>`,
      );
      held = response;
      return;
    }
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      const term =
        new URLSearchParams(body).get(`draftSearch:${ROW}:${FIELD}`) ?? '';
      searches.push(term);
      const html = renderReferenceLookup(
        context({ term, names: ['Alpine Office Supply'] }),
      );
      const id = /id="([^"]+)"/u.exec(html)![1]!;
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-rain-fragment': 'fragment',
      });
      response.end(`<template data-fragment-target="${id}">${html}</template>`);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: ['--no-proxy-server'],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    await page.goto(
      `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`,
      { waitUntil: 'commit' },
    );
    await run(
      page,
      () =>
        held!.end(`<script>${SURFACE_CLIENT_SCRIPT}</script></body></html>`),
      searches,
    );
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

const started = (page: Page) =>
  page.locator('body[data-reference-enhanced]').waitFor();

test('text typed in a picker before the page has started is searched for, and the list opens', async () => {
  await served(null, async (page, start, searches) => {
    const box = page.getByRole('combobox', { name: 'Customer' });
    await box.fill('Alpine');
    start();
    await started(page);
    await expect(
      page.getByRole('option', { name: 'Alpine Office Supply' }),
      'the list never opens for what was typed before the page started',
    ).toBeVisible({ timeout: 5_000 });
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    assert.deepEqual(searches, ['Alpine']);
  });
});

test('a picker nobody typed in, or whose answer is on the page, begins no search at the start', async () => {
  await served(null, async (page, start, searches) => {
    await page.getByRole('combobox', { name: 'Customer' }).focus();
    start();
    await started(page);
    await page.waitForTimeout(400);
    assert.deepEqual(searches, []);
  });
  // The answer of an ordinary search is on the page already.
  await served(
    { term: 'Alp', names: ['Alpine Office Supply'] },
    async (page, start, searches) => {
      const box = page.getByRole('combobox', { name: 'Customer' });
      await box.focus();
      start();
      await started(page);
      await page.waitForTimeout(400);
      await expect(box).toHaveAttribute('aria-expanded', 'true');
      assert.deepEqual(searches, []);
    },
  );
});

test('a menu that opens closes the others, never the one it stands in', async () => {
  const browser = await chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: ['--no-proxy-server'],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    const menu = (label: string, inside: string) =>
      buttonMenu(inside, { menuId: label, label: { text: label } } as never);
    // One beside the other, one inside it, the account's, and a fold of the page.
    await page.setContent(
      `<!doctype html><html lang="en"><head><title>Kiln</title></head><body>${menu('Send', '<button>Mail</button>')}${menu(
        'More',
        menu('Inner', '<button>Copy</button>'),
      )}<details class="shell-account"><summary>Account</summary><div class="shell-account__menu"><details><summary>Diagnostics</summary><p>Fence</p></details></div></details><details open><summary>Notes</summary><p>Kept open</p></details><script>${SURFACE_CLIENT_SCRIPT}</script></body></html>`,
    );
    const open = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('details[open] > summary')].map((one) =>
          one.textContent.replace('▾', ''),
        ),
      );
    for (const [press, stand] of [
      ['Send', ['Send', 'Notes']],
      ['More', ['More', 'Notes']],
      ['Inner', ['More', 'Inner', 'Notes']],
      ['Account', ['Account', 'Notes']],
      ['Diagnostics', ['Account', 'Diagnostics', 'Notes']],
      ['Send', ['Send', 'Diagnostics', 'Notes']],
      ['Send', ['Diagnostics', 'Notes']],
    ] as const) {
      // By the keyboard, which reaches a summary another menu lies over.
      await page.locator('summary', { hasText: press }).focus();
      // The browser tells of a fold a moment after it opened: wait for that.
      const told = await page.evaluateHandle(() => ({
        done: new Promise((done) =>
          document.addEventListener('toggle', done, {
            capture: true,
            once: true,
          }),
        ),
      }));
      await page.keyboard.press('Enter');
      await told.evaluate(({ done }) => done.then(() => undefined));
      await expect
        .poll(open, { message: `after “${press}”` })
        .toEqual([...stand]);
    }
  } finally {
    await browser.close();
  }
});
