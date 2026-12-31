// postgres-suite: postgres-795 (estimate 101 s)
/**
 * OUTSIDE-1-A6 clicked in a real browser: an owner says in Customize which files
 * go along with a button, presses it, reads that one cannot go, and then finds
 * the file on the new record. Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator } from '@playwright/test';

import {
  filedHouse,
  PLACE,
  type PlaceName,
} from '../helpers/button-files-design.js';
import { filesOf } from '../helpers/button-files-world.js';
import {
  answer,
  entity,
  LENT,
  N,
  QUIL,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';
import { COMPANY, withTeaHouse } from '../helpers/record-copy-world.js';

/** A place as the form names it. */
const key = (name: PlaceName) => {
  const { field, kind } = PLACE[name] as { field: string; kind?: string };
  return kind ? `${field} ${kind}` : field;
};

test(
  'OUTSIDE-1-A6 clicks: chosen in Customize, pressed on a record',
  { timeout: 900_000 },
  async (t) => {
    await withTeaHouse(
      'button-files-clicks',
      async (w) => {
        const { app, world, make } = w;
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
            await page
              .getByText(/Nothing was made|went along/u)
              .first()
              .waitFor();
            return said();
          };
          await t.test(
            'chosen in Customize and read by the approver',
            async () => {
              const review = await change(
                'Files that go along: Zibbet · Make a quillon',
                'Preview change',
                async (form) => {
                  assert.equal(
                    await form.locator('select[name="filesLeft"]').inputValue(),
                    'stop',
                  );
                  const choose = (from: PlaceName, to: PlaceName, on: string) =>
                    form
                      .locator(
                        `select[name="files ${key(from)} ${entity(on)}"]`,
                      )
                      .selectOption(key(to));
                  await choose('front', 'seen', QUIL);
                  await choose('shots', 'snaps', LENT);
                },
              );
              assert.match(
                review,
                /“Make a quillon” takes files along: “Photos, Front” of “Zibbet” into “Pictures, Seen” of “Quillon”, “Shots” of “Things” into “Snaps” of “Lent things”/u,
              );
              assert.match(
                review,
                /When one stays behind, nothing is made; but one that was taken off/u,
              );
              await live();
            },
          );

          await t.test('pressed: stopped by a number, then made', async () => {
            const from = await make(ZIB, { name: 'Clicked' }, {});
            await make(
              THINGS,
              {
                line_number: '1',
                what: 'Ladder',
                count: '1',
                use: answer(THINGS, 'use', 'lend'),
              },
              { parent: from },
            );
            const f = filesOf(w);
            await f.add(ZIB, from, 'front', 'front.png');
            const checked = await f.waiting(ZIB, from, 'front', null);
            const stopped = await press(from);
            assert.match(
              stopped,
              /not all of them can go: 1 file that is not checked yet\. Nothing was made/u,
            );
            assert.ok(!stopped.includes('secret-name'));
            assert.equal(
              (await world.list(`${N}query.${QUIL}_list`)).length,
              0,
            );
            await checked();
            assert.match(await press(from), /1 file went along/u);
            const [made] = await world.list(`${N}query.${QUIL}_list`);
            await open(QUIL, made!.recordId);
            await page.getByText('front.png').first().waitFor();
          });
        } finally {
          await browser.close();
        }
      },
      filedHouse(),
      true,
    );
  },
);
