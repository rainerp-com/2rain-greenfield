// postgres-suite: postgres-705 (estimate 130 s)
/**
 * SOLE-GIVER-1 by clicking, with a real passkey in a real browser: the owner,
 * alone, gives themself the role that corrects time; another role is refused
 * with the way out; once a second person can give rights the owner is refused,
 * and that person reads what the owner gave themself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from '@playwright/test';

import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import {
  FIXES_AND_READS,
  FIXES_VISITS,
  soleGiverApplication,
} from '../helpers/sole-giver-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';

test('the owner alone gives themself Correct time by clicking, and the next person who can give rights reads it', async () => {
  await withStaffBrowser(
    async (f) => {
      const { identityOrigin } = f.realm;
      assert.ok(f.review);
      const { verifier } = f.review;
      const browser = await launchStaffBrowser(f);
      try {
        const { page } = await ownerPageFor(browser, f);
        const status = (on: Page) => on.locator('p[role=status]');
        const says = (on: Page, words: RegExp) =>
          status(on).filter({ hasText: words }).waitFor();
        /** Chooses a role for oneself and presses Review terms. */
        const choose = async (role: string) => {
          await page.goto(identityOrigin + '/decisions');
          await page
            .getByLabel('Company ID for a company-scoped decision')
            .fill(f.company);
          await page
            .getByRole('button', { name: 'Give myself a role to correct time' })
            .click();
          await page.getByRole('button', { name: role, exact: true }).click();
          await page.getByRole('button', { name: 'Review terms' }).click();
        };
        const confirm = async (on: Page) => {
          await on
            .getByRole('button', { name: 'Confirm with passkey' })
            .click();
          await says(on, /^Confirmed\. Decision reference/u);
          assert.ok(
            (await runDecisionVerifier(verifier, f.realm)).some(
              (row) => row.status === 'recorded',
            ),
          );
        };

        await choose(FIXES_AND_READS);
        await says(
          page,
          /^Not given\. You can give yourself only a role that holds the right to correct time and nothing else/u,
        );
        assert.ok(
          await page
            .getByRole('button', { name: 'Confirm with passkey' })
            .isDisabled(),
        );

        await choose(FIXES_VISITS);
        const words = await page.locator('[data-words]').innerText();
        assert.match(words, /^Give yourself, Pilot owner \(Staff ID /u);
        assert.match(
          words,
          /You are the only one who can give rights here\. This is written in the history\.$/u,
        );
        await confirm(page);
        const line =
          /^Pilot owner \(Staff ID .*\) gave themself the role Fixes visit time in the company with ID .* at \d{4}-.*Z, while nobody else could give rights there\. They still hold it\.$/u;
        for (const where of ['/decisions', '/staff']) {
          await page.goto(identityOrigin + where);
          assert.match(
            await page.locator('[data-self-given]').innerText(),
            line,
          );
        }

        // A second person, invited, enrolled and named by the owner.
        await page
          .getByLabel('Staff name', { exact: true })
          .fill('Second person');
        await page
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await page.getByRole('button', { name: 'Invite staff member' }).click();
        const link = await page.getByLabel('Enrollment link').inputValue();
        const context = await browser.newContext();
        const other = await context.newPage();
        other.setDefaultTimeout(15000);
        await passkeyDevice(context, other);
        await enroll(other, f, link.split('#invite=')[1]!);
        await signIn(other, f);
        await other.goto(identityOrigin + '/decisions');
        assert.equal(await other.locator('[data-self-given]').count(), 0);
        assert.equal(
          await other
            .getByRole('button', { name: 'Give myself a role to correct time' })
            .count(),
          0,
        );
        await page.goto(identityOrigin + '/decisions');
        await page
          .getByRole('button', { name: 'Find people for a company role' })
          .click();
        await page.getByRole('button', { name: /^Second person · / }).click();
        await page
          .getByLabel('Company ID for a company-scoped decision')
          .fill(f.company);
        await page
          .getByRole('button', { name: 'Find company staff roles' })
          .click();
        await page.getByRole('button', { name: 'Admin', exact: true }).click();
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page.locator('[data-words]').waitFor();
        await confirm(page);

        await other.goto(identityOrigin + '/decisions');
        assert.match(
          await other.locator('[data-self-given]').innerText(),
          line,
        );
        await choose(FIXES_VISITS);
        await says(
          page,
          /^Not given\. Someone else can give rights in this company, so ask them to give you this role\./u,
        );
      } finally {
        await browser.close();
      }
    },
    { drafts: true, initial: soleGiverApplication() },
  );
});
