/**
 * CODE-FLOW-1 in Chromium: the owner puts what a workflow proposes on the page
 * of a zibbet by clicking in Customize, the page of an outing gets the same, and the shop answers there: yes to the move, no to the levy.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type { TestContext } from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { ownerClicks } from './owner-clicks.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import { SAYS, trade } from './workflow-flow-levy.js';
import { flowPage, pageOf } from './workflow-flow-pages.js';

const LONG = 180_000;

export async function flowClicks(
  t: TestContext,
  desk: FlowDesk,
  origin: string,
  saved: unknown,
) {
  const at = trade(desk);
  const installed = [
    chromium.executablePath(),
    '/opt/pw-browsers/chromium',
    '/usr/bin/google-chrome',
  ].find((path) => existsSync(path));
  const browser = await chromium.launch({
    ...(installed ? { executablePath: installed } : {}),
  });
  try {
    const context = await browser.newContext();
    await context.addCookies([
      { name: 'northstar-demo-actor', value: 'manager', url: origin },
    ]);
    const page = await context.newPage();
    const o = ownerClicks(page, origin, origin);
    const record = (type: string, recordId: string) =>
      o.visit(
        `${origin}/?${new URLSearchParams({
          surface: pageOf(type),
          record: recordId,
          [`northstar.app:parameter.custom_${type}_get_legal_entity_scope`]:
            COMPANY,
        }).toString()}`,
      );
    const part = (title: string) =>
      page.locator('[data-record-part]', {
        has: page.locator('h2', { hasText: title }),
      });
    const live = async () => {
      const read = await o.text();
      assert.doesNotMatch(read, /That did not work/u, read);
      await o.press('Approve', LONG);
      await o.press('Activate now', LONG);
      return read;
    };

    await t.test(
      'the owner puts it on the page of a zibbet by clicking',
      async () => {
        await page.goto(`${origin}/?customize`);
        const choose = page.locator('#customize-layout-page');
        await choose.evaluate((element) => {
          for (let up: Element | null = element; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement) up.open = true;
        });
        await choose.selectOption(`${pageOf('zibbet')}/detail`);
        await page.getByRole('button', { name: 'Choose page' }).click();
        await page.waitForLoadState('load');
        const known = page.locator('[data-part-add] details', {
          has: page.locator('summary', { hasText: 'Proposed by a workflow' }),
        });
        await known.locator('summary').first().click();
        await known.locator('input[name="label"]').fill('Waits for you');
        await known
          .getByRole('button', { name: 'Add to this page' })
          .click({ timeout: LONG });
        await page.waitForLoadState('load');
        assert.match(await live(), /Waits for you/u);

        await page.goto(`${origin}/?customize`);
        const act = page.locator('select[name="popup"]');
        await act.evaluate((element) => {
          for (let up: Element | null = element; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement) up.open = true;
        });
        const [offered] = await act
          .locator('option', { hasText: /^Zibbet\b.*Say yes/u })
          .evaluateAll((all) =>
            all.map((one) => (one as HTMLOptionElement).value),
          );
        assert.ok(offered, (await act.innerText()).slice(0, 2_000));
        await act.selectOption(offered);
        await page.getByRole('button', { name: 'Choose fields' }).click();
        await page.waitForLoadState('load');
        await page.locator('input[name="label"]').fill('Do it');
        await page
          .getByRole('button', { name: 'Draft button' })
          .click({ timeout: LONG });
        await page.waitForLoadState('load');
        assert.match(
          await live(),
          /The button gives nobody a right\. For each row it asks the right of what that row names/u,
        );
      },
    );

    await t.test(
      'the outing gets both parts and its button the same way',
      async () => {
        for (const change of flowPage(saved, 'outing', ['open', 'runs'], {
          sayNo: 'Do not',
        }))
          await desk.publish(change);
      },
    );

    await t.test(
      '260 hours: the shop does the move and declines the levy',
      async () => {
        const { outing, zibbet } = await at.back('Clicked', '260');
        await record('zibbet', zibbet);
        const waits = part('Waits for you');
        assert.match(await waits.innerText(), /Needs service/u);
        assert.ok((await waits.innerText()).includes(SAYS));
        await waits.getByRole('button', { name: 'Do it' }).click();
        await page.waitForLoadState('load');
        const review = await o.text();
        assert.match(review, /Ready\s+In service/u);
        assert.match(review, /Prepared by the workflow/u);
        await o.press('Do it', LONG);
        assert.match(
          await o.text(),
          /Done: Needs service\. The workflow goes on\./u,
        );
        await record('zibbet', zibbet);
        assert.equal(await part('Waits for you').count(), 0);

        await record('outing', outing);
        const levy = part('Waits for you');
        assert.match(await levy.innerText(), /Raise levy/u);
        await part('Waits for you')
          .getByRole('button', { name: 'Do not' })
          .click();
        await page.waitForLoadState('load');
        await page.locator('[name="ask:reason"]').fill('Goodwill.');
        await o.press('Review', LONG);
        assert.match(await o.text(), /Your reason: Goodwill\./u);
        await o.press('Do not', LONG);
        await desk.work();
        assert.equal(await at.moves(zibbet), 1);
        assert.equal(await at.levies(outing), 0);
        await record('outing', outing);
        assert.equal(await part('Waits for you').count(), 0);
        const story = (
          await part('What our workflows did').innerText()
        ).replace(/\s+/gu, ' ');
        assert.match(story, /It proposed “Needs service” on Zibbet\..* Done/u);
        assert.match(
          story,
          /It proposed “Raise levy” on Outing\..* Reason: Goodwill\..* Declined/u,
        );
      },
    );
    await t.test(
      'the owner takes the workflow off again by clicking',
      async () => {
        await o.visit(`${origin}/?customize`);
        await o.press('Take it off', LONG);
        assert.match(
          await live(),
          /Takes off the workflow levy-over-250\. Nothing starts it any more\./u,
        );
        const { outing, zibbet } = await at.back('After it', '260');
        assert.equal((await desk.runs(outing)).length, 0);
        // The pages stand; what the workflow filled is simply not there.
        await record('zibbet', zibbet);
        assert.equal(await part('Waits for you').count(), 0);
      },
    );
    assert.deepEqual(o.problems(), []);
  } finally {
    await browser.close();
  }
}
