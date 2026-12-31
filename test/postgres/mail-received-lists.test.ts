// postgres-suite: postgres-913 (estimate 90 s)
/**
 * MAIL-2, slice A, as people press it: a mailbox that is read is connected from
 * the list a company made itself over made-up types, what comes stands in its
 * list and with the record it answers, and whoever may not read it is told
 * nothing. By HTTP, with the mail servers of the tests.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { formFillEndpoint } from '../../apps/api/src/form-fill-services.js';
import { MAILBOX, RECEIVED } from '../../packages/canonical-model/src/index.js';
import { mailReadingKeyring } from '../../packages/postgres-provider/src/mailbox-acts.js';
import type { FileReaderModel } from '../../packages/runtime/src/file-read.js';
import { COMPANY } from '../agent/agent-world.js';
import { openEmailWorld } from '../helpers/document-email-world.js';
import { BUYER, MANAGER, mailPress, words } from '../helpers/mail-press.js';
import {
  BILLS,
  cleanScanner,
  email,
  openReadingWorld,
} from '../helpers/mail-reading-world.js';
import { mailedApplication, MAIL_LISTS } from '../helpers/mailbox-lists.js';
import { openMailboxWorld, PASSWORD } from '../helpers/mailbox-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { NS } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { READ_HOST } from '../helpers/stand-in-reading-server.js';

const CLINIC = 'accounts@clinic.example';

test(
  'MAIL-2: a company reads a mailbox in lists it made itself, and names who sees it',
  { timeout: 900_000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'mail-read-key-'));
    const file = join(directory, 'key');
    writeFileSync(file, `mail-read-1=${randomBytes(32).toString('base64')}\n`, {
      mode: 0o600,
    });
    const before = process.env.NORTH_STAR_MAIL_READ_KEK_FILE;
    t.after(() => {
      if (before === undefined)
        delete process.env.NORTH_STAR_MAIL_READ_KEK_FILE;
      else process.env.NORTH_STAR_MAIL_READ_KEK_FILE = before;
      rmSync(directory, { recursive: true });
    });
    await withEphemeralPostgres(
      'mail-received-lists',
      async ({ connection, pool }) => {
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'mail-received-lists',
          application: mailedApplication(),
        });
        const m = await openMailboxWorld(w, connection);
        const r = await openReadingWorld(w, m, connection);
        const { server } = r;
        const p = mailPress(w);
        const typed = {
          address: BILLS,
          host: READ_HOST,
          user: BILLS,
          password: PASSWORD,
          keepDays: '90',
          roomGb: '2',
          startsHour: '300',
          checkedBy: '',
        };
        try {
          delete process.env.NORTH_STAR_MAIL_READ_KEK_FILE;
          const closed = await p.press(
            MAIL_LISTS.mailboxes,
            'readMailbox',
            typed,
          );
          assert.match(closed.says, /has no key to seal a password with/u);
          process.env.NORTH_STAR_MAIL_READ_KEK_FILE = file;
          const keyring = await mailReadingKeyring();
          const look = () => r.look({ keyring });
          let box = '';

          await t.test(
            'the owner fills it in, reads what it means, and signs it',
            async () => {
              for (const [over, said] of [
                [{ host: '10.0.0.1' }, /mail server is a name/u],
                [{ keepDays: '5' }, /from 30 to 3650/u],
                [{ roomGb: '0' }, /from 1 to 1000/u],
                [{ checkedBy: 'two words' }, /is one word/u],
              ] as const) {
                const no = await p.press(MAIL_LISTS.mailboxes, 'readMailbox', {
                  ...typed,
                  ...over,
                });
                assert.match(no.says, said);
                assert.ok(!no.review.html.includes(PASSWORD));
              }
              const filled = await p.press(
                MAIL_LISTS.mailboxes,
                'readMailbox',
                typed,
              );
              for (const said of [
                'Nothing at the mail server is marked, moved or deleted',
                'Nobody else does, also not another owner',
                '90 days',
                '2 GB',
              ])
                assert.ok(filled.asked.includes(said), said);
              assert.ok(!filled.review.html.includes(PASSWORD));
              assert.match(filled.says, /The mailbox is filled in/u);
              const [row] = await p.rows(MAIL_LISTS.mailboxes);
              box = row!.rowId;
              assert.equal(
                row!.text[MAILBOX.way],
                'It is read from a mail server',
              );
              await m.signer.sign(COMPANY, box);
              const [signed] = await p.rows(MAIL_LISTS.mailboxes);
              assert.match(
                String(signed!.text[MAILBOX.stands]),
                /the part that reads is not running/u,
              );
              // An act for one that sends says so, and does nothing.
              const test = await p.press(
                MAIL_LISTS.mailboxes,
                'testMailbox',
                {},
                box,
              );
              assert.match(test.says, /This button is for the other kind/u);
            },
          );

          await t.test(
            'what comes stands in the list, in words, and nothing in it is drawn',
            async () => {
              server.put(
                email({
                  subject: '<b>Two</b> crates',
                  words:
                    '<script>alert(1)</script> See https://bad.example/now',
                  files: [
                    { name: 'x.exe', bytes: Buffer.from('MZ') },
                    {
                      name: 'pic.png',
                      type: 'image/png',
                      bytes: Buffer.from(
                        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
                        'base64',
                      ),
                    },
                  ],
                }),
              );
              await look();
              const [mailbox] = await p.rows(MAIL_LISTS.mailboxes);
              assert.equal(mailbox!.text[MAILBOX.stands], 'It is read');
              const [row, ...more] = await p.rows(MAIL_LISTS.received);
              assert.deepEqual(more, []);
              const said = row!.text;
              assert.equal(said[RECEIVED.from], 'ada@clinic.example');
              assert.equal(said[RECEIVED.subject], '<b>Two</b> crates');
              assert.match(
                String(said[RECEIVED.files]),
                /^x\.exe \(left out: not a kind of file.*\); pic\.png$/u,
              );
              assert.match(
                String(said[RECEIVED.check]),
                /anybody can write this name/u,
              );
              const { html } = await p.page(MAIL_LISTS.received);
              assert.ok(!html.includes('<script>alert(1)'));
              assert.ok(!html.includes('<b>Two</b>'));
              assert.doesNotMatch(html, /href="https:\/\/bad\.example/u);
              assert.ok(words(html).includes('See https://bad.example/now'));
            },
          );

          await t.test(
            'an answer names its record and opens it; the record knows it back',
            async () => {
              const clinic = await w.account('Harbour Clinic', CLINIC);
              await m.connect();
              const paper = await m.sendIssued('Spring visit', clinic);
              await m.pass();
              const { rows } = await pool.query<{ line: string }>(
                'SELECT line_id AS line FROM platform.document_email_mailboxes WHERE message_id = $1',
                [paper.messageId],
              );
              server.put(
                email({
                  subject: 'Re: your fee note',
                  head: [`In-Reply-To: <${rows[0]!.line}@harbour.example>`],
                }),
              );
              await look();
              const answer = (await p.rows(MAIL_LISTS.received)).find(
                (one) => one.text[RECEIVED.subject] === 'Re: your fee note',
              );
              assert.deepEqual(
                [answer!.recordId, answer!.entityId],
                [paper.recordId, `${NS}:entity.custom_fee_note`],
              );
              assert.match(
                String(answer!.text[RECEIVED.warning]),
                /not from the address you wrote to/u,
              );
            },
          );

          await t.test(
            'a file of an email fills a form for whoever may read it, and says who it says it is from',
            async () => {
              const asked: string[] = [];
              const endpoint = formFillEndpoint(
                w.runtime,
                {
                  scanner: cleanScanner,
                  model: {
                    read: ({ parts, system }) => {
                      asked.push(
                        parts.map((part) => part.kind).join(' '),
                        system,
                      );
                      return Promise.resolve({
                        stop: 'end',
                        text: '{"fields":[]}',
                      });
                    },
                  } as FileReaderModel,
                },
                w.runtime.mailFiles,
              );
              const http = createServer((request, response) => {
                void endpoint.handle(
                  request,
                  response,
                  new URL(request.url!, 'http://here.invalid'),
                  true,
                );
              });
              await new Promise<void>((resolve) =>
                http.listen(0, '127.0.0.1', resolve),
              );
              try {
                const form = `${NS}:surface.custom_fee_note_form`;
                const page = await p.path(form);
                const post = async (
                  what: string,
                  body: object,
                  headers = MANAGER,
                ) => {
                  const { port } = http.address() as AddressInfo;
                  const query = new URLSearchParams({
                    formFill: what,
                    surface: form,
                    operation: `${NS}:operation.custom_fee_note_create`,
                    mode: 'create',
                    page: page.slice(1),
                  });
                  const got = await fetch(
                    `http://127.0.0.1:${String(port)}/?${query.toString()}`,
                    { method: 'POST', headers, body: JSON.stringify(body) },
                  );
                  return {
                    status: got.status,
                    answer: (await got.json()) as {
                      files?: { ref: string; label: string }[];
                      notices?: string[];
                    },
                  };
                };
                const { answer } = await post('here', {});
                assert.equal(
                  answer.files?.length,
                  1,
                  JSON.stringify([page, answer]),
                );
                const [file] = answer.files!;
                assert.match(
                  file!.label,
                  /^pic\.png, .*says it is from ada@clinic\.example\. Not checked/u,
                );
                const read = await post('read', {
                  files: [{ here: file!.ref }],
                });
                assert.equal(read.status, 200, JSON.stringify(read.answer));
                assert.match(read.answer.notices![0]!, /came by email/u);
                assert.match(asked[0]!, /image|file/u);
                // Nobody else is told of it, also not by its name.
                assert.deepEqual(
                  (await post('here', {}, BUYER)).answer.files ?? [],
                  [],
                );
                const no = await post(
                  'read',
                  { files: [{ here: file!.ref }] },
                  BUYER,
                );
                assert.notEqual(no.status, 200);
                assert.equal(asked.length, 2, 'a file was read for a stranger');
              } finally {
                await new Promise((resolve) => http.close(resolve));
              }
            },
          );

          await t.test(
            'who may not read it sees a list as empty as where nothing came, until they are named',
            async () => {
              const buyer = await w.runtime.entry.run(
                { headers: BUYER },
                (view) => Promise.resolve(view.principalId),
              );
              await pool.query(
                `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
                 VALUES($1,$2,$3,$4,'Bo Buyer','attended','active') ON CONFLICT DO NOTHING`,
                [w.scope[0], w.scope[1], buyer, randomBytes(32)],
              );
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
              assert.deepEqual(
                await p.rows(MAIL_LISTS.received, MANAGER, other),
                [],
              );
              const seen = async () =>
                (await p.rows(MAIL_LISTS.received, BUYER)).length;
              assert.equal(await seen(), 0);
              const { html } = await p.page(MAIL_LISTS.received, BUYER);
              assert.doesNotMatch(
                words(html),
                /crates|clinic|bills@|not shown|left out|2 of/iu,
              );
              const [first] = await p.rows(MAIL_LISTS.received);
              const no = await p.press(
                MAIL_LISTS.received,
                'blankMail',
                { what: 'one' },
                first!.rowId,
                BUYER,
              );
              assert.notEqual(no.review.status, 200);
              const name = (may: string) =>
                p.press(
                  MAIL_LISTS.mailboxes,
                  'readersOfMailbox',
                  { person: buyer, may },
                  box,
                );
              const named = await name('yes');
              assert.match(named.asked, /Read by You/u);
              assert.match(named.says, /Bo Buyer reads this mailbox/u);
              assert.equal(await seen(), 2);
              assert.match((await name('no')).says, /does not read/u);
              assert.equal(await seen(), 0);
            },
          );

          await t.test(
            'somebody who may read all but one list is told that, and never another value',
            async () => {
              // Sent mail is asked in `mailbox-lists`, papers in `workflow-papers`.
              const sources = [
                'northstar.mail:source.mailboxes',
                'northstar.mail:source.received',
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
                // What it answers is named only to who may open it (`mail-read.ts`).
                emptied: [RECEIVED.record, RECEIVED.title, RECEIVED.type],
              });
              for (const source of sources)
                assert.ok(asked.includes(source), `${source} was not asked`);
              assert.ok(away > 0, 'no right was taken away');
            },
          );

          await t.test(
            'how long it is kept changes; words are taken away by a press; the end stops it',
            async () => {
              const kept = await p.press(
                MAIL_LISTS.mailboxes,
                'keepMailbox',
                {
                  keepDays: '30',
                  roomGb: '2',
                  startsHour: '300',
                  checkedBy: 'mx.own.example',
                },
                box,
              );
              assert.match(kept.asked, /more than 30 days ago are taken away/u);
              assert.match(kept.says, /The mailbox is changed/u);
              const [first] = await p.rows(MAIL_LISTS.received);
              const gone = await p.press(
                MAIL_LISTS.received,
                'blankMail',
                { what: 'all' },
                first!.rowId,
              );
              assert.match(
                gone.asked,
                /a field that was filled from it, stays/u,
              );
              assert.match(gone.says, /The words of 2 emails are taken away/u);
              for (const row of await p.rows(MAIL_LISTS.received)) {
                assert.equal(row.text[RECEIVED.subject] ?? null, null);
                assert.match(
                  String(row.text[RECEIVED.warning]),
                  /Its words were taken away/u,
                );
              }
              const early = await p.press(
                MAIL_LISTS.mailboxes,
                'emptyMailbox',
                {},
                box,
              );
              assert.match(early.says, /End it first/u);
              const ended = await p.press(
                MAIL_LISTS.mailboxes,
                'endMailbox',
                {},
                box,
              );
              assert.match(ended.asked, /nothing is read any more/u);
              const empty = await p.press(
                MAIL_LISTS.mailboxes,
                'emptyMailbox',
                {},
                box,
              );
              assert.match(empty.says, /are taken away/u);
            },
          );
        } finally {
          await r.close();
          await m.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
