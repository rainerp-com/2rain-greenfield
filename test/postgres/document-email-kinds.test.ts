// postgres-suite: postgres-483 (estimate 273 s)
/**
 * SEND-MAIL-1 on PostgreSQL, the other documents: a quote without an Issue,
 * whose lines can still change; a credit note; the change itself published by
 * clicking in Customize; and a rollback to the release before it (test cases
 * only).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { EMAIL, quoteEmail } from '../helpers/document-email-changes.js';
import { creditEmail, noteEmail } from '../helpers/document-email-fixture.js';
import { openSigner } from '../helpers/document-email-signer.js';
import { openEmailWorld, testSender } from '../helpers/document-email-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  credit,
  CREDIT_ACCOUNT,
  CREDIT_LINES_PARENT,
  creditLine,
  NS,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const field = (local: string) => `${NS}:field.custom_${local}`;

test(
  'SEND-MAIL-1: a quote and a credit note by email, added by clicking, stopped by a rollback',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-email-kinds',
      async ({ connection, pool }) => {
        // The quote's own sending is not in this release yet.
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'document-email-kinds',
          emails: [noteEmail(), creditEmail()],
        });
        const opened = await w.customize();
        const { service } = opened;
        try {
          const client = (
            await w.invoke('custom_client_create', {
              recordId: randomUUID(),
              relations: {},
              values: {
                [field('client_name')]: 'Birch Yard',
                [EMAIL.address]: 'office@birch.test',
              },
            })
          ).recordId;
          /** A store people sign in to, or the demo again. */
          const signedIn = async (mode: 'pilot' | 'demo') => {
            await pool.query(
              "INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT DO NOTHING",
            );
            await pool.query(
              'UPDATE north_star_internal.staff_store_mode SET mode=$1',
              [mode],
            );
          };
          const quote = async (name: string, price = '400') => {
            const { recordId } = await w.invoke('custom_quote_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('quote_name')]: name,
                [field('quote_notes')]: 'Two weeks',
              },
              relations: { [EMAIL.quoteClient]: client },
            });
            const row = await w.invoke('custom_quote_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('quote_lines_line_number')]: '1',
                [field('quote_lines_item')]: 'Gate',
                [field('quote_lines_price')]: price,
              },
              relations: {
                [`${NS}:relation.custom_quote_lines_parent`]: recordId,
              },
            });
            return { recordId, row };
          };
          const offer = async (recordId: string) =>
            w.invoke('custom_quote_action_offer', {
              recordId,
              expectedRevision: (await w.read('quote', recordId)).revision,
            });
          const reprice = async (
            row: { recordId: string; revision: number },
            price: string,
          ) =>
            w.invoke('custom_quote_lines_update', {
              recordId: row.recordId,
              expectedRevision: row.revision,
              patch: { [field('quote_lines_price')]: price },
            });

          await t.test(
            'a credit note goes the same way, with its own number and file',
            async () => {
              const own = await w.account('Harbour', 'credits@harbour.test');
              const { recordId } = await w.invoke('custom_credit_note_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [credit('name')]: 'Goodwill',
                  [credit('currency')]: 'CAD',
                },
                relations: { [CREDIT_ACCOUNT]: own },
              });
              const row = await w.invoke('custom_credit_note_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [creditLine('line_number')]: '1',
                  [creditLine('item')]: 'Goodwill',
                  [creditLine('amount')]: '12.5',
                },
                relations: { [CREDIT_LINES_PARENT]: recordId },
              });
              await w.invoke('custom_credit_note_action_issue', {
                recordId,
                expectedRevision: (await w.read('credit_note', recordId))
                  .revision,
                arguments: {
                  total: '12.50',
                  lineSetDigest: openItemLineSetDigest([row]),
                },
              });
              const at = w.path('credit_note', recordId);
              assert.equal((await w.send(at)).sent, true);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.equal(handed.length, 1);
              assert.equal(handed[0]!.to, 'credits@harbour.test');
              assert.match(handed[0]!.subject, /^Credit note CN-?\d+$/u);
              assert.match(
                documentPdfText(Buffer.from(handed[0]!.file.bytes)),
                /Goodwill/u,
              );
              assert.equal((await w.sends(recordId)).length, 1);
            },
          );

          await t.test(
            '“Send by email” is added to the quote by clicking in Customize',
            async () => {
              const { recordId } = await quote('Before');
              await offer(recordId);
              const at = w.path('quote', recordId);
              assert.ok(
                !(await w.page(at)).html.includes('data-document-email'),
                'an app that has not added it shows it',
              );
              const customizePage = '/?customize';
              /** One form of a page as a browser posts it, with what is filled in. */
              const formWith = (html: string, part: string) => {
                const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
                  .map(([whole]) => whole)
                  .find((whole) => whole.includes(part));
                assert.ok(form, `no form with ${part}: ${html.slice(-3000)}`);
                return form;
              };
              const hidden = (form: string) =>
                Object.fromEntries(
                  [
                    ...form.matchAll(
                      /<input type="hidden" name="([^"]*)" value="([^"]*)">/gu,
                    ),
                  ].map(([, name, value]) => [
                    name!,
                    value!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
                  ]),
                );
              const chooser = formWith(
                (await w.page(customizePage)).html,
                'value="declareDocumentEmail"',
              );
              const choice = /<option value="(\d+)">Quote<\/option>/u.exec(
                chooser,
              )?.[1];
              assert.ok(choice, `the quote is not offered: ${chooser}`);
              const formPath = `/?customize&changeKind=declareDocumentEmail&offer=${choice}`;
              const form = formWith(
                (await w.page(formPath)).html,
                'Draft change',
              );
              const member = quoteEmail();
              for (const name of [
                'template',
                'customer',
                'address',
                'finalAction',
              ] as const)
                assert.ok(form.includes(`value="${member[name]}"`), name);
              const drafted = await w.page(formPath, {
                ...hidden(form),
                template: member.template,
                customer: member.customer,
                address: member.address,
                finalAction: member.finalAction,
                [`stages:${EMAIL.quoteState('offered')}`]: 'yes',
                subject: member.subject,
                words: member.words.replaceAll('\n', '\r\n'),
                remove: '',
              });
              assert.equal(drafted.status, 200, drafted.html.slice(-3000));
              assert.match(
                drafted.html,
                /Adds “Send by email” on Quote[\s\S]*Whoever may do “Offer” may send it, while it is Offered/u,
              );
              const approved = await w.page(
                customizePage,
                hidden(formWith(drafted.html, 'value="approve"')),
              );
              assert.equal(approved.status, 200, approved.html.slice(-3000));
              const activated = await w.page(
                customizePage,
                hidden(formWith(approved.html, 'value="activate"')),
              );
              assert.ok(activated.status < 400, activated.html.slice(-3000));
              assert.doesNotMatch(
                (await w.page(at)).html,
                /<form class="capability-command"[^>]*open_item_email/u,
                'the quote has a bare Send by email button',
              );
              assert.ok(
                (await w.page(at)).html.includes('data-document-email'),
                'the published change does not show on the quote',
              );
            },
          );

          await t.test(
            'a quote is sent while it is offered; its history is the outbox alone',
            async () => {
              const { recordId } = await quote('Q-1');
              const at = w.path('quote', recordId);
              assert.ok(
                !(await w.page(at)).html.includes('data-document-email'),
              );
              await offer(recordId);
              const prepared = await w.prepare(at);
              const form = w.formOf(prepared.html, 'review');
              assert.equal(form.to, 'office@birch.test');
              assert.equal(form.subject, 'Quote Q-1');
              assert.equal((await w.send(at)).sent, true);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.match(
                documentPdfText(Buffer.from(handed[0]!.file.bytes)),
                /Gate[\s\S]*400/u,
              );
              assert.match((await w.page(at)).html, /<strong>Sent<\/strong>/u);
            },
          );

          await t.test(
            'a line that changes after the page or after the yes: the old amount never goes',
            async () => {
              const { recordId, row } = await quote('Q-2');
              await offer(recordId);
              const at = w.path('quote', recordId);
              const before = (await w.read('quote', recordId)).revision;
              const review = await w.review(at);
              const changed = await reprice(row, '450');
              // The very reason: the header says nothing changed.
              assert.equal((await w.read('quote', recordId)).revision, before);
              const late = await w.page(at, w.formOf(review.html, 'confirm'));
              assert.equal(
                late.sent,
                false,
                'a quote of 400.00 was approved after its line became 450.00',
              );
              assert.match(late.html, /not this document as it stands now/u);
              assert.deepEqual(await w.outbox(recordId), []);
              // Made anew: the file has the new amount.
              assert.equal((await w.send(at)).sent, true);
              await reprice(changed, '500');
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed,
                [],
                'a quote of 450.00 went out after its line became 500.00',
              );
              assert.deepEqual((await w.outbox(recordId))[0]!.events, [
                'stopped:documentChanged',
              ]);
              // Another line counts as well.
              assert.equal((await w.send(at)).sent, true);
              await w.invoke('custom_quote_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('quote_lines_line_number')]: '2',
                  [field('quote_lines_item')]: 'Post',
                  [field('quote_lines_price')]: '9',
                },
                relations: {
                  [`${NS}:relation.custom_quote_lines_parent`]: recordId,
                },
              });
              await w.work(sender);
              assert.deepEqual(handed, []);
              // Moved on: no longer in a stage it may be sent in.
              assert.equal((await w.send(at)).sent, true);
              await w.invoke('custom_quote_action_accept', {
                recordId,
                expectedRevision: (await w.read('quote', recordId)).revision,
              });
              await w.work(sender);
              assert.deepEqual(handed, []);
              assert.deepEqual(
                (await w.outbox(recordId)).map(({ events }) => events[0]),
                [
                  'stopped:documentChanged',
                  'stopped:documentChanged',
                  'stopped:documentStage',
                ],
              );
            },
          );

          await t.test(
            'a second yes on a page read before the first email went is refused: once it was sent, once nobody knows',
            async () => {
              await signedIn('pilot');
              const signer = await openSigner(connection, pool, w.scope);
              try {
                for (const [name, answer, says] of [
                  [
                    'Q-4',
                    () => ({ outcome: 'sent' as const }),
                    /This document already went by email, approved on/u,
                  ],
                  [
                    'Q-5',
                    () => {
                      throw new Error('no answer');
                    },
                    /An earlier email of this document may have gone/u,
                  ],
                ] as const) {
                  const { recordId } = await quote(name);
                  await offer(recordId);
                  const at = w.path('quote', recordId);
                  assert.equal((await w.send(at)).sent, true);
                  // Read by somebody else while the first waits.
                  const open = await w.review(at);
                  assert.match(open.html, /waits for a passkey/u);
                  const [first] = await w.outbox(recordId);
                  await signer.sign(COMPANY, first!.id);
                  await w.work(testSender(answer).sender, 1);
                  if (name === 'Q-5') {
                    await new Promise((resolve) => setTimeout(resolve, 1200));
                    await w.work(testSender().sender);
                  }
                  const second = await w.page(
                    at,
                    w.formOf(open.html, 'confirm'),
                  );
                  assert.equal(
                    second.sent,
                    false,
                    'a second email was approved by somebody who was not told of the first',
                  );
                  assert.match(
                    second.html,
                    /its emails changed since you looked\. Nothing was sent/u,
                  );
                  assert.equal((await w.outbox(recordId)).length, 1);
                  // Told of it, a person may decide to send it again.
                  const told = await w.review(at);
                  assert.match(told.html, says);
                  assert.equal(
                    (await w.page(at, w.formOf(told.html, 'confirm'))).sent,
                    true,
                  );
                }
                // The same is asked once more at the handing over.
                const { recordId } = await quote('Q-6');
                await offer(recordId);
                const at = w.path('quote', recordId);
                assert.equal((await w.send(at)).sent, true);
                assert.equal((await w.send(at)).sent, true);
                const [first, second] = await w.outbox(recordId);
                await signer.sign(COMPANY, second!.id);
                await pool.query(
                  `INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,answer_by,ticket)
                   VALUES ($1,$2,$3,1,'handing',clock_timestamp(),gen_random_uuid())`,
                  [w.scope[0], w.scope[1], first!.id],
                );
                const { sender, handed } = testSender();
                await w.work(sender);
                assert.deepEqual(handed, []);
                assert.deepEqual((await w.outbox(recordId))[1]!.events, [
                  'stopped:earlierWent',
                ]);
              } finally {
                await signer.close();
                await signedIn('demo');
              }
            },
          );

          await t.test(
            'a rollback to the release before: a waiting email is stopped, history stays, the note still sends',
            async () => {
              const { recordId } = await quote('Q-3');
              await offer(recordId);
              const at = w.path('quote', recordId);
              assert.equal((await w.send(at)).sent, true);
              await service.rollback();
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed,
                [],
                'an email went out after the change that allowed it was rolled back',
              );
              assert.deepEqual((await w.outbox(recordId))[0]!.events, [
                'stopped:notOffered',
              ]);
              assert.ok(
                !(await w.page(at)).html.includes('data-document-email'),
              );
              const own = await w.account('Still', 'still@here.test');
              const id = await w.issuedNote(own, 'Still');
              assert.equal((await w.send(w.path('fee_note', id))).sent, true);
              await w.work(sender);
              assert.equal(handed.length, 1);
            },
          );

          await t.test(
            'where people sign in, the yes waits for the same person’s passkey, on exactly those terms',
            async () => {
              const own = await w.account('Signed', 'signed@here.test');
              const id = await w.issuedNote(own, 'Signed');
              const at = w.path('fee_note', id);
              await signedIn('pilot');
              const { sender, handed: sent } = testSender();
              const handed: readonly { messageId: string }[] = sent;
              const signer = await openSigner(connection, pool, w.scope);
              try {
                assert.equal((await w.send(at)).sent, true);
                await w.work(sender);
                assert.deepEqual(
                  handed,
                  [],
                  'an email went out before it was signed with a passkey',
                );
                assert.match(
                  (await w.page(at)).html,
                  /Your yes is recorded, and nothing has gone yet/u,
                );
                const [email] = await w.outbox(id);
                assert.ok(
                  (await signer.kinds()).includes('documentEmail'),
                  'Decisions does not offer it',
                );
                const terms = await signer.review(COMPANY, email!.id);
                assert.deepEqual(
                  [terms.to, terms.subject, terms.words, terms.fileDigest],
                  [email!.to, email!.subject, email!.words, email!.digest],
                );
                const other = await openSigner(connection, pool, [
                  w.scope[0]!,
                  w.scope[1]!,
                  randomUUID(),
                ]);
                try {
                  await assert.rejects(
                    other.review(COMPANY, email!.id),
                    /decision/u,
                    'somebody else signs an email this person approved',
                  );
                } finally {
                  await other.close();
                }
                await signer.sign(COMPANY, email!.id);
                await assert.rejects(signer.sign(COMPANY, email!.id));
                await w.work(sender);
                await w.work(sender);
                assert.equal(handed.length, 1);
                assert.equal(
                  handed.map(({ messageId }) => messageId)[0],
                  email!.id,
                );
                // Approved again and never signed: replaced by the next yes.
                assert.equal((await w.send(at)).sent, true);
                assert.equal((await w.send(at)).sent, true);
                const [, second, third] = await w.outbox(id);
                await assert.rejects(signer.review(COMPANY, second!.id));
                await signer.review(COMPANY, third!.id);
                await w.move('fee_note', id, 'void');
                await signer.sign(COMPANY, third!.id);
                await w.work(sender);
                assert.equal(handed.length, 1);
                assert.deepEqual((await w.outbox(id))[2]!.events, [
                  'stopped:documentStage',
                ]);
              } finally {
                await signer.close();
                await signedIn('demo');
              }
            },
          );
        } finally {
          await opened.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
