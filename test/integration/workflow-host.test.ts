import '../helpers/use-orders-design.js';
import {
  assertWorkflowEvidence,
  verifyWorkflowDefinitions,
} from '../../packages/postgres-provider/src/workflow-admission.js';
import { checkRetainedWorkflowReplay } from '../../packages/postgres-provider/src/release-verification-service.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/release-records.js';
import { Pool, type PoolClient } from 'pg';
import { registerBookingDueWork } from '../../packages/postgres-provider/src/booking-capability-executor.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import { WorkflowWatchdogExpired } from '../../packages/postgres-provider/src/workflow-isolate.js';
import {
  LEGACY_WORKFLOW_SDK_VERSION,
  RemovedWorkflowAction,
} from '../../packages/postgres-provider/src/workflow-sdk-version.js';
import {
  verifyWorkflowBundle,
  verifyRetainedWorkflow,
} from '../../packages/postgres-provider/src/workflow-bundle.js';
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { workflowTierBDependencies } from '../../packages/compiler/src/index.js';
import {
  compileWorkflowBody,
  type CompiledWorkflow,
} from '../../packages/postgres-provider/src/workflow-compile.js';
import {
  InMemoryWorkflowRun,
  WorkflowCpuLimit,
  retryWorkflowStep,
  verifyWorkflowReplay,
  type WorkflowJournalSnapshot,
  type WorkflowVerificationFixture,
} from '../../packages/postgres-provider/src/workflow-run.js';
import {
  generateWorkflowSdk,
  type WorkflowEvent,
  type WorkflowSdk,
} from '../../packages/postgres-provider/src/workflow-sdk.js';
import {
  startWorkflowScheduler,
  superviseWorkflowPolls,
  workflowSchedulerConfig,
} from '../../packages/postgres-provider/src/workflow-worker.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
  CURRENT_POLICY_DECISION_VERSION,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  compilePartyFixture,
  partyDefinitionBytes,
  partyRuntimeProjections,
} from '../fixtures/g2/party/compiler.js';
import { PARTY_IDS } from '../fixtures/g2/party/definition.js';
import '../helpers/company-code-here.js';

const event: WorkflowEvent = {
  type: 'goodsReceiptPosted',
  eventId: '00000000-0000-4000-8000-000000000001',
  receiptId: '00000000-0000-4000-8000-000000000002',
  legalEntityId: '00000000-0000-4000-8000-000000000003',
};
const queryId = `${PARTY_IDS.namespace}:query.party_get`;
const operationId = `${PARTY_IDS.namespace}:operation.party_create`;
const fixtureRelease = compilePartyFixture().compiled;
const entry = new AuthenticatedRequestRuntimeEntryAdapter(
  new AuthenticatedRequestEntryAdapter(async () => ({
    environmentId: '00000000-0000-4000-8000-000000000010',
    principalId: '00000000-0000-4000-8000-000000000011',
    tenantId: '00000000-0000-4000-8000-000000000012',
  })),
  {
    async load(context) {
      return {
        environmentId: context.environmentId,
        pointer: {
          fence: 1,
          pointerId: '00000000-0000-4000-8000-000000000013',
        },
        projections: partyRuntimeProjections(fixtureRelease),
        release: {
          contentHash: fixtureRelease.releaseRoot,
          releaseId: '00000000-0000-4000-8000-000000000014',
        },
        tenantId: context.tenantId,
      };
    },
  },
  {
    async authorize() {
      return {
        decision: 'ALLOW',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'fixture',
      };
    },
    async readCurrentVersion() {
      return { policyVersion: 'fixture' };
    },
  },
);
let view: RequestRuntimeView;
let sdk: WorkflowSdk;
before(async () => {
  view = await entry.run({}, (issued) => issued);
  sdk = generateWorkflowSdk(
    view,
    {
      queries: [queryId],
      operations: [operationId],
    },
    LEGACY_WORKFLOW_SDK_VERSION,
  );
});
const compile = (body: string) => compileWorkflowBody(body, sdk);
const raw = (body: string): CompiledWorkflow => ({
  sdk,
  executable: `function run(sdk, event) { ${body} }`,
});

const day = '2026-11-18T00:00:00.000Z';
const recordValues = {
  [PARTY_IDS.fieldIds.name]: 'Inspection fixture',
  [PARTY_IDS.fieldIds.number]: 'I-01',
};
const fixture: WorkflowVerificationFixture = {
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

test('generated SDK type-checks against pinned catalogs, then verifies mocked calls in two runs', async () => {
  assert.equal(sdk.release.contentHash, fixtureRelease.releaseRoot);
  const workflow = compile(receiptBody);
  await verifyWorkflowReplay(workflow, [fixture]);
  await assert.rejects(
    verifyWorkflowReplay(workflow, [{ event, effects: [] }]),
    /unmocked call at cursor 0/,
  );
  await assert.rejects(
    verifyWorkflowReplay(workflow, []),
    /requires a fixture/,
  );
  // A run that is followed step by step and takes too long says that, and
  // never that the workflow did something else this time.
  await assert.rejects(
    verifyWorkflowReplay(workflow, [fixture], {
      executable: raw('for (;;) {}').executable,
      methods: [],
    }),
    WorkflowCpuLimit,
  );
});

test('dispatch refuses ungranted targets and malformed pinned inputs even without lint', async () => {
  for (const kind of ['query', 'operation']) {
    await assert.rejects(
      new InMemoryWorkflowRun(
        raw(`sdk.${kind}("northstar.test:${kind}.missing", {});`),
        event,
      ).step(),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes(`${kind} grant refused`),
    );
  }
  await assert.rejects(
    new InMemoryWorkflowRun(
      raw(`sdk.query("${queryId}", { recordId: "bad" });`),
      event,
    ).step(),
    /recordId must be a UUID/,
  );
  await assert.rejects(
    new InMemoryWorkflowRun(
      raw(
        `sdk.operation(${JSON.stringify(operationId)}, { recordId: event.receiptId, values: {} });`,
      ),
      event,
    ).step(),
    /required/,
  );
  assert.throws(
    () =>
      generateWorkflowSdk(view, {
        queries: ['northstar.test:query.missing'],
        operations: [],
      }),
    /does not resolve/,
  );
  assert.throws(
    () => compile(`sdk.query(${JSON.stringify(queryId)}, { recordId: 1 });`),
    /not assignable/,
  );
  assert.throws(
    () =>
      compile(
        `sdk.operation(${JSON.stringify(operationId)}, { recordId: event.receiptId, values: {} });`,
      ),
    /missing/,
  );
});

test('each recorded request and result survives reloading the in-memory journal', async () => {
  const workflow = compile(receiptBody);
  let run = new InMemoryWorkflowRun(workflow, event);
  const restore = () =>
    new InMemoryWorkflowRun(
      workflow,
      event,
      JSON.parse(JSON.stringify(run.snapshot())) as WorkflowJournalSnapshot,
    );
  for (const [cursor, mock] of fixture.effects.entries()) {
    const effect = { kind: 'call' as const, cursor, call: mock.call };
    assert.deepEqual(await Promise.all([run.step(), run.step()]), [
      effect,
      effect,
    ]);
    run = restore();
    assert.deepEqual(await run.step(), effect);
    assert.throws(
      () => run.recordResult({ ...effect, cursor: cursor + 1 }, mock.result),
      /pending effect/,
    );
    run.recordResult(effect, mock.result);
    run = restore();
    run.recordResult(effect, mock.result);
    assert.throws(
      () => run.recordResult(effect, 'different receipt'),
      /pending effect/,
    );
    assert.equal(run.snapshot().prefix.length, cursor + 1);
  }
  assert.deepEqual(await run.step(), { kind: 'done' });
  assert.deepEqual(await restore().step(), { kind: 'done' });
  assert.throws(
    () => new InMemoryWorkflowRun(compile('return;'), event, run.snapshot()),
    /pin mismatch/,
  );
});

test('a changed request or early exit quarantines the run and survives restoration', async () => {
  const workflow = compile(receiptBody);
  const baseline = new InMemoryWorkflowRun(workflow, event).snapshot();
  const now = {
    request: canonicalize({ kind: 'now' }),
    result: canonicalize(day),
  };
  const altered = {
    request: canonicalize({ kind: 'sleep', milliseconds: 1 }),
    result: 'null',
  };
  const cases = [
    { prefix: [altered], reason: 'changed-request', cursor: 0 },
    {
      prefix: [{ ...now, result: canonicalize('different') }, altered],
      reason: 'unconsumed-prefix',
      cursor: 1,
    },
  ] as const;
  for (const { prefix, reason, cursor } of cases) {
    const run: InMemoryWorkflowRun = new InMemoryWorkflowRun(workflow, event, {
      ...baseline,
      prefix,
    });
    const quarantined = { kind: 'quarantined', reason, cursor };
    assert.deepEqual(await run.step(), quarantined);
    assert.deepEqual(await run.step(), quarantined);
    assert.deepEqual(run.snapshot().prefix, prefix);
    assert.equal(run.snapshot().pending, null);
    assert.deepEqual(
      await new InMemoryWorkflowRun(workflow, event, run.snapshot()).step(),
      quarantined,
    );
  }
});

test('lint refuses ambient APIs, external modules and source outside the body', () => {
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
    assert.throws(
      () => compile(body),
      /which no workflow may use|one function body/,
      body,
    );
  }
});

test('the guest has no network, real clock, random or filesystem APIs even without lint', async () => {
  const workflow = raw(`
    for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'Date', 'Temporal',
      'performance', 'crypto', 'process', 'require', 'std', 'os', 'readFile',
      'setTimeout', 'WeakRef', 'FinalizationRegistry', 'Intl']) {
      if (typeof globalThis[name] !== 'undefined') throw new Error(name);
    }
    if (typeof Math.random !== 'undefined') throw new Error('random');
  `);
  assert.deepEqual(await new InMemoryWorkflowRun(workflow, event).step(), {
    kind: 'done',
  });
});

test('invalid JSON and repeated dispatch cannot publish a request', async () => {
  for (const body of [
    'try { sdk.now(); } catch {} sdk.now();',
    `sdk.query(${JSON.stringify(queryId)}, { get recordId() { return event.receiptId; } });`,
    'sdk.sleep(-0);',
  ]) {
    const run: InMemoryWorkflowRun = new InMemoryWorkflowRun(raw(body), event);
    await assert.rejects(run.step(), /invalid or repeated call/);
    assert.equal(run.snapshot().pending, null);
  }
});

test('the guest heap and cooperative CPU budget refuse large allocations and busy loops', async () => {
  await assert.rejects(
    new InMemoryWorkflowRun(
      raw('new ArrayBuffer(8 * 1024 * 1024);'),
      event,
    ).step(),
    /execution failed/,
  );
  await assert.rejects(
    new InMemoryWorkflowRun(raw('while (true) {}'), event).step(),
    /CPU limit exceeded/,
  );
});

test('the supervisor terminates a busy worker before it publishes a partial response', async () => {
  let armed = false;
  let cancelled = false;
  const run = new InMemoryWorkflowRun(
    raw('try { sdk.now(); } catch {} while (true) {}'),
    event,
    undefined,
    {
      cpuMs: 30_000,
      startWatchdog(expire) {
        armed = true;
        const watchdog = setImmediate(expire);
        return () => {
          cancelled = true;
          clearImmediate(watchdog);
        };
      },
    },
  );
  await assert.rejects(run.step(), /watchdog expired/);
  assert.equal(armed, true);
  assert.equal(cancelled, true);
  assert.equal(run.snapshot().pending, null);
});

test('workflow scheduling is opt-in and a failed pass does not stop polling', async () => {
  assert.equal(workflowSchedulerConfig({}), undefined);
  assert.throws(
    () => workflowSchedulerConfig({ NORTH_STAR_WORKFLOW_SCHEDULER: 'on' }),
    /requires a database URL/,
  );
  assert.deepEqual(
    workflowSchedulerConfig({
      NORTH_STAR_WORKFLOW_SCHEDULER: 'on',
      NORTH_STAR_WORKFLOW_WORKER_DATABASE_URL:
        'postgres://north_star_workflow_worker@localhost/postgres',
      NORTH_STAR_WORKFLOW_RUNTIME_DATABASE_URL:
        'postgres://north_star_runtime@localhost/postgres',
    }),
    {
      workerDatabaseUrl:
        'postgres://north_star_workflow_worker@localhost/postgres',
      runtimeDatabaseUrl: 'postgres://north_star_runtime@localhost/postgres',
    },
  );
  const next = Promise.withResolvers<void>();
  let failures = 0;
  let polls = 0;
  const stop = superviseWorkflowPolls(
    {
      async poll() {
        polls++;
        if (polls === 1) throw new Error('test poll failure');
        next.resolve();
      },
    },
    () => {
      failures++;
    },
    0,
  );
  const deadline = setTimeout(
    () => next.reject(new Error('scheduler did not resume')),
    1_000,
  );
  try {
    await next.promise;
  } finally {
    clearTimeout(deadline);
    await stop();
  }
  assert.equal(failures, 1);
  assert.equal(polls, 2);
});

test('Booking registers a bounded sweep and a failed job leaves the next worker runnable', async (t) => {
  const calls: unknown[] = [];
  t.mock.method(
    Pool.prototype,
    'query',
    async (sql: string, args: unknown[]) => {
      // A company's programs are open here, as in every demo.
      if (sql.includes('platform.programs_here()')) {
        calls.push('the word');
        return { rows: [{ open: true, signs: false }] };
      }
      calls.push([sql, args]);
      throw new Error('sweep unavailable');
    },
  );
  t.mock.method(PostgresWorkflowConsumer.prototype, 'scopes', async () => {
    calls.push('workflow');
    return [];
  });
  const scheduler = startWorkflowScheduler(
    {
      workerDatabaseUrl:
        'postgres://north_star_workflow_worker@localhost/postgres',
      runtimeDatabaseUrl: 'postgres://north_star_runtime@localhost/postgres',
    },
    () => {
      calls.push('reported');
    },
    [registerBookingDueWork],
    [],
  );
  await scheduler.close();
  assert.deepEqual(calls, [
    ['SELECT platform.booking_sweep_due($1)', [16]],
    'reported',
    'the word',
    'workflow',
  ]);
});

test('workflow verification derives the complete Tier B relation and ownership closure', () => {
  const receipt = 'northstar.app:entity.goods_receipt';
  const child = 'northstar.app:entity.custom_child';
  const indirect = 'northstar.app:entity.custom_indirect';
  const inspection = 'northstar.app:entity.custom_inspection';
  const capabilityTarget = 'northstar.app:entity.custom_capability_target';
  const capability = 'northstar.app:operation.capability_transition';
  const entities = [receipt, child, indirect, inspection, capabilityTarget].map(
    (entityId) => ({
      entityId,
      consumerWriterRoots: {
        readerQueryIds: [],
        writerOperationIds: entityId === capabilityTarget ? [capability] : [],
      },
    }),
  );
  const dependencies = workflowTierBDependencies(
    {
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
    },
    new Set([capability]),
  );

  assert.deepEqual(
    [...dependencies].sort(),
    [receipt, child, indirect, capabilityTarget].sort(),
  );
});

test('both sandbox requests discard serving credentials and cannot open the connector key', async (t) => {
  const { fork } = await import('node:child_process');
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { compileInSandbox } =
    await import('../../packages/customization/src/sandbox.js');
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
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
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
    launch(path: string, argv: readonly string[], env: NodeJS.ProcessEnv) {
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
  const result = await verifyWorkflowBundle(
    view,
    { queries: [], operations: [] },
    {
      body: 'sdk.now();',
      fixtures: [{ event, effects: [{ call: { kind: 'now' }, result: day }] }],
    },
    options,
  );
  assert.deepEqual(result.journals, [
    [{ request: '{"kind":"now"}', result: JSON.stringify(day) }],
  ]);
  const { serializeRelease } =
    await import('../../packages/customization/src/release-envelope.js');
  const compiled = await compileInSandbox(
    {
      chain: [],
      base: {},
      acknowledgement: { packageId: 'party', entries: [] },
      tip: serializeRelease({
        compiled: fixtureRelease,
        normalizedDefinitionBytes: partyDefinitionBytes(
          compilePartyFixture().definition,
        ),
      }),
    },
    options,
  );
  assert.equal(compiled.status, 'compiled');
  assert.equal(launches, 2);
});

test('the parent kills an unfinished workflow draft at its verification deadline', async () => {
  const { fork } = await import('node:child_process');
  let exitSignal: Promise<NodeJS.Signals | null> | undefined;
  const limits: number[] = [];
  await assert.rejects(
    verifyWorkflowBundle(
      view,
      { queries: [], operations: [] },
      { body: 'for (;;) {}', fixtures: [{ event, effects: [] }] },
      {
        launch(path, argv, env) {
          const child = fork(path, [], {
            env,
            execArgv: [...argv],
            serialization: 'advanced',
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          });
          exitSignal = new Promise((resolve) =>
            child.once('exit', (_code, signal) => resolve(signal)),
          );
          return child;
        },
        startTimer(milliseconds, expire) {
          limits.push(milliseconds);
          queueMicrotask(expire);
          return () => undefined;
        },
      },
    ),
    {
      code: 'SANDBOX_TIMED_OUT',
      message: 'The workflow draft took too long to verify.',
    },
  );
  assert.equal(await exitSignal, 'SIGKILL');
  // The whole limit, and the third of it in which the process must come up.
  assert.deepEqual(limits, [30_000, 10_000]);
});

test('workflow review traces the exact site even when both branches call the same method', async () => {
  const body =
    'if (event.receiptId === event.eventId) { sdk.now(); } else { for (let i=0;i<1;i++) sdk.now(); }';
  const mocked = { call: { kind: 'now' }, result: day };
  const grants = { queries: [queryId], operations: [] };
  const verified = await verifyWorkflowBundle(view, grants, {
    body,
    fixtures: [{ event, effects: [mocked] }],
  });
  const { renderWorkflowReview } =
    await import('../../packages/postgres-provider/src/workflow-review.js');
  const workflow = WorkflowDefinitionSchema.parse({
    schemaVersion: 'v6',
    workflowId: 'review',
    trigger: 'goodsReceiptPosted' as const,
    bodyDigest: '1'.repeat(64),
    grants,
  });
  const render = (source: string) =>
    renderWorkflowReview(
      workflow,
      source,
      verified,
      new Map([[queryId, 'Party search']]),
      new Set(),
    );
  const review = render(body);
  assert.deepEqual(verified.coverage, [[1]]);
  assert.equal(
    review.text.match(/Reads the current time without asking/g)?.length,
    1,
  );
  assert.match(review.text, /now \(conditional\) · not shown in any test/);
  assert.match(review.text, /now \(conditional\) \(in a loop\)\n/);
  assert.match(review.text, /Party search — declared but never called/);
  assert.ok(review.text.endsWith(body));
  assert.deepEqual(render(body), review);
  assert.notEqual(render(body + '\n').digest, review.digest);
});

test('WORDS-PLAIN: a workflow that fills in what an act asks a person for reads that, by its line', () => {
  assert.throws(
    () => compile("sdk.now();\nconst given = { arguments: { note: 'x' } };"),
    {
      message:
        'Line 2 of the workflow fills in “arguments”. What an action asks for is filled in by the person who says yes to it, never by a workflow. Take “arguments” out of that line.',
    },
  );
  assert.throws(() => compile('sdk.now();\n\nfetch("x");'), {
    message:
      'Line 3 of the workflow uses “fetch”, which no workflow may use: it does only what its own steps offer. Take it out, or use a step instead.',
  });
});

test('workflow review lint requires every SDK access to be a direct call', () => {
  for (const body of [
    'const alias=sdk; alias.now();',
    'const f=sdk.now; f();',
    'const {now}=sdk; now();',
    "sdk['now']();",
    'sdk.now.call(null);',
  ]) {
    assert.throws(() => compile(body), /which no workflow may use/);
  }
});

test('parsed trivia refuses compiler suppression after interpolated templates', () => {
  const current = generateWorkflowSdk(view, { operations: [], queries: [] });
  for (const directive of ['@ts-ignore', '@ts-expect-error', '@ts-nocheck']) {
    assert.throws(
      () =>
        compileWorkflowBody(
          'const text = `${event.eventId}`;\n// ' +
            directive +
            '\nconst wrong: number = text;',
          current,
        ),
      /compiler suppression/,
    );
  }
  // A declaration drift must never re-enable this removed call in v2.
  assert.throws(
    () =>
      compileWorkflowBody("sdk.waitForEvent('goodsReceiptPosted', 1);", {
        ...current,
        declarations: sdk.declarations,
      }),
    RemovedWorkflowAction,
  );
});

test('SDK call sites refuse spread arguments including an approval target', () => {
  const current = generateWorkflowSdk(view, {
    operations: [operationId],
    queries: [],
  });
  for (const body of [
    `sdk.requestApproval(...(['review', ${JSON.stringify(operationId)}, { recordId: event.receiptId, values: ${JSON.stringify(recordValues)} }] as const));`,
    'sdk.now(...([] as const));',
  ])
    assert.throws(() => compileWorkflowBody(body, current), /spread arguments/);
});

test('approval summaries reject control characters and render as one JSON-quoted line', async () => {
  const grants = { operations: [operationId], queries: [] };
  const current = generateWorkflowSdk(view, grants);
  const request = {
    kind: 'requestApproval',
    summary: 'Review "A"',
    operationId,
    input: { recordId: event.receiptId, values: recordValues },
  };
  assert.deepEqual(current.admitCall(request), request);
  for (const control of [
    '\n',
    '\r',
    '\t',
    '\u0000',
    '\u0085',
    '\u2028',
    '\u2029',
  ]) {
    assert.throws(
      () =>
        current.admitCall({
          ...request,
          summary: 'review' + control + 'Test 2',
        }),
      /control characters/,
    );
  }
  const { renderWorkflowReview } =
    await import('../../packages/postgres-provider/src/workflow-review.js');
  const review = renderWorkflowReview(
    WorkflowDefinitionSchema.parse({
      schemaVersion: 'v6',
      workflowId: 'review',
      trigger: 'goodsReceiptPosted',
      bodyDigest: '1'.repeat(64),
      grants,
    }),
    '',
    {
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
            request: canonicalize({
              ...request,
              summary: 'Review "A"\nTest 2\u2028next',
            }),
            result: 'true',
          },
        ],
      ],
    },
    new Map([[operationId, 'Create']]),
    new Set(),
  );
  assert.ok(
    review.text
      .split('\n')
      .includes(
        'Asks a person to approve "Review \\"A\\"\\nTest 2\\u2028next" (Create).',
      ),
  );
});

test('v2 drops event waits and caps sleep while a v1 pin retains both contracts', async () => {
  const grants = { operations: [], queries: [] };
  const current = generateWorkflowSdk(view, grants);
  const previous = generateWorkflowSdk(
    view,
    grants,
    LEGACY_WORKFLOW_SDK_VERSION,
  );
  const { createHash } = await import('node:crypto');
  // Both v1 declaration pins with empty grants, as emitted at 0a9f7ca5.
  assert.equal(
    createHash('sha256').update(previous.declarations).digest('hex'),
    '833fdd0dfe7dc1c1a9327d812d79ae5837a8a0b3cd45cbf282e7cc7cb83d6a60',
  );
  assert.equal(
    createHash('sha256')
      .update(
        generateWorkflowSdk(view, grants, LEGACY_WORKFLOW_SDK_VERSION, true)
          .declarations,
      )
      .digest('hex'),
    '63b619366345e2031f95cf98c509bc18761d28c03729e08637cb23f85dce26c0',
  );
  const body =
    "if (event.receiptId === event.eventId) sdk.waitForEvent('goodsReceiptPosted', 1);";
  assert.doesNotMatch(current.declarations, /waitForEvent/);
  assert.doesNotThrow(() =>
    compileWorkflowBody("const label = '// @ts-ignore';", current),
  );
  assert.throws(
    () => compileWorkflowBody('// @ts-ignore\n' + body, current),
    /compiler suppression/,
  );
  assert.match(current.declarations, /90 days/);
  assert.throws(() => compileWorkflowBody(body, current), /waitForEvent/);
  assert.throws(
    () =>
      compileWorkflowBody(
        "const wait = sdk.waitForEvent; wait('goodsReceiptPosted', 1);",
        current,
      ),
    RemovedWorkflowAction,
  );
  const wait = {
    kind: 'waitForEvent',
    eventType: 'goodsReceiptPosted',
    timeoutMs: 1,
  };
  assert.throws(() => current.admitCall(wait), /external-event waits/);
  const cap = 90 * 24 * 60 * 60 * 1000;
  assert.deepEqual(current.admitCall({ kind: 'sleep', milliseconds: cap }), {
    kind: 'sleep',
    milliseconds: cap,
  });
  assert.throws(
    () => current.admitCall({ kind: 'sleep', milliseconds: cap + 1 }),
    /90 days/,
  );
  assert.deepEqual(
    previous.admitCall({ kind: 'sleep', milliseconds: cap + 1 }),
    { kind: 'sleep', milliseconds: cap + 1 },
  );
  assert.deepEqual(previous.admitCall(wait), wait);
  const result = await verifyRetainedWorkflow(
    view,
    { workflowId: 'old-wait', grants },
    {
      body,
      authoredBy: event.eventId,
      fixtures: [{ event, effects: [] }],
      executable: compileWorkflowBody(body, previous).executable,
    },
  );
  assert.deepEqual(result, {
    code: 'REMOVED_ACTION',
    subject: 'old-wait',
    expected: 'waitForEvent',
    observed: null,
  });
});

test('a CPU overrun retries once; a watchdog kill has its own evidence', async () => {
  const controls: string[] = [];
  let count = 0;
  assert.equal(
    await retryWorkflowStep(
      async () => {
        if (++count === 1) throw new WorkflowCpuLimit();
        return 'done';
      },
      (s) => controls.push(s),
    ),
    'done',
  );
  assert.deepEqual(controls, ['attempt-1-cpu-limit', 'attempt-2-completed']);
  controls.length = 0;
  await assert.rejects(
    retryWorkflowStep(
      async () => {
        throw new WorkflowWatchdogExpired();
      },
      (s) => controls.push(s),
    ),
    /watchdog/,
  );
  assert.deepEqual(controls, [
    'attempt-1-host-watchdog',
    'attempt-2-host-watchdog',
  ]);
});

test('a workflow review gesture binds the observed release fence, draft and rendered bytes', async () => {
  const { workflowReviewDecision } =
    await import('../../packages/postgres-provider/src/workflow-review.js');
  const pointer = { releaseId: 'release', pointerId: 'pointer', fence: 1 };
  const shown = workflowReviewDecision('draft', 'digest', pointer);
  assert.notEqual(
    shown,
    workflowReviewDecision('draft', 'digest', { ...pointer, fence: 3 }),
  );
  assert.notEqual(shown, workflowReviewDecision('other', 'digest', pointer));
  assert.notEqual(shown, workflowReviewDecision('draft', 'other', pointer));
});

test('the parent refuses a passed verification response missing the requested journal', async () => {
  const { fork } = await import('node:child_process');
  await assert.rejects(
    verifyWorkflowBundle(
      view,
      { operations: [], queries: [] },
      {
        body: 'sdk.now();',
        fixtures: [
          { event, effects: [{ call: { kind: 'now' }, result: day }] },
        ],
      },
      {
        launch: (_path, _argv, env) =>
          fork('unused', [], {
            env,
            execArgv: [
              '-e',
              `process.on('message',({protocol}) => process.send({protocol,response:JSON.stringify({status:'passed',executable:'function run(){}',journals:[],coverage:[],sites:[]})}));`,
            ],
            stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
          }),
      },
    ),
    /mismatched fixture journal/,
  );
});

test('review uses each of the first five journals in order', async () => {
  const { renderWorkflowReview } =
    await import('../../packages/postgres-provider/src/workflow-review.js');
  const sites = [
    {
      method: 'sleep' as const,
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
        request: canonicalize({ kind: 'sleep', milliseconds: d * 86400000 }),
        result: 'null',
      },
    ]),
  };
  const workflow = {
    schemaVersion: 'v6' as const,
    workflowId: 'delay',
    trigger: 'goodsReceiptPosted' as const,
    bodyDigest: '1'.repeat(64),
    grants: { queries: [], operations: [] },
  };
  const review = renderWorkflowReview(
    workflow,
    'sdk.sleep(1);',
    model,
    new Map(),
    new Set(),
  );
  assert.deepEqual(
    review.text.split('\n').filter((line) => line.startsWith('Waits ')),
    [
      'Waits 1 day without asking.',
      ...days.slice(1, 5).map((d) => `Waits ${d} days without asking.`),
    ],
  );
});

test('retained workflow replay uses the proposed catalog for the same stored body', async () => {
  const { createHash, randomUUID } = await import('node:crypto');
  const context = trustedContextForRequestRuntimeView(view);
  const body = "sdk.waitForEvent('goodsReceiptPosted', 1);";
  const bundle = Buffer.from(
    canonicalize({
      authoredBy: context.principalId,
      body,
      executable: compileWorkflowBody(body, sdk).executable,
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
    }),
  );
  // Only the unchanged pointer and workflow blob are read from storage.
  // The proposed release supplies the query contract on this read-only path.
  const client = {
    async query(sql: string) {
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
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const binding = WorkflowDefinitionSchema.parse({
    schemaVersion: 'v6',
    workflowId: 'inspect-party',
    trigger: 'goodsReceiptPosted',
    bodyDigest: createHash('sha256').update(bundle).digest('hex'),
    grants: { queries: [queryId], operations: [] },
  });
  const id = randomUUID() as MintedUuid;
  assert.equal(
    (
      await checkRetainedWorkflowReplay(pool, context, fixtureRelease, id, [
        binding,
      ])
    )?.code,
    'REMOVED_ACTION',
  );
  const missing = await checkRetainedWorkflowReplay(
    pool,
    context,
    compilePartyFixture().empty,
    id,
    [binding],
  );
  assert.equal(missing?.code, 'WORKFLOW_FIXTURE_FAILED');
  assert.equal(
    missing?.observed,
    'Workflow query grant does not resolve: ' + queryId,
  );
});

test('a workflow that passed for an earlier release rests when its examples no longer do; a new one is refused', async () => {
  const { createHash, randomUUID } = await import('node:crypto');
  const context = trustedContextForRequestRuntimeView(view);
  const bundle = Buffer.from(
    canonicalize({
      authoredBy: context.principalId,
      body: "sdk.waitForEvent('goodsReceiptPosted', 1);",
      executable: 'none',
      fixtures: [{ event, effects: [] }],
    }),
  );
  const binding = {
    ...WorkflowDefinitionSchema.parse({
      schemaVersion: 'v6',
      workflowId: 'inspect-party',
      trigger: 'goodsReceiptPosted',
      bodyDigest: createHash('sha256').update(bundle).digest('hex'),
      grants: { queries: [], operations: [] },
    }),
    sdkDigest: 'c'.repeat(64),
  };
  const client = (before: boolean, evidence: Buffer | null = null) =>
    ({
      query: (sql: string) =>
        Promise.resolve({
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
    }) as unknown as PoolClient;
  assert.deepEqual(
    await verifyWorkflowDefinitions(client(true), context, view, [binding]),
    [{ binding, rests: true }],
  );
  await assert.rejects(
    verifyWorkflowDefinitions(client(false), context, view, [binding]),
  );
  // It is let through by evidence that says it rests, never without any.
  const declared = [
    context,
    randomUUID() as MintedUuid,
    'd'.repeat(64),
    [binding],
  ] as const;
  const rests = (of: object) =>
    Buffer.from(canonicalize({ kind: 'workflowRests', binding: of } as never));
  await assertWorkflowEvidence(client(true, rests(binding)), ...declared);
  for (const evidence of [
    null,
    rests({ ...binding, bodyDigest: 'e'.repeat(64) }),
  ])
    await assert.rejects(
      assertWorkflowEvidence(client(true, evidence), ...declared),
      /evidence is incomplete/u,
    );
});
