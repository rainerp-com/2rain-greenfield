// postgres-suite: postgres-464 (estimate 283 s)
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
import { setTimeout as delay } from 'node:timers/promises';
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
  async () => {
    let phase = 'registering the attending staff passkey';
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
          await withArchivedCustomizationRuntime(
            '22d825a62b25f3e4efdb47db6b6375f409c8e9df',
            async (run) => {
              await assertArchivedTenantEnvelope(run);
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
          const erp = createSurfaceRuntimeServer(f.app.runtime.entry, {
            contactStaffOrigin: staffOrigin,
            stepButtons: f.app.runtime.stepButtons,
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
                // Match the identity service's top-level ERP handoff cookie.
                sameSite: 'Lax',
              },
            ]);
            const confirm = async (
              action: string,
              record: string,
              version?: string,
              previous?: string,
              definition = f.link.definitionId,
              raceRead?: () => Promise<unknown>,
            ) => {
              phase = 'confirming ' + action + ' on the staff origin';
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
                await access.first().waitFor();
                assert.match(await access.innerText(), /Morgan Ellison/u);
                assert.ok(
                  (await access.innerText()).includes(f.publication.versionId),
                );
                await attending.page.locator('main').evaluate((main) => {
                  for (const one of main.querySelectorAll('details'))
                    one.open = true;
                });
                await attending.page
                  .getByRole('button', { name: 'Customer access' })
                  .click();
                const field = (name: string) =>
                  attending.page.locator(`[name="ask:${name}"]`);
                await field('act').selectOption('Revoke invitation');
                await attending.page
                  .getByRole('button', { name: 'Review' })
                  .click();
                const revoke = attending.page.locator('[data-step-onward]');
                await revoke.or(field('on')).first().waitFor();
                if (!(await revoke.isVisible())) {
                  await field('on').selectOption({
                    value: `${definition}||${previous!}`,
                  });
                  await attending.page
                    .getByRole('button', { name: 'Review' })
                    .click();
                  await revoke.waitFor();
                }
                const read = await attending.page.locator('main').innerText();
                assert.match(read, /Morgan Ellison/u);
                assert.ok(read.includes(f.publication.versionId));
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
              const [preview] = await Promise.all([
                attending.page.waitForResponse(
                  (r) => r.url() === staffOrigin + '/contact-review',
                ),
                attending.page
                  .getByRole('button', { name: 'Review', exact: true })
                  .click(),
              ]);
              assert.equal(
                preview.status(),
                200,
                'staff could not review this record',
              );
              const finish = () =>
                Promise.all([
                  attending.page.waitForResponse(
                    (r) => r.url() === staffOrigin + '/finish',
                  ),
                  attending.page
                    .getByRole('button', { name: 'Confirm with passkey' })
                    .click(),
                ]);
              let confirmation;
              if (raceRead) {
                const blocker = await f.pool.connect();
                const waitForLock = async (role: string) => {
                  const until = performance.now() + 5000;
                  do {
                    const observed = await f.pool.query(
                      'SELECT FROM pg_stat_activity WHERE datname=current_database() AND usename=$1 AND cardinality(pg_blocking_pids(pid))>0',
                      [role],
                    );
                    if (observed.rowCount) return;
                    await delay(10);
                  } while (performance.now() < until);
                  assert.fail(role + ' did not reach the contested lock');
                };
                try {
                  await blocker.query('BEGIN');
                  await blocker.query(
                    'SELECT FROM platform.contact_accounts WHERE contact_id=$1 FOR UPDATE',
                    [f.morgan],
                  );
                  const read = raceRead();
                  await waitForLock('north_star_contact');
                  const pending = finish();
                  await waitForLock('north_star_identity');
                  await blocker.query('COMMIT');
                  [confirmation] = await pending;
                  await read;
                } finally {
                  await blocker.query('ROLLBACK');
                  blocker.release();
                }
              } else [confirmation] = await finish();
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
            const perm = 'northstar.documents:permission.view';
            const withdrawn = await f.pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
              [perm],
            );
            assert.ok(withdrawn.rowCount);
            try {
              await attending.page.goto(recordUrl.href);
              assert.ok(
                (await attending.page.locator('main').innerText()).includes(
                  f.marker,
                ),
                'document denial hid the authorized job',
              );
              assert.equal(
                await attending.page
                  .getByRole('button', { name: 'Customer access' })
                  .count(),
                0,
              );
            } finally {
              await f.pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])',
                [perm, withdrawn.rows.map((r) => r.role_id)],
              );
            }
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
            phase = 'trying the forwarded invitation';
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
            phase = 'redeeming the invitation as its named contact';
            await first.page.goto(invited.url);
            await first.page.evaluate(() => {
              const get = navigator.credentials.get.bind(navigator.credentials);
              navigator.credentials.get = async () => {
                navigator.credentials.get = get;
                throw new DOMException('Canceled', 'NotAllowedError');
              };
            });
            await first.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            await first.page
              .getByRole('status')
              .filter({ hasText: 'unavailable' })
              .waitFor();
            await first.page
              .getByRole('button', { name: 'Continue with passkey' })
              .click();
            await first.page
              .getByRole('heading', { name: f.link.label })
              .waitFor();
            await f.pool.query(
              "CREATE FUNCTION public.reject_customer_read() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'simulated audit outage'; END $$",
            );
            await f.pool.query(
              "CREATE TRIGGER deny_disclosure BEFORE INSERT ON platform.contact_access_events FOR EACH ROW WHEN(NEW.event_type='disclose') EXECUTE FUNCTION public.reject_customer_read()",
            );
            try {
              phase = 'reading with the audit store unavailable';
              const refusal = await first.page.evaluate(async () => {
                const csrf =
                  document.querySelector<HTMLMetaElement>(
                    'meta[name="csrf"]',
                  )!.content;
                const response = await fetch(
                  location.pathname.replace('/task/', '/read/'),
                  {
                    method: 'POST',
                    credentials: 'same-origin',
                    signal: AbortSignal.timeout(10000),
                    headers: {
                      'content-type': 'application/json',
                      'x-contact-csrf': csrf,
                    },
                    body: '{}',
                  },
                );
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
              assert.equal(await f.events(invited.claims.grant, 'disclose'), 0);
            } finally {
              await f.pool.query(
                'DROP TRIGGER deny_disclosure ON platform.contact_access_events',
              );
              await f.pool.query('DROP FUNCTION public.reject_customer_read()');
            }
            phase = 'reading after restoration of the audit store';
            const read = first.page.waitForResponse((r) =>
              r.url().startsWith(origin + '/read/'),
            );
            await first.page
              .getByRole('button', { name: 'Read published update' })
              .click();
            const response = await read;
            assert.ok(response.ok());
            assert.equal(response.headers()['content-type'], 'application/pdf');
            assert.equal(await f.events(invited.claims.grant, 'disclose'), 1);
            assert.ok(response.headers()['x-access-receipt']);
            await f.pool.query(
              `INSERT INTO platform.contact_access_events(tenant_id,environment_id,company_id,event_type,actor_id,account_id,issuer_id,entity_id,record_id,definition_id,release_id,grant_id,version_id)
              SELECT tenant_id,environment_id,company_id,'refuse',actor_id,account_id,issuer_id,entity_id,record_id,definition_id,release_id,grant_id,version_id
              FROM platform.contact_access_events,generate_series(1,49) WHERE event_type='issue' AND grant_id=$1`,
              [invited.claims.grant],
            );
            await confirm(
              'revoke',
              f.job.recordId,
              undefined,
              invited.claims.grant,
              f.link.definitionId,
              async () => {
                const [reply] = await Promise.all([
                  first.page.waitForResponse((r) =>
                    r.url().startsWith(origin + '/read'),
                  ),
                  first.page
                    .getByRole('button', { name: 'Read published update' })
                    .click(),
                ]);
                assert.equal(
                  reply.status(),
                  200,
                  'the read that acquired the lock first was aborted',
                );
              },
            );
            const retry = first.page.waitForResponse((r) =>
              r.url().startsWith(origin + '/read/'),
            );
            await first.page
              .getByRole('button', { name: 'Read published update' })
              .click();
            const denial = await retry;
            assert.equal(denial.status(), 403);
            assert.equal(denial.headers()['x-access-receipt'], undefined);
            // Navigate with the contact's browser, cookie jar and pinned TLS origin.
            const probe = await first.ctx.newPage();
            for (const path of [
              origin + '/task',
              origin + '/customer-links',
              staffOrigin + '/customer-links',
            ]) {
              const denied = await probe.goto(path);
              assert.equal(denied?.status(), 403);
            }
            await probe.close();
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
            const earlierTab = await recovered.ctx.newPage();
            await earlierTab.goto(recovered.page.url());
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
              assert.equal(
                (await earlierTab.reload())?.status(),
                403,
                'the earlier Task URL opened the other publication',
              );
              const request = recovered.page.waitForResponse((r) =>
                r.url().startsWith(origin + '/read/'),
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
            throw new Error(
              `Browser journey failed during ${phase}: ${String(error)}`,
              { cause: error },
            );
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
