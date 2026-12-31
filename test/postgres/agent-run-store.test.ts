// postgres-suite: postgres-850 (estimate 30 s)
// AI-BASE-1: runs of the AI, kept in PostgreSQL. No model and no page: made-up
// deeds in a table of their own, which refuses a second one under the same key.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  nextRunAct,
  RUN_LIMITS,
  RunRefusal,
  runStepKey,
  type RunRefusalCode,
} from '../../packages/operations-agent/src/run-state.js';
import {
  AgentRunMovedOn,
  AgentRunNotThere,
  AgentRunsOfPerson,
  AgentRunUnreadable,
  AgentRunWorker,
  AgentTaskNotOver,
  type HeldRun,
  type RunClock,
} from '../../packages/postgres-provider/src/agent-run-store.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { survivePoolClientErrors } from '../../packages/postgres-provider/src/pool-client-errors.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const TABLES = [
  'agent_runs',
  'agent_run_events',
  'agent_run_contents',
  'agent_messages',
  'agent_task_lists',
  'agent_task_events',
  'agent_task_contents',
];
/** A worker that died long enough ago to be replaced. */
const LONG_AGO: RunClock = (database) =>
  database - 2 * RUN_LIMITS.silentMilliseconds;
const words = (body: string) => [{ what: 'text', body }];
const refusedAs = (code: RunRefusalCode) => (error: unknown) =>
  error instanceof RunRefusal && error.code === code;

test('the runs of the AI in the database', async (t) => {
  await withEphemeralPostgres(
    'agent-run-store',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      const login = (user: string) => {
        const made = new pg.Pool({ ...connection, user, max: 6 });
        survivePoolClientErrors(made);
        return made;
      };
      const pages = login('north_star_runtime');
      const working = login('north_star_workflow_worker');
      const west = randomUUID();
      const east = randomUUID();
      const [ann, bob] = [randomUUID(), randomUUID()] as const;
      const scopes: { tenant_id: string; environment_id: string }[] = [];
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        await admin.query(
          'CREATE TABLE public.deeds (key uuid PRIMARY KEY, run_id uuid NOT NULL, deed integer NOT NULL)',
        );
        // The same people in two installations: only the walls differ.
        for (const slug of ['one', 'other']) {
          const [tenant, environment, role] = [
            randomUUID(),
            randomUUID(),
            randomUUID(),
          ];
          await admin.query(
            'INSERT INTO platform.tenants(id,slug) VALUES($1,$2)',
            [tenant, slug],
          );
          await admin.query(
            "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'demo')",
            [tenant, environment],
          );
          await admin.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'dispatch')",
            [tenant, environment, role],
          );
          for (const [who, company] of [
            [ann, west],
            [ann, east],
            [bob, west],
          ])
            await admin.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id) VALUES($1,$2,$3,$4,gen_random_uuid(),$5)',
              [tenant, environment, role, who, company],
            );
          scopes.push({ tenant_id: tenant, environment_id: environment });
        }
        const [here, elsewhere] = scopes as [
          (typeof scopes)[0],
          (typeof scopes)[0],
        ];
        const as = async (
          principalId: string,
          company = west,
          scope = here,
          clock?: RunClock,
        ) =>
          new AgentRunsOfPerson(
            pages,
            await new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId: scope.tenant_id,
              environmentId: scope.environment_id,
              principalId,
            })).enter({}),
            company,
            clock,
          );
        const worker = (scope = here, clock?: RunClock) =>
          new AgentRunWorker(working, scope, randomUUID(), clock);
        const begin = async (
          person: AgentRunsOfPerson,
          title = 'A chat',
          limit = 1000,
        ) => {
          const runId = randomUUID();
          await person.begin(
            { runId, limit, mayWrite: true, title },
            words('Do it, please'),
          );
          return runId;
        };
        const count = async (table: string, runId: string) =>
          Number(
            (
              await admin.query<{ n: string }>(
                `SELECT count(*) AS n FROM platform.${table} WHERE run_id=$1`,
                [runId],
              )
            ).rows[0]!.n,
          );
        /** Straight to the database, past the fold, as one of the logins. */
        const raw = async (
          by: pg.Pool,
          settings: Record<string, string>,
          sql: string,
          values: unknown[] = [],
        ) => {
          const client = await by.connect();
          try {
            await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            for (const [name, value] of Object.entries(settings))
              await client.query('SELECT set_config($1,$2,true)', [
                `north_star.${name}`,
                value,
              ]);
            const result = await client.query<Record<string, unknown>>(
              sql,
              values,
            );
            await client.query('COMMIT');
            return result.rows;
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
          }
        };
        const place = {
          tenant_id: here.tenant_id,
          environment_id: here.environment_id,
        };
        const signedIn = { ...place, principal_id: ann };
        const APPEND = 'SELECT platform.agent_run_append($1,$2,$3,$4,$5)';
        const HEAD = JSON.stringify({ status: 'open', standing: {} });
        const one = (kind: string, data: object = {}, at = Date.now() - 5) =>
          JSON.stringify([{ kind, at, data }]);
        /** Lets a run end, so that the next test has nothing due but its own. */
        const finish = async (held: HeldRun, by: AgentRunWorker) =>
          by.add(held, [
            ...(held.run.unread > 0
              ? [{ event: { kind: 'read', count: held.run.unread } } as const]
              : []),
            { event: { kind: 'ended', end: 'done' } },
          ]);

        await t.test(
          'nobody but the person, in that company, reaches a run',
          async () => {
            const mine = await as(ann);
            const runId = await begin(mine, 'Private');
            assert.equal((await mine.open(runId)).seq, 2);
            assert.equal((await mine.list())[0]!.title, 'Private');
            assert.deepEqual(
              (await mine.words(runId)).map((w) => [w.what, w.body]),
              [
                ['title', 'Private'],
                ['text', 'Do it, please'],
              ],
            );
            const others = {
              'another person': await as(bob),
              'another company': await as(ann, east),
              'another customer': await as(ann, west, elsewhere),
            };
            const listId = randomUUID();
            await mine.changeTasks(listId, [
              {
                event: { kind: 'added', taskId: 'a', after: [] },
                words: words('Ring them'),
              },
            ]);
            for (const [who, other] of Object.entries(others)) {
              for (const reach of [
                () => other.open(runId),
                () => other.words(runId),
                () => other.add(runId, [{ event: { kind: 'said' } }]),
                () => other.add(runId, [{ event: { kind: 'stopAsked' } }]),
                () => other.erase(runId),
                () => other.eraseTask(listId, 'a'),
              ])
                await assert.rejects(reach(), AgentRunNotThere, who);
              assert.deepEqual(await other.list(), [], who);
              assert.deepEqual(await other.taskLists(), [], who);
              assert.equal(await other.tasks(listId), null, who);
              // Its id does not make somebody else's list one's own.
              if (who !== 'another customer')
                await assert.rejects(
                  other.changeTasks(listId, [
                    { event: { kind: 'added', taskId: 'b', after: [] } },
                  ]),
                  AgentRunMovedOn,
                  who,
                );
            }
            assert.equal(await worker(elsewhere).claim(), null);
            // A company the person does not belong to, or no longer.
            const stranger = await as(bob, east);
            await assert.rejects(stranger.list(), AgentRunNotThere);
            const later = await as(ann, east);
            const inEast = await begin(later);
            await admin.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2',
              [ann, east],
            );
            await assert.rejects(later.open(inEast), AgentRunNotThere);
            await admin.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1 AND legal_entity_id=$2',
              [ann, east],
            );
            for (const table of TABLES)
              for (const by of [pages, working])
                for (const sql of [
                  `SELECT * FROM platform.${table}`,
                  `INSERT INTO platform.${table} DEFAULT VALUES`,
                  `DELETE FROM platform.${table}`,
                ])
                  await assert.rejects(
                    by.query(sql),
                    /permission denied/u,
                    sql,
                  );
            const by = worker();
            for (
              let held: HeldRun | null = await by.claim();
              held;
              held = await by.claim()
            )
              await finish(held, by);
          },
        );

        await t.test(
          'neither login says what is the other one’s to say',
          async () => {
            const mine = await as(ann);
            const runId = await begin(mine);
            const held = (await worker().claim())!;
            assert.equal(held.run.runId, runId);
            // The worker cannot speak, say yes, settle a doubt, raise the limit,
            // stop a chat of a person or begin one in their name.
            for (const kind of [
              'said',
              'answered',
              'settled',
              'goOn',
              'stopAsked',
              'named',
            ])
              await assert.rejects(
                raw(working, place, APPEND, [runId, null, 3, one(kind), HEAD]),
                /agent\.notYours/u,
                kind,
              );
            // Nor label what it writes itself as the person's.
            const labelled = (what: string) =>
              raw(working, place, APPEND, [
                runId,
                null,
                3,
                JSON.stringify([
                  {
                    kind: 'spent',
                    at: Date.now() - 5,
                    data: { amount: 0, fence: 1 },
                    contents: [
                      { what: 'card', body: {} },
                      { what, body: {} },
                    ],
                  },
                ]),
                HEAD,
              ]);
            for (const what of ['said', 'undo', 'erased'])
              await assert.rejects(labelled(what), /agent\.notYours/u, what);
            const fresh = randomUUID();
            for (const leadId of [null, runId])
              await assert.rejects(
                raw(working, place, APPEND, [
                  fresh,
                  null,
                  0,
                  one('began', {
                    runId: fresh,
                    leadId,
                    limit: 1,
                    mayWrite: true,
                  }),
                  HEAD,
                ]),
                /agent\.notYours/u,
              );
            for (const kind of [
              'taken',
              'stepBegan',
              'ended',
              'wasTold',
              'timeUp',
            ])
              await assert.rejects(
                raw(pages, signedIn, APPEND, [runId, west, 3, one(kind), HEAD]),
                /agent\.notYours/u,
                kind,
              );
            for (const sql of [
              'SELECT platform.agent_run_due(1,NULL)',
              `SELECT platform.agent_run_heard('${runId}',1,1,1)`,
              `SELECT platform.agent_run_save('${runId}',1,1,'{}',NULL)`,
              `SELECT platform.agent_task_lists_worked('${runId}')`,
            ])
              await assert.rejects(
                raw(pages, signedIn, sql),
                /permission denied/u,
              );
            // Which chats there are it sees only for a run, and that person's.
            for (const run of ['NULL', `'${randomUUID()}'`])
              await assert.rejects(
                raw(
                  working,
                  place,
                  `SELECT platform.agent_runs_of('${west}',${run},1)`,
                ),
                /agent\.unavailable/u,
              );
            for (const sql of [
              `SELECT platform.agent_run_erase('${runId}','${west}')`,
              `SELECT platform.agent_task_erase('${runId}','${west}','a')`,
            ])
              await assert.rejects(
                raw(working, place, sql),
                /permission denied/u,
              );
            // The AI, working for this person through the pages' login, is not them:
            // or it could say yes to its own question.
            for (const mark of ['ai_issuance_id', 'standing_authority_id'])
              await assert.rejects(
                raw(pages, { ...signedIn, [mark]: randomUUID() }, APPEND, [
                  runId,
                  west,
                  3,
                  one('said'),
                  HEAD,
                ]),
                /agent\.unavailable/u,
                mark,
              );
            // No time that has not come, and none before the last event.
            for (const at of [1, Date.now() + 60_000])
              await assert.rejects(
                raw(pages, signedIn, APPEND, [
                  runId,
                  west,
                  3,
                  one('said', {}, at),
                  HEAD,
                ]),
                /agent\.clock/u,
              );
            assert.equal(await count('agent_run_events', runId), 3);
            await finish(held, worker());
          },
        );

        await t.test(
          'after a Stop nothing is noted as read, and a history that has it opens',
          async () => {
            const mine = await as(ann);
            const by = worker();
            const stopThenSay = async () => {
              const runId = await begin(mine);
              const held = (await by.claim())!;
              assert.equal(held.run.runId, runId);
              await mine.add(runId, [{ event: { kind: 'stopAsked' } }]);
              await mine.add(runId, [{ event: { kind: 'said' } }]);
              return { runId, held };
            };
            const { runId, held } = await stopThenSay();
            const read = { event: { kind: 'read', count: 1 } } as const;
            for (const write of [
              () => by.add(held, [read]),
              () => by.addTogether(held, [read], () => true),
            ])
              await assert.rejects(
                write(),
                (error) =>
                  error instanceof RunRefusal && error.code === 'notOpen',
                'the word after a Stop counts as read, and never has an answer',
              );
            assert.equal((await mine.open(runId)).run.unread, 1);
            await by.add(held, [{ event: { kind: 'ended', end: 'stopped' } }]);
            const again = (await by.claim())!;
            assert.equal(again.run.runId, runId);
            await finish(again, by);

            // One that was written before this rule: past the store, as it stood.
            const old = await stopThenSay();
            const { seq } = await mine.open(old.runId);
            await admin.query(
              `INSERT INTO platform.agent_run_events SELECT tenant_id,environment_id,run_id,$2,'read',jsonb_build_object('fence',$3::int,'count',1),at,false FROM platform.agent_run_events WHERE run_id=$1 AND seq=$2-1`,
              [old.runId, seq + 1, old.held.fence],
            );
            await admin.query(
              'UPDATE platform.agent_runs SET seq=$2 WHERE run_id=$1',
              [old.runId, seq + 1],
            );
            assert.equal((await mine.open(old.runId)).run.unread, 0);
            await by.add(old.held, [
              { event: { kind: 'ended', end: 'stopped' } },
            ]);
          },
        );

        await t.test('of two that write at once, one wins', async () => {
          const mine = await as(ann);
          const first = await begin(mine);
          const took = await Promise.all([worker().claim(), worker().claim()]);
          assert.equal(took.filter(Boolean).length, 1);
          await finish(took.find(Boolean)!, worker());

          const many = new Set<string>();
          for (let i = 0; i < 12; i += 1) many.add(await begin(mine));
          const claimed: string[] = [];
          await Promise.all(
            Array.from({ length: 4 }, async () => {
              const by = worker();
              for (
                let held: HeldRun | null = await by.claim();
                held;
                held = await by.claim()
              ) {
                claimed.push(held.run.runId);
                await finish(held, by);
              }
            }),
          );
          assert.deepEqual(claimed.toSorted(), [...many].sort());

          // Past the fold and its lock: the number alone decides.
          await mine.add(first, [{ event: { kind: 'said' } }]);
          const { seq } = await mine.open(first);
          const race = await Promise.allSettled(
            [1, 2].map(() =>
              raw(pages, signedIn, APPEND, [
                first,
                west,
                seq,
                one('said', {}, Date.now()),
                HEAD,
              ]),
            ),
          );
          assert.deepEqual(race.map((r) => r.status).toSorted(), [
            'fulfilled',
            'rejected',
          ]);
          assert.match(
            String(race.find((r) => r.status === 'rejected')!.reason),
            /agent\.sequence/u,
          );
          assert.equal((await mine.open(first)).seq, seq + 1);

          // One that was thought dead comes back: nothing of it is written, not
          // even what carries no fence.
          const old = (await worker(here, LONG_AGO).claim()) as HeldRun | null;
          assert.equal(old, null, 'due only since the last event');
          const past = await begin(await as(ann, west, here, LONG_AGO));
          const gone = worker(here, LONG_AGO);
          let lost: HeldRun = (await gone.claim([first]))!;
          assert.equal(lost.run.runId, past);
          const next = worker();
          const held = (await next.claim([first]))!;
          assert.equal(held.run.runId, past);
          assert.equal(held.fence, lost.fence + 1);
          for (const event of [
            { kind: 'spent', amount: 1 },
            { kind: 'paused' },
          ] as const)
            await assert.rejects(
              worker().add(lost, [{ event }]),
              refusedAs('notTheWorker'),
            );
          await assert.rejects(worker().heard(lost), refusedAs('notTheWorker'));
          // One that says that it is there keeps its run, without an event.
          lost = await next.heard(held);
          assert.equal(lost.seq, held.seq);
          assert.ok(lost.run.worker!.heardAt >= held.run.worker!.heardAt);
          // And hears of a Stop that way.
          await mine.add(past, [{ event: { kind: 'stopAsked' } }]);
          const stopped = await next.heard(lost);
          assert.equal(stopped.run.status, 'stopping');
          await next.add(stopped, [
            { event: { kind: 'ended', end: 'stopped' } },
          ]);
          for (let h = await next.claim(); h; h = await next.claim())
            await finish(h, next);
        });

        class Died extends Error {}
        /** Works on a run until it is over; `dieAt`: the program is gone there. */
        const live = async (by: AgentRunWorker, deeds: number, dieAt = 0) => {
          let moment = 0;
          const die = () => {
            moment += 1;
            if (moment === dieAt) throw new Died();
          };
          let held: HeldRun | null = await by.claim();
          assert.ok(held, 'there is a run to do');
          die();
          const { runId } = held.run;
          const known = async (no: number) =>
            (
              await admin.query('SELECT 1 FROM public.deeds WHERE key=$1', [
                runStepKey(runId, no),
              ])
            ).rowCount === 1;
          for (;;) {
            const act = nextRunAct(held.run, by.workerId, held.run.at);
            if (act.do === 'lookUp') {
              const { no } = act.steps[0]!;
              const found = (await known(no)) ? 'done' : 'notDone';
              held = await by.add(held, [
                { event: { kind: 'lookedUp', no, found } },
              ]);
              continue;
            }
            let no = held.run.steps.length + 1;
            if (act.do === 'tryAgain') no = act.steps[0]!.no;
            else if (act.do !== 'think') return assert.fail(act.do);
            if (no > deeds) {
              await finish(held, by);
              die();
              return moment;
            }
            held = await by.add(held, [
              {
                event: {
                  kind: 'stepBegan',
                  no,
                  tool: 'do',
                  input: String(no),
                  writes: true,
                  yes: null,
                },
                words: [{ what: 'input', body: { deed: no } }],
              },
            ]);
            die();
            // A second one under the same key would be an error here.
            await admin.query('INSERT INTO public.deeds VALUES($1,$2,$3)', [
              runStepKey(runId, no),
              runId,
              no,
            ]);
            die();
            held = await by.add(held, [
              { event: { kind: 'stepEnded', no, how: 'done' } },
            ]);
            die();
          }
        };

        await t.test(
          'a program that dies in the middle of a job is followed by one that does every deed once',
          async () => {
            const deeds = 4;
            const mine = await as(ann, west, here, LONG_AGO);
            let moments = 0;
            for (let dieAt = 1; dieAt <= 2 + deeds * 3; dieAt += 1) {
              const runId = await begin(mine);
              await assert.rejects(
                live(worker(here, LONG_AGO), deeds, dieAt),
                Died,
              );
              moments += 1;
              // Dead at the very end, it had nothing left to do.
              if (dieAt < 2 + deeds * 3) await live(worker(), deeds);
              const { rows } = await admin.query<{ deed: number }>(
                'SELECT deed FROM public.deeds WHERE run_id=$1 ORDER BY deed',
                [runId],
              );
              assert.deepEqual(
                rows.map((r) => r.deed),
                [1, 2, 3, 4],
                `died at moment ${String(dieAt)}`,
              );
              assert.equal((await mine.open(runId)).run.status, 'done');
            }
            assert.equal(moments, 14);
          },
        );

        await t.test(
          'a connection cut while it writes leaves nothing half written',
          async () => {
            const mine = await as(ann);
            const runId = await begin(mine);
            const by = worker();
            const held = (await by.claim())!;
            await admin.query('BEGIN');
            await admin.query(
              'SELECT 1 FROM platform.agent_runs WHERE run_id=$1 FOR UPDATE',
              [runId],
            );
            const writing = assert.rejects(
              by.add(held, [
                { event: { kind: 'spent', amount: 5 }, words: words('x') },
              ]),
            );
            for (;;) {
              const { rowCount } = await pool.query(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_workflow_worker' AND wait_event_type='Lock'",
              );
              if (rowCount) break;
            }
            await admin.query('COMMIT');
            await writing;
            const after = await mine.open(runId);
            assert.equal(after.seq, held.seq);
            assert.equal(after.run.spent, 0);
            await finish(held, by);
          },
        );

        await t.test(
          'an open question outlives the program; the yes wakes the next one',
          async () => {
            const mine = await as(ann, west, here, LONG_AGO);
            const runId = await begin(mine);
            const first = worker(here, LONG_AGO);
            const held = (await first.claim())!;
            await first.add(held, [
              { event: { kind: 'read', count: 1 } },
              {
                event: {
                  kind: 'waits',
                  waitId: 'q',
                  for: { kind: 'yes', plan: 'p1', deeds: 1 },
                  until: null,
                },
                words: [{ what: 'plan', body: { move: 'the delivery' } }],
              },
              { event: { kind: 'slept', until: 'one' } },
            ]);
            const second = worker();
            assert.equal(await second.claim(), null, 'waiting costs nothing');
            const now = await as(ann);
            assert.equal(
              (await now.list()).find((c) => c.runId === runId)!.standing.now,
              'needsYes',
            );
            const answer = (plan: string) =>
              now.add(runId, [
                {
                  event: { kind: 'answered', waitId: 'q', answer: 'yes', plan },
                },
              ]);
            await assert.rejects(answer('p2'), refusedAs('otherPlan'));
            await answer('p1');
            await assert.rejects(answer('p1'), refusedAs('badWait'));
            const woken = (await second.claim())!;
            const yes = { waitId: 'q', plan: 'p1', deed: 1 };
            const deed = (no: number) =>
              ({
                kind: 'stepBegan',
                no,
                tool: 'do',
                input: 'i',
                writes: true,
                yes,
              }) as const;
            const done = await second.add(woken, [
              { event: deed(1) },
              { event: { kind: 'stepEnded', no: 1, how: 'done' } },
            ]);
            await assert.rejects(
              second.add(done, [{ event: deed(2) }]),
              refusedAs('deedDone'),
            );
            await finish(done, second);
            // Nobody answered in time: that is an answer too.
            const quiet = await begin(now);
            const waiting = (await second.claim())!;
            await second.add(waiting, [
              { event: { kind: 'read', count: 1 } },
              {
                event: {
                  kind: 'waits',
                  waitId: 't',
                  for: { kind: 'person', taskId: 'x' },
                  until: waiting.run.at + 400,
                },
              },
              { event: { kind: 'slept', until: 'one' } },
              { event: { kind: 'released' } },
            ]);
            assert.equal(await second.claim(), null);
            await new Promise((resolve) => setTimeout(resolve, 600));
            const late = (await second.claim())!;
            assert.equal(late.run.runId, quiet);
            assert.equal(late.run.waits[0]!.state, 'timeUp');
            await finish(late, second);
          },
        );

        await t.test(
          'chats write to each other, helpers work on the lead’s money, tasks are shared',
          async () => {
            const mine = await as(ann);
            const by = worker();
            const a = await begin(mine, 'A');
            const chatA = (await by.claim())!;
            const b = await begin(mine, 'B');
            let chatB: HeldRun = (await by.claim())!;
            const ofBob = await begin(await as(bob));
            const other = (await by.claim())!;
            assert.equal(other.run.runId, ofBob);

            let lead = await by.tell(chatA, b, words('Is the truck free?'));
            chatB = await by.heard(chatB);
            assert.equal(chatB.run.unread, 2);
            const heard = (await by.words(chatB)).at(-1)!;
            assert.deepEqual(
              [heard.fromRunId, heard.body],
              [a, 'Is the truck free?'],
            );
            await assert.rejects(
              by.tell(lead, ofBob, words('psst')),
              AgentRunNotThere,
            );
            assert.equal((await mine.open(a)).seq, lead.seq, 'nothing is left');
            assert.deepEqual(
              (await by.chats(lead)).map(({ runId }) => runId).toSorted(),
              (await mine.list()).map(({ runId }) => runId).toSorted(),
            );
            // A new name is only a name: also for a chat that is worked on.
            await mine.add(b, [
              {
                event: { kind: 'named' },
                words: [{ what: 'title', body: 'C' }],
              },
            ]);
            assert.equal(
              (await by.chats(lead)).find(({ runId }) => runId === b)!.title,
              'C',
            );
            chatB = await by.heard(chatB);
            assert.equal(chatB.run.unread, 2);
            // Told together with its own note, or neither of them.
            const note = (no: number) =>
              ({
                event: {
                  kind: 'stepBegan',
                  no,
                  tool: 'chat_tell',
                  input: 'x',
                  writes: false,
                  yes: null,
                },
              }) as const;
            await assert.rejects(
              by.tell(lead, b, words('twice'), [note(7)]),
              refusedAs('badStep'),
            );
            assert.equal((await mine.open(b)).seq, chatB.seq);
            lead = await by.tell(lead, b, words('once'), [
              note(1),
              { event: { kind: 'stepEnded', no: 1, how: 'done' } },
            ]);
            assert.equal(lead.run.steps.length, 1);
            chatB = await by.heard(chatB);
            assert.equal(chatB.run.unread, 3);

            const helper = randomUUID();
            lead = await by.beginHelper(
              lead,
              { runId: helper, limit: 1000, mayWrite: true },
              [{ what: 'title', body: 'Helper' }],
              words('Look at twenty'),
            );
            lead = await by.add(lead, [{ event: { kind: 'released' } }]);
            let help: HeldRun = (await by.claim())!;
            assert.equal(help.run.runId, helper);
            // What it has to do is a message of the one that opened it.
            assert.equal(help.run.unread, 1);
            assert.deepEqual(
              (await by.words(help)).map((w) => [w.what, w.body, w.fromRunId]),
              [
                ['title', 'Helper', null],
                ['text', 'Look at twenty', a],
              ],
            );
            assert.equal(
              await by.claim(),
              null,
              'the lead waits for its money',
            );
            assert.equal((await mine.open(helper)).run.leadId, a);
            help = await by.add(help, [
              { event: { kind: 'spent', amount: 300 } },
            ]);
            await finish(help, by);
            lead = (await by.claim())!;
            assert.equal(lead.run.runId, a);
            assert.equal(lead.run.spent, 300);
            const second = randomUUID();
            lead = await by.beginHelper(
              lead,
              { runId: second, limit: 100, mayWrite: true },
              [],
            );
            await by.stopHelpers(lead);
            const stopping = (await by.claim())!;
            assert.equal(stopping.run.status, 'stopping');
            await by.add(stopping, [
              { event: { kind: 'ended', end: 'stopped' } },
            ]);
            lead = await by.heard(lead);
            assert.equal(lead.run.helpers[1]!.state, 'stopped');

            const listId = randomUUID();
            await mine.changeTasks(listId, [
              {
                event: { kind: 'added', taskId: 'move', after: [] },
                words: words('Move the delivery'),
              },
              { event: { kind: 'added', taskId: 'tell', after: ['move'] } },
              { event: { kind: 'moved', taskId: 'tell', before: 'move' } },
            ]);
            assert.deepEqual(
              (await mine.tasks(listId))!.tasks.map(({ taskId }) => taskId),
              ['tell', 'move'],
            );
            assert.deepEqual(await by.taskLists(lead), [
              ...(await mine.taskLists()),
            ]);
            const take = (held: HeldRun, taskId: string) =>
              by.changeTasks(held, listId, [
                { event: { kind: 'taken', taskId } },
              ]);
            const both = await Promise.allSettled([
              take(lead, 'move'),
              take(chatB, 'move'),
            ]);
            assert.deepEqual(both.map((r) => r.status).toSorted(), [
              'fulfilled',
              'rejected',
            ]);
            const [has, hasNot] =
              both[0]!.status === 'fulfilled' ? [lead, chatB] : [chatB, lead];
            assert.equal(await by.tasks(other, listId), null, 'not Bob’s');
            await assert.rejects(take(other, 'tell'), /unknownTask/u);
            await assert.rejects(
              raw(
                working,
                place,
                'SELECT platform.agent_tasks_append($1,NULL,$2,4,$3)',
                [
                  listId,
                  hasNot.run.runId,
                  JSON.stringify([
                    {
                      kind: 'done',
                      data: { taskId: 'move', runId: has.run.runId },
                    },
                  ]),
                ],
              ),
              /agent\.notYours/u,
            );
            await assert.rejects(
              mine.eraseTask(listId, 'move'),
              AgentTaskNotOver,
            );
            // The chat that had it is over: another one may have it.
            await finish(has, by);
            assert.equal((await mine.tasks(listId))!.tasks[1]!.state, 'open');
            const taken = await take(hasNot, 'move');
            const steps = taken.run.steps.length;
            await assert.rejects(
              by.changeTasks(
                taken,
                listId,
                [{ event: { kind: 'done', taskId: 'move' } }],
                [note(steps + 5)],
              ),
              refusedAs('badStep'),
            );
            assert.equal((await mine.tasks(listId))!.tasks[1]!.state, 'taken');
            await by.changeTasks(taken, listId, [
              { event: { kind: 'done', taskId: 'move' } },
            ]);
            assert.equal(await mine.eraseTask(listId, 'move'), 1);
            const list = (await mine.tasks(listId))!;
            assert.deepEqual(
              [
                list.words[0]!.body,
                list.words[0]!.erased,
                list.tasks[1]!.state,
              ],
              [null, true, 'done'],
            );
            await finish(hasNot, by);
            await finish(other, by);

            // Erasing: only what is over, and with its helpers. The other chat
            // no longer shows what this one wrote to it; what happened stays.
            const open = await begin(mine);
            await assert.rejects(mine.erase(open), /agent\.stopFirst/u);
            await finish((await by.claim())!, by);
            // Between two words it rests: then it can be erased, and goes on.
            // Not while a chat that it opened is at work.
            const rests = await begin(mine, 'Rests');
            let resting: HeldRun = (await by.claim())!;
            const beside = randomUUID();
            resting = await by.beginHelper(
              resting,
              { runId: beside, limit: 10, mayWrite: false },
              words('Help'),
            );
            await by.add(resting, [
              { event: { kind: 'read', count: 1 } },
              { event: { kind: 'slept', until: 'word' } },
              { event: { kind: 'released' } },
            ]);
            await assert.rejects(mine.erase(rests), /agent\.stopFirst/u);
            await by.add((await by.claim())!, [
              { event: { kind: 'ended', end: 'done' } },
            ]);
            await by.add((await by.claim())!, [
              { event: { kind: 'slept', until: 'word' } },
              { event: { kind: 'released' } },
            ]);
            assert.equal(await mine.erase(rests), 3);
            assert.deepEqual(
              (await mine.words(rests)).flatMap((w) =>
                w.erased ? [] : [[w.what, w.body]],
              ),
              [['erased', true]],
            );
            assert.equal(await by.claim(), null, 'it wants a worker');
            await mine.add(rests, [
              { event: { kind: 'said' }, words: words('Go on') },
            ]);
            await finish((await by.claim())!, by);
            const before = (await mine.open(a)).run;
            // Its title and its words; what it wrote to B, twice; the title
            // of its helper and what that one had to do.
            assert.equal(await mine.erase(a), 6);
            assert.deepEqual((await mine.open(a)).run, before);
            assert.ok((await mine.words(a)).every((w) => w.erased && !w.body));
            assert.ok((await mine.words(helper)).every((w) => w.erased));
            assert.equal((await mine.words(b)).at(-1)!.body, null);
            assert.equal((await mine.words(b))[0]!.body, 'B');
            assert.equal(
              (await mine.list()).find((c) => c.runId === a)!.title,
              null,
            );
          },
        );

        await t.test(
          'a run of 30,000 events is taken in a moment, and is the same run',
          async (t) => {
            const mine = await as(ann);
            const runId = await begin(mine);
            const by = worker();
            let held: HeldRun = (await by.claim())!;
            assert.equal(held.run.runId, runId);
            const answer = 'x'.repeat(300);
            for (let no = 1; no <= 14_900; no += 100)
              held = await by.add(
                held,
                Array.from({ length: 100 }, (_, i) => [
                  {
                    event: {
                      kind: 'stepBegan',
                      no: no + i,
                      tool: 'erp_query',
                      input: String(no + i),
                      writes: false,
                      yes: null,
                    },
                  } as const,
                  {
                    event: {
                      kind: 'stepEnded',
                      no: no + i,
                      how: 'done',
                      result: String(no + i),
                    },
                    words: [{ what: 'result', body: { answer } }],
                  } as const,
                ]).flat(),
              );
            const middle = async (work: () => Promise<unknown>) => {
              const took: number[] = [];
              for (let i = 0; i < 7; i += 1) {
                const start = performance.now();
                await work();
                took.push(performance.now() - start);
              }
              return took.sort((x, y) => x - y)[3]!;
            };
            const open = () => mine.open(runId);
            const before = await open();
            assert.ok(before.seq > 29_800);
            const whole = await middle(open);
            held = await by.save(held);
            const saved = await middle(open);
            assert.deepEqual((await open()).run, before.run);
            // What came after it is folded on top.
            held = await by.add(held, [
              { event: { kind: 'spent', amount: 7 } },
            ]);
            assert.equal((await open()).run.spent, before.run.spent + 7);
            t.diagnostic(
              `${String(before.seq)} events: ${whole.toFixed(0)} ms from the first event, ${saved.toFixed(0)} ms from the saved state`,
            );
            assert.ok(saved < whole / 2);
            // One that other rules saved is not used: the events are the run.
            const other = held;
            await admin.query(
              'ALTER TABLE platform.agent_run_saves DISABLE TRIGGER USER',
            );
            await admin.query(
              "UPDATE platform.agent_run_saves SET version=version+1,state='{}' WHERE run_id=$1",
              [runId],
            );
            await admin.query(
              'ALTER TABLE platform.agent_run_saves ENABLE TRIGGER USER',
            );
            assert.deepEqual((await open()).run, other.run);
            await finish(held, by);
          },
        );

        await t.test(
          'of a chat and those it opened, one at a time asks what all did',
          async () => {
            const mine = await as(ann);
            const by = worker();
            const lead = await begin(mine);
            let held: HeldRun = (await by.claim())!;
            assert.equal(held.run.runId, lead);
            const helpers = [randomUUID(), randomUUID()];
            for (const runId of helpers)
              held = await by.beginHelper(
                held,
                { runId, limit: 100, mayWrite: true },
                words('Help'),
              );
            await by.add(held, [
              { event: { kind: 'read', count: 1 } },
              { event: { kind: 'released' } },
            ]);
            const others = [
              (await by.claim([lead]))!,
              (await by.claim([lead]))!,
            ];
            assert.deepEqual(
              others.map(({ run }) => run.runId).sort(),
              helpers.sort(),
            );
            // Somebody else has the lead for a moment, and both wait for it.
            const client = await pool.connect();
            const seen: number[] = [];
            let written = 0;
            let both: Promise<number>[] = [];
            try {
              await client.query('BEGIN');
              await client.query(
                'SELECT 1 FROM platform.agent_runs WHERE run_id=$1 FOR UPDATE',
                [lead],
              );
              both = others.map((one) =>
                by
                  .addTogether(
                    one,
                    [
                      {
                        event: {
                          kind: 'stepBegan',
                          no: 1,
                          tool: 'pay',
                          input: 'x',
                          writes: true,
                          yes: null,
                          moves: null,
                        },
                      },
                    ],
                    (runs) => {
                      assert.equal(runs.length, 3);
                      seen.push(runs.flatMap(({ steps }) => steps).length);
                      return true;
                    },
                  )
                  .then(() => (written += 1)),
              );
              await new Promise((done) => setTimeout(done, 300));
              assert.equal(written, 0, 'one did not wait for the lead');
            } finally {
              await client.query('COMMIT');
              client.release();
            }
            await Promise.all(both);
            // The second one sees what the first one began.
            assert.deepEqual(seen.sort(), [0, 1]);
            // Refused: nothing is written.
            const third = await by.heard(others[0]!);
            assert.equal(
              await by.addTogether(
                third,
                [{ event: { kind: 'spent', amount: 1 } }],
                () => false,
              ),
              null,
            );
            assert.equal((await by.heard(third)).seq, third.seq);
            for (const one of others)
              await finish(
                await by.add(await by.heard(one), [
                  { event: { kind: 'stepEnded', no: 1, how: 'done' } },
                ]),
                by,
              );
            await finish((await by.claim())!, by);
          },
        );

        await t.test('history stays, also for the installer', async () => {
          for (const table of TABLES) {
            const { rows } = await admin.query(
              `SELECT 1 FROM platform.${table} LIMIT 1`,
            );
            assert.equal(rows.length, 1, `${table} has something to lose`);
            for (const sql of [
              `DELETE FROM platform.${table}`,
              `TRUNCATE platform.${table} CASCADE`,
              `UPDATE platform.${table} SET environment_id=gen_random_uuid()`,
            ])
              await assert.rejects(admin.query(sql), /agent\.kept/u, sql);
          }
          for (const sql of [
            "UPDATE platform.agent_run_events SET data='{}'",
            `UPDATE platform.agent_runs SET owner_principal_id='${bob}'`,
            'UPDATE platform.agent_runs SET seq=0',
            `UPDATE platform.agent_run_contents SET body='"other"'`,
            `UPDATE platform.agent_run_contents SET body='"back"',erased_at=NULL WHERE body IS NULL`,
          ])
            await assert.rejects(admin.query(sql), /agent\.kept/u, sql);
        });

        await t.test(
          'a run that cannot be read holds up no other',
          async () => {
            const mine = await as(ann);
            const broken = await begin(mine);
            await admin.query(
              `INSERT INTO platform.agent_run_events SELECT tenant_id,environment_id,run_id,3,'ended','{"fence":9}',at,false FROM platform.agent_run_events WHERE run_id=$1 AND seq=2`,
              [broken],
            );
            await admin.query(
              'UPDATE platform.agent_runs SET seq=3,next_at=1 WHERE run_id=$1',
              [broken],
            );
            const fine = await begin(mine);
            const by = worker();
            await assert.rejects(
              by.claim(),
              (error) =>
                error instanceof AgentRunUnreadable && error.runId === broken,
            );
            const held = (await by.claim([broken]))!;
            assert.equal(held.run.runId, fine);

            // Not a check: what one write of a run costs here.
            let now: HeldRun = held;
            const took: number[] = [];
            for (let i = 0; i < 200; i += 1) {
              const start = performance.now();
              now = await by.add(now, [
                { event: { kind: 'spent', amount: 0 } },
              ]);
              took.push(performance.now() - start);
            }
            took.sort((x, y) => x - y);
            t.diagnostic(
              `one write: ${took[100]!.toFixed(1)} ms in the middle, ${took[190]!.toFixed(1)} ms at 95 of 100`,
            );
          },
        );
      } finally {
        admin.release();
        await pages.end();
        await working.end();
      }
    },
  );
});
