// postgres-suite: postgres-120 (estimate 429 s)
/**
 * LINK-DAYS-1. A company chooses by clicking that the link which asks its
 * customer to approve or decline stays open for 14 days. The clock is moved in
 * the database: `staff_observed_time` is the one clock every link asks.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  createHash,
  randomBytes,
  randomUUID,
  X509Certificate,
} from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { createServer, request } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium, type Page } from '@playwright/test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { contactHandler } from '../../apps/api/src/contact-http.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { readOpenCustomerLinks } from '../../packages/postgres-provider/src/open-customer-links.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  bothWays,
  inOneCompany,
  judgesAsOne,
  manyMore,
  rightsAsOne,
  withoutSending,
} from '../helpers/ended-links.js';
import { LINKS_LIST, linksAgain } from '../helpers/links-again.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const TYPE = 'custom_repair_estimate',
  LINES = TYPE + '_lines';
const HOUR = 3_600_000,
  DAY = 24 * HOUR;
// The company's own zone, declared below, and ten in the morning there: the
// parts stand at fixed hours, so no hour of the day turns them red.
const ZONE = 'America/Toronto';
const MORNING = Date.parse('2027-01-12T10:00:00-05:00');
const CHANGED =
  'This has changed since the link was sent, so this version can no longer be approved or declined. A new link follows from the person who sent it.';

const PASSKEY =
  'To approve or decline today, open the link in your message again and confirm with your passkey.';

const table = (entity: string) => `
  SELECT ent->>'physicalTableName' AS tab, ent #>> '{optimisticRevision,column}' AS rev
  FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
  WHERE ent->>'entityId'='${id('entity.' + entity)}'`;

test('LINK-DAYS-1', { timeout: 1_500_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'link-days-'));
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
  const { port } = server.address() as AddressInfo;
  const origin = 'https://contact.customer.test:' + String(port);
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
      'link-days',
      async (f) => {
        const { tenantId, environmentId } = f.staff;
        const scope = [tenantId, environmentId];
        server.on(
          'request',
          contactHandler(f.realm, f.reader, async (path, input) => {
            const limits = { spend: () => Promise.resolve() };
            return path === '/contact/begin'
              ? ((await f.identity.begin(
                  String(input.flow),
                  input.token,
                  input.enroll === true,
                )) as unknown as Record<string, unknown>)
              : f.identity.finish(
                  String(input.flow),
                  input.token,
                  input.credential as never,
                  limits as never,
                );
          }),
        );
        const field = (name: string) => id(`field.${TYPE}_${name}`);
        const lineField = (name: string) => id(`field.${LINES}_${name}`);

        const templateId = id('template.custom_repair_estimate_sheet');
        // The company's own estimate: priced lines, a customer, two answers.
        await f.live({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Repair Estimate',
              companyOwnership: 'entityOwned',
              fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
              ],
            },
            {
              kind: 'addLineTable',
              entity: id('entity.' + TYPE),
              label: 'Lines',
              fields: [
                { label: 'Description', type: 'text', required: true },
                {
                  label: 'Amount',
                  type: 'money',
                  currency: { kind: 'stored', fieldLabel: 'Currency' },
                  required: true,
                },
              ],
            },
            {
              kind: 'addLink',
              entity: id('entity.' + TYPE),
              target: id('entity.party'),
              label: 'Approver',
              recipientScope: 'tenantShared',
              required: false,
            },
            {
              kind: 'declareLifecycle',
              entity: id('entity.' + TYPE),
              initial: 'Waiting',
              states: [
                { label: 'Waiting' },
                { label: 'Approved', role: 'success' },
                { label: 'Declined', role: 'blocked' },
              ],
              transitions: [
                { label: 'Approve', from: 'Waiting', to: 'Approved' },
                { label: 'Decline', from: 'Waiting', to: 'Declined' },
              ],
            },
            {
              kind: 'addDocumentTemplateRevision',
              schemaVersion: 'northstar.document-template-revision/v1',
              templateId,
              revisionId: id('revision.custom_repair_estimate_sheet_1'),
              previousRevisionId: null,
              entityId: id('entity.' + TYPE),
              label: 'Estimate for approval',
              documentKind: 'quote',
              headerQueryId: id(`query.${TYPE}_get`),
              identityFieldId: field('name'),
              currencyFieldId: field('currency'),
              format: {
                locale: 'en-CA',
                timeZone: 'America/Edmonton',
                currency: 'CAD',
                dateStyle: 'medium',
                numberGrouping: true,
                pageSize: 'LETTER',
              },
              layout: [
                { kind: 'heading', text: 'Estimate' },
                { kind: 'field', label: 'Estimate', fieldId: field('name') },
                {
                  kind: 'table',
                  label: 'Work',
                  queryId: id(`query.${LINES}_list`),
                  parentRelationId: id(`relation.${LINES}_parent`),
                  currencyFieldId: null,
                  columns: [{ fieldId: lineField('amount'), label: 'Amount' }],
                },
              ],
              pageNumbers: true,
            },
          ],
        });

        let definition = '';
        await t.test(
          'the company chooses 14 days by clicking, and the approver reads what it means',
          async () => {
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
            const said = async () =>
              (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const fill = async (days: string, decide: boolean) => {
              await page.goto(f.app.baseUrl + '/?customize');
              const form = page.locator('form', {
                has: page.locator(
                  'input[name="revisionId"][value$="repair_estimate_sheet_1"]',
                ),
              });
              await form.waitFor().catch(async () => {
                assert.fail('no form: ' + (await said()).slice(0, 1500));
              });
              await form.getByLabel('Action label').fill('Approve estimate');
              assert.equal(
                await form.locator('[name=maximumLifetimeDays]').inputValue(),
                '',
                'days were chosen for the company',
              );
              if (decide) {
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
              }
              await form.locator('[name=maximumLifetimeDays]').fill(days);
              await form
                .getByRole('button', { name: 'Review customer link' })
                .click();
              await page.waitForLoadState('load');
            };
            // A link only to read is refused days, in words.
            await fill('14', false);
            assert.match(
              await said(),
              /Only a link that asks the customer to approve or decline can stay open for days/u,
            );
            await fill('14', true);
            const review = await said();
            assert.match(review, /for up to 14 days\./u);
            assert.match(
              review,
              /What the company risks: the customer can accept the amount as it was sent until the last day, .* open it again with the same passkey, .* The company can withdraw it at any time\./u,
            );
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 120_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
            await context.close();
            const live = (
              await f.pool.query<{ definition: string; hours: number }>(
                `SELECT l->>'definitionId' AS definition,(l->>'maximumLifetimeHours')::int AS hours
                FROM jsonb_array_elements(platform.document_app($1,$2)->'customerLinks') l
                WHERE l #>> '{purpose,kind}'='decide'`,
                scope,
              )
            ).rows;
            assert.deepEqual(
              live.map((l) => l.hours),
              [336],
            );
            definition = live[0]!.definition;
          },
        );

        // As the fixture does for its own link: the sender may show the fields.
        for (const shown of [
          field('name'),
          field('currency'),
          lineField('amount'),
        ])
          await f.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
            SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
            [
              ...scope,
              f.principalId,
              shown.replace(':field.', ':permission.customer_disclose_'),
              shown,
            ],
          );

        // The moved clock, and a staff session that is live at that moment.
        const realClock = (
          await f.pool.query<{ body: string }>(
            "SELECT pg_get_functiondef('platform.staff_observed_time()'::regprocedure) AS body",
          )
        ).rows[0]!.body;
        await f.pool.query(
          'CREATE TABLE public.moved_clock(shift interval NOT NULL)',
        );
        await f.pool.query(
          "INSERT INTO public.moved_clock VALUES(interval '0')",
        );
        await f.pool.query(
          `CREATE OR REPLACE FUNCTION platform.staff_observed_time() RETURNS timestamptz LANGUAGE sql VOLATILE
          SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS
          'SELECT clock_timestamp()+shift FROM public.moved_clock'`,
        );
        const clock = async (at: number) => {
          await f.pool.query(
            `UPDATE public.moved_clock SET shift=make_interval(secs=>$1::double precision-extract(epoch FROM clock_timestamp())::double precision)`,
            [at / 1000],
          );
          await f.pool.query(
            `UPDATE platform.staff_sessions SET authenticated_at=n,last_activity=n,absolute_deadline=n+interval '1 hour'
            FROM (SELECT platform.staff_observed_time()-interval '1 second' AS n) x WHERE identity_digest=$1`,
            [digest(f.staffSession)],
          );
        };

        const calendar = randomUUID();
        await f.pool.query(
          'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
          [calendar, ...scope, company],
        );
        await f.pool.query(
          `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
          VALUES($1,$2,1,'2020-01-01',$3,'00:00')`,
          [tenantId, calendar, ZONE],
        );

        const revisionOf = async (type: string, record: string) => {
          const { tab, rev } = (
            await f.pool.query<{ tab: string; rev: string }>(table(type), scope)
          ).rows[0]!;
          return (
            await f.pool.query<{ rev: string }>(
              `SELECT "${rev}"::text AS rev FROM north_star_module."${tab}" WHERE record_id=$1`,
              [record],
            )
          ).rows[0]!.rev;
        };
        const estimate = async (name: string, amount = '480') => {
          const { recordId } = await f.world.create(
            TYPE,
            { name, currency: 'CAD' },
            { approver: f.morgan },
          );
          const line = await f.world.create(
            LINES,
            { line_number: '1', description: 'Seal kit', amount },
            { parent: recordId },
          );
          const { versionId } = await f.publish(recordId, TYPE, templateId);
          return { record: recordId, line: line.recordId, version: versionId };
        };
        type Estimate = Awaited<ReturnType<typeof estimate>>;
        const reprice = async (e: Estimate, amount: string) => {
          const done = await f.world.invoke(LINES + '_update', {
            recordId: e.line,
            expectedRevision: Number(await revisionOf(LINES, e.line)),
            patch: { [lineField('amount')]: amount },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const send = async (e: Estimate, version = e.version) => {
          const sent = await f.staffAction(
            'issue',
            e.record,
            version,
            null,
            company,
            definition,
          );
          const url = sent.contactInvitation!;
          const token = new URLSearchParams(new URL(url).hash.slice(1)).get(
            'invite',
          )!;
          return {
            url,
            token,
            claims: f.identity.invitations.read(token, origin),
          };
        };
        type Sent = Awaited<ReturnType<typeof send>>;
        const withdraw = (e: Estimate, sent: Sent) =>
          f.staffAction(
            'revoke',
            e.record,
            null,
            sent.claims.grant,
            company,
            definition,
          );
        // The fixture's first step of a redemption writes a prompt row, and a
        // dead link gives none: it then has no session either.
        const open = async (sent: Sent) => {
          try {
            return await f.redeem(sent, await f.account(f.morgan));
          } catch (error) {
            assert.match(String(error), /authentication_id/u);
            return null;
          }
        };
        const seen = async (handle: string) =>
          (await f.read(handle)).rows.length === 1;
        const answer = async (
          sent: Sent,
          handle: string,
          choice = 'approve',
        ) => {
          const approve = randomBytes(32),
            decline = randomBytes(32);
          const about = [
            ...scope,
            digest(handle),
            f.realm.generation,
            sent.claims.grant,
          ];
          await f.reader.query(
            'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)',
            [...about, approve, decline],
          );
          const { rows } = await f.reader.query<{ outcome: string }>(
            `SELECT outcome FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,
              (SELECT $9::text),$8)`,
            [
              ...about,
              randomUUID(),
              choice,
              choice === 'approve' ? approve : decline,
              await digestOf(sent),
            ],
          );
          return rows.length === 1;
        };
        const digestOf = async (sent: Sent) =>
          (
            await f.pool.query<{ digest: string }>(
              'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
              [sent.claims.grant],
            )
          ).rows[0]!.digest;
        const revoked = async (sent: Sent) =>
          (
            await f.pool.query<{ gone: boolean }>(
              'SELECT revoked_at IS NOT NULL AS gone FROM platform.contact_grants WHERE grant_id=$1',
              [sent.claims.grant],
            )
          ).rows[0]!.gone;

        const passkeyPage = async () => {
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
          return { context, page };
        };
        const status = (page: Page, text: string | RegExp) =>
          page
            .getByRole('status')
            .filter({ hasText: text })
            .waitFor()
            .catch(async () => {
              assert.fail(
                `the page does not say ${String(text)}: ${await page.innerText('main')}`,
              );
            });

        await t.test(
          'the customer opens it, comes back on day 13, reads that the estimate changed, and approves the new one',
          async () => {
            await clock(MORNING);
            const { context, page } = await passkeyPage();
            const first = await estimate('Lift repair');
            const enrolled = await f.staffAction(
              'enroll-start',
              first.record,
              null,
              null,
              company,
              definition,
            );
            await page.goto(enrolled.contactEnrollment!);
            await page.getByRole('button', { name: 'Create passkey' }).click();
            await page.getByText(/Passkey enrolled/u).waitFor();

            const sent = await send(first);
            const press = () =>
              page
                .getByRole('button', { name: 'Continue with passkey' })
                .click();
            await page.goto(sent.url);
            await press();
            await page
              .getByRole('heading', { name: 'Approve estimate' })
              .waitFor();
            await page
              .getByRole('heading', { name: 'Approve estimate' })
              .waitFor();
            assert.ok(
              (await page.innerText('main')).includes(
                `Open until Tuesday, January 26, 2027, 10:00 (${ZONE}).`,
              ),
              'the page names another day, hour or zone',
            );
            const cookie = (await context.cookies(origin)).find(
              (c) => c.name === '__Host-contact-session',
            )!;
            const days = (cookie.expires - Date.now() / 1000) / 86_400;
            assert.ok(days < 1.01, `the browser keeps it ${String(days)} days`);

            // Day 13: the first page is closed, the same invitation from the
            // customer's own messages opens again with the same passkey.
            await clock(MORNING + 12 * DAY);
            assert.equal(
              (await page.reload())?.status(),
              403,
              'the page of the first day is still open',
            );
            await page.goto('about:blank');
            await page.goto(sent.url);
            await press();
            const approve = page.getByRole('button', {
              name: 'Approve this version',
            });
            const review = () =>
              page
                .getByRole('button', { name: 'Review issued version' })
                .click();
            // The page stays open over night: the passkey is asked for again.
            await page
              .getByRole('heading', { name: 'Approve estimate' })
              .waitFor();
            await clock(MORNING + 12 * DAY + 23 * HOUR);
            await review();
            await status(page, PASSKEY);
            assert.equal(await approve.isVisible(), false);
            await page.goto('about:blank');
            await page.goto(sent.url);
            await press();
            await review();
            await approve.waitFor();
            // The price changes while the page is open.
            await reprice(first, '540');
            await approve.click();
            await status(page, CHANGED);
            assert.equal(await approve.isVisible(), false);
            // It says so by itself when the page is opened again, and reading
            // the dated copy offers no answer.
            await page.reload();
            await status(page, CHANGED);
            await review();
            await status(page, 'Access receipt');
            await status(page, CHANGED);
            assert.equal(await approve.isVisible(), false);

            const { versionId } = await f.publish(
              first.record,
              TYPE,
              templateId,
            );
            const second = await send(first, versionId);
            assert.equal(
              (await page.reload())?.status(),
              403,
              'the earlier link is still open',
            );
            await page.goto(second.url);
            await press();
            await review();
            await approve.click();
            await status(page, /^Approved · Decision receipt /u);
            const decided = await f.pool.query<{ version_id: string }>(
              'SELECT version_id FROM platform.contact_decisions WHERE record_id=$1',
              [first.record],
            );
            assert.deepEqual(
              decided.rows.map((r) => r.version_id),
              [versionId],
            );
            await context.close();
            await clock(MORNING);
          },
        );

        await t.test(
          '14 days are 336 hours: days 13, 14 and 15, over the clock change of spring',
          async () => {
            await clock(MORNING);
            // Toronto goes from UTC-5 to UTC-4 on 14 March 2027, inside these
            // 14 days, and the database reckons in that time zone. (Alberta
            // no longer changes its clocks.)
            const { rows: walls } = await f.pool.query<{ wall: string }>(
              `SELECT to_char(($1::timestamptz+make_interval(hours=>h)) AT TIME ZONE 'America/Toronto','HH24:MI') AS wall
              FROM unnest(ARRAY[0,336]) h`,
              ['2027-03-10T10:00:00-05:00'],
            );
            assert.deepEqual(
              walls.map((row) => row.wall),
              ['10:00', '11:00'],
              'the clocks do not change inside these 14 days',
            );
            const zone = async (name: string | null) => {
              for (const sign of [
                'contact_staff_commit(uuid,uuid,bytea,jsonb,bytea,text,timestamptz,uuid)',
              ])
                await f.pool.query(
                  `ALTER FUNCTION platform.${sign} ` +
                    (name ? `SET timezone TO '${name}'` : 'RESET timezone'),
                );
            };
            const sentAt = Date.parse('2027-03-10T10:00:00-05:00');
            const early = await estimate('Day 13'),
              last = await estimate('Day 14'),
              kept = await estimate('Opened, not answered'),
              late = await estimate('Never opened');
            await zone('America/Toronto');
            await clock(sentAt);
            const links: Sent[] = [];
            try {
              for (const e of [early, last, kept, late])
                links.push(await send(e));
            } finally {
              await zone(null);
            }
            const [one, two, three, four] = links as [Sent, Sent, Sent, Sent];
            const ends = one.claims.exp * 1000;
            assert.ok(Math.abs(ends - sentAt - 336 * HOUR) < 60_000);

            await clock(ends - DAY);
            const day13 = (await open(one))!;
            assert.ok(day13, 'day 13 did not open');
            assert.ok(await seen(day13));
            assert.ok(await answer(one, day13));
            const keptOpen = (await open(three))!;
            assert.ok(await seen(keptOpen));

            await clock(two.claims.exp * 1000 - 30_000);
            const day14 = (await open(two))!;
            assert.ok(day14, 'the last minute of day 14 did not open');
            assert.ok(await answer(two, day14, 'decline'));

            for (const [day, at] of [
              ['the end of day 14', four.claims.exp * 1000 + 1],
              ['day 15', ends + DAY],
            ] as const) {
              await clock(at);
              assert.equal(await open(four), null, day + ' opened a link');
              assert.equal(await seen(keptOpen), false, day + ' was read');
              assert.equal(
                await answer(three, keptOpen),
                false,
                day + ' took an answer',
              );
            }
            await clock(MORNING);
          },
        );

        await t.test(
          'a changed estimate cannot be approved at the old amount, and only a waiting one is called changed',
          async () => {
            await clock(MORNING);
            const said = async (sent: Sent, handle: string) =>
              (
                await f.reader.query<{ asks: string | null }>(
                  "SELECT task #>> '{link,asks}' AS asks FROM platform.contact_task($1,$2,$3,$4,$5)",
                  [
                    ...scope,
                    digest(handle),
                    f.realm.generation,
                    sent.claims.grant,
                  ],
                )
              ).rows.map((r) => r.asks);
            const e = await estimate('Repriced');
            const sent = await send(e);
            const handle = (await open(sent))!;
            assert.deepEqual(await said(sent, handle), [null]);
            await reprice(e, '540');
            assert.deepEqual(await said(sent, handle), ['changed']);
            assert.equal(await answer(sent, handle), false, 'the old amount');
            assert.equal(await answer(sent, handle, 'decline'), false);

            // The office answered by telephone: moved on, not "changed".
            const phone = await estimate('By telephone');
            const other = await send(phone);
            const second = (await open(other))!;
            const moved = await f.world.invoke(TYPE + '_action_approve', {
              recordId: phone.record,
              expectedRevision: Number(await revisionOf(TYPE, phone.record)),
            });
            assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
            assert.deepEqual(
              await said(other, second),
              // CANCELLED-ASKS-1: nothing is asked of the customer any more.
              ['over'],
              'answered by the office reads as changed',
            );
            assert.equal(await answer(other, second), false);
          },
        );

        await t.test(
          'withdrawn, answered, overtaken and past its time answer like an address that never existed',
          async () => {
            await clock(MORNING);
            const call = (
              method: string,
              path: string,
              cookies = '',
              body?: unknown,
              csrf = '',
            ) =>
              new Promise<{
                status: number;
                headers: IncomingHttpHeaders;
                body: string;
              }>((resolve, reject) => {
                const req = request(
                  {
                    host: '127.0.0.1',
                    port,
                    servername: 'contact.customer.test',
                    ca: cert,
                    method,
                    path,
                    headers: {
                      host: new URL(origin).host,
                      cookie: cookies,
                      ...(body === undefined
                        ? {}
                        : {
                            origin,
                            'content-type': 'application/json',
                            'x-contact-csrf': csrf,
                          }),
                    },
                  },
                  (res) => {
                    let text = '';
                    res.setEncoding('utf8');
                    res.on('data', (part: string) => (text += part));
                    res.on('end', () => {
                      const headers = { ...res.headers };
                      delete headers.date;
                      resolve({ status: res.statusCode!, headers, body: text });
                    });
                  },
                );
                req.on('error', reject);
                req.end(body === undefined ? undefined : JSON.stringify(body));
              });
            const prompt = async (token: string) => {
              const page = await call('GET', '/');
              const flow = String(page.headers['set-cookie']).split(';')[0]!;
              const csrf = /name="csrf" content="([^"]+)"/u.exec(
                page.body,
              )![1]!;
              return call(
                'POST',
                '/begin',
                flow,
                { token, enroll: false },
                csrf,
              );
            };
            const task = (grant: string, handle = secret()) =>
              call('GET', '/task/' + grant, '__Host-contact-session=' + handle);

            const plain = await estimate('Withdrawn'),
              used = await estimate('Used'),
              twice = await estimate('Overtaken'),
              answered = await estimate('Answered'),
              old = await estimate('Past');
            const withdrawnLink = await send(plain);
            assert.equal(
              (await prompt(withdrawnLink.token)).status,
              200,
              'a live link gives no prompt',
            );
            const opened = (await open(withdrawnLink))!;
            assert.equal(
              (await task(withdrawnLink.claims.grant, opened)).status,
              200,
            );
            await withdraw(plain, withdrawnLink);

            const usedLink = await send(used);
            const usedBy = (await open(usedLink))!;
            assert.ok(await answer(usedLink, usedBy));
            const answeredLink = await send(answered);
            const receipt = (await open(answeredLink))!;
            assert.ok(await answer(answeredLink, receipt, 'decline'));

            const earlier = await send(twice);
            const before = (await open(earlier))!;
            const newer = await send(twice);
            assert.equal(await revoked(earlier), true, 'two links stayed open');
            assert.equal(await f.events(earlier.claims.grant, 'revoke'), 1);
            assert.equal(await answer(earlier, before), false);
            assert.equal(await revoked(newer), false);
            await send(answered);
            assert.equal(
              await revoked(answeredLink),
              false,
              'a newer link withdrew an answered one',
            );
            assert.equal(
              (await task(answeredLink.claims.grant, receipt)).status,
              200,
              'the answered link lost its receipt',
            );

            const pastLink = await send(old);
            const past = (await open(pastLink))!;
            const invented = randomUUID();
            const never = f.identity.invitations.issue({
              ...newer.claims,
              grant: invented,
            });
            const forged = never.slice(0, -8) + 'AAAAAAAA';
            const nobody = await task(invented);
            const noPrompt = await prompt(forged);
            assert.equal(nobody.status, 403);
            assert.deepEqual(await prompt(never), noPrompt);
            for (const [name, link, handle] of [
              ['withdrawn', withdrawnLink, opened],
              ['overtaken', earlier, before],
            ] as const) {
              assert.deepEqual(
                await task(link.claims.grant, handle),
                nobody,
                name + ' answers in its own way',
              );
              assert.deepEqual(
                await prompt(link.token),
                noPrompt,
                name + ' still asks for a passkey',
              );
            }
            assert.deepEqual(await prompt(usedLink.token), noPrompt);
            // Used by somebody else's browser: nothing of it is shown.
            assert.deepEqual(await task(usedLink.claims.grant), nobody);
            await clock(pastLink.claims.exp * 1000 + 1);
            assert.deepEqual(await task(pastLink.claims.grant, past), nobody);
            assert.deepEqual(await prompt(pastLink.token), noPrompt);
            await clock(MORNING);
          },
        );

        await t.test(
          'the same invitation opens again with the same passkey, for nobody else, one page at a time, until it is answered',
          async () => {
            await clock(MORNING);
            await f.enroll(f.other.recordId);
            const e = await estimate('Opened often');
            const sent = await send(e);
            const first = (await open(sent))!;
            const second = (await open(sent))!;
            assert.ok(second, 'the same person could not open it again');
            assert.equal(await seen(first), false, 'two pages stayed open');
            assert.ok(await seen(second));
            assert.equal(
              await f.redeem(sent, await f.account(f.taylor)),
              null,
              'another person opened it',
            );
            const now = MORNING;
            await clock(now + 23 * HOUR);
            assert.ok(await seen(second));
            assert.equal(
              await answer(sent, second),
              false,
              'an answer was taken on a later day without the passkey',
            );
            await clock(now + 24.1 * HOUR);
            assert.equal(await seen(second), false, 'a page outlived 24 hours');
            const third = (await open(sent))!;
            assert.ok(await answer(sent, third));
            assert.equal(
              await open(sent),
              null,
              'an answered link opened again',
            );
            // A link of up to 24 hours still opens once.
            await clock(MORNING);
            const read = await f.issue();
            assert.ok(await f.redeem(read, await f.account(f.morgan)));
            assert.equal(await f.redeem(read, await f.account(f.morgan)), null);
          },
        );

        await t.test(
          'an answer needs the passkey of the same day in the company’s own time zone, and the page names that zone',
          async () => {
            // Midnight in Toronto is 05:00 UTC; midnight UTC is 19:00 there.
            const at = (hour: string) => Date.parse(`2027-01-${hour}:00-05:00`);
            for (const [opened, answers, taken] of [
              ['12T23:40', '12T23:50', true],
              ['12T23:40', '13T00:10', false],
              ['12T18:50', '12T19:10', true],
            ] as const) {
              await clock(at(opened));
              const e = await estimate(`Opened ${opened}, ${answers}`);
              const sent = await send(e);
              const handle = (await open(sent))!;
              const { rows } = await f.reader.query<{ until: string }>(
                "SELECT task #>> '{link,until}' AS until FROM platform.contact_task($1,$2,$3,$4,$5)",
                [
                  ...scope,
                  digest(handle),
                  f.realm.generation,
                  sent.claims.grant,
                ],
              );
              assert.equal(
                rows[0]!.until,
                `Tuesday, January 26, 2027, ${opened.slice(3)} (${ZONE})`,
              );
              await clock(at(answers));
              assert.equal(
                await answer(sent, handle),
                taken,
                `opened ${opened}, answered ${answers}`,
              );
            }
          },
        );

        await t.test(
          'the database refuses days for any other link, and the real sign-in keeps days closed',
          async () => {
            await clock(MORNING);
            const read = await f.issue();
            const copy = (definitionId: string, life: string) =>
              f.pool.query(
                `INSERT INTO platform.contact_grants SELECT (jsonb_populate_record(g,jsonb_build_object(
                  'grant_id',gen_random_uuid(),'definition_id',$2::text,'expires_at',g.issued_at+$3::interval))).*
                FROM platform.contact_grants g WHERE grant_id=$1`,
                [read.claims.grant, definitionId, life],
              );
            await assert.rejects(
              copy(f.link.definitionId, '25 hours'),
              /lasts at most 24 hours/u,
              'a link only to read lasts longer than 24 hours',
            );
            const decide = await send(await estimate('Longest'));
            await assert.rejects(
              f.pool.query(
                `UPDATE platform.contact_grants SET expires_at=issued_at+interval '336 hours 1 second' WHERE grant_id=$1`,
                [decide.claims.grant],
              ),
              /contact_grants_check/u,
            );
            for (const [hours, waits] of [
              [24, false],
              [48, true],
              [336, true],
            ] as const) {
              const change = {
                kind: 'changeSet',
                patches: [
                  { kind: 'declareCustomerLink', maximumLifetimeHours: hours },
                ],
              };
              const { rows } = await f.pool.query<{ waits: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
                [...scope, JSON.stringify(change)],
              );
              assert.equal(rows[0]!.waits, waits, `${String(hours)} in SQL`);
              assert.equal(
                partWaits(change, openedKinds(['declareCustomerLink'])),
                waits,
                `${String(hours)} in the worker`,
              );
            }
          },
        );

        await t.test(
          'a published change ends the links: the approver reads how many, and the sender finds each record and sends one new link',
          async () => {
            await clock(Date.now());
            // The real clock again: a change does not go live over a table the
            // product does not know.
            await f.pool.query(realClock);
            await f.pool.query('DROP TABLE public.moved_clock');
            const waiting = await estimate('Still waiting'),
              repriced = await estimate('Repriced since'),
              decided = await estimate('Already answered');
            const links = [
              await send(waiting),
              await send(repriced),
              await send(decided),
            ] as const;
            await reprice(repriced, '900');
            assert.ok(await answer(links[2], (await open(links[2]))!));
            const counted = (await f.customize.service.openCustomerLinks())!;
            assert.ok(counted.ofDays >= 2 && counted.links >= counted.ofDays);
            const count = counted.links;
            // The number the Decisions page of the sign-in service reads.
            assert.deepEqual(
              await scoped(f.identityPool, f.staff, readOpenCustomerLinks),
              counted,
            );

            const draft = await f.customize.service.draft(
              {
                kind: 'addRecordType',
                label: 'Unrelated Note',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              'visualBuilder',
            );
            assert.equal(draft.status, 'drafted');
            if (draft.status !== 'drafted') return;
            const context = await browser.newContext();
            const page = await context.newPage();
            page.setDefaultTimeout(120_000);
            await context.addCookies([
              {
                name: 'northstar-demo-actor',
                value: 'manager',
                url: f.app.baseUrl,
              },
            ]);
            await page.goto(f.app.baseUrl + '/?customize');
            await page.evaluate((patchId) => {
              const form = document.createElement('form');
              form.method = 'post';
              form.action = '/?customize';
              for (const [name, value] of [
                ['action', 'approve'],
                ['patchId', patchId],
              ] as const) {
                const input = document.createElement('input');
                input.name = name;
                input.value = value;
                form.append(input);
              }
              document.body.append(form);
              form.submit();
            }, draft.patchId);
            // Beside "Activate now", before anything is live.
            await page
              .getByRole('button', { name: 'Activate now' })
              .waitFor()
              .catch(async () => {
                assert.fail((await page.innerText('main')).slice(0, 1500));
              });
            assert.ok(
              (await page.innerText('main')).includes(
                `${String(count)} open links to customers end when this goes live.`,
              ),
              (await page.innerText('main')).slice(0, 3000),
            );
            await f.customize.service.activate(draft.patchId);
            const ended = linksAgain(f, company);
            await ended.make();

            const erp = createSurfaceRuntimeServer(f.app.runtime.entry, {
              contactStaffOrigin: 'https://login.staff.test',
              documents: f.app.runtime.documents!,
              queryGateway: f.app.runtime.queryGateway,
              operationGateway: f.app.runtime.operationGateway,
              operationMediation: f.app.runtime.operationMediation,
            });
            await new Promise<void>((resolve) =>
              erp.listen(0, '127.0.0.1', () => {
                resolve();
              }),
            );
            try {
              const erpUrl = `http://127.0.0.1:${String((erp.address() as AddressInfo).port)}`;
              await page.goto(erpUrl + '/');
              await page
                .locator('nav[data-nav-memory] details')
                .evaluateAll((groups) => {
                  for (const group of groups)
                    (group as HTMLDetailsElement).open = true;
                });
              await page
                .getByRole('navigation', { name: 'Release navigation' })
                .getByRole('link', { name: 'Links to send again' })
                .first()
                .click();
              await page.getByRole('link', { name: /^All\b/u }).click();
              const row = (name: string) =>
                page.locator('tr[data-record-id]').filter({ hasText: name });
              await row('Still waiting').waitFor();
              assert.match(
                await row('Repriced since').innerText(),
                /It has changed since\./u,
              );
              assert.equal(await row('Already answered').count(), 0);
              const listed = (companyId: string = company) =>
                ended
                  .read('All', companyId)
                  .then((links) => links.map((link) => link.record));
              assert.ok((await listed()).includes('Still waiting'));
              const { asked } = await oneListAway({
                admin: f.pool,
                gateway: f.app.runtime.queryGateway,
                run: (work) =>
                  f.app.runtime.entry.run({}, (view) => work(view as never)),
                company: company,
              });
              assert.deepEqual(asked, ['northstar.links:source.send_again']);
              await assert.rejects(listed(randomUUID()));
              const right = await f.pool.query(
                `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
                scope,
              );
              try {
                await assert.rejects(
                  listed(),
                  'the list opened for a person who may not send its links',
                );
              } finally {
                for (const grant of right.rows as Record<string, unknown>[])
                  await f.pool.query(
                    'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)',
                    [JSON.stringify(grant)],
                  );
              }
              const href = (await row('Still waiting')
                .getByRole('link', { name: 'Send a new link' })
                .getAttribute('href'))!;
              const asks = new URLSearchParams(new URL(href).hash.slice(1));
              assert.deepEqual(Object.fromEntries(asks), {
                company,
                record: waiting.record,
                definition,
                action: 'issue',
                version: waiting.version,
              });
              assert.equal(await open(links[0]), null);
              const again = await send(waiting);
              assert.ok(await answer(again, (await open(again))!));
              await page.reload();
              await row('Repriced since').waitFor();
              assert.equal(await row('Still waiting').count(), 0);
              // BATCH-283 (note 76 j): one question for a page of links. Sixty
              // that ended, and one more in a company that is not theirs.
              const elsewhere = randomUUID();
              const [of, ofLines] = [TYPE, LINES].map(
                async (type) =>
                  `north_star_module.${JSON.stringify(
                    (await f.pool.query<{ tab: string }>(table(type), scope))
                      .rows[0]!.tab,
                  )}`,
              );
              const tables = { record: (await of)!, line: (await ofLines)! };
              const like = await estimate('Wide 00');
              await send(like);
              const movedOn = await estimate('Moved on');
              await send(movedOn);
              // One more change goes live, and ends these links too.
              await f.live({
                kind: 'addMetricCard',
                label: 'Ended links',
                surface: LINKS_LIST,
              });
              // The office answered one: there is nothing to send again.
              const done = await f.world.invoke(TYPE + '_action_approve', {
                recordId: movedOn.record,
                expectedRevision: Number(
                  await revisionOf(TYPE, movedOn.record),
                ),
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              const stood = (await listed()).length;
              const sendable = (await ended.read('All', company)).filter(
                ({ versionId }) => versionId,
              ).length;
              const wide = Array.from(
                { length: 60 - stood },
                (_, n) => `Wide ${String(n + 1).padStart(2, '0')}`,
              );
              const at = [tenantId, environmentId] as const;
              await manyMore(f.pool, at, like, tables, wide);
              await manyMore(
                f.pool,
                at,
                like,
                tables,
                ['Not yours'],
                elsewhere,
              );
              const ways = (
                who = f.principalId,
                of: string = company,
                given?: Parameters<typeof bothWays>[5],
              ) => bothWays(f.pool, at, who, of, id('entity.' + TYPE), given);
              const asked60 = await ways();
              assert.equal(asked60.pages.length, 2);
              assert.deepEqual(
                asked60.pages.flat(),
                asked60.alone,
                'a link judged with its page is told otherwise than by itself',
              );
              assert.ok(
                asked60.alone.some((link) => link.may_go === 'changed'),
              );
              assert.equal(
                asked60.alone.filter(
                  (link) => link.may_go && link.may_go !== 'changed',
                ).length,
                sendable + wide.length,
                'the copies cannot be sent again as the first can',
              );
              assert.ok(
                asked60.alone.some((link) => link.may_go === null),
                'no link here is of a record that moved on',
              );
              // The database itself is asked by one who may not send, and by
              // one with a role in this company alone, here and in the other.
              const none = await ways(undefined, undefined, withoutSending(at));
              assert.deepEqual(
                [none.pages.flat(), none.alone],
                [[], []],
                'a person who may not send these links read the records',
              );
              const other = randomUUID();
              const oneCompany = inOneCompany(
                at,
                other,
                f.principalId,
                company,
              );
              const here = await ways(other, company, oneCompany);
              assert.equal(here.alone.length, asked60.alone.length);
              assert.deepEqual(here.pages.flat(), here.alone);
              const there = await ways(other, elsewhere, oneCompany);
              assert.deepEqual(
                [there.pages.flat(), there.alone],
                [[], []],
                'a link of a company that is not theirs was told',
              );
              assert.equal(
                (await ways(f.principalId, elsewhere)).alone.length,
                1,
                'no link stands in the other company',
              );
              const rights = await rightsAsOne(
                f.pool,
                at,
                f.principalId,
                company,
              );
              assert.deepEqual(
                rights.differ,
                [],
                'the rights read at once are not those asked one by one',
              );
              assert.ok(rights.has.all! > 0);
              const [every, but] = [rights.has.all, rights.has.all! - 1];
              assert.deepEqual(rights.has, {
                all: every,
                'all, elsewhere': every,
                'all, shared': every,
                'one company': every,
                'one company, elsewhere': 0,
                'one company, shared': 0,
                'role ended': 0,
                'role ended, elsewhere': 0,
                'role ended, shared': 0,
                'one right ended': but,
                'one right ended, elsewhere': but,
                'one right ended, shared': but,
              });
              // The live design, the stored tables and the design of the papers.
              assert.ok(
                asked60.read <= 2 * 8,
                `the design was read ${String(asked60.read)} times for two pages`,
              );
              const judges = await judgesAsOne(f.pool);
              assert.ok(judges.names.length > 4);
              assert.deepEqual(
                judges.others,
                [],
                'a page of links is judged by other words than one link',
              );
              assert.deepEqual(judges.open, [], 'anybody may call a judge');
              // Two pages of the list, its tabs and a card on Today say the same.
              await page.goto(erpUrl + '/');
              const words = async () =>
                (await page.innerText('body')).replace(/\s+/gu, ' ');
              // The card counts its view “To send”: what may go out again.
              const maySend = String(sendable + wide.length);
              assert.match(
                await words(),
                new RegExp(`Ended links ${maySend}\\b`, 'u'),
              );
              await page
                .getByRole('link', { name: 'Links to send again' })
                .first()
                .evaluate((link) => {
                  (link as HTMLAnchorElement).click();
                });
              await page
                .getByRole('link', {
                  name: new RegExp(`^To send ${maySend}\\b`, 'u'),
                })
                .waitFor();
              await page.getByRole('link', { name: /^All 60\b/u }).click();
              const shown: string[] = [];
              for (;;) {
                await page.locator('tr[data-record-id]').first().waitFor();
                shown.push(
                  ...(await page
                    .locator('tr[data-record-id]')
                    .evaluateAll((rows) =>
                      rows.map((one) => one.getAttribute('data-record-id')!),
                    )),
                );
                const next = page.locator('a[rel="next"]');
                if (!(await next.count())) break;
                await next.click();
                await page.waitForLoadState('load');
              }
              assert.equal(shown.length, 60);
              assert.deepEqual(
                shown.toSorted(),
                asked60.alone
                  .flatMap(({ link, may_go: told }) => (told ? [link] : []))
                  .toSorted(),
              );
              assert.ok(!(await listed()).includes('Not yours'));
              await assert.rejects(listed(elsewhere));
              // Two hundred are counted within the time of a card as well.
              await manyMore(
                f.pool,
                at,
                like,
                tables,
                Array.from({ length: 140 }, (_, n) => `Many ${String(n + 1)}`),
              );
              await page.goto(erpUrl + '/');
              assert.match(
                await words(),
                new RegExp(
                  `Ended links ${String(Number(maySend) + 140)}\\b`,
                  'u',
                ),
              );
            } finally {
              await context.close();
              erp.closeAllConnections();
              await new Promise<void>((resolve) => erp.close(() => resolve()));
            }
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
