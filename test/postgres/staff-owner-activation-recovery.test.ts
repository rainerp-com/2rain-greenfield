// postgres-suite: postgres-128 (estimate 350 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import { withActivationVerifierTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { createMaterial, field } from '../helpers/staff-preview-client.js';
import { staffPricedReceipt } from '../helpers/staff-priced-receipt.js';

class CutBeforeVerification extends PostgresReleaseActivationService {
  override verifyActivation(): never {
    throw new Error('cut between the swap and its verification');
  }
}

// OWNER-ACTIVATION-2. The staff deployment starts the worker as its own
// process (`staff services`); approved designs go live with no operator
// command even when a go-live was cut, an expired or superseded approval is
// never picked up, and an attempt given up is recorded for good and shown to
// the owner on the Customize screen with its reason.
test('the deployed staff worker process finishes cut go-lives, skips stale approvals and shows give-ups on Customize', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, tenantId, environmentId } =
        session;
      const author = session.actor.principalId;
      const current = async () =>
        (await readVerifiedServing(review.runtime, session.actor))?.releaseId;
      const counts = async (attempt: string) =>
        (
          await pool.query(
            `SELECT (SELECT count(*)::int FROM platform.release_activation_swap_receipts WHERE activation_attempt_id=$1) AS swaps,
                    (SELECT count(*)::int FROM platform.release_activation_verification_receipts
                      WHERE activation_attempt_id=$1 AND status='SWAPPED_VERIFIED') AS verified`,
            [attempt],
          )
        ).rows[0] as { swaps: number; verified: number };
      const forge = async (attempt: string, set: string, params: unknown[]) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `UPDATE platform.release_approvals SET ${set} WHERE activation_attempt_id=$1`,
            [attempt, ...params],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      // OWNER-ACTIVATION-3: an attempt forged to be a staff-approved upgrade
      // (no Customize change, an upgrade id), or pointed at another change;
      // `undo` restores the row exactly.
      const prepare = async (
        attempt: string,
        set: string,
        params: unknown[],
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          const before = await client.query(
            `SELECT prep.staff_review_patch_id AS patch, approval.customization_upgrade_id AS upgrade
               FROM platform.release_approvals AS approval
               JOIN platform.release_activation_preparations AS prep USING (tenant_id, environment_id, preparation_id)
              WHERE approval.activation_attempt_id = $1`,
            [attempt],
          );
          await client.query(
            `UPDATE platform.release_activation_preparations AS prep SET ${set}
               FROM platform.release_approvals AS approval
              WHERE approval.activation_attempt_id = $1
                AND (prep.tenant_id, prep.environment_id, prep.preparation_id)
                  = (approval.tenant_id, approval.environment_id, approval.preparation_id)`,
            [attempt, ...params],
          );
          await client.query('COMMIT');
          return before.rows[0] as {
            patch: string | null;
            upgrade: string | null;
          };
        } finally {
          client.release();
        }
      };
      const asUpgrade = async (attempt: string) => {
        const was = await prepare(attempt, 'staff_review_patch_id = NULL', []);
        await forge(
          attempt,
          'customization_upgrade_id = gen_random_uuid()',
          [],
        );
        return async () => {
          await prepare(attempt, 'staff_review_patch_id = $2', [was.patch]);
          await forge(attempt, 'customization_upgrade_id = $2', [was.upgrade]);
        };
      };
      const settingsPage = '/?customize=activation';
      const setUpgrades = async (value: 'automatic' | 'hold') => {
        const page = await visit(
          settingsPage,
          new URLSearchParams({
            _csrf: csrf(handle),
            activationUpgrades: value,
          }),
        );
        assert.equal(page.status, 200, 'go-live setting not saved');
        assert.match(page.html, /data-activation-settings-saved/u);
        assert.match(
          page.html,
          new RegExp(`data-activation-upgrades="${value}"`, 'u'),
        );
      };

      // The owner adds one optional field and sends it for review.
      const submit = async (label: string) => {
        const opened = await visit(builder);
        assert.equal(opened.status, 200);
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(opened.html, 'previewBase'),
          previewLabel: label,
          previewType: 'text',
        });
        const preview = await visit(builder, form);
        assert.equal(preview.status, 200, 'expected a preview of ' + label);
        form.set('previewSave', field(preview.html, 'previewSave'));
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'expected a saved ' + label);
        form.delete('previewSave');
        const token = field(saved.html, 'previewReview');
        form.set('previewReview', token);
        const sent = await visit(builder, form);
        assert.match(sent.html, /Sent for review/u);
        const pending = await pool.query(
          `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
             FROM platform.release_activation_preparations
            WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
          [tenantId, environmentId, token.split('.')[0]],
        );
        assert.equal(pending.rowCount, 1);
        return pending.rows[0].terms as {
          preparation: string;
          candidate: string;
        };
      };
      const approve = async (terms: {
        preparation: string;
        candidate: string;
      }) => ({
        ...terms,
        ...(await review.approve(terms.preparation as never, author)),
      });
      const env = (mode: 'services' | 'activations') => ({
        ...process.env,
        STAFF_TENANT_ID: f.realm.tenantId,
        STAFF_ENVIRONMENT_ID: f.realm.environmentId,
        STAFF_ERP_ORIGIN: f.realm.erpOrigin,
        STAFF_IDENTITY_ORIGIN: f.realm.identityOrigin,
        STAFF_RP_ID: f.realm.rpId,
        STAFF_ACTIVATION_DATABASE_URL: review.databaseUrl(
          'north_star_activation_verifier',
        ),
        STAFF_PUBLISHING_DATABASE_URL: review.databaseUrl('postgres'),
        // Withheld from the worker by the composition: never reaches it.
        STAFF_IDENTITY_DATABASE_URL: review.databaseUrl('postgres'),
        ...(mode === 'services'
          ? { STAFF_SERVICES: 'worker', STAFF_WORKER_INTERVAL_SECONDS: '1' }
          : {}),
      });
      const staff = (mode: 'services' | 'activations') => {
        const child = spawn(
          process.execPath,
          ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode],
          { env: env(mode), stdio: ['ignore', 'pipe', 'pipe'] },
        );
        let output = '';
        child.stdout.on('data', (chunk) => (output += String(chunk)));
        child.stderr.on('data', (chunk) => (output += String(chunk)));
        const exit = new Promise<number | null>((resolve) =>
          child.once('exit', (code) => resolve(code)),
        );
        return { child, exit, output: () => output };
      };

      const before = await session.active();
      const a = await approve(await submit('Inspection note'));

      // A go-live cut after the swap commits and before it verifies.
      const cut = await review.activations({
        failures: new Map(),
        seams: {
          activationKernel: () =>
            new CutBeforeVerification(review.verifier, {
              transaction: withActivationVerifierTransaction,
            }),
        },
      });
      assert.deepEqual(
        cut.map((outcome) => outcome.attempt),
        [a.attempt],
      );
      assert.match(JSON.stringify(cut[0]), /cut between the swap/u);
      assert.deepEqual(await counts(a.attempt), { swaps: 1, verified: 0 });
      assert.equal(await current(), before.release, 'unverified swap served');

      // The deployment's composition starts the worker process; with no
      // operator command it finishes A's verification and serves A.
      const services = staff('services');
      try {
        const deadline = Date.now() + 120_000;
        while (
          (await counts(a.attempt)).verified !== 1 ||
          (await current()) !== a.candidate
        ) {
          assert.ok(
            Date.now() < deadline,
            'the worker process did not finish the cut go-live: ' +
              services.output(),
          );
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } finally {
        services.child.kill('SIGTERM');
      }
      assert.equal(await services.exit, 0, services.output());
      assert.match(services.output(), /STAFF_SERVICES_STARTED \["worker"\]/u);
      assert.match(
        services.output(),
        new RegExp(`"attempt":"${a.attempt}","status":"SWAPPED_VERIFIED"`, 'u'),
      );
      assert.deepEqual(await counts(a.attempt), { swaps: 1, verified: 1 });

      // E, approved against the live release: while its approval names the
      // release A replaced (a fence behind the live pointer), or once it has
      // expired, no worker picks it up; current again, it goes live below.
      const e = await approve(await submit('Pallet tag'));
      const stale = async (set: string, undo: string, message: string) => {
        await forge(e.attempt, set, []);
        assert.deepEqual(
          await review.activations({ failures: new Map() }),
          [],
          message,
        );
        assert.deepEqual(await counts(e.attempt), { swaps: 0, verified: 0 });
        await forge(e.attempt, undo, []);
      };
      await stale(
        'expected_fence = expected_fence - 1',
        'expected_fence = expected_fence + 1',
        'superseded approval rediscovered',
      );
      await stale(
        "decided_at = decided_at - interval '100 years', expires_at = expires_at - interval '100 years'",
        "decided_at = decided_at + interval '100 years', expires_at = expires_at + interval '100 years'",
        'expired approval rediscovered',
      );

      // A go-live cut after verification, before the inventory scopes move:
      // stock refuses until one worker pass (`staff activations`, a process)
      // repairs the scopes, with nothing left to activate.
      const material = await createMaterial(f, handle);
      const [scopeCut, ...rest] = await review.activations({
        failures: new Map(),
        seams: {
          afterSwapBeforeScope: async () => {
            throw new Error('cut before the inventory scopes moved');
          },
        },
      });
      assert.deepEqual(rest, []);
      assert.equal(scopeCut?.attempt, e.attempt);
      assert.deepEqual(await counts(e.attempt), { swaps: 1, verified: 1 });
      // Every inventory scope still names the replaced release root.
      const staleScopes = async () =>
        (
          await pool.query<{ stale: number }>(
            `SELECT count(*)::int AS stale
               FROM platform.inventory_posting_configurations AS scope
               JOIN platform.tenant_releases AS live
                 ON live.tenant_id = scope.tenant_id
                AND live.environment_id = scope.environment_id
                AND live.release_id = $3
              WHERE scope.tenant_id = $1 AND scope.environment_id = $2
                AND scope.contract_release_root IS DISTINCT FROM live.content_hash`,
            [tenantId, environmentId, e.candidate],
          )
        ).rows[0]!.stale;
      assert.equal(await current(), e.candidate);
      assert.ok((await staleScopes()) > 0, 'the scope cut moved the scopes');
      const once = staff('activations');
      assert.equal(await once.exit, 0, once.output());
      assert.match(once.output(), /"activations":\[\]/u);
      // The owner posts stock on the live release.
      await staffPricedReceipt(f, handle, material);
      assert.equal(await staleScopes(), 0);

      // OWNER-ACTIVATION-3 (T1): a design made live for the first time by a
      // spawned worker process (`staff activations`), reading the deployed
      // release files from their default paths.
      const h = await approve(await submit('Bay number'));
      const first = staff('activations');
      assert.equal(await first.exit, 0, first.output());
      assert.match(
        first.output(),
        new RegExp(`"attempt":"${h.attempt}","status":"SWAPPED_VERIFIED"`, 'u'),
      );
      assert.equal(await current(), h.candidate);

      // OWNER-ACTIVATION-3 (item 3): the owner's go-live setting, on its own
      // page: automatic is the default and shown as Recommended; the owner
      // holds upgrades; nobody but an owner may change it.
      const shown = await visit(settingsPage);
      assert.equal(shown.status, 200);
      assert.match(shown.html, /data-activation-upgrades="automatic"/u);
      assert.match(
        shown.html,
        /value="automatic" checked> Make it live automatically \(Recommended\)/u,
      );
      await setUpgrades('hold');
      const notOwner = await pool.connect();
      try {
        await notOwner.query('BEGIN');
        await notOwner.query(
          `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
          [tenantId, environmentId, h.approver],
        );
        await notOwner.query('SET LOCAL ROLE north_star_runtime');
        await assert.rejects(
          notOwner.query(
            "SELECT platform.staff_activation_settings_set('automatic')",
          ),
          /staffActivation\.ownerOnly/u,
          'a non-owner changed the go-live setting',
        );
      } finally {
        await notOwner.query('ROLLBACK');
        notOwner.release();
      }

      // OWNER-ACTIVATION-3 (D5, D6): an upgrade whose switch committed and was
      // cut before verifying is finished even while upgrades are held (by the
      // owner and by the deployment), and is never given up, even by a worker
      // already past its limit; the database refuses such a give-up too.
      const k = await approve(await submit('Shelf code'));
      const kCut = await review.activations({
        failures: new Map(),
        seams: {
          activationKernel: () =>
            new CutBeforeVerification(review.verifier, {
              transaction: withActivationVerifierTransaction,
            }),
        },
      });
      assert.deepEqual(
        kCut.map((outcome) => outcome.attempt),
        [k.attempt],
      );
      assert.deepEqual(await counts(k.attempt), { swaps: 1, verified: 0 });
      await assert.rejects(
        pool.query(
          `INSERT INTO platform.staff_activation_give_ups
             (tenant_id, environment_id, activation_attempt_id, failures, reason)
           VALUES ($1, $2, $3, 5, 'cut')`,
          [tenantId, environmentId, k.attempt],
        ),
        /staffActivation\.giveUpSwapped/u,
      );
      const undoK = await asUpgrade(k.attempt);
      const pastLimit = new Map([
        [
          k.attempt,
          { count: 1, reason: 'cut between the swap and its verification' },
        ],
      ]);
      // The activation tick alone: the forged row is restored before the
      // next pass repairs serving (lineage reads the real change).
      const held = await review.activations({
        realm: { tenantId, environmentId },
        failures: pastLimit,
        retryLimit: 1,
        upgrades: false,
      });
      assert.notEqual(held[0]?.status, 'GAVE_UP', 'committed switch given up');
      assert.deepEqual(
        held,
        [{ attempt: k.attempt, status: 'SWAPPED_VERIFIED' }],
        'held committed upgrade not finished',
      );
      await undoK();
      assert.deepEqual(await review.activations({ failures: new Map() }), []);
      assert.equal(await current(), k.candidate);

      // G: a forged approval by the change's own author (not the release's
      // maker) is refused by the publishing service itself.
      const g = await approve(await submit('Carrier code'));

      // Forged rows are checked by the activation tick alone: the decision
      // verifier would re-apply G's passkey decision to a forged row.
      const realm = { tenantId, environmentId };
      // OWNER-ACTIVATION-3 (item 3): G forged as a staff-approved upgrade is
      // not picked up while the owner holds upgrades; once the owner chooses
      // automatic it is (refused here: no such upgrade exists), unless the
      // deployment forces upgrades off.
      const undoG = await asUpgrade(g.attempt);
      assert.deepEqual(
        await review.activations({ realm, failures: new Map() }),
        [],
        'held upgrade picked up',
      );
      await setUpgrades('automatic');
      const automatic = await review.activations({
        realm,
        failures: new Map(),
      });
      assert.deepEqual(
        automatic.map((outcome) => [outcome.attempt, outcome.status]),
        [[g.attempt, 'REFUSED']],
        'automatic upgrade not picked up',
      );
      assert.deepEqual(
        await review.activations({
          realm,
          failures: new Map(),
          upgrades: false,
        }),
        [],
        'deployment hold ignored',
      );
      await undoG();
      assert.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });

      // OWNER-ACTIVATION-3 (D4): G pointed at a change that is already live
      // (H's): done, not a failure, never counted or given up.
      const hPatch = (
        await pool.query(
          `SELECT prep.staff_review_patch_id AS patch
             FROM platform.release_approvals AS approval
             JOIN platform.release_activation_preparations AS prep USING (tenant_id, environment_id, preparation_id)
            WHERE approval.activation_attempt_id = $1`,
          [h.attempt],
        )
      ).rows[0].patch as string;
      const wasG = await prepare(g.attempt, 'staff_review_patch_id = $2', [
        hPatch,
      ]);
      const live = new Map();
      assert.deepEqual(
        await review.activations({ realm, failures: live, retryLimit: 1 }),
        [{ attempt: g.attempt, status: 'ALREADY_LIVE' }],
        'an already-live change reported as a failure',
      );
      assert.equal(live.size, 0, 'an already-live change was counted');
      await prepare(g.attempt, 'staff_review_patch_id = $2', [wasG.patch]);
      await forge(g.attempt, 'initiating_human_id=$2, approving_human_id=$3', [
        g.approver,
        author,
      ]);
      const [own] = await review.activations({ failures: new Map() });
      assert.match(
        JSON.stringify(own),
        /"status":"REFUSED","reason":"CUSTOMIZE_NOT_APPROVED: this change was approved by its own author"/u,
        'author-approved change went live',
      );
      assert.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
      await forge(g.attempt, 'initiating_human_id=$2, approving_human_id=$3', [
        author,
        g.approver,
      ]);

      // A refusal that keeps happening: a worker whose limit is one failure
      // gives G up once, records why, and never picks it up again, even
      // after a restart and after the cause is fixed.
      await pool.query(
        'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap',
      );
      const bounded = new Map();
      const [unswapped] = await review.activations({
        failures: bounded,
        retryLimit: 1,
      });
      assert.match(
        JSON.stringify(unswapped),
        /"status":"FAILED","reason":"active_release_pointer_exact_swap is not enabled","failures":1/u,
      );
      assert.deepEqual(
        await review.activations({ failures: bounded, retryLimit: 1 }),
        [{ ...unswapped, status: 'GAVE_UP' }],
        'retried past its limit',
      );
      assert.deepEqual(
        await review.activations({ failures: bounded, retryLimit: 1 }),
        [],
        'given-up attempt rediscovered',
      );
      await pool.query(
        'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap',
      );
      assert.deepEqual(
        await review.activations({ failures: new Map() }),
        [],
        'given-up attempt rediscovered after a restart',
      );
      assert.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
      const given = await pool.query(
        'SELECT failures, reason FROM platform.staff_activation_give_ups WHERE activation_attempt_id=$1',
        [g.attempt],
      );
      // OWNER-ACTIVATION-3 (D7): the owner's reason is plain; the internal
      // message stays in the worker's own output (`unswapped` above).
      assert.deepEqual(given.rows, [
        {
          failures: 1,
          reason:
            'An internal check stopped the switch. The details are in the staff worker log; contact support.',
        },
      ]);

      // The owner sees it on the Customize screen, with the reason.
      const page = await visit(builder);
      assert.equal(page.status, 200);
      assert.doesNotMatch(page.html, /exact_swap/u, 'internal text shown');
      assert.match(
        page.html,
        /An approved change did not go live<\/h2><p>It was refused 1 times and will not be retried: An internal check stopped the switch. The details are in the staff worker log; contact support.<\/p>/u,
        'give-up not shown on Customize',
      );
    },
    { drafts: true },
  );
});
