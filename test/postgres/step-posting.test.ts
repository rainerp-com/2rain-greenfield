// postgres-suite: postgres-287 (estimate 150 s)
/**
 * STEPS-2 (b), (c): one press takes the parts from stock, issues the invoice
 * and finishes the job, after the person read the same figures those buttons
 * show. All of it happens or none of it: no movement, no number, no invoice of
 * a refused list stays behind.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { Pool } from 'pg';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { besideOf, differences } from '../helpers/line-account-beside.js';
import { stepPostingWorld } from '../helpers/step-posting-world.js';

test('one press takes the parts, issues the invoice and finishes the job', async (t) => {
  const s = await stepPostingWorld('step-posting');
  const { review, confirm, newOrder, left } = s;
  await s.stock('10');
  const finish = (id: string) => review('work_order', 'finish', id);
  const nothing = (onHand: number) => ({
    stage: 'open',
    slips: [],
    invoices: [],
    onHand,
  });

  await t.test(
    'P1: the review shows the slip and the invoice as their own buttons do and leaves nothing; one yes does all of it, and the same request again does nothing more',
    async () => {
      const { id } = await newOrder('P1', [
        ['2', '120'],
        ['1', '30.5'],
      ]);
      const before = await s.written();
      const prepared = await finish(id);
      assert.ok(
        prepared.grant,
        JSON.stringify(
          prepared.review.actionLines?.map((line) => [
            line.outcome,
            String((line.refusal as Error | undefined)?.stack),
          ]),
        ),
      );
      const after = await s.written();
      assert.deepEqual(
        Object.keys(after).filter((name) => after[name] !== before[name]),
        // An approval of a rehearsal is written on its own connection and can
        // never be used: it is bound to a transaction that cannot commit.
        [
          'platform.inventory_document_grants',
          'platform.open_item_approval_grants',
        ],
      );
      assert.deepEqual(await left('P1', id), nothing(10), 'the review posted');
      const figures = prepared.review.actionLines!.flatMap((line) =>
        line.figures ? [line.figures] : [],
      );
      assert.equal(figures.length, 2);
      assert.match(figures[0]!.summary, /^Issue stock/u);
      assert.deepEqual(figures[0]!.rows.map((row) => row.slice(0, 3)).sort(), [
        ['Filter (FILTER-1)', 'Van one (VAN-1)', '1'],
        ['Filter (FILTER-1)', 'Van one (VAN-1)', '2'],
      ]);
      assert.match(figures[1]!.summary, /^Total CAD 150\.50/u);
      const key = randomUUID();
      const answers = [
        await confirm('work_order', 'finish', prepared, key),
        await confirm('work_order', 'finish', prepared, key),
      ];
      assert.deepEqual(
        answers.map(({ outcome }) => outcome),
        ['done', 'done'],
        JSON.stringify(answers.map(({ why }) => why)),
      );
      assert.deepEqual(await left('P1', id), {
        stage: 'done',
        slips: ['taken'],
        invoices: [['FN-000001', '150.5', 'open']],
        onHand: 7,
      });
      assert.deepEqual(
        answers[1]!.result!.capabilityResult,
        answers[0]!.result!.capabilityResult,
      );
    },
  );

  await t.test(
    'BATCH-263: after such a press the one count of a line and its page agree: all is taken, nothing is left to take, and the line is billed whole',
    async () => {
      const url = new URL(s.world.databaseUrl);
      url.username = 'north_star_runtime';
      const reader = new Pool({ connectionString: url.href, max: 1 });
      try {
        const { runtime } = s.world;
        const beside = (recordId: string) =>
          runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              besideOf(
                view,
                reader,
                lineStockPositionRead(runtime.queryGateway, reader),
                COMPANY,
                { entityId: `${NS}:entity.custom_work_order`, recordId },
              ),
          );
        const said = async (id: string) => {
          const both = await beside(id);
          assert.deepEqual(differences(both), []);
          return both.accounts.map((a) => [
            a.asked.quantity,
            a.out.quantity,
            a.toTake.quantity,
            'why' in a.billed ? a.billed.why : a.billed.quantity,
          ]);
        };
        await s.stock('3');
        const { id } = await newOrder('One count', [
          ['2', '20'],
          ['1', '5'],
        ]);
        const { outcome, why } = await confirm(
          'work_order',
          'finish',
          await finish(id),
        );
        assert.equal(outcome, 'done', why);
        assert.deepEqual(await said(id), [
          ['2', '2', '0', 'billedWhole'],
          ['1', '1', '0', 'billedWhole'],
        ]);
      } finally {
        await reader.end();
      }
    },
  );

  await t.test(
    'P2: two people finish two jobs over the last parts: one gets them, the other is told, and nothing of theirs stays',
    async () => {
      const [a, b] = [
        await newOrder('P2a', [['5', '10']]),
        await newOrder('P2b', [['5', '20']]),
      ];
      const [first, second] = [await finish(a.id), await finish(b.id)];
      const answers = await Promise.all([
        confirm('work_order', 'finish', first),
        confirm('work_order', 'finish', second),
      ]);
      assert.equal(
        answers.filter(({ outcome }) => outcome === 'done').length,
        1,
        JSON.stringify(answers.map(({ outcome, why }) => [outcome, why])),
      );
      const both = [await left('P2a', a.id), await left('P2b', b.id)];
      assert.deepEqual(both.map(({ stage }) => stage).sort(), ['done', 'open']);
      assert.deepEqual(
        both.find(({ stage }) => stage === 'open'),
        nothing(2),
        'a refused list left something behind',
      );
      const late = await finish(both[0]!.stage === 'open' ? a.id : b.id);
      assert.equal(late.grant, undefined, 'a yes nobody can carry out');
    },
  );

  await t.test(
    'P3: the price changes between the review and the press: nothing happens, and the refusal says of which step',
    async () => {
      const { id, lineIds } = await newOrder('P3', [['1', '40']]);
      const prepared = await finish(id);
      await s.press('work_order_lines', 'update', lineIds[0]!, {
        patch: { 'northstar.app:field.custom_work_order_lines_amount': '45' },
      });
      const refused = await confirm('work_order', 'finish', prepared);
      assert.deepEqual(
        await left('P3', id),
        nothing(2),
        'another amount than the person read was issued',
      );
      assert.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
      assert.match(refused.why!, /“Bill work order” would draft changed/u);
      const again = await finish(id);
      assert.match(
        again.review.actionLines!.at(-1)!.figures!.summary,
        /^Total CAD 45\.00/u,
      );
    },
  );

  await t.test(
    'P5: an automation and the assistant cannot press it, not even with the yes of a person: nothing is posted',
    async () => {
      const { id } = await newOrder('P5', [['1', '15']]);
      const prepared = await finish(id);
      assert.ok(prepared.grant);
      const { entry, operationGateway, operationMediation } = s.world.runtime;
      for (const channel of ['WORKFLOW', 'AGENT', 'SYSTEM', 'API'] as const) {
        await assert.rejects(
          entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: `${NS}:operation.custom_work_order_action_finish`,
                  input: prepared.input ?? null,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: prepared.grant ?? null,
                },
                operationMediation.issueInvocation(view, channel),
              ),
          ),
          channel,
        );
        assert.deepEqual(
          await left('P5', id),
          nothing(2),
          'posted without a person',
        );
      }
    },
  );

  await t.test(
    'P4: without the right to issue nothing is taken or drafted, the review says so, and no number is lost',
    async () => {
      const { id } = await newOrder('P4', [['1', '60']]);
      const held = await s.onHand();
      const prepared = await finish(id);
      assert.ok(prepared.grant);
      const counted = () =>
        s.count(
          'SELECT coalesce(sum(last_value),0) AS n FROM platform.open_item_number_counters',
        );
      const numbers = await counted();
      await s.revoke('custom_invoice_action_issue');
      const refused = await confirm('work_order', 'finish', prepared);
      assert.equal(
        refused.outcome,
        'MODULE_LINKED_STEP_REFUSED:permission',
        refused.why,
      );
      assert.deepEqual(
        await left('P4', id),
        nothing(held),
        'the parts are gone although the invoice was refused',
      );
      assert.equal(await counted(), numbers, 'a refused list used a number');
      const told = await finish(id);
      assert.equal(told.grant, undefined);
      assert.deepEqual(
        told.review.actionLines!.map(({ outcome }) => outcome),
        ['run', 'run', 'run', 'run', 'permission'],
      );
    },
  );
});
