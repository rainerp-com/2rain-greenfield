"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-850 (estimate 30 s)
// AI-BASE-1: runs of the AI, kept in PostgreSQL. No model and no page: made-up
// deeds in a table of their own, which refuses a second one under the same key.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const run_state_js_1 = require("../../packages/operations-agent/src/run-state.js");
const agent_run_store_js_1 = require("../../packages/postgres-provider/src/agent-run-store.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const pool_client_errors_js_1 = require("../../packages/postgres-provider/src/pool-client-errors.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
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
const LONG_AGO = (database) => database - 2 * run_state_js_1.RUN_LIMITS.silentMilliseconds;
const words = (body) => [{ what: 'text', body }];
const refusedAs = (code) => (error) => error instanceof run_state_js_1.RunRefusal && error.code === code;
(0, node_test_1.default)('the runs of the AI in the database', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('agent-run-store', async ({ connection, pool }) => {
        const admin = await pool.connect();
        const login = (user) => {
            const made = new pg_1.default.Pool({ ...connection, user, max: 6 });
            (0, pool_client_errors_js_1.survivePoolClientErrors)(made);
            return made;
        };
        const pages = login('north_star_runtime');
        const working = login('north_star_workflow_worker');
        const west = (0, node_crypto_1.randomUUID)();
        const east = (0, node_crypto_1.randomUUID)();
        const [ann, bob] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        const scopes = [];
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await admin.query('CREATE TABLE public.deeds (key uuid PRIMARY KEY, run_id uuid NOT NULL, deed integer NOT NULL)');
            // The same people in two installations: only the walls differ.
            for (const slug of ['one', 'other']) {
                const [tenant, environment, role] = [
                    (0, node_crypto_1.randomUUID)(),
                    (0, node_crypto_1.randomUUID)(),
                    (0, node_crypto_1.randomUUID)(),
                ];
                await admin.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$2)', [tenant, slug]);
                await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'demo')", [tenant, environment]);
                await admin.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'dispatch')", [tenant, environment, role]);
                for (const [who, company] of [
                    [ann, west],
                    [ann, east],
                    [bob, west],
                ])
                    await admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id) VALUES($1,$2,$3,$4,gen_random_uuid(),$5)', [tenant, environment, role, who, company]);
                scopes.push({ tenant_id: tenant, environment_id: environment });
            }
            const [here, elsewhere] = scopes;
            const as = async (principalId, company = west, scope = here, clock) => new agent_run_store_js_1.AgentRunsOfPerson(pages, await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: scope.tenant_id,
                environmentId: scope.environment_id,
                principalId,
            })).enter({}), company, clock);
            const worker = (scope = here, clock) => new agent_run_store_js_1.AgentRunWorker(working, scope, (0, node_crypto_1.randomUUID)(), clock);
            const begin = async (person, title = 'A chat', limit = 1000) => {
                const runId = (0, node_crypto_1.randomUUID)();
                await person.begin({ runId, limit, mayWrite: true, title }, words('Do it, please'));
                return runId;
            };
            const count = async (table, runId) => Number((await admin.query(`SELECT count(*) AS n FROM platform.${table} WHERE run_id=$1`, [runId])).rows[0].n);
            /** Straight to the database, past the fold, as one of the logins. */
            const raw = async (by, settings, sql, values = []) => {
                const client = await by.connect();
                try {
                    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
                    for (const [name, value] of Object.entries(settings))
                        await client.query('SELECT set_config($1,$2,true)', [
                            `north_star.${name}`,
                            value,
                        ]);
                    const result = await client.query(sql, values);
                    await client.query('COMMIT');
                    return result.rows;
                }
                catch (error) {
                    await client.query('ROLLBACK');
                    throw error;
                }
                finally {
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
            const one = (kind, data = {}, at = Date.now() - 5) => JSON.stringify([{ kind, at, data }]);
            /** Lets a run end, so that the next test has nothing due but its own. */
            const finish = async (held, by) => by.add(held, [
                ...(held.run.unread > 0
                    ? [{ event: { kind: 'read', count: held.run.unread } }]
                    : []),
                { event: { kind: 'ended', end: 'done' } },
            ]);
            await t.test('nobody but the person, in that company, reaches a run', async () => {
                const mine = await as(ann);
                const runId = await begin(mine, 'Private');
                strict_1.default.equal((await mine.open(runId)).seq, 2);
                strict_1.default.equal((await mine.list())[0].title, 'Private');
                strict_1.default.deepEqual((await mine.words(runId)).map((w) => [w.what, w.body]), [
                    ['title', 'Private'],
                    ['text', 'Do it, please'],
                ]);
                const others = {
                    'another person': await as(bob),
                    'another company': await as(ann, east),
                    'another customer': await as(ann, west, elsewhere),
                };
                const listId = (0, node_crypto_1.randomUUID)();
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
                        await strict_1.default.rejects(reach(), agent_run_store_js_1.AgentRunNotThere, who);
                    strict_1.default.deepEqual(await other.list(), [], who);
                    strict_1.default.deepEqual(await other.taskLists(), [], who);
                    strict_1.default.equal(await other.tasks(listId), null, who);
                    // Its id does not make somebody else's list one's own.
                    if (who !== 'another customer')
                        await strict_1.default.rejects(other.changeTasks(listId, [
                            { event: { kind: 'added', taskId: 'b', after: [] } },
                        ]), agent_run_store_js_1.AgentRunMovedOn, who);
                }
                strict_1.default.equal(await worker(elsewhere).claim(), null);
                // A company the person does not belong to, or no longer.
                const stranger = await as(bob, east);
                await strict_1.default.rejects(stranger.list(), agent_run_store_js_1.AgentRunNotThere);
                const later = await as(ann, east);
                const inEast = await begin(later);
                await admin.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2', [ann, east]);
                await strict_1.default.rejects(later.open(inEast), agent_run_store_js_1.AgentRunNotThere);
                await admin.query('UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1 AND legal_entity_id=$2', [ann, east]);
                for (const table of TABLES)
                    for (const by of [pages, working])
                        for (const sql of [
                            `SELECT * FROM platform.${table}`,
                            `INSERT INTO platform.${table} DEFAULT VALUES`,
                            `DELETE FROM platform.${table}`,
                        ])
                            await strict_1.default.rejects(by.query(sql), /permission denied/u, sql);
                const by = worker();
                for (let held = await by.claim(); held; held = await by.claim())
                    await finish(held, by);
            });
            await t.test('neither login says what is the other one’s to say', async () => {
                const mine = await as(ann);
                const runId = await begin(mine);
                const held = (await worker().claim());
                strict_1.default.equal(held.run.runId, runId);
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
                    await strict_1.default.rejects(raw(working, place, APPEND, [runId, null, 3, one(kind), HEAD]), /agent\.notYours/u, kind);
                // Nor label what it writes itself as the person's.
                const labelled = (what) => raw(working, place, APPEND, [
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
                    await strict_1.default.rejects(labelled(what), /agent\.notYours/u, what);
                const fresh = (0, node_crypto_1.randomUUID)();
                for (const leadId of [null, runId])
                    await strict_1.default.rejects(raw(working, place, APPEND, [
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
                    ]), /agent\.notYours/u);
                for (const kind of [
                    'taken',
                    'stepBegan',
                    'ended',
                    'wasTold',
                    'timeUp',
                ])
                    await strict_1.default.rejects(raw(pages, signedIn, APPEND, [runId, west, 3, one(kind), HEAD]), /agent\.notYours/u, kind);
                for (const sql of [
                    'SELECT platform.agent_run_due(1,NULL)',
                    `SELECT platform.agent_run_heard('${runId}',1,1,1)`,
                    `SELECT platform.agent_run_save('${runId}',1,1,'{}',NULL)`,
                    `SELECT platform.agent_task_lists_worked('${runId}')`,
                ])
                    await strict_1.default.rejects(raw(pages, signedIn, sql), /permission denied/u);
                // Which chats there are it sees only for a run, and that person's.
                for (const run of ['NULL', `'${(0, node_crypto_1.randomUUID)()}'`])
                    await strict_1.default.rejects(raw(working, place, `SELECT platform.agent_runs_of('${west}',${run},1)`), /agent\.unavailable/u);
                for (const sql of [
                    `SELECT platform.agent_run_erase('${runId}','${west}')`,
                    `SELECT platform.agent_task_erase('${runId}','${west}','a')`,
                ])
                    await strict_1.default.rejects(raw(working, place, sql), /permission denied/u);
                // The AI, working for this person through the pages' login, is not them:
                // or it could say yes to its own question.
                for (const mark of ['ai_issuance_id', 'standing_authority_id'])
                    await strict_1.default.rejects(raw(pages, { ...signedIn, [mark]: (0, node_crypto_1.randomUUID)() }, APPEND, [
                        runId,
                        west,
                        3,
                        one('said'),
                        HEAD,
                    ]), /agent\.unavailable/u, mark);
                // No time that has not come, and none before the last event.
                for (const at of [1, Date.now() + 60_000])
                    await strict_1.default.rejects(raw(pages, signedIn, APPEND, [
                        runId,
                        west,
                        3,
                        one('said', {}, at),
                        HEAD,
                    ]), /agent\.clock/u);
                strict_1.default.equal(await count('agent_run_events', runId), 3);
                await finish(held, worker());
            });
            await t.test('of two that write at once, one wins', async () => {
                const mine = await as(ann);
                const first = await begin(mine);
                const took = await Promise.all([worker().claim(), worker().claim()]);
                strict_1.default.equal(took.filter(Boolean).length, 1);
                await finish(took.find(Boolean), worker());
                const many = new Set();
                for (let i = 0; i < 12; i += 1)
                    many.add(await begin(mine));
                const claimed = [];
                await Promise.all(Array.from({ length: 4 }, async () => {
                    const by = worker();
                    for (let held = await by.claim(); held; held = await by.claim()) {
                        claimed.push(held.run.runId);
                        await finish(held, by);
                    }
                }));
                strict_1.default.deepEqual(claimed.toSorted(), [...many].sort());
                // Past the fold and its lock: the number alone decides.
                await mine.add(first, [{ event: { kind: 'said' } }]);
                const { seq } = await mine.open(first);
                const race = await Promise.allSettled([1, 2].map(() => raw(pages, signedIn, APPEND, [
                    first,
                    west,
                    seq,
                    one('said', {}, Date.now()),
                    HEAD,
                ])));
                strict_1.default.deepEqual(race.map((r) => r.status).toSorted(), [
                    'fulfilled',
                    'rejected',
                ]);
                strict_1.default.match(String(race.find((r) => r.status === 'rejected').reason), /agent\.sequence/u);
                strict_1.default.equal((await mine.open(first)).seq, seq + 1);
                // One that was thought dead comes back: nothing of it is written, not
                // even what carries no fence.
                const old = (await worker(here, LONG_AGO).claim());
                strict_1.default.equal(old, null, 'due only since the last event');
                const past = await begin(await as(ann, west, here, LONG_AGO));
                const gone = worker(here, LONG_AGO);
                let lost = (await gone.claim([first]));
                strict_1.default.equal(lost.run.runId, past);
                const next = worker();
                const held = (await next.claim([first]));
                strict_1.default.equal(held.run.runId, past);
                strict_1.default.equal(held.fence, lost.fence + 1);
                for (const event of [
                    { kind: 'spent', amount: 1 },
                    { kind: 'paused' },
                ])
                    await strict_1.default.rejects(worker().add(lost, [{ event }]), refusedAs('notTheWorker'));
                await strict_1.default.rejects(worker().heard(lost), refusedAs('notTheWorker'));
                // One that says that it is there keeps its run, without an event.
                lost = await next.heard(held);
                strict_1.default.equal(lost.seq, held.seq);
                strict_1.default.ok(lost.run.worker.heardAt >= held.run.worker.heardAt);
                // And hears of a Stop that way.
                await mine.add(past, [{ event: { kind: 'stopAsked' } }]);
                const stopped = await next.heard(lost);
                strict_1.default.equal(stopped.run.status, 'stopping');
                await next.add(stopped, [
                    { event: { kind: 'ended', end: 'stopped' } },
                ]);
                for (let h = await next.claim(); h; h = await next.claim())
                    await finish(h, next);
            });
            class Died extends Error {
            }
            /** Works on a run until it is over; `dieAt`: the program is gone there. */
            const live = async (by, deeds, dieAt = 0) => {
                let moment = 0;
                const die = () => {
                    moment += 1;
                    if (moment === dieAt)
                        throw new Died();
                };
                let held = await by.claim();
                strict_1.default.ok(held, 'there is a run to do');
                die();
                const { runId } = held.run;
                const known = async (no) => (await admin.query('SELECT 1 FROM public.deeds WHERE key=$1', [
                    (0, run_state_js_1.runStepKey)(runId, no),
                ])).rowCount === 1;
                for (;;) {
                    const act = (0, run_state_js_1.nextRunAct)(held.run, by.workerId, held.run.at);
                    if (act.do === 'lookUp') {
                        const { no } = act.steps[0];
                        const found = (await known(no)) ? 'done' : 'notDone';
                        held = await by.add(held, [
                            { event: { kind: 'lookedUp', no, found } },
                        ]);
                        continue;
                    }
                    let no = held.run.steps.length + 1;
                    if (act.do === 'tryAgain')
                        no = act.steps[0].no;
                    else if (act.do !== 'think')
                        return strict_1.default.fail(act.do);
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
                        (0, run_state_js_1.runStepKey)(runId, no),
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
            await t.test('a program that dies in the middle of a job is followed by one that does every deed once', async () => {
                const deeds = 4;
                const mine = await as(ann, west, here, LONG_AGO);
                let moments = 0;
                for (let dieAt = 1; dieAt <= 2 + deeds * 3; dieAt += 1) {
                    const runId = await begin(mine);
                    await strict_1.default.rejects(live(worker(here, LONG_AGO), deeds, dieAt), Died);
                    moments += 1;
                    // Dead at the very end, it had nothing left to do.
                    if (dieAt < 2 + deeds * 3)
                        await live(worker(), deeds);
                    const { rows } = await admin.query('SELECT deed FROM public.deeds WHERE run_id=$1 ORDER BY deed', [runId]);
                    strict_1.default.deepEqual(rows.map((r) => r.deed), [1, 2, 3, 4], `died at moment ${String(dieAt)}`);
                    strict_1.default.equal((await mine.open(runId)).run.status, 'done');
                }
                strict_1.default.equal(moments, 14);
            });
            await t.test('a connection cut while it writes leaves nothing half written', async () => {
                const mine = await as(ann);
                const runId = await begin(mine);
                const by = worker();
                const held = (await by.claim());
                await admin.query('BEGIN');
                await admin.query('SELECT 1 FROM platform.agent_runs WHERE run_id=$1 FOR UPDATE', [runId]);
                const writing = strict_1.default.rejects(by.add(held, [
                    { event: { kind: 'spent', amount: 5 }, words: words('x') },
                ]));
                for (;;) {
                    const { rowCount } = await pool.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_workflow_worker' AND wait_event_type='Lock'");
                    if (rowCount)
                        break;
                }
                await admin.query('COMMIT');
                await writing;
                const after = await mine.open(runId);
                strict_1.default.equal(after.seq, held.seq);
                strict_1.default.equal(after.run.spent, 0);
                await finish(held, by);
            });
            await t.test('an open question outlives the program; the yes wakes the next one', async () => {
                const mine = await as(ann, west, here, LONG_AGO);
                const runId = await begin(mine);
                const first = worker(here, LONG_AGO);
                const held = (await first.claim());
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
                strict_1.default.equal(await second.claim(), null, 'waiting costs nothing');
                const now = await as(ann);
                strict_1.default.equal((await now.list()).find((c) => c.runId === runId).standing.now, 'needsYes');
                const answer = (plan) => now.add(runId, [
                    {
                        event: { kind: 'answered', waitId: 'q', answer: 'yes', plan },
                    },
                ]);
                await strict_1.default.rejects(answer('p2'), refusedAs('otherPlan'));
                await answer('p1');
                await strict_1.default.rejects(answer('p1'), refusedAs('badWait'));
                const woken = (await second.claim());
                const yes = { waitId: 'q', plan: 'p1', deed: 1 };
                const deed = (no) => ({
                    kind: 'stepBegan',
                    no,
                    tool: 'do',
                    input: 'i',
                    writes: true,
                    yes,
                });
                const done = await second.add(woken, [
                    { event: deed(1) },
                    { event: { kind: 'stepEnded', no: 1, how: 'done' } },
                ]);
                await strict_1.default.rejects(second.add(done, [{ event: deed(2) }]), refusedAs('deedDone'));
                await finish(done, second);
                // Nobody answered in time: that is an answer too.
                const quiet = await begin(now);
                const waiting = (await second.claim());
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
                strict_1.default.equal(await second.claim(), null);
                await new Promise((resolve) => setTimeout(resolve, 600));
                const late = (await second.claim());
                strict_1.default.equal(late.run.runId, quiet);
                strict_1.default.equal(late.run.waits[0].state, 'timeUp');
                await finish(late, second);
            });
            await t.test('chats write to each other, helpers work on the lead’s money, tasks are shared', async () => {
                const mine = await as(ann);
                const by = worker();
                const a = await begin(mine, 'A');
                const chatA = (await by.claim());
                const b = await begin(mine, 'B');
                let chatB = (await by.claim());
                const ofBob = await begin(await as(bob));
                const other = (await by.claim());
                strict_1.default.equal(other.run.runId, ofBob);
                let lead = await by.tell(chatA, b, words('Is the truck free?'));
                chatB = await by.heard(chatB);
                strict_1.default.equal(chatB.run.unread, 2);
                const heard = (await by.words(chatB)).at(-1);
                strict_1.default.deepEqual([heard.fromRunId, heard.body], [a, 'Is the truck free?']);
                await strict_1.default.rejects(by.tell(lead, ofBob, words('psst')), agent_run_store_js_1.AgentRunNotThere);
                strict_1.default.equal((await mine.open(a)).seq, lead.seq, 'nothing is left');
                strict_1.default.deepEqual((await by.chats(lead)).map(({ runId }) => runId).toSorted(), (await mine.list()).map(({ runId }) => runId).toSorted());
                // A new name is only a name: also for a chat that is worked on.
                await mine.add(b, [
                    {
                        event: { kind: 'named' },
                        words: [{ what: 'title', body: 'C' }],
                    },
                ]);
                strict_1.default.equal((await by.chats(lead)).find(({ runId }) => runId === b).title, 'C');
                chatB = await by.heard(chatB);
                strict_1.default.equal(chatB.run.unread, 2);
                // Told together with its own note, or neither of them.
                const note = (no) => ({
                    event: {
                        kind: 'stepBegan',
                        no,
                        tool: 'chat_tell',
                        input: 'x',
                        writes: false,
                        yes: null,
                    },
                });
                await strict_1.default.rejects(by.tell(lead, b, words('twice'), [note(7)]), refusedAs('badStep'));
                strict_1.default.equal((await mine.open(b)).seq, chatB.seq);
                lead = await by.tell(lead, b, words('once'), [
                    note(1),
                    { event: { kind: 'stepEnded', no: 1, how: 'done' } },
                ]);
                strict_1.default.equal(lead.run.steps.length, 1);
                chatB = await by.heard(chatB);
                strict_1.default.equal(chatB.run.unread, 3);
                const helper = (0, node_crypto_1.randomUUID)();
                lead = await by.beginHelper(lead, { runId: helper, limit: 1000, mayWrite: true }, [{ what: 'title', body: 'Helper' }], words('Look at twenty'));
                lead = await by.add(lead, [{ event: { kind: 'released' } }]);
                let help = (await by.claim());
                strict_1.default.equal(help.run.runId, helper);
                // What it has to do is a message of the one that opened it.
                strict_1.default.equal(help.run.unread, 1);
                strict_1.default.deepEqual((await by.words(help)).map((w) => [w.what, w.body, w.fromRunId]), [
                    ['title', 'Helper', null],
                    ['text', 'Look at twenty', a],
                ]);
                strict_1.default.equal(await by.claim(), null, 'the lead waits for its money');
                strict_1.default.equal((await mine.open(helper)).run.leadId, a);
                help = await by.add(help, [
                    { event: { kind: 'spent', amount: 300 } },
                ]);
                await finish(help, by);
                lead = (await by.claim());
                strict_1.default.equal(lead.run.runId, a);
                strict_1.default.equal(lead.run.spent, 300);
                const second = (0, node_crypto_1.randomUUID)();
                lead = await by.beginHelper(lead, { runId: second, limit: 100, mayWrite: true }, []);
                await by.stopHelpers(lead);
                const stopping = (await by.claim());
                strict_1.default.equal(stopping.run.status, 'stopping');
                await by.add(stopping, [
                    { event: { kind: 'ended', end: 'stopped' } },
                ]);
                lead = await by.heard(lead);
                strict_1.default.equal(lead.run.helpers[1].state, 'stopped');
                const listId = (0, node_crypto_1.randomUUID)();
                await mine.changeTasks(listId, [
                    {
                        event: { kind: 'added', taskId: 'move', after: [] },
                        words: words('Move the delivery'),
                    },
                    { event: { kind: 'added', taskId: 'tell', after: ['move'] } },
                    { event: { kind: 'moved', taskId: 'tell', before: 'move' } },
                ]);
                strict_1.default.deepEqual((await mine.tasks(listId)).tasks.map(({ taskId }) => taskId), ['tell', 'move']);
                strict_1.default.deepEqual(await by.taskLists(lead), [
                    ...(await mine.taskLists()),
                ]);
                const take = (held, taskId) => by.changeTasks(held, listId, [
                    { event: { kind: 'taken', taskId } },
                ]);
                const both = await Promise.allSettled([
                    take(lead, 'move'),
                    take(chatB, 'move'),
                ]);
                strict_1.default.deepEqual(both.map((r) => r.status).toSorted(), [
                    'fulfilled',
                    'rejected',
                ]);
                const [has, hasNot] = both[0].status === 'fulfilled' ? [lead, chatB] : [chatB, lead];
                strict_1.default.equal(await by.tasks(other, listId), null, 'not Bob’s');
                await strict_1.default.rejects(take(other, 'tell'), /unknownTask/u);
                await strict_1.default.rejects(raw(working, place, 'SELECT platform.agent_tasks_append($1,NULL,$2,4,$3)', [
                    listId,
                    hasNot.run.runId,
                    JSON.stringify([
                        {
                            kind: 'done',
                            data: { taskId: 'move', runId: has.run.runId },
                        },
                    ]),
                ]), /agent\.notYours/u);
                await strict_1.default.rejects(mine.eraseTask(listId, 'move'), agent_run_store_js_1.AgentTaskNotOver);
                // The chat that had it is over: another one may have it.
                await finish(has, by);
                strict_1.default.equal((await mine.tasks(listId)).tasks[1].state, 'open');
                const taken = await take(hasNot, 'move');
                const steps = taken.run.steps.length;
                await strict_1.default.rejects(by.changeTasks(taken, listId, [{ event: { kind: 'done', taskId: 'move' } }], [note(steps + 5)]), refusedAs('badStep'));
                strict_1.default.equal((await mine.tasks(listId)).tasks[1].state, 'taken');
                await by.changeTasks(taken, listId, [
                    { event: { kind: 'done', taskId: 'move' } },
                ]);
                strict_1.default.equal(await mine.eraseTask(listId, 'move'), 1);
                const list = (await mine.tasks(listId));
                strict_1.default.deepEqual([
                    list.words[0].body,
                    list.words[0].erased,
                    list.tasks[1].state,
                ], [null, true, 'done']);
                await finish(hasNot, by);
                await finish(other, by);
                // Erasing: only what is over, and with its helpers. The other chat
                // no longer shows what this one wrote to it; what happened stays.
                const open = await begin(mine);
                await strict_1.default.rejects(mine.erase(open), /agent\.stopFirst/u);
                await finish((await by.claim()), by);
                // Between two words it rests: then it can be erased, and goes on.
                // Not while a chat that it opened is at work.
                const rests = await begin(mine, 'Rests');
                let resting = (await by.claim());
                const beside = (0, node_crypto_1.randomUUID)();
                resting = await by.beginHelper(resting, { runId: beside, limit: 10, mayWrite: false }, words('Help'));
                await by.add(resting, [
                    { event: { kind: 'read', count: 1 } },
                    { event: { kind: 'slept', until: 'word' } },
                    { event: { kind: 'released' } },
                ]);
                await strict_1.default.rejects(mine.erase(rests), /agent\.stopFirst/u);
                await by.add((await by.claim()), [
                    { event: { kind: 'ended', end: 'done' } },
                ]);
                await by.add((await by.claim()), [
                    { event: { kind: 'slept', until: 'word' } },
                    { event: { kind: 'released' } },
                ]);
                strict_1.default.equal(await mine.erase(rests), 3);
                strict_1.default.deepEqual((await mine.words(rests)).flatMap((w) => w.erased ? [] : [[w.what, w.body]]), [['erased', true]]);
                strict_1.default.equal(await by.claim(), null, 'it wants a worker');
                await mine.add(rests, [
                    { event: { kind: 'said' }, words: words('Go on') },
                ]);
                await finish((await by.claim()), by);
                const before = (await mine.open(a)).run;
                // Its title and its words; what it wrote to B, twice; the title
                // of its helper and what that one had to do.
                strict_1.default.equal(await mine.erase(a), 6);
                strict_1.default.deepEqual((await mine.open(a)).run, before);
                strict_1.default.ok((await mine.words(a)).every((w) => w.erased && !w.body));
                strict_1.default.ok((await mine.words(helper)).every((w) => w.erased));
                strict_1.default.equal((await mine.words(b)).at(-1).body, null);
                strict_1.default.equal((await mine.words(b))[0].body, 'B');
                strict_1.default.equal((await mine.list()).find((c) => c.runId === a).title, null);
            });
            await t.test('a run of 30,000 events is taken in a moment, and is the same run', async (t) => {
                const mine = await as(ann);
                const runId = await begin(mine);
                const by = worker();
                let held = (await by.claim());
                strict_1.default.equal(held.run.runId, runId);
                const answer = 'x'.repeat(300);
                for (let no = 1; no <= 14_900; no += 100)
                    held = await by.add(held, Array.from({ length: 100 }, (_, i) => [
                        {
                            event: {
                                kind: 'stepBegan',
                                no: no + i,
                                tool: 'erp_query',
                                input: String(no + i),
                                writes: false,
                                yes: null,
                            },
                        },
                        {
                            event: {
                                kind: 'stepEnded',
                                no: no + i,
                                how: 'done',
                                result: String(no + i),
                            },
                            words: [{ what: 'result', body: { answer } }],
                        },
                    ]).flat());
                const middle = async (work) => {
                    const took = [];
                    for (let i = 0; i < 7; i += 1) {
                        const start = performance.now();
                        await work();
                        took.push(performance.now() - start);
                    }
                    return took.sort((x, y) => x - y)[3];
                };
                const open = () => mine.open(runId);
                const before = await open();
                strict_1.default.ok(before.seq > 29_800);
                const whole = await middle(open);
                held = await by.save(held);
                const saved = await middle(open);
                strict_1.default.deepEqual((await open()).run, before.run);
                // What came after it is folded on top.
                held = await by.add(held, [
                    { event: { kind: 'spent', amount: 7 } },
                ]);
                strict_1.default.equal((await open()).run.spent, before.run.spent + 7);
                t.diagnostic(`${String(before.seq)} events: ${whole.toFixed(0)} ms from the first event, ${saved.toFixed(0)} ms from the saved state`);
                strict_1.default.ok(saved < whole / 2);
                // One that other rules saved is not used: the events are the run.
                const other = held;
                await admin.query('ALTER TABLE platform.agent_run_saves DISABLE TRIGGER USER');
                await admin.query("UPDATE platform.agent_run_saves SET version=version+1,state='{}' WHERE run_id=$1", [runId]);
                await admin.query('ALTER TABLE platform.agent_run_saves ENABLE TRIGGER USER');
                strict_1.default.deepEqual((await open()).run, other.run);
                await finish(held, by);
            });
            await t.test('of a chat and those it opened, one at a time asks what all did', async () => {
                const mine = await as(ann);
                const by = worker();
                const lead = await begin(mine);
                let held = (await by.claim());
                strict_1.default.equal(held.run.runId, lead);
                const helpers = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                for (const runId of helpers)
                    held = await by.beginHelper(held, { runId, limit: 100, mayWrite: true }, words('Help'));
                await by.add(held, [
                    { event: { kind: 'read', count: 1 } },
                    { event: { kind: 'released' } },
                ]);
                const others = [
                    (await by.claim([lead])),
                    (await by.claim([lead])),
                ];
                strict_1.default.deepEqual(others.map(({ run }) => run.runId).sort(), helpers.sort());
                // Somebody else has the lead for a moment, and both wait for it.
                const client = await pool.connect();
                const seen = [];
                let written = 0;
                let both = [];
                try {
                    await client.query('BEGIN');
                    await client.query('SELECT 1 FROM platform.agent_runs WHERE run_id=$1 FOR UPDATE', [lead]);
                    both = others.map((one) => by
                        .addTogether(one, [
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
                    ], (runs) => {
                        strict_1.default.equal(runs.length, 3);
                        seen.push(runs.flatMap(({ steps }) => steps).length);
                        return true;
                    })
                        .then(() => (written += 1)));
                    await new Promise((done) => setTimeout(done, 300));
                    strict_1.default.equal(written, 0, 'one did not wait for the lead');
                }
                finally {
                    await client.query('COMMIT');
                    client.release();
                }
                await Promise.all(both);
                // The second one sees what the first one began.
                strict_1.default.deepEqual(seen.sort(), [0, 1]);
                // Refused: nothing is written.
                const third = await by.heard(others[0]);
                strict_1.default.equal(await by.addTogether(third, [{ event: { kind: 'spent', amount: 1 } }], () => false), null);
                strict_1.default.equal((await by.heard(third)).seq, third.seq);
                for (const one of others)
                    await finish(await by.add(await by.heard(one), [
                        { event: { kind: 'stepEnded', no: 1, how: 'done' } },
                    ]), by);
                await finish((await by.claim()), by);
            });
            await t.test('history stays, also for the installer', async () => {
                for (const table of TABLES) {
                    const { rows } = await admin.query(`SELECT 1 FROM platform.${table} LIMIT 1`);
                    strict_1.default.equal(rows.length, 1, `${table} has something to lose`);
                    for (const sql of [
                        `DELETE FROM platform.${table}`,
                        `TRUNCATE platform.${table} CASCADE`,
                        `UPDATE platform.${table} SET environment_id=gen_random_uuid()`,
                    ])
                        await strict_1.default.rejects(admin.query(sql), /agent\.kept/u, sql);
                }
                for (const sql of [
                    "UPDATE platform.agent_run_events SET data='{}'",
                    `UPDATE platform.agent_runs SET owner_principal_id='${bob}'`,
                    'UPDATE platform.agent_runs SET seq=0',
                    `UPDATE platform.agent_run_contents SET body='"other"'`,
                    `UPDATE platform.agent_run_contents SET body='"back"',erased_at=NULL WHERE body IS NULL`,
                ])
                    await strict_1.default.rejects(admin.query(sql), /agent\.kept/u, sql);
            });
            await t.test('a run that cannot be read holds up no other', async () => {
                const mine = await as(ann);
                const broken = await begin(mine);
                await admin.query(`INSERT INTO platform.agent_run_events SELECT tenant_id,environment_id,run_id,3,'ended','{"fence":9}',at,false FROM platform.agent_run_events WHERE run_id=$1 AND seq=2`, [broken]);
                await admin.query('UPDATE platform.agent_runs SET seq=3,next_at=1 WHERE run_id=$1', [broken]);
                const fine = await begin(mine);
                const by = worker();
                await strict_1.default.rejects(by.claim(), (error) => error instanceof agent_run_store_js_1.AgentRunUnreadable && error.runId === broken);
                const held = (await by.claim([broken]));
                strict_1.default.equal(held.run.runId, fine);
                // Not a check: what one write of a run costs here.
                let now = held;
                const took = [];
                for (let i = 0; i < 200; i += 1) {
                    const start = performance.now();
                    now = await by.add(now, [
                        { event: { kind: 'spent', amount: 0 } },
                    ]);
                    took.push(performance.now() - start);
                }
                took.sort((x, y) => x - y);
                t.diagnostic(`one write: ${took[100].toFixed(1)} ms in the middle, ${took[190].toFixed(1)} ms at 95 of 100`);
            });
        }
        finally {
            admin.release();
            await pages.end();
            await working.end();
        }
    });
});
