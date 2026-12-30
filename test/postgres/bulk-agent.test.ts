// postgres-suite: postgres-889 (estimate 300 s)
// BULK-1: the AI changes many records with one plan: the kept runs of the AI,
// the real gateway and the real database. The model is scripted.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import pg from 'pg';

import { createAssistantEndpoint } from '../../apps/api/src/assistant-endpoint.js';
import { createAssistantRuns } from '../../apps/api/src/assistant-runs.js';
import { startBulkWorker } from '../../apps/api/src/bulk-worker.js';
import { derivedStateFieldId } from '../../packages/canonical-model/src/board.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/index.js';
import {
  BULK_SAYS,
  BulkJobs,
} from '../../packages/postgres-provider/src/bulk-jobs.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { bulkRelease, CLAIM } from '../helpers/bulk-fixture.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  NS,
  withAgentWorlds,
} from '../agent/agent-world.js';
import { f, ids, onHand, op, openingStock, q } from '../agent/arrange.js';
import {
  barrelLine,
  barrelOrder,
  barrelOrders,
  ORDER_TYPE,
  PLACE,
} from '../helpers/barrel-orders.js';
import { ACCOUNTS, firstOf } from '../helpers/monthly-books-world.js';
import { supplierTypes } from '../helpers/monthly-books-designs.js';

const COOKIE = 'northstar-demo-actor=manager';
const PRICE = f('item_price_cad');
type Card = Record<string, unknown>;
type Result = Record<string, unknown>;
/** A supplier's bill of the company's own making, booked when it is issued. */
const BILL = 'custom_office_bill';

/** The books of the company are open, so that a bill can be issued. */
async function openBooks(databaseUrl: string, scope: readonly string[]) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [...scope],
    );
    await client.query(
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    );
    await client.query(
      'SELECT north_star_internal.ledger_set_books_start($1,$2)',
      [COMPANY, firstOf(-8)],
    );
    for (const [code, kind, label] of ACCOUNTS)
      await client.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [COMPANY, randomUUID(), code, `northstar.ledger:role.${kind}`, label],
      );
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }
}

test('the AI changes many records at once', async (t) => {
  await withAgentWorlds('bulk-agent', async (worlds) => {
    const world = await worlds.fresh(
      'bulk',
      bulkRelease([...barrelOrders, supplierTypes()]),
    );
    const { runtime } = world;
    await openBooks(world.databaseUrl, [
      runtime.identity.tenantId,
      runtime.identity.environmentId,
    ]);
    const bulkJobs = runtime.bulkJobs!;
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
    /** What the books say is owed to suppliers, and in how many entries. */
    const owed = async () => {
      const pool = new pg.Pool({
        connectionString: world.databaseUrl,
        max: 1,
      });
      try {
        const { rows } = await pool.query<{ entries: number; cents: number }>(
          `SELECT count(DISTINCT l.entry_id)::int AS entries,sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::int AS cents
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 AND a.kind_role_id='northstar.ledger:role.payable'`,
          [COMPANY],
        );
        return rows[0]!;
      } finally {
        await pool.end();
      }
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
            world.invoke('item_create', {
              recordId: randomUUID(),
              values: {
                [f('item_name')]: `${prefix} ${String(from + at)}`,
                [f('item_sku')]: `${prefix}-${String(from + at)}`,
                [f('item_base_unit')]: 'EA',
                [PRICE]: '100',
              },
              relations: {},
            }),
          ),
        );
    };
    /** Parts belong to every company, so their list names none. */
    const items = async () => {
      const rows: SemanticRecordDto[] = [];
      let cursor: string | null = null;
      do {
        const page: SemanticQueryResultEnvelope = await runtime.entry.run(
          { headers: { cookie: COOKIE } },
          (view) =>
            runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: q('item_list'),
              arguments: {
                includeArchived: false,
                list: {
                  cursor,
                  matchMode: 'substring',
                  pageSize: 100,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [],
                },
              },
            }),
        );
        rows.push(...page.records);
        cursor = page.listCoverage?.nextCursor ?? null;
      } while (cursor);
      return rows;
    };
    const prices = async (prefix: string) =>
      (await items())
        .filter(({ values }) =>
          String(values[f('item_sku')]).startsWith(`${prefix}-`),
        )
        // As it is, however many places the field keeps.
        .map(({ values }) => String(Number(values[PRICE])))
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
      await t.test(
        'at once, and as many calls for 3 as for 60',
        async (step) => {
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
          // BOOKS-PROOF-1: one proof for one job, and none without one.
          const proofPool = new pg.Pool({
            connectionString: world.databaseUrl,
            max: 1,
          });
          const { rows: proofs } = await proofPool.query<{
            how: string;
            n: number;
          }>(
            `SELECT t.under->>'how' AS how,count(y.*)::int AS n FROM platform.agent_trail t
               JOIN platform.agent_trail_ties y USING (tenant_id,environment_id,proof_id)
              WHERE t.proof_id=$1 OR t.under->>'how'='notWritten' GROUP BY t.proof_id,1`,
            [bulk.job],
          );
          await proofPool.end();
          assert.equal(proofs.length, 1);
          assert.equal(proofs[0]!.how, 'alone');
          // The first of its records, a few where they run side by side.
          assert.ok(proofs[0]!.n >= 1 && proofs[0]!.n < 60);

          await step.test('one word puts it back', async () => {
            const back = await say(once({ job: bulk.job, turn: 'undo' }));
            assert.equal(bulkOf(back.answer).done, 60, back.answer);
            assert.deepEqual(await prices('LOT'), Array(60).fill('100'));
          });
        },
      );

      await t.test(
        'a limit of the company asks, with number and examples',
        async () => {
          await parts('ZASK', 8);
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
            const no = await say(once(raise('ZASK')), false);
            assert.equal(no.cards.length, 1, no.answer);
            const card = JSON.stringify(no.cards[0]);
            assert.match(card, /8 of 8/u);
            assert.match(card, /ZASK-\d|ZASK \d/u);
            assert.match(card, /105/u);
            assert.deepEqual(await prices('ZASK'), Array(8).fill('100'));
            const yes = await say(once(raise('ZASK')), true);
            assert.equal(bulkOf(yes.answer).done, 8, yes.answer);
            assert.deepEqual(await prices('ZASK'), Array(8).fill('105'));
            // One record is not many: this limit does not ask.
            const one = await say(
              once({
                operationId: op('item_update'),
                target: (await items()).find(
                  ({ values }) => values[f('item_sku')] === 'ZASK-0',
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
          const { cascade } = ids();
          for (const pieces of ['1', '2', '3', '4'])
            await barrelOrder(world, cascade, [{ pieces, price: '10' }]);
          const release = await say(
            once({
              operationId: op(PLACE),
              selection: {
                queryId: q(`${ORDER_TYPE}_list`),
                filters: [
                  {
                    fieldId: derivedStateFieldId(`${NS}:machine.${ORDER_TYPE}`),
                    value: `${NS}:state.${ORDER_TYPE}_draft`,
                  },
                ],
              },
            }),
          );
          const bulk = bulkOf(release.answer);
          assert.deepEqual(
            [bulk.state, bulk.done, bulk.failed],
            ['done', 4, 0],
            release.answer,
          );
          // Bills: each is issued and booked by itself, by its own review.
          const drafts: string[] = [];
          for (const price of ['100', '200', null]) {
            const { recordId } = await world.create(
              BILL,
              {
                name: `Bill of ${price ?? 'nothing'}`,
                currency: 'CAD',
                document_date: new Date(Date.now() - 86_400_000)
                  .toISOString()
                  .slice(0, 10),
              },
              { supplier: cascade },
            );
            // One of them has no line, so there is nothing to book.
            if (price)
              await world.create(
                `${BILL}_lines`,
                { line_number: '1', item: 'Board', amount: price },
                { parent: recordId },
              );
            drafts.push(recordId);
          }
          const issue = await say(
            once({
              operationId: op(`${BILL}_action_issue`),
              selection: {
                queryId: q(`${BILL}_list`),
                recordIds: drafts,
              },
            }),
          );
          const issued = bulkOf(issue.answer);
          assert.deepEqual(
            [issued.state, issued.done, issued.failed],
            ['done', 2, 1],
            issue.answer,
          );
          assert.ok(
            (issued.reasons as { why: string }[])[0]!.why.length > 10,
            issue.answer,
          );
          // The same words again: what was issued is not issued once more.
          const again = await say(
            once({
              operationId: op(`${BILL}_action_issue`),
              selection: {
                queryId: q(`${BILL}_list`),
                recordIds: drafts,
              },
            }),
          );
          const second = bulkOf(again.answer);
          // The engine of the bills says no to each of them by itself.
          assert.deepEqual(
            [second.state, second.done, second.failed],
            ['done', 0, 3],
            again.answer,
          );
          // Two bills, two entries, 300.00 owed: once each, not twice.
          assert.deepEqual(await owed(), { entries: 2, cents: 30_000 });
        },
      );

      await t.test(
        'what moves stock or binds is left when a line changed since',
        async () => {
          const { calgary, cascade, notebook } = ids();
          const as = <T>(
            work: (view: Parameters<typeof bulkJobs.look>[0]) => Promise<T>,
          ) => runtime.entry.run({ headers: { cookie: COOKIE } }, work);
          /** The job is looked at, one record gets another line, then the yes. */
          const job = async (
            local: string,
            type: string,
            records: readonly string[],
            change: () => Promise<unknown>,
          ) => {
            const preview = await as((view) =>
              bulkJobs.prepare(view, COMPANY, {
                operationId: op(local),
                queryId: q(`${type}_list`),
                list: {
                  [`${NS}:parameter.${type}_list_legal_entity_scope`]: COMPANY,
                },
                recordIds: records,
                change: {},
              }),
            );
            const { jobId } = preview.job;
            await change();
            await as((view) =>
              bulkJobs.begin(view, COMPANY, jobId, randomUUID()),
            );
            const now = await as((view) =>
              bulkJobs.advance(view, COMPANY, jobId, 60_000),
            );
            const [left] = await as((view) =>
              bulkJobs.records(view, COMPANY, jobId, ['skipped', 'failed']),
            );
            assert.deepEqual(
              [now.state, now.done, now.skipped, left?.recordId, left?.why],
              ['done', 1, 1, records[1], BULK_SAYS.changed],
              local,
            );
          };
          const orders: string[] = [];
          for (const pieces of ['1', '2'])
            orders.push(
              await barrelOrder(world, cascade, [{ pieces, price: '10' }]),
            );
          await job(PLACE, ORDER_TYPE, orders, () =>
            barrelLine(world, orders[1]!, '2', '400', '10'),
          );
          // A step that says itself what amount it is about.
          const claims: string[] = [];
          const part = (claim: string, number: string, amount: string) =>
            world.create(
              `${CLAIM}_lines`,
              { line_number: number, amount },
              { parent: claim },
            );
          for (const amount of ['10', '20']) {
            const { recordId } = await world.create(CLAIM, {
              name: `Changed ${amount}`,
            });
            await part(recordId, '1', amount);
            claims.push(recordId);
          }
          await job(`${CLAIM}_action_agree`, CLAIM, claims, () =>
            part(claims[1]!, '2', '400'),
          );
          await openingStock(world, notebook, calgary, '10');
          // A stock document: what is on hand is what was read.
          const line = (document: string, number: string, quantity: string) =>
            world.create(
              'inventory_transaction_line',
              {
                from_location_id: null,
                to_location_id: calgary,
                item_id: notebook,
                line_number: number,
                quantity,
                unit_id: 'EA',
              },
              { transaction: document },
            );
          const slips: string[] = [];
          for (const at of ['1', '2']) {
            const now = new Date().toISOString();
            const recordId = randomUUID();
            await world.create(
              'inventory_transaction',
              {
                actor_id: 'bulk',
                recorded_at: now,
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${NS}:option.inventory_transaction_state_draft`,
                effective_at: now,
                reason_code: 'COUNT',
                reason_narrative: `Found ${at}`,
                type: `${NS}:option.inventory_transaction_type_adjustment`,
              },
              {},
              recordId,
            );
            await line(recordId, '1', '3');
            slips.push(recordId);
          }
          const before = Number(await onHand(world, notebook, calgary));
          await job(
            'inventory_transaction_post',
            'inventory_transaction',
            slips,
            () => line(slips[1]!, '2', '400'),
          );
          assert.equal(
            Number(await onHand(world, notebook, calgary)),
            before + 3,
          );
        },
      );

      await t.test('a job that was begun is never told as failed', async () => {
        await parts('RUNS', 3);
        // The wait for it breaks: it is under way all the same.
        const { advance, begin } = BulkJobs.prototype;
        bulkJobs.advance = () => Promise.reject(new Error('broken'));
        const said = await say(once(raise('RUNS'))).finally(() => {
          Reflect.deleteProperty(bulkJobs, 'advance');
        });
        assert.doesNotMatch(said.answer, /"outcome":"failed"|broken/u);
        const bulk = bulkOf(said.answer);
        assert.deepEqual([bulk.state, bulk.done], ['running', 0], said.answer);
        await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) =>
          advance.call(bulkJobs, view, COMPANY, String(bulk.job), 60_000),
        );
        assert.deepEqual(await prices('RUNS'), Array(3).fill('105'));

        // The answer to the yes itself is lost, as when the server ends just
        // then: whoever takes the chat up finds the job by its key.
        await parts('LOST', 3);
        let begun = 0;
        bulkJobs.begin = async (...input) => {
          begun += 1;
          await begin.apply(bulkJobs, input);
          throw Object.assign(new Error('gone'), { code: 'ECONNRESET' });
        };
        const seen = troubles.length;
        const told = await say(once(raise('LOST'))).finally(() => {
          Reflect.deleteProperty(bulkJobs, 'begin');
        });
        assert.equal(begun, 1);
        assert.match(told.answer, /"outcome":"succeeded"/u);
        assert.doesNotMatch(told.answer, /"outcome":"failed"/u);
        const jobs = await runtime.entry.run(
          { headers: { cookie: COOKIE } },
          (view) => bulkJobs.mine(view, COMPANY),
        );
        const lost = jobs.find(({ state }) => state === 'running')!;
        await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) =>
          advance.call(bulkJobs, view, COMPANY, lost.jobId, 60_000),
        );
        // Once, not twice.
        assert.deepEqual(await prices('LOST'), Array(3).fill('105'));
        assert.deepEqual(troubles.splice(seen).map(String), ['Error: gone']);
      });

      await t.test(
        'the AI goes on with the rest, and never chooses again',
        async () => {
          await parts('REST', 130);
          const preview = await runtime.entry.run(
            { headers: { cookie: COOKIE } },
            async (view) => {
              const { job } = await bulkJobs.prepare(view, COMPANY, {
                operationId: op('item_update'),
                queryId: q('item_list'),
                list: { list: { search: 'REST-' } },
                change: {
                  [PRICE]: {
                    work: {
                      kind: 'arithmetic',
                      operator: 'multiply',
                      left: { kind: 'field', fieldId: PRICE },
                      right: { kind: 'decimalLiteral', value: '1.05' },
                    },
                  },
                },
              });
              await bulkJobs.begin(view, COMPANY, job.jobId, randomUUID());
              return bulkJobs.advance(view, COMPANY, job.jobId, 0);
            },
          );
          assert.ok(preview.done > 0 && preview.done < 130);
          const stop = await say(once({ job: preview.jobId, turn: 'stop' }));
          const { ways } = bulkOf(stop.answer);
          assert.match(String(ways), /"turn": "rest"/u);
          assert.match(String(ways), /"turn": "undo"/u);
          assert.match(String(ways), /Never select its records again/u);
          const rest = await say(once({ job: preview.jobId, turn: 'rest' }));
          assert.equal(
            bulkOf(rest.answer).done,
            130 - preview.done,
            rest.answer,
          );
          assert.deepEqual(await prices('REST'), Array(130).fill('105'));
        },
      );

      await t.test('an amount is that of all records together', async () => {
        const them = await limits;
        /** Claims of 900 each: none of them is above the limit. */
        const claims = async (name: string) => {
          for (const at of ['1', '2', '3']) {
            const { recordId } = await world.create(CLAIM, {
              name: `${name} ${at}`,
            });
            await world.create(
              `${CLAIM}_lines`,
              { line_number: '1', amount: '900' },
              { parent: recordId },
            );
          }
        };
        const agree = (name: string) => ({
          operationId: op(`${CLAIM}_action_agree`),
          selection: { queryId: q(`${CLAIM}_list`), search: `${name} ` },
        });
        const limited = async (
          more: Record<string, unknown>,
          work: () => Promise<void>,
        ) => {
          const limitId = await them.add({
            limitId: randomUUID(),
            kinds: 'all',
            recordTypeIds: [`${NS}:entity.${CLAIM}`],
            how: 'ask',
            when: 'always',
            above: null,
            ...more,
          } as never);
          await work().finally(() => them.lift(limitId));
        };
        await claims('Above');
        await limited(
          { above: { currency: 'CAD', amount: 200_000n } },
          async () => {
            const no = await say(once(agree('Above')), false);
            assert.equal(no.cards.length, 1, no.answer);
            assert.match(JSON.stringify(no.cards[0]), /CAD 2700/u);
          },
        );
        await limited(
          { above: { currency: 'CAD', amount: 300_000n } },
          async () => {
            const done = await say(once(agree('Above')));
            assert.equal(bulkOf(done.answer).done, 3, done.answer);
          },
        );
        // A limit on a type holds for its lines too.
        await limited({ how: 'never' }, async () => {
          const no = await say(
            once({
              operationId: op(`${CLAIM}_lines_update`),
              selection: { queryId: q(`${CLAIM}_lines_list`) },
              change: { amount: { set: '1' } },
            }),
          );
          assert.match(no.answer, /does not let the AI do this/u);
        });
      });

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
            const preview = await bulkJobs.prepare(view, COMPANY, {
              operationId: op('item_update'),
              queryId: q('item_list'),
              list: {
                list: { search: 'BG-' },
              },
              change: { [PRICE]: { set: '7' } },
            });
            await bulkJobs.begin(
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
              (view) => bulkJobs.look(view, COMPANY, job.jobId),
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
