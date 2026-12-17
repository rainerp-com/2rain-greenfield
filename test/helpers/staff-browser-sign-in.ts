import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

/**
 * BUILDER-STAFF-BOOKS-BROWSER-1. A real Chromium for the staff fixture,
 * using the fixture's
 * host names mapped to this machine and its TLS key pinned, no proxy.
 */
export function launchStaffBrowser(f: BrowserStaffFixture): Promise<Browser> {
  return chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=MAP erp.staff.test 127.0.0.1, MAP login.other.test 127.0.0.1',
      '--ignore-certificate-errors-spki-list=' + f.spki,
    ],
  });
}

export async function passkeyDevice(context: BrowserContext, page: Page) {
  const devtools = await context.newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

export async function enroll(
  page: Page,
  f: BrowserStaffFixture,
  token: string,
) {
  await page.goto(f.realm.identityOrigin + '/enroll#invite=' + token);
  const finish = page.waitForResponse(
    (res) => res.url() === f.realm.identityOrigin + '/finish',
  );
  await page.getByRole('button', { name: 'Create a passkey' }).click();
  assert.equal((await finish).status(), 200, 'the registration did not commit');
  await page.getByRole('link', { name: 'Sign in to the ERP' }).waitFor();
}

export async function signIn(page: Page, f: BrowserStaffFixture) {
  await page.getByRole('link', { name: 'Sign in to the ERP' }).click();
  await page.getByRole('button', { name: 'Continue to staff sign-in' }).click();
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await page.waitForURL(
    (url) => url.origin === f.realm.erpOrigin && url.pathname === '/',
  );
}

export async function ownerPageFor(browser: Browser, f: BrowserStaffFixture) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await passkeyDevice(context, page);
  await enroll(page, f, f.invitation);
  await signIn(page, f);
  return { context, page };
}
