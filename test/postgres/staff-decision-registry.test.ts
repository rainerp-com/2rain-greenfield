// postgres-suite: postgres-38 (estimate 8 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import {
  digest,
  StaffAccessRefused,
} from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';

test('staff decision registry', async (t) => {
  await withEphemeralPostgres(
    'decision-registry',
    async ({ pool, connection }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
      } finally {
        admin.release();
      }
      const register = `INSERT INTO platform.staff_decision_kinds
      (kind,outcomes,company_required,label,terms_reader,consume_function)
      VALUES($1,'{accept,decline}',true,'Review fixture','fixture_review_target','fixture_consume')`;
      for (const role of [
        'north_star_runtime',
        'north_star_workflow_worker',
        'north_star_identity',
      ]) {
        await t.test(role + ' cannot register a decision', async () => {
          const login = new pg.Client({ ...connection, user: role });
          await login.connect();
          try {
            await login.query('BEGIN');
            await assert.rejects(
              login.query(register, ['unreviewed']),
              { code: '42501' },
              role + ' registered a decision kind',
            );
          } finally {
            await login.query('ROLLBACK');
            await login.end();
          }
        });
      }
      const f = {
        tenantId: randomUUID(),
        environmentId: randomUUID(),
        principal: randomUUID(),
        company: randomUUID(),
      };
      const target = randomUUID();
      await pool.query(
        'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
        [f.tenantId],
      );
      await pool.query(
        'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
        [f.tenantId, f.environmentId],
      );
      await pool.query(
        'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
        [f.tenantId, f.principal, randomUUID(), randomUUID()],
      );
      // A later migration supplies only the registration and its two private callbacks.
      await pool.query(`CREATE TABLE north_star_internal.fixture_decisions(proof_id uuid PRIMARY KEY,answer text NOT NULL);
      CREATE FUNCTION north_star_internal.fixture_review_target(uuid,uuid,uuid,uuid,text,text,uuid)
      RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('id',$7) $$;
      CREATE FUNCTION north_star_internal.fixture_consume(proof platform.staff_decision_proofs,facts jsonb)
      RETURNS text LANGUAGE plpgsql AS $$ BEGIN
        INSERT INTO north_star_internal.fixture_decisions VALUES(proof.proof_id,facts->>'outcome');
        RETURN 'complete'; END $$;
      REVOKE ALL ON FUNCTION north_star_internal.fixture_review_target(uuid,uuid,uuid,uuid,text,text,uuid),
        north_star_internal.fixture_consume(platform.staff_decision_proofs,jsonb) FROM PUBLIC;`);
      await pool.query(register, ['fixture']);
      await withDecisionAccount(pool, connection, f, async (a) => {
        const selection = {
          kind: 'fixture',
          outcome: 'decline',
          targets: [target],
          company: f.company,
        };
        const review = (changes: Record<string, unknown>) =>
          a.identity.review({ ...selection, ...changes }, a.handle);
        const issue = (binding: string, outcome: string) =>
          scoped(
            a.identity.pool,
            a.realm,
            async (client) =>
              (
                await client.query<{ proof: MintedUuid }>(
                  `SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
          clock_timestamp()+interval '5 minutes',$9) AS proof`,
                  [
                    f.tenantId,
                    f.environmentId,
                    digest(a.handle),
                    f.principal,
                    f.company,
                    selection.kind,
                    selection.targets,
                    binding,
                    outcome,
                  ],
                )
              ).rows[0]!.proof,
          );
        const refused = { code: 'P0001', message: 'decision scope refused' };
        assert.deepEqual(
          (await a.identity.decisionKinds()).map((k) => [k.kind, k.outcomes]),
          [
            ['release', ['approve']],
            ['customize', ['approve']],
            ['retry', ['retry']],
            ['fixture', ['accept', 'decline']],
          ],
        );
        await assert.rejects(
          review({ kind: 'unregistered' }),
          StaffAccessRefused,
        );
        await assert.rejects(review({ outcome: 'unregistered' }), refused);
        await assert.rejects(review({ outcome: undefined }), refused);
        await assert.rejects(review({ company: null }), refused);
        const { digest: binding, terms } = await review({});
        assert.equal((terms as { outcome: string }).outcome, 'decline');
        assert.notEqual((await review({ outcome: 'accept' })).digest, binding);
        await assert.rejects(issue(binding, 'unregistered'), refused);
        await assert.rejects(issue(binding, 'accept'), {
          message: 'reviewed decision changed',
        });
        const proof = await issue(binding, selection.outcome);
        const apply = (kind: string) =>
          applyStaffDecision(a.verifier, a.realm, {
            proof_id: proof,
            company_id: f.company,
            decision_kind: kind,
          });
        await t.test(
          'an unregistered kind cannot consume a pending proof',
          async () => {
            await assert.rejects(
              apply('unregistered'),
              { code: 'P0001', message: 'decision proof scope changed' },
              'an unregistered kind consumed a pending proof',
            );
            assert.equal(
              (
                await pool.query(
                  'SELECT FROM platform.staff_decision_receipts WHERE proof_id=$1',
                  [proof],
                )
              ).rowCount,
              0,
            );
          },
        );
        // Removing an outcome between issue and consume refuses even the original kind.
        await pool.query(
          "UPDATE platform.staff_decision_kinds SET outcomes='{accept}' WHERE kind='fixture'",
        );
        await assert.rejects(apply('fixture'), refused);
        await pool.query(
          "UPDATE platform.staff_decision_kinds SET outcomes='{accept,decline}' WHERE kind='fixture'",
        );
        assert.deepEqual(await apply('fixture'), []);
        assert.deepEqual(await apply('fixture'), []);
        assert.deepEqual(
          (
            await pool.query(
              'SELECT * FROM north_star_internal.fixture_decisions',
            )
          ).rows,
          [{ proof_id: proof, answer: 'decline' }],
        );
      });
    },
  );
});
