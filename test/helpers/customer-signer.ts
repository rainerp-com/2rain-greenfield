import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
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

/** A passkey's answer, as the page sends it. */
interface AuthenticationResponseJSON {
  id: string;
  rawId: string;
  type: 'public-key';
  response: {
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
    userHandle?: string;
  };
  clientExtensionResults: Record<string, never>;
}

/** The identity service's own passkey library, resolved as it resolves it. */
export const { verifyAuthenticationResponse } = createRequire(
  resolve('apps/api/src/contact-identity.ts'),
)('@simplewebauthn/server') as {
  verifyAuthenticationResponse: (input: {
    expectedRPID: string;
    expectedOrigin: string;
    expectedChallenge: string;
    requireUserVerification: boolean;
    response: AuthenticationResponseJSON;
    credential: {
      id: string;
      publicKey: Uint8Array;
      counter: number;
    };
  }) => Promise<{
    verified: boolean;
    authenticationInfo: { credentialDeviceType: string };
  }>;
};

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
  /** What the passkey answered at sign-in: held here, never printed. */
  let signInAnswer: AuthenticationResponseJSON | undefined;
  /** Opens a one-time link; a failure names the page, never the link. */
  const follow = async (link: string) => {
    const { origin, pathname } = new URL(link);
    assert.equal(origin, signing.origin);
    const opened = await page.goto(link).then(
      () => true,
      () => false,
    );
    assert.ok(opened, 'the customer page did not open: ' + pathname);
  };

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
      await follow(link);
      await press('Create passkey');
      await status.filter({ hasText: 'Passkey enrolled.' }).waitFor();
    },
    /** Open the invitation and sign in with that passkey. */
    async open(link: string, heading: string) {
      await follow(link);
      const [finish] = await Promise.all([
        page.waitForRequest((r) => new URL(r.url()).pathname === '/finish'),
        press('Continue with passkey'),
      ]);
      await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
      signInAnswer = (
        finish.postDataJSON() as { credential: AuthenticationResponseJSON }
      ).credential;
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
     * and the challenge) and from the customer's own sign-in: the right user
     * handle, and a well-formed signature by the right key, over the sign-in
     * and not over this. Only the signature is wrong. Returns the user handle.
     */
    async forgeNextAnswer() {
      const { userHandle, signature } = signInAnswer!.response;
      assert.ok(userHandle, 'the sign-in answer carried no user handle');
      await page.evaluate(
        (lifted) => {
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
                ...lifted,
              },
              clientExtensionResults: {},
            };
            return {
              toJSON() {
                return made;
              },
            } as unknown as Credential;
          };
        },
        { userHandle, signature },
      );
      return userHandle;
    },
    /** Save the signed receipt the page offers. */
    bundle: () => saved('Download signed receipt'),
  };
}
export type CustomerSigner = Awaited<ReturnType<typeof customerSigner>>;

/** BUTTON-ACTS-2, door 7: from the record's own button on to the sign-in, with
 * everything filled in. What stood on the page before is given back. */
export async function goToCustomerAccess(
  o: {
    press(name: string): Promise<unknown>;
    fill(label: string, value: string): Promise<unknown>;
    text(): Promise<string>;
  },
  act: string,
  /** Only where it is asked: there is more than one. */
  on?: string,
) {
  await o.press('Customer access');
  await o.fill('What do you want to do?', act);
  await o.press('Review');
  if (on) {
    await o.fill('For which one', on);
    await o.press('Review');
  }
  const said = await o.text();
  await o.press('Go on at the sign-in');
  return said;
}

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
