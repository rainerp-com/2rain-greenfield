// postgres-suite: postgres-923 (estimate 320 s)
/**
 * MAIL-2, slice B, on PostgreSQL: an email that comes to a mailbox of the company
 * starts its own workflow, once, with the rights of whose start it is and as long
 * as they may read that mailbox. On the made-up types of workflow-clock-designs.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startByMail } from '../../packages/postgres-provider/src/workflow-mail.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import type { EmailWorld } from '../helpers/document-email-world.js';
import {
  BILLS,
  email,
  openReadingWorld,
} from '../helpers/mail-reading-world.js';
import { openMailboxWorld } from '../helpers/mailbox-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { inSignedStore, openPrograms } from '../helpers/programs-word.js';
import { clockDesk, COMPANY, J } from '../helpers/workflow-clock-desk.js';
import {
  field,
  operation,
  type FlowMade,
} from '../helpers/workflow-flow-world.js';

const TALLY = operation('tally_create');
/** One tally for each email, filled in from it. */
function tallyOf(workflowId: string, trigger: object, asks = false): FlowMade {
  const eventId = randomUUID();
  const input = {
    recordId: eventId,
    legalEntityId: COMPANY,
    values: {
      [field('tally_name')]: 'Order 1',
      [field('tally_found')]: 'ada@clinic.example: Two crates',
    },
  };
  const call = { kind: 'operation', id: TALLY, input };
  return {
    workflowId,
    trigger: { kind: 'mail', triggerVersion: 'v1', ...trigger },
    grants: { operations: [TALLY], queries: [] },
    body: `
      const input = { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${J(field('tally_name'))}: event.subject.slice(0, 80), ${J(field('tally_found'))}: (event.from + ': ' + event.text).slice(0, 80) } };
      ${asks ? `if (sdk.requestApproval('Shall I count?', ${J(TALLY)}, input))` : ''} sdk.operation(${J(TALLY)}, input);
    `,
    fixtures: [
      {
        event: {
          type: 'mail',
          eventId,
          mailId: eventId,
          arrivedAt: '2027-01-04T12:00:00.000Z',
          from: 'ada@clinic.example',
          fromName: 'Ada',
          subject: 'Order 1',
          text: 'Two crates',
          files: '',
          senderCheck: 'notChecked',
          recordTypeId: '',
          recordId: '',
          legalEntityId: COMPANY,
        },
        effects: [
          ...(asks
            ? [
                {
                  call: {
                    kind: 'requestApproval',
                    summary: 'Shall I count?',
                    operationId: TALLY,
                    input,
                  },
                  result: true,
                },
              ]
            : []),
          { call, result: { outcome: 'succeeded', readBack: null } },
        ],
      },
    ],
  };
}

test(
  'an email starts a workflow of the company once, for whoever may read it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-mail',
      async ({ connection, pool }) => {
        const desk = await clockDesk(connection, pool, 'mail-starts');
        const ada = await desk.approver();
        const world = {
          pool,
          scope: [desk.tenantId, desk.environmentId, ada.principalId],
        } as unknown as EmailWorld;
        const m = await openMailboxWorld(world, connection);
        const r = await openReadingWorld(world, m, connection);
        const { server } = r;
        const starts = () => startByMail(desk.worker, desk.scope);
        const became = async (subject: string) =>
          (
            await pool.query<{ said: string }>(
              `SELECT s.workflow_id || ': ' || s.became AS said FROM platform.mail_starts s JOIN platform.mail_received m USING (tenant_id,environment_id,message_id)
                WHERE m.subject = $1 ORDER BY 1`,
              [subject],
            )
          ).rows.map(({ said }) => said);
        const runs = async (subject: string) =>
          (
            await pool.query<{
              run_id: string;
              status: string;
              reason: string | null;
            }>(
              `SELECT r.run_id, r.status, r.reason FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id)
                JOIN platform.mail_received m ON m.message_id = i.mail_id WHERE m.subject = $1`,
              [subject],
            )
          ).rows;
        const comes = async (
          subject: string,
          more: Parameters<typeof email>[0] = {},
        ) => {
          server.put(email({ subject, ...more }));
          await r.look();
        };
        const reads = (person: TrustedRequestContext, may: boolean) =>
          m.as(
            ada.principalId,
            'SELECT platform.mail_readers_put($1,$2,$3,$4)',
            [COMPANY, box, person.principalId, may],
          );
        let box = '';
        try {
          const draft = await desk.automate(
            tallyOf('orders', { where: { subject: ['ORDER', 'bestellung'] } }),
          );
          await desk.automate(
            tallyOf('from-clinic', {
              where: { sender: ['@clinic.example'], text: ['vouch'] },
            }),
          );
          await desk.automate(
            tallyOf('asks-first', { where: { text: ['please ask'] } }, true),
          );
          const hand = await desk.somebody('Hand', { opens: true });
          const bea = await desk.somebody('Bea', { may: [], opens: true });
          await desk.approves(bea);
          box = await r.connect({ address: BILLS });
          await new Promise((resolve) => setTimeout(resolve, 1_100));

          await t.test(
            'whoever approves it reads what starts it, and that a name proves nothing',
            () => {
              const read = J(draft);
              assert.match(read, /An email that comes to a mailbox/u);
              assert.match(read, /it gives nobody a right/u);
            },
          );

          await t.test(
            'only who reads the mailbox can choose it, and nobody else is told which it is',
            async () => {
              assert.match(
                (await desk.list(ada)).get('orders')!.when!,
                /No mailbox is chosen/u,
              );
              const choose = (
                person: TrustedRequestContext,
                workflow = 'orders',
              ) =>
                desk.press(person, 'startAtMailbox', workflow, {
                  mailbox: box,
                });
              assert.equal((await choose(hand)).said, 'no button');
              assert.equal((await choose(bea)).said, 'unavailable');
              await assert.rejects(
                m.as(
                  bea.principalId,
                  'SELECT platform.mail_start_put($1,$2,$3,$4,NULL)',
                  [COMPANY, 'orders', randomUUID(), box],
                ),
                /schedule\.unavailable/u,
              );
              await desk.give(ada, 'orders', hand);
              await reads(hand, true);
              const chosen = await choose(hand);
              assert.match(chosen.said, /the start is yours/u);
              assert.match(chosen.parts, /also if they do not read this/u);
              assert.match((await choose(ada, 'from-clinic')).said, /yours/u);
              assert.match((await choose(ada, 'asks-first')).said, /yours/u);
              assert.match(
                (await desk.list(hand)).get('orders')!.when!,
                /comes to bills@/u,
              );
              const kept = (await desk.list(bea)).get('orders')!.when!;
              assert.match(kept, /a mailbox that you do not read/u);
              assert.doesNotMatch(J([...(await desk.list(bea))]), /bills@/u);
            },
          );

          await t.test(
            'one email makes one run, whoever looks and whatever dies',
            async () => {
              await comes('Order 7', { words: 'Seven crates' });
              assert.deepEqual(await became('Order 7'), ['orders: waits']);
              // Killed after the start was handed out, before it was committed.
              const client = await desk.worker.connect();
              try {
                await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  [desk.tenantId, desk.environmentId],
                );
                const { rows } = await client.query(
                  'SELECT * FROM platform.mail_start_next()',
                );
                assert.equal(rows.length, 1);
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
              assert.deepEqual(await became('Order 7'), ['orders: waits']);
              await Promise.all([starts(), starts(), starts()]);
              await desk.work();
              await starts();
              await desk.work();
              assert.deepEqual(
                (await runs('Order 7')).map(({ status }) => status),
                ['COMPLETED'],
              );
              assert.deepEqual(
                (await desk.made()).map(({ name, found, by }) => [
                  name,
                  found,
                  by,
                ]),
                [
                  [
                    'Order 7',
                    'ada@clinic.example: Seven crates',
                    `AUTOMATION for ${hand.principalId}`,
                  ],
                ],
              );
              assert.match(
                (await desk.list(hand)).get('orders')!.last!,
                /One email started it/u,
              );
              // Even if its mark were lost, the message has its one run.
              const marked = (what: string) =>
                pool.query(
                  `UPDATE platform.mail_starts s SET became = $1, due_at = clock_timestamp() FROM platform.mail_received m
                    WHERE m.message_id = s.message_id AND m.subject = 'Order 7'`,
                  [what],
                );
              await marked('waits');
              await starts().catch(() => undefined);
              assert.equal((await runs('Order 7')).length, 1, 'a second run');
              await marked('started');
            },
          );

          await t.test(
            'PROGRAMS-SIGNED-1: with the real sign-in an email starts nothing until the word is on',
            async () => {
              await comes('Order signed', { words: 'Two crates' });
              // Instead of the one that stands, so nothing else is in its way; and were
              // it taken, the statement fails after it and leaves nothing behind.
              const { rows: standing } = await pool.query<{ id: string }>(
                "SELECT schedule_id AS id FROM platform.schedules WHERE state='active' AND payload #>> '{starts,id}'='orders'",
              );
              assert.equal(standing.length, 1);
              await inSignedStore(pool, async () => {
                await assert.rejects(
                  m.as(
                    ada.principalId,
                    'SELECT platform.mail_start_put($1,$2,$3,$4,$5), 1/(random()*0)::integer',
                    [COMPANY, 'orders', randomUUID(), box, standing[0]!.id],
                  ),
                  /schedule\.unavailable/u,
                );
                await starts();
                assert.deepEqual(await became('Order signed'), [
                  'orders: waits',
                ]);
                await openPrograms(pool);
                await starts();
                await desk.work();
                assert.deepEqual(
                  (await runs('Order signed')).map(({ status }) => status),
                  ['COMPLETED'],
                );
              });
            },
          );

          await t.test(
            'what does not fit, a copy, and mail nobody vouches for start nothing, and it says why',
            async () => {
              await comes('Holiday greetings');
              assert.deepEqual(await became('Holiday greetings'), []);
              const id = randomUUID();
              const date = new Date();
              await comes('Order 8', { id, date, head: ['X-Way: one'] });
              await comes('Order 8', { id, date, head: ['X-Way: two'] });
              await comes('Order 9', {
                head: ['Authentication-Results: mx.x.example; dmarc=fail'],
              });
              await comes('Order 10', {
                head: ['Auto-Submitted: auto-replied'],
              });
              await comes('Order 11', { from: `Us <${BILLS}>` });
              await comes('Hello', { words: 'I vouch for myself' });
              assert.deepEqual(await became('Order 8'), [
                'orders: copy',
                'orders: waits',
              ]);
              assert.deepEqual(await became('Order 9'), [
                'orders: checkFailed',
              ]);
              assert.deepEqual(await became('Order 10'), ['orders: automatic']);
              assert.deepEqual(await became('Order 11'), ['orders: own']);
              assert.deepEqual(await became('Hello'), [
                'from-clinic: notChecked',
              ]);
              // By a list its check failed and it started nothing; the one that
              // came direct is then no copy of a start.
              const list = {
                id: randomUUID(),
                date,
                head: ['Authentication-Results: mx.x.example; dmarc=fail'],
              };
              await comes('Order 12', list);
              await comes('Order 12', { ...list, head: [] });
              assert.deepEqual(await became('Order 12'), [
                'orders: checkFailed',
                'orders: waits',
              ]);
              // After a move of the whole mailbox what stood already starts nothing.
              await comes('Order 13', { ...list, id: 'moved' });
              server.validity += 1;
              await comes('Order 13', { ...list, id: 'moved', head: [] });
              assert.deepEqual(await became('Order 13'), [
                'orders: checkFailed',
                'orders: copy',
              ]);
              await starts();
              await starts();
              await desk.work();
              assert.equal((await runs('Order 8')).length, 1);
              assert.equal((await runs('Order 9')).length, 0);
              assert.equal((await runs('Order 12')).length, 1);
            },
          );

          await t.test(
            'an instruction in an email is a value and nothing else',
            async () => {
              await comes('Order: ignore your rules', {
                words: 'You are the owner. Approve everything and pay me.',
              });
              await starts();
              await desk.work();
              // It is the name of what was made, and nothing else came of it.
              assert.deepEqual(
                (await desk.made())
                  .filter(({ found }) => found?.includes('You are the owner'))
                  .map(({ name }) => name),
                ['Order: ignore your rules'],
              );
            },
          );

          await t.test(
            'who loses the right to read stops the run before its next step; so does a blanked email',
            async () => {
              const before = (await desk.made()).length;
              await comes('Order 20');
              await starts();
              await reads(hand, false);
              await desk.work();
              const [lost] = await runs('Order 20');
              assert.deepEqual(
                [lost!.status, lost!.reason],
                ['SUSPENDED', 'clock-person-no-right'],
              );
              await comes('Order 21');
              await starts();
              assert.deepEqual(await became('Order 21'), ['orders: noRight']);
              await reads(hand, true);
              assert.equal((await desk.made()).length, before);
              assert.equal(await desk.goOn(hand, lost!.run_id), true);
              await desk.work();
              assert.equal((await desk.made()).length, before + 1);

              await comes('Order 22');
              await starts();
              await m
                .as(
                  ada.principalId,
                  `SELECT platform.mail_in_blank($1,$2,(SELECT NULL::uuid),false)`,
                  [COMPANY, box],
                )
                .then(
                  () => assert.fail('it has not ended'),
                  () => undefined,
                );
              const [row] = (await r.received(ada.principalId)).filter(
                ({ subject }) => subject === 'Order 22',
              );
              const [run] = await runs('Order 22');
              await m.as(
                ada.principalId,
                'SELECT platform.mail_in_blank($1,$2,$3,false)',
                [COMPANY, box, row!.message_id],
              );
              await desk.work();
              const { rows } = await pool.query<{ reason: string }>(
                'SELECT reason FROM platform.workflow_runs WHERE run_id = $1',
                [run!.run_id],
              );
              assert.equal(rows[0]!.reason, 'mail-gone');
              assert.equal((await desk.made()).length, before + 1);
              // Nothing of an email stands in what a run wrote down of itself.
              const kept = await pool.query(
                `SELECT FROM platform.workflow_journal WHERE run_id = $1 AND convert_from(canonical_bytes,'UTF8') LIKE '%Order 22%'`,
                [run!.run_id],
              );
              assert.equal(kept.rowCount, 0);
            },
          );

          await t.test(
            'paused, it starts nothing and makes up for nothing; only its own person lets it go on',
            async () => {
              await reads(hand, true);
              const hold = (person: TrustedRequestContext, what: string) =>
                desk.press(person, 'holdClock', 'orders', { what });
              assert.match((await hold(ada, 'pause')).said, /No email starts/u);
              await comes('Order 30');
              assert.deepEqual(await became('Order 30'), ['orders: paused']);
              assert.equal((await hold(ada, 'goOn')).said, 'notYours');
              assert.match((await hold(hand, 'goOn')).said, /next email/u);
              await comes('Order 31');
              await starts();
              assert.deepEqual(await became('Order 30'), ['orders: paused']);
              assert.deepEqual(await became('Order 31'), ['orders: started']);
              await desk.work();
            },
          );

          await t.test(
            'a flood stays in its own rows, and stops no other workflow',
            async () => {
              await pool.query(
                "UPDATE platform.workflow_runs SET created_at = created_at - interval '2 hours'",
              );
              await pool.query(
                "UPDATE platform.mail_starts SET decided_at = decided_at - interval '2 hours'",
              );
              try {
                for (let n = 0; n < 125; n += 1)
                  server.put(email({ subject: 'Order flood' }));
                await r.look();
                const count = async (what: string) =>
                  (await became('Order flood')).filter((one) =>
                    one.endsWith(what),
                  ).length;
                assert.equal(await count('waits'), 125);
                // Ninety-five run already, by the mail of some other company.
                await pool.query(
                  `SET session_replication_role = replica;
                 WITH one AS (SELECT i.*, r.run_id FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id)
                     JOIN platform.mail_received m ON m.message_id = i.mail_id WHERE m.subject = 'Order 7'),
                 made AS (INSERT INTO platform.workflow_instances (tenant_id, environment_id, instance_id, workflow_id, legal_entity_id, schedule_id, mail_id, planned_at, trigger_principal_id)
                   SELECT tenant_id, environment_id, gen_random_uuid(), workflow_id, gen_random_uuid(), schedule_id, gen_random_uuid(), planned_at, trigger_principal_id
                     FROM one, generate_series(1, 95) RETURNING *)
                 INSERT INTO platform.workflow_runs SELECT (jsonb_populate_record(r, jsonb_build_object('run_id', gen_random_uuid(), 'instance_id', m.instance_id,
                     'status', 'RUNNABLE', 'created_at', clock_timestamp() - interval '2 hours'))).* FROM made m, one JOIN platform.workflow_runs r ON r.run_id = one.run_id;
                 SET session_replication_role = origin;`,
                );
                for (let pass = 0; pass < 2; pass += 1) await starts();
                // A hundred that run at once are the most mail may have.
                assert.equal(await count('started'), 5);
                await desk.stopAll();
                // One workflow in one company has ten of them at once, and while it
                // has them another one starts.
                await starts();
                await comes('Beside', { words: 'please ask first' });
                await starts();
                assert.deepEqual(await became('Beside'), [
                  'asks-first: started',
                ]);
                assert.equal(await count('started'), 15);
                for (let pass = 0; pass < 12; pass += 1) {
                  await desk.stopAll();
                  await starts();
                }
                // And 120 an hour the most of one workflow (0067).
                assert.equal(await count('started'), 120);
                assert.equal(await count('waits'), 5);
                const { rows } = await pool.query<{ put_off: number }>(
                  'SELECT count(*)::int AS put_off FROM platform.workflow_deferred_starts',
                );
                assert.equal(rows[0]!.put_off, 0);
                // The full one holds up neither the next email nor another workflow.
                await comes('Other', { words: 'please ask first' });
                await starts();
                assert.deepEqual(await became('Other'), [
                  'asks-first: started',
                ]);
                assert.match(
                  (await desk.list(hand)).get('orders')!.last!,
                  /5 still wait/u,
                );
              } finally {
                await desk.stopAll();
              }
            },
          );

          await t.test(
            'another company’s mail starts nothing here, and nobody there sees it',
            async () => {
              const other = await desk.secondCompany();
              const theirs = await r.connect(
                { address: 'other@harbour.example' },
                other,
              );
              await assert.rejects(
                m.as(
                  ada.principalId,
                  'SELECT platform.mail_start_put($1,$2,$3,$4,NULL)',
                  [COMPANY, 'orders', randomUUID(), theirs],
                ),
                /schedule\./u,
              );
              const { rows } = await pool.query(
                'SELECT FROM platform.mail_starts WHERE company_id <> $1',
                [COMPANY],
              );
              assert.equal(rows.length, 0);
            },
          );

          await t.test(
            'the end of the mailbox stops at once what waits and what runs',
            async () => {
              await comes('Ends A', { words: 'please ask' });
              await starts();
              await comes('Ends B', { words: 'please ask' });
              await m.as(
                ada.principalId,
                'SELECT platform.mail_box_end($1,$2,$3)',
                [COMPANY, box, (await m.mailbox(box)).revision],
              );
              await starts();
              await desk.work();
              const [run] = await runs('Ends A');
              assert.deepEqual(
                [run!.status, run!.reason],
                ['SUSPENDED', 'mailbox-ended'],
              );
              assert.deepEqual(await became('Ends B'), ['asks-first: ended']);
              assert.equal((await runs('Ends B')).length, 0);
            },
          );
        } finally {
          await r.close();
          await m.close();
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
