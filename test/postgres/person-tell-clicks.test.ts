// postgres-suite: postgres-863 (estimate 120 s)
/**
 * AI-SEND-1 in Chromium, at the width of a phone: an owner sets "more than 3" on
 * the form of a limit, the AI shows its plan in the panel and tells four people
 * after a yes. A colleague finds the message in "Asked of you", under "Not
 * read" with its count, and marks it as read. The button that a company put on a
 * list and on a record of its own does the same by a person's hand, with and
 * without scripts. The record types are made up, and the model is scripted.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator, type Page } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { ADD_LIMIT, COMPANY_PAGE } from '../helpers/not-an-owner.js';
import {
  ACTORS,
  ANA,
  BARRELS,
  BEN,
  CARL,
  cookie,
  DORA,
  listPage,
  MOORINGS,
  recordPage,
  scripted,
  tell,
  tellDesign,
  tellWorld,
  type Actor,
} from '../helpers/tell-world.js';
import { visibleText } from '../helpers/visible-text.js';

const PHONE = { width: 390, height: 844 };

test(
  'a message by the AI and by a button, on a phone, and read in the list',
  { timeout: 600_000 },
  async (t) => {
    const design = tellDesign();
    const model = scripted();
    await withMonthlyBooks(
      'person-tell-clicks',
      design.chain,
      async (w) => {
        const { told, barrel, second, people } = await tellWorld(w);
        const browser = await chromium.launch({
          ...(existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : existsSync('/usr/bin/google-chrome')
              ? { channel: 'chrome' }
              : {}),
        });
        const faults: string[] = [];
        const opened = async (actor: Actor) => {
          const context = await browser.newContext({
            viewport: PHONE,
            deviceScaleFactor: 2,
          });
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: w.app.baseUrl },
          ]);
          const page = await context.newPage();
          page.on('pageerror', (error) => faults.push(error.message));
          page.setDefaultTimeout(20_000);
          return page;
        };
        const go = (page: Page, path: string) =>
          page.goto(new URL(path, w.app.baseUrl).href);
        /** Nothing runs out of the screen at the right. */
        const fits = async (one: Locator) => {
          const over = await one.evaluate((box) =>
            [box, ...box.querySelectorAll('*')]
              .filter(
                (part) =>
                  part.getBoundingClientRect().right > window.innerWidth + 1 &&
                  part.getClientRects().length > 0,
              )
              .map(
                (part) => `${part.tagName} ${part.textContent.slice(0, 40)}`,
              ),
          );
          assert.deepEqual(over, []);
        };
        const list = design.asks.path(COMPANY);
        const companyPage = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: COMPANY }).toString()}`;
        try {
          const [ana, ben] = [
            await opened(ACTORS[ANA]!),
            await opened(ACTORS[BEN]!),
          ];

          await t.test(
            'an owner sets “more than 3” by the form; an amount beside it is refused',
            async () => {
              await go(ana, companyPage);
              await ana
                .getByLabel('More record actions', { exact: true })
                .click();
              await ana.getByText('Custom actions', { exact: true }).click();
              await ana.getByRole('button', { name: ADD_LIMIT }).click();
              const form = ana.locator('[data-step-ask]');
              // So many kinds are a box to type in, which finds the one it names.
              await form
                .getByLabel('What', { exact: true })
                .fill('Asking or telling a colleague something');
              const many = form.getByLabel(/^Only above so many/u);
              const amount = form.getByLabel(/^Only above this amount/u);
              for (const [number, money, says] of [
                ['3', '500', /by an amount or by a number/u],
                ['2.5', '', /a whole number above 0/u],
              ] as const) {
                await many.fill(number);
                await amount.fill(money);
                await form.getByRole('button', { name: 'Review' }).click();
                await ana.getByText(says).first().waitFor();
              }
              await many.fill('3');
              await form.getByRole('button', { name: 'Review' }).click();
              const review = ana.locator('[data-step-review]');
              await review.waitFor();
              const words = await ana.locator('main').innerText();
              assert.match(words, /Only above\s*3 in one chat/u);
              assert.match(words, /By\s*How many records, or people told/u);
              await review.getByRole('button').click();
              await ana
                .getByText(
                  'Asks first: Asking or telling a colleague something, All records, Always, above 3 in one chat. This holds now.',
                )
                .waitFor();
              await go(ana, companyPage);
              await ana.getByText('3 in one chat').first().waitFor();
            },
          );

          await t.test(
            'the plan in the panel on a phone, and four messages after the yes',
            async () => {
              await go(ana, listPage(MOORINGS));
              await ana.locator('[data-side-toggle]').click();
              const panel = ana.locator('[data-side-place]');
              const words =
                'The pump of mooring 3 is ready. Please fetch it before Friday.';
              await panel
                .getByLabel('Ask the assistant')
                .fill(
                  `plan ${JSON.stringify([BEN, CARL, DORA, BEN].map((name, at) => tell(name, at === 3 ? 'And the key hangs at the gate.' : words)))}`,
                );
              await panel.getByRole('button', { name: 'Send' }).click();
              const card = panel.locator('[data-live-plan]');
              await card
                .waitFor()
                .catch(async () =>
                  assert.fail(
                    `${await panel.innerText()} ${model.read.join()}`,
                  ),
                );
              const text = await card.innerText();
              assert.match(text, /asked above 3 in one chat\. This is 4\./u);
              assert.match(text, /Send a message: to Ben Cole/u);
              assert.match(text, /From: The AI, for Ana Birch/u);
              assert.match(text, /cannot be taken back/u);
              assert.doesNotMatch(text, /On: /u);
              await fits(card);
              assert.deepEqual(await told(), []);
              await card.getByRole('button', { name: 'Yes, do it' }).click();
              const sent = panel.locator('[data-live-asked=asked]');
              await sent.nth(3).waitFor();
              assert.match(await sent.first().innerText(), /Sent to Ben Cole/u);
              await fits(sent.first());
              assert.equal((await told()).length, 4);
              assert.equal(
                await panel.getByRole('button', { name: 'Undo' }).count(),
                0,
              );
              await panel.getByRole('button', { name: 'Close' }).click();
            },
          );

          await t.test(
            'Ben finds them under “Not read”, with the count, and reads one',
            async () => {
              await go(ben, list);
              const main = ben.locator('main');
              const unread = main
                .getByRole('link', { name: /^Not read/u })
                .or(main.getByRole('tab', { name: /^Not read/u }))
                .first();
              await unread.waitFor();
              assert.match(await unread.innerText(), /2/u);
              // They wait for no answer, so the questions stand by themselves.
              assert.doesNotMatch(await main.innerText(), /pump of mooring/u);
              await unread.click();
              await main.getByText('The pump of mooring 3').first().waitFor();
              assert.match(await main.innerText(), /The AI, for Ana Birch/u);
              // Nothing is asked of him, so the button does not say "Answer".
              assert.equal(
                await main.getByRole('button', { name: /^Answer/u }).count(),
                0,
              );
              // What the company worded itself stays as it is.
              await main.getByText('See to it').first().waitFor({
                state: 'attached',
              });
              await main.getByRole('button', { name: 'Open' }).first().click();
              // Nothing is asked: it opens on the message, with one word to say.
              const review = ben.locator('[data-step-review]');
              await review.waitFor();
              assert.equal(await ben.locator('[data-step-ask]').count(), 0);
              assert.match(
                await main.innerText(),
                /From\s*The AI, for Ana Birch/u,
              );
              await review.getByRole('button', { name: 'Read' }).click();
              await ben.getByText('It is marked as read.').waitFor();
              await go(ben, list);
              assert.match(await unread.innerText(), /1/u);
              // Another one sees none of it.
              await go(ana, list);
              assert.doesNotMatch(
                await ana.locator('main').innerText(),
                /pump of mooring|hangs at the gate/u,
              );
            },
          );

          await t.test(
            'the button on a list and on a record of its own, by hand',
            async () => {
              await go(ana, listPage(MOORINGS));
              await ana.getByRole('button', { name: 'Tell somebody' }).click();
              const form = ana.locator('[data-step-ask]');
              await form.waitFor();
              await fits(form);
              await form.getByLabel('Search To').fill('ben');
              await form.getByRole('button', { name: 'Search' }).click();
              await ana.waitForLoadState('load');
              const to = form.getByLabel('To', { exact: true });
              assert.deepEqual(await to.locator('option').allInnerTexts(), [
                'Choose',
                BEN,
              ]);
              await to.selectOption({ label: BEN });
              await form
                .getByLabel('Message', { exact: true })
                .fill('Two <b>ropes</b> are missing.\nPlease look.');
              await form.getByRole('button', { name: 'Review' }).click();
              await ana.locator('[data-step-review] button').click();
              await ana.getByText(`${BEN} has it in the list`).waitFor();
              const [ropes] = await told('ropes');
              assert.deepEqual(
                [ropes?.by, ropes?.chat, ropes?.about],
                [ANA, null, null],
              );

              await go(ana, recordPage(BARRELS, barrel));
              const press = ana.getByRole('button', { name: 'Send a message' });
              await ana.getByText('Custom actions', { exact: true }).click();
              await press.click();
              await form.waitFor();
              assert.match(
                await ana.locator('main').innerText(),
                /About\s*Barrel 7/u,
              );
              await to.selectOption({ label: BEN });
              await form
                .getByLabel('Message', { exact: true })
                .fill('This one leaks.');
              await form.getByRole('button', { name: 'Review' }).click();
              await ana.locator('[data-step-review] button').click();
              await ana.getByText(`${BEN} has it in the list`).waitFor();
              assert.equal((await told('leaks'))[0]!.about, barrel);
            },
          );

          await t.test(
            'without scripts, the same form twice, and what its reader may open',
            async () => {
              const http = (actor: Actor) => {
                const headers = { cookie: cookie(actor) };
                return {
                  ...engineHttp(w.app.baseUrl, headers),
                  get: async (path: string) =>
                    (
                      await fetch(new URL(path, w.app.baseUrl), { headers })
                    ).text(),
                };
              };
              const [owner, reader] = [http('manager'), http('buyer')];
              const about = recordPage(BARRELS, barrel);
              const review = await owner.review(about, design.onRecord, {
                to: people[BEN]!,
                words: 'Mind barrel 7.',
              });
              assert.equal(review.status, 200, visibleText(review.html));
              const yes = engineForm(review.html, 'review');
              const both = await Promise.all([
                owner.post(about, yes),
                owner.post(about, yes),
              ]);
              for (const { html } of both)
                assert.match(
                  visibleText(html),
                  /has it in the list|The message was sent\./u,
                );
              assert.equal((await told('Mind barrel')).length, 1);
              const [one] = await told('Mind barrel');
              const answer = design.asks.button;
              const shown = await reader.open(list, answer, one!.id);
              const words = visibleText(shown.html);
              assert.match(words, /From\s*Ana Birch/u);
              assert.doesNotMatch(words, /The AI, for/u);
              // He may not open the barrels: neither its name nor a way there.
              assert.match(words, /About\s*A record that you cannot open/u);
              assert.ok(!shown.html.includes(barrel));
              // Nobody else opens it, whatever they know of it.
              assert.match(
                visibleText((await owner.open(list, answer, one!.id)).html),
                /This is not here for you to answer/u,
              );
              const read = engineForm(shown.html, 'review');
              const twice = await Promise.all([
                reader.post(list, read),
                reader.post(list, read),
              ]);
              for (const { html } of twice)
                assert.match(
                  visibleText(html),
                  /It is marked as read\.|You have read this message\./u,
                );
              assert.equal((await told('Mind barrel'))[0]!.status, 'answered');
              // Somebody without a name, and too long a text.
              for (const [typed, says] of [
                [{ to: '', words: 'x' }, /Fill in “To”/u],
                [{ to: people[BEN]!, words: '' }, /Fill in “Message”/u],
                [
                  { to: people[BEN]!, words: 'x'.repeat(4_001) },
                  /within 4000 characters/u,
                ],
              ] as const)
                assert.match(
                  visibleText(
                    (await owner.review(about, design.onRecord, typed)).html,
                  ),
                  says,
                );
              // The list of another company has its own colleagues, and none
              // of these messages.
              assert.ok(
                !(await reader.get(design.asks.path(second))).includes('ropes'),
              );
              // What he wrote stands there as words.
              const [ropes] = await told('ropes');
              const whole = (await reader.open(list, answer, ropes!.id)).html;
              assert.ok(whole.includes('&lt;b&gt;ropes'));
            },
          );
          await t.test(
            'a record answer that could not have been offered is refused',
            async () => {
              const owner = engineHttp(w.app.baseUrl, {
                cookie: cookie('manager'),
              });
              const count = (await told()).length;
              // Herself, a record, and nobody at all.
              for (const to of [
                people[ANA]!,
                barrel,
                '00000000-0000-4000-8000-000000000000',
              ]) {
                const { html } = await owner.review(
                  recordPage(BARRELS, barrel),
                  design.onRecord,
                  { to, words: 'x' },
                );
                assert.match(visibleText(html), /cannot be sent anything/u);
                assert.ok(!html.includes('data-step-review'));
              }
              assert.equal((await told()).length, count);
            },
          );
          assert.deepEqual(faults, []);
        } finally {
          await browser.close();
        }
      },
      { assistantModel: () => Promise.resolve(model) },
    );
  },
);
