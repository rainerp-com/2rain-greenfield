// postgres-suite: postgres-103 (estimate 30 s)
/**
 * APPROVAL-STEPS-1, the database alone: steps are admitted in one exact shape
 * and wait for a name of their own; a withdrawal happens once and changes
 * nothing else; and every function that reads the requests is known, so that the
 * next one is asked what it does with a withdrawn one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { inOrder, THREE } from '../helpers/approval-steps-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('steps wait for their own yes in SQL, and a withdrawn request ends for good', async (t) => {
  await withEphemeralPostgres('approval-steps-closed', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const [tenant, environment] = [randomUUID(), randomUUID()];
      const one = async <T>(sql: string, values: readonly unknown[]) =>
        (await client.query<{ said: T }>(sql, [...values])).rows[0]!.said;

      await t.test('closed until it is opened by its own name', async () => {
        const waits = (change: unknown) =>
          one<boolean>(
            'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said',
            [tenant, environment, JSON.stringify(change)],
          );
        assert.equal(
          await waits(inOrder(THREE)),
          true,
          'APPROVAL-STEPS-1 closed: the database lets steps through that nobody opened',
        );
        assert.equal(
          await waits({ kind: 'changeSet', patches: [inOrder(THREE)] }),
          true,
        );
        const admitted = (change: unknown) =>
          one<boolean>(
            'SELECT north_star_internal.staff_reviewable_without_storage($1) AS said',
            [JSON.stringify(change)],
          );
        assert.equal(await admitted(inOrder(THREE)), true);
        assert.equal(await admitted(inOrder(THREE, { more: 1 })), false);
        assert.equal(
          await admitted({ ...inOrder(THREE), approver: {} }),
          false,
        );
      });

      await t.test(
        'withdrawn once, with nothing else, and never decided',
        async () => {
          await client.query("SET session_replication_role = 'replica'");
          const id = randomUUID();
          await client.query(
            `INSERT INTO platform.record_move_approvals
             (tenant_id,environment_id,approval_id,approval_kind,record_type,record_id,operation_id,transition_id,
              staged_input,arguments_digest,release_id,pointer_fence,decider_permission_id,decider_resource_id,
              requester_may_decide,image_digest,requested_by)
           VALUES ($1,$2,$3,'move','a:entity.b',$3,'a:operation.b','a:transition.b',
              '{"approvalStep":{"step":1,"inOrder":true}}',repeat('a',64),$3,1,'a:permission.b','a:entity.b',false,repeat('b',64),$3)`,
            [tenant, environment, id],
          );
          await client.query('SET session_replication_role = DEFAULT');
          const set = (what: string) =>
            client.query(
              `UPDATE platform.record_move_approvals SET ${what} WHERE approval_id = $1`,
              [id],
            );
          const decided =
            "status='APPROVED', decided_by=gen_random_uuid(), decided_at=now()";
          await assert.rejects(
            set(`withdrawn_at = now(), ${decided}`),
            /a withdrawal changes nothing else/u,
          );
          await set('withdrawn_at = now()');
          await assert.rejects(
            set(decided),
            /neither decided nor used/u,
            'APPROVAL-STEPS-1 withdrawn: an ended request was decided',
          );
          await assert.rejects(set('withdrawn_at = NULL'), /neither decided/u);
        },
      );

      await t.test(
        'every function that reads the requests is known',
        async () => {
          const { rows } = await client.query<{ name: string }>(
            `SELECT p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname IN ('north_star_internal', 'platform')
              AND p.prosrc ~ 'platform\\.record_move_approvals\\M' ORDER BY 1`,
          );
          // A new one here says first what it does with a request that was
          // withdrawn: it waits for nobody, stands for nothing, and blocks nothing.
          assert.deepEqual(
            rows.map(({ name }) => name),
            [
              // CHANGE-ACT: whether any request is open at all; one withdrawn is none.
              'asks_otherwise',
              'change_approval_consumed_here',
              // Whether a record waits for a yes: not for one taken back.
              'erasing_waits',
              'lines_move_facts',
              'link_rests',
              'move_approval_answers',
              'move_approval_apply_change',
              'move_approval_caller_refused',
              'move_approval_consume',
              'move_approval_consumed_here',
              'move_approval_decide',
              'move_approval_gives_way',
              'move_approval_instead',
              'move_approval_next_step',
              'move_approval_passage_over',
              'move_approval_request',
              'move_approval_review',
              'move_approval_rows',
              'move_approval_standing',
              'move_approval_step_free',
              'move_approval_withdraw',
              'move_approval_worklist',
              // Tells whoever asked that an upgrade took the request back.
              'move_approvals_taken_back',
              // PARTS-1: takes back what still waits for a button of a part put away.
              'part_requests_back',
              'press_touched',
              // ROAD-SIGNED-2: counts what an answer to a new version would leave
              // under way: only requests that still wait, none that was withdrawn.
              'staff_upgrade_answers_state',
              // CHANGE-ACT: how many still wait where an action asks otherwise next.
              'under_way_before',
              // What an upgrade would leave behind: requests that still wait.
              'under_way_kept',
              'under_way_stranded',
            ],
          );
          const blocks = async (name: string) =>
            one<string>(
              'SELECT prosrc AS said FROM pg_proc WHERE proname = $1',
              [name],
            );
          for (const name of [
            'lines_move_facts',
            'link_rests',
            'asks_otherwise',
            'under_way_before',
          ])
            assert.match(
              await blocks(name),
              /withdrawn_at IS NULL/u,
              `APPROVAL-STEPS-1 blocked: a withdrawn request goes on standing in the way (${name})`,
            );
        },
      );
    } finally {
      client.release();
    }
  });
});
