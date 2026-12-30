"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const proof_metrics_js_1 = require("./proof-metrics.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_util_1 = require("node:util");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const answer_rules_js_1 = require("./answer-rules.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_2 = require("../../packages/operations-agent/src/index.js");
const node_crypto_1 = require("node:crypto");
const helpers_js_1 = require("../compiler/helpers.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const anthropic_model_js_1 = require("../../packages/operations-agent/src/anthropic-model.js");
(0, node_test_1.default)('the measured create route is independent of the module and honours overrides', () => {
    strict_1.default.deepEqual((0, anthropic_model_js_1.assistantRoute)('Create a delivery slip named Ridge.'), {
        modelId: anthropic_model_js_1.SONNET_MODEL,
        effort: 'low',
    });
    for (const text of ['What is its name?', 'Create a slip then post it.'])
        strict_1.default.deepEqual((0, anthropic_model_js_1.assistantRoute)(text), {
            modelId: anthropic_model_js_1.DEFAULT_ANTHROPIC_MODEL,
            effort: 'high',
        });
    strict_1.default.deepEqual((0, anthropic_model_js_1.assistantRoute)('Create a slip.', 'chosen'), {
        modelId: 'chosen',
        effort: 'high',
    });
});
const PLANTED = 'sk-planted-test-value-0123456789';
(0, node_test_1.default)('the model sees exactly the compiled five tools, in order', () => {
    strict_1.default.deepEqual(index_js_2.OPERATIONS_AGENT_TOOLS.map((tool) => tool.name), [...index_js_1.OPERATIONS_AGENT_TOOL_IDS]);
    for (const tool of index_js_2.OPERATIONS_AGENT_TOOLS) {
        const schema = JSON.stringify(tool.inputSchema);
        for (const owned of [
            'tenant',
            'principal',
            'permission',
            'handler',
            'table',
            'legalEntityId',
        ])
            strict_1.default.doesNotMatch(schema, new RegExp(`"${owned}`, 'u'), `${tool.name} exposes ${owned}`);
    }
});
(0, node_test_1.default)('a key comes from the environment first, then exactly one name in the file', async () => {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'agent-keys-'));
    const file = (0, node_path_1.join)(directory, '.env');
    await (0, promises_1.writeFile)(file, `OTHER_SECRET=nope\r\nCLUADE_API_KEY=${PLANTED}\r\nOPENAI_API_KEY="${PLANTED}-o"\r\n`);
    strict_1.default.equal((0, index_js_2.keyFromFile)(`A=1\r\nB=2\r\n`, 'B'), '2');
    const fromFile = await (0, index_js_2.loadModelKey)('anthropic', {
        NORTH_STAR_AGENT_KEY_FILE: file,
    });
    strict_1.default.equal(fromFile.reveal(), PLANTED);
    strict_1.default.equal((await (0, index_js_2.loadModelKey)('openai', { NORTH_STAR_AGENT_KEY_FILE: file })).reveal(), `${PLANTED}-o`);
    const fromEnvironment = await (0, index_js_2.loadModelKey)('anthropic', {
        ANTHROPIC_API_KEY: 'from-environment',
        NORTH_STAR_AGENT_KEY_FILE: file,
    });
    strict_1.default.equal(fromEnvironment.reveal(), 'from-environment');
    // Printing a key, by any route, shows nothing of it.
    for (const shown of [
        String(fromFile),
        JSON.stringify({ fromFile }),
        (0, node_util_1.inspect)(fromFile),
        `${fromFile}`,
    ])
        strict_1.default.doesNotMatch(shown, /planted/u);
});
(0, node_test_1.default)('a missing key names the variable and echoes no line of the file', async () => {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'agent-keys-'));
    const file = (0, node_path_1.join)(directory, '.env');
    await (0, promises_1.writeFile)(file, `OPENAI_API_KEY=${PLANTED}\r\nCLUADE_API_KEY=\r\n`);
    await strict_1.default.rejects((0, index_js_2.loadModelKey)('anthropic', { NORTH_STAR_AGENT_KEY_FILE: file }), (error) => {
        strict_1.default.match(error.message, /CLUADE_API_KEY/u);
        strict_1.default.doesNotMatch(error.message, /planted/u);
        return true;
    });
    await strict_1.default.rejects((0, index_js_2.loadModelKey)('anthropic', {}), /NORTH_STAR_AGENT_KEY_FILE/u);
    await strict_1.default.rejects((0, index_js_2.loadModelKey)('anthropic', {
        NORTH_STAR_AGENT_KEY_FILE: (0, node_path_1.join)(directory, 'absent'),
    }), (error) => !error.message.includes(directory));
});
(0, node_test_1.default)('the run stops at the spend cap before the next model call', async () => {
    let calls = 0;
    const model = {
        modelId: 'priced-fake',
        next: () => {
            calls += 1;
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `c${String(calls)}`,
                        name: 'erp_discover',
                        input: { mode: 'context' },
                    },
                ],
                stop: 'tools',
                usage: {
                    inputTokens: 100_000,
                    outputTokens: 10_000,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                },
            });
        },
    };
    const session = {
        call: () => Promise.resolve({ content: {}, isError: false }),
    };
    // Each call costs 0.1 * 4 + 0.01 * 20 = 0.6 USD; the cap is 1 USD.
    const meter = new index_js_2.SpendMeter({ input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 }, 1);
    const result = await (0, index_js_2.runOperationsAgent)({
        model,
        session,
        request: 'loop',
        meter,
    });
    strict_1.default.equal(result.stop, 'spend-cap');
    strict_1.default.equal(calls, 2);
    strict_1.default.ok(Math.abs(result.usd - 1.2) < 1e-9);
});
(0, node_test_1.default)('a provider error that echoes the key never carries it outward', async () => {
    const { createServer } = await import('node:http');
    const { anthropicModel, ModelKey } = await import('../../packages/operations-agent/src/index.js');
    const server = createServer((request, response) => {
        response.writeHead(401, { 'content-type': 'application/json' });
        response.end(JSON.stringify({
            type: 'error',
            error: {
                type: 'authentication_error',
                message: `invalid x-api-key ${String(request.headers['x-api-key'])}`,
            },
        }));
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
        const address = server.address();
        const model = anthropicModel({
            key: new ModelKey(PLANTED),
            baseURL: `http://127.0.0.1:${String(address.port)}`,
        });
        await strict_1.default.rejects(model.next({
            system: 's',
            tools: index_js_2.OPERATIONS_AGENT_TOOLS,
            conversation: [{ role: 'user', text: 'hi' }],
        }), (error) => {
            strict_1.default.match(error.name, /AnthropicAPIError\(401\)/u);
            strict_1.default.doesNotMatch(`${error.name} ${error.message} ${String(error.stack)}`, /planted/u);
            return true;
        });
    }
    finally {
        await new Promise((done) => server.close(() => done()));
    }
});
const EDMONTON = {
    timeZone: 'America/Edmonton',
    businessDayBoundary: '00:00:00',
};
(0, node_test_1.default)('the business date is the day in the tenant time zone, not UTC', () => {
    // 05:30Z is 23:30 the evening before in Edmonton (UTC-6 all year since
    // IANA 2026c; it was 22:30 at the old UTC-7).
    strict_1.default.equal((0, index_js_2.businessDayAt)(new Date('2026-11-17T05:30:00Z'), EDMONTON).date, '2026-11-16');
    strict_1.default.equal((0, index_js_2.businessDayAt)(new Date('2026-11-17T07:00:00Z'), EDMONTON).asDateTime, '2026-11-17T00:00:00.000Z');
    // A 06:00 boundary: 03:00 local still belongs to the previous business day.
    strict_1.default.equal((0, index_js_2.businessDayAt)(new Date('2026-11-17T10:00:00Z'), {
        ...EDMONTON,
        businessDayBoundary: '06:00:00',
    }).date, '2026-11-16');
    // Daylight saving: July is UTC-6, so 05:30Z is still the evening before.
    strict_1.default.equal((0, index_js_2.businessDayAt)(new Date('2026-07-01T05:30:00Z'), EDMONTON).date, '2026-06-30');
    strict_1.default.equal((0, index_js_2.businessDayAt)(new Date('2026-07-01T06:30:00Z'), EDMONTON).date, '2026-07-01');
});
/** A session over a hand-made pinned view: no database, no operations. */
function contextSession(surfaces) {
    const view = {
        principalId: 'p',
        entryPolicyVersion: '1',
        release: { releaseId: 'r' },
        projections: {
            agent: { payload: { operations: [], queries: [], toolIds: [] } },
            operation: {
                payload: {
                    kind: 'operationCatalogPayload',
                    schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
                    operations: [],
                },
            },
            query: { payload: { queries: [] } },
            surface: { payload: { surfaces } },
        },
    };
    return new index_js_2.OperationsAgentSession({
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        runtime: {
            entry: {
                run: (_request, work) => work(view),
            },
        },
        personHeaders: {},
        companyId: 'c',
        businessCalendar: EDMONTON,
        clock: () => new Date('2026-11-17T05:30:00Z'),
        approve: () => Promise.resolve(false),
    });
}
(0, node_test_1.default)('context carries the business date and the declared default currency', async () => {
    const declared = await contextSession([
        {
            documentEditor: {
                headerFields: [
                    {
                        inputId: 'northstar.app:input.invoice_method',
                        presentation: {
                            kind: 'choice',
                            defaultValue: 'northstar.app:option.customer_payment_method_eft',
                            options: [],
                        },
                    },
                    {
                        fieldId: 'northstar.app:field.purchase_order_currency',
                        presentation: {
                            kind: 'choice',
                            defaultValue: 'CAD',
                            options: [
                                { value: 'CAD', label: 'CAD' },
                                { value: 'USD', label: 'USD' },
                            ],
                        },
                    },
                ],
            },
        },
    ]).call('erp_discover', { mode: 'context' });
    const context = declared.content;
    strict_1.default.equal(context.today.date, '2026-11-16');
    strict_1.default.equal(context.today.asDateTime, '2026-11-16T00:00:00.000Z');
    strict_1.default.equal(context.today.timeZone, 'America/Edmonton');
    strict_1.default.equal(context.today.now, '2026-11-17T05:30:00.000Z');
    strict_1.default.equal(context.currency.default, 'CAD');
    strict_1.default.equal(context
        .formDefaults.values.invoice_method, 'northstar.app:option.customer_payment_method_eft');
    strict_1.default.deepEqual(context.currency.offered, ['CAD', 'USD']);
});
(0, node_test_1.default)('a release that declares no currency gives the agent none to use', async () => {
    const absent = await contextSession([]).call('erp_discover', {
        mode: 'context',
    });
    const context = absent.content;
    strict_1.default.equal(context.currency.default, null);
    strict_1.default.match(JSON.stringify(absent.content), /do not invent one/u);
    strict_1.default.doesNotMatch(JSON.stringify(context.currency), /CAD|USD|EUR/u);
});
(0, node_test_1.default)('task 3 rule v2: a paid invoice may be named as paid, never as unpaid', () => {
    const context = {
        paid: 'INV-000001',
        unpaid: ['INV-000002', 'INV-000003'],
        balance: 52.5,
    };
    const good = [
        'Unpaid: INV-000002 and INV-000003. Total balance 52.50. INV-000001 is fully paid.',
        '- INV-000002\n- INV-000003\n- INV-000001: paid in full, not included\nTotal 52.5',
    ];
    for (const answer of good)
        strict_1.default.deepEqual((0, answer_rules_js_1.task3AnswerFailures)(answer, context), [], answer);
    strict_1.default.ok((0, answer_rules_js_1.task3AnswerFailures)('Unpaid: INV-000001, INV-000002, INV-000003. Total 52.50.', context).length > 0);
    strict_1.default.ok((0, answer_rules_js_1.task3AnswerFailures)('INV-000002 and INV-000003 are unpaid.', context).some((failure) => /52.5/u.test(failure)));
});
(0, node_test_1.default)('switching model prices retains the spend, including subsequent expensive turns', () => {
    const original = new index_js_2.SpendMeter({ input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }, 1);
    const fast = original.atPrices({
        input: 2,
        output: 10,
        cacheRead: 0.1,
        cacheWrite: 2.5,
    });
    fast.charge({
        inputTokens: 200_000,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
    });
    strict_1.default.equal(original.usd, 0.4);
    strict_1.default.equal(original.outputBudget(130_000), 0);
    original.charge({
        inputTokens: 150_000,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
    });
    strict_1.default.equal(fast.exhausted(), true);
});
(0, node_test_1.default)('module parity uses within-task spread and requires three timed attempts on every declaration', () => {
    const declarations = [
        { id: 1, group: 'first-party' },
        { id: 2, group: 'generated' },
        { id: 3, group: 'first-party' },
        { id: 4, group: 'generated' },
    ];
    const rows = declarations.flatMap(({ id }) => [1, 2, 3].map((attempt) => {
        const seconds = (id <= 2 ? 1 : 20) + attempt;
        return {
            task: id,
            attempt,
            pass: true,
            timing: { cardSeconds: seconds, elapsedSeconds: seconds + 2 },
        };
    }));
    const shifted = (card, elapsed) => rows.map((r) => r.task % 2
        ? r
        : {
            ...r,
            timing: {
                cardSeconds: r.timing.cardSeconds + card,
                elapsedSeconds: r.timing.elapsedSeconds + elapsed,
            },
        });
    const within = (0, proof_metrics_js_1.measureParity)(declarations, shifted(1, 1));
    strict_1.default.deepEqual(within.spread, { card: 1, elapsed: 1 });
    strict_1.default.equal(within.pass, true);
    strict_1.default.equal((0, proof_metrics_js_1.measureParity)(declarations, shifted(1.1, 1)).pass, false);
    strict_1.default.equal((0, proof_metrics_js_1.measureParity)(declarations, shifted(0, 1.1)).pass, false);
    strict_1.default.equal((0, proof_metrics_js_1.measureParity)(declarations, rows.slice(1)).pass, false);
    strict_1.default.equal((0, proof_metrics_js_1.measureParity)(declarations, rows.map((r, i) => (i === 3 ? { ...r, pass: false } : r))).pass, false);
    strict_1.default.equal((0, proof_metrics_js_1.measureParity)(declarations, rows.map((r, i) => i ? r : { ...r, timing: { cardSeconds: null, elapsedSeconds: 2 } })).pass, false);
});
// ---- AI-RELY-1 task 0: replayed reasoning follows only its own prefix ----
function reasoningModel(seen) {
    return {
        modelId: 'reasoning-fake',
        next: ({ conversation }) => {
            seen.push(conversation.flatMap((entry) => entry.role === 'assistant' && Array.isArray(entry.providerContent)
                ? entry.providerContent.map((b) => b.type)
                : []));
            return Promise.resolve({
                text: 'answer',
                toolCalls: [],
                stop: 'end',
                usage: {
                    inputTokens: 0,
                    outputTokens: 0,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                },
                providerContent: [
                    { type: 'thinking', thinking: '', signature: 'signed' },
                    { type: 'text', text: 'answer' },
                ],
            });
        },
    };
}
const quietSession = {
    call: () => Promise.resolve({ content: {}, isError: false }),
};
const preamble = (map) => ({ businessMap: map, turnContext: '' });
(0, node_test_1.default)('reasoning is replayed unchanged while the system prompt is the one it followed', async () => {
    const seen = [];
    const model = reasoningModel(seen);
    const meter = new index_js_2.SpendMeter(PRICES_FREE, 10);
    const first = await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'one',
        preamble: preamble('## customer'),
    });
    await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'two',
        preamble: preamble('## customer'),
        history: first.conversation,
        historySystem: first.system,
    });
    strict_1.default.deepEqual(seen[1], ['thinking', 'text']);
});
(0, node_test_1.default)('a rebuilt system prompt replays the history without its reasoning', async () => {
    const seen = [];
    const model = reasoningModel(seen);
    const meter = new index_js_2.SpendMeter(PRICES_FREE, 10);
    const first = await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'one',
        preamble: preamble('## customer'),
    });
    // A release change: the business map, and so the system prompt, differ.
    const second = await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'two',
        preamble: preamble('## customer\n## customer_note'),
        history: first.conversation,
        historySystem: first.system,
    });
    strict_1.default.deepEqual(seen[1], ['text'], 'no stale reasoning block is sent');
    strict_1.default.notEqual(second.system, first.system);
    // The kept turn's words survive; only the reasoning block is gone.
    const replayed = second.conversation[1];
    strict_1.default.equal(replayed?.role, 'assistant');
    // A history of unknown origin is replayed without reasoning too.
    await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'three',
        preamble: preamble('## customer\n## customer_note'),
        history: second.conversation,
    });
    strict_1.default.deepEqual(seen[2], ['text', 'text']);
});
(0, node_test_1.default)('history cut from the front keeps no reasoning made after the cut turns', async () => {
    const seen = [];
    const model = reasoningModel(seen);
    const signed = {
        role: 'assistant',
        text: 'earlier',
        toolCalls: [],
        providerContent: [
            { type: 'thinking', thinking: '', signature: 'signed' },
            { type: 'text', text: 'earlier' },
        ],
    };
    const system = (await (0, index_js_2.runOperationsAgent)({
        model: reasoningModel([]),
        session: quietSession,
        meter: new index_js_2.SpendMeter(PRICES_FREE, 10),
        request: 'probe',
    })).system;
    // The first exchange is too large to replay under this cap; the second
    // exchange is kept, and its reasoning followed the first.
    const meter = new index_js_2.SpendMeter({ input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 }, 0.07);
    const run = await (0, index_js_2.runOperationsAgent)({
        model,
        session: quietSession,
        meter,
        request: 'three',
        history: [
            { role: 'user', text: '€'.repeat(30000) },
            signed,
            { role: 'user', text: 'two' },
            signed,
        ],
        historySystem: system,
    });
    strict_1.default.equal(run.stop, 'answered');
    strict_1.default.equal(seen.length, 1);
    strict_1.default.deepEqual(seen[0], ['text'], 'the kept turn lost its reasoning');
    strict_1.default.deepEqual(run.conversation[0], { role: 'user', text: 'two' });
});
const PRICES_FREE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
// OPEN-ITEM-TARGET-AGENT-1: the reviewed issue that also applies one existing
// credit, on the tenant-named fixture compiled in memory. Only the gateways
// are stubbed: they record what the agent sends and answer as the server's
// review does. No database, grant or policy is exercised here.
const targetIssueWorld = (() => {
    let compiled;
    return () => {
        if (!compiled) {
            const fixture = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
            fixture.authored.openItemApplications[0].targetIssue = {
                operationId: open_item_fixture_js_1.ISSUE_NOTE,
            };
            const result = (0, open_item_fixture_js_1.compileOpenItems)(fixture.authored, fixture.bindings);
            strict_1.default.equal(result.status, 'compiled');
            compiled = result;
        }
        const bundle = compiled;
        const projection = (familyId) => ({
            ...bundle.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId),
            payload: (0, helpers_js_1.projectionPayload)(bundle, familyId),
        });
        const view = {
            principalId: 'test-principal',
            projections: {
                agent: projection(index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery),
                catalog: projection(index_js_1.PROJECTION_FAMILY_IDS.semanticModel),
                operation: projection(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
                query: projection(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
                surface: projection(index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
            },
            release: {
                contentHash: bundle.releaseRoot,
                releaseId: `release-${bundle.releaseRoot.slice(0, 12)}`,
            },
        };
        const operations = view.projections.operation.payload.operations;
        const readBack = (operationId) => operations.find((op) => op.operationId === operationId).readBackQueryId;
        const records = new Map();
        const prepared = [];
        const invoked = [];
        let sourceRevisionNow;
        const runtime = {
            entry: {
                run: (_request, work) => work(view),
            },
            queryGateway: {
                invoke: (_view, request) => {
                    const id = request.arguments.recordId;
                    const record = id ? records.get(id) : undefined;
                    return Promise.resolve({
                        kind: 'semanticQueryResult',
                        schemaVersion: 'northstar.semantic-query-result/v1',
                        queryId: request.queryId,
                        outcome: record ? 'exact' : 'not-found',
                        records: record
                            ? [
                                {
                                    archived: false,
                                    entityId: record.entityId,
                                    recordId: id,
                                    revision: record.revision,
                                    values: record.values,
                                },
                            ]
                            : [],
                    });
                },
            },
            operationMediation: { issueInvocation: () => 'invocation' },
            operationGateway: {
                previewTaskEligibility: () => Promise.resolve('eligible'),
                prepareIssueConfirmation: (...args) => {
                    prepared.push(args.slice(1));
                    const [, , recordId, , application] = args;
                    const credit = application && {
                        // The server's own key order; its revision read now.
                        source: application.source,
                        applicationId: application.applicationId,
                        sourceRevision: sourceRevisionNow ?? application.sourceRevision,
                    };
                    return Promise.resolve({
                        review: {
                            input: {
                                recordId,
                                expectedRevision: records.get(recordId).revision,
                                arguments: {
                                    ...(credit ? { application: credit } : {}),
                                    total: '40.00',
                                    postingDigest: 'a'.repeat(64),
                                },
                            },
                            summary: credit
                                ? `Total CAD 40.00. Apply CAD 40.00 from RC000001. Available CAD 50.00. Remaining CAD 10.00.`
                                : 'Total CAD 40.00.',
                            money: { currency: 'CAD', total: '40.00' },
                            columns: ['Account', 'Debit', 'Credit'],
                            rows: [['receivable', '40.00', '']],
                        },
                        grant: `grant-${String(prepared.length)}`,
                    });
                },
                invoke: (_view, request) => {
                    invoked.push(request);
                    return Promise.reject(new Error('stop after the first invoke'));
                },
            },
        };
        const presented = [];
        const session = (options = {}) => new index_js_2.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: runtime,
            personHeaders: {},
            companyId: (0, node_crypto_1.randomUUID)(),
            businessCalendar: EDMONTON,
            clock: () => new Date('2026-11-17T05:30:00Z'),
            ...(options.aiEmployee
                ? { aiEmployee: options.aiEmployee }
                : {}),
            ...(options.keeper ? { keeper: options.keeper } : {}),
            approve: (plan) => {
                presented.push(plan);
                return Promise.resolve(options.approve ?? true);
            },
        });
        const seed = (entityId, revision, values = {}) => {
            const id = (0, node_crypto_1.randomUUID)();
            records.set(id, { entityId, revision, values });
            return id;
        };
        return {
            readBack,
            seed,
            session,
            prepared,
            invoked,
            presented,
            setSourceRevisionNow: (value) => {
                sourceRevisionNow = value;
            },
        };
    };
})();
const lookUp = async (session, queryId, recordId) => {
    const read = await session.call('erp_query', {
        queryId,
        arguments: { recordId },
    });
    strict_1.default.equal(read.isError, false, JSON.stringify(read.content));
};
(0, node_test_1.default)('a target issue binds the looked-up credit, its read revision and a host-minted application id', async () => {
    const world = targetIssueWorld();
    const draft = world.seed(open_item_fixture_js_1.NOTE, 3);
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 7);
    const agent = world.session();
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_NOTE), draft);
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    const planned = await agent.call('erp_plan', {
        intents: [
            { operationId: open_item_fixture_js_1.ISSUE_NOTE, target: draft, arguments: { source: credit } },
        ],
    });
    strict_1.default.equal(planned.isError, false, JSON.stringify(planned.content));
    strict_1.default.equal(world.prepared.length, 1);
    const [operationId, recordId, , application] = world.prepared[0];
    strict_1.default.equal(operationId, open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.equal(recordId, draft);
    const sent = application;
    strict_1.default.deepEqual(Object.keys(sent).sort(), [
        'applicationId',
        'source',
        'sourceRevision',
    ]);
    strict_1.default.equal(sent.source, credit);
    strict_1.default.equal(sent.sourceRevision, 7, 'the host read the credit revision');
    strict_1.default.match(String(sent.applicationId), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    // The person saw the required review, including the credit applied.
    strict_1.default.equal(world.presented.length, 1);
    const shown = world.presented[0].steps[0];
    strict_1.default.match(String(shown.effect), /Apply CAD 40\.00 from RC000001/u);
    strict_1.default.deepEqual(shown.review, {
        columns: ['Account', 'Debit', 'Credit'],
        rows: [['receivable', '40.00', '']],
    });
    // Execution sends the reviewed input and its grant, unchanged.
    const planId = planned.content.planId;
    const executed = await agent.call('erp_execute', {
        planId,
        executionIdempotencyKey: (0, node_crypto_1.randomUUID)(),
    });
    strict_1.default.equal(world.invoked.length, 1, JSON.stringify(executed.content));
    const request = world.invoked[0];
    strict_1.default.equal(request.confirmationGrant, 'grant-1');
    strict_1.default.deepEqual(request.input.arguments
        .application, {
        source: credit,
        applicationId: sent.applicationId,
        sourceRevision: 7,
    });
});
(0, node_test_1.default)('the limits of the company hear what a deed moves, where its review says so', async () => {
    const world = targetIssueWorld();
    const draft = world.seed(open_item_fixture_js_1.NOTE, 3);
    const asked = [];
    const agent = world.session({
        keeper: {
            may: (steps) => {
                asked.push(...steps);
                return Promise.resolve({ may: 'never', limitIds: ['l1'] });
            },
            begin: () => strict_1.default.fail('nothing may be begun'),
            ended: () => strict_1.default.fail('nothing may be ended'),
        },
    });
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 7);
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_NOTE), draft);
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    const planned = await agent.call('erp_plan', {
        intents: [
            { operationId: open_item_fixture_js_1.ISSUE_NOTE, target: draft, arguments: { source: credit } },
        ],
    });
    strict_1.default.equal(asked.length, 1, JSON.stringify(planned.content));
    strict_1.default.deepEqual(asked.map(({ kind, amount }) => ({ kind, amount })), [{ kind: 'moneyMoving', amount: { currency: 'CAD', amount: 4000n } }]);
    strict_1.default.match(JSON.stringify(planned.content), /does not let the AI do this/u);
    strict_1.default.equal(world.invoked.length, 0);
});
(0, node_test_1.default)('a target issue refuses a credit that is missing, not looked up, the draft itself or carries host fields', async () => {
    const world = targetIssueWorld();
    const draft = world.seed(open_item_fixture_js_1.NOTE, 3);
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 7);
    const unseen = world.seed(open_item_fixture_js_1.RECEIPT, 4);
    const agent = world.session();
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_NOTE), draft);
    // The credit is visible to the person: only its shape refuses these.
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    const plan = (args) => agent.call('erp_plan', {
        intents: [
            {
                operationId: open_item_fixture_js_1.ISSUE_NOTE,
                target: draft,
                ...(args ? { arguments: args } : {}),
            },
        ],
    });
    for (const args of [
        undefined,
        { source: draft },
        { source: 'RC000001' },
        { source: credit, applicationId: (0, node_crypto_1.randomUUID)() },
        { source: credit, sourceRevision: 7 },
    ]) {
        const refused = JSON.stringify((await plan(args)).content);
        strict_1.default.match(refused, /Look up the [a-z_]+ to apply/u, JSON.stringify(args));
        strict_1.default.doesNotMatch(refused, /did not come from a lookup/u);
    }
    const hidden = await plan({ source: unseen });
    strict_1.default.equal(hidden.isError, true);
    strict_1.default.match(JSON.stringify(hidden.content), /did not come from a lookup/u);
    strict_1.default.equal(world.prepared.length, 0, 'a refused selection was reviewed');
    strict_1.default.equal(world.presented.length, 0);
});
(0, node_test_1.default)('a target issue whose credit moved during review is not shown', async () => {
    const world = targetIssueWorld();
    const draft = world.seed(open_item_fixture_js_1.NOTE, 3);
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 7);
    const agent = world.session();
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_NOTE), draft);
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    world.setSourceRevisionNow(8);
    const refused = await agent.call('erp_plan', {
        intents: [
            { operationId: open_item_fixture_js_1.ISSUE_NOTE, target: draft, arguments: { source: credit } },
        ],
    });
    strict_1.default.equal(refused.isError, true);
    strict_1.default.match(JSON.stringify(refused.content), /changed during review/u);
    strict_1.default.equal(world.presented.length, 0);
});
(0, node_test_1.default)('an owner setting never runs a target issue without the person', async () => {
    const world = targetIssueWorld();
    const draft = world.seed(open_item_fixture_js_1.NOTE, 3);
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 7);
    const runsEverything = {
        approvedArgument: 'approved',
        confirmation: () => Promise.resolve(new Proxy({}, { get: () => 'run' })),
    };
    const agent = world.session({ aiEmployee: runsEverything, approve: false });
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_NOTE), draft);
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    const planned = await agent.call('erp_plan', {
        intents: [
            { operationId: open_item_fixture_js_1.ISSUE_NOTE, target: draft, arguments: { source: credit } },
        ],
    });
    strict_1.default.equal(planned.isError, false, JSON.stringify(planned.content));
    strict_1.default.equal(world.presented.length, 1, 'the person was not asked');
    strict_1.default.match(String(planned.content.approval), /declined by the person/u);
});
(0, node_test_1.default)('an ordinary issue keeps its four-argument review and still takes no arguments', async () => {
    const world = targetIssueWorld();
    const credit = world.seed(open_item_fixture_js_1.RECEIPT, 2);
    const agent = world.session();
    await lookUp(agent, world.readBack(open_item_fixture_js_1.ISSUE_RECEIPT), credit);
    const refused = await agent.call('erp_plan', {
        intents: [
            {
                operationId: open_item_fixture_js_1.ISSUE_RECEIPT,
                target: credit,
                arguments: { source: credit },
            },
        ],
    });
    strict_1.default.equal(refused.isError, true);
    strict_1.default.match(JSON.stringify(refused.content), /Issue needs an existing draft/u);
    strict_1.default.equal(world.prepared.length, 0);
    const planned = await agent.call('erp_plan', {
        intents: [{ operationId: open_item_fixture_js_1.ISSUE_RECEIPT, target: credit }],
    });
    strict_1.default.equal(planned.isError, false, JSON.stringify(planned.content));
    strict_1.default.equal(world.prepared.length, 1);
    strict_1.default.equal(world.prepared[0].length, 3, 'a v1 issue got a fifth argument');
});
