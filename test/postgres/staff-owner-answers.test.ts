// postgres-suite: postgres-873 (estimate 150 s)
/**
 * OWNER-WHEN-STUCK-1: the owner's own answers to a new version of ours go by the
 * same exception. Use the migrated database as it stands. The closed case
 * recreates both stops in staff-sole-owner-upgrade.test.ts.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  bootstrapStaff,
  StaffIdentity,
} from '../../apps/api/src/staff-identity.js';
import { openStaffPublisher } from '../../apps/api/src/staff-publisher.js';
import {
  answersOf,
  bakeryVersions,
  leftOut,
  type Opened,
  ownPart,
  publish,
  text,
} from '../helpers/bakery.js';
import {
  aside,
  decidingPerson,
  type OwnApproval,
  verified,
} from '../helpers/owner-decides.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';

test('the owner approves the answers they gave, where everybody else who can approve made a change', async () => {
  await withEphemeralPostgres(
    'staff-owner-answers',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const { first, next } = bakeryVersions();
      const at = (version: { readonly envelope: unknown }) => ({
        databaseUrl,
        tenantSlug: 'bakery',
        compiledApplication: version.envelope,
      });
      const on = async <T>(
        version: { readonly envelope: unknown },
        work: (
          opened: Opened,
          scope: { tenantId: string; environmentId: string },
        ) => Promise<T>,
      ) => {
        const app = await startComposedApplication({ ...at(version), port: 0 });
        await app.runtime.customizationQuestions;
        const opened = await openCustomizeService(at(version));
        try {
          return await work(opened, app.runtime.identity);
        } finally {
          await opened.close();
          await app.close();
        }
      };
      const crates = await on(first, async (opened) => {
        await ownPart(opened);
        return publish(opened, text('Crate count'));
      });
      const { rows: stops } = await pool.query(`
        SELECT tgrelid::regclass::text AS relation FROM pg_catalog.pg_trigger
        WHERE tgname = 'upgrade_answers_closed'
          AND tgrelid IN ('platform.customization_upgrades'::regclass,
                          'platform.release_approvals'::regclass)`);
      assert.deepEqual(stops, [], 'the migration must open both answer steps');
      // Answered before the company has staff accounts.
      const { upgradeId, scope } = await on(next, async (opened, identity) => {
        const questions = await opened.service.upgradeQuestions();
        assert.ok(questions);
        const prepared = await opened.service.answerUpgrade(
          answersOf(
            questions,
            questions.asks.map((ask) => leftOut(questions, ask)),
          ),
        );
        assert.ok(
          prepared.status === 'drafted',
          JSON.stringify(prepared).slice(0, 900),
        );
        const { tenantId, environmentId } = identity;
        return {
          upgradeId: prepared.upgradeId,
          scope: { tenantId, environmentId },
        };
      });
      const { rows: made } = await pool.query<{ by: string }>(
        'SELECT authored_by::text AS by FROM platform.customization_upgrades WHERE upgrade_id=$1',
        [upgradeId],
      );
      const release = {
        authored: next.authored,
        compiled: next.envelope,
        acknowledgement: next.acknowledgement,
      };
      const realm = {
        ...scope,
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
        rpId: 'localhost',
      };
      const login = (user: string) => {
        const one = new pg.Pool({ ...connection, user });
        one.on('error', () => undefined);
        return one;
      };
      const verifier = login('north_star_activation_verifier');
      const signIn = login('north_star_identity');
      // The sign-in is set up, and nobody has an account yet.
      await pool.query(
        'INSERT INTO platform.staff_relying_parties(tenant_id,environment_id,rp_id,identity_origin,application_origin) VALUES($1,$2,$3,$4,$5)',
        [
          realm.tenantId,
          realm.environmentId,
          realm.rpId,
          realm.identityOrigin,
          realm.erpOrigin,
        ],
      );
      const publisher = await openStaffPublisher(
        databaseUrl,
        realm,
        verifier,
        release,
      );
      try {
        // Put up before the first staff account, for the sign-in puts up none.
        const staged = (await publisher.publisher
          .stageDraftedUpgrades!()) as unknown as {
          status: string;
          preparationId?: string;
        }[];
        const preparation = staged[0]?.preparationId;
        assert.ok(preparation, JSON.stringify(staged));
        // The people of the example leave, and it is a store of the sign-in.
        await aside(
          pool,
          async (client) => {
            await client.query('TRUNCATE north_star_internal.staff_store_mode');
            await client.query(
              "UPDATE platform.current_policy_roles SET role_key='left-'||role_key WHERE role_key LIKE 'local-demo-%'",
            );
          },
          'COMMIT',
        );
        await bootstrapStaff(pool, realm, {
          name: 'Olive Owner',
          contact: 'attended channel',
        });
        const owner = (
          await pool.query<{ id: string }>(
            "UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 RETURNING principal_id::text AS id",
            [scope.tenantId],
          )
        ).rows[0]!.id;
        const wes = await anotherApprover(pool, scope, 'Wes Maker');
        const tess = await anotherApprover(pool, scope, 'Tess None');
        // Olive gave the answers and made no change; Wes made one.
        await aside(
          pool,
          async (client) => {
            await client.query(
              'UPDATE platform.customization_upgrades SET authored_by=$2 WHERE upgrade_id=$1',
              [upgradeId, owner],
            );
            await client.query(
              'UPDATE platform.customization_patches SET authored_by=$2 WHERE patch_id=$1',
              [crates, wes],
            );
          },
          'COMMIT',
        );
        assert.ok(made[0]!.by !== owner);
        const identity = new StaffIdentity(signIn, realm, randomBytes(32));
        const her = await decidingPerson(pool, realm, identity, owner);
        // ROAD-SIGNED-2: answers count while the request that sent them stands. These
        // were given before the sign-in, so hers is written here as the road leaves it.
        await aside(
          pool,
          (client) =>
            client.query(
              `INSERT INTO platform.staff_customize_review_requests(tenant_id,environment_id,kind,principal_id,session_family_id,
                 expected_pointer_id,expected_release_id,expected_fence,answers,status,preparation_id,upgrade_id,candidate_release_id)
               SELECT a.tenant_id,a.environment_id,'answers',$1::uuid,(SELECT s.family_id FROM platform.staff_sessions s WHERE s.principal_id=$1::uuid LIMIT 1),
                 a.pointer_id,a.release_id,a.fence,jsonb_build_object('answers',convert_from(u.payload,'UTF8')::jsonb->'answers'),
                 'PREPARED',$2::uuid,u.upgrade_id,u.candidate_release_id
                 FROM platform.customization_upgrades u JOIN platform.active_release_pointers a USING (tenant_id,environment_id)
                WHERE u.upgrade_id=$3`,
              [owner, preparation, upgradeId],
            ),
          'COMMIT',
        );
        assert.equal(
          await her.offered(preparation),
          'decision requires a separate approver (another approver can now decide)',
          'the owner was offered their own answers while somebody without a change can approve',
        );
        await pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,false,$3,$4)',
          [scope.tenantId, tess, owner, randomUUID()],
        );
        const said = (await her.offered(preparation)) as OwnApproval;
        assert.deepEqual(
          [said.reason, said.approvers, said.makers],
          ['owner-when-stuck', 2, [{ person: wes, name: 'Wes Maker' }]],
        );
        // She reads her answers with it and signs; the verifier's own question in
        // the database says yes, and so does the row by itself. Then the verifier
        // makes the text again, with the answers, and records her approval.
        const { rows: read } = await pool.query<{ text: string }>(
          'SELECT reviewed_diff AS text FROM platform.release_activation_preparations WHERE preparation_id=$1',
          [preparation],
        );
        assert.match(
          read[0]!.text,
          /What was answered so that the new version fits:/u,
        );
        const proof = await her.press(preparation);
        const deciding = await verifier.connect();
        try {
          await deciding.query('BEGIN');
          await deciding.query(
            "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
            [scope.tenantId, scope.environmentId],
          );
          const { rows } = await deciding.query<{
            facts: {
              verifierAction?: string;
              targets?: { ownApproval?: OwnApproval }[];
            };
          }>(
            "SELECT platform.staff_apply_decision($1,$2,NULL,'customize',$3,$4) AS facts",
            [scope.tenantId, scope.environmentId, proof, randomUUID()],
          );
          assert.equal(
            rows[0]!.facts.verifierAction,
            'record-release-approvals',
            JSON.stringify(rows[0]),
          );
          assert.equal(
            rows[0]!.facts.targets?.[0]?.ownApproval?.reason,
            'owner-when-stuck',
          );
        } finally {
          await deciding.query('ROLLBACK');
          deciding.release();
        }
        const row = () =>
          aside(pool, async (client) => {
            await client.query(
              'ALTER TABLE platform.release_approvals ENABLE ALWAYS TRIGGER zzz_staff_own_approval',
            );
            return client
              .query<{ own: { reason?: string; makers?: unknown } | null }>(
                `INSERT INTO platform.release_approvals
                 SELECT (jsonb_populate_record(NULL::platform.release_approvals, to_jsonb(a) || jsonb_build_object(
                          'approval_id', gen_random_uuid(), 'activation_attempt_id', gen_random_uuid(),
                          'preparation_id', p.preparation_id, 'target_release_id', p.target_release_id,
                          'customization_upgrade_id', $2::uuid, 'expected_release_id', p.expected_release_id, 'source_decision_id', $2::uuid, 'staff_proof_id', $3::uuid,
                          'approving_human_id', $4::uuid))).*
                   FROM platform.release_approvals a, platform.release_activation_preparations p
                  WHERE p.preparation_id=$1 ORDER BY a.decided_at DESC LIMIT 1
                 RETURNING staff_own_approval AS own`,
                [preparation, upgradeId, proof, owner],
              )
              .then(
                ({ rows: [one] }) => [one?.own?.reason, one?.own?.makers],
                (error: Error) => error.message,
              );
          });
        assert.deepEqual(await row(), ['owner-when-stuck', said.makers]);
        assert.deepEqual(await verified(verifier, realm, proof), ['recorded']);
        const { rows: kept } = await pool.query<{
          by: string;
          upgrade: string;
          own: { reason: string; makers: unknown };
        }>(
          `SELECT approving_human_id::text AS by, customization_upgrade_id::text AS upgrade, staff_own_approval AS own
             FROM platform.release_approvals WHERE staff_proof_id=$1`,
          [proof],
        );
        assert.deepEqual(
          kept.map(({ by, upgrade, own }) => [
            by,
            upgrade,
            own.reason,
            own.makers,
          ]),
          [[owner, upgradeId, 'owner-when-stuck', said.makers]],
          'the approval of an answered version was not recorded as the one of an owner when stuck',
        );
        await pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [scope.tenantId, tess, owner, randomUUID()],
        );
        assert.equal(await row(), 'decision requires a separate approver');
      } finally {
        await publisher.close();
        await verifier.end();
        await signIn.end();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
