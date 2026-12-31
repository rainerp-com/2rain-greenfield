// postgres-suite: postgres-779 (estimate 307 s)
/**
 * READ-LINK-90-1, by clicking: the company fills in 14 days to answer and 90 to
 * read, the approver reads what that means, the customer opens the same link on
 * 1, 3 and 20 June on a phone, and a published change ends it and names it.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

import { contactHandler } from '../../apps/api/src/contact-http.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import {
  LINES,
  TYPE,
  at,
  id,
  readLinkWorld,
} from '../helpers/read-link-world.js';
import { LINKS_LIST, linksAgain } from '../helpers/links-again.js';

test('READ-LINK-90-1 by clicking', { timeout: 1_200_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'read-link-'));
  await promisify(execFile)('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
    ...['-subj', '/CN=contact.customer.test', '-addext'],
    'subjectAltName=DNS:contact.customer.test',
    ...['-keyout', join(dir, 'key'), '-out', join(dir, 'cert')],
  ]);
  const cert = await readFile(join(dir, 'cert'));
  const server = createServer({ key: await readFile(join(dir, 'key')), cert });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      resolve();
    }),
  );
  const origin =
    'https://contact.customer.test:' +
    String((server.address() as AddressInfo).port);
  const browser = await chromium.launch({
    ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=MAP contact.customer.test 127.0.0.1',
      '--ignore-certificate-errors-spki-list=' +
        createHash('sha256')
          .update(
            new X509Certificate(cert).publicKey.export({
              format: 'der',
              type: 'spki',
            }),
          )
          .digest('base64'),
    ],
  });
  try {
    await withCustomerLink(
      'read-link-clicks',
      async (f) => {
        const w = await readLinkWorld(f);
        server.on(
          'request',
          contactHandler(f.realm, f.reader, async (path, input) =>
            path === '/contact/begin'
              ? ((await f.identity.begin(
                  String(input.flow),
                  input.token,
                  input.enroll === true,
                )) as unknown as Record<string, unknown>)
              : f.identity.finish(
                  String(input.flow),
                  input.token,
                  input.credential as never,
                  { spend: () => Promise.resolve() } as never,
                ),
          ),
        );
        const look = draftCustomerLink(
          (await f.customize.service.targets()).customerLinkTargets!,
          w.linkChoice('Look at quote', false, { readableDays: 90 }),
        );
        await f.live(look);
        const office = async () => {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: f.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(120_000);
          return page;
        };
        let ask = '';

        await t.test(
          'the company fills in the days to read, and the approver reads how long and what ends it early',
          async () => {
            const page = await office();
            const said = async () =>
              (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const fill = async (read: string) => {
              await page.goto(f.app.baseUrl + '/?customize');
              const form = page.locator('form', {
                has: page.locator(
                  'input[name="revisionId"][value$="repair_quote_sheet_1"]',
                ),
              });
              await form.getByLabel('Action label').fill('Approve quote');
              const days = form.getByLabel(
                'Keep it readable for days (1 to 90)',
              );
              assert.equal(await days.inputValue(), '', 'days were chosen');
              for (const [name, move] of [
                ['approveOperationId', 'Approve'],
                ['declineOperationId', 'Decline'],
              ] as const) {
                const choice = form.locator(`select[name=${name}]`);
                await choice.selectOption(
                  (await choice
                    .locator('option', { hasText: move })
                    .getAttribute('value'))!,
                );
              }
              await form.locator('[name=maximumLifetimeDays]').fill('14');
              await days.fill(read);
              await form
                .getByRole('button', { name: 'Review customer link' })
                .click();
              await page.waitForLoadState('load');
            };
            await fill('5');
            assert.match(
              await said(),
              /A link stays readable at least as long as the customer can answer\./u,
            );
            await fill('90');
            const review = await said();
            assert.match(review, /for up to 90 days\./u);
            assert.match(
              review,
              /can accept the amount as it was sent for 14 days from the sending\./u,
            );
            assert.match(
              review,
              /It ends for good when the company withdraws it, .* and with every change published in Customize or rolled back.* Whoever holds the passkey of that contact can read it to the last day/u,
            );
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click();
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
            await page.context().close();
            const { rows } = await f.pool.query<{
              definition: string;
              hours: number;
              days: number;
            }>(
              `SELECT l->>'definitionId' AS definition,(l->>'maximumLifetimeHours')::int AS hours,(l->>'readableDays')::int AS days
              FROM jsonb_array_elements(platform.document_app($1,$2)->'customerLinks') l WHERE l #>> '{purpose,kind}'='decide'`,
              w.scope,
            );
            assert.deepEqual(
              rows.map((row) => [row.hours, row.days]),
              [[336, 90]],
            );
            ask = rows[0]!.definition;
          },
        );

        await t.test(
          'the customer opens the same link on 1, 3 and 20 June with the same passkey',
          async () => {
            await w.clock(at('06-01'));
            const context = await browser.newContext({
              viewport: { width: 390, height: 844 },
            });
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            const cdp = await context.newCDPSession(page);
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
            const waits = await w.quote('Not answered'),
              answers = await w.quote('Answered');
            const enrolled = await f.staffAction(
              'enroll-start',
              waits.record,
              null,
              null,
              company,
              ask,
            );
            await page.goto(enrolled.contactEnrollment!);
            await page.getByRole('button', { name: 'Create passkey' }).click();
            await page.getByText(/Passkey enrolled/u).waitFor();
            const one = await w.send(waits.record, waits.version, ask),
              two = await w.send(answers.record, answers.version, ask);
            const open = async (url: string) => {
              await page.goto('about:blank');
              await page.goto(url);
              await page
                .getByRole('button', { name: 'Continue with passkey' })
                .click();
              await page
                .getByRole('heading', { name: 'Approve quote' })
                .waitFor();
              return (await page.innerText('main')).replace(/\s+/gu, ' ');
            };
            const approve = page.getByRole('button', {
              name: 'Approve this version',
            });

            const first = await open(one.url);
            assert.match(
              first,
              /Sent on Tuesday, June 1, 2027\. You read it as it was sent, until Monday, August 30, 2027, 10:0\d \(America\/Toronto\) at the latest\. You can answer until Tuesday, June 15, 2027, 10:0\d/u,
            );

            await w.clock(at('06-03'));
            await open(two.url);
            await page
              .getByRole('button', { name: 'Review issued version' })
              .click();
            await approve.click();
            await page
              .getByRole('status')
              .filter({ hasText: /^Approved · Decision receipt / })
              .waitFor();

            await w.clock(at('06-20'));
            const later = await open(one.url);
            assert.match(
              later,
              /You could answer until Tuesday, June 15, 2027, 10:0\d \(America\/Toronto\)\. Ask for a new one\./u,
            );
            assert.equal(await approve.count(), 0, 'an answer is offered');
            await page
              .getByRole('button', { name: 'Read published update' })
              .click();
            await page
              .getByRole('status')
              .filter({ hasText: 'Access receipt' })
              .waitFor();
            assert.equal(await approve.count(), 0);

            assert.match(
              await open(two.url),
              /You approved this on Thursday, June 3, 2027\./u,
            );
            await page
              .getByRole('status')
              .filter({ hasText: /^Approved · Decision receipt / })
              .waitFor();
            assert.equal(await approve.count(), 0);
            await context.close();
          },
        );

        await t.test(
          'a published change ends reading too: the approver reads how many, and the sender finds those to send again',
          async () => {
            await w.clockBack();
            const q = await w.quote('Still to read'),
              removed = await w.quote('A line gone'),
              answered = await w.quote('Answered now');
            const link = await w.send(q.record, q.version, look.definitionId);
            await w.send(removed.record, removed.version, look.definitionId);
            const done = await w.send(answered.record, answered.version, ask);
            const unanswered = await w.quote('Never answered');
            await w.send(unanswered.record, unanswered.version, ask);
            await w.removeLine(removed);
            const before = (await f.customize.service.openCustomerLinks())!;
            assert.ok(await w.answer(done, (await w.open(done))!));
            const after = (await f.customize.service.openCustomerLinks())!;
            assert.deepEqual(
              [after.links, after.ofDays],
              [before.links, before.ofDays - 1],
              'an answered link that can still be read ends too, and is not listed',
            );
            await f.live({
              kind: 'addRecordType',
              label: 'Unrelated Note',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            });
            assert.equal(await w.open(link), null, 'read after the change');
            assert.equal(await w.open(done), null, 'read after the change');
            const again = linksAgain(f, company);
            await again.make();
            const list = () => again.read();
            let listed = await list();
            const of = (record: string) =>
              listed.filter((row) => row.recordId === record);
            assert.equal(of(unanswered.record).length, 1);
            assert.deepEqual(
              of(q.record).map((row) => row.versionId),
              [q.version],
            );
            assert.deepEqual(
              of(removed.record).map((row) => row.versionId),
              [null],
              'a paper with a line that is gone is offered as it is',
            );
            assert.deepEqual(of(answered.record), []);
            // Twenty days on: still worth reading, too late to answer.
            await w.clock(Date.now() + 20 * 86_400_000);
            listed = await list();
            assert.equal(of(q.record).length, 1);
            const [late] = of(unanswered.record);
            assert.ok(
              late?.lapsed && late.again,
              'nobody reads that sending it again opens the answer again',
            );
            assert.equal(of(q.record)[0]!.lapsed, null);
            await w.clock(Date.now());
            // Who may not open the lines of a quote is not told what stands of
            // its link: the page opens on what is left and says what is not.
            const opened = async () => {
              const answer = await fetch(
                `${f.app.baseUrl}/?${new URLSearchParams({
                  surface: LINKS_LIST,
                  [id(`parameter.${TYPE}_list_legal_entity_scope`)]: company,
                }).toString()}`,
                { headers: { cookie: 'northstar-demo-actor=manager' } },
              );
              const html = await answer.text();
              return {
                status: answer.status,
                said: html
                  .replace(/<script[\s\S]*?<\/script>/gu, ' ')
                  .replace(/<[^>]+>/gu, ' ')
                  .replace(/\s+/gu, ' '),
              };
            };
            const lines = (value: string) =>
              f.pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`,
                [...w.scope, id(`permission.${LINES}_read`)],
              );
            assert.doesNotMatch((await opened()).said, /not shown to you/u);
            assert.ok((await lines('now()')).rowCount);
            try {
              const { status, said } = await opened();
              assert.equal(status, 200, said.slice(0, 600));
              assert.match(said, /Still to read/u);
              assert.match(said, /Now[^.]*: not shown to you\./u);
            } finally {
              await lines('NULL');
            }
            const right = await f.pool.query(
              `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
              w.scope,
            );
            await assert.rejects(
              list(),
              'a person who may not send these links read how many there are',
            );
            for (const grant of right.rows as Record<string, unknown>[])
              await f.pool.query(
                'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)',
                [JSON.stringify(grant)],
              );
            const anew = await w.send(q.record, q.version, look.definitionId);
            assert.ok(await w.seen((await w.open(anew))!));
          },
        );
      },
      origin,
    );
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
