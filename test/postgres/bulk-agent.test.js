"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-853 (estimate 300 s)
// BULK-1: the AI changes many records with one plan: the kept runs of the AI,
// the real gateway and the real database. The model is scripted.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const assistant_endpoint_js_1 = require("../../apps/api/src/assistant-endpoint.js");
const assistant_runs_js_1 = require("../../apps/api/src/assistant-runs.js");
const bulk_worker_js_1 = require("../../apps/api/src/bulk-worker.js");
const board_js_1 = require("../../packages/canonical-model/src/board.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const bulk_jobs_js_1 = require("../../packages/postgres-provider/src/bulk-jobs.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const bulk_fixture_js_1 = require("../helpers/bulk-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const barrel_orders_js_1 = require("../helpers/barrel-orders.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const COOKIE = 'northstar-demo-actor=manager';
const PRICE = (0, arrange_js_1.f)('item_price_cad');
/** A supplier's bill of the company's own making, booked when it is issued. */
const BILL = 'custom_office_bill';
/** The books of the company are open, so that a bill can be issued. */
async function openBooks(databaseUrl, scope) {
    const pool = new pg_1.default.Pool({ connectionString: databaseUrl, max: 1 });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [...scope]);
        await client.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
        await client.query('SELECT north_star_internal.ledger_set_books_start($1,$2)', [agent_world_js_1.COMPANY, (0, monthly_books_world_js_1.firstOf)(-8)]);
        for (const [code, kind, label] of monthly_books_world_js_1.ACCOUNTS)
            await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)(), code, `northstar.ledger:role.${kind}`, label]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
        await pool.end();
    }
}
(0, node_test_1.default)('the AI changes many records at once', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('bulk-agent', async (worlds) => {
        const world = await worlds.fresh('bulk', (0, bulk_fixture_js_1.bulkRelease)([...barrel_orders_js_1.barrelOrders, (0, monthly_books_designs_js_1.supplierTypes)()]));
        const { runtime } = world;
        await openBooks(world.databaseUrl, [
            runtime.identity.tenantId,
            runtime.identity.environmentId,
        ]);
        const bulkJobs = runtime.bulkJobs;
        const working = (0, composed_application_runtime_js_1.rolePool)(world.databaseUrl, 'north_star_workflow_worker', 8);
        const troubles = [];
        const onTrouble = (error) => void troubles.push(error);
        /** What the model asks for next, from the results of its tools so far. */
        let think = () => '';
        let asked = 0;
        const model = {
            modelId: 'made-up',
            next({ conversation }) {
                asked += 1;
                const last = conversation.findLastIndex(({ role }) => role === 'user');
                const said = think(conversation
                    .slice(last)
                    .flatMap((entry) => entry.role === 'tool'
                    ? entry.results.map(({ content }) => JSON.parse(content))
                    : []));
                return Promise.resolve({
                    text: typeof said === 'string' ? said : '',
                    toolCalls: typeof said === 'string'
                        ? []
                        : [
                            {
                                id: (0, node_crypto_1.randomUUID)(),
                                name: 'erp_plan',
                                input: { intents: said },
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
            const pool = new pg_1.default.Pool({
                connectionString: world.databaseUrl,
                max: 1,
            });
            try {
                const { rows } = await pool.query(`SELECT count(DISTINCT l.entry_id)::int AS entries,sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::int AS cents
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 AND a.kind_role_id='northstar.ledger:role.payable'`, [agent_world_js_1.COMPANY]);
                return rows[0];
            }
            finally {
                await pool.end();
            }
        };
        const immediateEdits = (0, immediate_edits_js_1.firstPartyImmediateEdits)();
        const runs = (0, assistant_runs_js_1.createAssistantRuns)({
            runtime,
            workerPool: working,
            cookies: [COOKIE],
            immediateEdits,
            businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
            model: () => Promise.resolve(model),
            pollMilliseconds: 50,
            onTrouble,
        });
        const endpoint = (0, assistant_endpoint_js_1.createAssistantEndpoint)({
            runtime,
            immediateEdits,
            businessCalendar: agent_world_js_1.BUSINESS_CALENDAR,
            model: () => Promise.resolve(model),
            company: () => Promise.resolve({ companyId: agent_world_js_1.COMPANY, label: 'Foothills Supply' }),
            runs,
        });
        const server = (0, node_http_1.createServer)((request, response) => {
            endpoint
                .handle(request, response, new URL(request.url, 'http://local'))
                .catch((error) => {
                onTrouble(error);
                response.end();
            });
        });
        await new Promise((done) => server.listen(0, '127.0.0.1', done));
        const url = `http://127.0.0.1:${String(server.address().port)}`;
        const post = (action, body) => fetch(`${url}/?assistant=${action}`, {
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
        const say = async (next, yes = null) => {
            think = next;
            asked = 0;
            const response = await post('ask', { text: 'go', startId: (0, node_crypto_1.randomUUID)() });
            strict_1.default.equal(response.status, 200);
            const cards = [];
            let answer = '';
            let id = '';
            let rest = '';
            for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
                rest += chunk;
                const lines = rest.split('\n');
                rest = lines.pop();
                for (const line of lines) {
                    const event = JSON.parse(line);
                    if (event.type === 'conversation')
                        id = String(event.id);
                    if (event.type === 'answer')
                        answer = String(event.text);
                    if (event.type === 'plan') {
                        cards.push(event);
                        strict_1.default.notEqual(yes, null, 'nobody was to be asked');
                        const decided = await post('decide', {
                            conversation: id,
                            planId: event.planId,
                            digest: event.digest,
                            approve: yes,
                        });
                        strict_1.default.ok(decided.ok, String(decided.status));
                    }
                }
            }
            return { answer, cards, asked };
        };
        const once = (...intents) => (results) => results.length === 0 ? intents : JSON.stringify(results.at(-1));
        const bulkOf = (answer) => {
            const said = JSON.parse(answer);
            return said.verification?.bulk ?? said.bulk ?? said;
        };
        const parts = async (prefix, count) => {
            for (let from = 0; from < count; from += 4)
                await Promise.all(Array.from({ length: Math.min(4, count - from) }, (_, at) => world.invoke('item_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [(0, arrange_js_1.f)('item_name')]: `${prefix} ${String(from + at)}`,
                        [(0, arrange_js_1.f)('item_sku')]: `${prefix}-${String(from + at)}`,
                        [(0, arrange_js_1.f)('item_base_unit')]: 'EA',
                        [PRICE]: '100',
                    },
                    relations: {},
                })));
        };
        /** Parts belong to every company, so their list names none. */
        const items = async () => {
            const rows = [];
            let cursor = null;
            do {
                const page = await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: (0, arrange_js_1.q)('item_list'),
                    arguments: {
                        includeArchived: false,
                        list: {
                            cursor,
                            matchMode: 'substring',
                            pageSize: 100,
                            relationLabels: [],
                            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                            search: '',
                            sort: [],
                        },
                    },
                }));
                rows.push(...page.records);
                cursor = page.listCoverage?.nextCursor ?? null;
            } while (cursor);
            return rows;
        };
        const prices = async (prefix) => (await items())
            .filter(({ values }) => String(values[(0, arrange_js_1.f)('item_sku')]).startsWith(`${prefix}-`))
            // As it is, however many places the field keeps.
            .map(({ values }) => String(Number(values[PRICE])))
            .sort();
        const raise = (prefix, by = '1.05') => ({
            operationId: (0, arrange_js_1.op)('item_update'),
            selection: { queryId: (0, arrange_js_1.q)('item_list'), search: `${prefix}-` },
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
        const limits = runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => Promise.resolve(runtime.agentRuns.limitsOf(view, agent_world_js_1.COMPANY)));
        try {
            await t.test('at once, and as many calls for 3 as for 60', async (step) => {
                await parts('FEW', 3);
                await parts('LOT', 60);
                const few = await say(once(raise('FEW')));
                const lot = await say(once(raise('LOT')));
                strict_1.default.deepEqual([few.asked, lot.asked], [2, 2], few.answer);
                strict_1.default.deepEqual(few.cards, []);
                const bulk = bulkOf(lot.answer);
                strict_1.default.deepEqual([bulk.state, bulk.done, bulk.failed], ['done', 60, 0], lot.answer);
                strict_1.default.deepEqual(await prices('LOT'), Array(60).fill('105'));
                strict_1.default.deepEqual(await prices('FEW'), Array(3).fill('105'));
                await step.test('one word puts it back', async () => {
                    const back = await say(once({ job: bulk.job, turn: 'undo' }));
                    strict_1.default.equal(bulkOf(back.answer).done, 60, back.answer);
                    strict_1.default.deepEqual(await prices('LOT'), Array(60).fill('100'));
                });
            });
            await t.test('a limit of the company asks, with number and examples', async () => {
                await parts('ZASK', 8);
                const them = await limits;
                const limitId = await them.add({
                    limitId: (0, node_crypto_1.randomUUID)(),
                    kinds: ['bulk'],
                    recordTypeIds: 'all',
                    how: 'ask',
                    when: 'always',
                    above: null,
                });
                try {
                    const no = await say(once(raise('ZASK')), false);
                    strict_1.default.equal(no.cards.length, 1, no.answer);
                    const card = JSON.stringify(no.cards[0]);
                    strict_1.default.match(card, /8 of 8/u);
                    strict_1.default.match(card, /ZASK-\d|ZASK \d/u);
                    strict_1.default.match(card, /105/u);
                    strict_1.default.deepEqual(await prices('ZASK'), Array(8).fill('100'));
                    const yes = await say(once(raise('ZASK')), true);
                    strict_1.default.equal(bulkOf(yes.answer).done, 8, yes.answer);
                    strict_1.default.deepEqual(await prices('ZASK'), Array(8).fill('105'));
                    // One record is not many: this limit does not ask.
                    const one = await say(once({
                        operationId: (0, arrange_js_1.op)('item_update'),
                        target: (await items()).find(({ values }) => values[(0, arrange_js_1.f)('item_sku')] === 'ZASK-0').recordId,
                        patch: { item_price_cad: '1' },
                    }));
                    strict_1.default.deepEqual(one.cards, [], one.answer);
                }
                finally {
                    await them.lift(limitId);
                }
            });
            await t.test('a status with money: one by one, a bad one by itself', async () => {
                const { cascade } = (0, arrange_js_1.ids)();
                for (const pieces of ['1', '2', '3', '4'])
                    await (0, barrel_orders_js_1.barrelOrder)(world, cascade, [{ pieces, price: '10' }]);
                const release = await say(once({
                    operationId: (0, arrange_js_1.op)(barrel_orders_js_1.PLACE),
                    selection: {
                        queryId: (0, arrange_js_1.q)(`${barrel_orders_js_1.ORDER_TYPE}_list`),
                        filters: [
                            {
                                fieldId: (0, board_js_1.derivedStateFieldId)(`${agent_world_js_1.NS}:machine.${barrel_orders_js_1.ORDER_TYPE}`),
                                value: `${agent_world_js_1.NS}:state.${barrel_orders_js_1.ORDER_TYPE}_draft`,
                            },
                        ],
                    },
                }));
                const bulk = bulkOf(release.answer);
                strict_1.default.deepEqual([bulk.state, bulk.done, bulk.failed], ['done', 4, 0], release.answer);
                // Bills: each is issued and booked by itself, by its own review.
                const drafts = [];
                for (const price of ['100', '200', null]) {
                    const { recordId } = await world.create(BILL, {
                        name: `Bill of ${price ?? 'nothing'}`,
                        currency: 'CAD',
                        document_date: new Date(Date.now() - 86_400_000)
                            .toISOString()
                            .slice(0, 10),
                    }, { supplier: cascade });
                    // One of them has no line, so there is nothing to book.
                    if (price)
                        await world.create(`${BILL}_lines`, { line_number: '1', item: 'Board', amount: price }, { parent: recordId });
                    drafts.push(recordId);
                }
                const issue = await say(once({
                    operationId: (0, arrange_js_1.op)(`${BILL}_action_issue`),
                    selection: {
                        queryId: (0, arrange_js_1.q)(`${BILL}_list`),
                        recordIds: drafts,
                    },
                }));
                const issued = bulkOf(issue.answer);
                strict_1.default.deepEqual([issued.state, issued.done, issued.failed], ['done', 2, 1], issue.answer);
                strict_1.default.ok(issued.reasons[0].why.length > 10, issue.answer);
                // The same words again: what was issued is not issued once more.
                const again = await say(once({
                    operationId: (0, arrange_js_1.op)(`${BILL}_action_issue`),
                    selection: {
                        queryId: (0, arrange_js_1.q)(`${BILL}_list`),
                        recordIds: drafts,
                    },
                }));
                const second = bulkOf(again.answer);
                // The engine of the bills says no to each of them by itself.
                strict_1.default.deepEqual([second.state, second.done, second.failed], ['done', 0, 3], again.answer);
                // Two bills, two entries, 300.00 owed: once each, not twice.
                strict_1.default.deepEqual(await owed(), { entries: 2, cents: 30_000 });
            });
            await t.test('what moves stock or binds is left when a line changed since', async () => {
                const { calgary, cascade, notebook } = (0, arrange_js_1.ids)();
                const as = (work) => runtime.entry.run({ headers: { cookie: COOKIE } }, work);
                /** The job is looked at, one record gets another line, then the yes. */
                const job = async (local, type, records, change) => {
                    const preview = await as((view) => bulkJobs.prepare(view, agent_world_js_1.COMPANY, {
                        operationId: (0, arrange_js_1.op)(local),
                        queryId: (0, arrange_js_1.q)(`${type}_list`),
                        list: {
                            [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        },
                        recordIds: records,
                        change: {},
                    }));
                    const { jobId } = preview.job;
                    await change();
                    await as((view) => bulkJobs.begin(view, agent_world_js_1.COMPANY, jobId, (0, node_crypto_1.randomUUID)()));
                    const now = await as((view) => bulkJobs.advance(view, agent_world_js_1.COMPANY, jobId, 60_000));
                    const [left] = await as((view) => bulkJobs.records(view, agent_world_js_1.COMPANY, jobId, ['skipped', 'failed']));
                    strict_1.default.deepEqual([now.state, now.done, now.skipped, left?.recordId, left?.why], ['done', 1, 1, records[1], bulk_jobs_js_1.BULK_SAYS.changed], local);
                };
                const orders = [];
                for (const pieces of ['1', '2'])
                    orders.push(await (0, barrel_orders_js_1.barrelOrder)(world, cascade, [{ pieces, price: '10' }]));
                await job(barrel_orders_js_1.PLACE, barrel_orders_js_1.ORDER_TYPE, orders, () => (0, barrel_orders_js_1.barrelLine)(world, orders[1], '2', '400', '10'));
                // A step that says itself what amount it is about.
                const claims = [];
                const part = (claim, number, amount) => world.create(`${bulk_fixture_js_1.CLAIM}_lines`, { line_number: number, amount }, { parent: claim });
                for (const amount of ['10', '20']) {
                    const { recordId } = await world.create(bulk_fixture_js_1.CLAIM, {
                        name: `Changed ${amount}`,
                    });
                    await part(recordId, '1', amount);
                    claims.push(recordId);
                }
                await job(`${bulk_fixture_js_1.CLAIM}_action_agree`, bulk_fixture_js_1.CLAIM, claims, () => part(claims[1], '2', '400'));
                await (0, arrange_js_1.openingStock)(world, notebook, calgary, '10');
                // A stock document: what is on hand is what was read.
                const line = (document, number, quantity) => world.create('inventory_transaction_line', {
                    from_location_id: null,
                    to_location_id: calgary,
                    item_id: notebook,
                    line_number: number,
                    quantity,
                    unit_id: 'EA',
                }, { transaction: document });
                const slips = [];
                for (const at of ['1', '2']) {
                    const now = new Date().toISOString();
                    const recordId = (0, node_crypto_1.randomUUID)();
                    await world.create('inventory_transaction', {
                        actor_id: 'bulk',
                        recorded_at: now,
                        source_id: recordId,
                        source_type: 'inventoryTransaction',
                        state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
                        effective_at: now,
                        reason_code: 'COUNT',
                        reason_narrative: `Found ${at}`,
                        type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
                    }, {}, recordId);
                    await line(recordId, '1', '3');
                    slips.push(recordId);
                }
                const before = Number(await (0, arrange_js_1.onHand)(world, notebook, calgary));
                await job('inventory_transaction_post', 'inventory_transaction', slips, () => line(slips[1], '2', '400'));
                strict_1.default.equal(Number(await (0, arrange_js_1.onHand)(world, notebook, calgary)), before + 3);
            });
            await t.test('a job that was begun is never told as failed', async () => {
                await parts('RUNS', 3);
                // The wait for it breaks: it is under way all the same.
                const { advance, begin } = bulk_jobs_js_1.BulkJobs.prototype;
                bulkJobs.advance = () => Promise.reject(new Error('broken'));
                const said = await say(once(raise('RUNS'))).finally(() => {
                    Reflect.deleteProperty(bulkJobs, 'advance');
                });
                strict_1.default.doesNotMatch(said.answer, /"outcome":"failed"|broken/u);
                const bulk = bulkOf(said.answer);
                strict_1.default.deepEqual([bulk.state, bulk.done], ['running', 0], said.answer);
                await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => advance.call(bulkJobs, view, agent_world_js_1.COMPANY, String(bulk.job), 60_000));
                strict_1.default.deepEqual(await prices('RUNS'), Array(3).fill('105'));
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
                strict_1.default.equal(begun, 1);
                strict_1.default.match(told.answer, /"outcome":"succeeded"/u);
                strict_1.default.doesNotMatch(told.answer, /"outcome":"failed"/u);
                const jobs = await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => bulkJobs.mine(view, agent_world_js_1.COMPANY));
                const lost = jobs.find(({ state }) => state === 'running');
                await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => advance.call(bulkJobs, view, agent_world_js_1.COMPANY, lost.jobId, 60_000));
                // Once, not twice.
                strict_1.default.deepEqual(await prices('LOST'), Array(3).fill('105'));
                strict_1.default.deepEqual(troubles.splice(seen).map(String), ['Error: gone']);
            });
            await t.test('the AI goes on with the rest, and never chooses again', async () => {
                await parts('REST', 130);
                const preview = await runtime.entry.run({ headers: { cookie: COOKIE } }, async (view) => {
                    const { job } = await bulkJobs.prepare(view, agent_world_js_1.COMPANY, {
                        operationId: (0, arrange_js_1.op)('item_update'),
                        queryId: (0, arrange_js_1.q)('item_list'),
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
                    await bulkJobs.begin(view, agent_world_js_1.COMPANY, job.jobId, (0, node_crypto_1.randomUUID)());
                    return bulkJobs.advance(view, agent_world_js_1.COMPANY, job.jobId, 0);
                });
                strict_1.default.ok(preview.done > 0 && preview.done < 130);
                const stop = await say(once({ job: preview.jobId, turn: 'stop' }));
                const { ways } = bulkOf(stop.answer);
                strict_1.default.match(String(ways), /"turn": "rest"/u);
                strict_1.default.match(String(ways), /"turn": "undo"/u);
                strict_1.default.match(String(ways), /Never select its records again/u);
                const rest = await say(once({ job: preview.jobId, turn: 'rest' }));
                strict_1.default.equal(bulkOf(rest.answer).done, 130 - preview.done, rest.answer);
                strict_1.default.deepEqual(await prices('REST'), Array(130).fill('105'));
            });
            await t.test('an amount is that of all records together', async () => {
                const them = await limits;
                /** Claims of 900 each: none of them is above the limit. */
                const claims = async (name) => {
                    for (const at of ['1', '2', '3']) {
                        const { recordId } = await world.create(bulk_fixture_js_1.CLAIM, {
                            name: `${name} ${at}`,
                        });
                        await world.create(`${bulk_fixture_js_1.CLAIM}_lines`, { line_number: '1', amount: '900' }, { parent: recordId });
                    }
                };
                const agree = (name) => ({
                    operationId: (0, arrange_js_1.op)(`${bulk_fixture_js_1.CLAIM}_action_agree`),
                    selection: { queryId: (0, arrange_js_1.q)(`${bulk_fixture_js_1.CLAIM}_list`), search: `${name} ` },
                });
                const limited = async (more, work) => {
                    const limitId = await them.add({
                        limitId: (0, node_crypto_1.randomUUID)(),
                        kinds: 'all',
                        recordTypeIds: [`${agent_world_js_1.NS}:entity.${bulk_fixture_js_1.CLAIM}`],
                        how: 'ask',
                        when: 'always',
                        above: null,
                        ...more,
                    });
                    await work().finally(() => them.lift(limitId));
                };
                await claims('Above');
                await limited({ above: { currency: 'CAD', amount: 200000n } }, async () => {
                    const no = await say(once(agree('Above')), false);
                    strict_1.default.equal(no.cards.length, 1, no.answer);
                    strict_1.default.match(JSON.stringify(no.cards[0]), /CAD 2700/u);
                });
                await limited({ above: { currency: 'CAD', amount: 300000n } }, async () => {
                    const done = await say(once(agree('Above')));
                    strict_1.default.equal(bulkOf(done.answer).done, 3, done.answer);
                });
                // A limit on a type holds for its lines too.
                await limited({ how: 'never' }, async () => {
                    const no = await say(once({
                        operationId: (0, arrange_js_1.op)(`${bulk_fixture_js_1.CLAIM}_lines_update`),
                        selection: { queryId: (0, arrange_js_1.q)(`${bulk_fixture_js_1.CLAIM}_lines_list`) },
                        change: { amount: { set: '1' } },
                    }));
                    strict_1.default.match(no.answer, /does not let the AI do this/u);
                });
            });
            await t.test('more than twelve steps in one plan', async () => {
                const many = await say(once(...Array.from({ length: 15 }, (_, index) => ({
                    operationId: (0, arrange_js_1.op)('item_create'),
                    values: {
                        item_name: `Step ${String(index)}`,
                        item_sku: `STEP-${String(index)}`,
                        item_base_unit: 'EA',
                        item_price_cad: '1',
                    },
                }))));
                strict_1.default.equal((await prices('STEP')).length, 15, many.answer);
            });
            await t.test('a job goes on when nobody waits for it', async () => {
                await parts('BG', 30);
                const { job } = await runtime.entry.run({ headers: { cookie: COOKIE } }, async (view) => {
                    const preview = await bulkJobs.prepare(view, agent_world_js_1.COMPANY, {
                        operationId: (0, arrange_js_1.op)('item_update'),
                        queryId: (0, arrange_js_1.q)('item_list'),
                        list: {
                            list: { search: 'BG-' },
                        },
                        change: { [PRICE]: { set: '7' } },
                    });
                    await bulkJobs.begin(view, agent_world_js_1.COMPANY, preview.job.jobId, (0, node_crypto_1.randomUUID)());
                    return preview;
                });
                const worker = (0, bulk_worker_js_1.startBulkWorker)({
                    runtime,
                    workerPool: working,
                    cookies: [COOKIE],
                    pollMilliseconds: 50,
                    onTrouble,
                });
                try {
                    for (let tries = 0;; tries += 1) {
                        const now = await runtime.entry.run({ headers: { cookie: COOKIE } }, (view) => bulkJobs.look(view, agent_world_js_1.COMPANY, job.jobId));
                        if (now.state === 'done')
                            break;
                        strict_1.default.ok(tries < 300, JSON.stringify([now, troubles.map(String)]));
                        await new Promise((done) => setTimeout(done, 100));
                    }
                }
                finally {
                    await worker.close();
                }
                strict_1.default.deepEqual(await prices('BG'), Array(30).fill('7'));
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
                                    queryId: (0, arrange_js_1.q)('item_list'),
                                    conditions: [{ fieldId: 'colour', is: 'filled' }],
                                },
                            },
                        ],
                        /that the list shows/u,
                    ],
                    [[{ job: (0, node_crypto_1.randomUUID)(), turn: 'stop' }], /not there, or not yours/u],
                ])
                    strict_1.default.match((await say(once(...intents))).answer, words);
            });
            strict_1.default.deepEqual(troubles.map(String), []);
        }
        finally {
            endpoint.close();
            await runs.close();
            server.closeAllConnections();
            await new Promise((done) => server.close(done));
            await working.end();
            await world.close();
        }
    });
});
