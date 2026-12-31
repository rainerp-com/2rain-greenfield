// postgres-suite: postgres-908 (estimate 100 s)
/**
 * MAIL-1, slice 1, as people press it: the four lists of the mail made in
 * Customize over made-up types, a mailbox connected from its list, a paper sent
 * and settled, an address stopped. By HTTP, with the mail server of the tests.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  MAIL,
  MAILBOX,
  STOP,
} from '../../packages/canonical-model/src/index.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { mailKeyring } from '../../packages/postgres-provider/src/mailbox-acts.js';
import { COMPANY } from '../agent/agent-world.js';
import { openEmailWorld } from '../helpers/document-email-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { mailedApplication, MAIL_LISTS } from '../helpers/mailbox-lists.js';
import {
  OFFICE,
  openMailboxWorld,
  PASSWORD,
} from '../helpers/mailbox-world.js';
import { NS } from '../helpers/open-item-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readSourceView } from '../helpers/source-lists.js';
import { MAIL_HOST } from '../helpers/stand-in-mail-server.js';

const CLINIC = 'accounts@clinic.example';
const MANAGER = { cookie: 'northstar-demo-actor=manager' };
/** Works in the company, sends no papers and does not own it. */
const BUYER = { cookie: 'northstar-demo-actor=buyer' };
const words = (html: string) =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');

test(
  'MAIL-1: a company connects, tests, words and ends its mailbox from lists it made itself',
  { timeout: 900_000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'mail-key-'));
    const file = join(directory, 'key');
    writeFileSync(file, `mail-1=${randomBytes(32).toString('base64')}\n`, {
      mode: 0o600,
    });
    const before = process.env.NORTH_STAR_MAIL_KEK_FILE;
    process.env.NORTH_STAR_MAIL_KEK_FILE = file;
    t.after(() => {
      if (before === undefined) delete process.env.NORTH_STAR_MAIL_KEK_FILE;
      else process.env.NORTH_STAR_MAIL_KEK_FILE = before;
      rmSync(directory, { recursive: true });
    });
    await withEphemeralPostgres(
      'mailbox-lists',
      async ({ connection, pool }) => {
        const application = mailedApplication();
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'mailbox-lists',
          application,
        });
        const m = await openMailboxWorld(w, connection);
        const { server } = m;
        const keyring = await mailKeyring();
        assert.equal(keyring.status, 'ready');
        const pass = () => m.pass({ keyring });
        try {
          const clinic = await w.account('Harbour Clinic', CLINIC);
          const rows = (
            list: keyof typeof MAIL_LISTS,
            view = 'All',
            headers: Record<string, string> = MANAGER,
          ) =>
            w.runtime.entry
              .run({ headers }, (seen) =>
                readSourceView(
                  w.runtime.queryGateway,
                  seen,
                  MAIL_LISTS[list],
                  view,
                  COMPANY,
                ),
              )
              .then(({ rows: found }) => found);
          const pathOf = async (list: keyof typeof MAIL_LISTS) => {
            const parameter = await w.runtime.entry.run(
              { headers: MANAGER },
              (seen) => {
                const payload = seen.projections.surface.payload as {
                  surfaces: {
                    surfaceId: string;
                    dataSourceQueryId: string;
                  }[];
                };
                const queryId = payload.surfaces.find(
                  ({ surfaceId }) => surfaceId === MAIL_LISTS[list],
                )!.dataSourceQueryId;
                const { queries } = seen.projections.query.payload as {
                  queries: {
                    queryId: string;
                    legalEntityScope: { operand: { parameterId: string } };
                  }[];
                };
                return Promise.resolve(
                  queries.find((one) => one.queryId === queryId)!
                    .legalEntityScope.operand.parameterId,
                );
              },
            );
            return `/?${new URLSearchParams({ surface: MAIL_LISTS[list], [parameter]: COMPANY }).toString()}`;
          };
          const actionOf = (
            list: keyof typeof MAIL_LISTS,
            action: StepEngineKind,
          ) =>
            w.runtime.entry.run({ headers: MANAGER }, (seen) =>
              Promise.resolve(
                (
                  seen.projections.surface.payload as {
                    surfaces: {
                      surfaceId: string;
                      popupActions?: {
                        revision: {
                          actionId: string;
                          target: { action?: string };
                        };
                      }[];
                    }[];
                  }
                ).surfaces
                  .find(({ surfaceId }) => surfaceId === MAIL_LISTS[list])!
                  .popupActions!.find(
                    ({ revision }) => revision.target.action === action,
                  )!.revision.actionId,
              ),
            );
          /** The form, the review and the yes, as a browser sends them. */
          const press = async (
            list: keyof typeof MAIL_LISTS,
            action: StepEngineKind,
            typed: Readonly<Record<string, string>> = {},
            rowId?: string,
            headers = MANAGER,
          ) => {
            const http = engineHttp(w.app.baseUrl, headers);
            const path = await pathOf(list);
            const actionId = await actionOf(list, action);
            const review = await http.review(path, actionId, typed, rowId);
            const form = engineForm(review.html, 'review');
            const done = form.stepDigest ? await http.post(path, form) : review;
            return { path, http, form, review, done, says: words(done.html) };
          };

          let box = '';
          await t.test(
            'the owner fills in the mailbox; the password is sealed at once and stands on no page',
            async () => {
              assert.deepEqual(await rows('mailboxes'), []);
              const typed = {
                address: OFFICE,
                host: MAIL_HOST,
                port: '465',
                user: OFFICE,
                password: PASSWORD,
                name: 'Harbour office',
                signature: 'Kind regards',
                answersTo: '',
                dayLimit: '50',
              };
              for (const [over, said] of [
                [{ host: '10.0.0.1' }, /mail server is a name/u],
                [{ dayLimit: '9000' }, /from 1 to 1500/u],
                [{ address: 'x' }, /one email address/u],
              ] as const) {
                const no = await press('mailboxes', 'connectMailbox', {
                  ...typed,
                  ...over,
                });
                assert.match(no.says, said);
                assert.ok(!no.review.html.includes(PASSWORD));
                assert.ok(!no.review.html.includes('sealed.'));
              }
              const asked = await press('mailboxes', 'connectMailbox', typed);
              assert.ok(
                !asked.review.html.includes(PASSWORD),
                'the password was drawn on a page',
              );
              assert.match(asked.form['ask:password'] ?? '', /^sealed\./u);
              assert.match(asked.says, /The mailbox is filled in/u);
              const [row, ...more] = await rows('mailboxes');
              assert.deepEqual(more, []);
              box = row!.rowId;
              assert.equal(row!.text[MAILBOX.address], OFFICE);
              assert.match(
                String(row!.text[MAILBOX.stands]),
                /waits for the owner’s passkey/u,
              );
              // Not in any row the database keeps, either.
              const { rows: kept } = await pool.query<{ found: boolean }>(
                `SELECT EXISTS (SELECT FROM platform.connection_secret_slots s WHERE encode(s.ciphertext,'escape') LIKE '%made-up%') OR
                        EXISTS (SELECT FROM platform.mailboxes b WHERE b::text LIKE '%made-up%') AS found`,
              );
              assert.equal(kept[0]!.found, false);
              await m.signer.sign(COMPANY, box);
              const page = await (
                await fetch(w.app.baseUrl + (await pathOf('mailboxes')), {
                  headers: MANAGER,
                })
              ).text();
              for (const button of [
                'Connect a mailbox',
                'Send a test',
                'Name and signature',
                'New password',
                'End',
              ])
                assert.ok(page.includes(button), button);
              assert.match(words(page), /It sends/u);
            },
          );

          await t.test(
            'nobody but the owner is told of a mailbox, or presses on it',
            async () => {
              assert.deepEqual(
                await rows('mailboxes', 'All', BUYER).catch(() => []),
                [],
              );
              const no = await press('mailboxes', 'endMailbox', {}, box, BUYER);
              assert.notEqual(no.review.status, 200);
              assert.equal((await m.mailbox(box)).ended, false);
            },
          );

          await t.test(
            'a test goes to the mailbox itself, once for its form',
            async () => {
              const sent = await press('mailboxes', 'testMailbox', {}, box);
              assert.match(sent.says, /A test is on its way/u);
              const again = await sent.http.post(sent.path, sent.form);
              assert.match(
                words(again.html),
                /done already by this very form/u,
              );
              await pass();
              assert.deepEqual(
                server.taken.map(({ to }) => to),
                [[OFFICE]],
              );
              const [row] = await rows('sent');
              assert.equal(row!.text[MAIL.title], 'A test of the mailbox');
              assert.deepEqual(
                await rows('sent', 'All', BUYER).catch(() => []),
                [],
              );
            },
          );

          await t.test(
            'the name and the signature change, and a paper goes with them',
            async () => {
              const worded = await press(
                'mailboxes',
                'wordMailbox',
                {
                  name: 'Harbour desk',
                  signature: 'Best wishes\r\nThe desk',
                  answersTo: '',
                  dayLimit: '60',
                },
                box,
              );
              assert.match(words(worded.review.html), /Harbour desk/u);
              assert.match(worded.says, /The mailbox is changed/u);
              const paper = await m.sendIssued('Worded', clinic);
              await pass();
              const mail = server.taken.at(-1)!;
              assert.match(mail.text, /From: "Harbour desk"/u);
              assert.match(mail.text, /Best wishes\r\nThe desk\r\n/u);
              const [row] = await rows('sent');
              assert.equal(row!.rowId, paper.messageId);
              assert.equal(row!.recordId, paper.recordId);
              assert.equal(row!.entityId, `${NS}:entity.custom_fee_note`);
              assert.equal(row!.text[MAIL.to], CLINIC);
              assert.match(
                words(
                  await (
                    await fetch(w.app.baseUrl + (await pathOf('sent')), {
                      headers: MANAGER,
                    })
                  ).text(),
                ),
                /Fee note .* accounts@clinic\.example/u,
              );
            },
          );

          await t.test(
            'an email nobody knows of stands in its list until a person says what became of it',
            async () => {
              server.turns.message = [{ cut: true, took: true }];
              const lost = await m.sendIssued('Lost', clinic);
              await pass();
              await m.later('7 minutes', lost.messageId);
              await pass();
              const [row] = await rows('open', 'Unknown, check');
              assert.equal(row!.rowId, lost.messageId);
              const early = await press('open', 'mailDidNotGo', {}, row!.rowId);
              assert.match(early.says, /It can still arrive/u);
              const went = await press('open', 'mailWent', {}, row!.rowId);
              assert.match(went.says, /Written down: it went/u);
              assert.deepEqual(await rows('open', 'Unknown, check'), []);
              const told = (await rows('sent')).find(
                ({ rowId }) => rowId === lost.messageId,
              );
              assert.equal(
                told!.text[MAIL.said],
                'Olive Owner said that it went',
              );
              assert.equal((await w.sends(lost.recordId)).length, 1);
            },
          );

          await t.test(
            'one that waits is taken back from the list',
            async () => {
              server.turns.message = [{ say: '451 4.3.0 later' }];
              const waits = await m.sendIssued('Waits', clinic);
              await pass();
              const row = (await rows('open')).find(
                ({ rowId }) => rowId === waits.messageId,
              );
              assert.match(String(row!.text[MAIL.why]), /too busy/u);
              const back = await press(
                'open',
                'takeBackMail',
                {},
                waits.messageId,
              );
              assert.match(back.says, /It is stopped\. Nothing went/u);
              await m.later('2 minutes', waits.messageId);
              const taken = server.taken.length;
              await pass();
              assert.equal(server.taken.length, taken);
            },
          );

          await t.test(
            'an address is stopped and let go again, each with a reason',
            async () => {
              const stop = await press('stops', 'stopAddress', {
                address: CLINIC,
                reason: 'They asked for it',
              });
              assert.match(stop.says, /gets no more mail/u);
              const [row] = await rows('stops', 'Stopped now');
              assert.equal(row!.text[STOP.address], CLINIC);
              const no = await w.send(
                w.path('fee_note', await w.issuedNote(clinic, 'No mail')),
              );
              assert.match(no.html, /gets no more mail from your company/u);
              const again = await press(
                'stops',
                'allowAddress',
                { reason: 'They called' },
                row!.rowId,
              );
              assert.match(again.says, /It gets mail again/u);
              assert.deepEqual(await rows('stops', 'Stopped now'), []);
            },
          );

          await t.test(
            'somebody who may read all but one list is told that, and never another value',
            async () => {
              const sources = [
                'northstar.mail:source.sent',
                'northstar.mail:source.not_arrived',
                'northstar.mail:source.stopped',
              ];
              const { asked, away } = await oneListAway({
                admin: pool,
                gateway: w.runtime.queryGateway,
                run: (work) =>
                  w.runtime.entry.run({ headers: MANAGER }, (view) =>
                    work(view as never),
                  ),
                company: COMPANY,
                sources,
              });
              assert.deepEqual(asked.toSorted(), sources.toSorted());
              assert.ok(away > 0, 'no right was taken away');
            },
          );

          await t.test(
            'a second company of the same customer sees nothing of it',
            async () => {
              const other = randomUUID();
              await w.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                  [`${NS}:field.legal_entity_name`]: 'Second company',
                  [`${NS}:field.legal_entity_code`]: 'MAILB',
                  [`${NS}:field.legal_entity_is_default`]: false,
                  [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
              });
              for (const list of Object.values(MAIL_LISTS)) {
                const { rows: found } = await w.runtime.entry.run(
                  { headers: MANAGER },
                  (seen) =>
                    readSourceView(
                      w.runtime.queryGateway,
                      seen,
                      list,
                      'All',
                      other,
                    ),
                );
                assert.deepEqual(found, [], list);
              }
            },
          );

          await t.test('the owner ends it', async () => {
            const ended = await press('mailboxes', 'endMailbox', {}, box);
            assert.match(ended.says, /The mailbox is ended/u);
            const [row] = await rows('mailboxes');
            assert.equal(row!.text[MAILBOX.stands], 'Ended');
            assert.match(
              (
                await w.prepare(
                  w.path('fee_note', await w.issuedNote(clinic, 'After')),
                )
              ).html,
              /no mail service is set up/u,
            );
          });
        } finally {
          await m.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
