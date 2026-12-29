// postgres-suite: postgres-851 (estimate 150 s)
/**
 * OUTSIDE-1, "the door", clicked with a real passkey in a real browser: an
 * owner looks at a page for people outside, reads on Decisions what goes out
 * and signs it; the staff worker opens it; another owner closes it with one
 * press. No page is served to anybody outside by it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from '@playwright/test';

import { outsidePagesOf } from '../../packages/canonical-model/src/index.js';
import { CHANGES } from '../helpers/outside-door-world.js';
import { roleReadsRelease, shop } from '../helpers/role-reads-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';

test('one owner opens the pages with a passkey, another closes them with one press', async () => {
  const { authored } = shop(...(CHANGES as never[]));
  const { pageId } = outsidePagesOf(authored).find(
    ({ audience }) => audience === 'everyone',
  )!;
  await withStaffBrowser(
    async (f) => {
      const { review, pool } = f;
      const { identityOrigin, erpOrigin, tenantId, environmentId } = f.realm;
      assert.ok(review);
      const browser = await launchStaffBrowser(f);
      try {
        const { page } = await ownerPageFor(browser, f);
        const door = (on: Page) => on.locator('[data-outside-door]');
        const look = async (on: Page) => {
          await on.goto(
            `${erpOrigin}/?${new URLSearchParams({ outside: pageId, company: f.company }).toString()}`,
          );
          await on
            .getByRole('heading', { name: 'Machines for a day' })
            .waitFor();
        };
        const says = (on: Page, words: RegExp | string) =>
          door(on).filter({ hasText: words }).waitFor();
        const press = (on: Page, name: string) =>
          on.getByRole('button', { name, exact: true }).click();

        // Without the installer's word the preview is what it was.
        await look(page);
        assert.equal(await door(page).count(), 0);
        await setStaffPart(f, 'open-kinds', 'outsideDoor');
        await look(page);
        await says(page, 'Closed. Nobody outside was ever shown these pages.');
        await press(page, 'Open for everyone');
        await says(page, 'must first give it the number that is changed');
        await pool.query(
          "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
          [tenantId, environmentId],
        );
        await press(page, 'Open for everyone');
        await says(page, 'still being checked');
        await review.activations();
        await press(page, 'Open for everyone');
        await says(page, 'Written down.');

        await page
          .getByRole('link', { name: /Read it on Decisions and confirm/u })
          .click();
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .click();
        await page.getByRole('button', { name: /^openOutside · / }).click();
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page
          .getByText('Show this company’s pages to everyone on the internet')
          .first()
          .waitFor();
        const terms = await page.locator('body').innerText();
        for (const words of [
          '“Our machines”',
          'Size (Large, Small)',
          'Sell price in “What we rent”',
        ])
          assert.ok(terms.includes(words), `${words}: ${terms}`);
        await page
          .getByRole('button', { name: 'Confirm with passkey' })
          .click();
        await page
          .locator('p[role=status]')
          .filter({ hasText: /^Confirmed\. Decision reference/u })
          .waitFor();
        // Signed, and not yet applied.
        await look(page);
        await says(page, 'Closed.');
        await review.activations();
        await look(page);
        await says(page, /These pages are open: opened by Pilot owner on/u);
        await page.goto(identityOrigin + '/staff');
        assert.match(
          await page.locator('[data-outside-holder]').innerText(),
          /^Pilot owner \(Staff ID .*\) opened the pages for everyone of company .*closes with this account\.$/u,
        );

        // A second person, who is made an owner as well.
        await page
          .getByLabel('Staff name', { exact: true })
          .fill('Second person');
        await page
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await page.getByRole('button', { name: 'Invite staff member' }).click();
        const link = await page.getByLabel('Enrollment link').inputValue();
        const seated = await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
           SELECT $1,$2,gen_random_uuid(),s.principal_id,r.role_id
             FROM platform.staff_accounts s JOIN platform.current_policy_roles r USING (tenant_id,environment_id)
            WHERE (s.tenant_id,s.environment_id,s.display_name,r.role_key)=($1,$2,'Second person','staff-owner')`,
          [tenantId, environmentId],
        );
        assert.equal(seated.rowCount, 1);
        const context = await browser.newContext();
        const other = await context.newPage();
        other.setDefaultTimeout(15000);
        await passkeyDevice(context, other);
        await enroll(other, f, link.split('#invite=')[1]!);
        await signIn(other, f);
        await look(other);
        await says(other, 'opened by Pilot owner');
        await press(other, 'Close now');
        await says(other, /^Closed by Second person on/u);
        await look(page);
        await says(page, /^Closed by Second person on/u);
        await page.goto(identityOrigin + '/staff');
        assert.equal(await page.locator('[data-outside-holder]').count(), 0);
      } finally {
        await browser.close();
      }
    },
    {
      drafts: true,
      initial: {
        authored,
        compiled: roleReadsRelease(...(CHANGES as never[])),
      } as never,
    },
  );
});
