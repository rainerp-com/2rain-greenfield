"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-440 (estimate 299 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_assistant_js_1 = require("../../apps/api/src/staff-assistant.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const assistant_spending_js_1 = require("../../packages/postgres-provider/src/assistant-spending.js");
const release_diff_binding_js_1 = require("../../packages/postgres-provider/src/release-diff-binding.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const new_record_proposal_js_1 = require("../helpers/new-record-proposal.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_chat_client_js_1 = require("../helpers/staff-chat-client.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const REQUEST = { system: 'made up', tools: [], conversation: [] };
const LONGEST = 100;
/** What one such call may cost at most, at a dollar a million tokens. */
const MOST = (0, index_js_1.estimateInputTokens)(REQUEST) + LONGEST;
const usage = {
    inputTokens: 30,
    outputTokens: 12,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
};
const visits = (label) => ({
    label,
    fieldType: 'number',
    document: { linesLabel: label + ' lines', valueLabel: 'Count' },
});
(0, node_test_1.default)('every call to the AI provider is counted against the company limit first, and a change the assistant helped to write says so', async () => {
    let runtime;
    let answers = visits('Site visits');
    let told = 0;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        runtime = f.review.runtime;
        const { tenantId, environmentId } = f.realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const actor = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        let calls = 0;
        let answer = () => Promise.resolve();
        const countedFor = (person) => (0, staff_assistant_js_1.limitedModel)({
            modelId: 'made-up',
            async next(turn) {
                calls += 1;
                strict_1.default.equal(turn.maxOutputTokens, LONGEST);
                await answer();
                return { text: 'ok', toolCalls: [], stop: 'end', usage };
            },
        }, staff_chat_client_js_1.PLAIN_PRICES, LONGEST, (0, assistant_spending_js_1.assistantSpending)(runtime))(person, 'newRecord');
        const counted = countedFor(actor);
        const stopped = (reason) => (error) => error instanceof assistant_spending_js_1.AssistantSpendingStop && error.reason === reason;
        // 1. As installed: no limit, so no call, and the Builder says it.
        strict_1.default.equal((await f.pool.query('SELECT 1 FROM platform.assistant_spending_limits'))
            .rowCount, 0, 'the installation opened the assistant');
        await strict_1.default.rejects(counted.next(REQUEST), stopped('noLimit'), 'a call was made without a limit');
        const visit = (0, staff_preview_client_js_1.transport)(f, handle);
        const { builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
        let base = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
        const ask = () => visit(builder, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: base,
            previewAsk: 'Visits, with a count on each line',
        }));
        const refused = await ask();
        strict_1.default.equal(refused.status, 422);
        strict_1.default.match(refused.html, /no monthly spending limit is set/u);
        strict_1.default.equal(calls + told, 0, 'the model was called without a limit');
        strict_1.default.deepEqual(await (0, staff_chat_client_js_1.spent)(f), []);
        // 2. The runtime login cannot open it, nor read or change what is counted.
        for (const sql of [
            `INSERT INTO platform.assistant_spending_limits VALUES ('${tenantId}','${environmentId}',1,1000000,'mine')`,
            'SELECT * FROM platform.assistant_spending_limits',
            'UPDATE platform.assistant_spending_calls SET settled_micros=0',
            'DELETE FROM platform.assistant_spending_calls',
        ])
            for (const login of [runtime, f.review.approvals, f.review.verifier])
                await strict_1.default.rejects(login.query(sql), /permission denied/u, 'a service reached what only the installer may: ' + sql);
        for (const login of [f.review.approvals, f.review.verifier])
            await strict_1.default.rejects(login.query("SELECT * FROM platform.assistant_spending_reserve($1,$2,$3,'chat','m',1)", [tenantId, environmentId, (0, staff_protocol_js_1.digest)(handle)]), /permission denied/u);
        // Another company of the same database: its limit opens nothing here,
        // and what it spent (below) is not counted here.
        const elsewhere = await (0, staff_chat_client_js_1.anotherEnvironment)(f, 'other');
        await (0, staff_chat_client_js_1.setLimit)(elsewhere, 1_000_000_000);
        await (0, staff_chat_client_js_1.setChat)(elsewhere, true);
        await f.pool.query(`INSERT INTO platform.assistant_spending_calls (tenant_id, environment_id, month, principal_id, purpose, model_id, reserved_micros, started_at)
         VALUES ($1,$2,date_trunc('month', now() AT TIME ZONE 'UTC')::date,$3,'chat','m',900000000,now())`, [tenantId, elsewhere.realm.environmentId, (0, node_crypto_1.randomUUID)()]);
        await strict_1.default.rejects(counted.next(REQUEST), stopped('noLimit'), "another company's limit opened this one");
        // 3. The installer's command, in dollars, opens it.
        const url = f.review.databaseUrl('postgres');
        strict_1.default.equal(await (0, staff_assistant_js_1.setStaffAssistantLimit)(url, f.realm, '50', 'the ruling'), 1);
        const [limit] = (await f.pool.query('SELECT environment_id, monthly_limit_micros::int AS micros, ruling FROM platform.assistant_spending_limits WHERE environment_id=$1', [environmentId])).rows;
        strict_1.default.deepEqual(limit, {
            environment_id: environmentId,
            micros: 50_000_000,
            ruling: 'the ruling',
        });
        for (const wrong of ['-1', '1e9', 'much', ''])
            await strict_1.default.rejects((0, staff_assistant_js_1.setStaffAssistantLimit)(url, f.realm, wrong, 'x'));
        await strict_1.default.rejects((0, staff_assistant_js_1.setStaffAssistantLimit)(url, f.realm, '1', ' '));
        // 4. Two calls at once, and room for one: one is made.
        await (0, staff_chat_client_js_1.setLimit)(f, 2 * MOST - 1);
        // Nobody can write a call while this is held, so both have to meet.
        const gate = await f.pool.connect();
        await gate.query('BEGIN');
        await gate.query('LOCK TABLE platform.assistant_spending_calls IN SHARE MODE');
        // Two people: one sign-in's calls already wait for each other.
        const colleague = await (0, staff_preview_client_js_1.sessionFor)(f, await (0, staff_other_approver_js_1.anotherApprover)(f.pool, f.realm, 'Colleague'));
        const second = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(colleague),
            foreground: false,
        })).enter({});
        // The provider answers only once the other call was decided: a call that
        // is settled already would rightly have made room again.
        let answered;
        const open = new Promise((resolve) => (answered = resolve));
        answer = () => open;
        const both = [counted.next(REQUEST), countedFor(second).next(REQUEST)];
        const settled = Promise.allSettled(both);
        try {
            const deadline = Date.now() + 10_000;
            for (;;) {
                const { rowCount } = await f.pool.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%assistant_spending_reserve%' AND pid<>pg_backend_pid()");
                if (rowCount === 2)
                    break;
                strict_1.default.ok(Date.now() < deadline, 'the two calls did not meet');
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
        }
        finally {
            await gate.query('COMMIT');
            gate.release();
        }
        await Promise.race([
            ...both.map((one) => one.catch(() => undefined)),
            new Promise((resolve) => setTimeout(resolve, 5_000)),
        ]);
        answered();
        const outcomes = await settled;
        strict_1.default.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1, 'two calls shared the last of the limit');
        strict_1.default.equal(calls, 1, 'the refused call was made');
        const lost = outcomes.find((o) => o.status === 'rejected');
        strict_1.default.ok(lost && stopped('limitReached')(lost.reason));
        strict_1.default.match(String(lost.reason.message), /monthly spending limit .* is reached/u);
        // 5. Settled with what it did cost, once; the rest is free again.
        strict_1.default.deepEqual((await (0, staff_chat_client_js_1.spent)(f)).map((c) => [c.reserved, c.settled]), [[MOST, 42]]);
        answer = () => Promise.resolve();
        await counted.next(REQUEST);
        const { rows: [first], } = await f.pool.query('SELECT call_id FROM platform.assistant_spending_calls ORDER BY started_at LIMIT 1');
        await strict_1.default.rejects(f.pool.query('UPDATE platform.assistant_spending_calls SET settled_micros=0 WHERE call_id=$1', [first.call_id]), /assistant\.spendingKept/u);
        await strict_1.default.rejects(f.pool.query('DELETE FROM platform.assistant_spending_limits'), /assistant\.spendingKept/u);
        // 6. A lost answer keeps counting in full; a refused request costs nothing.
        const failing = (name) => () => Promise.reject(Object.assign(new Error('made up'), { name }));
        answer = failing('AnthropicAPIError(400)');
        await strict_1.default.rejects(counted.next(REQUEST), /made up/u);
        strict_1.default.equal((await (0, staff_chat_client_js_1.spent)(f)).at(-1).settled, 0);
        answer = failing('AnthropicModelError');
        await strict_1.default.rejects(counted.next(REQUEST), /made up/u);
        strict_1.default.equal((await (0, staff_chat_client_js_1.spent)(f)).at(-1).settled, null, 'a lost answer was counted as free');
        const before = calls;
        answer = () => Promise.resolve();
        await strict_1.default.rejects(counted.next(REQUEST), stopped('limitReached'), 'the lost answer was forgotten');
        strict_1.default.equal(calls, before);
        // 7. Last month's spending is last month's; signed out, no call.
        await f.pool.query(`INSERT INTO platform.assistant_spending_calls (tenant_id, environment_id, month, principal_id, purpose, model_id, reserved_micros, started_at)
         VALUES ($1,$2,(date_trunc('month', now() AT TIME ZONE 'UTC') - interval '1 month')::date,$3,'chat','m',1000000000,now() - interval '40 days')`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)()]);
        await (0, staff_chat_client_js_1.setLimit)(f, 20_000_000);
        await counted.next(REQUEST);
        const past = await (0, staff_preview_client_js_1.ownerSession)(f);
        const gone = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(past),
            foreground: false,
        })).enter({});
        await f.pool.query('UPDATE platform.staff_sessions SET revoked_at=now() WHERE application_digest=$1', [(0, staff_protocol_js_1.digest)(past)]);
        await strict_1.default.rejects((0, assistant_spending_js_1.assistantSpending)(runtime).reserve(gone, {
            purpose: 'chat',
            modelId: 'm',
            mostMicros: 1,
        }));
        // 8. The form the assistant filled in keeps its mark through Preview and
        // Save to the text the reviewer signs. The same form typed by hand has none.
        const save = async (record, assisted) => {
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: base,
                previewLabel: record.label,
                previewType: record.fieldType,
                previewLines: record.document.linesLabel,
                previewValue: record.document.valueLabel,
                ...(assisted && { previewAssisted: 'yes' }),
            });
            const preview = await visit(builder, form);
            strict_1.default.equal(preview.status, 200, preview.html.slice(0, 500));
            strict_1.default.equal(/name="previewAssisted" value="yes"/u.test(preview.html), assisted, 'the preview lost the mark');
            strict_1.default.equal(/data-assistant-helped/u.test(preview.html), assisted);
            form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200);
            form.delete('previewSave');
            form.set('previewReview', (0, staff_preview_client_js_1.field)(saved.html, 'previewReview'));
            const sent = await visit(builder, form);
            strict_1.default.equal(sent.status, 200, sent.html.slice(0, 500));
            // The fixture's worker step may have run with the press already.
            await f.review.prepareRequested();
            const { rows } = await f.pool.query(`SELECT p.preparation_id AS preparation, k.assistant_helped AS helped, p.reviewed_diff AS diff
             FROM platform.customization_patches k JOIN platform.release_activation_preparations p
               ON p.staff_review_patch_id=k.patch_id WHERE k.payload::text LIKE '%' || encode($1::bytea, 'hex') || '%'`, [Buffer.from(record.document.linesLabel)]);
            strict_1.default.ok(rows[0], 'the worker prepared no review');
            return rows[0];
        };
        base = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
        const proposed = await ask();
        strict_1.default.equal(proposed.status, 200, proposed.html.slice(0, 500));
        strict_1.default.equal(told, 1);
        strict_1.default.match(proposed.html, /name="previewAssisted" value="yes"/u, 'the proposal has no mark');
        const helped = await save(answers, true);
        strict_1.default.equal(helped.helped, true);
        strict_1.default.ok(helped.diff.startsWith(release_diff_binding_js_1.ASSISTANT_HELPED_SENTENCE), 'the reviewer is not told');
        // 9. Another person signs that text, the verifier builds it again from
        // the stored mark, and the change goes live.
        const signed = await f.review.approve(helped.preparation, actor.principalId);
        strict_1.default.notEqual(signed.approver, actor.principalId);
        const live = await f.review.activations();
        strict_1.default.deepEqual(live.map((one) => one.status), ['SWAPPED_VERIFIED'], JSON.stringify(live));
        base = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
        answers = visits('Typed visits');
        const typed = await save(answers, false);
        strict_1.default.equal(typed.helped, null);
        strict_1.default.ok(!typed.diff.includes('assistant'), 'a typed change says the assistant helped');
    }, {
        drafts: true,
        assistantModel: (0, staff_assistant_js_1.assistantModelFrom)((actor) => (0, staff_assistant_js_1.limitedModel)({
            modelId: 'made-up',
            next: async (turn) => {
                told += 1;
                return {
                    ...(await (0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(answers)]).next(turn)),
                    stop: 'tools',
                    usage,
                };
            },
        }, staff_chat_client_js_1.PLAIN_PRICES, 8_000, (0, assistant_spending_js_1.assistantSpending)(runtime))(actor, 'newRecord')),
    });
});
