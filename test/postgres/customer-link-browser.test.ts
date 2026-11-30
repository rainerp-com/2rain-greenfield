// postgres-suite: postgres-29 (estimate 250 s)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, createHash, X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { contactBackchannel } from '../../apps/api/src/contact-channel.js';
import { contactHandler } from '../../apps/api/src/contact-http.js';
import { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import {
  archivedServingQuery,
  assertArchivedTenantEnvelope,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-customization-runtime.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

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
  async (t) => {
    let phase = 'preparing the released fixture';
    const checkpoint = (next: string) => {
      phase = next;
      process.stderr.write('customer-link browser · ' + phase + '\n');
    };
    t.signal.addEventListener(
      'abort',
      () => {
        process.stderr.write(
          'customer-link browser stopped during ' + phase + '\n',
        );
      },
      { once: true },
    );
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
          checkpoint('installing the preceding reader');
          await withArchivedCustomizationRuntime(
            'aee8e3f216b12cf2fe289d0fc78549f6dec518f8',
            async (run) => {
              checkpoint('compiling the declaration-free envelope');
              await assertArchivedTenantEnvelope(run);
              checkpoint(
                'loading the released customer Task on the preceding reader',
              );
              const result = await run(archivedServingQuery, {
                databaseUrl: f.databaseUrl,
                identity: f.app.runtime.identity,
                queryId: 'northstar.app:query.' + f.local + '_get',
              });
              assert.ok(
                result &&
                  typeof result === 'object' &&
                  'outcome' in result &&
                  'code' in result,
                JSON.stringify(result),
              );
              assert.equal(result.outcome, 'refused', JSON.stringify(result));
              assert.equal(
                result.code,
                'UNSUPPORTED_RUNTIME_CAPABILITY',
                JSON.stringify(result),
              );
            },
          );
          checkpoint('starting the ERP and the passkey browser');
          const erp = createSurfaceRuntimeServer(f.app.runtime.entry, {
            contactStaffOrigin: staffOrigin,
            documents: f.app.runtime.documents!,
            queryGateway: f.app.runtime.queryGateway,
            operationGateway: f.app.runtime.operationGateway,
            operationMediation: f.app.runtime.operationMediation,
          });
          servers.push(erp);
          const recordUrl = new URL('http://127.0.0.1:' + (await listen(erp)));
          recordUrl.searchParams.set(
            'surface',
            'northstar.app:surface.' + f.local + '_detail',
          );
          recordUrl.searchParams.set('record', f.job.recordId);
          recordUrl.searchParams.set(
            'northstar.app:parameter.' + f.local + '_get_legal_entity_scope',
            company,
          );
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
            const passkeyBrowser = async () => {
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
              return { ctx, page };
            };
            checkpoint('registering the attending staff passkey');
            const attending = await passkeyBrowser();
            const register = secret();
            await f.pool.query(
              `INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,token_digest,kind,expires_at)
              VALUES($1,$2,$3,$4,'spare',clock_timestamp()+interval '5 minutes')`,
              [
                f.staff.tenantId,
                f.staff.environmentId,
                f.principalId,
                digest(register),
              ],
            );
            await attending.page.goto(
              staffOrigin + '/enroll#invite=' + register,
            );
            const enrolledStaff = attending.page.waitForResponse(
              (r) => r.url() === staffOrigin + '/finish',
            );
            await attending.page
              .getByRole('button', { name: 'Create a passkey' })
              .click();
            assert.equal(
              (await enrolledStaff).status(),
              200,
              'fixture staff registration failed',
            );
            await attending.ctx.addCookies([
              {
                name: '__Host-identity-session',
                value: f.staffSession,
                url: staffOrigin,
                secure: true,
                httpOnly: true,
                sameSite: 'Strict',
              },
            ]);
            const confirm = async (
              action: string,
              record: string,
              version?: string,
              previous?: string,
              definition = f.link.definitionId,
            ) => {
              checkpoint('staff ' + action);
              const fragment = new URLSearchParams({
                action,
                company,
                definition,
                record,
              });
              if (version) fragment.set('version', version);
              if (previous) fragment.set('predecessor', previous);
              if (action === 'revoke') {
                await attending.page.goto(recordUrl.href);
                const activity = attending.page.getByRole('region', {
                  name: 'Customer access',
                });
                const access = activity
                  .getByRole('listitem')
                  .filter({ hasText: 'Update released for delivery' });
                await access.waitFor();
                assert.match(await access.innerText(), /Morgan Ellison/u);
                assert.ok(
                  (await access.innerText()).includes(f.publication.versionId),
                );
                const revoke = attending.page.getByRole('link', {
                  name: 'Revoke invitation',
                  exact: true,
                });
                if (!(await revoke.isVisible())) {
                  await attending.page
                    .getByLabel('More record actions', { exact: true })
                    .click();
                }
                const target = new URL((await revoke.getAttribute('href'))!);
                assert.equal(target.origin, staffOrigin);
                assert.equal(
                  new URLSearchParams(target.hash.slice(1)).get('predecessor'),
                  previous,
                );
                await revoke.click();
              } else {
                await attending.page.goto(
                  staffOrigin + '/customer-links#' + fragment.toString(),
                );
              }
              const preview = attending.page.waitForResponse(
                (r) => r.url() === staffOrigin + '/contact-review',
              );
              await attending.page
                .getByRole('button', { name: 'Review', exact: true })
                .click();
              assert.equal(
                (await preview).status(),
                200,
                'staff could not review this record',
              );
              const done = attending.page.waitForResponse(
                (r) => r.url() === staffOrigin + '/finish',
              );
              await attending.page
                .getByRole('button', { name: 'Confirm with passkey' })
                .click();
              const confirmation = await done;
              assert.equal(
                confirmation.status(),
                200,
                'the staff confirmation did not commit',
              );
              return (await confirmation.json()) as {
                contactEnrollment?: string;
                contactInvitation?: string;
                revoked?: boolean;
              };
            };
            const contactBrowser = async (
              record: string,
              action = 'enroll-start',
            ) => {
              checkpoint('attending contact enrollment');
              const { ctx, page } = await passkeyBrowser();
              const enrollment = await confirm(action, record);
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
            const issued = await confirm(
              'issue',
              f.job.recordId,
              f.publication.versionId,
            );
            assert.ok(issued.contactInvitation);
            const invited = {
              url: issued.contactInvitation,
              claims: f.identity.invitations.read(
                new URLSearchParams(
                  new URL(issued.contactInvitation).hash.slice(1),
                ).get('invite'),
                origin,
              ),
            };
            checkpoint('trying the forwarded invitation');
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
            checkpoint('redeeming the invitation as its named contact');
            await first.page.goto(invited.url);
            await first.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            await first.page
              .getByRole('heading', { name: f.link.label })
              .waitFor();
            checkpoint('installing the simulated audit outage');
            await f.pool.query(
              "CREATE FUNCTION public.reject_customer_read() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'simulated audit outage'; END $$",
            );
            await f.pool.query(
              "CREATE TRIGGER deny_disclosure BEFORE INSERT ON platform.contact_access_events FOR EACH ROW WHEN(NEW.event_type='disclose') EXECUTE FUNCTION public.reject_customer_read()",
            );
            try {
              checkpoint('reading with the audit store unavailable');
              const refusal = await first.page.evaluate(async () => {
                const csrf =
                  document.querySelector<HTMLMetaElement>(
                    'meta[name="csrf"]',
                  )!.content;
                const response = await fetch('/read', {
                  method: 'POST',
                  credentials: 'same-origin',
                  signal: AbortSignal.timeout(10000),
                  headers: {
                    'content-type': 'application/json',
                    'x-contact-csrf': csrf,
                  },
                  body: '{}',
                });
                return {
                  status: response.status,
                  receipt: response.headers.get('x-access-receipt'),
                  body: await response.text(),
                };
              });
              assert.equal(refusal.status, 403);
              assert.equal(refusal.receipt, null);
              assert.ok(
                !refusal.body.includes('%PDF-'),
                'audit failure delivered PDF bytes',
              );
              checkpoint('checking the audit count after the refused read');
              assert.equal(await f.events(invited.claims.grant, 'disclose'), 0);
            } finally {
              checkpoint('restoring the audit store');
              await f.pool.query(
                'DROP TRIGGER deny_disclosure ON platform.contact_access_events',
              );
              await f.pool.query('DROP FUNCTION public.reject_customer_read()');
            }
            checkpoint('reading after restoration of the audit store');
            const read = first.page.waitForResponse(
              (r) => r.url() === origin + '/read',
            );
            await first.page
              .getByRole('button', { name: 'Read published update' })
              .click();
            checkpoint('observing the delivered PDF response');
            const response = await read;
            assert.ok(response.ok());
            assert.equal(response.headers()['content-type'], 'application/pdf');
            assert.equal(await f.events(invited.claims.grant, 'disclose'), 1);
            assert.ok(response.headers()['x-access-receipt']);
            await confirm(
              'revoke',
              f.job.recordId,
              undefined,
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
              (
                await first.page.request.get(staffOrigin + '/customer-links')
              ).status(),
              403,
            );
            // Recovery is a later attended visit. Advance only the fixture's rate windows.
            await f.pool.query(
              "UPDATE platform.staff_attempts SET window_start=window_start-interval '1 day' WHERE tenant_id=$1 AND environment_id=$2",
              [f.staff.tenantId, f.staff.environmentId],
            );
            const recovered = await contactBrowser(f.job.recordId, 'recover');
            const replacement = await confirm(
              'issue',
              f.job.recordId,
              f.publication.versionId,
            );
            assert.ok(replacement.contactInvitation);
            await recovered.page.goto(replacement.contactInvitation);
            await recovered.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            await recovered.page
              .getByRole('heading', { name: f.link.label })
              .waitFor();
            assert.equal(
              (await first.ctx.cookies(staffOrigin)).some(
                (c) => c.name === '__Host-contact-session',
              ),
              false,
            );
            await f.pool.query(
              "UPDATE platform.staff_attempts SET window_start=window_start-interval '1 day' WHERE tenant_id=$1 AND environment_id=$2",
              [f.staff.tenantId, f.staff.environmentId],
            );
            for (const publication of f.publications) {
              const separatelyIssued = await confirm(
                'issue',
                publication.record,
                publication.version,
                undefined,
                publication.definition,
              );
              assert.ok(separatelyIssued.contactInvitation);
              await recovered.page.goto(separatelyIssued.contactInvitation);
              await recovered.page
                .getByRole('button', { name: 'Continue with passkey' })
                .click();
              await recovered.page
                .getByRole('heading', { name: publication.heading })
                .waitFor();
              const request = recovered.page.waitForResponse(
                (r) => r.url() === origin + '/read',
              );
              await recovered.page
                .getByRole('button', { name: 'Read published update' })
                .click();
              const response = await request;
              assert.equal(response.status(), 200);
              const event = await f.pool.query(
                'SELECT version_id FROM platform.contact_access_events WHERE event_id=$1 AND record_id=$2 AND event_type=$3',
                [
                  response.headers()['x-access-receipt'],
                  publication.record,
                  'disclose',
                ],
              );
              assert.equal(event.rows[0]?.version_id, publication.version);
            }
          } catch (error) {
            process.stderr.write(
              'customer-link browser failed during ' +
                phase +
                ': ' +
                (error instanceof Error
                  ? error.name +
                    ' ' +
                    error.message
                      .split('\n')[0]
                      ?.replace(/https?:\/\/\S+/gu, '[URL]')
                  : 'failure') +
                '\n',
            );
            throw new Error('Browser journey failed during ' + phase, {
              cause: error,
            });
          } finally {
            await browser.close();
          }
        },
        origin,
        staffOrigin,
        true,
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
