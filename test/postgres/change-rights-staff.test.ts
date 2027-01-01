// postgres-suite: postgres-917 (estimate 310 s)
/**
 * CHANGE-RIGHTS-DB-1. Two real reviews on the same role give the same
 * two normalized designs as changing the earlier role in place. Inside
 * transactions which are rolled back, test the latter route and the
 * current author independently of the worker. Staff sign-in stays closed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';
import {
  roleCreate,
  roleRead,
} from '../helpers/staff-published-assignment-suite.js';

test('a live change asks the author again at review, at signing and under the activation lock', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const {
        pool,
        realm: { tenantId, environmentId },
      } = f;
      const scope = [tenantId, environmentId];
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const role = (applicationPermissions: string[]) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: 'glider-team',
          label: 'Glider team',
          applicationPermissions,
        },
      });
      const make = async (selection: string[]) => {
        const source = await base();
        const outcome = await review.drafting.draftStaffPreview(
          role(selection),
          owner,
          source,
        );
        assert.ok(outcome.status === 'drafted', JSON.stringify(outcome));
        const patch = outcome.patchId;
        await review.drafting.requestStaffReview(patch, owner, source);
        const [ready] = await review.prepareRequested();
        assert.equal(ready?.status, 'PREPARED', JSON.stringify(ready));
        const { rows } = await pool.query<{ id: string; target: string }>(
          'SELECT preparation_id AS id,target_release_id AS target FROM platform.release_activation_preparations WHERE (tenant_id,environment_id,staff_review_patch_id)=($1,$2,$3)',
          [...scope, patch],
        );
        assert.equal(rows.length, 1);
        return { ...rows[0]!, patch };
      };
      const first = await make([roleRead]);
      await review.approve(first.id as never, owner.principalId);
      const result = await review.activations();
      assert.equal(
        (await base()).releaseId,
        first.target,
        JSON.stringify(result),
      );
      const wider = role([roleRead, roleCreate]);
      const second = await make(wider.role.applicationPermissions);
      const change = {
        kind: 'declareLiveChange',
        of: first.patch,
        instead: wider,
        difference: [],
      };
      const client = await pool.connect();
      try {
        const one = async <T>(expression: string, values: unknown[] = []) =>
          (
            await client.query<{ v: T }>('SELECT ' + expression + ' AS v', [
              ...scope,
              ...values,
            ])
          ).rows[0]!.v;
        const terms = () =>
          one<{ roleHolders: string } | null>(
            "north_star_internal.staff_release_terms($1,$2,$3,'customize')",
            [second.id],
          );
        const before = async () => {
          await client.query('SAVEPOINT before_review');
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(
            'DELETE FROM platform.release_activation_preparations WHERE preparation_id=$1',
            [second.id],
          );
          await client.query("SET LOCAL session_replication_role='origin'");
          const code = await one<string | null>(
            `(SELECT north_star_internal.staff_review_refusal($1,$2,q,NULL,NULL,false)
          FROM platform.staff_customize_review_requests q WHERE (q.tenant_id,q.environment_id,q.patch_id)=($1,$2,$3))`,
            [second.patch],
          );
          await client.query('ROLLBACK TO SAVEPOINT before_review');
          return code;
        };
        const replace = async (payload: object) => {
          await client.query("SET LOCAL session_replication_role='replica'");
          const changed = await client.query(
            `UPDATE platform.customization_patches k
         SET payload=b.bytes,patch_kind=$4::jsonb->>'kind',payload_digest=encode(sha256(b.bytes),'hex')
         FROM (SELECT convert_to($4::jsonb::text,'UTF8') AS bytes) b
         WHERE (k.tenant_id,k.environment_id,k.patch_id)=($1,$2,$3)`,
            [...scope, second.patch, JSON.stringify(payload)],
          );
          assert.equal(changed.rowCount, 1);
          await client.query("SET LOCAL session_replication_role='origin'");
        };
        // Model a possible future admission only inside the rollback, beside
        // ordinary staff review. The installer's real list remains empty.
        const admitHere = () =>
          client.query(
            `INSERT INTO north_star_internal.staff_change_admissions
       (tenant_id,environment_id,change_kind,opened,ruling)
       VALUES ($1,$2,'declareLiveChange',true,'Isolated test of a future admission')`,
            scope,
          );
        const withdraw = async () => {
          await client.query("SET LOCAL session_replication_role='replica'");
          const revoked = await client.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
          FROM platform.current_policy_memberships m
          WHERE (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
            AND (m.tenant_id,m.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)
            AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [...scope, owner.principalId, roleCreate],
          );
          assert.ok(revoked.rowCount);
          await client.query("SET LOCAL session_replication_role='origin'");
        };
        const approval = () =>
          one<boolean>(
            `(SELECT platform.staff_activation_approved($1,$2,a.approval_id)
        FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.preparation_id)=($1,$2,$3))`,
            [second.id],
          );

        await client.query('BEGIN');
        const history = await one<{ chain: { patch: string }[] }>(
          'north_star_internal.staff_live_history($1,$2,$3)',
          [first.target],
        );
        assert.equal(history.chain.at(-1)?.patch, first.patch);
        assert.equal(
          await one('north_star_internal.staff_live_history($1,$2,$3)', [
            randomUUID(),
          ]),
          null,
        );
        assert.ok(await terms());
        await replace(change);
        assert.equal(
          await before(),
          'KIND_NOT_ADMITTED',
          'the closed wrapper was prepared',
        );
        assert.equal(await terms(), null, 'the closed wrapper could be signed');
        await admitHere();
        assert.equal(await before(), null);
        assert.match((await terms())!.roleHolders, /^Nobody/u);
        await replace({ ...change, of: randomUUID() });
        assert.equal(await terms(), null, 'an unrelated patch could be signed');
        await replace({
          ...change,
          instead: { ...wider, kind: 'saveWorkflow' },
        });
        assert.equal(
          await before(),
          'KIND_NOT_ADMITTED',
          'a substituted kind escaped review',
        );
        await replace(change);
        await withdraw();
        assert.equal(
          await before(),
          'RIGHT_COMES_BACK',
          'the database prepared an unheld selection',
        );
        assert.equal(
          await terms(),
          null,
          'a right lost before signing still passed',
        );
        await client.query('ROLLBACK');

        await review.approve(second.id as never, owner.principalId);
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
          scope,
        );
        await replace(change);
        await admitHere();
        assert.equal(await approval(), true);
        await withdraw();
        assert.equal(
          await approval(),
          false,
          'a right lost after signing still passed',
        );
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
      assert.equal(
        (
          await pool.query(
            `SELECT FROM north_star_internal.staff_change_admissions WHERE change_kind='declareLiveChange'`,
          )
        ).rowCount,
        0,
      );
    },
    { drafts: true },
  );
});
