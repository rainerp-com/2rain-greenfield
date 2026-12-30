"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-451 (estimate 294 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/platform-runtime/src/index.js");
const go_live_probe_js_1 = require("../../packages/postgres-provider/src/go-live-probe.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const verification_leftovers_js_1 = require("../../packages/postgres-provider/src/verification-leftovers.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const ns = 'northstar.app:';
const BUSY = 'Another change is being checked or made live, so this one could not be saved yet. Try again in a minute.';
/** Times `words` stands in `output`. */
const count = (output, words) => output.split(words).length - 1;
// GO-LIVE-WAIT-1. The deployment's staff ERP, identity and worker processes,
// with two workers that look for work by themselves only every 10 minutes:
// whatever happens sooner happened because they were woken. The owner sends a
// design and approves it with the passkey; both wake both workers, and each
// request is prepared once and made live once. Then the wake-up is lost (the
// listening connection is cut) and the regular look finds the request. While
// a worker holds the release lock a save says so, and a request list that
// cannot be read says that instead of showing none.
(0, node_test_1.default)('an approval wakes the staff worker, two workers run a request once, and a missed wake-up is found at the next look', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, review, realm } = f;
        strict_1.default.ok(review);
        const { tenantId, environmentId } = realm;
        const workers = [
            (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 600),
            (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 600),
        ];
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        review.onClose(() => browser.close());
        const { context, page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
        const cookie = (await context.cookies(realm.erpOrigin)).find((entry) => entry.name === '__Host-erp-session');
        strict_1.default.ok(cookie);
        const session = await (0, staff_planning_session_js_1.planningSessionFor)(f, cookie.value);
        const { visit, builder, handle, actor } = session;
        const listening = async () => (await pool.query(`SELECT pid FROM pg_stat_activity
              WHERE query = 'LISTEN northstar_staff_review_requests'`)).rows.map((row) => row.pid);
        const eventually = async (fact, what, seconds) => {
            const began = performance.now();
            while (!(await fact())) {
                strict_1.default.ok(performance.now() - began < seconds * 1000, what + ' within ' + String(seconds) + ' s');
                await new Promise((resolve) => setTimeout(resolve, 200));
            }
            return Math.round(performance.now() - began) / 1000;
        };
        // Both workers have finished their first look and wait to be woken.
        await eventually(async () => (await listening()).length === 2 &&
            workers.every((worker) => worker.output().includes('"reviews":[]')), 'both staff workers did not start listening', 60);
        const design = async (label) => {
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                previewLabel: label,
                previewType: 'text',
            });
            const preview = await visit(builder, form);
            strict_1.default.equal(preview.status, 200, 'expected a preview of ' + label);
            form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            return form;
        };
        const send = async (label) => {
            const form = await design(label);
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200, 'expected a saved draft of ' + label);
            form.delete('previewSave');
            const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
            form.set('previewReview', token);
            strict_1.default.match((await visit(builder, form)).html, /Sent for review/u);
            return token.split('.')[0];
        };
        const request = async (patch) => (await pool.query(`SELECT status, attempts FROM platform.staff_customize_review_requests
              WHERE patch_id=$1`, [patch])).rows;
        // 1. The request wakes both workers; one of them prepares it, once.
        // A second claim shows at once as a second attempt, while either runs.
        const first = await send('Shelf note');
        const prepared = await eventually(async () => {
            const row = (await request(first))[0];
            strict_1.default.ok((row?.attempts ?? 0) <= 1, 'one waiting request was claimed by both staff workers');
            return row?.status === 'PREPARED';
        }, 'the woken workers did not prepare the review', 120);
        strict_1.default.deepEqual(await request(first), [
            { status: 'PREPARED', attempts: 1 },
        ]);
        const outputs = () => workers.map((worker) => worker.output()).join('\n');
        await eventually(async () => count(outputs(), '"status":"PREPARED"') > 0, 'no worker reported the preparation', 10);
        strict_1.default.equal(count(outputs(), '"status":"PREPARED"'), 1);
        const preparations = await pool.query(`SELECT FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, first]);
        strict_1.default.equal(preparations.rowCount, 1, 'one review was prepared twice');
        // 2. The owner approves on Decisions: live at once, not at the next
        // regular look 10 minutes later, and switched exactly once.
        const before = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(before);
        await page.goto(realm.erpOrigin + '/');
        await (0, owner_clicks_designs_js_1.openDecisionsFromAccount)(page);
        await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, 'New field Shelf note', true);
        const live = await eventually(async () => (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor))?.fence !==
            before.fence, 'the approval did not wake the staff worker: the change is not live', 45);
        t.diagnostic(`prepared ${String(prepared)} s after sending, live ${String(live)} s after approving`);
        // Both workers saw the approval; let the slower one finish its pass.
        await new Promise((resolve) => setTimeout(resolve, 5000));
        const switched = await pool.query(`SELECT FROM platform.release_activation_swap_receipts AS swap
           JOIN platform.release_approvals AS approval USING (activation_attempt_id)
           JOIN platform.release_activation_preparations AS prep USING (preparation_id)
          WHERE prep.staff_review_patch_id=$1`, [first]);
        strict_1.default.equal(switched.rowCount, 1, 'one approval was switched twice');
        strict_1.default.equal((await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor))?.fence, before.fence + 1);
        strict_1.default.doesNotMatch(outputs(), /"status":"(?:FAILED|REFUSED|GAVE_UP)"/u);
        for (const worker of workers)
            await worker.stop();
        // 3. A missed wake-up. This worker looks by itself every 20 s; its
        // listening connection is cut just after a look, so nothing tells it
        // about the request sent now.
        const alone = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 20);
        await eventually(async () => (await listening()).length === 1 &&
            alone.output().includes('"reviews":[]'), 'the lone staff worker did not start listening', 60);
        const second = await design('Dock note');
        await pool.query('SELECT pg_terminate_backend(pid) FROM unnest($1::int[]) AS pid', [await listening()]);
        await eventually(async () => alone.output().includes('STAFF_REVIEW_LISTEN_LOST'), 'the worker did not notice its lost connection', 5);
        const saved = await visit(builder, second);
        second.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        second.set('previewReview', token);
        strict_1.default.match((await visit(builder, second)).html, /Sent for review/u);
        const found = await eventually(async () => (await request(token.split('.')[0]))[0]?.attempts === 1, 'the regular look did not find the request the wake-up missed', 60);
        t.diagnostic(`a missed request was found ${String(found)} s after sending`);
        // It listens again for the next one.
        await eventually(async () => (await request(token.split('.')[0]))[0]?.status === 'PREPARED' &&
            (await listening()).length === 1, 'the worker did not listen again after the look', 120);
        await alone.stop();
        // 4. While a staff worker holds the release lock, a save waits 10 s and
        // then says so; it is no permission matter and nothing is stored.
        const stored = async () => (await pool.query('SELECT count(*)::text AS n FROM platform.customization_patches')).rows[0].n;
        const drafts = await stored();
        const held = await design('Bay note');
        const role = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Stock reader',
            previewRolePermission: ns + 'permission.inventory_transaction_read',
        });
        role.set('previewSave', (0, staff_preview_client_js_1.field)((await visit(builder, role)).html, 'previewSave'));
        const holder = await pool.connect();
        try {
            const key = [(0, verification_leftovers_js_1.releaseScopeLockKey)(realm)];
            await holder.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', key);
            const answers = await Promise.all([
                visit(builder, held),
                visit(builder, role),
            ]);
            for (const answer of answers) {
                strict_1.default.doesNotMatch(answer.html, /Access denied/u);
                strict_1.default.ok(answer.html.includes('<h2>Not saved</h2><p>' + BUSY + '</p><p>Nothing was saved.</p>'), 'a save under the held lock says: ' +
                    (/<main[\s\S]{0,600}/u.exec(answer.html)?.[0] ?? answer.html));
                strict_1.default.equal(answer.status, 409);
            }
            strict_1.default.equal(await stored(), drafts, 'a refused save stored a draft');
            await holder.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', key);
        }
        finally {
            holder.release();
        }
        // 5. The author's request list cannot be read: the page says so.
        const status = 'FUNCTION platform.staff_review_request_status(uuid,uuid,bytea,uuid)';
        await pool.query(`REVOKE EXECUTE ON ${status} FROM north_star_runtime`);
        try {
            const unread = await visit(builder);
            strict_1.default.equal(unread.status, 200);
            strict_1.default.match(unread.html, /<section class="panel" data-review-requests data-review-requests-unread [^>]*><h2>Your review requests<\/h2><p data-review-requests-stale role="status">Your review requests could not be read just now\./u);
        }
        finally {
            await pool.query(`GRANT EXECUTE ON ${status} TO north_star_runtime`);
        }
        const readAgain = await visit(builder);
        strict_1.default.doesNotMatch(readAgain.html, /<section[^>]*requests-unread/u);
        strict_1.default.match(readAgain.html, /New field Shelf note/u);
        // 6. What may be called "being updated": only the two errors a go-live
        // causes, and a policy change only if the release moved as well.
        const log = [];
        const updating = (0, go_live_probe_js_1.goLiveProbe)(review.runtime, actor, (line) => log.push(line));
        const now = (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor)).fence;
        const policy = new request_context_js_1.ReadSnapshotPolicyChangedError('policy moved');
        const ask = (error, fence = now) => updating({ error, where: 'page', fence });
        strict_1.default.equal(await ask(policy), false, 'a role edit with no go-live was called an update');
        strict_1.default.equal(await ask(policy, now - 1), true);
        strict_1.default.equal(await ask(new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD')), true);
        for (const refusal of [
            new request_runtime_view_js_1.RequestRuntimeViewRefusalError('UNSUPPORTED_RUNTIME_CAPABILITY'),
            Object.assign(new Error('permission denied'), { code: '42501' }),
            new Error('anything else'),
        ])
            strict_1.default.equal(await ask(refusal, now - 1), false, 'a real refusal was called an update');
        strict_1.default.equal(log.length, 6);
        strict_1.default.match(log[4], /^ERP_PAGE_FAILED .*42501/u);
        // 7. The loader names a moved release only after it read two different
        // ones. A pointer that stands still below a release this process already
        // heard of (a database restored under a running ERP) is no go-live, and
        // its page would otherwise say "being updated" for ever.
        const loading = async (service) => {
            const failure = await service.load(actor).then(() => null, (error) => error);
            strict_1.default.ok(failure instanceof request_runtime_view_service_js_1.RequestRuntimeViewLoadError);
            return {
                code: failure.code,
                updating: await ask(new request_runtime_view_js_1.RequestRuntimeViewRefusalError(failure.code), null),
            };
        };
        const restored = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(review.runtime);
        const { pointer } = await restored.load(actor);
        const id = '00000000-0000-4000-8000-000000000001';
        const ahead = {
            activationAttemptId: id,
            deduplicationKey: 'go-live-wait-1',
            environmentId: actor.environmentId,
            eventCode: index_js_1.ACTIVATION_INVALIDATION_EVENT_CODE,
            fence: 1_000_000,
            historyId: id,
            newReleaseId: id,
            oldReleaseId: null,
            outboxId: id,
            pointerId: pointer.pointerId,
            schemaVersion: index_js_1.ACTIVATION_INVALIDATION_EVENT_VERSION,
            tenantId: actor.tenantId,
        };
        await strict_1.default.rejects(restored.consumeInvalidation(actor, ahead), {
            code: 'INVALIDATION_AHEAD_OF_AUTHORITY',
        });
        strict_1.default.deepEqual(await loading(restored), { code: 'INVALIDATION_AHEAD_OF_AUTHORITY', updating: false }, 'a pointer that stands still was called an update');
        // Every re-read finds a newer release than the one just loaded.
        let moves = 0;
        const moving = Object.create(review.runtime);
        moving.connect = (async () => {
            const client = await review.runtime.connect();
            return new Proxy(client, {
                get(target, name) {
                    const value = Reflect.get(target, name, target);
                    if (typeof value !== 'function')
                        return value;
                    if (name !== 'query')
                        return value.bind(target);
                    return async (...args) => {
                        const result = (await value.apply(target, args));
                        for (const row of result.rows ?? [])
                            if ('physical_fence' in row && !('artifact_kind' in row)) {
                                row.fence = String(Number(row.fence) + ++moves);
                            }
                        return result;
                    };
                },
            });
        });
        strict_1.default.deepEqual(await loading(new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(moving)), { code: 'POINTER_CHANGED_DURING_LOAD', updating: true });
        strict_1.default.ok(moves > 1);
    }, { drafts: true, deployed: true });
});
