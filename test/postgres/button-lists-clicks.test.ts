// postgres-suite: postgres-539 (estimate 106 s)
/**
 * OUTSIDE-1-A5 clicked in a real browser: an owner makes the button in
 * Customize, with two lists, a choice and an address, presses it on a record,
 * reads what was made, adds an answer and says what it becomes. Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator } from '@playwright/test';

import {
  answer,
  field,
  LENT,
  link,
  N,
  QUIL,
  quillonHouse,
  SOLD,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';
import { COMPANY, withTeaHouse } from '../helpers/record-copy-world.js';

const table = (from: string, to: string) =>
  `${link(from, 'parent')} ${link(to, 'parent')}`;

test(
  'OUTSIDE-1-A5 clicks: made in Customize, pressed on a record',
  { timeout: 900_000 },
  async (t) => {
    await withTeaHouse(
      'button-lists-clicks',
      async ({ app, world, make }) => {
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          /** Fills one form of Customize; what its review says. */
          const change = async (
            title: string,
            button: string,
            fill: (form: Locator) => Promise<void>,
          ) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page
              .locator('form', { has: page.getByText(title, { exact: true }) })
              .last();
            await form.evaluate((node) => {
              for (let at = node.parentElement; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement) at.open = true;
            });
            await fill(form);
            await form
              .getByRole('button', { name: button })
              .click({ timeout: 120_000 });
            await page.waitForLoadState('load');
            return said();
          };
          const live = async () => {
            for (const step of ['Approve', 'Activate now'] as const) {
              const next = page
                .getByRole('button', { name: step, exact: true })
                .first();
              await next.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await next.click({ timeout: 120_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
          };
          const open = (of: string, id: string) =>
            page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: `${N}surface.${of}_detail`,
                record: id,
                [`${N}parameter.${of}_get_legal_entity_scope`]: COMPANY,
              }).toString()}`,
            );
          const press = async (id: string) => {
            await open(ZIB, id);
            const start = page
              .locator(
                'button[data-action-id$="action.custom_zibbet_quillon_generate"]',
              )
              .first();
            await start.waitFor({ state: 'attached' });
            if (!(await start.isVisible()))
              await page
                .locator('details.composition-record-actions > summary')
                .click();
            await start.click();
            await page.waitForLoadState('load');
            const stage = (value: string) =>
              page.locator(`button[name="taskStage"][value="${value}"]`).last();
            for (const one of ['prepare', 'confirm'])
              if (await stage(one).isVisible()) await stage(one).click();
            await page.waitForLoadState('load');
            await stage('confirm').waitFor({ state: 'detached' });
            return said();
          };
          const title = 'A button on Zibbet creates a Quillon';
          const filled = async (form: Locator, sellToo: boolean) => {
            const choose = (name: string, label: string) =>
              form.locator(`select[name="${name}"]`).selectOption({ label });
            await form.locator('input[name="label"]').fill('Make a quillon');
            await choose(`copy ${field(QUIL, 'name')}`, 'from Name');
            await choose(`copy ${field(QUIL, 'site')}`, 'from Spot');
            await choose(`copy ${field(QUIL, 'speed')}`, 'from Pace');
            for (const [from, to] of [
              ['quick', 'Fast'],
              ['slow', 'Calm'],
            ] as const)
              await choose(
                `answer copy ${field(QUIL, 'speed')} ${answer(ZIB, 'pace', from)}`,
                to,
              );
            await form
              .locator('select[name="lines"]')
              .selectOption(table(THINGS, LENT));
            await form
              .getByLabel('each Things line as a Sold things line', {
                exact: true,
              })
              .check();
            for (const [to, use] of [
              [LENT, 'Lend'],
              [SOLD, sellToo ? 'Sell' : 'Lend'],
            ] as const) {
              await choose(
                `line ${table(THINGS, to)} ${field(to, 'what')}`,
                'from What',
              );
              await form
                .locator(
                  `input[name^="only ${table(THINGS, to)} ${field(THINGS, 'use')}"][value="${answer(THINGS, 'use', use.toLowerCase())}"]`,
                )
                .check();
            }
          };

          await t.test('the same lines for two lists are refused', async () => {
            const refusal = await change(title, 'Review button', (form) =>
              filled(form, false),
            );
            assert.match(refusal, /so no line stands in two lists/u);
          });

          await t.test('made, read by the approver, pressed', async () => {
            const review = await change(title, 'Review button', (form) =>
              filled(form, true),
            );
            assert.match(
              review,
              /up to 100 lines in all: “Things” lines whose “Use” is “Lend” into “Lent things” .* “Things” lines whose “Use” is “Sell” into “Sold things”/u,
            );
            assert.match(
              review,
              /From “Pace” into “Speed”: “Quick” becomes “Fast”, “Slow” becomes “Calm”/u,
            );
            await live();
            const from = await make(
              ZIB,
              { name: 'Clicked', pace: answer(ZIB, 'pace', 'slow') },
              {},
            );
            for (const [at, [what, use]] of (
              [
                ['Ladder', 'lend'],
                ['Rope', 'sell'],
                ['Bell', 'look_at'],
              ] as const
            ).entries())
              await make(
                THINGS,
                {
                  line_number: String(at + 1),
                  what,
                  count: '1',
                  use: answer(THINGS, 'use', use),
                },
                { parent: from },
              );
            const result = await press(from);
            assert.match(
              result,
              /1 line was left behind: its answer is in none of the lists/u,
            );
            const [made] = await world.list(`${N}query.${QUIL}_list`);
            await open(QUIL, made!.recordId);
            const shown = await said();
            for (const word of ['Clicked', 'Calm', 'Ladder', 'Rope'])
              assert.ok(shown.includes(word), `${word}: ${shown}`);
            assert.ok(!shown.includes('Bell'));
          });

          await t.test('an answer added later gets its partner', async () => {
            const wanted = await change(
              'What the answers become: Zibbet · Make a quillon · Pace',
              'Preview change',
              async (form) => {
                await form
                  .locator(
                    `select[name="becomes ${answer(ZIB, 'pace', 'quick')}"]`,
                  )
                  .selectOption({ label: 'Other' });
              },
            );
            assert.match(
              wanted,
              /“Make a quillon” copies its choices so from now on.*“Quick” becomes “Other”/u,
            );
          });
        } finally {
          await browser.close();
        }
      },
      quillonHouse([]),
    );
  },
);
