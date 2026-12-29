// postgres-suite: postgres-794 (estimate 80 s)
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
        const work = m.worker({ keyring, outlook: outlook.app });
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
              const again = await w.runtime.entry.run(MANAGER, (view) =>
                back(view, first.query),
              );
              assert.equal(again.ok, false, 'a sign-in worked twice');
              await work.poll();
              assert.deepEqual(await outcomes(), [null, 'noAddress']);
              const forged = await signIn('connectOutlook', {
                aud: 'another-app',
              });
              assert.equal(forged.told.ok, true);
              await work.poll();
              assert.deepEqual((await outcomes()).at(-1), 'refused');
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
              assert.equal((await signIn('connectOutlook')).told.ok, true);
              await work.poll();
              const [made, ...more] = await boxes();
              assert.deepEqual(more, []);
              assert.equal(made!.address, 'office@harbour.example');
              assert.match(made!.account, /:person-of-the-office$/u);
              assert.equal(made!.status, 'draft');
              box = made!.id;
              const terms = await m.signer.review(COMPANY, box);
              assert.equal(terms.address, 'office@harbour.example');
              await m.signer.sign(COMPANY, box);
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
              await signIn('signInMailbox', { sub: 'somebody-else' }, box);
              await work.poll();
              assert.equal((await outcomes()).at(-1), 'otherAccount');
              assert.equal(
                (await boxes())[0]!.paused,
                'signInRefused',
                'another account took the place of the mailbox',
              );
              await signIn('signInMailbox', {}, box);
              await work.poll();
              assert.equal((await boxes())[0]!.paused, null);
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
