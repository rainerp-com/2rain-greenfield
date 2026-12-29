// postgres-suite: postgres-745 (estimate 120 s)
/**
 * ASK-PERSON-1: the AI of one person asks another one, on the real database and
 * the page a company made in Customize. The program is killed at every moment;
 * there is one question, one answer, and the AI goes on once. Nobody but the
 * person asked answers it, also not the person the AI works for, and nobody is
 * asked with words that could tell them what they may not see.
 *
 * The model is scripted and goes by what it reads, as a new process would.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  createAssistantRuns,
  type AssistantRunsOptions,
} from '../../apps/api/src/assistant-runs.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type {
  AskAnswer,
  ConversationEntry,
  ModelAdapter,
  RunStore,
} from '../../packages/operations-agent/src/index.js';
import {
  RUN_LIMITS,
  runStanding,
  type RunState,
} from '../../packages/operations-agent/src/run-state.js';
import {
  AgentRunNotThere,
  AgentRunsOfPerson,
  AgentRunWorker,
  type RunClock,
} from '../../packages/postgres-provider/src/agent-run-store.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { personAsks } from '../../packages/postgres-provider/src/person-asks.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { BUSINESS_CALENDAR, COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import {
  booksAuthored,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { questionList } from '../helpers/question-list.js';
import { visibleText } from '../helpers/visible-text.js';

type Actor = 'buyer' | 'manager';
const ANA = 'Ana Birch';
const BEN = 'Ben Cole';
const cookie = (actor: Actor) => `northstar-demo-actor=${actor}`;
/** A worker that died long enough ago to be replaced. */
const LONG_AGO: RunClock = (database) =>
  database - 2 * RUN_LIMITS.silentMilliseconds;
const PARTIES = 'northstar.app:query.party_list';

// ------------------------------------------------------------ the made-up model
interface Asked {
  readonly name: string;
  readonly input: unknown;
}
/**
 * "ask <json>": asks what stands there. "look, ask <json>": reads the business
 * partners first. When something came of a question it says so. Else "heard".
 */
function think(conversation: readonly ConversationEntry[]): Asked[] | string {
  const at = conversation.findLastIndex(({ role }) => role === 'user');
  const { text } = conversation[at] as { text: string };
  const results = conversation
    .slice(at)
    .flatMap((entry) =>
      entry.role === 'tool' ? entry.results.map(({ content }) => content) : [],
    );
  const came = [...text.matchAll(/What came of your question[^\n]*\n(.*)/gu)];
  if (came.length > 0)
    return `came: ${came.map(([, one]) => /"answer":(\{.*?\})/u.exec(one!)?.[1] ?? one).join(' ')}`;
  const [, look, asks] = /^(look, )?ask (\[.*\])$/mu.exec(text) ?? [];
  if (!asks) return 'heard';
  const calls: Asked[] = [
    ...(look
      ? [
          {
            name: 'erp_query',
            input: { queryId: PARTIES, companyIds: [COMPANY] },
          },
        ]
      : []),
    ...(JSON.parse(asks) as unknown[]).map((input) => ({
      name: 'person_ask',
      input,
    })),
  ];
  const next = calls[results.length];
  if (next) return [next];
  return `asked: ${results.slice(look ? 1 : 0).join(' ')}`;
}
let made = 0;
const adapter: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation }) {
    const said = think(conversation);
    return Promise.resolve({
      text: typeof said === 'string' ? said : '',
      toolCalls:
        typeof said === 'string'
          ? []
          : said.map((call) => ({
              ...call,
              id: `call-${String((made += 1))}`,
            })),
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

// ---------------------------------------------------------------- a killed process
class Life {
  moments = 0;
  dead = false;
  constructor(readonly until: number) {}
  #moment(): void {
    if (this.dead || this.moments === this.until) {
      this.dead = true;
      throw new Error('killed');
    }
    this.moments += 1;
  }
  async does<T>(work: () => Promise<T>): Promise<T> {
    this.#moment();
    const done = await work();
    this.#moment();
    return done;
  }
}
const mortal = (store: RunStore, life: Life): RunStore =>
  new Proxy(store, {
    get(target, name) {
      const value = Reflect.get(target, name, target) as unknown;
      if (typeof value !== 'function') return value;
      const call = value.bind(target) as (...of: unknown[]) => Promise<unknown>;
      return (...of: unknown[]) => {
        if (name === 'claim' && life.dead) return Promise.resolve(null);
        // Reads, signs of life and looking for work are no moments, or they
        // would not be the same twice.
        if (['claim', 'heard', 'words', 'people'].includes(String(name)))
          return life.dead ? Promise.reject(new Error('killed')) : call(...of);
        return life.does(() => call(...of));
      };
    },
  });

const COUNT = {
  who: BEN,
  question: 'Please count bin 14 and give me the number.',
  answer: 'number',
};

test(
  'the AI asks a person, waits, and goes on with the answer, once',
  { timeout: 600_000 },
  async (t) => {
    const chain = questionList(booksAuthored([]));
    await withMonthlyBooks(
      'person-ask',
      chain.patches,
      async (w) => {
        const { runtime } = w.app;
        const { scope } = runtime.agentRuns!;
        const pages = rolePool(w.databaseUrl, 'north_star_runtime', 6);
        const working = rolePool(
          w.databaseUrl,
          'north_star_workflow_worker',
          6,
        );
        const troubles: unknown[] = [];
        const as = <T>(
          actor: Actor,
          work: (view: RequestRuntimeView) => Promise<T>,
        ) => runtime.entry.run({ headers: { cookie: cookie(actor) } }, work);
        const principalOf = (actor: Actor) =>
          as(actor, (view) => Promise.resolve(view.principalId));
        for (const [actor, name] of [
          ['buyer', ANA],
          ['manager', BEN],
        ] as const)
          await w.pool.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES ($1,$2,$3,sha256(convert_to($4,'UTF8')),$4,'none','active')`,
            [
              scope.tenant_id,
              scope.environment_id,
              await principalOf(actor),
              name,
            ],
          );

        const process = (more: Partial<AssistantRunsOptions> = {}) =>
          createAssistantRuns({
            runtime,
            workerPool: working,
            cookies: [cookie('buyer'), cookie('manager')],
            immediateEdits: firstPartyImmediateEdits(),
            businessCalendar: BUSINESS_CALENDAR,
            model: () => Promise.resolve(adapter),
            pollMilliseconds: 25,
            onTrouble: (error) => troubles.push(error),
            ...more,
          });
        const runsOf = <T>(
          actor: Actor,
          work: (runs: AgentRunsOfPerson) => Promise<T>,
          clock?: RunClock,
        ) =>
          as(actor, (view) =>
            work(
              new AgentRunsOfPerson(
                pages,
                trustedContextForRequestRuntimeView(view),
                COMPANY,
                clock,
              ),
            ),
          );
        const say = (text: string) => [
          { what: 'said', body: { text, screen: null, company: 'Foothills' } },
        ];
        const begin = async (actor: Actor, text: string, clock?: RunClock) => {
          const runId = randomUUID();
          await runsOf(
            actor,
            (runs) =>
              runs.begin({ runId, limit: null, mayWrite: true }, say(text)),
            clock,
          );
          return runId;
        };
        const until = async (
          actor: Actor,
          runId: string,
          enough: (run: RunState) => boolean | Promise<boolean>,
        ) => {
          for (let tries = 0; tries < 1500; tries += 1) {
            const { run } = await runsOf(actor, (runs) => runs.open(runId));
            if (await enough(run)) return run;
            await new Promise((done) => setTimeout(done, 10));
          }
          return assert.fail(
            `it never came: ${JSON.stringify([
              (await runsOf(actor, (runs) => runs.open(runId))).run,
              await answersOf(actor, runId),
              troubles.map(String),
            ])}`,
          );
        };
        const now = (run: RunState) => runStanding(run).now;
        const waits = (run: RunState) =>
          now(run) === 'waitsForAnother' && run.worker === null;
        const rests = (run: RunState) =>
          now(run) === 'resting' && run.worker === null;
        const answersOf = async (actor: Actor, runId: string) =>
          (await runsOf(actor, (runs) => runs.words(runId, 0, 1000))).flatMap(
            ({ what, body }) =>
              what === 'card' && (body as { type: string }).type === 'answer'
                ? [(body as { text: string }).text]
                : [],
          );
        const rows = async (runId: string) =>
          (
            await w.pool.query<{
              id: string;
              status: string;
              reason: string | null;
              answer: AskAnswer | null;
              digest: string;
            }>(
              'SELECT proposal_id AS id,status,reason,answer,plan_digest AS digest FROM platform.workflow_proposals WHERE agent_run_id=$1 ORDER BY proposed_at',
              [runId],
            )
          ).rows;
        const answer = (
          actor: Actor,
          ask: { id: string; digest: string },
          said: AskAnswer = { how: 'answer', value: '7' },
        ) =>
          as(actor, (view) =>
            personAsks(pages, view).answer(
              { askId: ask.id, digest: ask.digest },
              said,
            ),
          );
        const list = chain.path(COMPANY);
        const page = (actor: Actor) => {
          const headers = { cookie: cookie(actor) };
          const http = engineHttp(w.app.baseUrl, headers);
          return {
            get: async () =>
              (await fetch(new URL(list, w.app.baseUrl), { headers })).text(),
            open: (on: string) => http.open(list, chain.button, on),
            review: (on: string, typed: Readonly<Record<string, string>>) =>
              http.review(list, chain.button, typed, on),
            yes: (html: string) => http.post(list, engineForm(html, 'review')),
          };
        };
        t.beforeEach(() => {
          troubles.length = 0;
        });

        try {
          await t.test(
            'killed while it waits; answered on the page; it goes on once',
            async () => {
              const first = process();
              const runId = await begin(
                'buyer',
                `ask ${JSON.stringify([COUNT])}`,
              );
              const waiting = await until('buyer', runId, waits);
              await first.close();
              assert.equal(waiting.asleep, 'word');
              const [ask] = await rows(runId);
              assert.equal(ask!.status, 'open');

              // Nobody works while it is answered.
              const ben = page('manager');
              const words = visibleText(await ben.get());
              assert.ok(words.includes(COUNT.question), words.slice(0, 2500));
              assert.ok(words.includes(`The assistant of ${ANA}`));
              const form = await ben.open(ask!.id);
              assert.equal(form.status, 200, visibleText(form.html));
              assert.match(visibleText(form.html), /Your answer is a number/u);
              assert.doesNotMatch(form.html, /name="ask:(?:day|pick)"/u);
              for (const [typed, says] of [
                [{ how: 'answer', answer: 'many' }, /Give a number/u],
                [{ how: 'notDone' }, /Say why it was not done/u],
              ] as const)
                assert.match(
                  visibleText((await ben.review(ask!.id, typed)).html),
                  says,
                );
              const review = await ben.review(ask!.id, {
                how: 'answer',
                answer: '0',
              });
              assert.match(visibleText(review.html), /no approval/u);
              assert.equal((await rows(runId))[0]!.status, 'open');
              const done = await ben.yes(review.html);
              assert.match(visibleText(done.html), /Thank you/u);
              assert.match(
                visibleText((await ben.yes(review.html)).html),
                /It was answered/u,
              );
              assert.ok(!(await ben.get()).includes(COUNT.question));

              const second = process();
              await until('buyer', runId, rests);
              await second.close();
              const third = process();
              await new Promise((done) => setTimeout(done, 200));
              await third.close();
              const said = await answersOf('buyer', runId);
              assert.equal(said.length, 2, said.join('\n'));
              assert.equal(said[1], 'came: {"how":"answer","value":"0"}');
              assert.equal((await rows(runId)).length, 1);
              assert.deepEqual(troubles, []);
            },
          );

          await t.test('killed at each moment, asked once', async (t) => {
            for (let moment = 0; ; moment += 1) {
              assert.ok(moment < 60, 'it never got through');
              const life = new Life(moment);
              const runId = await begin(
                'buyer',
                `ask ${JSON.stringify([COUNT])}`,
                LONG_AGO,
              );
              const store = (clock?: RunClock) =>
                new AgentRunWorker(working, scope, randomUUID(), clock);
              const first = process({
                store: mortal(store(LONG_AGO), life),
                onTrouble: () => undefined,
              });
              // Dead in the middle, or it asked, was answered and went on.
              const answered = async (run: RunState) => {
                if (!waits(run)) return;
                const [ask] = await rows(runId);
                if (ask?.status !== 'open') return;
                assert.equal(await answer('manager', ask), 'now');
                // Given while the first worker lives, whose clock is in the past.
                await w.pool.query(
                  "UPDATE platform.workflow_proposals SET answered_at=answered_at-interval '130 s' WHERE proposal_id=$1",
                  [ask.id],
                );
                await w.pool.query(
                  'UPDATE platform.agent_runs SET next_at=1 WHERE run_id=$1',
                  [runId],
                );
              };
              await until('buyer', runId, async (run) => {
                await answered(run);
                return life.dead || rests(run);
              }).finally(() => first.close());
              const second = life.dead ? process() : null;
              await until('buyer', runId, async (run) => {
                await answered(run);
                return rests(run) && (await rows(runId)).length > 0;
              }).finally(() => second?.close());
              const all = await rows(runId);
              assert.deepEqual(
                all.map(({ status }) => status),
                ['answered'],
                `killed at moment ${String(moment)}`,
              );
              const said = await answersOf('buyer', runId);
              assert.equal(said.length, 2, said.join('\n'));
              assert.equal(said[1], 'came: {"how":"answer","value":"7"}');
              if (!life.dead) {
                t.diagnostic(`${String(moment)} moments`);
                assert.ok(moment >= 6, String(moment));
                break;
              }
            }
          });

          await t.test('nobody else can answer it', async () => {
            const app = process();
            try {
              const runId = await begin(
                'buyer',
                `ask ${JSON.stringify([COUNT])}`,
              );
              await until('buyer', runId, waits);
              const [ask] = await rows(runId);
              // The person the AI works for: not in the list, not by the wait.
              assert.equal(await answer('buyer', ask!), 'refused');
              const ana = page('buyer');
              assert.ok(!(await ana.get()).includes(COUNT.question));
              assert.match(
                visibleText((await ana.open(ask!.id)).html),
                /This is not here for you to answer/u,
              );
              await assert.rejects(
                runsOf('buyer', (runs) =>
                  runs.add(runId, [
                    {
                      event: {
                        kind: 'answered',
                        waitId: ask!.id,
                        answer: 'answered',
                        plan: null,
                      },
                    },
                  ]),
                ),
                AgentRunNotThere,
              );
              // An answer is no yes: the wait takes none, whoever sends it.
              await assert.rejects(
                runsOf('buyer', (runs) =>
                  runs.add(runId, [
                    {
                      event: {
                        kind: 'answered',
                        waitId: ask!.id,
                        answer: 'yes',
                        plan: ask!.digest,
                      },
                    },
                  ]),
                ),
              );
              // The worker notes no answer that does not stand in the list.
              const client = await working.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  [scope.tenant_id, scope.environment_id],
                );
                const { rows: at } = await client.query<{ seq: number }>(
                  "SELECT (platform.agent_run_open($1,NULL,0,true,1)->>'seq')::int AS seq",
                  [runId],
                );
                await assert.rejects(
                  client.query(
                    `SELECT platform.agent_run_append($1,NULL,$2,$3::jsonb,'{"status":"open","standing":{}}')`,
                    [
                      runId,
                      at[0]!.seq,
                      JSON.stringify([
                        {
                          kind: 'answered',
                          at: Date.now() - 1,
                          data: {
                            waitId: ask!.id,
                            answer: 'answered',
                            plan: null,
                            givenAt: Date.now() - 1,
                          },
                        },
                      ]),
                    ],
                  ),
                  /agent\.notYours/u,
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
              assert.equal(
                await answer('manager', { ...ask!, digest: 'x' }),
                'changed',
              );
              assert.equal((await rows(runId))[0]!.status, 'open');
              // Two at once: one counts.
              const both = await Promise.all([
                answer('manager', ask!, {
                  how: 'notDone',
                  why: 'It is locked',
                }),
                answer('manager', ask!, { how: 'answer', value: '9' }),
              ]);
              assert.deepEqual(both.sort(), ['answered', 'now']);
              await until('buyer', runId, rests);
            } finally {
              await app.close();
            }
          });

          await t.test(
            'several things at once, a talk beside it, and each kind of answer',
            async () => {
              const app = process();
              try {
                const runId = await begin(
                  'buyer',
                  `ask ${JSON.stringify([
                    { who: BEN, question: 'Is the gate shut?', answer: 'done' },
                    {
                      who: 'ben cole',
                      question: 'Which van?',
                      answer: 'choice',
                      options: ['Red', 'Blue'],
                    },
                    { who: 'Nobody Here', question: 'Hello?', answer: 'text' },
                  ])}`,
                );
                await until('buyer', runId, waits);
                assert.match(
                  (await answersOf('buyer', runId))[0]!,
                  /nobody of that name can be asked in this company","people":\["Ben Cole"\]/u,
                );
                const [gate, van] = await rows(runId);
                // Its own person goes on talking; the questions stay open.
                await runsOf('buyer', (runs) =>
                  runs.add(runId, [
                    { event: { kind: 'said' }, words: say('how are you?') },
                  ]),
                );
                await until(
                  'buyer',
                  runId,
                  async (run) =>
                    waits(run) &&
                    (await answersOf('buyer', runId)).at(-1) === 'heard',
                );
                const ben = page('manager');
                const form = await ben.open(van!.id);
                assert.match(form.html, />Blue</u);
                const review = await ben.review(van!.id, {
                  how: 'somebodyElse',
                  why: 'Cara has the keys',
                });
                assert.match(
                  visibleText((await ben.yes(review.html)).html),
                  /Thank you/u,
                );
                await until(
                  'buyer',
                  runId,
                  async (run) =>
                    waits(run) &&
                    (await answersOf('buyer', runId)).at(-1) ===
                      'came: {"how":"somebodyElse","why":"Cara has the keys"}',
                );
                assert.equal(
                  await answer('manager', gate!, {
                    how: 'answer',
                    value: null,
                  }),
                  'now',
                );
                await until('buyer', runId, rests);
                assert.equal(
                  (await answersOf('buyer', runId)).at(-1),
                  'came: {"how":"answer","value":null}',
                );
              } finally {
                await app.close();
              }
            },
          );

          await t.test('nobody replies, and too late is too late', async () => {
            const app = process();
            const runId = await begin(
              'buyer',
              `ask ${JSON.stringify([COUNT])}`,
            );
            await until('buyer', runId, waits);
            await app.close();
            const [ask] = await rows(runId);
            // The seven days go by: the wait ended a moment after it began.
            const almost = 7 * 86_400_000 - 1_000;
            await w.pool.query(
              'ALTER TABLE platform.agent_run_events DISABLE TRIGGER USER',
            );
            await w.pool.query(
              `UPDATE platform.agent_run_events SET data=jsonb_set(data,'{until}',to_jsonb((data->>'until')::bigint-$2::bigint))
              WHERE run_id=$1 AND kind='waits'`,
              [runId, almost],
            );
            await w.pool.query(
              'ALTER TABLE platform.agent_run_events ENABLE TRIGGER USER',
            );
            await w.pool.query(
              'UPDATE platform.workflow_proposals SET until_at=until_at-$2 WHERE proposal_id=$1',
              [ask!.id, almost],
            );
            await new Promise((done) => setTimeout(done, 1_100));
            assert.equal(await answer('manager', ask!), 'lapsed');
            assert.ok(!(await page('manager').get()).includes(COUNT.question));
            await w.pool.query(
              'UPDATE platform.agent_runs SET next_at=1 WHERE run_id=$1',
              [runId],
            );
            const again = process();
            try {
              await until('buyer', runId, rests);
            } finally {
              await again.close();
            }
            assert.equal(
              (await answersOf('buyer', runId)).at(-1),
              'came: {"how":"noReply"}',
            );
            assert.deepEqual(
              (await rows(runId)).map(({ status, reason }) => [status, reason]),
              [['lapsed', 'no-reply']],
            );
            assert.equal(await answer('manager', ask!), 'lapsed');
          });

          await t.test('stopped: the question is gone with it', async () => {
            const app = process();
            try {
              const runId = await begin(
                'buyer',
                `ask ${JSON.stringify([COUNT])}`,
              );
              await until('buyer', runId, waits);
              const [ask] = await rows(runId);
              await runsOf('buyer', (runs) =>
                runs.add(runId, [{ event: { kind: 'stopAsked' } }]),
              );
              await until('buyer', runId, (run) => run.status === 'stopped');
              assert.deepEqual(
                (await rows(runId)).map(({ status, reason }) => [
                  status,
                  reason,
                ]),
                [['lapsed', 'run-stopped']],
              );
              assert.equal(await answer('manager', ask!), 'lapsed');
              // Erased with the chat, for both.
              await runsOf('buyer', (runs) => runs.erase(runId));
              const { rows: kept } = await w.pool.query<{ plan: string }>(
                "SELECT convert_from(plan,'UTF8') AS plan FROM platform.workflow_proposals WHERE agent_run_id=$1",
                [runId],
              );
              assert.deepEqual(kept, [{ plan: '{}' }]);
            } finally {
              await app.close();
            }
          });

          await t.test(
            'nobody learns from a question what they may not see',
            async () => {
              const app = process();
              try {
                // Ben may read all that is read: he is asked.
                const seen = await begin(
                  'buyer',
                  `look, ask ${JSON.stringify([COUNT])}`,
                );
                await until('buyer', seen, waits);
                assert.equal((await rows(seen)).length, 1);
                // Ana loses the right to read business partners.
                const ana = await principalOf('buyer');
                const { rows: taken } = await w.pool.query<{ id: string }>(
                  `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                   FROM platform.current_policy_memberships m
                  WHERE m.principal_id=$1 AND m.role_id=g.role_id AND g.revoked_at IS NULL AND g.permission_id LIKE '%party%'
                  RETURNING g.permission_id AS id`,
                  [ana],
                );
                assert.ok(taken.length > 0);
                const toAna = { ...COUNT, who: ANA };
                const runId = await begin(
                  'manager',
                  `look, ask ${JSON.stringify([toAna])}`,
                );
                await until('manager', runId, rests);
                assert.match(
                  (await answersOf('manager', runId))[0]!,
                  /not asked: Ana Birch may not see everything that this chat has looked at/u,
                );
                assert.deepEqual(await rows(runId), []);
                // Without having looked it asks.
                const plain = await begin(
                  'manager',
                  `ask ${JSON.stringify([toAna])}`,
                );
                await until('manager', plain, waits);
                assert.equal((await rows(plain)).length, 1);
                // Who does not work here any more is told nothing and answers nothing.
                const [ask] = await rows(plain);
                await w.pool.query(
                  "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
                  [ana],
                );
                assert.equal(await answer('buyer', ask!), 'refused');
                assert.deepEqual(
                  await as('buyer', (view) => personAsks(pages, view).open()),
                  { rows: [], more: false },
                );
                const gone = await begin(
                  'manager',
                  `ask ${JSON.stringify([toAna])}`,
                );
                await until('manager', gone, rests);
                assert.deepEqual(await rows(gone), []);
              } finally {
                await app.close();
              }
            },
          );
        } finally {
          await Promise.all([pages.end(), working.end()]);
        }
        // Its own worker stays out: the test starts and kills the ones there are.
      },
      { assistantRunsAtOnce: 0 },
    );
  },
);
