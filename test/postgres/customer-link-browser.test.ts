// postgres-suite: postgres-29 (estimate 250 s)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, createHash, X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { contactBackchannel } from '../../apps/api/src/contact-channel.js';
import { contactHandler } from '../../apps/api/src/contact-http.js';
import { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';

const listen = async (server: Server) => {
  await new Promise<void>((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return address.port;
};
test(
  'contact passkeys enroll on their own origin and open only the addressed Task',
  { timeout: 600000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'contact-browser-'));
    const servers: Server[] = [];
    try {
      await promisify(execFile)('openssl', [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,DNS:contact.customer.test',
        '-keyout',
        join(dir, 'key'),
        '-out',
        join(dir, 'cert'),
      ]);
      const tls = {
        key: await readFile(join(dir, 'key')),
        cert: await readFile(join(dir, 'cert')),
      };
      const contact = createServer(tls),
        id = createServer(tls);
      servers.push(contact, id);
      const origin = 'https://contact.customer.test:' + (await listen(contact)),
        staffOrigin = 'https://localhost:' + (await listen(id));
      await withCustomerLink(
        'contact-browser',
        async (f) => {
          const key = randomBytes(32);
          id.on(
            'request',
            identityHandler(
              new StaffIdentity(
                f.identityPool,
                f.staff,
                randomBytes(32),
                f.identity,
              ),
              [],
              key,
            ),
          );
          contact.on(
            'request',
            contactHandler(
              f.realm,
              f.reader,
              contactBackchannel(staffOrigin, key, tls.cert),
            ),
          );
          const spki = createHash('sha256')
            .update(
              new X509Certificate(tls.cert).publicKey.export({
                format: 'der',
                type: 'spki',
              }),
            )
            .digest('base64');
          const installed = [
            chromium.executablePath(),
            '/usr/bin/google-chrome',
            '/opt/google/chrome/chrome',
          ].find(existsSync);
          const browser = await chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
            args: [
              '--no-proxy-server',
              '--host-resolver-rules=MAP contact.customer.test 127.0.0.1',
              '--ignore-certificate-errors-spki-list=' + spki,
            ],
          });
          try {
            const contactBrowser = async (record: string) => {
              const ctx = await browser.newContext({
                viewport: { width: 390, height: 844 },
              });
              const page = await ctx.newPage();
              page.setDefaultTimeout(10000);
              const cdp = await ctx.newCDPSession(page);
              await cdp.send('WebAuthn.enable');
              await cdp.send('WebAuthn.addVirtualAuthenticator', {
                options: {
                  protocol: 'ctap2',
                  transport: 'internal',
                  hasResidentKey: true,
                  hasUserVerification: true,
                  isUserVerified: true,
                  automaticPresenceSimulation: true,
                },
              });
              const enrollment = await f.staffAction('enroll-start', record);
              assert.ok(enrollment.contactEnrollment);
              await page.goto(enrollment.contactEnrollment);
              assert.equal(new URL(page.url()).hash, '');
              const finished = page.waitForResponse(
                (r) => r.url() === origin + '/finish',
              );
              await page
                .getByRole('button', { name: 'Create passkey' })
                .click();
              assert.equal((await finished).status(), 200);
              await page.getByText(/Passkey enrolled/).waitFor();
              assert.equal(
                (await ctx.cookies()).some(
                  (c) => c.name === '__Host-contact-session',
                ),
                false,
              );
              return { page, ctx };
            };
            const first = await contactBrowser(f.job.recordId),
              second = await contactBrowser(f.other.recordId);
            const invited = await f.issue();
            await second.page.goto(invited.url);
            const refused = second.page.waitForResponse(
              (r) => r.url() === origin + '/finish',
            );
            await second.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            assert.equal((await refused).status(), 403);
            assert.equal(
              (await f.pool.query('SELECT FROM platform.contact_sessions'))
                .rowCount,
              0,
            );
            await first.page.goto(invited.url);
            await first.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            await first.page
              .getByRole('heading', { name: f.link.label })
              .waitFor();
            const read = first.page.waitForResponse(
              (r) => r.url() === origin + '/read',
            );
            await first.page
              .getByRole('button', { name: 'Read published update' })
              .click();
            const response = await read;
            assert.ok(response.ok());
            assert.equal(response.headers()['content-type'], 'application/pdf');
            assert.equal(await f.events(invited.claims.grant, 'disclose'), 1);
            assert.ok(response.headers()['x-access-receipt']);
            await f.staffAction(
              'revoke',
              f.job.recordId,
              null,
              invited.claims.grant,
            );
            const retry = first.page.waitForResponse(
              (r) => r.url() === origin + '/read',
            );
            await first.page
              .getByRole('button', { name: 'Read published update' })
              .click();
            const denial = await retry;
            assert.equal(denial.status(), 403);
            assert.equal(denial.headers()['x-access-receipt'], undefined);
            assert.equal(
              (await first.page.request.get(origin + '/task')).status(),
              403,
            );
            assert.equal(
              (
                await first.page.request.get(origin + '/customer-links')
              ).status(),
              403,
            );
            assert.equal(
              (await first.ctx.cookies(staffOrigin)).some(
                (c) => c.name === '__Host-contact-session',
              ),
              false,
            );
          } finally {
            await browser.close();
          }
        },
        origin,
        staffOrigin,
      );
    } finally {
      for (const server of servers) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      await rm(dir, { recursive: true, force: true });
    }
  },
);
