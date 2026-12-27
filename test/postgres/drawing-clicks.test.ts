// postgres-suite: postgres-834 (estimate 330 s)
/**
 * CODE-SCREEN-1 in a real browser, on a record type a company made itself and
 * the platform's code never names: the owner starts a drawing in Customize,
 * runs its examples, reads what the approver reads, puts it live, and the view
 * stands drawn on its list page, in a frame that can do nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { NS } from '../agent/agent-world.js';
import {
  addRecord,
  drawingRelease,
  MACHINE,
  pageOf,
} from '../helpers/drawing-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { timeWorld } from '../helpers/time-clock-world.js';

test('a company draws its own machines by clicking, opens one from the picture, and sees the table by one press', async () => {
  const compiledApplication = drawingRelease();
  const w = await timeWorld('drawing-clicks', compiledApplication);
  const where = (local: string) => ({
    where_it_is: `${NS}:option.${MACHINE}_where_it_is_${local}`,
  });
  const evil =
    'Mixer </style><script>alert(1)</script><a href="//out.example">';
  await addRecord(w, MACHINE, { name: 'Loader 1', ...where('free') });
  await addRecord(w, MACHINE, { name: 'Loader 2', ...where('free') });
  await addRecord(w, MACHINE, { name: 'Crane 3', ...where('on_hire') });
  await addRecord(w, MACHINE, { name: evil, ...where('in_repair') });
  await addRecord(w, MACHINE, { name: 'Machine of B' }, w.companyB);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  const { o, page, close } = await clicksOn(app.baseUrl);
  try {
    page.setDefaultTimeout(120_000);
    const outside: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith(app.baseUrl)) outside.push(request.url());
    });
    await page.goto(`${app.baseUrl}/?customize`);
    const start = page.locator('[data-customize-form="drawView"]');
    await start.getByLabel('View').selectOption({ label: 'Machine' });
    await start.getByRole('button', { name: 'Start a drawing' }).click();
    await page.getByRole('button', { name: 'Run examples' }).click();
    await page.locator('[data-logic-check="passed"]').waitFor();
    await page.getByRole('button', { name: 'Draft drawing' }).click();
    const said = (
      await page.locator('[data-customize-diff]').innerText()
    ).replace(/\s+/gu, ' ');
    assert.match(said, /Adds drawing “Drawing of Machine”/u);
    assert.match(said, /Draws all rows of the list “Machine”/u);
    assert.match(said, /can change, send, post and approve nothing/u);
    // Looked at with the real records before anybody says yes to it.
    const [seen] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: 'See it with your own records' }).click(),
    ]);
    const early = seen.frameLocator('iframe.drawing-frame').locator('a');
    await early.first().waitFor();
    assert.equal(await early.count(), 4);
    assert.match(
      await seen.locator('.drawing-line').innerText(),
      /A draft: nobody else sees it before it is approved\./u,
    );
    await seen.close();
    // It is live for nobody yet.
    const draft = await fetch(pageOf(app.baseUrl, MACHINE), {
      headers: { cookie: 'northstar-demo-actor=manager' },
    });
    assert.doesNotMatch(await draft.text(), /<iframe/u);
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Activate now' }).click();
    await page.locator('[data-customize-result="activated"]').waitFor();

    const url = pageOf(app.baseUrl, MACHINE);
    await o.visit(url);
    const frame = page.frameLocator('iframe.drawing-frame');
    const links = frame.locator('#drawing a');
    await links.first().waitFor();
    if (process.env.DRAWING_SHOTS)
      await page.screenshot({
        path: `${process.env.DRAWING_SHOTS}-list.png`,
      });
    // Four shapes, four links, each with the record's own name; none of B's.
    assert.deepEqual(
      (
        await links.evaluateAll((all) =>
          all.map((one) => (one as HTMLAnchorElement).title),
        )
      ).sort(),
      ['Crane 3', 'Loader 1', 'Loader 2', evil].sort(),
    );
    assert.equal(await frame.locator('script').count(), 0);
    assert.match(
      await page.locator('.drawing-line').innerText(),
      /Drawn by your company’s own program\. Not an approval, receipt or confirmation\. Changed last on /u,
    );
    // The table is not read as well; it is one press away, and back.
    assert.equal(await page.locator('tr[data-record-id]').count(), 0);
    await page.getByRole('link', { name: 'Show as a table' }).click();
    assert.equal(await page.locator('tr[data-record-id]').count(), 4);
    // It stays the table when it is sorted.
    await page.locator('a[data-sort-column]').first().click();
    await page.waitForURL(/sort=/u);
    assert.equal(await page.locator('tr[data-record-id]').count(), 4);
    await page.getByRole('link', { name: /^Show the drawing/u }).click();
    // A search on the page narrows the drawing as it narrows the table.
    await o.visit(pageOf(app.baseUrl, MACHINE, { q: 'Crane' }));
    await links.first().waitFor();
    assert.equal(await links.count(), 1);
    // A press opens the record in the whole window.
    await links.first().click();
    await page.waitForURL(/record=/u);
    assert.match(await o.text(), /Crane 3/u);
    // Company B sees its own machine alone, and nothing says there are more.
    await o.visit(pageOf(app.baseUrl, MACHINE, {}, w.companyB));
    await links.first().waitFor();
    assert.equal(await links.count(), 1);
    assert.deepEqual(outside, []);

    // The whole window for a wall, with the platform's line and the way back;
    // it reads itself again, and a press on it opens the record as well.
    await page.goto(pageOf(app.baseUrl, MACHINE, { drawing: 'wall' }));
    await links.first().waitFor();
    assert.equal(await links.count(), 4);
    assert.match(
      await page.locator('.drawing-line').innerText(),
      /Not an approval, receipt or confirmation/u,
    );
    assert.equal(
      await page.locator('meta[http-equiv=refresh]').getAttribute('content'),
      '120',
    );
    if (process.env.DRAWING_SHOTS)
      await page.screenshot({ path: `${process.env.DRAWING_SHOTS}-wall.png` });
    await page.getByRole('link', { name: 'Leave the full screen' }).click();
    await page.getByRole('link', { name: 'Show as a table' }).waitFor();

    // The frame's address is the list to whoever does not ask from our page:
    // opened by hand, by a link, from another site, or without the headers.
    await o.visit(url);
    const src = (await page
      .locator('iframe.drawing-frame')
      .getAttribute('src'))!;
    await page.goto(app.baseUrl + src);
    assert.equal(await page.locator('#drawing').count(), 0);
    assert.equal(await page.locator('tr[data-record-id]').count(), 4);
    const ask = (headers: Record<string, string>) =>
      fetch(app.baseUrl + src, {
        headers: { cookie: 'northstar-demo-actor=manager', ...headers },
      });
    for (const headers of [
      {},
      { 'sec-fetch-dest': 'iframe' },
      { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'same-origin' },
    ] as Record<string, string>[])
      assert.doesNotMatch(await (await ask(headers)).text(), /id="drawing"/u);
    const own = {
      'sec-fetch-dest': 'iframe',
      'sec-fetch-site': 'same-origin',
    };
    const answer = await ask(own);
    assert.match(await answer.text(), /id="drawing"/u);
    const policy = answer.headers.get('content-security-policy')!;
    for (const part of [
      /^default-src 'none'; style-src 'sha256-[A-Za-z0-9+/=]+'; /u,
      /base-uri 'none'/u,
      /form-action 'none'/u,
      /frame-ancestors 'self'/u,
      /sandbox allow-top-navigation-by-user-activation$/u,
    ])
      assert.match(policy, part);
    assert.equal(answer.headers.get('cache-control'), 'no-store');
    assert.equal(answer.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
    // The page was open while another program went live.
    const old = await fetch(
      app.baseUrl + src.replace(/program=[0-9a-f]+/u, 'program=0'),
      { headers: { cookie: 'northstar-demo-actor=manager', ...own } },
    );
    assert.match(await old.text(), /This drawing was changed\./u);
    // Taken off again: the table, as before.
    await page.goto(`${app.baseUrl}/?customize`);
    await page
      .locator('[data-customize-form="removeDrawing"]')
      .getByRole('button', { name: 'Take off' })
      .click();
    assert.match(
      await page.locator('[data-customize-diff]').innerText(),
      /Removes drawing “Drawing of Machine”.*Its view is a table from then on/su,
    );
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Activate now' }).click();
    await page.locator('[data-customize-result="activated"]').waitFor();
    await o.visit(url);
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await page.locator('tr[data-record-id]').count(), 4);

    // A list of ours whose columns nobody wrote down: they go into the change
    // when it is drafted, and it is applied, approved and live like any other.
    await page.goto(`${app.baseUrl}/?customize`);
    await start
      .getByLabel('View')
      .selectOption({ label: 'Customers and suppliers' });
    await start.getByRole('button', { name: 'Start a drawing' }).click();
    await page.getByRole('button', { name: 'Draft drawing' }).click();
    assert.match(
      await page.locator('[data-customize-diff]').innerText(),
      /Adds drawing “Drawing of Customers and suppliers”/u,
    );
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Activate now' }).click();
    await page.locator('[data-customize-result="activated"]').waitFor();
    const { rows } = await w.admin.query<{ columns: number }>(
      `SELECT jsonb_array_length(convert_from(payload, 'UTF8')::jsonb #> '{arranged,columns}') AS columns
         FROM platform.customization_patches
        WHERE patch_kind = 'saveLogicBlock'
          AND convert_from(payload, 'UTF8')::jsonb ? 'arranged'`,
    );
    assert.equal(rows.length, 1);
    assert.ok(rows[0]!.columns > 0);
    await page.goto(`${app.baseUrl}/?customize`);
    assert.equal(await page.locator('[data-drawing-idle]').count(), 0);
    assert.equal(
      await page.locator('[data-customize-form="removeDrawing"]').count(),
      1,
    );
  } finally {
    await close();
    await app.close();
  }
});
