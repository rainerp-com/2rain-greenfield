// postgres-suite: postgres-244 (estimate 240 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  ACTIVATION_INVALIDATION_EVENT_CODE,
  ACTIVATION_INVALIDATION_EVENT_VERSION,
  type MintedUuid,
  type ReleaseActivationInvalidationEvent,
} from '../../packages/platform-runtime/src/index.js';
import { goLiveProbe } from '../../packages/postgres-provider/src/go-live-probe.js';
import { ReadSnapshotPolicyChangedError } from '../../packages/postgres-provider/src/request-context.js';
import {
  PostgresRequestRuntimeViewService,
  RequestRuntimeViewLoadError,
} from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { releaseScopeLockKey } from '../../packages/postgres-provider/src/verification-leftovers.js';
import { RequestRuntimeViewRefusalError } from '../../packages/runtime/src/request-runtime-view.js';
import {
  approveOnDecisions,
  openDecisionsFromAccount,
} from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { planningSessionFor } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { startStaffWorkerProcess } from '../helpers/staff-worker-process.js';

const ns = 'northstar.app:';
const BUSY =
  'Another change is being checked or made live, so this one could not be saved yet. Try again in a minute.';

/** Times `words` stands in `output`. */
const count = (output: string, words: string) => output.split(words).length - 1;

// GO-LIVE-WAIT-1. The deployment's staff ERP, identity and worker processes,
// with two workers that look for work by themselves only every 10 minutes:
// whatever happens sooner happened because they were woken. The owner sends a
// design and approves it with the passkey; both wake both workers, and each
// request is prepared once and made live once. Then the wake-up is lost (the
// listening connection is cut) and the regular look finds the request. While
// a worker holds the release lock a save says so, and a request list that
// cannot be read says that instead of showing none.
test('an approval wakes the staff worker, two workers run a request once, and a missed wake-up is found at the next look', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const { pool, review, realm } = f;
      assert.ok(review);
      const { tenantId, environmentId } = realm;
      const workers = [
        startStaffWorkerProcess(f, 600),
        startStaffWorkerProcess(f, 600),
      ];
      const browser = await launchStaffBrowser(f);
      review.onClose(() => browser.close());
      const { context, page } = await ownerPageFor(browser, f);
      const cookie = (await context.cookies(realm.erpOrigin)).find(
        (entry) => entry.name === '__Host-erp-session',
      );
      assert.ok(cookie);
      const session = await planningSessionFor(f, cookie.value);
      const { visit, builder, handle, actor } = session;
      const listening = async () =>
        (
          await pool.query<{ pid: number }>(
            `SELECT pid FROM pg_stat_activity
              WHERE query = 'LISTEN northstar_staff_review_requests'`,
          )
        ).rows.map((row) => row.pid);
      const eventually = async (
        fact: () => Promise<boolean>,
        what: string,
        seconds: number,
      ) => {
        const began = performance.now();
        while (!(await fact())) {
          assert.ok(
            performance.now() - began < seconds * 1000,
            what + ' within ' + String(seconds) + ' s',
          );
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        return Math.round(performance.now() - began) / 1000;
      };
      // Both workers have finished their first look and wait to be woken.
      await eventually(
        async () =>
          (await listening()).length === 2 &&
          workers.every((worker) => worker.output().includes('"reviews":[]')),
        'both staff workers did not start listening',
        60,
      );

      const design = async (label: string) => {
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: label,
          previewType: 'text',
        });
        const preview = await visit(builder, form);
        assert.equal(preview.status, 200, 'expected a preview of ' + label);
        form.set('previewSave', field(preview.html, 'previewSave'));
        return form;
      };
      const send = async (label: string) => {
        const form = await design(label);
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'expected a saved draft of ' + label);
        form.delete('previewSave');
        const token = field(saved.html, 'previewReview');
        form.set('previewReview', token);
        assert.match((await visit(builder, form)).html, /Sent for review/u);
        return token.split('.')[0]!;
      };
      const request = async (patch: string) =>
        (
          await pool.query<{ status: string; attempts: number }>(
            `SELECT status, attempts FROM platform.staff_customize_review_requests
              WHERE patch_id=$1`,
            [patch],
          )
        ).rows;

      // 1. The request wakes both workers; one of them prepares it, once.
      // A second claim shows at once as a second attempt, while either runs.
      const first = await send('Shelf note');
      const prepared = await eventually(
        async () => {
          const row = (await request(first))[0];
          assert.ok(
            (row?.attempts ?? 0) <= 1,
            'one waiting request was claimed by both staff workers',
          );
          return row?.status === 'PREPARED';
        },
        'the woken workers did not prepare the review',
        120,
      );
      assert.deepEqual(await request(first), [
        { status: 'PREPARED', attempts: 1 },
      ]);
      const outputs = () => workers.map((worker) => worker.output()).join('\n');
      await eventually(
        async () => count(outputs(), '"status":"PREPARED"') > 0,
        'no worker reported the preparation',
        10,
      );
      assert.equal(count(outputs(), '"status":"PREPARED"'), 1);
      const preparations = await pool.query(
        `SELECT FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, first],
      );
      assert.equal(preparations.rowCount, 1, 'one review was prepared twice');

      // 2. The owner approves on Decisions: live at once, not at the next
      // regular look 10 minutes later, and switched exactly once.
      const before = await readVerifiedServing(review.runtime, actor);
      assert.ok(before);
      await page.goto(realm.erpOrigin + '/');
      await openDecisionsFromAccount(page);
      await approveOnDecisions(page, 'New field Shelf note', true);
      const live = await eventually(
        async () =>
          (await readVerifiedServing(review.runtime, actor))?.fence !==
          before.fence,
        'the approval did not wake the staff worker: the change is not live',
        45,
      );
      t.diagnostic(
        `prepared ${String(prepared)} s after sending, live ${String(live)} s after approving`,
      );
      // Both workers saw the approval; let the slower one finish its pass.
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const switched = await pool.query(
        `SELECT FROM platform.release_activation_swap_receipts AS swap
           JOIN platform.release_approvals AS approval USING (activation_attempt_id)
           JOIN platform.release_activation_preparations AS prep USING (preparation_id)
          WHERE prep.staff_review_patch_id=$1`,
        [first],
      );
      assert.equal(switched.rowCount, 1, 'one approval was switched twice');
      assert.equal(
        (await readVerifiedServing(review.runtime, actor))?.fence,
        before.fence + 1,
      );
      assert.doesNotMatch(outputs(), /"status":"(?:FAILED|REFUSED|GAVE_UP)"/u);
      for (const worker of workers) await worker.stop();

      // 3. A missed wake-up. This worker looks by itself every 20 s; its
      // listening connection is cut just after a look, so nothing tells it
      // about the request sent now.
      const alone = startStaffWorkerProcess(f, 20);
      await eventually(
        async () =>
          (await listening()).length === 1 &&
          alone.output().includes('"reviews":[]'),
        'the lone staff worker did not start listening',
        60,
      );
      const second = await design('Dock note');
      await pool.query(
        'SELECT pg_terminate_backend(pid) FROM unnest($1::int[]) AS pid',
        [await listening()],
      );
      await eventually(
        async () => alone.output().includes('STAFF_REVIEW_LISTEN_LOST'),
        'the worker did not notice its lost connection',
        5,
      );
      const saved = await visit(builder, second);
      second.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      second.set('previewReview', token);
      assert.match((await visit(builder, second)).html, /Sent for review/u);
      const found = await eventually(
        async () => (await request(token.split('.')[0]!))[0]?.attempts === 1,
        'the regular look did not find the request the wake-up missed',
        60,
      );
      t.diagnostic(
        `a missed request was found ${String(found)} s after sending`,
      );
      // It listens again for the next one.
      await eventually(
        async () =>
          (await request(token.split('.')[0]!))[0]?.status === 'PREPARED' &&
          (await listening()).length === 1,
        'the worker did not listen again after the look',
        120,
      );
      await alone.stop();

      // 4. While a staff worker holds the release lock, a save waits 10 s and
      // then says so; it is no permission matter and nothing is stored.
      const stored = async () =>
        (
          await pool.query<{ n: string }>(
            'SELECT count(*)::text AS n FROM platform.customization_patches',
          )
        ).rows[0]!.n;
      const drafts = await stored();
      const held = await design('Bay note');
      const role = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field((await visit(builder)).html, 'previewBase'),
        previewLabel: 'Stock reader',
        previewRolePermission: ns + 'permission.inventory_transaction_read',
      });
      role.set(
        'previewSave',
        field((await visit(builder, role)).html, 'previewSave'),
      );
      const holder = await pool.connect();
      try {
        const key = [releaseScopeLockKey(realm)];
        await holder.query(
          'SELECT pg_advisory_lock(hashtextextended($1, 0))',
          key,
        );
        const answers = await Promise.all([
          visit(builder, held),
          visit(builder, role),
        ]);
        for (const answer of answers) {
          assert.doesNotMatch(answer.html, /Access denied/u);
          assert.ok(
            answer.html.includes(
              '<h2>Not saved</h2><p>' + BUSY + '</p><p>Nothing was saved.</p>',
            ),
            'a save under the held lock says: ' +
              (/<main[\s\S]{0,600}/u.exec(answer.html)?.[0] ?? answer.html),
          );
          assert.equal(answer.status, 409);
        }
        assert.equal(await stored(), drafts, 'a refused save stored a draft');
        await holder.query(
          'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
          key,
        );
      } finally {
        holder.release();
      }

      // 5. The author's request list cannot be read: the page says so.
      const status =
        'FUNCTION platform.staff_review_request_status(uuid,uuid,bytea,uuid)';
      await pool.query(`REVOKE EXECUTE ON ${status} FROM north_star_runtime`);
      try {
        const unread = await visit(builder);
        assert.equal(unread.status, 200);
        assert.match(
          unread.html,
          /<section class="panel" data-review-requests data-review-requests-unread [^>]*><h2>Your review requests<\/h2><p data-review-requests-stale role="status">Your review requests could not be read just now\./u,
        );
      } finally {
        await pool.query(`GRANT EXECUTE ON ${status} TO north_star_runtime`);
      }
      const readAgain = await visit(builder);
      assert.doesNotMatch(readAgain.html, /<section[^>]*requests-unread/u);
      assert.match(readAgain.html, /New field Shelf note/u);

      // 6. What may be called "being updated": only the two errors a go-live
      // causes, and a policy change only if the release moved as well.
      const log: string[] = [];
      const updating = goLiveProbe(review.runtime, actor, (line) =>
        log.push(line),
      );
      const now = (await readVerifiedServing(review.runtime, actor))!.fence;
      const policy = new ReadSnapshotPolicyChangedError('policy moved');
      const ask = (error: unknown, fence: number | null = now) =>
        updating({ error, where: 'page', fence });
      assert.equal(
        await ask(policy),
        false,
        'a role edit with no go-live was called an update',
      );
      assert.equal(await ask(policy, now - 1), true);
      assert.equal(
        await ask(
          new RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD'),
        ),
        true,
      );
      for (const refusal of [
        new RequestRuntimeViewRefusalError('UNSUPPORTED_RUNTIME_CAPABILITY'),
        Object.assign(new Error('permission denied'), { code: '42501' }),
        new Error('anything else'),
      ])
        assert.equal(
          await ask(refusal, now - 1),
          false,
          'a real refusal was called an update',
        );
      assert.equal(log.length, 6);
      assert.match(log[4]!, /^ERP_PAGE_FAILED .*42501/u);

      // 7. The loader names a moved release only after it read two different
      // ones. A pointer that stands still below a release this process already
      // heard of (a database restored under a running ERP) is no go-live, and
      // its page would otherwise say "being updated" for ever.
      const loading = async (service: PostgresRequestRuntimeViewService) => {
        const failure: unknown = await service.load(actor).then(
          () => null,
          (error: unknown) => error,
        );
        assert.ok(failure instanceof RequestRuntimeViewLoadError);
        return {
          code: failure.code,
          updating: await ask(
            new RequestRuntimeViewRefusalError(failure.code),
            null,
          ),
        };
      };
      const restored = new PostgresRequestRuntimeViewService(review.runtime);
      const { pointer } = await restored.load(actor);
      const id = '00000000-0000-4000-8000-000000000001' as MintedUuid;
      const ahead: ReleaseActivationInvalidationEvent = {
        activationAttemptId: id,
        deduplicationKey: 'go-live-wait-1',
        environmentId: actor.environmentId as MintedUuid,
        eventCode: ACTIVATION_INVALIDATION_EVENT_CODE,
        fence: 1_000_000,
        historyId: id,
        newReleaseId: id,
        oldReleaseId: null,
        outboxId: id,
        pointerId: pointer.pointerId as MintedUuid,
        schemaVersion: ACTIVATION_INVALIDATION_EVENT_VERSION,
        tenantId: actor.tenantId as MintedUuid,
      };
      await assert.rejects(restored.consumeInvalidation(actor, ahead), {
        code: 'INVALIDATION_AHEAD_OF_AUTHORITY',
      });
      assert.deepEqual(
        await loading(restored),
        { code: 'INVALIDATION_AHEAD_OF_AUTHORITY', updating: false },
        'a pointer that stands still was called an update',
      );
      // Every re-read finds a newer release than the one just loaded.
      let moves = 0;
      const moving = Object.create(review.runtime) as typeof review.runtime;
      moving.connect = (async () => {
        const client = await review.runtime.connect();
        return new Proxy(client, {
          get(target, name) {
            const value: unknown = Reflect.get(target, name, target);
            if (typeof value !== 'function') return value;
            if (name !== 'query')
              return (value as (...args: unknown[]) => unknown).bind(target);
            return async (...args: unknown[]) => {
              const result = (await (
                value as (...args: unknown[]) => Promise<unknown>
              ).apply(target, args)) as { rows?: Record<string, unknown>[] };
              for (const row of result.rows ?? [])
                if ('physical_fence' in row && !('artifact_kind' in row)) {
                  row.fence = String(Number(row.fence) + ++moves);
                }
              return result;
            };
          },
        });
      }) as typeof moving.connect;
      assert.deepEqual(
        await loading(new PostgresRequestRuntimeViewService(moving)),
        { code: 'POINTER_CHANGED_DURING_LOAD', updating: true },
      );
      assert.ok(moves > 1);
    },
    { drafts: true, deployed: true },
  );
});
