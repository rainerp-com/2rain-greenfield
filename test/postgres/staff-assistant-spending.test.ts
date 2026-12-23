// postgres-suite: postgres-166 (estimate 150 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  assistantModelFrom,
  limitedModel,
  setStaffAssistantLimit,
} from '../../apps/api/src/staff-assistant.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import {
  estimateInputTokens,
  type ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import {
  assistantSpending,
  AssistantSpendingStop,
} from '../../packages/postgres-provider/src/assistant-spending.js';
import { ASSISTANT_HELPED_SENTENCE } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  asSelection,
  selectionModel,
  type TypedDocument,
} from '../helpers/new-record-proposal.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { PLAIN_PRICES, setLimit, spent } from '../helpers/staff-chat-client.js';
import {
  field,
  ownerSession,
  transport,
} from '../helpers/staff-preview-client.js';

const REQUEST = { system: 'made up', tools: [], conversation: [] };
const LONGEST = 100;
/** What one such call may cost at most, at a dollar a million tokens. */
const MOST = estimateInputTokens(REQUEST) + LONGEST;
const usage = {
  inputTokens: 30,
  outputTokens: 12,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
const visits = (label: string): TypedDocument => ({
  label,
  fieldType: 'number',
  document: { linesLabel: label + ' lines', valueLabel: 'Count' },
});

test('every call to the AI provider is counted against the company limit first, and a change the assistant helped to write says so', async () => {
  let runtime: Parameters<typeof assistantSpending>[0];
  let answers: TypedDocument = visits('Site visits');
  let told = 0;
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      runtime = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      const actor = await staffRequestEntry(runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      let calls = 0;
      let answer: () => Promise<void> = () => Promise.resolve();
      const counted = limitedModel(
        {
          modelId: 'made-up',
          async next(turn) {
            calls += 1;
            assert.equal(turn.maxOutputTokens, LONGEST);
            await answer();
            return { text: 'ok', toolCalls: [], stop: 'end', usage };
          },
        } satisfies ModelAdapter,
        PLAIN_PRICES,
        LONGEST,
        assistantSpending(runtime),
      )(actor, 'chat');
      const stopped = (reason: string) => (error: unknown) =>
        error instanceof AssistantSpendingStop && error.reason === reason;

      // 1. As installed: no limit, so no call, and the Builder says it.
      assert.equal(
        (await f.pool.query('SELECT 1 FROM platform.assistant_spending_limits'))
          .rowCount,
        0,
        'the installation opened the assistant',
      );
      await assert.rejects(
        counted.next(REQUEST),
        stopped('noLimit'),
        'a call was made without a limit',
      );
      const visit = transport(f, handle);
      const { builder } = previewPaths(f);
      const base = field((await visit(builder)).html, 'previewBase');
      const ask = () =>
        visit(
          builder,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: base,
            previewAsk: 'Visits, with a count on each line',
          }),
        );
      const refused = await ask();
      assert.equal(refused.status, 422);
      assert.match(refused.html, /no monthly spending limit is set/u);
      assert.equal(calls + told, 0, 'the model was called without a limit');
      assert.deepEqual(await spent(f), []);

      // 2. The runtime login cannot open it, nor read or change what is counted.
      for (const sql of [
        `INSERT INTO platform.assistant_spending_limits VALUES ('${tenantId}','${environmentId}',1,1000000,'mine')`,
        'SELECT * FROM platform.assistant_spending_limits',
        'UPDATE platform.assistant_spending_calls SET settled_micros=0',
        'DELETE FROM platform.assistant_spending_calls',
      ])
        for (const login of [runtime, f.review.approvals, f.review.verifier])
          await assert.rejects(login.query(sql), /permission denied/u, sql);
      for (const login of [f.review.approvals, f.review.verifier])
        await assert.rejects(
          login.query(
            "SELECT * FROM platform.assistant_spending_reserve($1,$2,$3,'chat','m',1)",
            [tenantId, environmentId, digest(handle)],
          ),
          /permission denied/u,
        );

      // 3. The installer's command, in dollars, opens it; another company
      // of the same database stays closed.
      const url = f.review.databaseUrl('postgres');
      assert.equal(
        await setStaffAssistantLimit(url, f.realm, '50', 'the ruling'),
        1,
      );
      const [limit] = (
        await f.pool.query(
          'SELECT environment_id, monthly_limit_micros::int AS micros, ruling FROM platform.assistant_spending_limits',
        )
      ).rows as unknown[];
      assert.deepEqual(limit, {
        environment_id: environmentId,
        micros: 50_000_000,
        ruling: 'the ruling',
      });
      for (const wrong of ['-1', '1e9', 'much', ''])
        await assert.rejects(setStaffAssistantLimit(url, f.realm, wrong, 'x'));
      await assert.rejects(setStaffAssistantLimit(url, f.realm, '1', ' '));

      // 4. Two calls at once, and room for one: one is made.
      await setLimit(f, 2 * MOST - 1);
      // Nobody can write a call while this is held, so both have to meet.
      const gate = await f.pool.connect();
      await gate.query('BEGIN');
      await gate.query(
        'LOCK TABLE platform.assistant_spending_calls IN SHARE MODE',
      );
      const settled = Promise.allSettled([
        counted.next(REQUEST),
        counted.next(REQUEST),
      ]);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const { rows } = await f.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%assistant_spending_reserve%' AND pid<>pg_backend_pid()",
        );
        if (rows.length === 2) break;
        assert.ok(Date.now() < deadline, 'the two calls did not meet');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await gate.query('COMMIT');
      gate.release();
      const outcomes = await settled;
      assert.equal(
        outcomes.filter((o) => o.status === 'fulfilled').length,
        1,
        'two calls shared the last of the limit',
      );
      assert.equal(calls, 1, 'the refused call was made');
      const lost = outcomes.find((o) => o.status === 'rejected');
      assert.ok(lost && stopped('limitReached')(lost.reason));
      assert.match(
        String((lost.reason as Error).message),
        /monthly spending limit .* is reached/u,
      );

      // 5. Settled with what it did cost, once; the rest is free again.
      assert.deepEqual(
        (await spent(f)).map((c) => [c.reserved, c.settled]),
        [[MOST, 42]],
      );
      answer = () => Promise.resolve();
      await counted.next(REQUEST);
      const {
        rows: [first],
      } = await f.pool.query<{ call_id: string }>(
        'SELECT call_id FROM platform.assistant_spending_calls ORDER BY started_at LIMIT 1',
      );
      await assert.rejects(
        f.pool.query(
          'UPDATE platform.assistant_spending_calls SET settled_micros=0 WHERE call_id=$1',
          [first!.call_id],
        ),
        /assistant\.spendingKept/u,
      );
      await assert.rejects(
        f.pool.query('DELETE FROM platform.assistant_spending_limits'),
        /assistant\.spendingKept/u,
      );

      // 6. A lost answer keeps counting in full; a refused request costs nothing.
      const failing = (name: string) => () =>
        Promise.reject(Object.assign(new Error('made up'), { name }));
      answer = failing('AnthropicAPIError(400)');
      await assert.rejects(counted.next(REQUEST), /made up/u);
      assert.equal((await spent(f)).at(-1)!.settled, 0);
      answer = failing('AnthropicModelError');
      await assert.rejects(counted.next(REQUEST), /made up/u);
      assert.equal(
        (await spent(f)).at(-1)!.settled,
        null,
        'a lost answer was counted as free',
      );
      const before = calls;
      answer = () => Promise.resolve();
      await assert.rejects(
        counted.next(REQUEST),
        stopped('limitReached'),
        'the lost answer was forgotten',
      );
      assert.equal(calls, before);

      // 7. Last month's spending is last month's; signed out, no call.
      await f.pool.query(
        `INSERT INTO platform.assistant_spending_calls (tenant_id, environment_id, month, principal_id, purpose, model_id, reserved_micros, started_at)
         VALUES ($1,$2,(date_trunc('month', now() AT TIME ZONE 'UTC') - interval '1 month')::date,$3,'chat','m',1000000000,now() - interval '40 days')`,
        [tenantId, environmentId, randomUUID()],
      );
      await setLimit(f, 20_000_000);
      await counted.next(REQUEST);
      const past = await ownerSession(f);
      const gone = await staffRequestEntry(runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(past),
        foreground: false,
      })).enter({});
      await f.pool.query(
        'UPDATE platform.staff_sessions SET revoked_at=now() WHERE application_digest=$1',
        [digest(past)],
      );
      await assert.rejects(
        assistantSpending(runtime).reserve(gone, {
          purpose: 'chat',
          modelId: 'm',
          mostMicros: 1,
        }),
      );

      // 8. The form the assistant filled in keeps its mark through Preview and
      // Save to the text the reviewer signs. The same form typed by hand has none.
      const save = async (record: TypedDocument, assisted: boolean) => {
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: base,
          previewLabel: record.label,
          previewType: record.fieldType,
          previewLines: record.document.linesLabel,
          previewValue: record.document.valueLabel,
          ...(assisted && { previewAssisted: 'yes' }),
        });
        const preview = await visit(builder, form);
        assert.equal(preview.status, 200, preview.html.slice(0, 500));
        assert.equal(
          /name="previewAssisted" value="yes"/u.test(preview.html),
          assisted,
          'the preview lost the mark',
        );
        assert.equal(/data-assistant-helped/u.test(preview.html), assisted);
        form.set('previewSave', field(preview.html, 'previewSave'));
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200);
        form.delete('previewSave');
        form.set('previewReview', field(saved.html, 'previewReview'));
        const sent = await visit(builder, form);
        assert.equal(sent.status, 200, sent.html.slice(0, 500));
        // The fixture's worker step may have run with the press already.
        await f.review!.prepareRequested();
        const { rows } = await f.pool.query<{
          patch: string;
          helped: boolean | null;
          diff: string;
        }>(
          `SELECT k.patch_id AS patch, k.assistant_helped AS helped, p.reviewed_diff AS diff
             FROM platform.customization_patches k JOIN platform.release_activation_preparations p
               ON p.staff_review_patch_id=k.patch_id WHERE k.payload::text LIKE '%' || encode($1::bytea, 'hex') || '%'`,
          [Buffer.from(record.document.linesLabel)],
        );
        assert.ok(rows[0], 'the worker prepared no review');
        return rows[0];
      };
      const proposed = await ask();
      assert.equal(proposed.status, 200, proposed.html.slice(0, 500));
      assert.equal(told, 1);
      assert.match(
        proposed.html,
        /name="previewAssisted" value="yes"/u,
        'the proposal has no mark',
      );
      const helped = await save(answers, true);
      assert.equal(helped.helped, true);
      assert.ok(
        helped.diff.startsWith(ASSISTANT_HELPED_SENTENCE),
        'the reviewer is not told',
      );
      // One review that adds storage at a time: this one makes room.
      await f.review.drafting.withdrawStaffReview(helped.patch, actor);
      await f.review.prepareRequested();
      answers = visits('Typed visits');
      const typed = await save(answers, false);
      assert.equal(typed.helped, null);
      assert.ok(
        !typed.diff.includes('assistant'),
        'a typed change says the assistant helped',
      );
    },
    {
      drafts: true,
      assistantModel: assistantModelFrom((actor) =>
        limitedModel(
          {
            modelId: 'made-up',
            next: async (turn) => {
              told += 1;
              return {
                ...(await selectionModel([asSelection(answers)]).next(
                  turn as never,
                )),
                stop: 'tools',
                usage,
              };
            },
          },
          PLAIN_PRICES,
          8_000,
          assistantSpending(runtime),
        )(actor, 'newRecord'),
      ),
    },
  );
});
