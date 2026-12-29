// postgres-suite: postgres-305 (estimate 119 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import {
  scriptedChat,
  setChat,
  setLimit,
} from '../helpers/staff-chat-client.js';

test('a signed-in owner opens the panel in a browser, presses Yes on a change and signs out', async () => {
  const script = scriptedChat();
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      script.on(f.review.runtime);
      await setLimit(f, 1_000_000_000);
      await setChat(f, true);
      const browser = await launchStaffBrowser(f);
      try {
        const { page } = await ownerPageFor(browser, f);
        const blocked: string[] = [];
        page.on('console', (message) => {
          if (/Content Security Policy/u.test(message.text()))
            blocked.push(message.text());
        });
        await page.goto(f.realm.erpOrigin + previewPaths(f).record);
        await page.getByRole('button', { name: 'Assistant' }).click();
        const panel = page.locator('[data-assistant-panel]');
        await panel
          .getByText('are sent to the AI provider this company uses')
          .waitFor();
        assert.equal(
          await panel.locator('[data-assistant-employee]').isVisible(),
          false,
        );
        script.say(
          () => ({
            toolCalls: [
              {
                name: 'erp_query',
                input: {
                  queryId: 'location_get',
                  arguments: { recordId: f.locationId },
                },
              },
            ],
          }),
          () => ({
            toolCalls: [
              {
                name: 'erp_plan',
                input: {
                  intents: [
                    {
                      operationId: 'location_update',
                      target: f.locationId,
                      patch: { name: 'Clicked yard' },
                    },
                  ],
                },
              },
            ],
          }),
          () => ({ text: 'It is renamed.' }),
        );
        await panel
          .getByLabel('Ask the assistant')
          .fill('Rename this location');
        await panel.getByRole('button', { name: 'Send' }).click();
        await panel.getByText('This needs your yes before it runs:').waitFor();
        await panel.getByText('"Clicked yard"').waitFor();
        await panel.getByRole('button', { name: 'Yes, do it' }).click();
        await panel.getByText('It is renamed.').waitFor();
        await page.reload();
        await page.getByText('Clicked yard').first().waitFor();
        await panel.getByText('It is renamed.').waitFor();
        assert.deepEqual(blocked, [], 'the page blocked its own panel');

        // LINES-AT-ONCE-1: a long list of reasons is all there: the first of
        // them at once, the others when the person opens them.
        const card = {
          type: 'plan',
          planId: 'made-up',
          digest: 'made-up',
          reasons: ['The first reason.'],
          more: ['The second reason.', 'The third reason.'],
          steps: [{ text: 'A made-up step', target: 'a record', inputs: [] }],
        };
        const asks = (url: URL) => url.searchParams.get('assistant') === 'ask';
        await page.route(asks, (route) =>
          route.fulfill({
            contentType: 'application/x-ndjson',
            body: JSON.stringify(card) + '\n',
          }),
        );
        await panel.getByLabel('Ask the assistant').fill('A long one');
        await panel.getByRole('button', { name: 'Send' }).click();
        await panel.getByText('The first reason.').waitFor();
        const third = panel.getByText('The third reason.');
        assert.equal(await third.isVisible(), false);
        await panel.getByText('And 2 more').click();
        await third.waitFor();
        await page.unroute(asks);

        await page.locator('.shell-account > summary').click();
        await page
          .getByRole('button', { name: 'Sign out', exact: true })
          .click();
        await page
          .getByRole('button', { name: 'Continue to staff sign-in' })
          .waitFor();
        assert.equal(await panel.count(), 0);
      } finally {
        await browser.close();
      }
    },
    { drafts: true, sticky: () => true, chat: script.chat },
  );
});
