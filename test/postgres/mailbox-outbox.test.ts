// postgres-suite: postgres-923 (estimate 150 s)
/**
 * MAIL-1, slice 1, on PostgreSQL: the papers of a company leave through its own
 * mail server, a server of ours inside the test that counts what it took. The
 * paper is of the made-up types of document-email-fixture.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { openEmailWorld, testSender } from '../helpers/document-email-world.js';
import {
  giveOwnerSeat,
  keyringOf,
  OFFICE,
  openMailboxWorld,
} from '../helpers/mailbox-world.js';
import { NS } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { MAIL_CLOCKS } from '../../packages/postgres-provider/src/mail-server-transport.js';

const HARBOUR = 'accounts@clinic.example';
const failed = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error) => error.message,
  );

test(
  'MAIL-1: a company’s papers leave through its own mail server, once for each yes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'mailbox-outbox',
      async ({ connection, pool }) => {
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'mailbox-outbox',
        });
        const m = await openMailboxWorld(w, connection);
        const { server } = m;
        try {
          const clinic = await w.account('Harbour Clinic', HARBOUR);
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
          const events = async (recordId: string) =>
            (await w.outbox(recordId))[0]!.events;

          // A part that fails takes back what it left waiting, so the parts after it
          // say something of their own.
          const part = (name: string, run: () => Promise<void> | void) =>
            t.test(name, async () => {
              try {
                await run();
              } catch (error) {
                const { rows } = await pool.query<{ id: string }>(
                  'SELECT message_id::text AS id FROM platform.document_email_mailboxes',
                );
                for (const { id } of rows)
                  await failed(
                    m.as(m.manager, 'SELECT platform.mail_withdraw($1)', [id]),
                  );
                server.turns.message = [];
                throw error;
              }
            });
          let box = '';
          await part(
            'only the owner fills in a mailbox, and it sends nothing before the passkey',
            async () => {
              const stranger = randomUUID();
              const forged = randomUUID();
              assert.equal(
                await failed(
                  m.as(
                    stranger,
                    "SELECT platform.connection_add($1,'mail-server',1,$2)",
                    [COMPANY, forged],
                  ),
                ),
                'connection.ownerOnly',
              );
              for (const over of [
                { host: '10.0.0.1' },
                { host: 'mail' },
                { port: '25' },
                { address: 'a@b.example, c@d.example' },
                { name: 'One\nTwo' },
              ])
                assert.equal(
                  await failed(m.fillIn(over)),
                  'mail.input',
                  JSON.stringify(over),
                );
              box = await m.fillIn({
                name: 'Harbour office',
                signature: 'Kind regards\nHarbour',
                answersTo: 'desk@harbour.example',
              });
              const read = await w.prepare(
                w.path('fee_note', await w.issuedNote(clinic, 'Before')),
              );
              assert.match(read.html, /no mail service is set up/u);
              const terms = await m.signer.review(COMPANY, box);
              assert.deepEqual(
                [terms.address, terms.host, terms.port, terms.user],
                [OFFICE, 'mail.harbour.example', 465, OFFICE],
              );
              assert.doesNotMatch(JSON.stringify(terms), /made-up word/u);
              await m.signer.sign(COMPANY, box);
              assert.deepEqual(await m.mailbox(box), {
                revision: '2',
                paused: null,
                ended: false,
                status: 'active',
                connected_by: m.manager,
                events: ['filledIn', 'connected'],
              });
              assert.equal(
                await failed(m.fillIn({}, COMPANY, stranger)),
                'mail.ownerOnly',
              );
            },
          );

          await part(
            'the person reads from where it goes and what stands under it; exactly that is taken, once',
            async () => {
              const recordId = await w.issuedNote(clinic, 'Spring visit');
              const at = w.path('fee_note', recordId);
              const review = await w.review(at);
              const page = review.html.replaceAll(/<[^>]+>/gu, ' ');
              const stays =
                'No email leaves at the moment: the part that sends is not running.';
              for (const said of [
                `Nothing will leave: sending real email is not open yet. ${stays}`,
                'Harbour office &lt;office@harbour.example&gt;',
                'Kind regards\nHarbour',
                'desk@harbour.example',
                '200 of 200 emails',
              ])
                assert.ok(page.includes(said), `${said}\n${page}`);
              assert.equal(
                (await w.page(at, w.formOf(review.html, 'confirm'))).sent,
                true,
              );
              // While it waits, the page of the paper says so too.
              const waits = (await w.page(at)).html;
              assert.match(waits, /Waiting to be handed over/u);
              assert.ok(waits.includes(stays));
              // Not one without a dialler: that is how the product stands.
              await Promise.all([m.pass(), m.pass(), m.pass()]);
              assert.equal(server.taken.length, 1, 'it went more than once');
              const [mail] = server.taken;
              assert.deepEqual([mail!.from, mail!.to], [OFFICE, [HARBOUR]]);
              assert.match(
                mail!.text,
                /From: "Harbour office" <office@harbour\.example>\r\nTo: accounts@clinic\.example\r\nReply-To: desk@harbour\.example\r\n/u,
              );
              assert.match(
                mail!.text,
                /The total is 40\.00 CAD\.\r\n\r\nKind regards\r\nHarbour\r\n/u,
              );
              assert.match(mail!.text, /filename="[^"]+\.pdf"/u);
              assert.deepEqual(await events(recordId), ['handing', 'sent']);
              assert.deepEqual(
                (await w.sends(recordId)).map(({ way, to }) => [way, to]),
                [['email', HARBOUR]],
                'the paper does not count as sent',
              );
              assert.match((await m.told(at))!, /Sent/u);
            },
          );

          await part(
            'closed, as the product is: nobody is dialled and it says so',
            async () => {
              const dialled = server.dialled.length;
              const { recordId, at } = await m.sendIssued('Closed', clinic);
              const work = m.worker();
              void work;
              const closed = (
                await import('../../packages/postgres-provider/src/mail-outbox-work.js')
              ).registerMailOutboxWork({
                keyring: m.keyring,
                report: () => undefined,
              })(m.mailPool);
              await closed.poll();
              assert.deepEqual(await events(recordId), [
                'handing',
                'notSent:mailClosed',
              ]);
              assert.equal(server.dialled.length, dialled);
              assert.match(
                (await m.told(at))!,
                /sending real email is not open yet/u,
              );
            },
          );

          await part(
            'too busy twice, then taken: one email, and each time everything is compared again',
            async () => {
              const before = server.taken.length;
              server.turns.message = [
                { say: '451 4.3.0 later' },
                { say: '421 later' },
              ];
              const { recordId, at, messageId } = await m.sendIssued(
                'Busy',
                clinic,
              );
              await m.pass();
              assert.deepEqual(await events(recordId), [
                'handing',
                'later:serverBusy',
              ]);
              assert.match((await m.told(at))!, /tried again by itself/u);
              await m.pass();
              assert.equal(
                (await events(recordId)).length,
                2,
                'it did not wait before it was tried again',
              );
              await m.later('2 minutes', messageId);
              await m.pass();
              await m.later('6 minutes', messageId);
              await m.pass();
              assert.deepEqual(await events(recordId), [
                'handing',
                'later:serverBusy',
                'handing',
                'later:serverBusy',
                'handing',
                'sent',
              ]);
              assert.equal(server.taken.length, before + 1);

              // Voided while it waits: nothing goes.
              server.turns.message = [{ say: '451 4.3.0 later' }];
              const voided = await m.sendIssued('Voided', clinic);
              await m.pass();
              await w.move('fee_note', voided.recordId, 'void').catch(() =>
                w.setAccount(clinic, {
                  [`${NS}:field.custom_account_email`]: 'other@clinic.example',
                }),
              );
              await m.later('2 minutes', voided.messageId);
              await m.pass();
              assert.match(
                (await events(voided.recordId)).at(-1)!,
                /^stopped:(documentStage|addressChanged)$/u,
              );
              await w.setAccount(clinic, {
                [`${NS}:field.custom_account_email`]: HARBOUR,
              });
              assert.equal(server.taken.length, before + 1);
            },
          );

          await part(
            'killed after the last dot: the server has one, the page says unknown, and it stays one',
            async () => {
              const before = server.taken.length;
              server.turns.message = [{ cut: true, took: true }];
              const { recordId, at, messageId } = await m.sendIssued(
                'Lost answer',
                clinic,
              );
              await m.pass();
              assert.deepEqual(await events(recordId), ['handing']);
              const settle = (went: boolean, person = m.manager) =>
                failed(
                  m.as(person, 'SELECT platform.mail_settle($1,$2)', [
                    messageId,
                    went,
                  ]),
                );
              assert.equal(await settle(true), 'mail.notUnknown');
              await m.later('7 minutes', messageId);
              await m.pass();
              assert.deepEqual(await events(recordId), [
                'handing',
                'unknown:interrupted',
              ]);
              assert.match((await m.told(at))!, /Unknown, check/u);
              for (const more of ['1 hour', '30 hours']) {
                await m.later(more, messageId);
                await m.pass();
              }
              assert.equal(
                server.taken.length,
                before + 1,
                'an unknown email went a second time',
              );
              assert.equal(
                await settle(true, randomUUID()),
                'mail.denied',
                'a stranger said what became of it',
              );
              assert.deepEqual(await w.sends(recordId), []);
              assert.equal(await settle(true), 'done');
              assert.deepEqual(
                (await w.sends(recordId)).map(({ to }) => to),
                [HARBOUR],
                '“It went” did not make the paper count as sent',
              );
              assert.match(
                (await m.told(at))!,
                /Sent\. Olive Owner looked and said that it went\./u,
              );
              assert.equal(await settle(false), 'mail.notUnknown');
            },
          );

          await part(
            '“It did not go” waits until the attempt can no longer end; a “later” after it changes nothing, a late “sent” is told',
            async () => {
              const { recordId, at, messageId } = await m.sendIssued(
                'Slept',
                clinic,
              );
              const ticket = (
                await m.mailPool.connect().then(async (client) => {
                  try {
                    await client.query('BEGIN');
                    await client.query(
                      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                      [w.scope[0], w.scope[1]],
                    );
                    const { rows } = await client.query<{
                      next: { ticket: string; messageId: string };
                    }>('SELECT platform.mail_next($1,360) AS next', [box]);
                    await client.query('COMMIT');
                    return rows;
                  } finally {
                    client.release();
                  }
                })
              )[0]!.next;
              assert.equal(ticket.messageId, messageId);
              const answer = async (said: string) => {
                const client = await m.mailPool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                    [w.scope[0], w.scope[1]],
                  );
                  const { rows } = await client.query<{ ok: boolean }>(
                    "SELECT platform.mail_answer($1,$2,$3,$4,NULL,'{}') AS ok",
                    [
                      messageId,
                      ticket.ticket,
                      said,
                      said === 'sent' ? null : 'serverBusy',
                    ],
                  );
                  await client.query('COMMIT');
                  return rows[0]!.ok;
                } catch (error) {
                  await client.query('ROLLBACK');
                  throw error;
                } finally {
                  client.release();
                }
              };
              await m.later('7 minutes', messageId);
              await m.pass();
              const no = () =>
                failed(
                  m.as(m.manager, 'SELECT platform.mail_settle($1,false)', [
                    messageId,
                  ]),
                );
              assert.equal(await no(), 'mail.tooEarly');
              assert.equal(
                await answer('later'),
                false,
                '“later” was taken after unknown',
              );
              await m.later('9 minutes', messageId);
              assert.equal(await no(), 'done');
              assert.equal(await answer('later'), false);
              const taken = server.taken.length;
              await m.later('3 hours', messageId);
              await m.pass();
              assert.equal(server.taken.length, taken);
              assert.match((await m.told(at))!, /said that it did not go/u);
              assert.equal(await answer('sent'), true);
              assert.equal(await answer('sent'), false);
              assert.deepEqual(await events(recordId), [
                'handing',
                'unknown:interrupted',
                'saidNotSent:aPersonSaid',
                'sent',
              ]);
              assert.match(
                (await m.told(at))!,
                /Sent\. The mail service said so after Olive Owner looked and said that it did not go\./u,
              );
            },
          );

          await part(
            'an address is stopped only for its own fault, and no paper goes to a stopped one',
            async () => {
              server.turns.message = [{ say: '554 5.7.1 looks like spam' }];
              const spam = await m.sendIssued('Spam', clinic);
              await m.pass();
              assert.deepEqual(await events(spam.recordId), [
                'handing',
                'notSent:messageRefused',
              ]);
              const again = await m.sendIssued('After spam', clinic);
              server.turns.RCPT = [{ say: '550 5.1.1 no such user' }];
              await m.pass();
              assert.deepEqual(await events(again.recordId), [
                'handing',
                'notSent:receiverRefused',
              ]);
              const next = await w.send(
                w.path('fee_note', await w.issuedNote(clinic, 'Stopped')),
              );
              assert.equal(next.sent, false);
              assert.match(next.html, /gets no more mail from your company/u);
              const [stop] = (
                await pool.query<{ id: string; address: string }>(
                  'SELECT stop_id::text AS id, address FROM platform.mail_stops WHERE lifted_at IS NULL',
                )
              ).rows;
              assert.equal(stop!.address, HARBOUR);
              // It is of this company alone.
              const lift = (person: string, company: string) =>
                failed(
                  m.as(person, 'SELECT platform.mail_stop_lift($1,$2,$3)', [
                    company,
                    stop!.id,
                    'They repaired it',
                  ]),
                );
              assert.equal(await lift(randomUUID(), COMPANY), 'mail.denied');
              assert.equal(await lift(m.manager, companyB), 'mail.notStopped');
              assert.equal(await lift(m.manager, COMPANY), 'done');

              // Stopped by a person between the yes and the handing over.
              const waiting = await m.sendIssued('Asked', clinic);
              await m.as(m.manager, 'SELECT platform.mail_stop_put($1,$2,$3)', [
                COMPANY,
                HARBOUR.toUpperCase(),
                'They asked for it',
              ]);
              const taken = server.taken.length;
              await m.pass();
              assert.deepEqual(await events(waiting.recordId), [
                'stopped:addressStopped',
              ]);
              assert.equal(server.taken.length, taken);
              await pool.query(
                "UPDATE platform.mail_stops SET lifted_at=now(), lifted_by=stopped_by, lift_note='x' WHERE lifted_at IS NULL",
              );
            },
          );

          await part(
            'a refused password pauses the mailbox; a new one lets go on what waits; overdue ones end though it is paused',
            async () => {
              server.turns.AUTH = [{ say: '535 5.7.8 no' }];
              const one = await m.sendIssued('Paused', clinic);
              await m.pass();
              const stands = await m.mailbox(box);
              assert.deepEqual(
                [stands.paused, stands.events.at(-1)],
                ['signInRefused', 'paused:signInRefused (worker)'],
              );
              const refusedYes = await w.send(
                w.path('fee_note', await w.issuedNote(clinic, 'While paused')),
              );
              assert.match(
                refusedYes.html,
                /mailbox your company sends from is paused/u,
              );
              const taken = server.taken.length;
              await m.later('3 hours', one.messageId);
              await m.pass();
              assert.equal(server.taken.length, taken, 'a paused mailbox sent');
              const password = (
                revision: string,
                version: number,
                person = m.manager,
              ) =>
                failed(
                  m.as(
                    person,
                    'SELECT platform.mail_box_password($1,$2,$3,$4,$5,$6,$7)',
                    [
                      COMPANY,
                      box,
                      revision,
                      version,
                      ...m.sealed(box, COMPANY, version),
                    ],
                  ),
                );
              assert.equal(await password('1', 2), 'mail.mailboxChanged');
              assert.equal(await password(stands.revision, 2), 'done');
              await m.pass();
              assert.equal((await events(one.recordId)).at(-1), 'sent');
              assert.equal(
                await password(
                  (await m.mailbox(box)).revision,
                  3,
                  randomUUID(),
                ),
                'mail.ownerOnly',
              );

              // Two that nobody repairs: one was being handed over, one waited.
              server.turns.message = [{ silent: true, took: true }];
              const lost = await m.sendIssued('Lost and paused', clinic);
              await m.pass();
              const waits = await m.sendIssued('Waits', clinic);
              try {
                await pool.query(
                  "UPDATE platform.mailboxes SET paused='signInRefused', paused_at=now() WHERE connection_id=$1",
                  [box],
                );
                await m.later('7 minutes', lost.messageId);
                await m.later('25 hours', waits.messageId);
                await m.pass();
                assert.equal(
                  (await events(lost.recordId)).at(-1),
                  'unknown:interrupted',
                  'an overdue email of a paused mailbox was never closed',
                );
                assert.deepEqual(await events(waits.recordId), [
                  'notSent:triedForADay',
                ]);
              } finally {
                await pool.query(
                  'UPDATE platform.mailboxes SET paused=NULL, paused_at=NULL WHERE connection_id=$1',
                  [box],
                );
              }
            },
          );

          await part('somebody takes back one that waits', async () => {
            const one = await m.sendIssued('Taken back', clinic);
            const withdraw = (person: string) =>
              failed(
                m.as(person, 'SELECT platform.mail_withdraw($1)', [
                  one.messageId,
                ]),
              );
            assert.equal(await withdraw(randomUUID()), 'mail.denied');
            assert.equal(await withdraw(m.manager), 'done');
            assert.equal(await withdraw(m.manager), 'mail.notWaiting');
            const taken = server.taken.length;
            await m.pass();
            assert.equal(server.taken.length, taken);
            assert.deepEqual(await events(one.recordId), ['stopped:withdrawn']);
          });

          await part(
            'the day’s limit holds with two workers, and at the yes',
            async () => {
              const one = await m.sendIssued('Limit 1', clinic);
              const two = await m.sendIssued('Limit 2', clinic);
              // One more than went today, in the company's own day: a run that
              // passes its midnight begins to count again.
              await pool.query(
                'UPDATE platform.mailboxes b SET day_limit=north_star_internal.mail_handed_today(b)+1 WHERE connection_id=$1',
                [box],
              );
              try {
                const taken = server.taken.length;
                await Promise.all([m.pass(), m.pass(), m.pass(), m.pass()]);
                assert.equal(server.taken.length, taken + 1, 'over the limit');
                const over = await w.send(
                  w.path('fee_note', await w.issuedNote(clinic, 'Limit 3')),
                );
                assert.match(over.html, /all the emails it may send today/u);
                const left = [one, two];
                const ends = await Promise.all(
                  left.map(({ recordId }) => events(recordId)),
                );
                assert.equal(
                  ends.filter((each) => each.length === 0).length,
                  1,
                );
                // The next day it goes by itself, inside its 24 hours.
                await pool.query(
                  'UPDATE platform.mailbox_days SET day = day - 1 WHERE connection_id=$1',
                  [box],
                );
                await m.pass();
                assert.equal(server.taken.length, taken + 2);
              } finally {
                await pool.query(
                  'UPDATE platform.mailboxes SET day_limit=200 WHERE connection_id=$1',
                  [box],
                );
              }
            },
          );

          await part(
            'each process opens its own keys, and no other login takes a message of a mailbox',
            async () => {
              const { default: pg } = await import('pg');
              const opens = async (user: string, id: string) => {
                const login = new pg.Client({ ...connection, user });
                await login.connect();
                try {
                  await login.query('BEGIN');
                  await login.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                    [w.scope[0], w.scope[1]],
                  );
                  return await login
                    .query(
                      `SELECT version FROM platform.connection_secret_read($1,$2,$3)`,
                      [COMPANY, id, id === box ? 'password' : 'token'],
                    )
                    .then(
                      ({ rowCount }) => rowCount,
                      (error: Error) => error.message,
                    );
                } finally {
                  await login.end();
                }
              };
              const bank = randomUUID();
              await pool.query(
                `INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by)
                 VALUES ($1,$2,$3,$4,'some-bank',1,$5)`,
                [w.scope[0], w.scope[1], COMPANY, bank, m.manager],
              );
              await pool.query(
                `INSERT INTO platform.connection_secret_slots(tenant_id,environment_id,company_id,connection_id,slot,version,kek_id,nonce,ciphertext)
                 VALUES ($1,$2,$3,$4,'token',1,'k',decode(repeat('00',12),'hex'),decode(repeat('00',40),'hex'))`,
                [w.scope[0], w.scope[1], COMPANY, bank],
              );
              assert.equal(await opens('north_star_mail_worker', box), 1);
              assert.equal(
                await opens('north_star_connector_worker', box),
                0,
                'the old login opened the key of a mailbox',
              );
              assert.equal(
                await opens('north_star_mail_worker', bank),
                0,
                'the mail login opened the key of a bank',
              );
              assert.equal(await opens('north_star_connector_worker', bank), 1);
              for (const login of [
                'north_star_runtime',
                'north_star_workflow_worker',
              ])
                assert.match(
                  String(await opens(login, box)),
                  /permission denied/u,
                );
              // Who may connect programs and has no owner's seat: a bank yes, a
              // mailbox no, by whatever name the process signs in, also one
              // that is made later and takes over the rights.
              const clerk = randomUUID();
              const role = randomUUID();
              const scope = [w.scope[0], w.scope[1]];
              for (const [text, values] of [
                [
                  "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'connects')",
                  [role],
                ],
                [
                  'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
                  [clerk, role, COMPANY],
                ],
                [
                  "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,'northstar.runtime:permission.connector_configure','northstar.runtime:connector.connections')",
                  [role],
                ],
              ] as const)
                await pool.query(text, [...scope, ...values]);
              await pool.query(
                'CREATE ROLE made_later LOGIN INHERIT IN ROLE north_star_runtime',
              );
              const tries = async (user: string, id: string) => {
                const login = new pg.Client({ ...connection, user });
                await login.connect();
                const says: string[] = [];
                try {
                  for (const [text, values] of [
                    [
                      "SELECT platform.connection_secret_put($1,$2,'extra',1,'k',decode(repeat('00',12),'hex'),decode(repeat('00',40),'hex'))",
                      [COMPANY, id],
                    ],
                    [
                      "SELECT platform.connection_set_status($1,$2,'revoked',(SELECT $3::bigint))",
                      [
                        COMPANY,
                        id,
                        (
                          await pool.query<{ revision: string }>(
                            'SELECT revision::text FROM platform.connections WHERE connection_id=$1',
                            [id],
                          )
                        ).rows[0]!.revision,
                      ],
                    ],
                  ] as const) {
                    await login.query('BEGIN');
                    await login.query(
                      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                      [...scope, clerk],
                    );
                    says.push(await failed(login.query(text, [...values])));
                    await login.query('ROLLBACK');
                  }
                } finally {
                  await login.end();
                }
                return says;
              };
              for (const user of ['north_star_runtime', 'made_later']) {
                // Whoever manages connections puts a key in; only an owner ends one.
                assert.deepEqual(await tries(user, bank), [
                  'done',
                  'connection.ownerOnly',
                ]);
                assert.deepEqual(
                  await tries(user, box),
                  ['connection.denied', 'connection.ownerOnly'],
                  `${user} changed a mailbox without the owner’s seat`,
                );
              }
              // The stand-in's worker does not even see it, whatever its name.
              const one = await m.sendIssued('Not the stand-in', clinic);
              const { sender, handed } = testSender(undefined, 'mailServer');
              await w.work(sender);
              await w.work();
              assert.equal(handed.length, 0);
              assert.deepEqual(await events(one.recordId), []);
              // A key that cannot be opened: nobody is spoken to, and it waits.
              const dialled = server.dialled.length;
              await m.pass({ keyring: keyringOf() });
              assert.deepEqual(await events(one.recordId), [
                'handing',
                'later:keyNotReadable',
              ]);
              assert.equal(server.dialled.length, dialled);
              await m.later('2 minutes', one.messageId);
              await m.pass();
              assert.equal((await events(one.recordId)).at(-1), 'sent');
            },
          );

          await part(
            'another company: its own mailbox, and neither stops nor sends the other’s mail',
            async () => {
              assert.equal(
                await failed(
                  m.fillIn({ address: 'OFFICE@harbour.example' }, companyB),
                ),
                'mail.mailboxThere',
              );
              const mine = await m.sendIssued('Of A', clinic);
              const own = await m.connect(
                { address: 'second@harbour.example' },
                companyB,
              );
              const theirs = await m.sendIssued('Of B', clinic, companyB);
              await pool.query(
                "UPDATE platform.mailboxes SET paused='signInRefused', paused_at=now() WHERE connection_id=$1",
                [box],
              );
              try {
                const taken = server.taken.length;
                await m.pass();
                assert.deepEqual(await events(mine.recordId), []);
                assert.deepEqual(await events(theirs.recordId), [
                  'handing',
                  'sent',
                ]);
                assert.deepEqual(
                  server.taken.slice(taken).map(({ from }) => from),
                  ['second@harbour.example'],
                );
              } finally {
                await pool.query(
                  'UPDATE platform.mailboxes SET paused=NULL, paused_at=NULL WHERE connection_id=$1',
                  [box],
                );
              }
              await m.pass();
              assert.deepEqual(await events(mine.recordId), [
                'handing',
                'sent',
              ]);
              // A mailbox is named in its own company only.
              const { revision } = await m.mailbox(own);
              assert.equal(
                await failed(
                  m.as(m.manager, 'SELECT platform.mail_box_end($1,$2,$3)', [
                    COMPANY,
                    own,
                    revision,
                  ]),
                ),
                'mail.mailboxGone',
              );
            },
          );

          await part(
            'a test goes to the mailbox itself, once for a press, and is of no customer',
            async () => {
              const taken = server.taken.length;
              const press = randomUUID();
              const { revision } = await m.mailbox(box);
              const send = (person: string) =>
                failed(
                  m.as(person, 'SELECT platform.mail_box_test($1,$2,$3,$4)', [
                    COMPANY,
                    box,
                    revision,
                    press,
                  ]),
                );
              assert.equal(await send(m.manager), 'done');
              assert.equal(await send(m.manager), 'done');
              await m.pass();
              assert.deepEqual(
                server.taken.slice(taken).map(({ to }) => to),
                [[OFFICE]],
              );
              assert.equal(await send(randomUUID()), 'mail.ownerOnly');
            },
          );

          await part(
            'its person leaves: it pauses; the owner takes it over with their own passkey; ending stops what waits',
            async () => {
              const heir = randomUUID();
              await giveOwnerSeat(pool, w.scope, heir, 'Hera Heir');
              const takeOver = async (person: string) =>
                failed(
                  m.as(person, 'SELECT platform.mail_box_take_over($1,$2,$3)', [
                    COMPANY,
                    box,
                    (await m.mailbox(box)).revision,
                  ]),
                );
              assert.equal(await takeOver(heir), 'mail.personThere');
              const waits = await m.sendIssued('Person left', clinic);
              await pool.query(
                "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
                [m.manager],
              );
              const taken = server.taken.length;
              await m.pass();
              assert.equal((await m.mailbox(box)).paused, 'personLeft');
              assert.equal(server.taken.length, taken);
              assert.equal(await takeOver(m.manager), 'mail.ownerOnly');
              assert.equal(await takeOver(heir), 'done');
              const { openSigner } =
                await import('../helpers/document-email-signer.js');
              const signs = await openSigner(
                connection,
                pool,
                [w.scope[0]!, w.scope[1]!, heir],
                'connectionActivate',
              );
              try {
                await signs.sign(COMPANY, box);
              } finally {
                await signs.close();
              }
              await m.pass();
              assert.deepEqual(await events(waits.recordId), [
                'handing',
                'sent',
              ]);
              const stands = await m.mailbox(box);
              assert.equal(stands.connected_by, heir);
              assert.deepEqual(stands.events.slice(-3), [
                'paused:personLeft (worker)',
                'takenOver',
                'connected',
              ]);

              const last = await m.sendIssued('Ended first', clinic);
              await m.as(heir, 'SELECT platform.mail_box_end($1,$2,$3)', [
                COMPANY,
                box,
                stands.revision,
              ]);
              assert.deepEqual(await events(last.recordId), [
                'stopped:mailboxEnded',
              ]);
              assert.equal(
                (
                  await pool.query(
                    'SELECT 1 FROM platform.connection_secret_slots WHERE connection_id=$1 AND retired_at IS NULL',
                    [box],
                  )
                ).rowCount,
                0,
                'the key of an ended mailbox still stands',
              );
            },
          );

          await part('no log holds an address, a word or the password', () => {
            assert.ok(m.logs.length > 0);
            assert.doesNotMatch(
              [...m.logs, ...w.logs].join(''),
              /@|made-up|Hello|visit/iu,
            );
            assert.ok(MAIL_CLOCKS.wall() > 0);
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
