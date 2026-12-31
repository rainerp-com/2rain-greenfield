// postgres-suite: postgres-561 (estimate 238 s)
/**
 * SEND-MAIL-1 on PostgreSQL: a fee note goes to its customer by email, after a
 * person's yes (test cases only). The pages are pressed as a browser presses
 * them; the worker is the product's own, with senders of the tests' own where
 * a real answer is needed. One install; every subtest makes its own documents.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import { placedButton } from '../helpers/engine-press.js';
import { escapeIdentifier } from 'pg';

import { emailSaidDigest } from '../../packages/canonical-model/src/document-email.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NO_MAIL_SERVICE } from '../../packages/runtime/src/mail-sender.js';
import { COMPANY } from '../agent/agent-world.js';
import { ACCOUNT_EMAIL } from '../helpers/document-email-fixture.js';
import { openEmailWorld, testSender } from '../helpers/document-email-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { note, NOTE, NS } from '../helpers/open-item-fixture.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const HARBOUR = 'accounts@harbour.test';
const SEND = `${NS}:operation.custom_fee_note_action_issue.send_email`;

const PRESS = {
  stepButton: placedButton('emailPaper', 'custom_fee_note', 'detail'),
};

test(
  'SEND-MAIL-1: a document goes to the customer by email, once, after a person’s yes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-emails',
      async ({ connection, pool }) => {
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'document-emails',
        });
        try {
          const harbour = await w.account('Harbour Clinic', HARBOUR);
          const companyB = randomUUID();
          await w.invoke('legal_entity_create', {
            recordId: companyB,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_code`]: 'MAILB',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });

          await t.test(
            'the person reads the address, the words and the PDF; the yes puts exactly that in the outbox',
            async () => {
              const id = await w.issuedNote(harbour, 'Spring visit');
              const at = w.path('fee_note', id);
              const number = String(
                (await w.read('fee_note', id)).values[note('number')],
              );
              const prepared = await w.prepare(at);
              assert.equal(prepared.status, 200, prepared.html);
              assert.match(
                prepared.html,
                /Nothing will leave: no mail service is set up/u,
              );
              const form = w.formOf(prepared.html, 'review');
              assert.equal(form.to, HARBOUR);
              assert.equal(form.subject, `Fee note ${number}`);
              assert.equal(
                form.words,
                `Hello Harbour Clinic,\n\nFee note ${number} is attached. The total is 40.00 CAD.`,
              );
              assert.deepEqual(await w.outbox(id), [], 'a page alone wrote');
              const words = 'Hello <b>all</b>,\r\n\r\n& thank you.';
              const review = await w.page(at, { ...form, words });
              assert.equal(review.status, 200, review.html);
              assert.match(
                review.html,
                /<dt>To<\/dt><dd>accounts@harbour\.test</u,
                'the address it goes to was not shown',
              );
              assert.match(review.html, /From “Email” of Harbour Clinic\./u);
              assert.match(
                review.html,
                /<dt>Words<\/dt><dd class="work-log-body">Hello &lt;b&gt;all&lt;\/b&gt;,\n\n&amp; thank you\.</u,
              );
              assert.deepEqual(await w.outbox(id), []);
              // The very file: what the link shows is what is kept.
              const href = /href="(\/documents\?[^"]+)"/u
                .exec(review.html)![1]!
                .replaceAll('&amp;', '&');
              const file = Buffer.from(
                await (
                  await fetch(w.app.baseUrl + href, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                  })
                ).arrayBuffer(),
              );
              assert.match(documentPdfText(file), /Spring visit/u);
              const confirm = w.formOf(review.html, 'confirm');
              assert.equal((await w.page(at, confirm)).sent, true);
              const [email, ...more] = await w.outbox(id);
              assert.deepEqual(more, []);
              assert.deepEqual(
                { ...email, id: '' },
                {
                  id: '',
                  no: 1,
                  to: HARBOUR,
                  field: ACCOUNT_EMAIL,
                  subject: `Fee note ${number}`,
                  words: 'Hello <b>all</b>,\n\n& thank you.',
                  digest: createHash('sha256').update(file).digest('hex'),
                  company: COMPANY,
                  mine: true,
                  events: [],
                },
              );
              assert.match(
                (await w.page(at)).html,
                /Waiting to be handed over/u,
              );
              await w.work();
              assert.deepEqual(
                (await w.outbox(id))[0]!.events,
                ['handing', 'notSent:noMailService'],
                'the stand-in said an email was sent',
              );
              assert.deepEqual(
                await w.sends(id),
                [],
                'the stand-in marked the document as sent',
              );
              const after = (await w.page(at)).html;
              assert.match(after, /Not sent: no mail service is set up\./u);
              assert.match(after, /Not sent yet\./u);
              assert.match(
                after,
                /to accounts@harbour\.test, with Fee note PDF/u,
              );
              // An end is an end: later passes, and a real service, get nothing.
              const later = testSender();
              await w.work();
              await w.work(later.sender);
              assert.deepEqual(later.handed, []);
              assert.equal((await w.outbox(id))[0]!.events.length, 2);
              // The same press again answers, and writes nothing.
              assert.equal(
                (await w.page(at, confirm)).sent,
                true,
                'a yes sent again was not told that it was given',
              );
              assert.equal((await w.outbox(id)).length, 1);
            },
          );

          await t.test(
            'a real acceptance marks the document as sent, once, with what the sender got',
            async () => {
              const id = await w.issuedNote(harbour, 'Accepted');
              const at = w.path('fee_note', id);
              assert.equal((await w.send(at)).sent, true);
              const { sender, handed } = testSender();
              await Promise.all([
                w.work(sender),
                w.work(sender),
                w.work(sender),
              ]);
              const [email] = await w.outbox(id);
              assert.equal(handed.length, 1, 'one yes was handed over twice');
              assert.equal(handed[0]!.messageId, email!.id);
              assert.equal(handed[0]!.to, HARBOUR);
              assert.equal(
                createHash('sha256')
                  .update(handed[0]!.file.bytes)
                  .digest('hex'),
                email!.digest,
              );
              assert.deepEqual(email!.events, ['handing', 'sent']);
              assert.deepEqual(await w.sends(id), [
                { n: 1, way: 'email', to: HARBOUR },
              ]);
              const { html } = await w.page(at);
              assert.match(
                html,
                /Sent on [\d-]+, by email, to accounts@harbour/u,
              );
              // Sending again says so first, and needs a yes of its own.
              const again = await w.prepare(at);
              assert.match(again.html, /already recorded as sent on/u);
              assert.equal((await w.send(at)).sent, true);
              await w.work(sender);
              assert.equal(handed.length, 2);
              assert.equal((await w.sends(id)).length, 1, 'two standing sends');
            },
          );

          await t.test(
            'a worker that dies after handing over: unknown, never a second time; a late answer still counts',
            async () => {
              const id = await w.issuedNote(harbour, 'Died');
              const at = w.path('fee_note', id);
              await w.send(at);
              const lost = testSender(() => {
                throw new Error(`socket closed for ${HARBOUR} "Fee note"`);
              });
              await w.work(lost.sender, 1);
              assert.deepEqual((await w.outbox(id))[0]!.events, ['handing']);
              // On its way: nobody can send another meanwhile.
              const busy = await w.page(at);
              assert.match(busy.html, /The last email is still on its way/u);
              await new Promise((resolve) => setTimeout(resolve, 1200));
              const second = testSender();
              await w.work(second.sender);
              assert.deepEqual(
                [lost.handed.length, second.handed.length],
                [1, 0],
                'a message whose answer was lost was handed over again',
              );
              assert.deepEqual((await w.outbox(id))[0]!.events, [
                'handing',
                'unknown:interrupted',
              ]);
              assert.match((await w.page(at)).html, /Unknown, check/u);
              const warned = await w.prepare(at);
              assert.match(
                warned.html,
                /An earlier email of this document may have gone/u,
              );
              const answer = (ticket: string) =>
                w.workerPool.connect().then(async (client) => {
                  try {
                    await client.query('BEGIN');
                    await client.query(
                      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                      w.scope.slice(0, 2),
                    );
                    const { rows } = await client.query<{ done: boolean }>(
                      "SELECT platform.document_email_answer($1,$2,'sent',NULL,'late') AS done",
                      [lost.handed[0]!.messageId, ticket],
                    );
                    await client.query('COMMIT');
                    return rows[0]!.done;
                  } finally {
                    client.release();
                  }
                });
              const { rows } = await pool.query<{ ticket: string }>(
                'SELECT ticket::text FROM platform.document_email_events WHERE message_id=$1 AND event_no=1',
                [lost.handed[0]!.messageId],
              );
              assert.equal(await answer(randomUUID()), false);
              assert.equal(await answer(rows[0]!.ticket), true);
              assert.equal(await answer(rows[0]!.ticket), false);
              assert.deepEqual((await w.outbox(id))[0]!.events, [
                'handing',
                'unknown:interrupted',
                'sent',
              ]);
              assert.deepEqual(await w.sends(id), [
                { n: 1, way: 'email', to: HARBOUR },
              ]);
            },
          );

          await t.test(
            'voided, archived, another address, another customer, marked as sent, right lost: stopped by name',
            async () => {
              const { sender, handed } = testSender();
              const stopped = async (
                name: string,
                between: (id: string, account: string) => Promise<unknown>,
              ) => {
                const own = await w.account(
                  `Client ${name}`,
                  `${name}@client.test`,
                );
                const id = await w.issuedNote(own, name);
                assert.equal(
                  (await w.send(w.path('fee_note', id))).sent,
                  true,
                  name,
                );
                await between(id, own);
                await w.work(sender);
                return { id, events: (await w.outbox(id))[0]!.events };
              };
              const voided = await stopped('voided', (id) =>
                w.move('fee_note', id, 'void'),
              );
              assert.deepEqual(
                voided.events,
                ['stopped:documentStage'],
                'a voided document was handed over',
              );
              assert.match(
                (await w.page(w.path('fee_note', voided.id))).html,
                /Stopped before it was handed over\. The document was voided/u,
              );
              assert.deepEqual(
                (
                  await stopped('moved', (_, own) =>
                    w.setAccount(own, { [ACCOUNT_EMAIL]: 'new@client.test' }),
                  )
                ).events,
                ['stopped:addressChanged'],
                'an email went to an address the customer no longer has',
              );
              assert.deepEqual(
                (
                  await stopped('marked', async (id) =>
                    w.invoke('custom_fee_note_action_issue.mark_sent', {
                      recordId: id,
                      expectedRevision: (await w.read('fee_note', id)).revision,
                      arguments: {
                        sentOn: '2026-06-03',
                        way: 'post',
                        sentTo: 'By post',
                      },
                    }),
                  )
                ).events,
                ['stopped:markedSent'],
              );
              const grants = (at: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = ${at}
                    WHERE permission_id LIKE '%custom_fee_note%issue%'`,
                );
              assert.deepEqual(
                (await stopped('right', () => grants('clock_timestamp()')))
                  .events,
                ['stopped:notPermitted'],
              );
              await grants('NULL');
              assert.deepEqual(handed, []);
              // Approved for the stand-in: another service never gets it.
              const waits = await w.issuedNote(harbour, 'Other service');
              await w.send(w.path('fee_note', waits));
              const other = testSender(undefined, 'realService');
              await w.work(other.sender);
              assert.deepEqual(
                other.handed,
                [],
                'an email approved for no mail service went out through a real one',
              );
              // MAIL-1: nor does the other one end it by asking.
              assert.deepEqual((await w.outbox(waits))[0]!.events, []);
            },
          );

          await t.test(
            'a payment on an issued document does not stop its email',
            async () => {
              const id = await w.issuedNote(harbour, 'Paid later');
              await w.work();
              await w.send(w.path('fee_note', id));
              await pool.query(
                `UPDATE north_star_module.${escapeIdentifier(physicalNameFor('table', NOTE))} SET revision = revision + 1 WHERE record_id = $1`,
                [id],
              );
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.equal(handed.length, 1);
            },
          );

          await t.test(
            'two people at once: one email, and the second is told',
            async () => {
              const id = await w.issuedNote(harbour, 'Two people');
              const at = w.path('fee_note', id);
              const [ann, bob] = [await w.review(at), await w.review(at)];
              const both = await Promise.all(
                [ann, bob].map(({ html }) =>
                  w.page(at, w.formOf(html, 'confirm')),
                ),
              );
              assert.deepEqual(
                both.map((one) => one.sent).sort(),
                [false, true],
                'two people sent one document twice',
              );
              assert.match(
                both.find((one) => !one.sent)!.html,
                /still on its way/u,
              );
              assert.equal((await w.outbox(id)).length, 1);
              // Read before the first went, confirmed after: told as well.
              const other = await w.issuedNote(harbour, 'One after the other');
              const there = w.path('fee_note', other);
              const early = await w.review(there);
              await w.send(there);
              await w.work();
              const late = await w.page(there, w.formOf(early.html, 'confirm'));
              assert.equal(
                late.sent,
                false,
                'a second email was approved by somebody who did not see the first',
              );
              assert.match(
                late.html,
                /its emails changed since you looked\. Nothing was sent/u,
              );
              assert.equal((await w.outbox(other)).length, 1);
            },
          );

          await t.test(
            'the address is one address, typed or the customer’s; no text brings a recipient or a header',
            async () => {
              const id = await w.issuedNote(harbour, 'Typed');
              const at = w.path('fee_note', id);
              for (const change of [
                { to: 'a@b.test, c@d.test' },
                { to: 'Ann <a@b.test>' },
                { to: 'a@b.test\r\nBcc: c@d.test' },
                { subject: 'Hello\r\nBcc: c@d.test' },
                { subject: 'Hel\u202elo' },
                { words: 'one\u200btwo' },
                { subject: ' ' },
              ]) {
                const refused = await w.review(at, change);
                assert.ok(
                  !refused.html.includes(' data-step-review'),
                  JSON.stringify(change),
                );
                assert.match(
                  refused.html,
                  'to' in change
                    ? /type one email address\./u
                    : change.subject === ' '
                      ? /Fill in “Subject”/u
                      : /one email address, a subject on one line/u,
                );
              }
              const typed = await w.review(at, { to: 'ann@typed.test' });
              assert.match(
                typed.html,
                /Typed by you, not the address of Harbour Clinic\./u,
              );
              const confirm = w.formOf(typed.html, 'confirm');
              // What was not read is not what the yes is for.
              for (const over of [
                { stepProof: `${randomUUID()} ${randomUUID()}` },
                { to: 'x@y.test' },
                { words: 'Other words' },
              ])
                assert.equal(
                  (await w.page(at, { ...confirm, ...over })).sent,
                  false,
                  JSON.stringify(over),
                );
              assert.deepEqual(await w.outbox(id), []);
              assert.equal((await w.page(at, confirm)).sent, true);
              assert.equal((await w.outbox(id))[0]!.field, null);
              // A customer whose field holds two addresses: never the first.
              const two = await w.account('Two', 'a@x.test; b@x.test');
              const form = await w.prepare(
                w.path('fee_note', await w.issuedNote(two, 'Two')),
              );
              assert.match(form.html, /which is not one email address/u);
              assert.equal(w.formOf(form.html, 'review').to, '');
              // What a customer is called stays a name in one line of subject.
              const odd = await w.account('Bcc: {total}', HARBOUR);
              const named = await w.prepare(
                w.path('fee_note', await w.issuedNote(odd, 'Odd')),
              );
              assert.match(
                w.formOf(named.html, 'review').words!,
                /^Hello Bcc: \{total\},\n/u,
              );
            },
          );

          await t.test(
            'straight to the writer: only the person who acts, the right company, this file and these words',
            async () => {
              const id = await w.issuedNote(harbour, 'Direct');
              const review = await w.review(w.path('fee_note', id));
              const form = w.formOf(review.html, 'confirm');
              /** The file its yes is for. */
              const fileOf = async (yes: Readonly<Record<string, string>>) => {
                const versionId = yes.stepProof!.split(' ')[1]!;
                const { rows } = await pool.query<{ digest: string }>(
                  'SELECT digest FROM platform.document_versions WHERE version_id=$1',
                  [versionId],
                );
                return { versionId, digest: rows[0]!.digest };
              };
              const said = {
                to: form.to!,
                subject: form.subject!,
                words: form.words!,
              };
              const input = {
                recordId: id,
                expectedRevision: (await w.read('fee_note', id)).revision,
                arguments: {
                  saidDigest: emailSaidDigest(said),
                  toFieldId: ACCOUNT_EMAIL,
                  ...(await fileOf(form)),
                  earlier: 0,
                  earlierGone: 0,
                  standingSend: 0,
                  reminder: null,
                  sender: NO_MAIL_SERVICE.id,
                },
              };
              const direct = async (
                over: {
                  readonly said?: object;
                  readonly args?: object;
                  readonly channel?: string;
                  readonly human?: string;
                  readonly before?: string;
                } = {},
              ) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                    w.scope,
                  );
                  if (over.before) await client.query(over.before);
                  const { rows } = await client.query<{
                    release_id: string;
                    fence: string;
                  }>(
                    'SELECT release_id, fence FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
                    w.scope.slice(0, 2),
                  );
                  const grant = randomUUID();
                  const call = [
                    grant,
                    'northstar.openitem:capability.open_item_email',
                  ];
                  const rest = [
                    rows[0]!.release_id,
                    rows[0]!.fence,
                    SEND,
                    randomUUID(),
                    JSON.stringify({
                      ...input,
                      arguments: { ...input.arguments, ...over.args },
                    }),
                    over.channel ?? 'UI',
                  ];
                  await client.query(
                    'SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
                    [...call, ...w.scope, over.human ?? w.scope[2], ...rest],
                  );
                  await client.query(
                    'SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8)',
                    [...call, ...rest],
                  );
                  await client.query(
                    'SELECT platform.document_email_apply($1,$2,$3)',
                    [grant, id, { ...said, ...over.said }],
                  );
                  return 'written';
                } catch (error) {
                  return (error as Error).message;
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              assert.equal(await direct(), 'written');
              const person = 'openItem.emailPerson';
              for (const channel of ['AGENT', 'API', 'WORKFLOW'])
                assert.equal(
                  await direct({ channel }),
                  person,
                  `an email was approved through ${channel}, not by a person on the page`,
                );
              assert.equal(await direct({ human: randomUUID() }), person);
              assert.equal(
                await direct({
                  before: `INSERT INTO platform.ai_employee_accounts (tenant_id,environment_id,principal_id,display_name,created_by)
                    VALUES ('${w.scope.slice(0, 2).join("','")}','${w.scope[2]!}','Robot',gen_random_uuid())`,
                }),
                person,
                'an AI employee said yes to an email',
              );
              assert.equal(
                await direct({
                  before: `UPDATE platform.current_policy_memberships SET legal_entity_id='${companyB}'
                    WHERE principal_id='${w.scope[2]!}' AND revoked_at IS NULL`,
                }),
                'openItem.emailNotPermitted',
                "a person of company B sent company A's document",
              );
              assert.equal(
                await direct({ said: { words: 'Other words' } }),
                'openItem.emailInput',
              );
              const bad = { ...said, to: 'a@b.test,c@d.test' };
              assert.equal(
                await direct({
                  said: bad,
                  args: { saidDigest: emailSaidDigest(bad), toFieldId: null },
                }),
                'openItem.emailInput',
              );
              const other = await w.issuedNote(harbour, 'Other file');
              const theirs = w.formOf(
                (await w.review(w.path('fee_note', other))).html,
                'confirm',
              );
              assert.equal(
                await direct({
                  args: await fileOf(theirs),
                }),
                'openItem.emailFile',
                "another document's file was attached",
              );
              assert.equal(
                await direct({ args: { earlier: 1 } }),
                'openItem.emailEarlier',
              );
              assert.equal(
                await direct({ args: { earlierGone: 1 } }),
                'openItem.emailEarlier',
                'what became of the earlier emails was not compared',
              );
              for (const table of ['document_emails', 'document_email_events'])
                await assert.rejects(
                  pool.query(`DELETE FROM platform.${table}`),
                  /openItem\.emailImmutable/u,
                );
            },
          );

          await t.test(
            'two companies, two customers of one name: each document goes to its own',
            async () => {
              // What earlier parts left waiting goes first.
              await w.work();
              const [north, south] = [
                await w.account('Same Name', 'north@same.test'),
                await w.account('Same Name', 'south@same.test'),
              ];
              const a = await w.issuedNote(north, 'A');
              const b = await w.issuedNote(south, 'B', companyB, '75');
              assert.equal((await w.send(w.path('fee_note', a))).sent, true);
              assert.equal(
                (await w.send(w.path('fee_note', b, companyB))).sent,
                true,
              );
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed.map(({ to, words }) => [
                  to,
                  /total is ([\d.]+ CAD)/u.exec(words)![1],
                ]),
                [
                  ['north@same.test', '40.00 CAD'],
                  ['south@same.test', '75.00 CAD'],
                ],
              );
              assert.equal((await w.outbox(b))[0]!.company, companyB);
              // Asked for in the wrong company, the document is not there.
              const elsewhere = await w.page(w.path('fee_note', b), PRESS);
              assert.notEqual(elsewhere.status, 200);
            },
          );

          await t.test(
            'a draft and a voided document are not sent, and one press takes one connection',
            async () => {
              const { recordId } = await w.draftNote(harbour);
              const draft = await w.page(w.path('fee_note', recordId));
              assert.ok(!draft.html.includes('data-document-email'));
              assert.ok(!draft.html.includes(PRESS.stepButton));
              const forced = await w.page(w.path('fee_note', recordId), PRESS);
              assert.equal(forced.status, 409);
              assert.match(forced.html, /cannot be sent in its present stage/u);
              const id = await w.issuedNote(harbour, 'One connection');
              const at = w.path('fee_note', id);
              const confirm = w.formOf((await w.review(at)).html, 'confirm');
              assert.equal(
                (
                  await onPoolOfOne('sending by email', () =>
                    w.page(at, confirm),
                  )
                ).sent,
                true,
              );
            },
          );

          await t.test(
            'the assistant neither knows the action nor can prepare it',
            async () => {
              const { html } = await w.page(
                `/?${new URLSearchParams({ surface: `${NS}:surface.custom_fee_note_list` }).toString()}`,
              );
              assert.ok(!html.includes('.send_email'));
              const agent = JSON.stringify(
                await w.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => Promise.resolve(view.projections.agent.payload),
                ),
              );
              assert.ok(!agent.includes('send_email'));
              assert.ok(agent.includes(NOTE));
            },
          );

          await t.test(
            'no log line, audit row or confirmation holds an address, a subject or a word',
            async () => {
              await w.work();
              const secret = 'zebrafish';
              const own = await w.account('Quiet', `${secret}@quiet.test`);
              const id = await w.issuedNote(own, 'Quiet');
              const at = w.path('fee_note', id);
              await w.send(at, {
                subject: `About ${secret}`,
                words: `Dear ${secret}`,
              });
              await w.work(
                testSender(() => {
                  throw new Error(`could not reach ${secret}@quiet.test`);
                }).sender,
              );
              const reasons = w.logs.join('');
              for (const word of ['NO_ANSWER', 'STOPPED', 'UNKNOWN'])
                assert.match(
                  reasons,
                  new RegExp(`DOCUMENT_EMAIL_${word} email=`, 'u'),
                );
              for (const text of w.logs) {
                assert.ok(!text.includes(HARBOUR), text);
                assert.ok(!text.includes('Harbour'), text);
                assert.ok(!text.includes(secret), text);
              }
              for (const table of [
                'open_item_approval_grants',
                'trust_action_invocations',
                'trust_business_change_documents',
                'trust_domain_events',
                'trust_outbox',
              ])
                assert.equal(
                  (
                    await pool.query(
                      `SELECT 1 FROM platform.${table} x WHERE position($1 in x::text) > 0
                        AND position('custom_account' in x::text) = 0`,
                      [secret],
                    )
                  ).rowCount,
                  0,
                  `${table} holds what was written to the customer`,
                );
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
