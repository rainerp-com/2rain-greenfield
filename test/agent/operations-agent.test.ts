import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { measureParity } from './proof-metrics.js';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import test from 'node:test';

import {
  OPERATIONS_AGENT_TOOL_IDS,
  PROJECTION_FAMILY_IDS,
  type CompileSuccess,
} from '../../packages/compiler/src/index.js';
import { task3AnswerFailures } from './answer-rules.js';
import { OPERATION_CATALOG_PAYLOAD_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  businessDayAt,
  keyFromFile,
  OperationsAgentSession,
  loadModelKey,
  OPERATIONS_AGENT_TOOLS,
  runOperationsAgent,
  SpendMeter,
  type ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import type {
  DeedFacts,
  DeedKeeper,
} from '../../packages/operations-agent/src/session.js';

import { randomUUID } from 'node:crypto';

import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  compileOpenItems,
  ISSUE_NOTE,
  ISSUE_RECEIPT,
  NOTE,
  openItemAuthored,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  assistantRoute,
  DEFAULT_ANTHROPIC_MODEL,
  SONNET_MODEL,
} from '../../packages/operations-agent/src/anthropic-model.js';

test('the measured create route is independent of the module and honours overrides', () => {
  assert.deepEqual(assistantRoute('Create a delivery slip named Ridge.'), {
    modelId: SONNET_MODEL,
    effort: 'low',
  });
  for (const text of ['What is its name?', 'Create a slip then post it.'])
    assert.deepEqual(assistantRoute(text), {
      modelId: DEFAULT_ANTHROPIC_MODEL,
      effort: 'high',
    });
  assert.deepEqual(assistantRoute('Create a slip.', 'chosen'), {
    modelId: 'chosen',
    effort: 'high',
  });
});

const PLANTED = 'sk-planted-test-value-0123456789';

test('the model sees exactly the compiled five tools, in order', () => {
  assert.deepEqual(
    OPERATIONS_AGENT_TOOLS.map((tool) => tool.name),
    [...OPERATIONS_AGENT_TOOL_IDS],
  );
  for (const tool of OPERATIONS_AGENT_TOOLS) {
    const schema = JSON.stringify(tool.inputSchema);
    for (const owned of [
      'tenant',
      'principal',
      'permission',
      'handler',
      'table',
      'legalEntityId',
    ])
      assert.doesNotMatch(
        schema,
        new RegExp(`"${owned}`, 'u'),
        `${tool.name} exposes ${owned}`,
      );
  }
});

test('a key comes from the environment first, then exactly one name in the file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-keys-'));
  const file = join(directory, '.env');
  await writeFile(
    file,
    `OTHER_SECRET=nope\r\nCLUADE_API_KEY=${PLANTED}\r\nOPENAI_API_KEY="${PLANTED}-o"\r\n`,
  );
  assert.equal(keyFromFile(`A=1\r\nB=2\r\n`, 'B'), '2');
  const fromFile = await loadModelKey('anthropic', {
    NORTH_STAR_AGENT_KEY_FILE: file,
  });
  assert.equal(fromFile.reveal(), PLANTED);
  assert.equal(
    (
      await loadModelKey('openai', { NORTH_STAR_AGENT_KEY_FILE: file })
    ).reveal(),
    `${PLANTED}-o`,
  );
  const fromEnvironment = await loadModelKey('anthropic', {
    ANTHROPIC_API_KEY: 'from-environment',
    NORTH_STAR_AGENT_KEY_FILE: file,
  });
  assert.equal(fromEnvironment.reveal(), 'from-environment');
  // Printing a key, by any route, shows nothing of it.
  for (const shown of [
    String(fromFile),
    JSON.stringify({ fromFile }),
    inspect(fromFile),
    `${fromFile}`,
  ])
    assert.doesNotMatch(shown, /planted/u);
});

test('a missing key names the variable and echoes no line of the file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-keys-'));
  const file = join(directory, '.env');
  await writeFile(file, `OPENAI_API_KEY=${PLANTED}\r\nCLUADE_API_KEY=\r\n`);
  await assert.rejects(
    loadModelKey('anthropic', { NORTH_STAR_AGENT_KEY_FILE: file }),
    (error: Error) => {
      assert.match(error.message, /CLUADE_API_KEY/u);
      assert.doesNotMatch(error.message, /planted/u);
      return true;
    },
  );
  await assert.rejects(
    loadModelKey('anthropic', {}),
    /NORTH_STAR_AGENT_KEY_FILE/u,
  );
  await assert.rejects(
    loadModelKey('anthropic', {
      NORTH_STAR_AGENT_KEY_FILE: join(directory, 'absent'),
    }),
    (error: Error) => !error.message.includes(directory),
  );
});

test('the run stops at the spend cap before the next model call', async () => {
  let calls = 0;
  const model: ModelAdapter = {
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
  } as unknown as OperationsAgentSession;
  // Each call costs 0.1 * 4 + 0.01 * 20 = 0.6 USD; the cap is 1 USD.
  const meter = new SpendMeter(
    { input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 },
    1,
  );
  const result = await runOperationsAgent({
    model,
    session,
    request: 'loop',
    meter,
  });
  assert.equal(result.stop, 'spend-cap');
  assert.equal(calls, 2);
  assert.ok(Math.abs(result.usd - 1.2) < 1e-9);
});

test('a provider error that echoes the key never carries it outward', async () => {
  const { createServer } = await import('node:http');
  const { anthropicModel, ModelKey } =
    await import('../../packages/operations-agent/src/index.js');
  const server = createServer((request, response) => {
    response.writeHead(401, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        type: 'error',
        error: {
          type: 'authentication_error',
          message: `invalid x-api-key ${String(request.headers['x-api-key'])}`,
        },
      }),
    );
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const address = server.address() as { port: number };
    const model = anthropicModel({
      key: new ModelKey(PLANTED),
      baseURL: `http://127.0.0.1:${String(address.port)}`,
    });
    await assert.rejects(
      model.next({
        system: 's',
        tools: OPERATIONS_AGENT_TOOLS,
        conversation: [{ role: 'user', text: 'hi' }],
      }),
      (error: Error) => {
        assert.match(error.name, /AnthropicAPIError\(401\)/u);
        assert.doesNotMatch(
          `${error.name} ${error.message} ${String(error.stack)}`,
          /planted/u,
        );
        return true;
      },
    );
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});

const EDMONTON = {
  timeZone: 'America/Edmonton',
  businessDayBoundary: '00:00:00',
};

test('the business date is the day in the tenant time zone, not UTC', () => {
  // 05:30Z is 23:30 the evening before in Edmonton (UTC-6 all year since
  // IANA 2026c; it was 22:30 at the old UTC-7).
  assert.equal(
    businessDayAt(new Date('2026-11-17T05:30:00Z'), EDMONTON).date,
    '2026-11-16',
  );
  assert.equal(
    businessDayAt(new Date('2026-11-17T07:00:00Z'), EDMONTON).asDateTime,
    '2026-11-17T00:00:00.000Z',
  );
  // A 06:00 boundary: 03:00 local still belongs to the previous business day.
  assert.equal(
    businessDayAt(new Date('2026-11-17T10:00:00Z'), {
      ...EDMONTON,
      businessDayBoundary: '06:00:00',
    }).date,
    '2026-11-16',
  );
  // Daylight saving: July is UTC-6, so 05:30Z is still the evening before.
  assert.equal(
    businessDayAt(new Date('2026-07-01T05:30:00Z'), EDMONTON).date,
    '2026-06-30',
  );
  assert.equal(
    businessDayAt(new Date('2026-07-01T06:30:00Z'), EDMONTON).date,
    '2026-07-01',
  );
});

/** A session over a hand-made pinned view: no database, no operations. */
function contextSession(surfaces: unknown[]) {
  const view = {
    principalId: 'p',
    entryPolicyVersion: '1',
    release: { releaseId: 'r' },
    projections: {
      agent: { payload: { operations: [], queries: [], toolIds: [] } },
      operation: {
        payload: {
          kind: 'operationCatalogPayload',
          schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
          operations: [],
        },
      },
      query: { payload: { queries: [] } },
      surface: { payload: { surfaces } },
    },
  };
  return new OperationsAgentSession({
    immediateEdits: firstPartyImmediateEdits(),
    runtime: {
      entry: {
        run: (_request: unknown, work: (v: unknown) => unknown) => work(view),
      },
    } as never,
    personHeaders: {},
    companyId: 'c',
    businessCalendar: EDMONTON,
    clock: () => new Date('2026-11-17T05:30:00Z'),
    approve: () => Promise.resolve(false),
  });
}

test('context carries the business date and the declared default currency', async () => {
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
  const context = declared.content as {
    today: { date: string; asDateTime: string; now: string; timeZone: string };
    currency: { default: string | null; offered: string[] };
  };
  assert.equal(context.today.date, '2026-11-16');
  assert.equal(context.today.asDateTime, '2026-11-16T00:00:00.000Z');
  assert.equal(context.today.timeZone, 'America/Edmonton');
  assert.equal(context.today.now, '2026-11-17T05:30:00.000Z');
  assert.equal(context.currency.default, 'CAD');
  assert.equal(
    (context as unknown as { formDefaults: { values: Record<string, string> } })
      .formDefaults.values.invoice_method,
    'northstar.app:option.customer_payment_method_eft',
  );
  assert.deepEqual(context.currency.offered, ['CAD', 'USD']);
});

test('a release that declares no currency gives the agent none to use', async () => {
  const absent = await contextSession([]).call('erp_discover', {
    mode: 'context',
  });
  const context = absent.content as { currency: { default: string | null } };
  assert.equal(context.currency.default, null);
  assert.match(JSON.stringify(absent.content), /do not invent one/u);
  assert.doesNotMatch(JSON.stringify(context.currency), /CAD|USD|EUR/u);
});

test('task 3 rule v2: a paid invoice may be named as paid, never as unpaid', () => {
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
    assert.deepEqual(task3AnswerFailures(answer, context), [], answer);
  assert.ok(
    task3AnswerFailures(
      'Unpaid: INV-000001, INV-000002, INV-000003. Total 52.50.',
      context,
    ).length > 0,
  );
  assert.ok(
    task3AnswerFailures('INV-000002 and INV-000003 are unpaid.', context).some(
      (failure) => /52.5/u.test(failure),
    ),
  );
});

test('switching model prices retains the spend, including subsequent expensive turns', () => {
  const original = new SpendMeter(
    { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    1,
  );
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
  assert.equal(original.usd, 0.4);
  assert.equal(original.outputBudget(130_000), 0);
  original.charge({
    inputTokens: 150_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  });
  assert.equal(fast.exhausted(), true);
});

test('module parity uses within-task spread and requires three timed attempts on every declaration', () => {
  const declarations = [
    { id: 1, group: 'first-party' },
    { id: 2, group: 'generated' },
    { id: 3, group: 'first-party' },
    { id: 4, group: 'generated' },
  ] as const;
  const rows = declarations.flatMap(({ id }) =>
    [1, 2, 3].map((attempt) => {
      const seconds = (id <= 2 ? 1 : 20) + attempt;
      return {
        task: id,
        attempt,
        pass: true,
        timing: { cardSeconds: seconds, elapsedSeconds: seconds + 2 },
      };
    }),
  );
  const shifted = (card: number, elapsed: number) =>
    rows.map((r) =>
      r.task % 2
        ? r
        : {
            ...r,
            timing: {
              cardSeconds: r.timing.cardSeconds + card,
              elapsedSeconds: r.timing.elapsedSeconds + elapsed,
            },
          },
    );
  const within = measureParity(declarations, shifted(1, 1));
  assert.deepEqual(within.spread, { card: 1, elapsed: 1 });
  assert.equal(within.pass, true);
  assert.equal(measureParity(declarations, shifted(1.1, 1)).pass, false);
  assert.equal(measureParity(declarations, shifted(0, 1.1)).pass, false);
  assert.equal(measureParity(declarations, rows.slice(1)).pass, false);
  assert.equal(
    measureParity(
      declarations,
      rows.map((r, i) => (i === 3 ? { ...r, pass: false } : r)),
    ).pass,
    false,
  );
  assert.equal(
    measureParity(
      declarations,
      rows.map((r, i) =>
        i ? r : { ...r, timing: { cardSeconds: null, elapsedSeconds: 2 } },
      ),
    ).pass,
    false,
  );
});

// ---- AI-RELY-1 task 0: replayed reasoning follows only its own prefix ----

function reasoningModel(seen: unknown[][]): ModelAdapter {
  return {
    modelId: 'reasoning-fake',
    next: ({ conversation }) => {
      seen.push(
        conversation.flatMap((entry) =>
          entry.role === 'assistant' && Array.isArray(entry.providerContent)
            ? (entry.providerContent as { type: string }[]).map((b) => b.type)
            : [],
        ),
      );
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
} as unknown as OperationsAgentSession;
const preamble = (map: string) => ({ businessMap: map, turnContext: '' });

test('reasoning is replayed unchanged while the system prompt is the one it followed', async () => {
  const seen: unknown[][] = [];
  const model = reasoningModel(seen);
  const meter = new SpendMeter(PRICES_FREE, 10);
  const first = await runOperationsAgent({
    model,
    session: quietSession,
    meter,
    request: 'one',
    preamble: preamble('## customer'),
  });
  await runOperationsAgent({
    model,
    session: quietSession,
    meter,
    request: 'two',
    preamble: preamble('## customer'),
    history: first.conversation,
    historySystem: first.system,
  });
  assert.deepEqual(seen[1], ['thinking', 'text']);
});

test('a rebuilt system prompt replays the history without its reasoning', async () => {
  const seen: unknown[][] = [];
  const model = reasoningModel(seen);
  const meter = new SpendMeter(PRICES_FREE, 10);
  const first = await runOperationsAgent({
    model,
    session: quietSession,
    meter,
    request: 'one',
    preamble: preamble('## customer'),
  });
  // A release change: the business map, and so the system prompt, differ.
  const second = await runOperationsAgent({
    model,
    session: quietSession,
    meter,
    request: 'two',
    preamble: preamble('## customer\n## customer_note'),
    history: first.conversation,
    historySystem: first.system,
  });
  assert.deepEqual(seen[1], ['text'], 'no stale reasoning block is sent');
  assert.notEqual(second.system, first.system);
  // The kept turn's words survive; only the reasoning block is gone.
  const replayed = second.conversation[1];
  assert.equal(replayed?.role, 'assistant');
  // A history of unknown origin is replayed without reasoning too.
  await runOperationsAgent({
    model,
    session: quietSession,
    meter,
    request: 'three',
    preamble: preamble('## customer\n## customer_note'),
    history: second.conversation,
  });
  assert.deepEqual(seen[2], ['text', 'text']);
});

test('history cut from the front keeps no reasoning made after the cut turns', async () => {
  const seen: unknown[][] = [];
  const model = reasoningModel(seen);
  const signed = {
    role: 'assistant' as const,
    text: 'earlier',
    toolCalls: [],
    providerContent: [
      { type: 'thinking', thinking: '', signature: 'signed' },
      { type: 'text', text: 'earlier' },
    ],
  };
  const system = (
    await runOperationsAgent({
      model: reasoningModel([]),
      session: quietSession,
      meter: new SpendMeter(PRICES_FREE, 10),
      request: 'probe',
    })
  ).system;
  // The first exchange is too large to replay under this cap; the second
  // exchange is kept, and its reasoning followed the first.
  const meter = new SpendMeter(
    { input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 },
    0.07,
  );
  const run = await runOperationsAgent({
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
  assert.equal(run.stop, 'answered');
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0], ['text'], 'the kept turn lost its reasoning');
  assert.deepEqual(run.conversation[0], { role: 'user', text: 'two' });
});

const PRICES_FREE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

// OPEN-ITEM-TARGET-AGENT-1: the reviewed issue that also applies one existing
// credit, on the tenant-named fixture compiled in memory. Only the gateways
// are stubbed: they record what the agent sends and answer as the server's
// review does. No database, grant or policy is exercised here.
const targetIssueWorld = (() => {
  let compiled: CompileSuccess | undefined;
  return () => {
    if (!compiled) {
      const fixture = openItemAuthored({ posting: true });
      fixture.authored.openItemApplications[0].targetIssue = {
        operationId: ISSUE_NOTE,
      };
      const result = compileOpenItems(fixture.authored, fixture.bindings);
      assert.equal(result.status, 'compiled');
      compiled = result as CompileSuccess;
    }
    const bundle = compiled;
    const projection = (familyId: string) => ({
      ...bundle.bundle.releaseManifest.projections.find(
        (entry) => entry.familyId === familyId,
      )!,
      payload: projectionPayload<ImmutableJsonValue>(bundle, familyId as never),
    });
    const view = {
      principalId: 'test-principal',
      projections: {
        agent: projection(PROJECTION_FAMILY_IDS.agentDiscovery),
        catalog: projection(PROJECTION_FAMILY_IDS.semanticModel),
        operation: projection(PROJECTION_FAMILY_IDS.operationCatalog),
        query: projection(PROJECTION_FAMILY_IDS.queryCatalog),
        surface: projection(PROJECTION_FAMILY_IDS.surfaceManifest),
      },
      release: {
        contentHash: bundle.releaseRoot,
        releaseId: `release-${bundle.releaseRoot.slice(0, 12)}`,
      },
    } as unknown as RequestRuntimeView;
    const operations = (
      view.projections.operation.payload as unknown as {
        operations: { operationId: string; readBackQueryId: string }[];
      }
    ).operations;
    const readBack = (operationId: string) =>
      operations.find((op) => op.operationId === operationId)!.readBackQueryId;
    const records = new Map<
      string,
      { entityId: string; revision: number; values: Record<string, unknown> }
    >();
    const prepared: unknown[][] = [];
    const invoked: Record<string, unknown>[] = [];
    let sourceRevisionNow: number | undefined;
    const runtime = {
      entry: {
        run: (_request: unknown, work: (v: unknown) => unknown) => work(view),
      },
      queryGateway: {
        invoke: (
          _view: unknown,
          request: { queryId: string; arguments: { recordId?: string } },
        ) => {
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
        prepareIssueConfirmation: (...args: unknown[]) => {
          prepared.push(args.slice(1));
          const [, , recordId, , application] = args as [
            unknown,
            string,
            string,
            string,
            { source: string; sourceRevision: number; applicationId: string }?,
          ];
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
                expectedRevision: records.get(recordId)!.revision,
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
        invoke: (_view: unknown, request: Record<string, unknown>) => {
          invoked.push(request);
          return Promise.reject(new Error('stop after the first invoke'));
        },
      },
    };
    const presented: Record<string, unknown>[] = [];
    const session = (
      options: {
        approve?: boolean;
        aiEmployee?: unknown;
        keeper?: DeedKeeper;
      } = {},
    ) =>
      new OperationsAgentSession({
        immediateEdits: firstPartyImmediateEdits(),
        runtime: runtime as never,
        personHeaders: {},
        companyId: randomUUID(),
        businessCalendar: EDMONTON,
        clock: () => new Date('2026-11-17T05:30:00Z'),
        ...(options.aiEmployee
          ? { aiEmployee: options.aiEmployee as never }
          : {}),
        ...(options.keeper ? { keeper: options.keeper } : {}),
        approve: (plan) => {
          presented.push(plan as unknown as Record<string, unknown>);
          return Promise.resolve(options.approve ?? true);
        },
      });
    const seed = (entityId: string, revision: number, values = {}) => {
      const id = randomUUID();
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
      setSourceRevisionNow: (value: number | undefined) => {
        sourceRevisionNow = value;
      },
    };
  };
})();

const lookUp = async (
  session: OperationsAgentSession,
  queryId: string,
  recordId: string,
) => {
  const read = await session.call('erp_query', {
    queryId,
    arguments: { recordId },
  });
  assert.equal(read.isError, false, JSON.stringify(read.content));
};

test('a target issue binds the looked-up credit, its read revision and a host-minted application id', async () => {
  const world = targetIssueWorld();
  const draft = world.seed(NOTE, 3);
  const credit = world.seed(RECEIPT, 7);
  const agent = world.session();
  await lookUp(agent, world.readBack(ISSUE_NOTE), draft);
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  const planned = await agent.call('erp_plan', {
    intents: [
      { operationId: ISSUE_NOTE, target: draft, arguments: { source: credit } },
    ],
  });
  assert.equal(planned.isError, false, JSON.stringify(planned.content));
  assert.equal(world.prepared.length, 1);
  const [operationId, recordId, , application] = world.prepared[0]!;
  assert.equal(operationId, ISSUE_NOTE);
  assert.equal(recordId, draft);
  const sent = application as Record<string, unknown>;
  assert.deepEqual(Object.keys(sent).sort(), [
    'applicationId',
    'source',
    'sourceRevision',
  ]);
  assert.equal(sent.source, credit);
  assert.equal(sent.sourceRevision, 7, 'the host read the credit revision');
  assert.match(
    String(sent.applicationId),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
  // The person saw the required review, including the credit applied.
  assert.equal(world.presented.length, 1);
  const shown = (world.presented[0]!.steps as Record<string, unknown>[])[0]!;
  assert.match(String(shown.effect), /Apply CAD 40\.00 from RC000001/u);
  assert.deepEqual(shown.review, {
    columns: ['Account', 'Debit', 'Credit'],
    rows: [['receivable', '40.00', '']],
  });
  // Execution sends the reviewed input and its grant, unchanged.
  const planId = (planned.content as { planId: string }).planId;
  const executed = await agent.call('erp_execute', {
    planId,
    executionIdempotencyKey: randomUUID(),
  });
  assert.equal(world.invoked.length, 1, JSON.stringify(executed.content));
  const request = world.invoked[0]!;
  assert.equal(request.confirmationGrant, 'grant-1');
  assert.deepEqual(
    (request.input as { arguments: { application: unknown } }).arguments
      .application,
    {
      source: credit,
      applicationId: sent.applicationId,
      sourceRevision: 7,
    },
  );
});

test('the limits of the company hear what a deed moves, where its review says so', async () => {
  const world = targetIssueWorld();
  const draft = world.seed(NOTE, 3);
  const asked: DeedFacts[] = [];
  const agent = world.session({
    keeper: {
      chat: 'made-up',
      hears: () => Promise.resolve(null),
      limits: () => Promise.resolve([]),
      may: (steps) => {
        asked.push(...steps);
        return Promise.resolve({ may: 'never', limitIds: ['l1'] });
      },
      begin: () => assert.fail('nothing may be begun'),
      ended: () => assert.fail('nothing may be ended'),
    },
  });
  const credit = world.seed(RECEIPT, 7);
  await lookUp(agent, world.readBack(ISSUE_NOTE), draft);
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  const planned = await agent.call('erp_plan', {
    intents: [
      { operationId: ISSUE_NOTE, target: draft, arguments: { source: credit } },
    ],
  });
  assert.equal(asked.length, 1, JSON.stringify(planned.content));
  assert.deepEqual(
    asked.map(({ kind, amount }) => ({ kind, amount })),
    [{ kind: 'moneyMoving', amount: { currency: 'CAD', amount: 4_000n } }],
  );
  assert.match(JSON.stringify(planned.content), /does not let the AI do this/u);
  assert.equal(world.invoked.length, 0);
});

test('a target issue refuses a credit that is missing, not looked up, the draft itself or carries host fields', async () => {
  const world = targetIssueWorld();
  const draft = world.seed(NOTE, 3);
  const credit = world.seed(RECEIPT, 7);
  const unseen = world.seed(RECEIPT, 4);
  const agent = world.session();
  await lookUp(agent, world.readBack(ISSUE_NOTE), draft);
  // The credit is visible to the person: only its shape refuses these.
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  const plan = (args?: Record<string, unknown>) =>
    agent.call('erp_plan', {
      intents: [
        {
          operationId: ISSUE_NOTE,
          target: draft,
          ...(args ? { arguments: args as never } : {}),
        },
      ],
    });
  for (const args of [
    undefined,
    { source: draft },
    { source: 'RC000001' },
    { source: credit, applicationId: randomUUID() },
    { source: credit, sourceRevision: 7 },
  ]) {
    const refused = JSON.stringify((await plan(args)).content);
    assert.match(
      refused,
      /Look up the [a-z_]+ to apply/u,
      JSON.stringify(args),
    );
    assert.doesNotMatch(refused, /did not come from a lookup/u);
  }
  const hidden = await plan({ source: unseen });
  assert.equal(hidden.isError, true);
  assert.match(JSON.stringify(hidden.content), /did not come from a lookup/u);
  assert.equal(world.prepared.length, 0, 'a refused selection was reviewed');
  assert.equal(world.presented.length, 0);
});

test('a target issue whose credit moved during review is not shown', async () => {
  const world = targetIssueWorld();
  const draft = world.seed(NOTE, 3);
  const credit = world.seed(RECEIPT, 7);
  const agent = world.session();
  await lookUp(agent, world.readBack(ISSUE_NOTE), draft);
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  world.setSourceRevisionNow(8);
  const refused = await agent.call('erp_plan', {
    intents: [
      { operationId: ISSUE_NOTE, target: draft, arguments: { source: credit } },
    ],
  });
  assert.equal(refused.isError, true);
  assert.match(JSON.stringify(refused.content), /changed during review/u);
  assert.equal(world.presented.length, 0);
});

test('an owner setting never runs a target issue without the person', async () => {
  const world = targetIssueWorld();
  const draft = world.seed(NOTE, 3);
  const credit = world.seed(RECEIPT, 7);
  const runsEverything = {
    approvedArgument: 'approved',
    confirmation: () =>
      Promise.resolve(
        new Proxy({}, { get: () => 'run' }) as Record<string, string>,
      ),
  };
  const agent = world.session({ aiEmployee: runsEverything, approve: false });
  await lookUp(agent, world.readBack(ISSUE_NOTE), draft);
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  const planned = await agent.call('erp_plan', {
    intents: [
      { operationId: ISSUE_NOTE, target: draft, arguments: { source: credit } },
    ],
  });
  assert.equal(planned.isError, false, JSON.stringify(planned.content));
  assert.equal(world.presented.length, 1, 'the person was not asked');
  assert.match(
    String((planned.content as { approval: string }).approval),
    /declined by the person/u,
  );
});

test('an ordinary issue keeps its four-argument review and takes no other record', async () => {
  const world = targetIssueWorld();
  const credit = world.seed(RECEIPT, 2);
  const agent = world.session();
  await lookUp(agent, world.readBack(ISSUE_RECEIPT), credit);
  const refused = await agent.call('erp_plan', {
    intents: [
      {
        operationId: ISSUE_RECEIPT,
        target: credit,
        arguments: { source: credit },
      },
    ],
  });
  assert.equal(refused.isError, true);
  assert.match(
    JSON.stringify(refused.content),
    /reads its amounts and accounts itself/u,
  );
  assert.equal(world.prepared.length, 0);
  const planned = await agent.call('erp_plan', {
    intents: [{ operationId: ISSUE_RECEIPT, target: credit }],
  });
  assert.equal(planned.isError, false, JSON.stringify(planned.content));
  assert.equal(world.prepared.length, 1);
  assert.equal(world.prepared[0]!.length, 3, 'a v1 issue got a fifth argument');
});
