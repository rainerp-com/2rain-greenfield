import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium, type Browser } from '@playwright/test';
import { processTzdbVersion } from '../../packages/canonical-model/src/date-time-field.js';
import {
  capturedTimeDisclosure,
  recordZoneText,
} from '../../apps/web/src/date-time-field.js';
import { SURFACE_CLIENT_SCRIPT } from '../../apps/web/src/surface-client.js';
import { pageQuality } from './app-quality-page.js';
import { DESIGN_TOKENS } from '../../apps/web/src/design-tokens.js';
import { LEDGER_STYLES } from '../../apps/web/src/ledger-styles.js';
// Same installed Chrome choice as the staff browser fixture; the local
// recovery environment has the pinned Playwright Chromium instead.
const launchProbeBrowser = () =>
  chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: ['--no-proxy-server'],
  });

/** The actual shipped browser client, over a tiny loopback fragment server.
 * No ERP state or rights are invented. The full day's browser fixture still
 * asserts all actual network answers, stock and money. This narrow probe
 * controls the response delay so the debounce/focus race is reproducible. */
export async function appQualityClientProbe(): Promise<void> {
  const field = (
    seq = 0,
    selected = '',
  ) => `<div id="location-field" data-reference-field data-reference-generation="1">
<label for="location">Location</label><input id="location" role="combobox" data-reference-search name="search" data-selected-label="${selected}" value="${selected}">
<button type="button" data-reference-submit value="lookup">Search</button>
<div id="location-lookup" data-reference-lookup data-reference-seq="${String(seq)}" data-reference-shown="true"><div data-reference-popup><button type="button" id="north" role="option" value="pick">North depot</button></div></div></div>`;
  const capture = {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: '2026-07-04T09:15:00.000',
    instant: '2026-07-04T13:15:00.000Z',
    zone: 'America/Toronto',
    offsetSeconds: -14400,
    tzdbVersion: processTzdbVersion(),
    zoneSource: { kind: 'perRecordIana' },
  };
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Picker probe</title></head><body>
<nav aria-label="Work queues" class="work-queues"><a href="#">Today</a><a href="#">Due</a><a href="#">Open</a></nav>
<nav data-nav-memory data-principal="probe" aria-label="Release navigation"><ul class="navigation-tree"><li class="navigation-node--surface"><a href="#">Direct</a></li>
${Array.from({ length: 5 }, (_, i) => `<li><details class="navigation-group"${i === 3 ? ' data-current="true"' : ''}><summary><span class="nav-group-label">Group ${String(i)}</span></summary>${Array.from({ length: 3 }, (_, j) => `<a href="#">Entry ${String(i)}-${String(j)}</a>`).join('')}</details></li>`).join('')}
</ul></nav><main><form id="draft-editor-form" action="/pick"><input type="hidden" name="draftSession" value="probe"><input type="hidden" name="draftVersion" value="1">${field()}</form><button id="away">Away</button>
<form data-payment-suggest><label>Document<select name="balanceTarget"><option value="">Choose</option><option value="one" data-apply-amount="50.00">One</option><option value="two" data-apply-amount="11.02">Two</option></select></label><label>Amount<input name="balanceAmount"></label></form><dl><dt>Capture</dt><dd>${capturedTimeDisclosure(capture, recordZoneText(capture)!, new Date('2026-07-01T00:00:00Z'))}</dd><dt>Wrapping value</dt><dd style="width:72px">One real wrapped value</dd></dl></main><script>${SURFACE_CLIENT_SCRIPT}</script></body></html>`;
  const received: { action: string | null; term: string | null }[] = [];
  let releaseFirst!: () => void;
  let sawFirst!: () => void;
  const first = new Promise<void>((resolve) => {
    sawFirst = resolve;
  });
  const release = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      res.setHeader('content-type', 'text/html');
      res.end(html);
      return;
    }
    let body = '';
    for await (const part of req) body += String(part);
    const p = new URLSearchParams(body);
    const action = p.get('draftAction');
    const seq = Number(p.get('draftLookupSeq'));
    received.push({ action, term: p.get('search') });
    if (received.length === 1) {
      sawFirst();
      await release;
    }
    res.setHeader('x-rain-fragment', 'fragment');
    res.setHeader('content-type', 'text/html');
    res.end(
      action === 'pick'
        ? `<template data-fragment-target="location-field">${field(seq, 'North depot')}</template>`
        : `<template data-fragment-target="location-lookup"><div id="location-lookup" data-reference-lookup data-reference-seq="${String(seq)}" data-reference-shown="true"><div data-reference-popup><button type="button" id="north" role="option" value="pick">North depot</button></div></div></template>`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser: Browser | undefined;
  try {
    browser = await launchProbeBrowser();
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(10_000);
    const failed: (string | undefined)[] = [];
    const errors: string[] = [];
    page.on('requestfailed', (request) =>
      failed.push(request.failure()?.errorText),
    );
    page.on('pageerror', (error) => errors.push(error.message));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await page.goto('http://127.0.0.1:' + String(address.port));
    const captured = page.locator('.captured-time');
    const exact = captured.locator('.captured-time__detail');
    assert.equal(await exact.isVisible(), false);
    assert.match(
      await captured.locator('summary').innerText(),
      /Jul 4, 09:15/u,
    );
    assert.doesNotMatch(
      await captured.locator('summary').innerText(),
      /America\/Toronto/u,
    );
    await captured.locator('summary').focus();
    await page.keyboard.press('Enter');
    assert.equal(await exact.isVisible(), true);
    assert.match(await exact.innerText(), /UTC\u221204:00 America\/Toronto/u);
    await captured.locator('summary').click();
    assert.equal(await exact.isVisible(), false);
    const measured = await pageQuality(page);
    assert.ok(
      measured.brokenValues.includes('One real wrapped value'),
      'actual wrapping is still recorded',
    );
    assert.ok(
      measured.brokenValues.every((one) => !one.includes('America/Toronto')),
      'closed date details are not visible wrapping',
    );
    const links = await page
      .locator('nav a')
      .evaluateAll(
        (all) =>
          all.filter(
            (link) =>
              !(link.closest('details') as HTMLDetailsElement | null) ||
              (link.closest('details') as HTMLDetailsElement).open,
          ).length,
      );
    assert.ok(links <= 12, 'initial shown links ' + String(links));
    const input = page.getByRole('combobox', { name: 'Location' });
    const busy = page.locator('#location-field');
    await input.click();
    // The first response is held by the server, not a guessed sleep.
    await Promise.race([
      first,
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error('first lookup did not arrive')),
          10_000,
        ).unref();
      }),
    ]);
    await page.getByRole('button', { name: 'Away' }).click();
    await input.click();
    assert.equal(await busy.getAttribute('aria-busy'), 'true');
    releaseFirst();
    await page.waitForFunction(
      () =>
        document.querySelector('#location-field')?.getAttribute('aria-busy') !==
        'true',
    );
    assert.equal(
      received.filter(({ action }) => action === 'lookup').length,
      1,
    );
    await input.fill('North');
    assert.equal(
      await busy.getAttribute('aria-busy'),
      'true',
      'the debounce itself is busy',
    );
    await page.waitForFunction(
      () =>
        document.querySelector('#location-field')?.getAttribute('aria-busy') !==
        'true',
    );
    await page.getByRole('option', { name: 'North depot' }).click();
    await page.waitForFunction(
      () =>
        (document.querySelector('#location') as HTMLInputElement | null)
          ?.value === 'North depot',
    );
    const doc = page.locator('select[name=balanceTarget]');
    const amount = page.locator('input[name=balanceAmount]');
    assert.equal(await doc.inputValue(), '');
    assert.equal(await amount.inputValue(), '');
    await doc.selectOption('one');
    assert.equal(await amount.inputValue(), '50.00');
    await doc.selectOption('two');
    assert.equal(await amount.inputValue(), '11.02');
    await amount.fill('4.00');
    await doc.selectOption('one');
    assert.equal(
      await amount.inputValue(),
      '4.00',
      'preserve a manually entered amount',
    );
    assert.deepEqual(
      received.map(({ action }) => action),
      ['lookup', 'lookup', 'pick'],
      'no duplicate or automatic payment submit',
    );
    assert.deepEqual(failed, []);
    assert.deepEqual(errors, []);
    // Render the shipped facts-grid styles in a browser at the actual
    // desktop content width. Unequal intrinsic values should share the room.
    const layout = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await layout.setContent(
      `<!doctype html><html><head><meta charset="utf-8"><style>${DESIGN_TOKENS}${LEDGER_STYLES}</style></head><body><main class="surface-grid" style="display:block;width:min(1144px,100%);"><dl class="composition-header-facts"><div><dt>Resource</dt><dd>Unit 72 <span class="booking-fact-state">In use</span></dd></div><div><dt>Currency</dt><dd>CAD</dd></div><div><dt>Method</dt><dd>Delivery</dd></div><div><dt>Destination</dt><dd>Example works site, Calgary</dd></div><div><dt>Start</dt><dd>Jan 2, 02:24</dd></div><div><dt>End</dt><dd>Jan 4, 02:21</dd></div></dl></main></body></html>`,
    );
    assert.ok(
      !(await pageQuality(layout)).brokenValues.includes(
        'Example works site, Calgary',
      ),
    );
    const noOverflow = () =>
      layout
        .locator('.composition-header-facts')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    assert.ok(await noOverflow());
    const facts = layout.locator('.composition-header-facts');
    const display = () => facts.evaluate((el) => getComputedStyle(el).display);
    assert.equal(
      await display(),
      'flex',
      'unarranged facts use intrinsic widths',
    );
    // The company's actual marks override the default and keep the preexisting
    // 12-column arrangement; verify widths in the browser, not just selector text.
    await facts.locator(':scope > div').evaluateAll((fields) => {
      for (const [i, span] of ['full', 'half', 'third', 'quarter'].entries())
        fields[i]?.setAttribute('data-span', span);
    });
    assert.equal(await display(), 'grid');
    const spans = await facts.evaluate((el) => {
      const width = el.getBoundingClientRect().width;
      return [...el.children].slice(0, 4).map((child) => {
        const css = getComputedStyle(child);
        return {
          fraction: child.getBoundingClientRect().width / width,
          start: css.gridColumnStart,
          end: css.gridColumnEnd,
        };
      });
    });
    assert.deepEqual(
      spans.map(({ start, end }) => [start, end]),
      [
        ['1', '-1'],
        ['span 6', 'auto'],
        ['span 4', 'auto'],
        ['span 3', 'auto'],
      ],
    );
    assert.ok(
      spans[0]!.fraction > 0.95 &&
        spans[1]!.fraction > 0.44 &&
        spans[1]!.fraction < 0.55,
    );
    assert.ok(spans[2]!.fraction > 0.27 && spans[2]!.fraction < 0.38);
    assert.ok(spans[3]!.fraction > 0.2 && spans[3]!.fraction < 0.3);
    await facts.locator(':scope > div').evaluateAll((fields) => {
      for (const field of fields) field.removeAttribute('data-span');
    });
    const main = layout.locator('main');
    await main.evaluate((el) => el.setAttribute('data-labels', 'beside'));
    assert.equal(
      await display(),
      'grid',
      'company beside labels retain the arranged grid',
    );
    assert.ok(
      await facts
        .locator(':scope > div')
        .first()
        .evaluate((el) => {
          const label = el.querySelector('dt')!.getBoundingClientRect();
          const value = el.querySelector('dd')!.getBoundingClientRect();
          return label.x < value.x && Math.abs(label.y - value.y) < 12;
        }),
      'the label is physically beside the value',
    );
    // A workspace-wide preference is honored, but the company's local Above
    // revision may override it, as it did before intrinsic fact sizing.
    await main.evaluate((el) => el.removeAttribute('data-labels'));
    await layout
      .locator('html')
      .evaluate((el) => el.setAttribute('data-labels', 'beside'));
    assert.equal(await display(), 'grid');
    await main.evaluate((el) => el.setAttribute('data-labels', 'above'));
    assert.equal(await display(), 'flex');
    await main.evaluate((el) => el.removeAttribute('data-labels'));
    await layout
      .locator('html')
      .evaluate((el) => el.removeAttribute('data-labels'));
    await layout.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await noOverflow(),
      'a narrow facts grid wraps rather than spilling',
    );
    await layout.close();
  } finally {
    releaseFirst();
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** A header selection that changes priced lines has to return through the
 * ordinary form submission. The fallback response's headers can arrive before
 * the response has ended. The original POST must finish before navigation. */
export async function appQualityFallbackProbe(): Promise<void> {
  const lookup = (seq: number) =>
    `<div id="location-lookup" data-reference-lookup data-reference-seq="${String(seq)}" data-reference-shown="true"><div data-reference-popup><button name="draftAction" id="north" role="option" value="pick">North depot</button></div></div>`;
  const field = `<div id="location-field" data-reference-field data-reference-generation="1"><label for="location">Location</label><input id="location" role="combobox" data-reference-search name="search" value=""><button name="draftAction" data-reference-submit value="lookup">Search</button>${lookup(0)}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><main><form id="draft-editor-form" action="/pick" method="post"><input type="hidden" name="draftSession" value="probe"><input type="hidden" name="draftVersion" value="1">${field}</form></main><script>${SURFACE_CLIENT_SCRIPT}</script></body></html>`;
  let sentNative = 0;
  let sentFallback = 0;
  let ended = false;
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.method === 'GET') return res.end(html);
    let body = '';
    for await (const part of req) body += String(part);
    const p = new URLSearchParams(body);
    const action = p.get('draftAction');
    if (req.headers['x-rain-fragment'] !== '1') {
      sentNative++;
      return res.end(
        '<!doctype html><main>Location: North depot. Lines read again.</main>',
      );
    }
    res.setHeader('x-rain-fragment', 'fragment');
    if (action === 'pick') {
      sentFallback++;
      res.setHeader('x-rain-fragment-fallback', 'page');
      res.flushHeaders();
      // Simulate a response whose final body bytes don't travel with headers.
      // The native submit must not cancel the fetch that told it to fall back.
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
      ended = true;
      return res.end('');
    }
    return res.end(
      `<template data-fragment-target="location-lookup">${lookup(Number(p.get('draftLookupSeq')))}</template>`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser: Browser | undefined;
  try {
    browser = await launchProbeBrowser();
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    const failed: string[] = [];
    const network: string[] = [];
    page.on('requestfailed', (request) =>
      failed.push(request.failure()?.errorText ?? 'failed'),
    );
    page.on('requestfinished', (request) => {
      if (
        request.headers()['x-rain-fragment'] === '1' &&
        request.postData()?.includes('draftAction=pick')
      )
        network.push('fallback finished');
    });
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.isNavigationRequest())
        network.push('native submit');
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await page.goto('http://127.0.0.1:' + String(address.port));
    const input = page.getByRole('combobox', { name: 'Location' });
    await input.click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('#location-lookup')
          ?.getAttribute('data-reference-seq') === '1' &&
        document.querySelector('#location-field')?.getAttribute('aria-busy') !==
          'true',
    );
    await input.fill('North');
    await page.waitForFunction(
      () =>
        document
          .querySelector('#location-lookup')
          ?.getAttribute('data-reference-seq') === '2' &&
        document.querySelector('#location-field')?.getAttribute('aria-busy') !==
          'true',
    );
    await Promise.all([
      page.waitForURL('**/pick'),
      page.getByRole('option', { name: 'North depot' }).click(),
    ]);
    assert.match(
      await page.locator('main').innerText(),
      /North depot. Lines read again\./u,
    );
    assert.equal(sentFallback, 1);
    assert.equal(sentNative, 1);
    assert.deepEqual(
      failed,
      [],
      'no request is cut short by native navigation',
    );
    assert.equal(ended, true, 'The fallback response ended before navigation.');
    assert.deepEqual(network, ['fallback finished', 'native submit']);
  } finally {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
