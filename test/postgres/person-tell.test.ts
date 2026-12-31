// postgres-suite: postgres-862 (estimate 120 s)
/**
 * AI-SEND-1: the AI of one person tells a colleague something by itself, on the
 * real database. The program is killed at every moment, and there is never more
 * than one message. Nobody is written to who does not work in this company, in
 * nobody else's name, and with nothing that they may not see. A limit of the
 * company asks above a number, or forbids.
 *
 * The record types are made up, and the model is scripted.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  createAssistantRuns,
  type AssistantRunsOptions,
} from '../../apps/api/src/assistant-runs.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type { RunStore } from '../../packages/operations-agent/src/index.js';
import {
  RUN_LIMITS,
  runStanding,
  runStepKey,
  type RunState,
} from '../../packages/operations-agent/src/run-state.js';
import type { AssistantActs } from '../../packages/postgres-provider/src/assistant-acts.js';
import { catalogueActId } from '../../packages/canonical-model/src/step-catalog.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import {
  AgentRunsOfPerson,
  AgentRunWorker,
  type RunClock,
} from '../../packages/postgres-provider/src/agent-run-store.js';
import { AgentLimitsOfPerson } from '../../packages/postgres-provider/src/agent-limits.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { personAsks } from '../../packages/postgres-provider/src/person-asks.js';
import {
  personTells,
  tellPerson,
} from '../../packages/postgres-provider/src/send-step.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { TRAIL_ACTS_SOURCE } from '../../packages/canonical-model/src/ai-trail-source.js';
import { BUSINESS_CALENDAR, COMPANY } from '../agent/agent-world.js';
import {
  DID,
  TRAIL_LISTS,
  trailReaders,
} from '../helpers/books-proof-world.js';
import { assistantOf } from '../helpers/books-hands-world.js';
import {
  booksAuthored,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  ANA,
  BARRELS,
  BEN,
  CARL,
  cookie,
  DORA,
  MOORINGS,
  N,
  scripted,
  tell,
  tellDesign,
  tellWorld,
  type Actor,
} from '../helpers/tell-world.js';

/** A worker that died long enough ago to be replaced. */
const LONG_AGO: RunClock = (database) =>
  database - 2 * RUN_LIMITS.silentMilliseconds;

/** A process that is killed before or after its `until`th deed. */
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
/** `quiet`: reads and signs of life, which would not be the same twice. */
const mortal = <T extends object>(
  whole: T,
  life: Life,
  quiet: readonly string[],
): T =>
  new Proxy(whole, {
    get(target, name) {
      const value = Reflect.get(target, name, target) as unknown;
      if (typeof value !== 'function') return value;
      const call = value.bind(target) as (...of: unknown[]) => Promise<unknown>;
      return (...of: unknown[]) => {
        if (name === 'claim' && life.dead) return Promise.resolve(null);
        if (quiet.includes(String(name)))
          return life.dead ? Promise.reject(new Error('killed')) : call(...of);
        return life.does(() => call(...of));
      };
    },
  });

test(
  'the AI tells a colleague something, once, under the limits of the company',
  { timeout: 600_000 },
  async (t) => {
    const design = tellDesign();
    await withMonthlyBooks(
      'person-tell',
      // With the list of what the assistant did, placed as in Customize.
      [
        ...design.chain,
        TRAIL_LISTS.acts(booksAuthored(design.chain) as Json) as Json,
      ],
      async (w) => {
        const { runtime, scope, as, people, hire, standing, told, ...made } =
          await tellWorld(w);
        const pages = rolePool(w.databaseUrl, 'north_star_runtime', 6);
        const working = rolePool(
          w.databaseUrl,
          'north_star_workflow_worker',
          6,
        );
        const troubles: unknown[] = [];
        const model = scripted();
        const process = (more: Partial<AssistantRunsOptions> = {}) =>
          createAssistantRuns({
            runtime,
            workerPool: working,
            cookies: [cookie('manager'), cookie('buyer')],
            immediateEdits: firstPartyImmediateEdits(),
            businessCalendar: BUSINESS_CALENDAR,
            model: () => Promise.resolve(model),
            pollMilliseconds: 25,
            onTrouble: (error) => troubles.push(error),
            ...more,
          });
        const runsOf = <T>(
          work: (runs: AgentRunsOfPerson) => Promise<T>,
          clock?: RunClock,
        ) =>
          as('manager', (view) =>
            work(
              new AgentRunsOfPerson(
                pages,
                trustedContextForRequestRuntimeView(view),
                COMPANY,
                clock,
              ),
            ),
          );
        const words = (text: string) => [
          { what: 'said', body: { text, screen: null, company: 'Foothills' } },
        ];
        const begin = async (text: string, clock?: RunClock) => {
          const runId = randomUUID();
          await runsOf(
            (runs) =>
              runs.begin({ runId, limit: null, mayWrite: true }, words(text)),
            clock,
          );
          return runId;
        };
        const say = (runId: string, text: string) =>
          runsOf((runs) =>
            runs.add(runId, [{ event: { kind: 'said' }, words: words(text) }]),
          );
        const cards = async (runId: string) =>
          (await runsOf((runs) => runs.words(runId, 0, 1000))).flatMap(
            ({ what, body }) =>
              what === 'card' && body
                ? [body as Record<string, unknown> & { type: string }]
                : [],
          );
        const answersOf = async (runId: string) =>
          (await cards(runId)).flatMap(({ type, text }) =>
            type === 'answer' ? [String(text)] : [],
          );
        const until = async (
          runId: string,
          enough: (run: RunState) => boolean | Promise<boolean>,
        ) => {
          for (let tries = 0; tries < 1500; tries += 1) {
            const { run } = await runsOf((runs) => runs.open(runId));
            if (await enough(run)) return run;
            await new Promise((done) => setTimeout(done, 10));
          }
          return assert.fail(
            `it never came: ${JSON.stringify([
              (await runsOf((runs) => runs.open(runId))).run,
              await answersOf(runId),
              troubles.map(String),
            ])}`,
          );
        };
        const rests = (run: RunState) =>
          runStanding(run).now === 'resting' && run.worker === null;
        const asksYes = (run: RunState) => runStanding(run).now === 'needsYes';
        /** It says `lines`, and is over; what it answered. */
        const talk = async (...lines: readonly string[]) => {
          const runId = await begin(lines.join('\n'));
          await until(runId, rests);
          return { runId, said: (await answersOf(runId)).at(-1)! };
        };
        const plan = (...intents: readonly unknown[]) =>
          `plan ${JSON.stringify(intents)}`;
        const yes = async (runId: string, answer: 'yes' | 'no' = 'yes') => {
          const { run } = await runsOf((runs) => runs.open(runId));
          const wait = run.waits.find(
            (one) => one.state === 'open' && one.for.kind === 'yes',
          )!;
          assert.ok(wait.for.kind === 'yes');
          const { plan: digest } = wait.for;
          await runsOf((runs) =>
            runs.add(runId, [
              {
                event: {
                  kind: 'answered',
                  waitId: wait.waitId,
                  answer,
                  plan: digest,
                },
              },
            ]),
          );
        };
        const limited = async <T>(
          limit: Partial<AiLimit>,
          work: () => Promise<T>,
        ): Promise<T> => {
          const limitId = randomUUID();
          const of = <R>(does: (limits: AgentLimitsOfPerson) => Promise<R>) =>
            as('manager', (view) =>
              does(
                new AgentLimitsOfPerson(
                  pages,
                  trustedContextForRequestRuntimeView(view),
                  COMPANY,
                ),
              ),
            );
          await of((limits) =>
            limits.add({
              ...{ limitId, kinds: ['askPerson'], recordTypeIds: 'all' },
              ...{ how: 'ask', when: 'always', above: null },
              ...limit,
            }),
          );
          try {
            return await work();
          } finally {
            await of((limits) => limits.lift(limitId));
          }
        };
        const waiting = (actor: Actor, company: string | null = COMPANY) =>
          as(actor, (view) => personAsks(pages, view).waiting(company));
        const send = (
          actor: Actor,
          key: string,
          to: string,
          said: string,
          chat: string | null = null,
          company = COMPANY,
        ) =>
          as(actor, (view) =>
            withTrustedRequestTransaction(
              pages,
              trustedContextForRequestRuntimeView(view),
              (client) =>
                tellPerson(client, company, key, {
                  to: { personId: to, name: '' },
                  words: said,
                  about: null,
                  chat,
                }),
            ),
          );
        /** The ordinary receipts of messages: all, or that of one. */
        const receipts = async (key: string | null = null) =>
          (
            await w.pool.query<{
              readonly key: string;
              readonly by: string;
              readonly channel: string;
              readonly about: { recordTypeId: string; recordId: string } | null;
              readonly all: string;
            }>(
              `SELECT r.idempotency_key::text AS key,r.principal_id::text AS by,i.channel,r.mutation_result AS about,
                 concat_ws(' ',to_jsonb(r)::text,to_jsonb(i)::text,to_jsonb(d)::text,to_jsonb(e)::text,to_jsonb(o)::text) AS all
                 FROM platform.semantic_operation_receipts r
                 JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
                 JOIN platform.trust_business_change_documents d ON d.change_document_id=r.change_document_id
                 JOIN platform.trust_domain_events e ON e.domain_event_id=r.domain_event_id
                 JOIN platform.trust_outbox o ON o.outbox_id=r.outbox_id
                WHERE r.action_id=$1 AND ($2::uuid IS NULL OR r.idempotency_key=$2) ORDER BY r.recorded_at`,
              [catalogueActId('send'), key],
            )
          ).rows;
        /** One statement of a login that says who it is by itself, as Ana. */
        const raw = async (
          pool: typeof pages,
          more: Readonly<Record<string, string>>,
          statement: string,
          keep = false,
        ) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            for (const [name, value] of Object.entries({
              tenant_id: scope.tenant_id,
              environment_id: scope.environment_id,
              principal_id: people[ANA]!,
              ...more,
            }))
              await client.query('SELECT set_config($1,$2,true)', [
                `north_star.${name}`,
                value,
              ]);
            return (await client.query<{ it: string }>(statement)).rows[0]!.it;
          } finally {
            await client.query(keep ? 'COMMIT' : 'ROLLBACK');
            client.release();
          }
        };
        t.beforeEach(() => {
          troubles.length = 0;
        });

        try {
          await t.test(
            'by itself: into the list of Ben, as from the AI, and it outlives its chat',
            async () => {
              const app = process();
              try {
                const { runId, said } = await talk(
                  plan(
                    tell(BEN, 'The pump is ready.', {
                      type: MOORINGS,
                      recordId: made.mooring,
                    }),
                  ),
                );
                assert.match(said, /They get no signal/u);
                assert.deepEqual(
                  (await told('The pump')).map(
                    ({ by, to, words: text, chat, status, about }) => ({
                      ...{ by, to, words: text, chat, status, about },
                    }),
                  ),
                  [
                    {
                      ...{ by: ANA, to: BEN, words: 'The pump is ready.' },
                      ...{ chat: runId, status: 'open', about: made.mooring },
                    },
                  ],
                );
                // Its proof is the receipt that every act of the AI leaves: by
                // whom, about which record, and to one person. It says neither
                // the words nor to whom.
                const [proof, ...others] = await receipts();
                assert.ok(proof && others.length === 0);
                assert.deepEqual(
                  [proof.by, proof.channel, proof.about],
                  [
                    people[ANA],
                    'AGENT',
                    {
                      recordTypeId: `${N}entity.${MOORINGS}`,
                      recordId: made.mooring,
                    },
                  ],
                );
                assert.match(proof.all, /"people"/u);
                for (const kept of ['pump', BEN, people[BEN]!])
                  assert.ok(!proof.all.includes(kept), kept);
                // Whoever the AI works for reads what went out for them.
                const [card] = (await cards(runId)).filter(
                  ({ type }) => type === 'asked',
                );
                assert.deepEqual(
                  [card?.told, card?.name, card?.text],
                  [true, BEN, 'The pump is ready.'],
                );
                // The chat waits for nothing, and its words may go.
                const { run } = await runsOf((runs) => runs.open(runId));
                assert.deepEqual(run.waits, []);
                await runsOf((runs) => runs.erase(runId));
                const { messages, questions } = await waiting('buyer');
                assert.deepEqual(questions.rows, []);
                assert.deepEqual(
                  messages.rows.map((one) => [one.askedBy, one.question]),
                  [[`The AI, for ${ANA}`, 'The pump is ready.']],
                );
                // No one else has it: not her, not in another company.
                assert.deepEqual((await waiting('manager')).messages.rows, []);
                assert.deepEqual(
                  (await waiting('buyer', made.second)).messages.rows,
                  [],
                );
              } finally {
                await app.close();
              }
            },
          );

          await t.test('killed at each moment, one message', async (t) => {
            for (let moment = 0; ; moment += 1) {
              assert.ok(moment < 60, 'it never got through');
              const text = `Moment ${String(moment)} came.`;
              const proofs = (await receipts()).length;
              const life = new Life(moment);
              const runId = await begin(plan(tell(BEN, text)), LONG_AGO);
              const first = process({
                store: mortal<RunStore>(
                  new AgentRunWorker(working, scope, randomUUID(), LONG_AGO),
                  life,
                  ['claim', 'heard', 'words', 'wordsOf', 'people', 'together'],
                ),
                runtime: {
                  ...runtime,
                  assistantActs: mortal<AssistantActs>(
                    { ...runtime.assistantActs! },
                    life,
                    ['read', 'did'],
                  ),
                },
                onTrouble: () => undefined,
              });
              await until(runId, (run) => life.dead || rests(run)).finally(() =>
                first.close(),
              );
              const second = life.dead ? process() : null;
              await until(
                runId,
                async (run) =>
                  rests(run) && (await answersOf(runId)).length > 0,
              ).finally(() => second?.close());
              assert.equal(
                (await told(text)).length,
                1,
                `killed at moment ${String(moment)}: ${(await answersOf(runId)).join(' / ')}`,
              );
              assert.equal(
                (await receipts()).length,
                proofs + 1,
                'one proof for one message',
              );
              const [card, ...more] = (await cards(runId)).filter(
                ({ type }) => type === 'asked',
              );
              assert.ok(card && more.length === 0, 'one card for one message');
              if (!life.dead) {
                t.diagnostic(`${String(moment)} moments`);
                assert.ok(moment >= 6, String(moment));
                break;
              }
            }
          });

          await t.test(
            'stopped between the message and its proof: neither is there',
            async () => {
              // The connection ends when the message is written and its receipt
              // is not yet.
              await w.pool.query(
                `CREATE FUNCTION pg_temp_cut() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
                   PERFORM pg_terminate_backend(pg_backend_pid()); RETURN NEW; END $$;
                 CREATE TRIGGER cut BEFORE INSERT ON platform.trust_action_invocations FOR EACH ROW
                   WHEN (NEW.action_id='${catalogueActId('send')}') EXECUTE FUNCTION pg_temp_cut()`,
              );
              const before = (await receipts()).length;
              const app = process();
              try {
                const { runId } = await talk(plan(tell(BEN, 'Cut off')));
                assert.deepEqual(await told('Cut off'), []);
                assert.equal((await receipts()).length, before);
                await w.pool.query(
                  'DROP TRIGGER cut ON platform.trust_action_invocations; DROP FUNCTION pg_temp_cut()',
                );
                // The AI heard that it did not go, and may do it again.
                assert.ok(
                  !(await cards(runId)).some(({ type }) => type === 'asked'),
                );
                await say(runId, plan(tell(BEN, 'Cut off')));
                await until(
                  runId,
                  async (run) =>
                    rests(run) && (await answersOf(runId)).length > 1,
                );
                const [message, ...more] = await told('Cut off');
                assert.ok(message && more.length === 0);
                assert.equal((await receipts(message.id)).length, 1);
              } finally {
                await app.close();
              }
            },
          );

          await t.test(
            'in the list of what the assistant did: with its record for who may open it, without one for her alone',
            async () => {
              const { list, ofRecord, back } = trailReaders(runtime as never);
              const app = process();
              try {
                await talk(
                  plan(
                    tell(BEN, 'Trail one', {
                      type: MOORINGS,
                      recordId: made.mooring,
                    }),
                  ),
                );
                await talk(plan(tell(BEN, 'Trail two')));
                const shown = await limited({}, async () => {
                  const runId = await begin(plan(tell(BEN, 'Trail three')));
                  await until(runId, asksYes);
                  await yes(runId);
                  await until(runId, rests);
                  return (await told('Trail three'))[0]!;
                });
                // Above a number: looked at, and not reached.
                const few = await limited({ aboveMany: 3 }, async () => {
                  await talk(plan(tell(BEN, 'Trail four')));
                  return (await told('Trail four'))[0]!;
                });
                const [one, two] = [
                  (await told('Trail one'))[0]!,
                  (await told('Trail two'))[0]!,
                ];
                const hers = await list(DID, COMPANY);
                const row = (id: string, rows = hers) =>
                  rows.find(({ rowId }) => rowId === id);
                const said = (id: string) => {
                  const one = row(id);
                  return [
                    one?.what,
                    one?.record_name,
                    one?.under_what,
                    one?.taking_back,
                  ];
                };
                const never = 'No press takes this back';
                const alone = 'By itself: no limit asked first';
                assert.deepEqual(
                  [one, two, shown].map(({ id }) => said(id)),
                  [
                    ['Send a message', 'Mooring 3', alone, never],
                    ['Send a message', null, alone, never],
                    ['Send a message', null, 'Your yes', never],
                  ],
                  'a message and its proof do not stand under one key',
                );
                assert.match(String(row(shown.id)!.limits), /ask/iu);
                assert.deepEqual(
                  [row(few.id)!.under_what, row(few.id)!.limits],
                  [alone, 'Asks first, always, above 3 in one chat'],
                  'the proof of an act leaves out the number of a limit',
                );
                assert.ok(
                  hers.every(
                    ({ under_what }) =>
                      under_what !== 'Its proof was not written down',
                  ),
                  'a message went without its proof',
                );
                // Ben may open the mooring, and no record says that he may know
                // of the other two.
                const his = await list(DID, COMPANY, 'buyer');
                assert.deepEqual(
                  [one, two, shown].map(({ id }) => !!row(id, his)),
                  [true, false, false],
                );
                assert.equal(row(one.id, his)!.who, ANA);
                assert.deepEqual(
                  await as('buyer', (view) =>
                    runtime.agentTrail.rows(view, COMPANY, {
                      types: [`${N}entity.${MOORINGS}`],
                      proofIds: [two.id, shown.id],
                      most: 10,
                    }),
                  ),
                  [],
                  'a message about no record was told to somebody else',
                );
                assert.deepEqual(await list(DID, made.second), []);
                assert.deepEqual(
                  (await ofRecord(
                    TRAIL_ACTS_SOURCE,
                    COMPANY,
                    `${N}entity.${MOORINGS}`,
                    made.mooring,
                  ))!
                    .map(({ rowId }) => rowId)
                    .filter((id) => [one, two, shown].some((m) => m.id === id)),
                  [one.id],
                );
                // The proof holds neither the words nor who got them.
                const { rows: kept } = await w.pool.query<{ all: string }>(
                  `SELECT concat_ws(' ',to_jsonb(t)::text,(SELECT string_agg(x.body::text,' ') FROM platform.agent_trail_contents x WHERE x.proof_id=t.proof_id)) AS all
                     FROM platform.agent_trail t WHERE t.proof_id=ANY($1)`,
                  [[one.id, two.id, shown.id]],
                );
                assert.equal(kept.length, 3);
                for (const { all } of kept)
                  for (const secret of ['Trail', BEN, people[BEN]!])
                    assert.ok(
                      !all.includes(secret),
                      'the proof of a message holds its words or who got it',
                    );
                assert.equal(
                  (await (await back(COMPANY, two.id)).read())?.kind,
                  'refused',
                );
              } finally {
                await app.close();
              }
            },
          );

          await t.test('read, once, by whom it was sent to alone', async () => {
            const key = randomUUID();
            assert.equal(
              await send('manager', key, people[BEN]!, 'Lunch at noon'),
              'now',
            );
            assert.equal(
              await send('manager', key, people[BEN]!, 'Lunch at noon'),
              'earlier',
            );
            await assert.rejects(
              send('manager', key, people[BEN]!, 'Lunch at one'),
              /agent\.tellOther/u,
            );
            const one = (await waiting('buyer')).messages.rows.find(
              ({ question }) => question === 'Lunch at noon',
            )!;
            // By her own hand: her name, and no AI.
            assert.equal(one.askedBy, ANA);
            const reads = (actor: Actor, said: object = { how: 'read' }) =>
              as(actor, (view) =>
                personAsks(pages, view).answer(one, said as { how: 'read' }),
              );
            assert.equal(await reads('manager'), 'refused');
            assert.equal(
              await reads('buyer', { how: 'answer', value: 'Fine' }),
              'changed',
            );
            assert.deepEqual(
              (await Promise.all([reads('buyer'), reads('buyer')])).sort(),
              ['answered', 'now'],
            );
            assert.equal((await told('Lunch'))[0]!.status, 'answered');
            assert.ok(
              !(await waiting('buyer')).messages.rows.some(
                ({ askId }) => askId === one.askId,
              ),
            );
            // A question takes no "Read".
            const app = process();
            const runId = await begin(
              `question ${JSON.stringify({ who: BEN, question: 'Which day?', answer: 'done' })}`,
            );
            await until(
              runId,
              (run) => runStanding(run).now === 'waitsForAnother',
            );
            await app.close();
            const [asked] = (await waiting('buyer')).questions.rows;
            assert.equal(
              await as('buyer', (view) =>
                personAsks(pages, view).answer(asked!, { how: 'read' }),
              ),
              'changed',
            );
            await runsOf((runs) =>
              runs.add(runId, [{ event: { kind: 'stopAsked' } }]),
            );
          });

          await t.test(
            'nobody of another company, no machine, nobody who left, not oneself',
            async () => {
              const count = (await told()).length;
              const elsewhere = await hire('Eva Far', made.second);
              await hire('Finn Gone');
              await standing('Finn Gone', 'inactive');
              // An AI employee, made as an owner makes one.
              const robot = await raw(
                pages,
                {},
                "SELECT platform.ai_employee_create('Robo')::text AS it",
                true,
              );
              for (const who of [
                elsewhere,
                people['Finn Gone']!,
                people[ANA]!,
                robot,
              ])
                assert.equal(
                  await send('manager', randomUUID(), who, 'Not for you'),
                  'gone',
                );
              // Nor by the AI, which is told who there is.
              const app = process();
              try {
                for (const name of ['Eva Far', 'Finn Gone']) {
                  const { said } = await talk(plan(tell(name, 'Not for you')));
                  assert.match(said, /nobody and nothing called/u);
                  assert.match(
                    said,
                    new RegExp(`${BEN}, ${CARL}, ${DORA}`, 'u'),
                  );
                }
              } finally {
                await app.close();
              }
              // Who sends has to work there too, today.
              await standing(ANA, 'inactive');
              await assert.rejects(
                send('manager', randomUUID(), people[BEN]!, 'I left'),
                /agent\.unavailable/u,
              );
              await standing(ANA, 'active');
              assert.equal((await told()).length, count);
            },
          );

          await t.test(
            'in nobody else’s name, and by the AI only what it has begun',
            async () => {
              const count = (await told()).length;
              const mine = await begin('hello');
              const app = process();
              await until(mine, rests);
              await app.close();
              // Her own chat, and no step of its AI under this key.
              for (const chat of [mine, randomUUID()])
                for (const key of [randomUUID(), runStepKey(chat, 1)])
                  await assert.rejects(
                    send('manager', key, people[BEN]!, 'From my AI', chat),
                    /agent\.notYours/u,
                  );
              // A step that has ended, and the chat of somebody else.
              const [first] = await told('The pump');
              await assert.rejects(
                send(
                  'manager',
                  randomUUID(),
                  people[BEN]!,
                  'Again',
                  first!.chat,
                ),
                /agent\.notYours/u,
              );
              await assert.rejects(
                send('buyer', first!.id, people[CARL]!, 'As Ana', first!.chat),
                /agent\.(?:notYours|tellOther)/u,
              );
              // Whoever calls is who it is from, and an AI's own login is nobody.
              const machine = `SELECT platform.person_tell('${COMPANY}','${randomUUID()}','${people[BEN]!}','{"words":"As a machine"}')->>'stands' AS it`;
              assert.equal(await raw(pages, {}, machine), 'now');
              for (const more of [
                { ai_issuance_id: randomUUID() },
                { standing_authority_id: randomUUID() },
                { principal_id: randomUUID() },
              ])
                await assert.rejects(
                  raw(pages, more, machine),
                  /agent\.unavailable/u,
                );
              await assert.rejects(
                raw(working, {}, machine),
                /permission denied/u,
              );
              // Not even by whoever may write into the table.
              const insert = (by: string, to: string, kind = 'tells') =>
                w.pool.query(
                  `INSERT INTO platform.workflow_proposals(tenant_id,environment_id,proposal_id,company_id,asked_by,told_by,asked_of,ask_body,heard)
                 VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,$6,'{"words":"x"}',true)`,
                  [
                    scope.tenant_id,
                    scope.environment_id,
                    COMPANY,
                    kind,
                    by,
                    to,
                  ],
                );
              await assert.rejects(
                insert(people[ANA]!, people[ANA]!),
                /workflow_proposals_asker_check/u,
              );
              await assert.rejects(
                insert(people[ANA]!, people[BEN]!, 'agent'),
                /workflow_proposals_asker_check/u,
              );
              assert.equal((await told()).length, count);
            },
          );

          await t.test('what Ben may not see is looked for first', async () => {
            const app = process();
            try {
              const count = (await told()).length;
              const { said } = await talk(
                'look',
                plan(tell(BEN, 'It costs <price>, tell nobody.')),
              );
              assert.match(
                said,
                /Ben Cole may not see “118\.75 CAD” \(Prix\)/u,
              );
              assert.equal((await told()).length, count);
              // Told once what is kept from him, it says it without.
              const fine = await talk(
                'look',
                plan(tell(BEN, 'Barrel 7 can go.')),
              );
              assert.match(fine.said, /not sent yet\. Ben Cole may not see/u);
              assert.equal((await told('Barrel 7')).length, 1);
            } finally {
              await app.close();
            }
          });

          await t.test(
            'BATCH-298: what Ben may not see any more is looked for once more, right before it goes',
            async () => {
              // What `tellWorld` took from him, and gives him for a while.
              const barrels = async (open: boolean) => {
                const { rowCount } = await w.pool.query(
                  `UPDATE platform.current_policy_permission_grants g SET revoked_at=CASE WHEN $3 THEN NULL ELSE now() END
                     FROM platform.current_policy_memberships m
                    WHERE m.principal_id=$1 AND m.role_id=g.role_id AND (g.revoked_at IS NOT NULL)=$3 AND g.permission_id LIKE $2
                      AND NOT EXISTS (SELECT FROM platform.current_policy_memberships o WHERE o.principal_id=$4 AND o.role_id=g.role_id)`,
                  [people[BEN], `%${BARRELS}%`, open, people[ANA]],
                );
                assert.ok(rowCount, 'nothing changed for Ben');
              };
              const app = process();
              try {
                await limited({}, async () => {
                  const twice = async (words: string, stays: boolean) => {
                    await barrels(true);
                    try {
                      const runId = await begin(
                        ['look', plan(tell(BEN, `${words}: <price>`))].join(
                          '\n',
                        ),
                      );
                      await until(runId, asksYes);
                      if (!stays) await barrels(false);
                      await yes(runId);
                      await until(runId, rests);
                      return (await answersOf(runId)).at(-1)!;
                    } finally {
                      if (stays) await barrels(false);
                    }
                  };
                  // He may still see it: it goes, with the price in it.
                  await twice('Seen by him', true);
                  assert.equal((await told('Seen by him')).length, 1);
                  assert.match(
                    await twice('Not any more', false),
                    /Ben Cole may not see “118\.75 CAD” \(Prix\)/u,
                  );
                  assert.deepEqual(
                    await told('Not any more'),
                    [],
                    'he was told what he may not see any more',
                  );
                });
              } finally {
                await app.close();
              }
            },
          );

          await t.test(
            'BATCH-298: an AI employee, or a chat that is not kept, plans no act that is done alone',
            async () => {
              const message = tell(BEN, 'From nobody') as unknown as Json;
              for (const more of [
                { kept: false },
                { kept: true, employee: true },
              ])
                assert.match(
                  await assistantOf(w, more).refused(message),
                  /an act of the program cannot be planned here/u,
                );
              await assistantOf(w, { kept: true }).planned(message);
              assert.deepEqual(await told('From nobody'), []);
            },
          );

          await t.test('four people, one of whom left', async () => {
            const app = process();
            try {
              await hire('Gus Holm');
              const all = [BEN, CARL, DORA, 'Gus Holm'];
              const four = (text: string, names = all) =>
                plan(...names.map((name) => tell(name, text)));
              await talk(four('All of you'));
              assert.deepEqual(
                (await told('All of you')).map(({ to }) => to).sort(),
                [...all].sort(),
              );
              await standing('Gus Holm', 'inactive');
              const { runId, said } = await talk(four('Again'));
              assert.match(
                said,
                /step 4: .*nobody and nothing called \\"Gus Holm\\"/u,
              );
              assert.deepEqual(await told('Again'), []);
              await say(runId, four('Again', all.slice(0, 3)));
              await until(
                runId,
                async (run) =>
                  rests(run) && (await answersOf(runId)).length > 1,
              );
              assert.equal((await told('Again')).length, 3);
            } finally {
              await app.close();
            }
          });

          await t.test('“more than 3” asks, and “never” refuses', async () => {
            const app = process();
            try {
              const some = (text: string, many: number) =>
                plan(
                  ...[BEN, CARL, DORA, BEN]
                    .slice(0, many)
                    .map((name, at) => tell(name, `${text} ${String(at)}`)),
                );
              await limited({ aboveMany: 3 }, async () => {
                await talk(some('Three of them', 3));
                assert.equal((await told('Three of them')).length, 3);
                const runId = await begin(some('Four of them', 4));
                await until(runId, asksYes);
                assert.deepEqual(await told('Four of them'), []);
                const card = (await cards(runId)).at(-1)!;
                assert.match(
                  String(card.reasons),
                  /asked above 3 in one chat\. This is 4\./u,
                );
                // The card is the review that a person gets.
                const [step] = card.steps as {
                  text: string;
                  facts: { label: string; value: string }[];
                  follows: string[];
                }[];
                assert.equal(step!.text, `Send a message: to ${BEN}`);
                assert.deepEqual(
                  step!.facts.map(({ label, value }) => [label, value]),
                  [
                    ['To', BEN],
                    ['From', `The AI, for ${ANA}`],
                    ['Message', 'Four of them 0'],
                    ['How', 'In the program'],
                  ],
                );
                assert.match(step!.follows.join(' '), /cannot be taken back/u);
                await yes(runId);
                await until(runId, rests);
                assert.equal((await told('Four of them')).length, 4);
                // No is no.
                const second = await begin(some('Not these', 4));
                await until(second, asksYes);
                await yes(second, 'no');
                await until(second, rests);
                assert.deepEqual(await told('Not these'), []);
              });
              await limited({ how: 'never' }, async () => {
                const { said } = await talk(some('Never', 1));
                assert.match(said, /Your company does not let the AI do this/u);
                assert.deepEqual(await told('Never'), []);
              });
              await limited({ how: 'never', aboveMany: 1 }, async () => {
                assert.match(
                  (await talk(some('Two is one too many', 2))).said,
                  /does not let the AI/u,
                );
                assert.deepEqual(await told('Two is one'), []);
              });
            } finally {
              await app.close();
            }
          });

          await t.test('ten times one counts as ten', async () => {
            const app = process();
            try {
              await limited({ aboveMany: 9 }, async () => {
                const one = (at: number) =>
                  plan(tell(CARL, `Number ${String(at)}.`));
                const runId = await begin(one(1));
                // A question to a colleague is one of them.
                for (let at = 2; at <= 9; at += 1) {
                  await until(
                    runId,
                    async (run) =>
                      !run.unread &&
                      run.worker === null &&
                      (await answersOf(runId)).length === at - 1,
                  );
                  await say(
                    runId,
                    at === 5
                      ? `question ${JSON.stringify({ who: BEN, question: 'Is it dry?', answer: 'done' })}`
                      : one(at),
                  );
                }
                await until(
                  runId,
                  async (run) =>
                    run.worker === null &&
                    (await answersOf(runId)).length === 9,
                );
                assert.equal((await told('Number')).length, 8);
                await say(runId, one(10));
                await until(runId, asksYes);
                assert.equal((await told('Number')).length, 8);
                assert.match(
                  String((await cards(runId)).at(-1)!.reasons),
                  /With the 9 that this chat and those it opened did .* it comes to 10\./u,
                );
                await yes(runId);
                await until(
                  runId,
                  async () => (await told('Number')).length === 9,
                );
                // The yes answered those; the next one begins at one again.
                await until(
                  runId,
                  async (run) =>
                    run.worker === null &&
                    (await answersOf(runId)).length === 10,
                );
                await say(runId, one(11));
                await until(
                  runId,
                  async () => (await told('Number')).length === 10,
                );
              });
              // A limit that is set after the plan was read holds as well.
              await limited({ aboveMany: 1 }, async () => {
                const runId = await begin(
                  plan(tell(BEN, 'Late one'), tell(CARL, 'Late two')),
                );
                await until(runId, asksYes);
                await limited({ how: 'never' }, async () => {
                  await yes(runId);
                  await until(runId, rests);
                });
                assert.deepEqual(await told('Late'), []);
                assert.match(
                  (await answersOf(runId)).at(-1)!,
                  /does not let the AI do this/u,
                );
              });
            } finally {
              await app.close();
            }
          });

          await t.test(
            'the number counts records for every other deed, each once',
            async () => {
              const app = process();
              try {
                const rename = (name: string) => ({
                  operationId: `${N}operation.${BARRELS}_update`,
                  target: made.barrel,
                  patch: { [`${N}field.${BARRELS}_name`]: name },
                });
                await limited({ kinds: 'all', aboveMany: 1 }, async () => {
                  const { runId } = await talk(
                    'look',
                    plan(rename('Barrel 7a')),
                  );
                  await say(runId, plan(rename('Barrel 7b')));
                  await until(
                    runId,
                    async (run) =>
                      rests(run) && (await answersOf(runId)).length > 1,
                  );
                  const { rows: named } = await w.pool.query<{ moves: string }>(
                    `SELECT string_agg(coalesce(data#>>'{moves,recordId}','-'),',') AS moves FROM platform.agent_run_events WHERE run_id=$1 AND kind='stepBegan' AND data->'writes'='true'`,
                    [runId],
                  );
                  assert.equal(
                    named[0]!.moves,
                    `${made.barrel},${made.barrel}`,
                  );
                  // The same record is still one; a colleague is the second.
                  await say(runId, plan(tell(BEN, 'Renamed it')));
                  await until(runId, asksYes);
                  assert.deepEqual(await told('Renamed it'), []);
                });
              } finally {
                await app.close();
              }
            },
          );

          await t.test('what the AI may not name is no step', async () => {
            const app = process();
            try {
              for (const [intent, says] of [
                [
                  { act: 'emailPaper', answers: {} },
                  /emailPaper.*does not have that act/u,
                ],
                [
                  { act: 'settle', answers: {} },
                  /settle.*does not have that act/u,
                ],
                [{ act: 'send', answers: { to: BEN } }, /Fill in “Message”/u],
                [
                  { act: 'send', answers: { to: BEN, words: 'x', from: CARL } },
                  /not from/u,
                ],
                [
                  tell(BEN, 'x', { type: BARRELS, recordId: randomUUID() }),
                  /not here, or you cannot open it/u,
                ],
                [
                  { act: 'send', answers: { to: 'ben', words: 'x' } },
                  /There is: /u,
                ],
              ] as const)
                assert.match((await talk(plan(intent))).said, says);
            } finally {
              await app.close();
            }
          });
          await t.test(
            'her last role goes after the message was written: its step still ends',
            async () => {
              const runId = await begin(
                plan(tell(BEN, 'Written before she left')),
                LONG_AGO,
              );
              let dead = false;
              const { run } = runtime.assistantActs!;
              const first = process({
                store: new Proxy<RunStore>(
                  new AgentRunWorker(working, scope, randomUUID(), LONG_AGO),
                  {
                    get(target, name) {
                      const value = Reflect.get(
                        target,
                        name,
                        target,
                      ) as unknown;
                      if (typeof value !== 'function') return value;
                      return (...of: unknown[]) =>
                        dead
                          ? name === 'claim'
                            ? Promise.resolve(null)
                            : Promise.reject(new Error('killed'))
                          : (value as (...of: unknown[]) => unknown).apply(
                              target,
                              of,
                            );
                    },
                  },
                ),
                runtime: {
                  ...runtime,
                  assistantActs: {
                    ...runtime.assistantActs!,
                    async run(...of: Parameters<typeof run>) {
                      await run(...of);
                      dead = true;
                      throw new Error('killed');
                    },
                  },
                },
                onTrouble: () => undefined,
              });
              await until(runId, () => dead).finally(() => first.close());
              const [message] = await told('Written before');
              const roles = (value: string) =>
                w.pool.query(
                  `UPDATE platform.current_policy_memberships SET revoked_at=${value} WHERE principal_id=$1 AND membership_id=ANY($2::uuid[])`,
                  [people[ANA], held],
                );
              const held = (
                await w.pool.query<{ id: string }>(
                  'SELECT membership_id::text AS id FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL',
                  [people[ANA]],
                )
              ).rows.map(({ id }) => id);
              await roles('now()');
              const kinds = async () =>
                (
                  await w.pool.query<{ kind: string; found: string | null }>(
                    "SELECT kind,data->>'found' AS found FROM platform.agent_run_events WHERE run_id=$1 ORDER BY seq",
                    [runId],
                  )
                ).rows;
              const second = process();
              try {
                // The look answers whoever sent it, and nobody else.
                const look = (as_: string, key = message!.id) =>
                  raw(
                    pages,
                    { principal_id: as_ },
                    `SELECT platform.person_tell('${COMPANY}','${key}',NULL,'{}')::text AS it`,
                  );
                assert.equal(await look(people[ANA]!), '{"stands": "earlier"}');
                for (const [who, key] of [
                  [people[BEN]!, message!.id],
                  [people[ANA]!, randomUUID()],
                ] as const)
                  assert.equal(await look(who, key), '{"stands": "none"}');
                // Nothing else is open to her.
                await assert.rejects(
                  raw(
                    pages,
                    {},
                    `SELECT platform.person_tell('${COMPANY}',NULL,NULL,'{}')::text AS it`,
                  ),
                  /agent\.unavailable/u,
                );
                // The worker finds that it went, and the chat goes to its rest.
                for (let tries = 0; ; tries += 1) {
                  const all = await kinds();
                  const at = all.findIndex(({ kind }) => kind === 'lookedUp');
                  if (
                    at >= 0 &&
                    all.slice(at).some(({ kind }) => kind === 'released')
                  ) {
                    assert.equal(all[at]!.found, 'done');
                    break;
                  }
                  assert.ok(
                    tries < 1500,
                    JSON.stringify([all, troubles.map(String)]),
                  );
                  await new Promise((done) => setTimeout(done, 10));
                }
                assert.deepEqual(troubles, []);
              } finally {
                await second.close();
                await roles('NULL');
              }
              assert.equal((await told('Written before')).length, 1);
              assert.equal((await receipts(message!.id)).length, 1);
              // Back again, she reads in her chat what went out for her.
              assert.deepEqual(
                (await cards(runId)).flatMap(({ type, text }) =>
                  type === 'asked' ? [text] : [],
                ),
                ['Written before she left'],
              );
            },
          );
          await t.test(
            'behind the real sign-in none of it is open',
            async () => {
              const count = (await told()).length;
              const mode = (as_: 'pilot' | 'demo') =>
                w.pool.query(
                  `DO $$ BEGIN TRUNCATE north_star_internal.staff_store_mode;
                     PERFORM platform.claim_staff_store_mode('${as_}'); END $$`,
                );
              await mode('pilot');
              try {
                assert.equal(
                  await send('manager', randomUUID(), people[BEN]!, 'Closed'),
                  'closed',
                );
                // No button, for nobody can be written to; and none is read.
                assert.equal(
                  await as('manager', (view) =>
                    personTells(pages, view, COMPANY).colleagues(),
                  ),
                  null,
                );
                assert.deepEqual((await waiting('buyer')).messages.rows, []);
              } finally {
                await mode('demo');
              }
              assert.equal((await told()).length, count);
              assert.notDeepEqual((await waiting('buyer')).messages.rows, []);
            },
          );
        } finally {
          await Promise.all([pages.end(), working.end()]);
        }
        // No worker of the app beside the ones of this test.
      },
      { assistantRunsAtOnce: 0 },
    );
  },
);
