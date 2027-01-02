// postgres-suite: postgres-904 (estimate 200 s)
/**
 * NEXT-STEP-1 in the real sign-in, clicked in Chromium: the signed-in owner says
 * what comes next at each stage of a round and where a person stands afterwards,
 * a second person says yes, and the owner presses it and stands on the paper.
 * Rounds and their papers are made up here; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { Page } from '@playwright/test';

import { ROUND, surface, TRADES } from '../helpers/first-page-fixture.js';
import { PAPERS, ROUND_PAGE } from '../helpers/next-step-design.js';
import { roleReadsRelease, shop } from '../helpers/role-reads-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { launchStaffBrowser } from '../helpers/staff-browser-sign-in.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { visibleText } from '../helpers/visible-text.js';

const DESIGN = [...TRADES, ...PAPERS];
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as { package: unknown };

test(
  'a signed-in owner says what comes next, and stands on what the button made',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const context = await browser.newContext();
        const signIn = async () =>
          context.addCookies([
            {
              name: '__Host-erp-session',
              value: who.handle(),
              url: f.realm.erpOrigin,
              secure: true,
            },
          ]);
        await signIn();
        const page: Page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const visit = (path: string) => page.goto(f.realm.erpOrigin + path);
        const next = page.locator('.composition-progression-next');
        const looks = `${CUSTOMIZE}=&looks=${ROUND_PAGE}`;

        // 1. Closed until the installer names the kind.
        await visit(looks);
        assert.match(await page.content(), NOT_OPEN);
        await who.installer('open-kinds', 'addPresentationRevision');

        // 2. The stages, by clicks; the approver's words; another person's yes.
        const draft = async (form: string) => {
          await page
            .locator(form)
            .getByRole('button', { name: 'Draft change' })
            .click();
          await page.waitForLoadState('load', { timeout: 120_000 });
          const html = await page.content();
          assert.match(
            html,
            /data-customize-result="drafted"/u,
            visibleText(html).slice(0, 1500),
          );
          await who.live(html);
          await who.signInAgain();
          await signIn();
          return page.locator('main').innerText();
        };
        await visit(looks);
        const choose = (label: string, option: string) =>
          page
            .getByRole('combobox', { name: label, exact: true })
            .selectOption({ label: option });
        await choose('Next step at Loading', 'Leave');
        await choose('Next step at On the road', 'Write the paper');
        await choose('Next step at Back', 'Nothing comes next');
        assert.match(
          await draft('form[data-next-steps]'),
          /the next step at Loading is Leave/u,
        );
        await visit(looks);
        await page
          .getByLabel('Go to what it made, after Write the paper')
          .check();
        assert.match(
          await draft('form:has(input[name="look"][value="page"])'),
          /Write the paper leads to the record it made/u,
        );

        // 3. A round is made, leaves, and its paper is written.
        await visit(`/?surface=${surface(`${ROUND}_list`)}`);
        await page
          .locator('a[data-list-create]')
          .filter({ hasText: /^New(?:[: ]|$)/u })
          .first()
          .click();
        await page.getByLabel('Name').first().fill('North round');
        await page.getByRole('button', { name: 'Save' }).first().click();
        await page.waitForLoadState('load');
        await visit(`/?surface=${surface(`${ROUND}_list`)}`);
        await page.getByRole('link', { name: 'North round' }).first().click();
        const round = page.url();
        await next.getByRole('button', { name: 'Next action: Leave' }).click();
        await page
          .getByRole('button', { name: 'Confirm Leave', exact: true })
          .click();
        await page
          .getByText('Leave complete.')
          .first()
          .waitFor()
          .catch(async () =>
            assert.fail(visibleText(await page.content()).slice(0, 2500)),
          );
        await page.goto(round);
        assert.match(
          await next.innerText().catch(() => ''),
          /Write the paper/u,
          visibleText(await page.content()).slice(0, 1500),
        );
        await next
          .getByRole('button', { name: 'Next action: Write the paper' })
          .click();
        await page
          .getByRole('button', { name: 'Review Write the paper' })
          .click();
        await page
          .getByRole('button', { name: 'Confirm Write the paper' })
          .click();
        await page.waitForURL(/custom_round_papers_detail/u);
        await page
          .getByRole('heading', { name: 'North round' })
          .first()
          .waitFor();
      },
      {
        drafts: true,
        // The server that draws a review takes its yes, behind a sticky balancer.
        sticky: () => true,
        customize: {},
        initial: {
          authored: { ...shop(...DESIGN).authored, package: shipped.package },
          compiled: roleReadsRelease(...DESIGN),
        },
      } as never,
    );
  },
);
