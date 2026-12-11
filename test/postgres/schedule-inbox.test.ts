// postgres-suite: postgres-64 (estimate 8 s)
/**
 * SCHED-4a (docs/design-notes/SCHEDULER-SHARED.md §3, D10; design read
 * amendments 4 and 21; migration 0141): the scheduler's channel on the one
 * personal inbox. A scheduled result or a draft waiting for a person lands as
 * one entry per (schedule, occurrence, recipient); a person sees only their
 * own entries, only while the subject's owner says they may read it, only in a
 * company they are an active member of. Discussion entries are unchanged.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  deliverScheduledInboxEntry,
  PostgresPersonalInbox,
  SCHEDULE_INBOX_CHANNEL,
  type ScheduledInboxDelivery,
} from '../../packages/postgres-provider/src/personal-inbox.js';
import { withWorkflowTransaction } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('schedule channel on the personal inbox', async (t) => {
  await withEphemeralPostgres(
    'schedule-inbox',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
      });
      const worker = new pg.Pool({
        ...connection,
        user: 'north_star_workflow_worker',
      });
      const tId = randomUUID(),
        env = randomUUID(),
        west = randomUUID(),
        east = randomUUID(),
        role = randomUUID();
      const maria = randomUUID(),
        sam = randomUUID();
      const schedule = randomUUID(),
        report = randomUUID(),
        draft = randomUUID();
      const scope = { tenant_id: tId, environment_id: env };
      const inbox = new PostgresPersonalInbox(runtime);
      const person = (principalId: string) =>
        new AuthenticatedRequestEntryAdapter(async () => ({
          tenantId: tId,
          environmentId: env,
          principalId,
        })).enter({});
      const deliver = (d: Partial<ScheduledInboxDelivery> = {}) =>
        withWorkflowTransaction(worker, scope, (client) =>
          deliverScheduledInboxEntry(client, {
            companyId: west,
            scheduleId: schedule,
            occurrenceKey: '2027-01-04',
            subject: { kind: 'delivery', id: report },
            template: 'report.ready',
            recipientId: maria,
            ...d,
          }),
        );
      const count = async () =>
        (
          await admin.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM platform.personal_inbox WHERE channel='schedule/v1' AND recipient_id=$1",
            [maria],
          )
        ).rows[0]!.n;
      const see = (who: string, kind: string, subject: string) =>
        admin.query(
          'UPDATE public.fixture_schedule_subjects SET visible_to=$1::uuid[] WHERE kind=$2 AND subject_id=$3',
          [who ? [who] : [], kind, subject],
        );
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        await admin.query(
          "INSERT INTO platform.tenants(id,slug) VALUES($1,'sched-inbox')",
          [tId],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'demo')",
          [tId, env],
        );
        await admin.query(
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'office')",
          [tId, env, role],
        );
        for (const staff of [maria, sam]) {
          await admin.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
          VALUES ($1,$2,$3::uuid,sha256(convert_to($3::uuid::text,'UTF8')),'Staff','local','active')`,
            [tId, env, staff],
          );
          await admin.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id)
          VALUES($1,$2,$3,$4,gen_random_uuid(),$5)`,
            [tId, env, role, staff, west],
          );
        }
        const mariaReq = await person(maria),
          samReq = await person(sam);

        await t.test(
          'an uninstalled subject reader withholds and writes nothing',
          async () => {
            assert.equal(
              await deliver(),
              'withheld',
              'an absent subject reader delivered',
            );
            assert.equal(await count(), 0);
          },
        );
        await admin.query(
          await readFile('test/fixtures/schedule-inbox-subjects.sql', 'utf8'),
        );
        await admin.query(
          `INSERT INTO public.fixture_schedule_subjects(tenant_id,environment_id,company_id,kind,subject_id,visible_to)
        VALUES ($1,$2,$3,'delivery',$4,ARRAY[$6::uuid]),($1,$2,$3,'record',$5,ARRAY[$6::uuid,$7::uuid])`,
          [tId, env, west, report, draft, maria, sam],
        );

        await t.test(
          'a recipient who may not see the subject gets no entry and the outcome says withheld',
          async () => {
            assert.equal(
              await deliver({ recipientId: sam }),
              'withheld',
              'a recipient without the subject was delivered',
            );
            assert.equal(await count(), 0, 'withheld recipient got an entry');
          },
        );

        await t.test(
          'one entry per occurrence and recipient; a replay is the same entry, a different subject is refused',
          async () => {
            assert.equal(await deliver(), 'delivered');
            assert.equal(await deliver(), 'delivered');
            assert.equal(await count(), 1);
            await assert.rejects(
              deliver({ subject: { kind: 'record', id: draft } }),
              /inbox.occurrenceConflict/,
              'a second subject for one occurrence was accepted',
            );
            assert.equal(await count(), 1);
            const [entry] = await inbox.scheduled(mariaReq, west);
            assert.deepEqual(entry, {
              id: entry!.id,
              preview: 'Your scheduled report is ready.',
              unread: true,
              link: {
                channel: SCHEDULE_INBOX_CHANNEL,
                tenantId: tId,
                environmentId: env,
                companyId: west,
                scheduleId: schedule,
                occurrenceKey: '2027-01-04',
                subject: { kind: 'delivery', id: report },
              },
            });
            assert.equal(await inbox.scheduledUnread(mariaReq, west), '1');
            assert.equal(
              await inbox.markScheduled(mariaReq, west, entry!.id, 'read'),
              true,
            );
            assert.equal(await inbox.scheduledUnread(mariaReq, west), '0');
            assert.equal(
              (await inbox.scheduledEntry(mariaReq, west, entry!.id))?.unread,
              false,
            );
          },
        );

        await t.test(
          'only the recipient sees an entry, by page, copied ID, count or receipt',
          async () => {
            assert.equal(
              await deliver({
                occurrenceKey: '2027-01-05',
                subject: { kind: 'record', id: draft },
                template: 'draft.waiting',
              }),
              'delivered',
            );
            const [entry] = await inbox.scheduled(mariaReq, west);
            assert.equal(
              entry?.preview,
              'A scheduled draft is waiting for you.',
            );
            // Sam may read the draft itself, but the entry is Maria's.
            assert.deepEqual(
              await inbox.scheduled(samReq, west),
              [],
              "another person's entry was listed",
            );
            assert.equal(
              await inbox.scheduledEntry(samReq, west, entry!.id),
              null,
            );
            assert.equal(await inbox.scheduledUnread(samReq, west), '0');
            assert.equal(
              await inbox.markScheduled(samReq, west, entry!.id, 'archive'),
              false,
            );
            assert.deepEqual(await inbox.scheduled(mariaReq, east), []);
            assert.equal(
              await inbox.scheduledEntry(mariaReq, east, entry!.id),
              null,
            );
          },
        );

        await t.test(
          'losing the subject or the company membership hides the entry at once',
          async () => {
            await see('', 'record', draft);
            assert.deepEqual(
              (await inbox.scheduled(mariaReq, west)).map(
                (e) => e.link.subject.kind,
              ),
              ['delivery'],
              'an entry whose subject is no longer readable was shown',
            );
            await see(maria, 'record', draft);
            await admin.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE principal_id=$1',
              [maria],
            );
            assert.deepEqual(
              await inbox.scheduled(mariaReq, west),
              [],
              'a revoked member still saw scheduled entries',
            );
            assert.equal(await inbox.scheduledUnread(mariaReq, west), '0');
            assert.equal(
              await deliver({ occurrenceKey: '2027-01-06' }),
              'withheld',
              'a revoked member was delivered an entry',
            );
            await admin.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1',
              [maria],
            );
            assert.equal((await inbox.scheduled(mariaReq, west)).length, 2);
            const [first] = await inbox.scheduled(mariaReq, west);
            assert.equal(
              await inbox.markScheduled(mariaReq, west, first!.id, 'archive'),
              true,
            );
            assert.equal((await inbox.scheduled(mariaReq, west)).length, 1);
          },
        );

        await t.test(
          'fan-out per occurrence is bounded at 25 recipients',
          async () => {
            const people = Array.from({ length: 26 }, () => randomUUID());
            for (const p of people) {
              await admin.query(
                `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
              VALUES ($1,$2,$3::uuid,sha256(convert_to($3::uuid::text,'UTF8')),'Staff','local','active')`,
                [tId, env, p],
              );
              await admin.query(
                `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id)
              VALUES($1,$2,$3,$4,gen_random_uuid(),$5)`,
                [tId, env, role, p, west],
              );
            }
            await see('', 'delivery', report);
            await admin.query(
              'UPDATE public.fixture_schedule_subjects SET visible_to=$1::uuid[] WHERE subject_id=$2',
              [people, report],
            );
            const wide = randomUUID();
            for (const p of people.slice(0, 25))
              assert.equal(
                await deliver({ scheduleId: wide, recipientId: p }),
                'delivered',
              );
            await assert.rejects(
              deliver({ scheduleId: wide, recipientId: people[25]! }),
              /inbox.recipientLimit/,
            );
            assert.equal(
              await deliver({ scheduleId: wide, recipientId: people[0]! }),
              'delivered',
              'a replay inside the bound was refused',
            );
          },
        );

        await t.test(
          'discussion entries keep their shape and their readers ignore the new channel',
          async () => {
            await admin.query(
              `INSERT INTO platform.communication_threads(tenant_id,environment_id,company_id,thread_id,audience,primary_entity,primary_record,linked_records)
            VALUES($1,$2,$3,$4,'record','example.case:entity.case',gen_random_uuid(),'{}')`,
              [tId, env, west, schedule],
            );
            await assert.rejects(
              admin.query(
                `INSERT INTO platform.personal_inbox(tenant_id,environment_id,company_id,channel,thread_id,message_id,recipient_id,reasons)
              VALUES($1,$2,$3,'staffDiscussion/v1',$4,NULL,$5,'{mention}')`,
                [tId, env, west, schedule, maria],
              ),
              /personal_inbox_channel_shape/,
              'a discussion entry without a message was accepted',
            );
            await assert.rejects(
              admin.query(
                `INSERT INTO platform.personal_inbox(tenant_id,environment_id,company_id,channel,thread_id,message_id,recipient_id,reasons,
                schedule_id,occurrence_key,subject_kind,subject_id,template)
              VALUES($1,$2,$3,'schedule/v1',$4,NULL,$5,'{scheduled}',$4,'2027-01-01','record',$4,'draft.waiting')`,
                [tId, env, west, schedule, maria],
              ),
              /personal_inbox_channel_shape/,
            );
            await see(maria, 'delivery', report);
            await assert.rejects(
              deliver({
                occurrenceKey: '2027-02-01',
                template: 'Your pay is 3,200',
              }),
              /personal_inbox_channel_shape/,
              'free text was accepted as a template',
            );
            await admin.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [tId, env, maria],
            );
            for (const via of ['staffDiscussion/v1', SCHEDULE_INBOX_CHANNEL])
              assert.equal(
                (
                  await admin.query(
                    'SELECT * FROM platform.personal_inbox_page($1,$2,NULL)',
                    [west, via],
                  )
                ).rowCount,
                0,
                'the discussion reader returned a schedule entry',
              );
          },
        );
      } finally {
        admin.release();
        await runtime.end();
        await worker.end();
      }
    },
  );
});
