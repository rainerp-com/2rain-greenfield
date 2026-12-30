"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-850 (estimate 300 s)
// AI-BASE-1: the worker of the AI's runs, on the real database and the real
// operation gateway. The model is scripted: it goes by what it reads in the
// conversation, never by how often it was called, as a new process would.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const assistant_endpoint_js_1 = require("../../apps/api/src/assistant-endpoint.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const assistant_runs_js_1 = require("../../apps/api/src/assistant-runs.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const run_there_js_1 = require("../../packages/operations-agent/src/run-there.js");
const run_state_js_1 = require("../../packages/operations-agent/src/run-state.js");
const agent_run_store_js_1 = require("../../packages/postgres-provider/src/agent-run-store.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
/** A worker that died long enough ago to be replaced. */
const LONG_AGO = (database) => database - 2 * run_state_js_1.RUN_LIMITS.silentMilliseconds;
const cookie = (actor) => `northstar-demo-actor=${actor}`;
const ORDER = `${agent_world_js_1.NS}:entity.purchase_order`;
// ------------------------------------------------------------ the made-up model
const resolve = (entity, search) => ({
    name: 'erp_discover',
    input: { mode: 'resolve', canonicalIds: [entity], search },
});
const plan = (...intents) => ({
    name: 'erp_plan',
    input: { intents },
});
/** One order with two lines: three deeds. */
const orderPlan = (reference) => {
    const { cascade, notebook } = (0, arrange_js_1.ids)();
    const line = (number) => ({
        operationId: (0, arrange_js_1.op)('purchase_order_line_create'),
        values: {
            [(0, arrange_js_1.f)('purchase_order_line_line_number')]: number,
            [(0, arrange_js_1.f)('purchase_order_line_item_id')]: notebook,
            [(0, arrange_js_1.f)('purchase_order_line_ordered_quantity')]: '1',
            [(0, arrange_js_1.f)('purchase_order_line_unit_price')]: '1',
        },
        relations: { [(0, arrange_js_1.rel)('purchase_order_line_order')]: { fromStep: 1 } },
    });
    return plan({
        operationId: (0, arrange_js_1.op)('purchase_order_create'),
        values: {
            [(0, arrange_js_1.f)('purchase_order_supplier_party_id')]: cascade,
            [(0, arrange_js_1.f)('purchase_order_order_date')]: '2026-12-28T12:00:00.000Z',
            [(0, arrange_js_1.f)('purchase_order_currency')]: 'CAD',
            [(0, arrange_js_1.f)('purchase_order_supplier_reference')]: reference,
        },
    }, line('1'), line('2'));
};
function seen(conversation) {
    const last = conversation.findLastIndex((entry) => entry.role === 'user');
    const texts = conversation.flatMap((entry) => entry.role === 'user' ? [entry.text] : []);
    return {
        said: texts.at(-1).split('\n\nContext (JSON)')[0].split('\n\n').at(-1),
        all: texts,
        talk: JSON.stringify(conversation),
        results: conversation
            .slice(last)
            .flatMap((entry) => entry.role === 'tool'
            ? entry.results.map(({ content }) => JSON.parse(content))
            : []),
    };
}
/**
 * "order X": looks two things up, makes order X with two lines, says how it
 * went. "rename X": renames another party. Anything else: "heard".
 */
const answers = (what) => {
    const [, order] = /^order (\S+)/mu.exec(what.said) ?? [];
    const [, name] = /^rename (\S+)/mu.exec(what.said) ?? [];
    if (!order && !name)
        return `heard: ${what.said}`;
    if (what.results.length === 0)
        return [
            resolve('party', order ? arrange_js_1.NAMES.cascade : arrange_js_1.NAMES.lethbridge),
            resolve('item', arrange_js_1.NAMES.notebook),
        ];
    if (what.results.length === 2)
        return [
            order
                ? orderPlan(order)
                : plan({
                    operationId: (0, arrange_js_1.op)('party_update'),
                    target: (0, arrange_js_1.ids)().lethbridge,
                    patch: { name },
                }),
        ];
    const { approval, error, execution, reason } = what.results.at(-1);
    const outcomes = (execution?.steps ?? []).map(({ outcome }) => outcome);
    return `${String(approval ?? reason ?? error)}; ${outcomes.join(',')}`;
};
let made = 0;
const adapter = (think, modelId = 'made-up', 
/** How much it can read at once; asked for notes, it writes these. */
small) => ({
    modelId,
    ...(small ? { contextTokens: small.contextTokens } : {}),
    async next({ conversation, signal, tools, onText }) {
        const spent = {
            inputTokens: 100,
            outputTokens: 10,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
        };
        if (small && tools.length === 0)
            return { text: small.notes, toolCalls: [], stop: 'end', usage: spent };
        // As a real service does: a tool that was asked for has its result.
        for (const [at, entry] of conversation.entries())
            if (entry.role === 'assistant' && entry.toolCalls.length > 0) {
                const after = conversation[at + 1];
                strict_1.default.deepEqual(after?.role === 'tool' ? after.results.map(({ id }) => id) : [], entry.toolCalls.map(({ id }) => id));
            }
        const said = await new Promise((done, fail) => {
            signal?.addEventListener('abort', () => {
                fail(new Error('aborted'));
            });
            Promise.resolve(think(seen(conversation))).then(done, fail);
        });
        if (typeof said === 'string')
            onText?.(said);
        return {
            text: typeof said === 'string' ? said : '',
            toolCalls: typeof said === 'string'
                ? []
                : said.map((call) => ({
                    ...call,
                    id: `call-${String((made += 1))}`,
                })),
            stop: typeof said === 'string' ? 'end' : 'tools',
            usage: spent,
        };
    },
});
// ---------------------------------------------------------------- a killed process
class Killed extends Error {
    name = 'Killed';
}
/** Dies at one moment: before or after the nth thing it does outside itself. */
class Life {
    until;
    moments = 0;
    dead = false;
    constructor(until) {
        this.until = until;
    }
    #moment() {
        if (this.dead || this.moments === this.until) {
            this.dead = true;
            throw new Killed();
        }
        this.moments += 1;
    }
    async does(work) {
        this.#moment();
        const done = await work();
        this.#moment();
        return done;
    }
    /** Signs of life do not count, or the moments would not be the same twice. */
    async lives(work) {
        if (this.dead)
            throw new Killed();
        return work();
    }
}
const mortalStore = (store, life) => ({
    workerId: store.workerId,
    claim: (...asked) => life.dead ? Promise.resolve(null) : store.claim(...asked),
    add: (held, entries) => life.does(() => store.add(held, entries)),
    addTogether: (...asked) => life.does(() => store.addTogether(...asked)),
    together: (held) => life.lives(() => store.together(held)),
    heard: (held) => life.lives(() => store.heard(held)),
    save: (...asked) => life.does(() => store.save(...asked)),
    stopHelpers: (held) => life.lives(() => store.stopHelpers(held)),
    words: (held, after, most) => life.lives(() => store.words(held, after, most)),
    chats: (held, most) => life.lives(() => store.chats(held, most)),
    taskLists: (held) => life.lives(() => store.taskLists(held)),
    tasks: (held, listId) => life.lives(() => store.tasks(held, listId)),
    tell: (...asked) => life.does(() => store.tell(...asked)),
    beginHelper: (...asked) => life.does(() => store.beginHelper(...asked)),
    changeTasks: (...asked) => life.does(() => store.changeTasks(...asked)),
});
/** The same product, with something done around each call of the gateway. */
function around(runtime, invoke, receipt = (work) => work()) {
    const operationGateway = new Proxy(runtime.operationGateway, {
        get(target, name) {
            const value = Reflect.get(target, name, target);
            if (typeof value !== 'function')
                return value;
            if (name !== 'invoke')
                return value.bind(target);
            return (...input) => invoke(input[1].operationId, () => target.invoke(...input));
        },
    });
    return {
        ...runtime,
        operationGateway,
        agentRuns: {
            ...runtime.agentRuns,
            receipt: (operationId, key) => receipt(() => runtime.agentRuns.receipt(operationId, key)),
        },
    };
}
const untilTrue = async (is) => {
    for (const began = performance.now(); !(await is());) {
        strict_1.default.ok(performance.now() - began < 20_000, 'it never came to that');
        await new Promise((done) => setTimeout(done, 10));
    }
};
// -------------------------------------------------------------------- the page
class Page {
    url;
    actor;
    constructor(url, actor) {
        this.url = url;
        this.actor = actor;
    }
    post(action, body, signal) {
        return fetch(`${this.url}/?assistant=${action}`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-northstar-assistant': '1',
                origin: this.url,
                cookie: cookie(this.actor),
            },
            body: JSON.stringify({ page: '', screen: null, ...body }),
            ...(signal ? { signal } : {}),
        });
    }
    /** Every event of the answer, also while it comes in. */
    async *ask(text, conversation, signal) {
        const response = await this.post('ask', conversation === null
            ? { text, startId: (0, node_crypto_1.randomUUID)() }
            : { text, conversation }, signal);
        strict_1.default.equal(response.status, 200);
        let rest = '';
        for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
            rest += chunk;
            const lines = rest.split('\n');
            rest = lines.pop();
            for (const line of lines)
                yield JSON.parse(line);
        }
    }
    async whole(text, conversation = null) {
        const events = [];
        for await (const event of this.ask(text, conversation))
            events.push(event);
        return {
            id: String(events[0].id),
            events,
            answer: events.findLast(({ type }) => type === 'answer'),
        };
    }
    /** The answer up to the card that waits for a yes. The page then goes away. */
    async untilCard(text, conversation = null) {
        const gone = new AbortController();
        let id = '';
        for await (const event of this.ask(text, conversation, gone.signal)) {
            if (event.type === 'conversation')
                id = String(event.id);
            if (event.type === 'answer')
                strict_1.default.fail(`no question: ${String(event.text)}`);
            if (event.type === 'plan') {
                gone.abort();
                return { id, card: event };
            }
        }
        return strict_1.default.fail('the answer ended without a question');
    }
    async history(conversation) {
        const response = await this.post('history', { conversation });
        return response.status === 204
            ? null
            : (await response.json());
    }
    async rested(conversation) {
        for (let tries = 0; tries < 400; tries += 1) {
            const now = await this.history(conversation);
            if (now && !now.running)
                return now;
            await new Promise((done) => setTimeout(done, 25));
        }
        return strict_1.default.fail('it never came to rest');
    }
    /** Asks for something and has the answer, without looking at a chat. */
    async get(action, body = {}) {
        const response = await this.post(action, body);
        return {
            status: response.status,
            ...(response.status === 204 ? {} : await response.json()),
        };
    }
    /** What one chat shows, until it rests. */
    async watch(conversation, after = 0) {
        const response = await this.post('watch', { conversation, after });
        strict_1.default.equal(response.status, 200);
        return (await response.text())
            .split('\n')
            .filter(Boolean)
            .map((line) => JSON.parse(line));
    }
    decide(conversation, card, approve) {
        return this.post('decide', {
            conversation,
            planId: card.planId,
            digest: card.digest,
            approve,
        }).then(({ status }) => status);
    }
}
(0, node_test_1.default)('the worker of the AI on the real gateway', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('agent-run-worker', async (worlds) => {
        const world = await worlds.fresh('worker');
        const pages = (0, composed_application_runtime_js_1.rolePool)(world.databaseUrl, 'north_star_runtime', 6);
        const working = (0, composed_application_runtime_js_1.rolePool)(world.databaseUrl, 'north_star_workflow_worker', 8);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl, max: 4 });
        const troubles = [];
        const { runtime } = world;
        const { scope } = runtime.agentRuns;
        const options = (model, more = {}) => ({
            runtime,
            workerPool: working,
            cookies: [cookie('buyer'), cookie('manager')],
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
            model: () => Promise.resolve(model),
            pollMilliseconds: 50,
            onTrouble: (error) => troubles.push(error),
            ...more,
        });
        /** A server with its worker: one process. */
        const process = async (model, more = {}, kept = true) => {
            const chosen = options(model, more);
            const runs = kept ? (0, assistant_runs_js_1.createAssistantRuns)(chosen) : null;
            const endpoint = (0, assistant_endpoint_js_1.createAssistantEndpoint)({
                runtime: chosen.runtime,
                immediateEdits: chosen.immediateEdits,
                businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
                model: chosen.model,
                company: () => Promise.resolve({ companyId: agent_world_js_1.COMPANY, label: 'Foothills Supply' }),
                aiEmployees: runtime.aiEmployees,
                aiLimits: (cookie, companyId) => runtime.entry.run({ headers: { cookie } }, (view) => runtime.agentRuns.limitsOf(view, companyId).list()),
                ...(chosen.somebodyThere
                    ? { somebodyThere: chosen.somebodyThere }
                    : {}),
                ...(runs ? { runs } : {}),
            });
            const server = (0, node_http_1.createServer)((request, response) => {
                endpoint
                    .handle(request, response, new URL(request.url, 'http://local'))
                    .catch((error) => {
                    troubles.push(error);
                    response.statusCode = 500;
                    response.end();
                });
            });
            await new Promise((done) => server.listen(0, '127.0.0.1', done));
            const { port } = server.address();
            return {
                page: (actor = 'buyer') => new Page(`http://127.0.0.1:${String(port)}`, actor),
                close: async () => {
                    endpoint.close();
                    await runs?.close();
                    server.closeAllConnections();
                    await new Promise((done) => server.close(done));
                },
            };
        };
        const orders = async (reference) => {
            const all = await world.list((0, arrange_js_1.q)('purchase_order_list'));
            const made = all.filter(({ values }) => values[(0, arrange_js_1.f)('purchase_order_supplier_reference')] === reference);
            const lines = await Promise.all(made.map(({ recordId }) => world.list((0, arrange_js_1.q)('purchase_order_line_list'), {
                parentScope: {
                    recordId,
                    relationId: (0, arrange_js_1.rel)('purchase_order_line_order'),
                },
            })));
            return `${String(made.length)} order, ${String(lines.flat().length)} lines`;
        };
        const wordsOf = async (runId, actor = 'buyer') => runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) => runtime.agentRuns.ofPerson(view, agent_world_js_1.COMPANY).words(runId, 0, 1000));
        const stateOf = async (runId, actor = 'buyer') => runtime.entry.run({ headers: { cookie: cookie(actor) } }, async (view) => (await runtime.agentRuns.ofPerson(view, agent_world_js_1.COMPANY).open(runId)).run);
        const asPerson = (actor, clock, work) => runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) => work(new agent_run_store_js_1.AgentRunsOfPerson(pages, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), agent_world_js_1.COMPANY, clock)));
        /** Until it rests, or `enough`. A plan that waits gets its yes. */
        const come = async (runId, enough = () => false, patience = 20_000) => {
            for (const began = performance.now();;) {
                const run = await stateOf(runId);
                if (enough() || (0, run_state_js_1.runStanding)(run).now === 'resting')
                    return run;
                for (const wait of run.waits)
                    if (wait.state === 'open' && wait.for.kind === 'yes') {
                        const { plan } = wait.for;
                        await asPerson('buyer', LONG_AGO, (person) => person.add(runId, [
                            {
                                event: {
                                    kind: 'answered',
                                    waitId: wait.waitId,
                                    answer: 'yes',
                                    plan,
                                },
                            },
                        ]));
                    }
                strict_1.default.ok(performance.now() - began < patience, `it does not come to rest: ${JSON.stringify([run, troubles.map(String)])}`);
                await new Promise((done) => setTimeout(done, 10));
            }
        };
        const limits = (actor, work) => runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) => work(runtime.agentRuns.limitsOf(view, agent_world_js_1.COMPANY)));
        const ASK_BEFORE_ORDERS = {
            kinds: 'all',
            recordTypeIds: [ORDER],
            how: 'ask',
            when: 'always',
            above: null,
        };
        t.beforeEach(() => {
            troubles.length = 0;
        });
        try {
            await t.test('no limit: an order is made at once, and said', async () => {
                const app = await process(adapter(answers));
                try {
                    const { id, answer, events } = await app.page().whole('order FREE');
                    strict_1.default.equal(answer.text, 'done at once: no limit of the company asks first; succeeded,succeeded,succeeded');
                    strict_1.default.equal(await orders('FREE'), '1 order, 2 lines');
                    strict_1.default.ok(!events.some(({ type }) => type === 'plan'));
                    const run = await stateOf(id);
                    strict_1.default.equal((0, run_state_js_1.runStanding)(run).now, 'resting');
                    strict_1.default.equal(run.worker, null);
                    // Each deed stands in the books of the gateway under its own key.
                    for (const step of run.steps.filter(({ writes }) => writes)) {
                        strict_1.default.equal(step.key, (0, run_state_js_1.runStepKey)(id, step.no));
                        strict_1.default.ok(await runtime.agentRuns.receipt(step.tool, step.key), step.tool);
                    }
                    strict_1.default.equal(run.steps.filter(({ writes }) => writes).length, 3);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('killed at each moment, every deed once', async (t) => {
                // Three ways: at once, after a yes, and under a limit that adds amounts
                // up, where a deed is written with the lead locked. The process dies
                // before or after each thing it does outside itself; another goes on.
                const SUMS = {
                    ...ASK_BEFORE_ORDERS,
                    kinds: ['moneyMoving'],
                    recordTypeIds: 'all',
                    above: { currency: 'CAD', amount: 1n },
                };
                for (const [way, limit] of [
                    ['KILL', null],
                    ['YES', ASK_BEFORE_ORDERS],
                    ['SUM', SUMS],
                ])
                    await t.test(way, async () => {
                        const limitId = limit &&
                            (await limits('manager', (them) => them.add({ ...limit, limitId: (0, node_crypto_1.randomUUID)() })));
                        const done = [];
                        try {
                            for (let until = 0;; until += 1) {
                                strict_1.default.ok(until < 200, 'it never got through');
                                const reference = `${way}-${String(until)}`;
                                const life = new Life(until);
                                const runId = (0, node_crypto_1.randomUUID)();
                                await asPerson('buyer', LONG_AGO, (person) => person.begin({ runId, limit: 1_500_000, mayWrite: true }, [
                                    {
                                        what: 'said',
                                        body: {
                                            text: `order ${reference}`,
                                            screen: null,
                                            company: 'Foothills Supply',
                                        },
                                    },
                                ]));
                                const first = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(answers), {
                                    runtime: around(runtime, (_operation, work) => life.does(work), (work) => life.lives(work)),
                                    store: mortalStore(new agent_run_store_js_1.AgentRunWorker(working, scope, (0, node_crypto_1.randomUUID)(), LONG_AGO), life),
                                    pollMilliseconds: 20,
                                    onTrouble: () => undefined,
                                }));
                                await come(runId, () => life.dead).finally(() => first.close());
                                const second = life.dead
                                    ? (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(answers)))
                                    : null;
                                const run = await come(runId).finally(() => second?.close());
                                strict_1.default.equal(await orders(reference), '1 order, 2 lines', `killed at moment ${String(until)}`);
                                strict_1.default.deepEqual(run.steps
                                    .filter(({ writes }) => writes)
                                    .map(({ state }) => state), ['done', 'done', 'done']);
                                const said = (await wordsOf(runId)).filter(({ what, body }) => what === 'card' && body.type === 'answer');
                                strict_1.default.equal(said.length, 1);
                                strict_1.default.match(String(said[0].body.text), /; succeeded,succeeded,succeeded$/u);
                                done.push(reference);
                                if (!life.dead)
                                    break;
                            }
                            t.diagnostic(`${String(done.length - 1)} moments`);
                            strict_1.default.ok(done.length > 15, String(done.length));
                            strict_1.default.deepEqual(troubles, []);
                        }
                        finally {
                            if (limitId)
                                await limits('manager', (them) => them.lift(limitId));
                        }
                    });
            });
            await t.test('an open yes survives a restart', async () => {
                const limitId = await limits('manager', (them) => them.add({ ...ASK_BEFORE_ORDERS, limitId: (0, node_crypto_1.randomUUID)() }));
                const before = await process(adapter(answers));
                const { id, card } = await before.page().untilCard('order PATIENT');
                // Nothing else: several steps or a new record ask nobody by themselves.
                strict_1.default.deepEqual(card.reasons, [
                    'Your company wants a person to say yes to this.',
                ]);
                await before.close();
                strict_1.default.equal((await stateOf(id)).worker, null);
                const app = await process(adapter(answers));
                try {
                    const page = app.page();
                    const open = await page.history(id);
                    strict_1.default.deepEqual(open.pending, card);
                    strict_1.default.equal(open.running, true);
                    strict_1.default.equal(await orders('PATIENT'), '0 order, 0 lines');
                    // Not theirs, not that plan: nothing happens.
                    const theirs = await app.page('manager').whole('hello', id);
                    strict_1.default.notEqual(theirs.id, id);
                    strict_1.default.equal(theirs.answer.text, 'heard: hello');
                    strict_1.default.equal(await app.page('manager').decide(id, card, true), 409);
                    strict_1.default.equal(await page.decide(id, { ...card, digest: 'x' }, true), 409);
                    strict_1.default.equal(await page.decide(id, card, true), 204);
                    const now = await page.rested(id);
                    strict_1.default.equal(await orders('PATIENT'), '1 order, 2 lines');
                    strict_1.default.match(String(now.transcript.at(-1).text), /^approved by the person; succeeded,succeeded,succeeded$/u);
                    // A yes counts once.
                    strict_1.default.equal(await page.decide(id, card, true), 409);
                    // A no does nothing; so does writing something else.
                    const no = await page.untilCard('order NO', id);
                    strict_1.default.equal(await page.decide(id, no.card, false), 204);
                    strict_1.default.match(String((await page.rested(id)).transcript.at(-1).text), /^declined by the person; $/u);
                    const other = await page.untilCard('order OTHER', id);
                    const { answer } = await page.whole('leave it', id);
                    strict_1.default.equal(answer.text, 'heard: leave it');
                    strict_1.default.equal(await page.decide(id, other.card, true), 409);
                    for (const reference of ['NO', 'OTHER'])
                        strict_1.default.equal(await orders(reference), '0 order, 0 lines');
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                    await limits('manager', (them) => them.lift(limitId));
                }
            });
            await t.test('a question written while the page is reading comes whole: its card is never shown without it', async () => {
                const limitId = await limits('manager', (them) => them.add({ ...ASK_BEFORE_ORDERS, limitId: (0, node_crypto_1.randomUUID)() }));
                const go = Promise.withResolvers();
                // Between how the chat stands and its words, once.
                let between = null;
                const app = await process(adapter(async (what) => {
                    await go.promise;
                    return answers(what);
                }), {
                    runtime: {
                        ...runtime,
                        agentRuns: {
                            ...runtime.agentRuns,
                            ofPerson: (view, companyId) => new Proxy(runtime.agentRuns.ofPerson(view, companyId), {
                                get(target, name) {
                                    const value = Reflect.get(target, name, target);
                                    if (typeof value !== 'function')
                                        return value;
                                    if (name !== 'words')
                                        return value.bind(target);
                                    return async (...asked) => {
                                        const now = between;
                                        between = null;
                                        await now?.();
                                        return target.words(...asked);
                                    };
                                },
                            }),
                        },
                    },
                });
                try {
                    const page = app.page();
                    const { id } = await page.get('say', {
                        text: 'order BETWEEN',
                        startId: (0, node_crypto_1.randomUUID)(),
                    });
                    between = async () => {
                        go.resolve(undefined);
                        await untilTrue(async () => (0, run_state_js_1.runStanding)(await stateOf(id)).now === 'needsYes');
                    };
                    const open = (await page.history(id));
                    strict_1.default.equal(between, null);
                    const card = open.transcript.find(({ type }) => type === 'plan');
                    strict_1.default.ok(card);
                    strict_1.default.deepEqual(open.pending, card);
                    strict_1.default.equal(await page.decide(id, card, false), 204);
                    await page.rested(id);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    go.resolve(undefined);
                    await app.close();
                    await limits('manager', (them) => them.lift(limitId));
                }
            });
            await t.test('a closed page stops nothing; words are read while it works; one slow chat holds up no other', async () => {
                const gate = Promise.withResolvers();
                const read = [];
                const app = await process(adapter(async (what) => {
                    if (!what.all.some((text) => text.startsWith('slow')))
                        return answers(what);
                    read.push(what.all.map((text) => text.split('\n')[0]));
                    if (read.length > 1)
                        return answers(what);
                    await gate.promise;
                    return [resolve('party', arrange_js_1.NAMES.cascade)];
                }));
                try {
                    const page = app.page();
                    const gone = new AbortController();
                    let id = '';
                    for await (const event of page.ask('slow', null, gone.signal)) {
                        id ||= String(event.id);
                        if (event.label === 'Thinking')
                            break;
                    }
                    gone.abort();
                    strict_1.default.equal((await page.history(id)).running, true);
                    const other = await page.whole('hello');
                    strict_1.default.equal(other.answer.text, 'heard: hello');
                    // Today this was refused with 409.
                    const more = page.whole('and this too', id);
                    while ((await stateOf(id)).unread === 0)
                        await new Promise((done) => setTimeout(done, 5));
                    gate.resolve(undefined);
                    strict_1.default.equal((await more).answer.text, 'heard: and this too');
                    strict_1.default.deepEqual(read, [['slow'], ['slow', 'and this too']]);
                    strict_1.default.deepEqual((await page.rested(id)).transcript.map(({ type, text }) => [
                        type,
                        text,
                    ]), [
                        ['said', 'slow'],
                        ['said', 'and this too'],
                        ['answer', 'heard: and this too'],
                    ]);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('Stop, then "do this instead"', async () => {
                let deeds = 0;
                let pressed = null;
                const given = [];
                let id = '';
                const app = await process(adapter((what) => what.said.startsWith('hang')
                    ? new Promise(() => undefined)
                    : (given.push(what.all.at(-1)), answers(what))), {
                    // The person presses while the first of three deeds is done.
                    runtime: around(runtime, async (_operation, work) => {
                        const done = await work();
                        deeds += 1;
                        if (deeds === 1) {
                            pressed = page.post('stop', { conversation: id });
                            await pressed;
                            await new Promise((later) => setTimeout(later, 50));
                        }
                        return done;
                    }),
                });
                const page = app.page();
                try {
                    for await (const event of page.ask('order HALF', null)) {
                        id ||= String(event.id);
                        if (event.type === 'answer') {
                            strict_1.default.equal(event.stop, 'stopped');
                            strict_1.default.match(String(event.text), /anything already done stays done and was checked\.$/u);
                        }
                    }
                    strict_1.default.ok(pressed);
                    strict_1.default.equal(await orders('HALF'), '1 order, 0 lines');
                    const instead = await page.whole('order INSTEAD', id);
                    strict_1.default.equal(instead.id, id);
                    strict_1.default.match(String(instead.answer.text), /succeeded$/u);
                    strict_1.default.equal(await orders('INSTEAD'), '1 order, 2 lines');
                    // What was stopped does not happen after all.
                    strict_1.default.equal(await orders('HALF'), '1 order, 0 lines');
                    // While the model thinks: the call is broken off, not waited for.
                    const hanging = page.whole('hang', id);
                    while ((await stateOf(id)).worker === null)
                        await new Promise((done) => setTimeout(done, 5));
                    const stopped = performance.now();
                    await page.post('stop', { conversation: id });
                    const after = page.whole('something else', id);
                    strict_1.default.equal((await after).answer.text, 'heard: something else');
                    // It knows what it is instead of.
                    strict_1.default.match(given.at(-1), /then stopped you\. Do not do it: "hang"/u);
                    strict_1.default.ok(performance.now() - stopped < 2_000);
                    await hanging;
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('a right taken away in the middle', async () => {
                const right = async (held) => {
                    const { rowCount } = await admin.query(`UPDATE platform.current_policy_permission_grants
                SET revoked_at=${held ? 'NULL' : 'transaction_timestamp()'}
              WHERE permission_id LIKE '%purchase_order_line_create%'`);
                    strict_1.default.ok(rowCount > 0, 'no such right');
                };
                let deeds = 0;
                const app = await process(adapter(answers), {
                    runtime: around(runtime, async (_operation, work) => {
                        const done = await work();
                        deeds += 1;
                        if (deeds === 1)
                            await right(false);
                        return done;
                    }),
                });
                try {
                    const { id, answer } = await app.page().whole('order REVOKED');
                    strict_1.default.match(String(answer.text), /; succeeded,failed,not-run$/u);
                    strict_1.default.equal(await orders('REVOKED'), '1 order, 0 lines');
                    strict_1.default.deepEqual((await stateOf(id)).steps
                        .filter(({ writes }) => writes)
                        .map(({ state }) => state), ['done', 'refused']);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await right(true);
                    await app.close();
                }
            });
            await t.test('a limit that forbids, and one that comes in the middle', async () => {
                const never = { ...ASK_BEFORE_ORDERS, how: 'never' };
                const app = await process(adapter(answers));
                try {
                    const limitId = await limits('manager', (them) => them.add({ ...never, limitId: (0, node_crypto_1.randomUUID)() }));
                    const { answer } = await app.page().whole('order FORBIDDEN');
                    strict_1.default.match(String(answer.text), /^Your company does not let the AI do this/u);
                    strict_1.default.equal(await orders('FORBIDDEN'), '0 order, 0 lines');
                    // About orders only: something else is still done at once.
                    const renamed = await app.page().whole('rename Kept');
                    strict_1.default.match(String(renamed.answer.text), /; succeeded$/u);
                    strict_1.default.equal(await limits('manager', (them) => them.lift(limitId)), true);
                    strict_1.default.equal(await limits('manager', (them) => them.lift(limitId)), false);
                    strict_1.default.match(String((await app.page().whole('order LIFTED')).answer.text), /succeeded$/u);
                }
                finally {
                    await app.close();
                }
                // Set after the first of three deeds: the other two are not done.
                let limitId = null;
                const late = await process(adapter(answers), {
                    runtime: around(runtime, async (_operation, work) => {
                        const done = await work();
                        limitId ??= await limits('manager', (them) => them.add({
                            ...never,
                            limitId: (0, node_crypto_1.randomUUID)(),
                            recordTypeIds: [`${agent_world_js_1.NS}:entity.purchase_order_line`],
                        }));
                        return done;
                    }),
                });
                try {
                    const { answer } = await late.page().whole('order LATE');
                    strict_1.default.match(String(answer.text), /; succeeded,not-run,not-run$/u);
                    strict_1.default.equal(await orders('LATE'), '1 order, 0 lines');
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await late.close();
                    await limits('manager', (them) => them.lift(limitId));
                }
            });
            await t.test('an AI cannot change limits, nor can who is no owner', async () => {
                const manager = { headers: { cookie: cookie('manager') } };
                const helper = await runtime.aiEmployees.create(manager, 'Helper');
                await runtime.aiEmployees.assignRole(manager, helper, 'local-demo-full-release', null);
                const { entry } = await runtime.aiEmployees.open(manager, helper, agent_world_js_1.COMPANY);
                const mine = await limits('manager', (them) => them.add({ ...ASK_BEFORE_ORDERS, limitId: (0, node_crypto_1.randomUUID)() }));
                const code = (work) => work.then(() => 'done', (error) => error.code ?? String(error));
                for (const change of [
                    (them) => them.add({ ...ASK_BEFORE_ORDERS, limitId: (0, node_crypto_1.randomUUID)() }),
                    (them) => them.lift(mine),
                ]) {
                    // The AI employee, with every right of its owner, for that owner.
                    strict_1.default.equal(await code(entry.run(manager, (view) => change(runtime.agentRuns.limitsOf(view, agent_world_js_1.COMPANY)))), '42501');
                    await admin.query("UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp() WHERE permission_id='northstar.runtime:permission.ai_employee_manage'");
                    strict_1.default.equal(await code(limits('buyer', change)), '42501');
                    await admin.query("UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id='northstar.runtime:permission.ai_employee_manage'");
                }
                // The worker's login may read, and nothing else; no login has the table.
                for (const [pool, statement] of [
                    [
                        working,
                        `SELECT platform.agent_limit_add('${agent_world_js_1.COMPANY}',gen_random_uuid(),NULL,NULL,'ask',false,NULL,NULL)`,
                    ],
                    [
                        working,
                        `SELECT platform.agent_limit_lift('${agent_world_js_1.COMPANY}','${mine}')`,
                    ],
                    [working, 'SELECT * FROM platform.agent_limits'],
                    [pages, 'SELECT * FROM platform.agent_limits'],
                    [pages, 'UPDATE platform.agent_limits SET lifted_at=now()'],
                ])
                    strict_1.default.equal(await code(pool.query(statement)), '42501', statement);
                // Lifted, never removed or rewritten, also by who may do everything.
                strict_1.default.equal(await limits('manager', (them) => them.lift(mine)), true);
                for (const statement of [
                    'DELETE FROM platform.agent_limits',
                    'UPDATE platform.agent_limits SET lifted_by=NULL,lifted_at=NULL',
                    "UPDATE platform.agent_limits SET how='never'",
                ])
                    strict_1.default.equal(await code(admin.query(statement)), '55000', statement);
                strict_1.default.deepEqual(await limits('manager', (them) => them.list()), []);
            });
            // ------------------------------------------- chats among themselves
            const call = (name, input = {}) => ({
                name,
                input,
            });
            /** "lead X" opens a chat for X and says what came of it; "job X" is X. */
            const together = (what) => {
                const told = /"text":"job (\S+?)"/u.exec(what.said);
                if (told)
                    return what.results.length === 0
                        ? [resolve('party', arrange_js_1.NAMES.cascade)]
                        : `found ${told[1]}`;
                const answer = /"text":"found (\S+?)"/u.exec(what.said);
                if (answer)
                    return `it says: ${answer[1]}`;
                const [, job] = /^lead (\S+)/mu.exec(what.said) ?? [];
                if (!job)
                    return `heard: ${what.said}`;
                const [opened] = what.results;
                if (!opened)
                    return [
                        call('chat_open', {
                            name: `Look for ${job}`,
                            request: `job ${job}`,
                        }),
                    ];
                if (what.results.length === 1)
                    return [call('chat_wait', { chat: opened.chat })];
                return 'the wait is over';
            };
            await t.test('a chat opens another, waits for it and has its answer; killed anywhere, once', async () => {
                const until = async (id) => {
                    for (const began = performance.now();;) {
                        const { chats } = await page.get('chats');
                        const lead = chats.find((chat) => chat.id === id);
                        if (lead?.now === 'resting')
                            return chats;
                        strict_1.default.ok(performance.now() - began < 20_000, JSON.stringify(chats));
                        await new Promise((done) => setTimeout(done, 20));
                    }
                };
                const app = await process(adapter(together));
                const page = app.page();
                try {
                    const { id } = await page.get('say', { text: 'lead TRUCK' });
                    const chats = await until(id);
                    const shown = (await page.history(id)).transcript;
                    strict_1.default.deepEqual(shown.map(({ type, name, text }) => [type, name, text]), [
                        ['said', undefined, 'lead TRUCK'],
                        ['told', 'Look for TRUCK', 'job TRUCK'],
                        ['heard', 'Look for TRUCK', 'found TRUCK'],
                        ['answer', undefined, 'it says: TRUCK'],
                    ]);
                    const helper = chats.find(({ name }) => name === 'Look for TRUCK');
                    strict_1.default.deepEqual([helper.group, helper.now], ['done', 'done']);
                    const theirs = (await page.history(helper.id)).transcript;
                    strict_1.default.deepEqual(theirs.map(({ type, name, text }) => [type, name, text]), [
                        ['heard', 'lead TRUCK', 'job TRUCK'],
                        ['answer', undefined, 'found TRUCK'],
                    ]);
                    // Its part is done: it takes no word any more, and says where to go.
                    const more = await page.get('say', {
                        conversation: helper.id,
                        text: 'and now?',
                    });
                    strict_1.default.equal(more.status, 409);
                    strict_1.default.match(more.text, /Go on in the chat that opened it/u);
                    // Nobody else sees any of it.
                    const others = (await app.page('manager').get('chats')).chats;
                    strict_1.default.ok(!others.some((chat) => chats.some((c) => c.id === chat.id)));
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
                // The process dies before or after each thing that it writes.
                for (let until = 0;; until += 1) {
                    const life = new Life(until);
                    const name = `KILLED${String(until)}`;
                    const first = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(together), {
                        store: mortalStore(new agent_run_store_js_1.AgentRunWorker(working, scope, (0, node_crypto_1.randomUUID)(), LONG_AGO), life),
                        onTrouble: () => undefined,
                    }));
                    const runId = (0, node_crypto_1.randomUUID)();
                    await asPerson('buyer', LONG_AGO, (person) => person.begin({ runId, limit: 1_000_000, mayWrite: true, title: name }, [
                        {
                            what: 'said',
                            body: {
                                text: `lead ${name}`,
                                page: '',
                                screen: null,
                                company: 'Foothills Supply',
                            },
                        },
                    ]));
                    await come(runId, () => life.dead).finally(() => first.close());
                    const next = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(together)));
                    await come(runId).finally(() => next.close());
                    const words = await wordsOf(runId);
                    const told = words.filter(({ what }) => what === 'told');
                    strict_1.default.deepEqual(told.map(({ body }) => body.text), [`job ${name}`, `found ${name}`], `killed at ${String(until)}`);
                    strict_1.default.equal((await stateOf(runId)).helpers.length, 1);
                    if (!life.dead)
                        break;
                }
                // A chat that could not pay for its own first words is not opened.
                const poor = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(together)));
                const runId = (0, node_crypto_1.randomUUID)();
                await asPerson('buyer', LONG_AGO, (person) => person.begin({ runId, limit: 500_000, mayWrite: true }, [
                    {
                        what: 'said',
                        body: {
                            text: 'lead POOR',
                            page: '',
                            screen: null,
                            company: 'Foothills Supply',
                        },
                    },
                ]));
                await come(runId).finally(() => poor.close());
                strict_1.default.equal((await stateOf(runId)).helpers.length, 0);
                strict_1.default.match(JSON.stringify(await wordsOf(runId)), /too little money is left in this chat/u);
            });
            await t.test('a chat with an AI employee asks the limits too, whatever its settings allow', async () => {
                const owner = { headers: { cookie: cookie('manager') } };
                const { aiEmployees } = runtime;
                const rae = await aiEmployees.create(owner, 'Rae');
                await aiEmployees.assignRole(owner, rae, 'local-demo-full-release', null);
                const { settings } = await aiEmployees.settings(owner, rae);
                await aiEmployees.setSettings(owner, rae, {
                    ...settings,
                    confirmation: Object.fromEntries(Object.keys(settings.confirmation).map((kind) => [kind, 'run'])),
                });
                /** A stock document that is ready to be posted. */
                const draft = async () => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    const at = new Date().toISOString();
                    await world.create('inventory_transaction', {
                        actor_id: 'arranged',
                        recorded_at: at,
                        source_id: recordId,
                        source_type: 'inventoryTransaction',
                        state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
                        effective_at: at,
                        reason_code: 'SETUP',
                        reason_narrative: 'Made up',
                        type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
                    }, {}, recordId);
                    await world.create('inventory_transaction_line', {
                        from_location_id: null,
                        to_location_id: (0, arrange_js_1.ids)().calgary,
                        item_id: (0, arrange_js_1.ids)().notebook,
                        line_number: '1',
                        quantity: '1',
                        unit_id: 'EA',
                    }, { transaction: recordId });
                    return recordId;
                };
                const posted = async (recordId) => String((await world.read('inventory_transaction', recordId)).values[(0, arrange_js_1.f)('inventory_transaction_state')]).endsWith('_posted');
                const posts = (what) => {
                    const which = /^post (.+)$/mu.exec(what.said)[1].split(' ');
                    if (what.results.length === 0)
                        return which.map((recordId) => ({
                            name: 'erp_query',
                            input: {
                                queryId: (0, arrange_js_1.q)('inventory_transaction_get'),
                                arguments: { recordId },
                            },
                        }));
                    if (what.results.length === which.length)
                        return [
                            plan(...which.map((target) => ({
                                operationId: (0, arrange_js_1.op)('inventory_transaction_post'),
                                target,
                            }))),
                        ];
                    const last = what.results.at(-1);
                    // What a setting lets it do, this AI does itself.
                    if (String(last.next).startsWith('call erp_execute'))
                        return [
                            {
                                name: 'erp_execute',
                                input: {
                                    planId: last.planId,
                                    executionIdempotencyKey: (0, node_crypto_1.randomUUID)(),
                                },
                            },
                        ];
                    const { steps = [] } = (last.execution ?? last);
                    return [
                        String(last.reason ?? last.error ?? 'done'),
                        ...steps.map(({ outcome, error = '' }) => `${outcome} ${error}`),
                    ].join('; ');
                };
                let after = () => Promise.resolve();
                const app = await process(adapter(posts), {
                    runtime: around(runtime, async (_operation, work) => {
                        const done = await work();
                        await after();
                        return done;
                    }),
                });
                const page = app.page();
                const ask = async (...which) => {
                    const response = await page.post('ask', {
                        text: `post ${which.join(' ')}`,
                        startId: (0, node_crypto_1.randomUUID)(),
                        employee: rae,
                    });
                    const events = [];
                    let rest = '';
                    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
                        rest += chunk;
                        const lines = rest.split('\n');
                        rest = lines.pop();
                        for (const line of lines) {
                            const event = JSON.parse(line);
                            events.push(event);
                            if (event.type === 'plan')
                                strict_1.default.equal(await page.decide(String(events[0].id), event, true), 204);
                        }
                    }
                    return {
                        asked: events.filter(({ type }) => type === 'plan').length,
                        text: String(events.findLast(({ type }) => type === 'answer').text),
                    };
                };
                const NEVER = {
                    kinds: ['moneyMoving'],
                    recordTypeIds: 'all',
                    how: 'never',
                    when: 'always',
                    above: null,
                };
                const under = async (limit, work) => {
                    const limitId = await limits('manager', (them) => them.add({ ...limit, limitId: (0, node_crypto_1.randomUUID)() }));
                    await work().finally(() => limits('manager', (them) => them.lift(limitId)));
                };
                try {
                    // Its settings let it post by itself.
                    const free = await draft();
                    const alone = await ask(free);
                    strict_1.default.equal(alone.asked, 0);
                    strict_1.default.equal(await posted(free), true, alone.text);
                    const one = await draft();
                    await under(NEVER, async () => {
                        const { asked, text } = await ask(one);
                        strict_1.default.equal(asked, 0);
                        strict_1.default.match(text, /^Your company does not let the AI do this/u);
                        strict_1.default.equal(await posted(one), false);
                    });
                    await under({ ...NEVER, how: 'ask' }, async () => {
                        strict_1.default.equal((await ask(one)).asked, 1, 'nobody was asked');
                        strict_1.default.equal(await posted(one), true);
                    });
                    // One that comes after the first of two deeds stops the second.
                    const [first, second] = [await draft(), await draft()];
                    let late = null;
                    after = async () => {
                        late ??= await limits('manager', (them) => them.add({ ...NEVER, limitId: (0, node_crypto_1.randomUUID)() }));
                    };
                    const { text } = await ask(first, second);
                    await limits('manager', (them) => them.lift(late));
                    strict_1.default.match(text, /; succeeded ; not-run Your company does not let the AI do this/u);
                    strict_1.default.deepEqual([await posted(first), await posted(second)], [true, false]);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('nobody is in the chat when its page is closed, whoever wrote last', async () => {
                let time = 0;
                const there = new run_there_js_1.SomebodyThere(() => time);
                const limitId = await limits('manager', (them) => them.add({
                    ...ASK_BEFORE_ORDERS,
                    when: 'nobodyThere',
                    limitId: (0, node_crypto_1.randomUUID)(),
                }));
                let looks = () => Promise.resolve();
                /** The work takes an hour; now and then a page asks, or none does. */
                const slow = (think) => async (what) => {
                    const next = think(what);
                    if (Array.isArray(next) &&
                        next.some(({ name }) => name === 'erp_plan'))
                        for (let minutes = 0; minutes < 60; minutes += 1) {
                            time += 60_000;
                            await looks();
                        }
                    return next;
                };
                /** Has another chat look first, then makes the order itself. */
                const afterHelper = (what) => /^lead (\S+)/mu.test(what.said) || what.said.includes('"text":"job')
                    ? together(what)
                    : /"text":"found (\S+?)"/u.test(what.said)
                        ? answers({
                            ...what,
                            said: `order ${/"text":"found (\S+?)"/u.exec(what.said)[1]}`,
                        })
                        : answers(what);
                const app = await process(adapter(slow(afterHelper)), {
                    somebodyThere: there,
                });
                const page = app.page();
                const ends = async (id) => {
                    for (const began = performance.now();;) {
                        // The list alone: that a page is open somewhere is not enough.
                        const { chats } = await page.get('chats');
                        const { now } = chats.find((chat) => chat.id === id);
                        if (now === 'resting' || now === 'needsYes')
                            return now;
                        strict_1.default.ok(performance.now() - began < 20_000, now);
                        await new Promise((done) => setTimeout(done, 20));
                    }
                };
                try {
                    for (const [words, name] of [
                        ['order', 'GONE'],
                        ['lead', 'HELPED'],
                    ]) {
                        looks = () => Promise.resolve();
                        const closed = await page.get('say', {
                            text: `${words} ${name}`,
                        });
                        strict_1.default.equal(await ends(closed.id), 'needsYes', name);
                        strict_1.default.equal(await orders(name), '0 order, 0 lines');
                        const id = (0, node_crypto_1.randomUUID)();
                        looks = () => page.get('chats', { follows: id });
                        await page.get('say', { startId: id, text: `${words} ${name}2` });
                        strict_1.default.equal(await ends(id), 'resting', name);
                        strict_1.default.equal(await orders(`${name}2`), '1 order, 2 lines');
                        // Somebody else who names this chat is not in it.
                        looks = () => app.page('manager').get('chats', { follows: id });
                        await page.get('say', {
                            conversation: id,
                            text: `order ${name}3`,
                        });
                        strict_1.default.equal(await ends(id), 'needsYes', name);
                    }
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                    await limits('manager', (them) => them.lift(limitId));
                }
            });
            const beginWith = (runId, text) => asPerson('buyer', LONG_AGO, (person) => person.begin({ runId, limit: null, mayWrite: true }, [
                {
                    what: 'said',
                    body: {
                        text,
                        page: '',
                        screen: null,
                        company: 'Foothills Supply',
                    },
                },
            ]));
            await t.test('over 600 calls, more talk than the model can read at once, and a death in the middle: it goes on to the end', async (t) => {
                const LAST = 620;
                const RULE = 'Only what Cascade sent counts';
                const life = new Life(Infinity);
                let most = 0;
                /** Knows only what it is given: the last page that it looked up. */
                const reader = (dies) => adapter(({ talk }) => {
                    most = Math.max(most, talk.length);
                    strict_1.default.ok(talk.includes(RULE), 'the words of the person');
                    const last = Math.max(0, ...[...talk.matchAll(/page (\d+) of/gu)].map((m) => Number(m[1])));
                    if (dies && last >= 310)
                        life.dead = true;
                    if (last >= LAST)
                        return `read ${String(last)}`;
                    return Array.from({ length: 10 }, (_, i) => resolve('party', `page ${String(last + i + 1)} of all`));
                }, 'made-up', { contextTokens: 60_000, notes: 'Pages are read in order.' });
                const runId = (0, node_crypto_1.randomUUID)();
                await beginWith(runId, `Read every page. ${RULE}.`);
                const began = performance.now();
                const first = (0, assistant_runs_js_1.createAssistantRuns)(options(reader(true), {
                    store: mortalStore(new agent_run_store_js_1.AgentRunWorker(working, scope, (0, node_crypto_1.randomUUID)(), LONG_AGO), life),
                    onTrouble: () => undefined,
                }));
                await come(runId, () => life.dead, 240_000).finally(() => first.close());
                strict_1.default.ok(life.dead);
                const app = await process(reader(false));
                try {
                    const run = await come(runId, undefined, 240_000);
                    t.diagnostic(`${String(run.steps.length)} calls in ${((performance.now() - began) / 1000).toFixed(0)} s; the talk was at most ${String(most)} letters`);
                    strict_1.default.ok(run.steps.length >= LAST);
                    const open = (await app.page().history(runId));
                    strict_1.default.equal(open.running, false);
                    strict_1.default.deepEqual(open.transcript.map(({ type, text }) => [type, text]), [
                        ['said', `Read every page. ${RULE}.`],
                        ['answer', `read ${String(LAST)}`],
                    ]);
                    // Nothing of the history is gone: each call and its result.
                    const { rows } = await admin.query('SELECT what,count(*)::integer AS n FROM platform.agent_run_contents WHERE run_id=$1 AND body IS NOT NULL GROUP BY what', [runId]);
                    const kept = new Map(rows.map(({ what, n }) => [what, n]));
                    strict_1.default.ok(kept.get('result') >= LAST);
                    strict_1.default.ok(kept.get('summed') >= 1, 'it was summed up');
                    const saves = await admin.query('SELECT talk_from AS talk FROM platform.agent_run_saves WHERE run_id=$1', [runId]);
                    strict_1.default.equal(saves.rowCount, 1);
                    // It listens as before.
                    const more = await app.page().whole('and now?', runId);
                    strict_1.default.equal(more.answer.text, `read ${String(LAST)}`);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('the same answer again and again: another way, and then the person', async () => {
                /** "stubborn" never listens; "wise" does, "led" is a chat of a chat. */
                const round = (what) => {
                    if (/^ask the other/mu.test(what.said))
                        return what.results.length === 0
                            ? [
                                call('chat_open', {
                                    name: 'Stubborn',
                                    request: 'stubborn please',
                                }),
                            ]
                            : [call('chat_wait', { chat: what.results[0].chat })];
                    const last = JSON.stringify(what.results.at(-1) ?? null);
                    if (what.said.startsWith('wise') && /"host":/u.test(last))
                        return [resolve('party', arrange_js_1.NAMES.cascade)];
                    if (what.said.startsWith('wise') && last.includes(arrange_js_1.NAMES.cascade))
                        return `found another way after ${String(what.results.length)}`;
                    return /^(?:wise|stubborn)|"text":"stubborn/u.test(what.said)
                        ? [resolve('party', 'Nobody')]
                        : `heard: ${what.said}`;
                };
                const app = await process(adapter(round));
                try {
                    const page = app.page();
                    const wise = await page.whole('wise');
                    // The first answer is news. Told with the fourth repeat, the fifth
                    // result; the sixth is of the other way.
                    strict_1.default.equal(wise.answer.text, 'found another way after 6');
                    const { id, answer } = await page.whole('stubborn');
                    strict_1.default.match(String(answer.text), /Tell me how to go on/u);
                    const run = await stateOf(id);
                    strict_1.default.equal(run.steps.length, 1 + run_state_js_1.RUN_LIMITS.circle);
                    strict_1.default.equal((0, run_state_js_1.runStanding)(run).now, 'waitsForPerson');
                    // What the person says is an answer to it, and it begins afresh.
                    const after = await page.whole('leave it', id);
                    strict_1.default.equal(after.answer.text, 'heard: leave it');
                    strict_1.default.equal((await stateOf(id)).same, 0);
                    // Nobody sits at a chat that a chat opened: its opener is told.
                    const lead = await page.whole('ask the other');
                    strict_1.default.match(JSON.stringify(lead.events), /what I ask brings the same answer again and again/u);
                    const helper = (await stateOf(lead.id)).helpers[0];
                    strict_1.default.equal((0, run_state_js_1.runStanding)(await stateOf(helper.runId)).now, 'failed');
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('an AI service that is away for a while', async () => {
                let away = 2;
                const app = await process(adapter((what) => {
                    if (away > 0) {
                        away -= 1;
                        throw new Error('503');
                    }
                    return `heard: ${what.said}`;
                }), { tryCallAgain: [5, 5, 5] });
                try {
                    const page = app.page();
                    strict_1.default.equal((await page.whole('hello')).answer.text, 'heard: hello');
                    away = 4;
                    const { id, answer } = await page.whole('and now');
                    strict_1.default.equal(answer.stop, 'model-error');
                    strict_1.default.equal((await page.whole('again', id)).answer.text, 'heard: again');
                }
                finally {
                    await app.close();
                }
            });
            await t.test('one list of tasks for the person and the chats', async () => {
                const board = (what) => {
                    const [, change, title] = /^(\w+) (.+)$/mu.exec(what.said) ?? [];
                    if (what.results.length === 0)
                        return [call('tasks_list')];
                    if (what.results.length > 1)
                        return JSON.stringify(what.results.at(-1));
                    const task = what.results[0].tasks.find((one) => one.title === title)?.task;
                    return [call('task_change', { change, task, title })];
                };
                const app = await process(adapter(board));
                try {
                    const page = app.page();
                    const chat = async (text, conversation) => {
                        const { id } = await page.get('say', {
                            text,
                            ...(conversation ? { conversation } : {}),
                        });
                        const now = await page.rested(id);
                        return { id: id, says: String(now.transcript.at(-1).text) };
                    };
                    const one = await chat('add Ring the yard');
                    await page.get('task', { do: 'add', title: 'Book the truck' });
                    const { tasks } = await page.get('tasks');
                    strict_1.default.deepEqual(tasks.map(({ title, state }) => [title, state]), [
                        ['Ring the yard', 'open'],
                        ['Book the truck', 'open'],
                    ]);
                    const [ring, truck] = tasks.map(({ taskId }) => taskId);
                    const moved = await page.get('task', {
                        do: 'move',
                        task: truck,
                        before: ring,
                    });
                    strict_1.default.equal(moved.tasks[0].title, 'Book the truck');
                    strict_1.default.match((await chat('take Ring the yard', one.id)).says, /"now":"taken"/u);
                    const two = await chat('take Ring the yard');
                    strict_1.default.match(two.says, /somebody has it/u);
                    strict_1.default.match((await chat('take Book the truck', one.id)).says, /finish it or give it back first/u);
                    strict_1.default.match((await chat('finish Ring the yard', one.id)).says, /"now":"done"/u);
                    for (const [does, state] of [
                        ['reopen', 'open'],
                        ['done', 'done'],
                        ['reopen', 'open'],
                        ['drop', 'dropped'],
                    ]) {
                        const after = await page.get('task', { do: does, task: ring });
                        strict_1.default.equal(after.tasks.find(({ taskId }) => taskId === ring).state, state);
                    }
                    const twice = await page.get('task', { do: 'done', task: ring });
                    strict_1.default.equal(twice.status, 409);
                    strict_1.default.ok(twice.text);
                    const theirs = app.page('manager');
                    strict_1.default.deepEqual((await theirs.get('tasks')).tasks, []);
                    strict_1.default.equal((await theirs.get('task', { do: 'done', task: truck })).status, 409);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('the list, a name, a page that looks later, and Stop all', async () => {
                const gate = Promise.withResolvers();
                const app = await process(adapter(async (what) => {
                    if (what.said.startsWith('slow'))
                        await gate.promise;
                    return `heard: ${what.said}`;
                }));
                try {
                    const page = app.page();
                    const groups = async (...ids) => {
                        const { chats } = await page.get('chats');
                        return ids.map((id) => {
                            const { name, group } = chats.find((chat) => chat.id === id);
                            return `${name}: ${group}`;
                        });
                    };
                    const slow = (await page.get('say', { text: 'slow one' })).id;
                    const quick = (await page.get('say', { text: 'quick one' })).id;
                    await page.rested(quick);
                    strict_1.default.deepEqual(await groups(slow, quick), [
                        'slow one: working',
                        'quick one: resting',
                    ]);
                    const named = await page.get('rename', {
                        conversation: slow,
                        name: 'Trailers',
                    });
                    strict_1.default.equal(named.status, 204);
                    strict_1.default.equal((await app.page('manager').get('rename', {
                        conversation: slow,
                        name: 'Mine',
                    })).status, 409);
                    strict_1.default.deepEqual(await groups(slow), ['Trailers: working']);
                    // A page that looks only now has all of it, then what comes.
                    const looking = page.watch(slow);
                    const second = page.watch(slow, 1);
                    await new Promise((done) => setTimeout(done, 200));
                    gate.resolve(undefined);
                    const entries = (events) => events
                        .filter(({ type }) => type === 'entry')
                        .map(({ entry }) => entry.text);
                    strict_1.default.deepEqual(entries(await looking), [
                        'slow one',
                        'heard: slow one',
                    ]);
                    strict_1.default.deepEqual(entries(await second), ['heard: slow one']);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
                const hanging = await process(adapter(() => new Promise(() => undefined)));
                try {
                    const page = hanging.page();
                    const ids = await Promise.all(['a', 'b', 'c'].map(async (text) => (await page.get('say', { text })).id));
                    const at = async (...now) => {
                        for (let tries = 0;; tries += 1) {
                            const { chats } = await page.get('chats');
                            const mine = chats.filter(({ id }) => ids.includes(id));
                            if (mine.every((chat) => now.includes(chat.now)))
                                return;
                            strict_1.default.ok(tries < 400, JSON.stringify(mine));
                            await new Promise((done) => setTimeout(done, 25));
                        }
                    };
                    await at('working');
                    strict_1.default.equal((await page.get('stopAll')).status, 204);
                    await at('stopped', 'resting');
                    // Each says so, also where the AI had not begun to read.
                    for (const id of ids) {
                        const { transcript } = (await page.history(id));
                        strict_1.default.deepEqual(transcript.map(({ type, stop }) => [type, stop]), [
                            ['said', undefined],
                            ['answer', 'stopped'],
                        ]);
                    }
                    strict_1.default.equal((await page.get('say', { conversation: ids[0], text: 'again' }))
                        .status, 200);
                    await new Promise((done) => setTimeout(done, 100));
                    const { chats } = await page.get('chats');
                    strict_1.default.equal(chats.find(({ id }) => id === ids[0]).now, 'working');
                }
                finally {
                    await hanging.close();
                }
            });
            await t.test('Undo, after a restart too', async () => {
                const nameOf = async () => (await world.read('party', (0, arrange_js_1.ids)().lethbridge)).values[(0, arrange_js_1.f)('party_name')];
                const was = await nameOf();
                const first = await process(adapter(answers));
                const { id, answer } = await first.page().whole('rename Renamed');
                await first.close();
                strict_1.default.equal(await nameOf(), 'Renamed');
                const did = answer.did;
                strict_1.default.equal(did.undoable, true);
                const app = await process(adapter(answers));
                try {
                    const page = app.page();
                    strict_1.default.deepEqual((await page.history(id)).did, did);
                    const undo = async () => {
                        const response = await page.post('undo', {
                            conversation: id,
                            changeId: did.changeId,
                        });
                        return [response.status, await response.json()];
                    };
                    const [status, undone] = await undo();
                    strict_1.default.equal(status, 200);
                    strict_1.default.equal(undone.outcome, 'undone');
                    strict_1.default.match(String(undone.text), /\(checked\)$/u);
                    strict_1.default.equal(await nameOf(), was);
                    strict_1.default.equal((await undo())[0], 409);
                    strict_1.default.equal((await page.history(id)).did, null);
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('a chat that rests is erased, also in memory', async () => {
                const talks = [];
                const app = await process(adapter((what) => {
                    talks.push(what.talk);
                    return answers(what);
                }));
                try {
                    const page = app.page();
                    const { id } = await page.whole('order ERASED');
                    await page.whole('remember BLUE', id);
                    strict_1.default.ok(talks.at(-1).includes('ERASED'));
                    strict_1.default.equal((await page.history(id)).transcript.length, 4);
                    await asPerson('buyer', (now) => now, (person) => person.erase(id));
                    const erased = (await page.history(id));
                    strict_1.default.deepEqual([erased.transcript, erased.did], [[], null]);
                    // It goes on, and knows nothing of it.
                    const { answer } = await page.whole('and now?', id);
                    strict_1.default.equal(answer.text, 'heard: and now?');
                    strict_1.default.doesNotMatch(talks.at(-1), /BLUE|ERASED/u);
                    strict_1.default.doesNotMatch(JSON.stringify([await page.history(id), await wordsOf(id)]), /BLUE|ERASED/u);
                    strict_1.default.equal(await orders('ERASED'), '1 order, 2 lines');
                    strict_1.default.deepEqual(troubles, []);
                }
                finally {
                    await app.close();
                }
            });
            await t.test('a new release between the kill of a worker and its restart', async () => {
                /** The worker dies around the first deed of an order. */
                const killed = async (name, when) => {
                    const life = new Life(Infinity);
                    const runId = (0, node_crypto_1.randomUUID)();
                    await beginWith(runId, `order ${name}`);
                    const first = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(answers), {
                        runtime: around(runtime, async (_operation, work) => {
                            if (when === 'after')
                                await work();
                            life.dead = true;
                            throw new Killed();
                        }),
                        store: mortalStore(new agent_run_store_js_1.AgentRunWorker(working, scope, (0, node_crypto_1.randomUUID)(), LONG_AGO), life),
                        onTrouble: () => undefined,
                    }));
                    await come(runId, () => life.dead).finally(() => first.close());
                    strict_1.default.equal((await stateOf(runId)).steps.findLast(({ writes }) => writes)
                        .state, 'underWay');
                    return runId;
                };
                const [done, not] = [
                    await killed('RELEASED', 'after'),
                    await killed('UNRELEASED', 'before'),
                ];
                const releaseNow = () => runtime.entry.run({ headers: { cookie: cookie('manager') } }, (view) => Promise.resolve(view.release.releaseId));
                const old = await releaseNow();
                const customize = await (0, composition_root_js_1.openCustomizeService)({
                    databaseUrl: world.databaseUrl,
                    tenantSlug: world.tenantSlug,
                });
                try {
                    const drafted = await customize.service.draft({
                        kind: 'addRecordType',
                        label: 'Made up',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text' }],
                    }, 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    await customize.service.approve(drafted.patchId);
                    const live = await customize.service.activate(drafted.patchId);
                    strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                }
                finally {
                    await customize.close();
                }
                strict_1.default.notEqual(await releaseNow(), old);
                const second = (0, assistant_runs_js_1.createAssistantRuns)(options(adapter(answers)));
                try {
                    for (const [runId, name, state, made, receipts] of [
                        [done, 'RELEASED', 'done', '1 order, 0 lines', 1],
                        [not, 'UNRELEASED', 'refused', '0 order, 0 lines', 0],
                    ]) {
                        const run = await come(runId);
                        const steps = run.steps.filter(({ writes }) => writes);
                        // Found by its key and not done again; nothing more of the old
                        // design is done.
                        strict_1.default.deepEqual(steps.map((step) => step.state), [state], name);
                        strict_1.default.equal(await orders(name), made);
                        const { rows } = await admin.query('SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=$1', [steps[0].key]);
                        strict_1.default.equal(rows.length, receipts, name);
                        // The AI reads what stands, and that the rest needs a new plan.
                        const { content } = (await wordsOf(runId)).findLast(({ what }) => what === 'result').body;
                        const { execution } = JSON.parse(content);
                        strict_1.default.equal(execution.outcome, 'replan', name);
                        strict_1.default.equal(execution.committed.length, receipts, name);
                    }
                }
                finally {
                    await second.close();
                }
            });
            await t.test('what the store adds to a short answer', async (t) => {
                // In turn, so that a busy machine is as busy for both.
                const [memory, store] = await Promise.all([
                    process(adapter(answers), {}, false),
                    process(adapter(answers)),
                ]);
                try {
                    const ways = [];
                    for (const app of [memory, store]) {
                        const page = app.page();
                        const { id } = await page.whole('warm up');
                        ways.push({
                            page,
                            id,
                            first: [],
                            whole: [],
                        });
                    }
                    for (let turn = 0; turn < 40; turn += 1)
                        for (const { page, id, first, whole } of ways) {
                            const begun = performance.now();
                            for await (const { type } of page.ask('hello', id)) {
                                const after = performance.now() - begun;
                                if (type === 'delta')
                                    first.push(after);
                                if (type === 'answer')
                                    whole.push(after);
                            }
                        }
                    const middle = (times) => {
                        strict_1.default.equal(times.length, 40);
                        return times.sort((a, b) => a - b)[20];
                    };
                    const [before, now] = ways.map(({ first, whole }) => ({
                        first: middle(first),
                        whole: middle(whole),
                    }));
                    const ms = (times) => `${times.first.toFixed(0)} ms to the first word, ${times.whole.toFixed(0)} ms in all`;
                    t.diagnostic(`in memory: ${ms(before)}; kept: ${ms(now)}`);
                    // The target is 20 ms. A busy machine may take more, not anything.
                    strict_1.default.ok(now.whole - before.whole < 150);
                }
                finally {
                    await memory.close();
                    await store.close();
                }
            });
        }
        finally {
            await Promise.all([pages.end(), working.end(), admin.end()]);
            await world.close();
        }
    });
});
