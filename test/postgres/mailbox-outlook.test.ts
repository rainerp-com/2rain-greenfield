// postgres-suite: postgres-690 (estimate 115 s)
/**
 * MAIL-1, slice 2, on PostgreSQL: a mailbox at Microsoft is connected from its
 * list, sends a paper of a made-up type, is signed in to again and ended.
 * Microsoft is recorded answers; nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import {
  mailboxEngines,
  mailKeyring,
  outlookReturn,
} from '../../packages/postgres-provider/src/mailbox-acts.js';
import { OUTLOOK } from '../../packages/postgres-provider/src/mail-outlook.js';
import type {
  StepAnswers,
  StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY } from '../agent/agent-world.js';
import { openEmailWorld } from '../helpers/document-email-world.js';
import { mailedApplication } from '../helpers/mailbox-lists.js';
import { giveOwnerSeat, openMailboxWorld } from '../helpers/mailbox-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  claimsOf,
  OUTLOOK_APP,
  SECRETS,
  standInOutlook,
} from '../helpers/stand-in-outlook.js';

const CLINIC = 'accounts@clinic.example';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };

test(
  'MAIL-1: a company’s papers leave through its mailbox at Outlook, once for each yes',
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
      'mailbox-outlook',
      async ({ connection, pool }) => {
        const application = mailedApplication();
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'mailbox-outlook',
          application,
        });
        const m = await openMailboxWorld(w, connection);
        const keyring = await mailKeyring();
        const outlook = standInOutlook();
        const { state } = outlook;
        // One worker, as the process is: it keeps its short keys to itself.
        let work = m.worker({ keyring, outlook: outlook.app });
        const engines = new Map(
          mailboxEngines({
            pool: m.runtimePool,
            queryGateway: w.runtime.queryGateway,
            outlook: OUTLOOK_APP,
          }).map((one) => [one.kind, one]),
        );
        const back = outlookReturn({ pool: m.runtimePool });
        /** The act's review and its yes, as the button's gateway runs them. */
        const act = (
          kind: StepEngineKind,
          answers: StepAnswers = {},
          rowId: string | null = null,
        ) =>
          w.runtime.entry.run(MANAGER, async (view) => {
            const thing: StepThing = {
              entityId: null,
              company: COMPANY,
              recordId: null,
              rowId,
            };
            const read = await engines
              .get(kind)!
              .read(view, thing, answers, { filled: true, search: {} });
            if (read.kind !== 'review') return read;
            return read.run({
              requestKey: '00000000-0000-4000-8000-000000000001',
              proof: null,
              stillAgreed: () => true,
              carry: null,
            });
          });
        /** What the page of the way back says later, by the state alone. */
        const look = (query: URLSearchParams, person = MANAGER) =>
          w.runtime.entry.run(person, (view) =>
            back(view, new URLSearchParams({ state: query.get('state')! })),
          );
        /** To Microsoft, and back with a code. */
        const signIn = async (
          kind: StepEngineKind,
          claims: Record<string, unknown> = {},
          rowId: string | null = null,
          person = MANAGER,
        ) => {
          const begun = await act(
            kind,
            { dayLimit: '100', name: 'Desk' },
            rowId,
          );
          assert.ok(begun.kind === 'done' && begun.away, JSON.stringify(begun));
          const asked = new URL(begun.away.href).searchParams;
          state.claims = claimsOf(asked.get('nonce')!, claims);
          const query = new URLSearchParams({
            code: 'made up code',
            state: asked.get('state')!,
          });
          return {
            query,
            told: await w.runtime.entry.run(person, (view) =>
              back(view, query),
            ),
          };
        };
        const outcomes = async () =>
          (
            await pool.query<{ outcome: string | null }>(
              'SELECT outcome FROM platform.mail_sign_ins ORDER BY begun_at',
            )
          ).rows.map(({ outcome }) => outcome);
        const boxes = async () =>
          (
            await pool.query<{
              id: string;
              address: string;
              account: string;
              status: string;
              paused: string | null;
            }>(
              `SELECT b.connection_id::text AS id, b.address, c.account_ref AS account, c.status, b.paused
                 FROM platform.mailboxes b JOIN platform.connections c USING (connection_id) WHERE b.ended_at IS NULL`,
            )
          ).rows;
        const events = async (recordId: string) =>
          (await w.outbox(recordId))[0]!.events;
        try {
          const clinic = await w.account('Harbour Clinic', CLINIC);

          await t.test(
            'as the product stands, without an app at Microsoft, Outlook is closed',
            async () => {
              const [closed] = await w.runtime.entry.run(MANAGER, (view) =>
                Promise.all(
                  mailboxEngines({
                    pool: m.runtimePool,
                    queryGateway: w.runtime.queryGateway,
                  })
                    .filter(({ kind }) => kind === 'connectOutlook')
                    .map((one) =>
                      one.read(
                        view,
                        {
                          entityId: null,
                          company: COMPANY,
                          recordId: null,
                          rowId: null,
                        },
                        { dayLimit: '100' },
                        { filled: true, search: {} },
                      ),
                    ),
                ),
              );
              assert.ok(closed?.kind === 'refused');
              assert.match(closed.sentence!, /not registered at Microsoft/u);
              const page = await fetch(`${w.app.baseUrl}/steps/back?code=x`);
              assert.notEqual(page.status, 200);
            },
          );

          await t.test(
            'the way back is of one person, once; another person and a second time get nothing',
            async () => {
              const stranger = await signIn('connectOutlook', {}, null, BUYER);
              assert.equal(
                stranger.told.ok,
                false,
                'another person ended the sign-in',
              );
              // Not even another owner, who has the whole address of the way back.
              const heir = randomUUID();
              await giveOwnerSeat(pool, w.scope, heir, 'Hera Heir');
              const { rows: open } = await pool.query<{ id: string }>(
                'SELECT sign_in_id::text AS id FROM platform.mail_sign_ins',
              );
              const taken = await m.as<{ used: boolean }>(
                heir,
                'SELECT platform.mail_sign_in_use($1,$2,$3,$4) AS used',
                [
                  COMPANY,
                  open[0]!.id,
                  createHash('sha256')
                    .update(stranger.query.get('state')!)
                    .digest(),
                  '{}',
                ],
              );
              assert.equal(
                taken[0]!.used,
                false,
                'another owner ended the sign-in',
              );
              const first = await signIn('connectOutlook', {
                email: undefined,
              });
              assert.equal(first.told.ok, true);
              assert.equal(
                (await look(first.query)).lookAgain,
                `?${new URLSearchParams({ state: first.query.get('state')! }).toString()}`,
              );
              const again = await w.runtime.entry.run(MANAGER, (view) =>
                back(view, first.query),
              );
              assert.equal(again.ok, false, 'a sign-in worked twice');
              await work.poll();
              assert.deepEqual(await outcomes(), [null, 'noAddress']);
              const nobody = await look(first.query);
              assert.deepEqual(
                [nobody.ok, nobody.lookAgain],
                [false, undefined],
              );
              assert.match(nobody.says, /names no email address/u);
              assert.match(
                (await look(first.query, BUYER)).says,
                /This sign-in is not yours/u,
                'another person was told of a sign-in',
              );
              // Began, and never came back.
              assert.match(
                (await look(stranger.query)).says,
                /not come back from Microsoft yet/u,
              );
              const forged = await signIn('connectOutlook', {
                aud: 'another-app',
              });
              assert.equal(forged.told.ok, true);
              await work.poll();
              assert.deepEqual((await outcomes()).at(-1), 'refused');
              assert.match(
                (await look(forged.query)).says,
                /answer could not be used.* Begin again/u,
              );
              assert.deepEqual(await boxes(), []);
              // Too late.
              const begun = await act('connectOutlook', { dayLimit: '100' });
              assert.ok(begun.kind === 'done');
              await pool.query(
                "UPDATE platform.mail_sign_ins SET begun_at = begun_at - interval '11 minutes' WHERE returned_at IS NULL",
              );
              const late = await w.runtime.entry.run(MANAGER, (view) =>
                back(
                  view,
                  new URLSearchParams({
                    code: 'made up code',
                    state: new URL(begun.away!.href).searchParams.get('state')!,
                  }),
                ),
              );
              assert.equal(late.ok, false);
              await pool.query(
                "UPDATE platform.mail_sign_ins SET begun_at = begun_at - interval '11 minutes' WHERE returned_at IS NULL",
              );
              assert.match(
                (await look(stranger.query)).says,
                /not finished in time/u,
              );
            },
          );

          await t.test(
            'with an app at Microsoft the one way back stands, says it on the page of an act, and takes a sign-in once',
            async () => {
              const open = await startComposedApplication({
                compiledApplication: application,
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'mailbox-outlook',
                port: 0,
                outlookApp: OUTLOOK_APP,
              });
              try {
                const begun = await act('connectOutlook', { dayLimit: '100' });
                assert.ok(begun.kind === 'done');
                const query = new URLSearchParams({
                  code: 'made up code',
                  state: new URL(begun.away!.href).searchParams.get('state')!,
                });
                const visit = async (person: typeof MANAGER) => {
                  const page = await fetch(
                    `${open.baseUrl}/steps/back?${query.toString()}`,
                    person,
                  );
                  const html = await page.text();
                  assert.ok(!html.includes('made up code'));
                  assert.match(html, /<h1>Connect Outlook<\/h1>/u);
                  assert.equal(
                    page.headers.get('referrer-policy'),
                    'no-referrer',
                  );
                  return [page.status, html] as const;
                };
                const [denied, why] = await visit(BUYER);
                assert.equal(denied, 403);
                assert.match(why, /This sign-in is not yours/u);
                const [taken, says] = await visit(MANAGER);
                assert.equal(taken, 200, says);
                assert.match(says, /You are signed in at Microsoft/u);
                // The page asks again by itself, and its address has no code.
                const next =
                  /http-equiv="refresh" content="5;url=([^"]+)"/u.exec(
                    says,
                  )![1]!;
                assert.equal(
                  next,
                  `?${new URLSearchParams({ state: query.get('state')! }).toString()}`,
                );
                const waits = await (
                  await fetch(`${open.baseUrl}/steps/back${next}`, MANAGER)
                ).text();
                assert.match(waits, /You are signed in at Microsoft/u);
                // From another site a browser brings no strict cookie: only a
                // demo that has this way back gives a looser one.
                for (const [base, site] of [
                  [open.baseUrl, 'Lax'],
                  [w.app.baseUrl, 'Strict'],
                ] as const) {
                  const switched = await fetch(base, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: {
                      origin: base,
                      'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({ localDemoActAs: 'manager' }),
                  });
                  assert.equal(
                    switched.headers.get('set-cookie'),
                    `northstar-demo-actor=manager; Path=/; HttpOnly; SameSite=${site}`,
                  );
                }
                assert.equal((await visit(MANAGER))[0], 403);
              } finally {
                await open.close();
              }
              // Its code is of no use to the next part: this one names no address.
              state.claims = {};
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'refused');
            },
          );

          let box = '';
          await t.test(
            'the mailbox Microsoft named waits for the passkey and then sends, with one key for several emails',
            async () => {
              // Our own key at Microsoft ran out: told as that, and in the log.
              state.scenario = 'app-key-ended';
              const ours = await signIn('connectOutlook');
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'appRefused');
              assert.match(
                (await look(ours.query)).says,
                /this app’s own key.*nothing you did/u,
              );
              assert.match(
                m.logs.join(''),
                /^MAIL_APP_KEY_REFUSED provider=microsoft code=7000222 /mu,
              );
              state.scenario = 'connect';
              // Begun before the other one stood; it comes back after that.
              const second = await act('connectOutlook', { dayLimit: '100' });
              assert.ok(second.kind === 'done');
              const good = await signIn('connectOutlook');
              assert.equal(good.told.ok, true);
              await work.poll();
              const stands = await look(good.query);
              assert.equal(stands.ok, true);
              assert.match(
                stands.says,
                /stands in your list.*passkey.*Send a test/u,
              );
              const [made, ...more] = await boxes();
              assert.deepEqual(more, []);
              assert.equal(made!.address, 'office@harbour.example');
              assert.match(made!.account, /:person-of-the-office$/u);
              assert.equal(made!.status, 'draft');
              box = made!.id;
              const terms = await m.signer.review(COMPANY, box);
              assert.equal(terms.address, 'office@harbour.example');
              await m.signer.sign(COMPANY, box);
              const asked = new URL(second.away!.href).searchParams;
              state.claims = claimsOf(asked.get('nonce')!, {
                sub: 'someone-new',
              });
              const twice = new URLSearchParams({
                code: 'made up code',
                state: asked.get('state')!,
              });
              await w.runtime.entry.run(MANAGER, (view) => back(view, twice));
              await work.poll();
              assert.equal((await outcomes()).includes('taken'), true);
              assert.match(
                (await look(twice)).says,
                /used by another mailbox/u,
              );
              assert.equal((await boxes())[0]!.id, box);

              // No paper before the owner saw from where a test came.
              const early = await w.issuedNote(clinic, 'Early');
              const page = w.path('fee_note', early);
              const no = await w.send(page);
              assert.equal(
                no.sent,
                false,
                'a paper went before a test was seen',
              );
              assert.match(no.html, /which sender stands on its emails/u);
              assert.deepEqual(await w.outbox(early), []);
              const see = (sender: string) => act('seeSender', { sender }, box);
              const before = await see('office@harbour.example');
              assert.ok(before.kind === 'refused');
              assert.match(before.sentence!, /No test went/u);
              assert.equal((await act('testMailbox', {}, box)).kind, 'done');
              await work.poll();
              assert.match(state.taken.at(-1)!, /To: office@harbour\.example/u);
              const other = await see('office@another.example');
              assert.ok(other.kind === 'refused');
              assert.match(other.sentence!, /not the address of this mailbox/u);
              // Not by the page alone.
              const { rows: at } = await pool.query<{ revision: string }>(
                'SELECT revision::text FROM platform.mailboxes WHERE connection_id=$1',
                [box],
              );
              await assert.rejects(
                m.as(m.manager, 'SELECT platform.mail_box_words($1,$2,$3,$4)', [
                  COMPANY,
                  box,
                  at[0]!.revision,
                  { senderSeen: 'office@another.example' },
                ]),
                /mail\.senderOther/u,
              );
              assert.equal((await see('Office@harbour.example')).kind, 'done');
              assert.equal(
                (await see('office@harbour.example')).kind,
                'nothing',
              );
              state.taken.length = 0;
              state.signedWith.length = 0;
              // The next worker has no short key yet.
              work = m.worker({ keyring, outlook: outlook.app });
              state.calls.length = 0;
              const one = await m.sendIssued('One', clinic);
              const two = await m.sendIssued('Two', clinic);
              await work.poll();
              assert.deepEqual(await events(one.recordId), ['handing', 'sent']);
              assert.deepEqual(await events(two.recordId), ['handing', 'sent']);
              assert.equal(state.taken.length, 2);
              assert.match(
                state.taken[0]!,
                /From: "Desk" <office@harbour\.example>\r\nTo: accounts@clinic\.example/u,
              );
              assert.deepEqual(state.calls, ['token', 'send', 'send']);
              assert.deepEqual(state.signedWith, [
                SECRETS.access,
                SECRETS.access,
              ]);
              assert.equal((await w.sends(one.recordId)).length, 1);
            },
          );

          await t.test(
            'a paper that does not fit into one call is refused at the yes',
            async () => {
              const small = await m.sendIssued('Large', clinic);
              const client = await pool.connect();
              const refusal = async (bytes: number) => {
                await client.query('BEGIN');
                try {
                  // Its file, as large as that, in place of the one it has.
                  await client.query(
                    'SET LOCAL session_replication_role = replica',
                  );
                  const file = Buffer.alloc(bytes, 1);
                  const digest = createHash('sha256')
                    .update(file)
                    .digest('hex');
                  await client.query(
                    `INSERT INTO platform.document_blobs (tenant_id,environment_id,owner_scope,digest,content_type,bytes)
                     VALUES ($1,$2,$3,$4,'application/pdf',$5)`,
                    [w.scope[0], w.scope[1], COMPANY, digest, file],
                  );
                  await client.query(
                    'UPDATE platform.document_emails SET digest=$2 WHERE message_id=$1',
                    [small.messageId, digest],
                  );
                  await client.query(
                    'DELETE FROM platform.document_email_mailboxes WHERE message_id=$1',
                    [small.messageId],
                  );
                  return await client
                    .query(
                      'SELECT north_star_internal.document_email_from(b,$2) FROM platform.mailboxes b WHERE connection_id=$1',
                      [box, small.messageId],
                    )
                    .then(
                      () => 'taken',
                      (error: Error) => error.message,
                    );
                } finally {
                  await client.query('ROLLBACK');
                }
              };
              try {
                assert.equal(
                  await refusal(2_000_000),
                  'openItem.emailFileTooLarge',
                );
                assert.equal(await refusal(1_999_999), 'taken');
              } finally {
                client.release();
              }
              // What is let through does fit: the file twice in base64, in lines.
              assert.ok(
                Math.ceil((((1_999_999 * 4) / 3) * 78) / 76 + 20_000) *
                  (4 / 3) <
                  OUTLOOK.operations.send!.maxRequestBytes,
              );
              await work.poll();
              assert.equal((await events(small.recordId)).at(-1), 'sent');
            },
          );

          await t.test(
            'no key stands in clear in the database or a log',
            async () => {
              const { rows } = await pool.query<{ found: boolean }>(
                `SELECT EXISTS (SELECT FROM platform.mail_sign_ins s WHERE s::text LIKE '%made up%') OR
                        EXISTS (SELECT FROM platform.connection_secret_slots s WHERE encode(s.ciphertext,'escape') LIKE '%made up%') OR
                        EXISTS (SELECT FROM platform.mail_sign_ins s WHERE s.ended_at IS NOT NULL AND (s.code IS NOT NULL OR s.verifier IS NOT NULL)) AS found`,
              );
              assert.equal(rows[0]!.found, false);
              assert.doesNotMatch(m.logs.join(''), /made up|@/u);
            },
          );

          await t.test(
            'too many: it waits as long as Microsoft says; no answer: unknown, and it stays one',
            async () => {
              state.turns.push({
                status: 429,
                headers: { 'retry-after': '1800' },
              });
              const busy = await m.sendIssued('Busy', clinic);
              await work.poll();
              await m.later('5 minutes', busy.messageId);
              const taken = state.taken.length;
              await work.poll();
              assert.equal(
                state.taken.length,
                taken,
                'it went before Microsoft let it',
              );
              await m.later('26 minutes', busy.messageId);
              await work.poll();
              assert.equal((await events(busy.recordId)).at(-1), 'sent');

              state.turns.push({ silent: true, took: true });
              const lost = await m.sendIssued('Lost', clinic);
              await work.poll();
              const had = state.taken.length;
              for (const time of ['7 minutes', '3 hours']) {
                await m.later(time, lost.messageId);
                await work.poll();
              }
              assert.equal(
                state.taken.length,
                had,
                'an unknown email went a second time',
              );
              assert.equal(
                (await events(lost.recordId)).at(-1),
                'unknown:interrupted',
              );
            },
          );

          await t.test(
            'the sign-in ends: it pauses; only the same account takes it up again',
            async () => {
              state.turns.push({ status: 401 });
              state.scenario = 'ended';
              const waits = await m.sendIssued('Waits', clinic);
              await work.poll();
              assert.equal((await boxes())[0]!.paused, 'signInRefused');
              state.scenario = 'connect';
              const another = await signIn(
                'signInMailbox',
                { sub: 'somebody-else' },
                box,
              );
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'otherAccount');
              assert.match(
                (await look(another.query)).says,
                /another account than the one/u,
              );
              assert.equal(
                (await boxes())[0]!.paused,
                'signInRefused',
                'another account took the place of the mailbox',
              );
              const same = await signIn('signInMailbox', {}, box);
              await work.poll();
              const goesOn = await look(same.query);
              assert.equal(goesOn.ok, true);
              assert.match(goesOn.says, /accepts the sign-in again/u);
              assert.equal((await boxes())[0]!.paused, null);
              await m.later('2 minutes', waits.messageId);
              await work.poll();
              assert.equal((await events(waits.recordId)).at(-1), 'sent');
            },
          );

          await t.test(
            'our own key at Microsoft runs out: said as that, no mailbox is paused, and it goes on by itself once renewed',
            async () => {
              state.turns.push({ status: 401 });
              state.scenario = 'app-key-ended';
              m.logs.length = 0;
              const waits = await m.sendIssued('Ours', clinic);
              await work.poll();
              assert.equal(
                (await events(waits.recordId)).at(-1),
                'later:appRefused',
              );
              assert.equal((await boxes())[0]!.paused, null);
              assert.equal(
                m.logs.join(''),
                'MAIL_APP_KEY_REFUSED provider=microsoft code=7000222 renew the key of this app at Microsoft\n',
              );
              assert.match(
                (await m.told(waits.at))!,
                /this app’s own key.*needs nothing from you/u,
              );
              state.scenario = 'connect';
              await m.later('2 minutes', waits.messageId);
              await work.poll();
              assert.equal((await events(waits.recordId)).at(-1), 'sent');
            },
          );

          await t.test(
            'who lost the owner’s seat meanwhile connects nothing, and the key goes with the mailbox',
            async () => {
              const { rows } = await pool.query<{ revision: string }>(
                'SELECT revision::text FROM platform.mailboxes WHERE connection_id=$1',
                [box],
              );
              await m.as(m.manager, 'SELECT platform.mail_box_end($1,$2,$3)', [
                COMPANY,
                box,
                rows[0]!.revision,
              ]);
              const { rowCount } = await pool.query(
                'SELECT 1 FROM platform.connection_secret_slots WHERE connection_id=$1 AND retired_at IS NULL',
                [box],
              );
              assert.equal(rowCount, 0);
              const down = await signIn('connectOutlook');
              // Microsoft is not there: no recorded answer fits.
              state.scenario = 'renew';
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'notReached');
              assert.match(
                (await look(down.query)).says,
                /could not be reached/u,
              );
              state.scenario = 'connect';
              await signIn('connectOutlook');
              await pool.query(
                "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
                [m.manager],
              );
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'refused');
              assert.deepEqual(await boxes(), []);
            },
          );
        } finally {
          await m.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
