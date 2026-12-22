import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  chromium,
  type Browser,
  type Download,
  type Page,
} from '@playwright/test';
import type { CustomerSigning } from './customer-signing-services.js';
import { passkeyDevice } from './staff-browser-sign-in.js';

/**
 * SIGN-HOSTED-PROOF-1. The customer's own browser: a separate Chromium that
 * can reach the customer origin and nothing else (no other host resolves and
 * no other certificate is trusted), with the customer's own passkey.
 */
export function launchCustomerBrowser(signing: CustomerSigning) {
  return chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: [
      '--no-proxy-server',
      `--host-resolver-rules=MAP ${new URL(signing.origin).hostname} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
      '--ignore-certificate-errors-spki-list=' + signing.spki,
    ],
  });
}

const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/**
 * The customer, step by step, pressing what the page shows. The page keeps
 * its own log of the requests it sends, compared one for one with the
 * customer origin's log; only the refusals a step names are allowed.
 */
export async function customerSigner(
  browser: Browser,
  signing: CustomerSigning,
) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await passkeyDevice(context, page);
  const sent: string[] = [];
  const refused: string[] = [];
  const problems: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'blob:') return;
    if (url.origin !== signing.origin)
      problems.push('request to another origin: ' + request.url());
    else sent.push(request.method() + ' ' + url.pathname + url.search);
  });
  page.on('response', (response) => {
    if (response.status() >= 400)
      refused.push(
        String(response.status()) +
          ' /' +
          new URL(response.url()).pathname.split('/')[1]!,
      );
  });
  page.on('pageerror', (error) => problems.push(error.message));

  const status = page.getByRole('status');
  const signed = page.locator('#signed');
  const press = (name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  /** A file the page saves when `button` is pressed. */
  const saved = async (button: string) => {
    const [download] = await Promise.all([
      page.waitForEvent('download') as Promise<Download>,
      press(button),
    ]);
    return { name: download.suggestedFilename(), path: await download.path() };
  };

  return {
    page,
    problems,
    takeRequests: () => sent.splice(0),
    takeRefusals: () => refused.splice(0),
    /** Open the attended enrollment link and make the passkey. */
    async enroll(link: string) {
      assert.equal(new URL(link).origin, signing.origin);
      await page.goto(link);
      await press('Create passkey');
      await status.filter({ hasText: 'Passkey enrolled.' }).waitFor();
    },
    /** Open the invitation and sign in with that passkey. */
    async open(link: string, heading: string) {
      assert.equal(new URL(link).origin, signing.origin);
      await page.goto(link);
      await press('Continue with passkey');
      await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
    },
    /** Read the agreement; the page then shows the consent words. */
    async read() {
      const file = await saved('Read agreement');
      await page.locator('#signing').waitFor({ state: 'visible' });
      const bytes = await readFile(file.path);
      assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
      return {
        sha256: sha256(bytes),
        title: await page.locator('#consent-title').innerText(),
        text: await page.locator('#consent-text').innerText(),
        about: await page.locator('#consent-meta').innerText(),
      };
    },
    /** Type the name and press Sign; the passkey device answers. */
    async sign(name: string) {
      await page.getByLabel('Type your full name').fill(name);
      await press('Sign');
      await signed
        .or(status)
        .filter({ hasText: /\S/u })
        .first()
        .waitFor({ timeout: 30_000 });
      return {
        signed: await signed.innerText(),
        status: await status.innerText(),
      };
    },
    /** The next passkey prompt is dismissed, as a person can. */
    dismissNextPrompt: () =>
      page.evaluate(() => {
        const get = navigator.credentials.get.bind(navigator.credentials);
        navigator.credentials.get = () => {
          navigator.credentials.get = get;
          return Promise.reject(new DOMException('No', 'NotAllowedError'));
        };
      }),
    /**
     * The next passkey prompt never reaches the passkey: the page is handed
     * an answer made up from what the prompt itself says (the credential's ID
     * and the challenge), with a signature nobody made.
     */
    forgeNextAnswer: () =>
      page.evaluate(() => {
        const get = navigator.credentials.get.bind(navigator.credentials);
        // Methods, not named functions: for those the test's own compiler
        // adds a helper call the page does not have.
        const as = {
          text(bytes: Uint8Array) {
            return btoa(String.fromCharCode(...bytes))
              .replaceAll('+', '-')
              .replaceAll('/', '_')
              .replaceAll('=', '');
          },
          bytes(source: BufferSource) {
            return new Uint8Array(source as ArrayBuffer);
          },
        };
        navigator.credentials.get = async (options) => {
          navigator.credentials.get = get;
          const asked = options!.publicKey!;
          const id = as.text(as.bytes(asked.allowCredentials![0]!.id));
          const site = new Uint8Array(
            await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(asked.rpId),
            ),
          );
          const made = {
            id,
            rawId: id,
            type: 'public-key',
            response: {
              authenticatorData: as.text(
                new Uint8Array([...site, 0x05, 0, 0, 0, 9]),
              ),
              clientDataJSON: as.text(
                new TextEncoder().encode(
                  JSON.stringify({
                    type: 'webauthn.get',
                    challenge: as.text(as.bytes(asked.challenge)),
                    origin: location.origin,
                    crossOrigin: false,
                  }),
                ),
              ),
              signature: as.text(new Uint8Array(70).fill(7)),
            },
            clientExtensionResults: {},
          };
          return {
            toJSON() {
              return made;
            },
          } as unknown as Credential;
        };
      }),
    /** Save the signed receipt the page offers. */
    bundle: () => saved('Download signed receipt'),
  };
}
export type CustomerSigner = Awaited<ReturnType<typeof customerSigner>>;

/** The attending staff member's Customer access page (identity origin). */
export async function confirmCustomerAccess(page: Page, output: string) {
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.locator('#terms p').first().waitFor();
  const terms = await page.locator('#terms p').allInnerTexts();
  await page.getByRole('button', { name: 'Confirm with passkey' }).click();
  const link = page.getByLabel(output, { exact: true });
  await link.waitFor();
  return { terms, link: await link.inputValue() };
}
