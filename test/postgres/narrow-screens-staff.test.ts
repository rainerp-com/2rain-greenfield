// postgres-suite: postgres-219 (estimate 116 s)
/**
 * NARROW-SCREENS-1: signing in with a passkey, Today as a signed-in person,
 * Manage sign-in, Manage staff and Decisions, measured on a phone and a small
 * tablet by the same rules as the working pages.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import {
  enroll,
  launchStaffBrowser,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';

test(
  'signing in, staff and Decisions work on a phone and a small tablet',
  { timeout: 400_000 },
  async () => {
    await withStaffBrowser(async (f) => {
      const browser = await launchStaffBrowser(f);
      const findings: string[] = [];
      try {
        const context = await browser.newContext(NARROW_DEVICES[0]);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        await passkeyDevice(context, page);
        const see = narrowObserver(page, findings);
        const { identityOrigin, erpOrigin } = f.realm;
        const both = async (name: string) => {
          for (const { viewport } of NARROW_DEVICES) {
            await page.setViewportSize(viewport);
            await see(name);
          }
          await page.setViewportSize(NARROW_DEVICES[0]!.viewport);
        };
        await page.goto(`${erpOrigin}/auth/signin`);
        await both('sign-in, first page');
        await page.goto(`${identityOrigin}/`);
        await both('sign-in, passkey');
        await page.goto(`${identityOrigin}/enroll`);
        await both('enrolling a passkey');
        await enroll(page, f, f.invitation);
        await both('enrolled');
        await signIn(page, f);
        await both('Today, signed in');
        await page.getByLabel('Account and diagnostics').tap();
        await both('account menu');
        for (const path of ['account', 'staff', 'decisions']) {
          await page.goto(`${identityOrigin}/${path}`);
          await both(path);
        }
        const listed = page.waitForResponse(`${identityOrigin}/choices`);
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .tap();
        assert.equal((await listed).status(), 200);
        await both('decisions, listed');
      } finally {
        await browser.close();
      }
      assert.deepEqual(findings, []);
    });
  },
);
