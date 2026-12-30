"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const pg_1 = require("pg");
const booking_capability_executor_js_1 = require("../../packages/postgres-provider/src/booking-capability-executor.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const workflow_isolate_js_1 = require("../../packages/postgres-provider/src/workflow-isolate.js");
const workflow_sdk_version_js_1 = require("../../packages/postgres-provider/src/workflow-sdk-version.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_run_js_1 = require("../../packages/postgres-provider/src/workflow-run.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const workflow_worker_js_1 = require("../../packages/postgres-provider/src/workflow-worker.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const event = {
    type: 'goodsReceiptPosted',
    eventId: '00000000-0000-4000-8000-000000000001',
    receiptId: '00000000-0000-4000-8000-000000000002',
    legalEntityId: '00000000-0000-4000-8000-000000000003',
};
const queryId = `${definition_js_1.PARTY_IDS.namespace}:query.party_get`;
const operationId = `${definition_js_1.PARTY_IDS.namespace}:operation.party_create`;
const fixtureRelease = (0, compiler_js_1.compilePartyFixture)().compiled;
const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
    environmentId: '00000000-0000-4000-8000-000000000010',
    principalId: '00000000-0000-4000-8000-000000000011',
    tenantId: '00000000-0000-4000-8000-000000000012',
})), {
    async load(context) {
        return {
            environmentId: context.environmentId,
            pointer: {
                fence: 1,
                pointerId: '00000000-0000-4000-8000-000000000013',
            },
            projections: (0, compiler_js_1.partyRuntimeProjections)(fixtureRelease),
            release: {
                contentHash: fixtureRelease.releaseRoot,
                releaseId: '00000000-0000-4000-8000-000000000014',
            },
            tenantId: context.tenantId,
        };
    },
}, {
    async authorize() {
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'fixture',
        };
    },
    async readCurrentVersion() {
        return { policyVersion: 'fixture' };
    },
});
let view;
let sdk;
(0, node_test_1.before)(async () => {
    view = await entry.run({}, (issued) => issued);
    sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, {
        queries: [queryId],
        operations: [operationId],
    }, workflow_sdk_version_js_1.LEGACY_WORKFLOW_SDK_VERSION);
});
const compile = (body) => (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk);
const raw = (body) => ({
    sdk,
    executable: `function run(sdk, event) { ${body} }`,
});
const day = '2026-11-18T00:00:00.000Z';
const recordValues = {
    [definition_js_1.PARTY_IDS.fieldIds.name]: 'Inspection fixture',
    [definition_js_1.PARTY_IDS.fieldIds.number]: 'I-01',
};
const fixture = {
    event,
    effects: [
        { call: { kind: 'now' }, result: day },
        {
            call: {
                kind: 'query',
                id: queryId,
                input: { recordId: event.receiptId },
            },
            result: { outcome: 'not-found', records: [] },
        },
        {
            call: {
                kind: 'operation',
                id: operationId,
                input: { recordId: event.receiptId, values: recordValues },
            },
            result: { outcome: 'succeeded', readBack: null },
        },
        { call: { kind: 'sleep', milliseconds: 172_800_000 }, result: null },
        {
            call: {
                kind: 'waitForEvent',
                eventType: 'goodsReceiptPosted',
                timeoutMs: 1,
            },
            result: null,
        },
        {
            call: {
                kind: 'requestApproval',
                summary: 'Escalate inspection',
                operationId,
                input: { recordId: event.receiptId, values: recordValues },
            },
            result: true,
        },
    ],
};
const receiptBody = `
  if (sdk.now() !== ${JSON.stringify(day)}) return;
  const existing = sdk.query(${JSON.stringify(queryId)}, { recordId: event.receiptId });
  if (existing.outcome !== 'not-found') return;
  const created = sdk.operation(${JSON.stringify(operationId)}, { values: ${JSON.stringify(recordValues)}, recordId: event.receiptId });
  if (created.outcome !== 'succeeded') return;
  sdk.sleep(172_800_000);
  if (!sdk.waitForEvent('goodsReceiptPosted', 1)) {
    sdk.requestApproval('Escalate inspection', ${JSON.stringify(operationId)}, {
      recordId: event.receiptId, values: ${JSON.stringify(recordValues)}
    });
  }
`;
(0, node_test_1.default)('generated SDK type-checks against pinned catalogs, then verifies mocked calls in two runs', async () => {
    strict_1.default.equal(sdk.release.contentHash, fixtureRelease.releaseRoot);
    const workflow = compile(receiptBody);
    await (0, workflow_run_js_1.verifyWorkflowReplay)(workflow, [fixture]);
    await strict_1.default.rejects((0, workflow_run_js_1.verifyWorkflowReplay)(workflow, [{ event, effects: [] }]), /unmocked call at cursor 0/);
    await strict_1.default.rejects((0, workflow_run_js_1.verifyWorkflowReplay)(workflow, []), /requires a fixture/);
    // A run that is followed step by step and takes too long says that, and
    // never that the workflow did something else this time.
    await strict_1.default.rejects((0, workflow_run_js_1.verifyWorkflowReplay)(workflow, [fixture], {
        executable: raw('for (;;) {}').executable,
        methods: [],
    }), workflow_run_js_1.WorkflowCpuLimit);
});
(0, node_test_1.default)('dispatch refuses ungranted targets and malformed pinned inputs even without lint', async () => {
    for (const kind of ['query', 'operation']) {
        await strict_1.default.rejects(new workflow_run_js_1.InMemoryWorkflowRun(raw(`sdk.${kind}("northstar.test:${kind}.missing", {});`), event).step(), (error) => error instanceof Error &&
            error.message.includes(`${kind} grant refused`));
    }
    await strict_1.default.rejects(new workflow_run_js_1.InMemoryWorkflowRun(raw(`sdk.query("${queryId}", { recordId: "bad" });`), event).step(), /recordId must be a UUID/);
    await strict_1.default.rejects(new workflow_run_js_1.InMemoryWorkflowRun(raw(`sdk.operation(${JSON.stringify(operationId)}, { recordId: event.receiptId, values: {} });`), event).step(), /required/);
    strict_1.default.throws(() => (0, workflow_sdk_js_1.generateWorkflowSdk)(view, {
        queries: ['northstar.test:query.missing'],
        operations: [],
    }), /does not resolve/);
    strict_1.default.throws(() => compile(`sdk.query(${JSON.stringify(queryId)}, { recordId: 1 });`), /not assignable/);
    strict_1.default.throws(() => compile(`sdk.operation(${JSON.stringify(operationId)}, { recordId: event.receiptId, values: {} });`), /missing/);
});
(0, node_test_1.default)('each recorded request and result survives reloading the in-memory journal', async () => {
    const workflow = compile(receiptBody);
    let run = new workflow_run_js_1.InMemoryWorkflowRun(workflow, event);
    const restore = () => new workflow_run_js_1.InMemoryWorkflowRun(workflow, event, JSON.parse(JSON.stringify(run.snapshot())));
    for (const [cursor, mock] of fixture.effects.entries()) {
        const effect = { kind: 'call', cursor, call: mock.call };
        strict_1.default.deepEqual(await Promise.all([run.step(), run.step()]), [
            effect,
            effect,
        ]);
        run = restore();
        strict_1.default.deepEqual(await run.step(), effect);
        strict_1.default.throws(() => run.recordResult({ ...effect, cursor: cursor + 1 }, mock.result), /pending effect/);
        run.recordResult(effect, mock.result);
        run = restore();
        run.recordResult(effect, mock.result);
        strict_1.default.throws(() => run.recordResult(effect, 'different receipt'), /pending effect/);
        strict_1.default.equal(run.snapshot().prefix.length, cursor + 1);
    }
    strict_1.default.deepEqual(await run.step(), { kind: 'done' });
    strict_1.default.deepEqual(await restore().step(), { kind: 'done' });
    strict_1.default.throws(() => new workflow_run_js_1.InMemoryWorkflowRun(compile('return;'), event, run.snapshot()), /pin mismatch/);
});
(0, node_test_1.default)('a changed request or early exit quarantines the run and survives restoration', async () => {
    const workflow = compile(receiptBody);
    const baseline = new workflow_run_js_1.InMemoryWorkflowRun(workflow, event).snapshot();
    const now = {
        request: (0, index_js_1.canonicalize)({ kind: 'now' }),
        result: (0, index_js_1.canonicalize)(day),
    };
    const altered = {
        request: (0, index_js_1.canonicalize)({ kind: 'sleep', milliseconds: 1 }),
        result: 'null',
    };
    const cases = [
        { prefix: [altered], reason: 'changed-request', cursor: 0 },
        {
            prefix: [{ ...now, result: (0, index_js_1.canonicalize)('different') }, altered],
            reason: 'unconsumed-prefix',
            cursor: 1,
        },
    ];
    for (const { prefix, reason, cursor } of cases) {
        const run = new workflow_run_js_1.InMemoryWorkflowRun(workflow, event, {
            ...baseline,
            prefix,
        });
        const quarantined = { kind: 'quarantined', reason, cursor };
        strict_1.default.deepEqual(await run.step(), quarantined);
        strict_1.default.deepEqual(await run.step(), quarantined);
        strict_1.default.deepEqual(run.snapshot().prefix, prefix);
        strict_1.default.equal(run.snapshot().pending, null);
        strict_1.default.deepEqual(await new workflow_run_js_1.InMemoryWorkflowRun(workflow, event, run.snapshot()).step(), quarantined);
    }
});
(0, node_test_1.default)('lint refuses ambient APIs, external modules and source outside the body', () => {
    for (const body of [
        'Date.now();',
        'new Date();',
        'performance.now();',
        'Math.random();',
        'Math["random"]();',
        'const { ["random"]: draw } = Math; draw();',
        'fetch("https://example.invalid");',
        'require("node:fs");',
        'void import("node:fs");',
        'type Fs = typeof import("node:fs");',
        'return; } throw new Error("outside"); {',
    ]) {
        strict_1.default.throws(() => compile(body), /forbidden syntax|one function body/, body);
    }
});
(0, node_test_1.default)('the guest has no network, real clock, random or filesystem APIs even without lint', async () => {
    const workflow = raw(`
    for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'Date', 'Temporal',
      'performance', 'crypto', 'process', 'require', 'std', 'os', 'readFile',
      'setTimeout', 'WeakRef', 'FinalizationRegistry', 'Intl']) {
      if (typeof globalThis[name] !== 'undefined') throw new Error(name);
    }
    if (typeof Math.random !== 'undefined') throw new Error('random');
  `);
    strict_1.default.deepEqual(await new workflow_run_js_1.InMemoryWorkflowRun(workflow, event).step(), {
        kind: 'done',
    });
});
(0, node_test_1.default)('invalid JSON and repeated dispatch cannot publish a request', async () => {
    for (const body of [
        'try { sdk.now(); } catch {} sdk.now();',
        `sdk.query(${JSON.stringify(queryId)}, { get recordId() { return event.receiptId; } });`,
        'sdk.sleep(-0);',
    ]) {
        const run = new workflow_run_js_1.InMemoryWorkflowRun(raw(body), event);
        await strict_1.default.rejects(run.step(), /invalid or repeated call/);
        strict_1.default.equal(run.snapshot().pending, null);
    }
});
(0, node_test_1.default)('the guest heap and cooperative CPU budget refuse large allocations and busy loops', async () => {
    await strict_1.default.rejects(new workflow_run_js_1.InMemoryWorkflowRun(raw('new ArrayBuffer(8 * 1024 * 1024);'), event).step(), /execution failed/);
    await strict_1.default.rejects(new workflow_run_js_1.InMemoryWorkflowRun(raw('while (true) {}'), event).step(), /CPU limit exceeded/);
});
(0, node_test_1.default)('the supervisor terminates a busy worker before it publishes a partial response', async () => {
    let armed = false;
    let cancelled = false;
    const run = new workflow_run_js_1.InMemoryWorkflowRun(raw('try { sdk.now(); } catch {} while (true) {}'), event, undefined, {
        cpuMs: 30_000,
        startWatchdog(expire) {
            armed = true;
            const watchdog = setImmediate(expire);
            return () => {
                cancelled = true;
                clearImmediate(watchdog);
            };
        },
    });
    await strict_1.default.rejects(run.step(), /watchdog expired/);
    strict_1.default.equal(armed, true);
    strict_1.default.equal(cancelled, true);
    strict_1.default.equal(run.snapshot().pending, null);
});
(0, node_test_1.default)('workflow scheduling is opt-in and a failed pass does not stop polling', async () => {
    strict_1.default.equal((0, workflow_worker_js_1.workflowSchedulerConfig)({}), undefined);
    strict_1.default.throws(() => (0, workflow_worker_js_1.workflowSchedulerConfig)({ NORTH_STAR_WORKFLOW_SCHEDULER: 'on' }), /requires a database URL/);
    strict_1.default.deepEqual((0, workflow_worker_js_1.workflowSchedulerConfig)({
        NORTH_STAR_WORKFLOW_SCHEDULER: 'on',
        NORTH_STAR_WORKFLOW_WORKER_DATABASE_URL: 'postgres://north_star_workflow_worker@localhost/postgres',
        NORTH_STAR_WORKFLOW_RUNTIME_DATABASE_URL: 'postgres://north_star_runtime@localhost/postgres',
    }), {
        workerDatabaseUrl: 'postgres://north_star_workflow_worker@localhost/postgres',
        runtimeDatabaseUrl: 'postgres://north_star_runtime@localhost/postgres',
    });
    const next = Promise.withResolvers();
    let failures = 0;
    let polls = 0;
    const stop = (0, workflow_worker_js_1.superviseWorkflowPolls)({
        async poll() {
            polls++;
            if (polls === 1)
                throw new Error('test poll failure');
            next.resolve();
        },
    }, () => {
        failures++;
    }, 0);
    const deadline = setTimeout(() => next.reject(new Error('scheduler did not resume')), 1_000);
    try {
        await next.promise;
    }
    finally {
        clearTimeout(deadline);
        await stop();
    }
    strict_1.default.equal(failures, 1);
    strict_1.default.equal(polls, 2);
});
(0, node_test_1.default)('Booking registers a bounded sweep and a failed job leaves the next worker runnable', async (t) => {
    const calls = [];
    t.mock.method(pg_1.Pool.prototype, 'query', async (sql, args) => {
        calls.push([sql, args]);
        throw new Error('sweep unavailable');
    });
    t.mock.method(workflow_consumer_js_1.PostgresWorkflowConsumer.prototype, 'scopes', async () => {
        calls.push('workflow');
        return [];
    });
    const scheduler = (0, workflow_worker_js_1.startWorkflowScheduler)({
        workerDatabaseUrl: 'postgres://north_star_workflow_worker@localhost/postgres',
        runtimeDatabaseUrl: 'postgres://north_star_runtime@localhost/postgres',
    }, () => {
        calls.push('reported');
    }, [booking_capability_executor_js_1.registerBookingDueWork], []);
    await scheduler.close();
    strict_1.default.deepEqual(calls, [
        ['SELECT platform.booking_sweep_due($1)', [16]],
        'reported',
        'workflow',
    ]);
});
(0, node_test_1.default)('workflow verification derives the complete Tier B relation and ownership closure', () => {
    const receipt = 'northstar.app:entity.goods_receipt';
    const child = 'northstar.app:entity.custom_child';
    const indirect = 'northstar.app:entity.custom_indirect';
    const inspection = 'northstar.app:entity.custom_inspection';
    const capabilityTarget = 'northstar.app:entity.custom_capability_target';
    const capability = 'northstar.app:operation.capability_transition';
    const entities = [receipt, child, indirect, inspection, capabilityTarget].map((entityId) => ({
        entityId,
        consumerWriterRoots: {
            readerQueryIds: [],
            writerOperationIds: entityId === capabilityTarget ? [capability] : [],
        },
    }));
    const dependencies = (0, index_js_2.workflowTierBDependencies)({
        entities,
        relations: [
            {
                sourceEntityId: child,
                targetEntityId: receipt,
                ownership: 'parentScopedChild',
            },
            {
                sourceEntityId: child,
                targetEntityId: indirect,
                ownership: 'reference',
            },
            {
                sourceEntityId: inspection,
                targetEntityId: receipt,
                ownership: 'reference',
            },
        ],
    }, new Set([capability]));
    strict_1.default.deepEqual([...dependencies].sort(), [receipt, child, indirect, capabilityTarget].sort());
});
(0, node_test_1.default)('both sandbox requests discard serving credentials and cannot open the connector key', async (t) => {
    const { fork } = await import('node:child_process');
    const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { compileInSandbox } = await import('../../packages/customization/src/sandbox.js');
    const directory = await mkdtemp(join(tmpdir(), 'workflow-test-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const key = join(directory, 'connector');
    await writeFile(key, 'fixture');
    const keys = [
        'DATABASE_URL',
        'PGPASSWORD',
        'NORTH_STAR_AGENT_KEY_FILE',
        'NORTH_STAR_CONNECTOR_KEY_FILE',
        'PROVIDER_TOKEN',
        'NODE_OPTIONS',
    ];
    for (const name of keys) {
        const previous = process.env[name];
        process.env[name] = key;
        t.after(() => {
            if (previous === undefined)
                delete process.env[name];
            else
                process.env[name] = previous;
        });
    }
    const probe = `import assert from 'node:assert/strict';
  import {readFileSync} from 'node:fs';
  import {subscribe} from 'node:diagnostics_channel';
  for (const key of ${JSON.stringify(keys)}) assert.equal(process.env[key], undefined);
  assert.throws(() => readFileSync(${JSON.stringify(key)}), {code: 'ERR_ACCESS_DENIED'});
  subscribe('net.client.socket', () => process.exit(79));`;
    let launches = 0;
    const options = {
        launch(path, argv, env) {
            launches++;
            return fork(path, [], {
                execArgv: [
                    ...argv,
                    '--import',
                    `data:text/javascript,${encodeURIComponent(probe)}`,
                ],
                env,
                serialization: 'advanced',
                stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
            });
        },
    };
    const result = await (0, workflow_bundle_js_1.verifyWorkflowBundle)(view, { queries: [], operations: [] }, {
        body: 'sdk.now();',
        fixtures: [{ event, effects: [{ call: { kind: 'now' }, result: day }] }],
    }, options);
    strict_1.default.deepEqual(result.journals, [
        [{ request: '{"kind":"now"}', result: JSON.stringify(day) }],
    ]);
    const { serializeRelease } = await import('../../packages/customization/src/release-envelope.js');
    const compiled = await compileInSandbox({
        chain: [],
        base: {},
        acknowledgement: { packageId: 'party', entries: [] },
        tip: serializeRelease({
            compiled: fixtureRelease,
            normalizedDefinitionBytes: (0, compiler_js_1.partyDefinitionBytes)((0, compiler_js_1.compilePartyFixture)().definition),
        }),
    }, options);
    strict_1.default.equal(compiled.status, 'compiled');
    strict_1.default.equal(launches, 2);
});
(0, node_test_1.default)('the parent kills an unfinished workflow draft at its verification deadline', async () => {
    const { fork } = await import('node:child_process');
    let exitSignal;
    const limits = [];
    await strict_1.default.rejects((0, workflow_bundle_js_1.verifyWorkflowBundle)(view, { queries: [], operations: [] }, { body: 'for (;;) {}', fixtures: [{ event, effects: [] }] }, {
        launch(path, argv, env) {
            const child = fork(path, [], {
                env,
                execArgv: [...argv],
                serialization: 'advanced',
                stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
            });
            exitSignal = new Promise((resolve) => child.once('exit', (_code, signal) => resolve(signal)));
            return child;
        },
        startTimer(milliseconds, expire) {
            limits.push(milliseconds);
            queueMicrotask(expire);
            return () => undefined;
        },
    }), {
        code: 'SANDBOX_TIMED_OUT',
        message: 'The workflow draft took too long to verify.',
    });
    strict_1.default.equal(await exitSignal, 'SIGKILL');
    // The whole limit, and the third of it in which the process must come up.
    strict_1.default.deepEqual(limits, [30_000, 10_000]);
});
(0, node_test_1.default)('workflow review traces the exact site even when both branches call the same method', async () => {
    const body = 'if (event.receiptId === event.eventId) { sdk.now(); } else { for (let i=0;i<1;i++) sdk.now(); }';
    const mocked = { call: { kind: 'now' }, result: day };
    const grants = { queries: [queryId], operations: [] };
    const verified = await (0, workflow_bundle_js_1.verifyWorkflowBundle)(view, grants, {
        body,
        fixtures: [{ event, effects: [mocked] }],
    });
    const { renderWorkflowReview } = await import('../../packages/postgres-provider/src/workflow-review.js');
    const workflow = schemas_js_1.WorkflowDefinitionSchema.parse({
        schemaVersion: 'v6',
        workflowId: 'review',
        trigger: 'goodsReceiptPosted',
        bodyDigest: '1'.repeat(64),
        grants,
    });
    const render = (source) => renderWorkflowReview(workflow, source, verified, new Map([[queryId, 'Party search']]), new Set());
    const review = render(body);
    strict_1.default.deepEqual(verified.coverage, [[1]]);
    strict_1.default.equal(review.text.match(/Reads the current time without asking/g)?.length, 1);
    strict_1.default.match(review.text, /now \(conditional\) · not shown in any test/);
    strict_1.default.match(review.text, /now \(conditional\) \(in a loop\)\n/);
    strict_1.default.match(review.text, /Party search — declared but never called/);
    strict_1.default.ok(review.text.endsWith(body));
    strict_1.default.deepEqual(render(body), review);
    strict_1.default.notEqual(render(body + '\n').digest, review.digest);
});
(0, node_test_1.default)('workflow review lint requires every SDK access to be a direct call', () => {
    for (const body of [
        'const alias=sdk; alias.now();',
        'const f=sdk.now; f();',
        'const {now}=sdk; now();',
        "sdk['now']();",
        'sdk.now.call(null);',
    ]) {
        strict_1.default.throws(() => compile(body), /forbidden syntax/);
    }
});
(0, node_test_1.default)('parsed trivia refuses compiler suppression after interpolated templates', () => {
    const current = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, { operations: [], queries: [] });
    for (const directive of ['@ts-ignore', '@ts-expect-error', '@ts-nocheck']) {
        strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)('const text = `${event.eventId}`;\n// ' +
            directive +
            '\nconst wrong: number = text;', current), /compiler suppression/);
    }
    // A declaration drift must never re-enable this removed call in v2.
    strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)("sdk.waitForEvent('goodsReceiptPosted', 1);", {
        ...current,
        declarations: sdk.declarations,
    }), workflow_sdk_version_js_1.RemovedWorkflowAction);
});
(0, node_test_1.default)('SDK call sites refuse spread arguments including an approval target', () => {
    const current = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, {
        operations: [operationId],
        queries: [],
    });
    for (const body of [
        `sdk.requestApproval(...(['review', ${JSON.stringify(operationId)}, { recordId: event.receiptId, values: ${JSON.stringify(recordValues)} }] as const));`,
        'sdk.now(...([] as const));',
    ])
        strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)(body, current), /spread arguments/);
});
(0, node_test_1.default)('approval summaries reject control characters and render as one JSON-quoted line', async () => {
    const grants = { operations: [operationId], queries: [] };
    const current = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants);
    const request = {
        kind: 'requestApproval',
        summary: 'Review "A"',
        operationId,
        input: { recordId: event.receiptId, values: recordValues },
    };
    strict_1.default.deepEqual(current.admitCall(request), request);
    for (const control of [
        '\n',
        '\r',
        '\t',
        '\u0000',
        '\u0085',
        '\u2028',
        '\u2029',
    ]) {
        strict_1.default.throws(() => current.admitCall({
            ...request,
            summary: 'review' + control + 'Test 2',
        }), /control characters/);
    }
    const { renderWorkflowReview } = await import('../../packages/postgres-provider/src/workflow-review.js');
    const review = renderWorkflowReview(schemas_js_1.WorkflowDefinitionSchema.parse({
        schemaVersion: 'v6',
        workflowId: 'review',
        trigger: 'goodsReceiptPosted',
        bodyDigest: '1'.repeat(64),
        grants,
    }), '', {
        coverage: [[0]],
        sites: [
            {
                method: 'requestApproval',
                target: operationId,
                fields: [],
                branch: false,
                loop: false,
                line: 1,
            },
        ],
        journals: [
            [
                {
                    request: (0, index_js_1.canonicalize)({
                        ...request,
                        summary: 'Review "A"\nTest 2\u2028next',
                    }),
                    result: 'true',
                },
            ],
        ],
    }, new Map([[operationId, 'Create']]), new Set());
    strict_1.default.ok(review.text
        .split('\n')
        .includes('Asks a person to approve "Review \\"A\\"\\nTest 2\\u2028next" (Create).'));
});
(0, node_test_1.default)('v2 drops event waits and caps sleep while a v1 pin retains both contracts', async () => {
    const grants = { operations: [], queries: [] };
    const current = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants);
    const previous = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, workflow_sdk_version_js_1.LEGACY_WORKFLOW_SDK_VERSION);
    const { createHash } = await import('node:crypto');
    // Both v1 declaration pins with empty grants, as emitted at 0a9f7ca5.
    strict_1.default.equal(createHash('sha256').update(previous.declarations).digest('hex'), '833fdd0dfe7dc1c1a9327d812d79ae5837a8a0b3cd45cbf282e7cc7cb83d6a60');
    strict_1.default.equal(createHash('sha256')
        .update((0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, workflow_sdk_version_js_1.LEGACY_WORKFLOW_SDK_VERSION, true)
        .declarations)
        .digest('hex'), '63b619366345e2031f95cf98c509bc18761d28c03729e08637cb23f85dce26c0');
    const body = "if (event.receiptId === event.eventId) sdk.waitForEvent('goodsReceiptPosted', 1);";
    strict_1.default.doesNotMatch(current.declarations, /waitForEvent/);
    strict_1.default.doesNotThrow(() => (0, workflow_compile_js_1.compileWorkflowBody)("const label = '// @ts-ignore';", current));
    strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)('// @ts-ignore\n' + body, current), /compiler suppression/);
    strict_1.default.match(current.declarations, /90 days/);
    strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)(body, current), /waitForEvent/);
    strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)("const wait = sdk.waitForEvent; wait('goodsReceiptPosted', 1);", current), workflow_sdk_version_js_1.RemovedWorkflowAction);
    const wait = {
        kind: 'waitForEvent',
        eventType: 'goodsReceiptPosted',
        timeoutMs: 1,
    };
    strict_1.default.throws(() => current.admitCall(wait), /external-event waits/);
    const cap = 90 * 24 * 60 * 60 * 1000;
    strict_1.default.deepEqual(current.admitCall({ kind: 'sleep', milliseconds: cap }), {
        kind: 'sleep',
        milliseconds: cap,
    });
    strict_1.default.throws(() => current.admitCall({ kind: 'sleep', milliseconds: cap + 1 }), /90 days/);
    strict_1.default.deepEqual(previous.admitCall({ kind: 'sleep', milliseconds: cap + 1 }), { kind: 'sleep', milliseconds: cap + 1 });
    strict_1.default.deepEqual(previous.admitCall(wait), wait);
    const result = await (0, workflow_bundle_js_1.verifyRetainedWorkflow)(view, { workflowId: 'old-wait', grants }, {
        body,
        authoredBy: event.eventId,
        fixtures: [{ event, effects: [] }],
        executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, previous).executable,
    });
    strict_1.default.deepEqual(result, {
        code: 'REMOVED_ACTION',
        subject: 'old-wait',
        expected: 'waitForEvent',
        observed: null,
    });
});
(0, node_test_1.default)('a CPU overrun retries once; a watchdog kill has its own evidence', async () => {
    const controls = [];
    let count = 0;
    strict_1.default.equal(await (0, workflow_run_js_1.retryWorkflowStep)(async () => {
        if (++count === 1)
            throw new workflow_run_js_1.WorkflowCpuLimit();
        return 'done';
    }, (s) => controls.push(s)), 'done');
    strict_1.default.deepEqual(controls, ['attempt-1-cpu-limit', 'attempt-2-completed']);
    controls.length = 0;
    await strict_1.default.rejects((0, workflow_run_js_1.retryWorkflowStep)(async () => {
        throw new workflow_isolate_js_1.WorkflowWatchdogExpired();
    }, (s) => controls.push(s)), /watchdog/);
    strict_1.default.deepEqual(controls, [
        'attempt-1-host-watchdog',
        'attempt-2-host-watchdog',
    ]);
});
(0, node_test_1.default)('a workflow review gesture binds the observed release fence, draft and rendered bytes', async () => {
    const { workflowReviewDecision } = await import('../../packages/postgres-provider/src/workflow-review.js');
    const pointer = { releaseId: 'release', pointerId: 'pointer', fence: 1 };
    const shown = workflowReviewDecision('draft', 'digest', pointer);
    strict_1.default.notEqual(shown, workflowReviewDecision('draft', 'digest', { ...pointer, fence: 3 }));
    strict_1.default.notEqual(shown, workflowReviewDecision('other', 'digest', pointer));
    strict_1.default.notEqual(shown, workflowReviewDecision('draft', 'other', pointer));
});
(0, node_test_1.default)('the parent refuses a passed verification response missing the requested journal', async () => {
    const { fork } = await import('node:child_process');
    await strict_1.default.rejects((0, workflow_bundle_js_1.verifyWorkflowBundle)(view, { operations: [], queries: [] }, {
        body: 'sdk.now();',
        fixtures: [
            { event, effects: [{ call: { kind: 'now' }, result: day }] },
        ],
    }, {
        launch: (_path, _argv, env) => fork('unused', [], {
            env,
            execArgv: [
                '-e',
                `process.on('message',({protocol}) => process.send({protocol,response:JSON.stringify({status:'passed',executable:'function run(){}',journals:[],coverage:[],sites:[]})}));`,
            ],
            stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        }),
    }), /mismatched fixture journal/);
});
(0, node_test_1.default)('review uses each of the first five journals in order', async () => {
    const { renderWorkflowReview } = await import('../../packages/postgres-provider/src/workflow-review.js');
    const sites = [
        {
            method: 'sleep',
            target: null,
            line: 1,
            fields: [],
            branch: false,
            loop: false,
        },
    ];
    const days = [1, 2, 3, 4, 5, 6];
    const model = {
        sites,
        coverage: days.map(() => [0]),
        journals: days.map((d) => [
            {
                request: (0, index_js_1.canonicalize)({ kind: 'sleep', milliseconds: d * 86400000 }),
                result: 'null',
            },
        ]),
    };
    const workflow = {
        schemaVersion: 'v6',
        workflowId: 'delay',
        trigger: 'goodsReceiptPosted',
        bodyDigest: '1'.repeat(64),
        grants: { queries: [], operations: [] },
    };
    const review = renderWorkflowReview(workflow, 'sdk.sleep(1);', model, new Map(), new Set());
    strict_1.default.deepEqual(review.text.split('\n').filter((line) => line.startsWith('Waits ')), [
        'Waits 1 day without asking.',
        ...days.slice(1, 5).map((d) => `Waits ${d} days without asking.`),
    ]);
});
(0, node_test_1.default)('retained workflow replay uses the proposed catalog for the same stored body', async () => {
    const { createHash, randomUUID } = await import('node:crypto');
    const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
    const body = "sdk.waitForEvent('goodsReceiptPosted', 1);";
    const bundle = Buffer.from((0, index_js_1.canonicalize)({
        authoredBy: context.principalId,
        body,
        executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
        fixtures: [
            {
                event,
                effects: [
                    {
                        call: {
                            kind: 'waitForEvent',
                            eventType: 'goodsReceiptPosted',
                            timeoutMs: 1,
                        },
                        result: null,
                    },
                ],
            },
        ],
    }));
    // Only the unchanged pointer and workflow blob are read from storage.
    // The proposed release supplies the query contract on this read-only path.
    const client = {
        async query(sql) {
            if (sql.includes('FROM pg_catalog.pg_roles'))
                return {
                    rows: [
                        {
                            role: 'north_star_runtime',
                            session_role: 'north_star_runtime',
                            can_login: true,
                        },
                    ],
                };
            if (sql.includes('FROM platform.active_release_pointers'))
                return { rows: [{ pointer_id: view.pointer.pointerId, fence: '1' }] };
            if (sql.includes('FROM platform.workflow_body_blobs'))
                return { rows: [{ bundle }] };
            return { rows: [] };
        },
        release() { },
    };
    const pool = { connect: async () => client };
    const binding = schemas_js_1.WorkflowDefinitionSchema.parse({
        schemaVersion: 'v6',
        workflowId: 'inspect-party',
        trigger: 'goodsReceiptPosted',
        bodyDigest: createHash('sha256').update(bundle).digest('hex'),
        grants: { queries: [queryId], operations: [] },
    });
    const id = randomUUID();
    strict_1.default.equal((await (0, release_verification_service_js_1.checkRetainedWorkflowReplay)(pool, context, fixtureRelease, id, [
        binding,
    ]))?.code, 'REMOVED_ACTION');
    const missing = await (0, release_verification_service_js_1.checkRetainedWorkflowReplay)(pool, context, (0, compiler_js_1.compilePartyFixture)().empty, id, [binding]);
    strict_1.default.equal(missing?.code, 'WORKFLOW_FIXTURE_FAILED');
    strict_1.default.equal(missing?.observed, 'Workflow query grant does not resolve: ' + queryId);
});
(0, node_test_1.default)('a workflow that passed for an earlier release rests when its examples no longer do; a new one is refused', async () => {
    const { createHash, randomUUID } = await import('node:crypto');
    const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
    const bundle = Buffer.from((0, index_js_1.canonicalize)({
        authoredBy: context.principalId,
        body: "sdk.waitForEvent('goodsReceiptPosted', 1);",
        executable: 'none',
        fixtures: [{ event, effects: [] }],
    }));
    const binding = {
        ...schemas_js_1.WorkflowDefinitionSchema.parse({
            schemaVersion: 'v6',
            workflowId: 'inspect-party',
            trigger: 'goodsReceiptPosted',
            bodyDigest: createHash('sha256').update(bundle).digest('hex'),
            grants: { queries: [], operations: [] },
        }),
        sdkDigest: 'c'.repeat(64),
    };
    const client = (before, evidence = null) => ({
        query: (sql) => Promise.resolve({
            rows: sql.includes('FROM platform.workflow_body_blobs')
                ? [{ bundle }]
                : sql.includes('SELECT EXISTS')
                    ? [{ found: before }]
                    : sql.includes('FROM platform.workflow_verification_evidence') &&
                        evidence
                        ? [
                            {
                                workflow_id: 'inspect-party',
                                body_digest: null,
                                result_bytes: evidence,
                            },
                        ]
                        : [],
        }),
    });
    strict_1.default.deepEqual(await (0, workflow_admission_js_1.verifyWorkflowDefinitions)(client(true), context, view, [binding]), [{ binding, rests: true }]);
    await strict_1.default.rejects((0, workflow_admission_js_1.verifyWorkflowDefinitions)(client(false), context, view, [binding]));
    // It is let through by evidence that says it rests, never without any.
    const declared = [
        context,
        randomUUID(),
        'd'.repeat(64),
        [binding],
    ];
    const rests = (of) => Buffer.from((0, index_js_1.canonicalize)({ kind: 'workflowRests', binding: of }));
    await (0, workflow_admission_js_1.assertWorkflowEvidence)(client(true, rests(binding)), ...declared);
    for (const evidence of [
        null,
        rests({ ...binding, bodyDigest: 'e'.repeat(64) }),
    ])
        await strict_1.default.rejects((0, workflow_admission_js_1.assertWorkflowEvidence)(client(true, evidence), ...declared), /evidence is incomplete/u);
});
