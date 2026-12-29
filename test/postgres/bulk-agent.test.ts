// postgres-suite: postgres-818 (estimate 240 s)
// BULK-1: the AI changes many records with one plan: the kept runs of the AI,
// the real gateway and the real database. The model is scripted.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import { createAssistantEndpoint } from '../../apps/api/src/assistant-endpoint.js';
import { createAssistantRuns } from '../../apps/api/src/assistant-runs.js';
import { startBulkWorker } from '../../apps/api/src/bulk-worker.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/index.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  NS,
  withAgentWorlds,
} from '../agent/agent-world.js';
import { f, ids, op, purchaseOrder, q } from '../agent/arrange.js';

const COOKIE = 'northstar-demo-actor=manager';
const PRICE = f('item_price_cad');
type Card = Record<string, unknown>;
type Result = Record<string, unknown>;

test('the AI changes many records at once', async (t) => {
  await withAgentWorlds('bulk-agent', async (worlds) => {
    const world = await worlds.fresh('bulk');
    const { runtime } = world;
    const working = rolePool(
      world.databaseUrl,
      'north_star_workflow_worker',
      8,
    );
    const troubles: unknown[] = [];
    const onTrouble = (error: unknown) => void troubles.push(error);
    /** What the model asks for next, from the results of its tools so far. */
    let think: (results: readonly Result[]) => unknown[] | string = () => '';
    let asked = 0;
    const model: ModelAdapter = {
      modelId: 'made-up',
      next({ conversation }) {
        asked += 1;
        const last = conversation.findLastIndex(({ role }) => role === 'user');
        const said = think(
          conversation
            .slice(last)
            .flatMap((entry) =>
              entry.role === 'tool'
                ? entry.results.map(
                    ({ content }) => JSON.parse(content) as Result,
                  )
                : [],
            ),
        );
        return Promise.resolve({
          text: typeof said === 'string' ? said : '',
          toolCalls:
            typeof said === 'string'
              ? []
              : [
                  {
                    id: randomUUID(),
                    name: 'erp_plan',
                    input: { intents: said } as never,
                  },
                ],
          stop: typeof said === 'string' ? 'end' : 'tools',
          usage: {
            inputTokens: 100,
            outputTokens: 10,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        });
      },
    };
    const immediateEdits = firstPartyImmediateEdits();
    const runs = createAssistantRuns({
      runtime,
      workerPool: working,
      cookies: [COOKIE],
      immediateEdits,
      businessCalendar: BUSINESS_CALENDAR,
      model: () => Promise.resolve(model),
      pollMilliseconds: 50,
      onTrouble,
    });
    const endpoint = createAssistantEndpoint({
      runtime,
      immediateEdits,
      businessCalendar: BUSINESS_CALENDAR,
      model: () => Promise.resolve(model),
      company: () =>
        Promise.resolve({ companyId: COMPANY, label: 'Foothills Supply' }),
      runs,
    });
    const server = createServer((request, response) => {
      endpoint
        .handle(request, response, new URL(request.url!, 'http://local'))
        .catch((error: unknown) => {
          onTrouble(error);
          response.end();
        });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${String((server.address() as { port: number }).port)}`;
    const post = (action: string, body: object) =>
      fetch(`${url}/?assistant=${action}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-northstar-assistant': '1',
          origin: url,
          cookie: COOKIE,
        },
        body: JSON.stringify({ page: '', screen: null, ...body }),
      });
    /** One question to its end; a card that asks gets this answer. */
    const say = async (
      next: typeof think,
      yes: boolean | null = null,
    ): Promise<{ answer: string; cards: Card[]; asked: number }> => {
      think = next;
      asked = 0;
      const response = await post('ask', { text: 'go', startId: randomUUID() });
      assert.equal(response.status, 200);
      const cards: Card[] = [];
      let answer = '';
      let id = '';
      let rest = '';
      for await (const chunk of response.body!.pipeThrough(
        new TextDecoderStream(),
      )) {
        rest += chunk;
        const lines = rest.split('\n');
        rest = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line) as Card;
          if (event.type === 'conversation') id = String(event.id);
          if (event.type === 'answer') answer = String(event.text);
          if (event.type === 'plan') {
            cards.push(event);
            assert.notEqual(yes, null, 'nobody was to be asked');
            const decided = await post('decide', {
              conversation: id,
              planId: event.planId,
              digest: event.digest,
              approve: yes,
            });
            assert.ok(decided.ok, String(decided.status));
          }
        }
      }
      return { answer, cards, asked };
    };
    const once =
      (...intents: unknown[]) =>
      (results: readonly Result[]) =>
        results.length === 0 ? intents : JSON.stringify(results.at(-1));
    const bulkOf = (answer: string): Result => {
      const said = JSON.parse(answer) as {
        verification?: { bulk: Result; verified: boolean };
        bulk?: Result;
      };
      return said.verification?.bulk ?? said.bulk ?? said;
    };
    const parts = async (prefix: string, count: number) => {
      for (let from = 0; from < count; from += 4)
        await Promise.all(
          Array.from({ length: Math.min(4, count - from) }, (_, at) =>
            world.create('item', {
              name: `${prefix} ${String(from + at)}`,
              sku: `${prefix}-${String(from + at)}`,
              base_unit: 'EA',
              price_cad: '100',
            }),
          ),
        );
    };
    const prices = async (prefix: string) =>
      (await world.list(q('item_list')))
        .filter(({ values }) =>
          String(values[f('item_sku')]).startsWith(`${prefix}-`),
        )
        .map(({ values }) => String(values[PRICE]))
        .sort();
    const raise = (prefix: string, by: number | string = '1.05') => ({
      operationId: op('item_update'),
      selection: { queryId: q('item_list'), search: `${prefix}-` },
      change: {
        item_price_cad: {
          work: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: 'item_price_cad',
            right: by,
          },
        },
      },
    });
    const limits = runtime.entry.run({ headers: { cookie: COOKIE } }, (view) =>
      Promise.resolve(runtime.agentRuns!.limitsOf(view, COMPANY)),
    );

    try {
      await t.test('at once, and as many calls for 3 as for 60', async () => {
        await parts('FEW', 3);
        await parts('LOT', 60);
        const few = await say(once(raise('FEW')));
        const lot = await say(once(raise('LOT')));
        assert.deepEqual([few.asked, lot.asked], [2, 2], few.answer);
        assert.deepEqual(few.cards, []);
        const bulk = bulkOf(lot.answer);
        assert.deepEqual(
          [bulk.state, bulk.done, bulk.failed],
          ['done', 60, 0],
          lot.answer,
        );
        assert.deepEqual(await prices('LOT'), Array(60).fill('105'));
        assert.deepEqual(await prices('FEW'), Array(3).fill('105'));

        await t.test('one word puts it back', async () => {
          const back = await say(once({ job: bulk.job, turn: 'undo' }));
          assert.equal(bulkOf(back.answer).done, 60, back.answer);
          assert.deepEqual(await prices('LOT'), Array(60).fill('100'));
        });
      });

      await t.test(
        'a limit of the company asks, with number and examples',
        async () => {
          await parts('ASK', 8);
          const them = await limits;
          const limitId = await them.add({
            limitId: randomUUID(),
            kinds: ['bulk'],
            recordTypeIds: 'all',
            how: 'ask',
            when: 'always',
            above: null,
          } as never);
          try {
            const no = await say(once(raise('ASK')), false);
            assert.equal(no.cards.length, 1, no.answer);
            const card = JSON.stringify(no.cards[0]);
            assert.match(card, /8 of 8/u);
            assert.match(card, /ASK-\d|ASK \d/u);
            assert.match(card, /105/u);
            assert.deepEqual(await prices('ASK'), Array(8).fill('100'));
            const yes = await say(once(raise('ASK')), true);
            assert.equal(bulkOf(yes.answer).done, 8, yes.answer);
            assert.deepEqual(await prices('ASK'), Array(8).fill('105'));
            // One record is not many: this limit does not ask.
            const one = await say(
              once({
                operationId: op('item_update'),
                target: (await world.list(q('item_list'))).find(
                  ({ values }) => values[f('item_sku')] === 'ASK-0',
                )!.recordId,
                patch: { item_price_cad: '1' },
              }),
            );
            assert.deepEqual(one.cards, [], one.answer);
          } finally {
            await them.lift(limitId);
          }
        },
      );

      await t.test(
        'a status with money: one by one, a bad one by itself',
        async () => {
          const { cascade, notebook } = ids();
          for (const quantity of ['1', '2', '3'])
            await purchaseOrder(
              world,
              cascade,
              [{ item: notebook, quantity, price: '10' }],
              false,
            );
          await purchaseOrder(world, cascade, [], false);
          const release = await say(
            once({
              operationId: op('purchase_order_release'),
              selection: {
                queryId: q('purchase_order_list'),
                filters: [
                  {
                    fieldId: f('purchase_order_state'),
                    value: `${NS}:option.purchase_order_state_draft`,
                  },
                ],
              },
            }),
          );
          const bulk = bulkOf(release.answer);
          assert.deepEqual(
            [bulk.state, bulk.done, bulk.failed],
            ['done', 3, 1],
            release.answer,
          );
          assert.ok(
            (bulk.reasons as { why: string }[])[0]!.why.length > 10,
            release.answer,
          );
        },
      );

      await t.test('more than twelve steps in one plan', async () => {
        const many = await say(
          once(
            ...Array.from({ length: 15 }, (_, index) => ({
              operationId: op('item_create'),
              values: {
                item_name: `Step ${String(index)}`,
                item_sku: `STEP-${String(index)}`,
                item_base_unit: 'EA',
                item_price_cad: '1',
              },
            })),
          ),
        );
        assert.equal((await prices('STEP')).length, 15, many.answer);
      });

      await t.test('a job goes on when nobody waits for it', async () => {
        await parts('BG', 30);
        const { job } = await runtime.entry.run(
          { headers: { cookie: COOKIE } },
          async (view) => {
            const preview = await runtime.bulkJobs.prepare(view, COMPANY, {
              operationId: op('item_update'),
              queryId: q('item_list'),
              list: {
                list: { search: 'BG-' },
              },
              change: { [PRICE]: { set: '7' } },
            });
            await runtime.bulkJobs.begin(
              view,
              COMPANY,
              preview.job.jobId,
              randomUUID(),
            );
            return preview;
          },
        );
        const worker = startBulkWorker({
          runtime,
          workerPool: working,
          cookies: [COOKIE],
          pollMilliseconds: 50,
          onTrouble,
        });
        try {
          for (let tries = 0; ; tries += 1) {
            const now = await runtime.entry.run(
              { headers: { cookie: COOKIE } },
              (view) => runtime.bulkJobs.look(view, COMPANY, job.jobId),
            );
            if (now.state === 'done') break;
            assert.ok(tries < 300, JSON.stringify([now, troubles.map(String)]));
            await new Promise((done) => setTimeout(done, 100));
          }
        } finally {
          await worker.close();
        }
        assert.deepEqual(await prices('BG'), Array(30).fill('7'));
      });

      await t.test('what cannot be done is said, and nothing is', async () => {
        for (const [intents, words] of [
          [[raise('NONE')], /no record of the list/u],
          [[raise('FEW'), raise('LOT')], /a plan of its own/u],
          [
            [
              {
                ...raise('FEW'),
                selection: {
                  queryId: q('item_list'),
                  conditions: [{ fieldId: 'colour', is: 'filled' }],
                },
              },
            ],
            /that the list shows/u,
          ],
          [[{ job: randomUUID(), turn: 'stop' }], /not there, or not yours/u],
        ] as const)
          assert.match((await say(once(...intents))).answer, words);
      });
      assert.deepEqual(troubles.map(String), []);
    } finally {
      endpoint.close();
      await runs.close();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await working.end();
      await world.close();
    }
  });
});
