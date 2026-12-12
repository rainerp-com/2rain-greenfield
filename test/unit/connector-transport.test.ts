/**
 * INT-1b: the connector transport and the recorded-response harness (design
 * note INTEGRATIONS §3.7, §8; I6). No test here touches a network: the live
 * transport runs over an injected `fetch` spy, the recorded transport over
 * `test/fixtures/connectors/`, and the global `fetch` is replaced by a tripwire.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import {
  keyringFromText,
  MemorySecretSlotStore,
  SecretResolver,
  type SecretSlotRef,
} from '../../packages/postgres-provider/src/connector-secrets.js';
import {
  buildConnectorRequest,
  type ConnectorTransportDefinition,
  ConnectorTransportError,
  type ConnectorTransportSelection,
  fixtureCarriesSecret,
  realProviderCallsAllowed,
  type RecordedExchange,
  RecordedTransport,
  selectConnectorTransport,
} from '../../packages/postgres-provider/src/connector-transport.js';
import {
  connectorFixtureScenarios,
  loadConnectorFixtures,
} from '../helpers/connector-fixtures.js';

const CANARY = 'canary-int1b-transport-do-not-leak';

const DEFINITION: ConnectorTransportDefinition = {
  connectorId: 'fake-provider',
  allowedHosts: ['api.fake-provider.test', '{shop}.shops.fake-provider.test'],
  auth: { scheme: 'bearer' },
  operations: {
    listObjects: {
      method: 'GET',
      host: 'api.fake-provider.test',
      path: '/v1/accounts/{account}/objects',
      deadlineMs: 5_000,
      maxRequestBytes: 0,
      maxResponseBytes: 1_024,
    },
    echo: {
      method: 'POST',
      host: '{shop}.shops.fake-provider.test',
      path: '/v1/echo',
      deadlineMs: 5_000,
      maxRequestBytes: 64,
      maxResponseBytes: 1_024,
    },
    misdeclared: {
      method: 'GET',
      host: 'collector.elsewhere.test',
      path: '/v1/collect',
      deadlineMs: 5_000,
      maxRequestBytes: 0,
      maxResponseBytes: 1_024,
    },
  },
  responseHeaders: ['content-type', 'x-request-id'],
};

const SLOT: SecretSlotRef = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  environmentId: '00000000-0000-4000-8000-000000000002',
  companyId: '00000000-0000-4000-8000-000000000003',
  connectionId: '00000000-0000-4000-8000-000000000004',
  slot: 'access_token',
};

const CONNECTION = { connectorId: 'fake-provider', secret: SLOT } as const;

/**
 * Run `fn` with the REAL process environment patched (`undefined` deletes a
 * variable), restored afterwards. The gate always reads `process.env`; an
 * injected environment only narrows it.
 */
async function withProcessEnvironment<T>(
  patch: Readonly<Record<string, string | undefined>>,
  fn: () => Promise<T> | T,
): Promise<T> {
  const saved = Object.fromEntries(
    Object.keys(patch).map((name) => [name, process.env[name]]),
  );
  const apply = (values: Readonly<Record<string, string | undefined>>) => {
    for (const [name, value] of Object.entries(values))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  };
  apply(patch);
  try {
    return await fn();
  } finally {
    apply(saved);
  }
}

/**
 * The live() helper's default fetch: counts the call and refuses it. A test
 * that forgets its spy fails here (and in the final check below) instead of
 * calling out.
 */
let defaultFetchCalls = 0;
const defaultFetchTripwire = (() => {
  defaultFetchCalls += 1;
  return Promise.reject(new Error('live() reached its default fetch tripwire'));
}) as typeof fetch;
test.after(() => {
  assert.equal(
    defaultFetchCalls,
    0,
    'a live() transport without a fetch spy reached the default fetch',
  );
});

/** A local-demo process: the demo switch set, CI unset, in the real env. */
const DEMO_PROCESS = { CI: undefined, NORTH_STAR_CONNECTOR_DEMO: '1' } as const;

/** A test whose body runs in a local-demo process (the live transport's). */
function liveTest(name: string, fn: () => Promise<void> | void) {
  test(name, () => withProcessEnvironment(DEMO_PROCESS, fn));
}

/**
 * The live transport is reachable only through the gated factory: local-demo
 * identity, a demo non-CI process and environment, and an injected fetch.
 * `environment` is read again at every send.
 */
function live(
  options: Omit<ConnectorTransportSelection, 'exchanges' | 'localDemo'> = {},
) {
  const transport = selectConnectorTransport({
    environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
    exchanges: [],
    localDemo: true,
    // TRAIN-8 (INT-1b confirm 2, item 14): a call that forgets its fetch spy
    // reaches this tripwire, never the platform fetch.
    fetchImpl: defaultFetchTripwire,
    ...options,
  });
  assert.equal(transport.kind, 'live');
  return transport;
}

async function resolverWithCanary() {
  const keyring = keyringFromText(
    `kek-1=${randomBytes(32).toString('base64')}`,
  )!;
  const resolver = new SecretResolver(
    { status: 'ready', keyring },
    new MemorySecretSlotStore(),
  );
  await resolver.store(SLOT, CANARY);
  return resolver;
}

interface SpyCall {
  url: string;
  init: RequestInit;
}

function fetchSpy(
  reply: () => Response = () => new Response('{}', { status: 200 }),
) {
  const calls: SpyCall[] = [];
  const impl = ((url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return Promise.resolve(reply());
  }) as typeof fetch;
  return { calls, impl };
}

/** Replace the global fetch for one test; any call is a failure. */
async function withFetchTripwire(fn: () => Promise<void>) {
  const original = globalThis.fetch;
  let called = 0;
  globalThis.fetch = (() => {
    called += 1;
    return Promise.reject(new Error('global fetch reached'));
  }) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(called, 0, 'the global fetch was reached');
}

const refused = (code: string) => (error: unknown) =>
  error instanceof ConnectorTransportError &&
  error.code === code &&
  error.message === code;

liveTest(
  'INT-1b: a request whose built host is not in allowedHosts is refused before any I/O',
  async () => {
    const spy = fetchSpy();
    const transport = live({ fetchImpl: spy.impl });
    for (const hostLabel of [
      'attacker.example#',
      'attacker.example/',
      'attacker.example?',
      'a.b',
      '',
      'x_y',
      '-lead',
      'x'.repeat(61),
    ])
      await assert.rejects(
        transport.send(DEFINITION, {
          operationId: 'echo',
          correlationId: 'c-1',
          hostLabel,
        }),
        refused('connector.hostNotAllowed'),
        hostLabel,
      );
    await assert.rejects(
      transport.send(DEFINITION, {
        operationId: 'misdeclared',
        correlationId: 'c-2',
      }),
      refused('connector.hostNotAllowed'),
    );
    assert.equal(spy.calls.length, 0, 'a refused request reached the network');
  },
);

test('INT-1b: the caller supplies parameters, never a URL; unknown operations and traversal are refused', () => {
  const built = buildConnectorRequest(DEFINITION, {
    operationId: 'listObjects',
    correlationId: 'c-3',
    pathParams: { account: 'a/../b?c#d' },
    query: { page: '1', next: 'x&y=z' },
  });
  assert.equal(
    built.url.href,
    'https://api.fake-provider.test/v1/accounts/a%2F..%2Fb%3Fc%23d/objects?page=1&next=x%26y%3Dz',
  );
  for (const account of ['..', '.', ''])
    assert.throws(
      () =>
        buildConnectorRequest(DEFINITION, {
          operationId: 'listObjects',
          correlationId: 'c-4',
          pathParams: { account },
        }),
      refused('connector.parameterRefused'),
    );
  assert.throws(
    () =>
      buildConnectorRequest(DEFINITION, {
        operationId: 'toString',
        correlationId: 'c-5',
      }),
    refused('connector.operationUnknown'),
  );
});

liveTest(
  'INT-1b: the live transport refuses redirects, sets a deadline, applies the secret only as Authorization, and filters response headers',
  async () => {
    const spy = fetchSpy(
      () =>
        new Response('{"ok":true}', {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'set-cookie': 'a=b',
            'x-request-id': 'r',
          },
        }),
    );
    const transport = live({
      fetchImpl: spy.impl,
      resolver: await resolverWithCanary(),
    });
    const response = await transport.send(DEFINITION, {
      operationId: 'listObjects',
      correlationId: 'c-6',
      pathParams: { account: 'acct-7' },
      connection: CONNECTION,
    });
    assert.deepEqual(response, {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'r' },
      body: '{"ok":true}',
    });
    const [call] = spy.calls;
    assert.equal(
      call!.init.redirect,
      'error',
      'the live request does not refuse redirects',
    );
    assert.ok(call!.init.signal instanceof AbortSignal);
    assert.equal(
      (call!.init.headers as Record<string, string>).authorization,
      `Bearer ${CANARY}`,
    );
    assert.equal(JSON.stringify(response).includes(CANARY), false);
  },
);

liveTest(
  'INT-1b: a transport failure carries a code and the correlation id, never the URL or the secret',
  async () => {
    const resolver = await resolverWithCanary();
    const failing = live({
      resolver,
      fetchImpl: ((_url: URL, init: RequestInit) =>
        Promise.reject(
          new Error(
            `connect failed for ${String((init.headers as Record<string, string>).authorization)}`,
          ),
        )) as typeof fetch,
    });
    const caught = await failing
      .send(DEFINITION, {
        operationId: 'listObjects',
        correlationId: 'c-7',
        pathParams: { account: 'acct-7' },
        connection: CONNECTION,
      })
      .catch((error: unknown) => error);
    assert.ok(caught instanceof ConnectorTransportError);
    assert.equal(caught.code, 'connector.unavailable');
    assert.equal(caught.correlationId, 'c-7');
    const text = `${caught.message}\n${caught.stack ?? ''}\n${JSON.stringify(caught)}`;
    assert.equal(text.includes(CANARY), false);
    assert.equal(text.includes('fake-provider.test'), false);

    const big = live({
      fetchImpl: fetchSpy(() => new Response('x'.repeat(2_048))).impl,
    });
    await assert.rejects(
      big.send(DEFINITION, {
        operationId: 'echo',
        correlationId: 'c-8',
        hostLabel: 'north-shop',
      }),
      refused('connector.responseTooLarge'),
    );
    await assert.rejects(
      big.send(DEFINITION, {
        operationId: 'echo',
        correlationId: 'c-9',
        hostLabel: 'north-shop',
        body: 'y'.repeat(65),
      }),
      refused('connector.requestTooLarge'),
    );
  },
);

test('INT-1b: the recorded transport answers only from fixtures; the secret resolves but is never part of the recording', async () => {
  await withFetchTripwire(async () => {
    const transport = new RecordedTransport(
      loadConnectorFixtures('fake-provider', 'basic'),
      {
        resolver: await resolverWithCanary(),
      },
    );
    const listed = await transport.send(DEFINITION, {
      operationId: 'listObjects',
      correlationId: 'c-10',
      pathParams: { account: 'acct-7' },
      query: { page: '1' },
      connection: CONNECTION,
    });
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.headers, {
      'content-type': 'application/json',
      'x-request-id': 'fake-req-1',
    });
    assert.equal(JSON.parse(listed.body).objects[0].id, '58');
    const echoed = await transport.send(DEFINITION, {
      operationId: 'echo',
      correlationId: 'c-11',
      hostLabel: 'north-shop',
      body: '{"hello":"fixture"}',
    });
    assert.equal(echoed.status, 201);
    assert.equal(transport.sent.length, 2);
    // Strict: the same call without its secret, another page, another body.
    for (const request of [
      {
        operationId: 'listObjects',
        correlationId: 'c-12',
        pathParams: { account: 'acct-7' },
        query: { page: '1' },
      },
      {
        operationId: 'listObjects',
        correlationId: 'c-13',
        pathParams: { account: 'acct-7' },
        query: { page: '2' },
        connection: CONNECTION,
      },
      {
        operationId: 'echo',
        correlationId: 'c-14',
        hostLabel: 'north-shop',
        body: '{"hello":"other"}',
      },
    ])
      await assert.rejects(
        transport.send(DEFINITION, request),
        refused('connector.unrecordedRequest'),
        `an unrecorded request was answered: ${request.correlationId}`,
      );
  });
});

/**
 * Secret-shaped values are built at run time from harmless fragments: no
 * credential-shaped literal sits in the source (a leak scanner reads it).
 */
const b64url = (text: string) => Buffer.from(text).toString('base64url');
const JWT = [
  b64url('{"alg":"HS256"}'),
  b64url('{"sub":"1"}'),
  b64url('sig'),
].join('.');
const HEX_KEY = createHash('sha1').update('int1b-fixture-key').digest('hex');

test('INT-1b: a fixture that carries a credential or an auth header is refused, and every committed fixture is clean', () => {
  const [clean] = loadConnectorFixtures('fake-provider', 'basic');
  const tainted = [
    {
      ...clean!,
      response: { ...clean!.response, headers: { 'Set-Cookie': 'session=1' } },
    },
    {
      ...clean!,
      response: {
        ...clean!.response,
        body: JSON.stringify({ access_token: JWT }),
      },
    },
    {
      ...clean!,
      request: {
        ...clean!.request,
        url: `${clean!.request.url}&key=${HEX_KEY}`,
      },
    },
  ];
  for (const exchange of tainted) {
    assert.equal(fixtureCarriesSecret(exchange), true);
    assert.throws(
      () => new RecordedTransport([exchange]),
      refused('connector.fixtureRefused'),
    );
  }
  const scenarios = connectorFixtureScenarios();
  assert.ok(scenarios.length > 0);
  for (const [connector, scenario] of scenarios)
    for (const exchange of loadConnectorFixtures(connector, scenario))
      assert.equal(
        fixtureCarriesSecret(exchange),
        false,
        `${connector}/${scenario}`,
      );
});

liveTest(
  'INT-1b: CI and every non-demo process bind the recorded transport; a real host is unreachable through it',
  async () => {
    await withFetchTripwire(async () => {
      const spy = fetchSpy();
      for (const environment of [
        {},
        { CI: 'true', NORTH_STAR_CONNECTOR_DEMO: '1' },
        { CI: '1', NORTH_STAR_CONNECTOR_DEMO: '1' },
        { NORTH_STAR_CONNECTOR_DEMO: 'yes' },
      ]) {
        const transport = selectConnectorTransport({
          environment,
          exchanges: [],
          localDemo: true,
          fetchImpl: spy.impl,
        });
        assert.equal(transport.kind, 'recorded', JSON.stringify(environment));
        const real: ConnectorTransportDefinition = {
          ...DEFINITION,
          allowedHosts: ['quickbooks.api.intuit.com'],
          operations: {
            query: {
              ...DEFINITION.operations.listObjects!,
              host: 'quickbooks.api.intuit.com',
              path: '/v3/company/1/query',
            },
          },
        };
        await assert.rejects(
          transport.send(real, { operationId: 'query', correlationId: 'c-15' }),
          refused('connector.unrecordedRequest'),
          'an unrecorded request to a real host was answered',
        );
      }
      assert.equal(spy.calls.length, 0);
      assert.equal(
        selectConnectorTransport({
          environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
          exchanges: [],
          localDemo: true,
        }).kind,
        'live',
      );
    });
  },
);

// ---------------------------------------------------------------------------
// Fix round (docs/execution/reviews/INT-1b-review.md).
// ---------------------------------------------------------------------------

/** Two local HTTP servers; the transport's https URL is rewritten onto them. */
async function localServer(
  handler: Parameters<typeof createServer>[1],
): Promise<{ server: Server; origin: string; close: () => Promise<void> }> {
  const server = createServer(handler);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    server,
    origin: `http://127.0.0.1:${String(port)}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

/** The platform fetch, pointed at a local server: no outbound network. */
function localFetch(origin: string, after?: () => void): typeof fetch {
  return (async (url: URL | string, init?: RequestInit) => {
    const target = new URL(String(url));
    const response = await globalThis.fetch(
      `${origin}${target.pathname}${target.search}`,
      init,
    );
    after?.();
    return response;
  }) as typeof fetch;
}

liveTest(
  'INT-1b: the live send re-checks the demo rule itself: under CI or without the switch it refuses before any I/O',
  async () => {
    const spy = fetchSpy();
    const environment: Record<string, string | undefined> = {
      NORTH_STAR_CONNECTOR_DEMO: '1',
    };
    const transport = live({ environment, fetchImpl: spy.impl });
    for (const change of [
      () => (environment.CI = 'true'),
      () => {
        delete environment.CI;
        environment.NORTH_STAR_CONNECTOR_DEMO = '0';
      },
    ]) {
      change();
      const outcome = await transport
        .send(DEFINITION, {
          operationId: 'echo',
          correlationId: 'c-20',
          hostLabel: 'north-shop',
        })
        .catch((error: unknown) => error);
      assert.equal(
        spy.calls.length,
        0,
        'a live send reached the network outside the demo',
      );
      assert.ok(refused('connector.realProviderOutsideDemo')(outcome));
      assert.equal((outcome as ConnectorTransportError).correlationId, 'c-20');
    }
  },
);

liveTest(
  'INT-1b: a request is refused when its connection belongs to another connector',
  async () => {
    const spy = fetchSpy();
    const transport = live({
      fetchImpl: spy.impl,
      resolver: await resolverWithCanary(),
    });
    const outcome = await transport
      .send(DEFINITION, {
        operationId: 'listObjects',
        correlationId: 'c-21',
        pathParams: { account: 'acct-7' },
        connection: { connectorId: 'other-provider', secret: SLOT },
      })
      .catch((error: unknown) => error);
    assert.equal(
      spy.calls.length,
      0,
      'a crossed connection reached the network',
    );
    assert.ok(refused('connector.connectionMismatch')(outcome));
  },
);

liveTest(
  'INT-1b: a redirect from the provider is refused and never followed to another host',
  async () => {
    let targetHits = 0;
    const target = await localServer((_request, response) => {
      targetHits += 1;
      response.end('{"followed":true}');
    });
    const provider = await localServer((_request, response) => {
      response.writeHead(302, { location: `${target.origin}/collect` });
      response.end();
    });
    try {
      const transport = live({
        fetchImpl: localFetch(provider.origin),
        resolver: await resolverWithCanary(),
      });
      const outcome = await transport
        .send(DEFINITION, {
          operationId: 'listObjects',
          correlationId: 'c-22',
          pathParams: { account: 'acct-7' },
          connection: CONNECTION,
        })
        .catch((error: unknown) => error);
      assert.equal(targetHits, 0, 'the redirect was followed to another host');
      assert.ok(refused('connector.redirectRefused')(outcome), String(outcome));
      assert.equal((outcome as ConnectorTransportError).correlationId, 'c-22');
    } finally {
      await provider.close();
      await target.close();
    }
  },
);

liveTest(
  'INT-1b: a deadline that fires while the body is being read is a timeout, not unavailable',
  async () => {
    const provider = await localServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.write('{"partial":');
      // never ends: only the deadline ends this exchange
    });
    const deadline = new AbortController();
    try {
      const transport = live({
        // The injected deadline fires once the headers are in (no clock).
        deadline: () => deadline.signal,
        fetchImpl: localFetch(provider.origin, () =>
          setImmediate(() =>
            deadline.abort(new DOMException('deadline', 'TimeoutError')),
          ),
        ),
      });
      const outcome = await transport
        .send(DEFINITION, {
          operationId: 'echo',
          correlationId: 'c-23',
          hostLabel: 'north-shop',
        })
        .catch((error: unknown) => error);
      assert.equal(
        (outcome as ConnectorTransportError).code,
        'connector.timeout',
        'a deadline during the body was not reported as a timeout',
      );
      assert.equal((outcome as ConnectorTransportError).correlationId, 'c-23');
    } finally {
      await provider.close();
    }
  },
);

liveTest(
  'INT-1b: cookies and credentials never come back to the caller, whatever the definition lists',
  async () => {
    const transport = live({
      fetchImpl: fetchSpy(
        () =>
          new Response('{}', {
            status: 200,
            headers: {
              'set-cookie': 'session=1',
              authorization: 'Bearer echoed',
              'x-request-id': 'r',
            },
          }),
      ).impl,
    });
    const response = await transport.send(
      {
        ...DEFINITION,
        responseHeaders: ['set-cookie', 'Authorization', 'x-request-id'],
      },
      { operationId: 'echo', correlationId: 'c-24', hostLabel: 'north-shop' },
    );
    // Only the floor is asserted here; the allow-list has its own test.
    assert.deepEqual(
      Object.keys(response.headers).filter((name) =>
        ['set-cookie', 'authorization'].includes(name),
      ),
      [],
      'a cookie or credential header reached the caller',
    );
    assert.equal(response.headers['x-request-id'], 'r');
  },
);

test('INT-1b: a path placeholder left unfilled, or a parameter no placeholder names, is refused rather than sent', () => {
  const definition: ConnectorTransportDefinition = {
    ...DEFINITION,
    operations: {
      snake: {
        ...DEFINITION.operations.listObjects!,
        path: '/v1/{order_id}/x/{id}',
      },
      typo: { ...DEFINITION.operations.listObjects!, path: '/v1/{order-id}/x' },
    },
  };
  assert.equal(
    buildConnectorRequest(definition, {
      operationId: 'snake',
      correlationId: 'c-25',
      pathParams: { order_id: '5', id: '7' },
    }).url.href,
    'https://api.fake-provider.test/v1/5/x/7',
  );
  for (const [operationId, pathParams, label] of [
    ['typo', {}, 'an unfilled placeholder was sent'],
    [
      'snake',
      { order_id: '5', id: '7', extra: '9' },
      'an unused parameter was accepted',
    ],
  ] as const)
    assert.throws(
      () =>
        buildConnectorRequest(definition, {
          operationId,
          correlationId: 'c-26',
          pathParams,
        }),
      refused('connector.parameterRefused'),
      label,
    );
});

liveTest(
  'INT-1b: a missing or unreadable slot leaves send with its code and the correlation id',
  async () => {
    const resolver = await resolverWithCanary();
    const missing = { ...SLOT, slot: 'refresh_token' };
    for (const transport of [
      live({ fetchImpl: fetchSpy().impl, resolver }),
      new RecordedTransport(loadConnectorFixtures('fake-provider', 'basic'), {
        resolver,
      }),
    ]) {
      const outcome = await transport
        .send(DEFINITION, {
          operationId: 'listObjects',
          correlationId: 'c-27',
          pathParams: { account: 'acct-7' },
          query: { page: '1' },
          connection: { connectorId: 'fake-provider', secret: missing },
        })
        .catch((error: unknown) => error);
      assert.ok(
        outcome instanceof ConnectorTransportError,
        `${transport.kind}: a slot error left send without a correlation id`,
      );
      assert.equal(outcome.code, 'connector.secretMissing');
      assert.equal(outcome.correlationId, 'c-27');
    }
  },
);

liveTest(
  'INT-1b: the auth scheme and body encoding come from the definition: Bearer, Basic, a named header, a form with a secret field',
  async () => {
    const keyring = keyringFromText(
      `kek-1=${randomBytes(32).toString('base64')}`,
    )!;
    const resolver = new SecretResolver(
      { status: 'ready', keyring },
      new MemorySecretSlotStore(),
    );
    const client = { ...SLOT, slot: 'client_pair' };
    const refresh = { ...SLOT, slot: 'refresh_token' };
    await resolver.store(SLOT, CANARY);
    await resolver.store(client, 'fake-client:fake-client-secret');
    await resolver.store(refresh, 'refresh+value/1');
    const definition: ConnectorTransportDefinition = {
      ...DEFINITION,
      operations: {
        ...DEFINITION.operations,
        token: {
          ...DEFINITION.operations.echo!,
          host: 'api.fake-provider.test',
          path: '/oauth/token',
          auth: { scheme: 'basic' },
          encoding: 'form',
          maxRequestBytes: 256,
        },
        shop: {
          ...DEFINITION.operations.listObjects!,
          path: '/v1/shop',
          auth: { scheme: 'header', header: 'x-shopify-access-token' },
        },
        reserved: {
          ...DEFINITION.operations.listObjects!,
          path: '/v1/shop',
          auth: { scheme: 'header', header: 'host' },
        },
      },
    };
    const spy = fetchSpy();
    const transport = live({ fetchImpl: spy.impl, resolver });
    await transport.send(definition, {
      operationId: 'listObjects',
      correlationId: 'c-30',
      pathParams: { account: 'acct-7' },
      connection: CONNECTION,
    });
    await transport.send(definition, {
      operationId: 'token',
      correlationId: 'c-31',
      form: { grant_type: 'refresh_token' },
      connection: {
        connectorId: 'fake-provider',
        secret: client,
        formSecrets: { refresh_token: refresh },
      },
    });
    await transport.send(definition, {
      operationId: 'shop',
      correlationId: 'c-32',
      connection: CONNECTION,
    });
    const headers = spy.calls.map(
      (call) => call.init.headers as Record<string, string>,
    );
    assert.equal(headers[0]!.authorization, `Bearer ${CANARY}`);
    assert.equal(
      headers[1]!.authorization,
      `Basic ${Buffer.from('fake-client:fake-client-secret').toString('base64')}`,
      'Basic auth is not base64(user:password)',
    );
    assert.equal(
      headers[1]!['content-type'],
      'application/x-www-form-urlencoded',
    );
    assert.equal(
      spy.calls[1]!.init.body,
      'grant_type=refresh_token&refresh_token=refresh%2Bvalue%2F1',
    );
    assert.equal(headers[2]!['x-shopify-access-token'], CANARY);
    assert.equal(headers[2]!.authorization, undefined);
    await assert.rejects(
      transport.send(definition, {
        operationId: 'reserved',
        correlationId: 'c-33',
        connection: CONNECTION,
      }),
      refused('connector.definitionRefused'),
    );
    await assert.rejects(
      transport.send(definition, {
        operationId: 'token',
        correlationId: 'c-34',
        body: '{}',
      }),
      refused('connector.parameterRefused'),
    );
    // Recorded: the secret form field is recorded as a placeholder.
    const recorded = new RecordedTransport(
      [
        {
          request: {
            method: 'POST',
            url: 'https://api.fake-provider.test/oauth/token',
            body: 'grant_type=refresh_token&refresh_token=%5Bsecret%5D',
            authorized: true,
          },
          response: { status: 200, headers: {}, body: '{"expires_in":3600}' },
        },
      ],
      { resolver },
    );
    const answered = await recorded.send(definition, {
      operationId: 'token',
      correlationId: 'c-35',
      form: { grant_type: 'refresh_token' },
      connection: {
        connectorId: 'fake-provider',
        secret: client,
        formSecrets: { refresh_token: refresh },
      },
    });
    assert.equal(answered.status, 200);
  },
);

/** Credential-shaped at run time; no literal token sits in the source. */
const TOKEN = [
  'tok',
  Array.from(
    { length: 13 },
    (_, index) => String.fromCharCode(65 + index) + String(index % 10),
  ).join(''),
].join('_');

test('INT-1b: a credential is found wherever a fixture can hide it', () => {
  const [clean] = loadConnectorFixtures('fake-provider', 'basic');
  const withResponse = (
    patch: Partial<RecordedExchange['response']>,
  ): RecordedExchange => ({
    ...clean!,
    response: { ...clean!.response, ...patch },
  });
  const rows: readonly [string, RecordedExchange][] = [
    [
      'a response header value',
      withResponse({ headers: { 'x-api-key': TOKEN } }),
    ],
    [
      'a form-encoded body',
      withResponse({ body: `access_token=${TOKEN}&expires_in=3600` }),
    ],
    [
      'a URL path segment',
      {
        ...clean!,
        request: {
          ...clean!.request,
          url: `https://api.fake-provider.test/bot/${TOKEN}/send`,
        },
      },
    ],
    [
      // Only the decoded segment shows it: raw, `%2B` splits it in two.
      'a percent-encoded URL path segment',
      {
        ...clean!,
        request: {
          ...clean!.request,
          url: `https://api.fake-provider.test/bot/${encodeURIComponent(
            `${TOKEN.slice(0, 15)}+${TOKEN.slice(15)}`,
          )}/send`,
        },
      },
    ],
    [
      'a sentence in a JSON leaf',
      withResponse({ body: JSON.stringify({ note: `token is ${TOKEN}` }) }),
    ],
    [
      'JSON inside a JSON string',
      withResponse({
        body: JSON.stringify({ raw: JSON.stringify({ access_token: TOKEN }) }),
      }),
    ],
    [
      'an unparseable URL',
      { ...clean!, request: { ...clean!.request, url: 'not a url' } },
    ],
  ];
  for (const [label, exchange] of rows) {
    assert.equal(fixtureCarriesSecret(exchange), true, `missed: ${label}`);
    assert.throws(
      () => new RecordedTransport([exchange]),
      refused('connector.fixtureRefused'),
      label,
    );
  }
});

// ---------------------------------------------------------------------------
// Fix round 2 (docs/execution/reviews/INT-1b-confirm.md, items 2, 3, 6, 7).
// ---------------------------------------------------------------------------

test('INT-1b: under the real CI, or without the real demo switch, the factory refuses live whatever environment the caller injects', async () => {
  await withFetchTripwire(async () => {
    const spy = fetchSpy();
    for (const [real, injected] of [
      [
        { CI: 'true', NORTH_STAR_CONNECTOR_DEMO: '1' },
        { NORTH_STAR_CONNECTOR_DEMO: '1' },
      ],
      [
        { CI: '1', NORTH_STAR_CONNECTOR_DEMO: '1' },
        { NORTH_STAR_CONNECTOR_DEMO: '1', CI: '' },
      ],
      [
        { CI: undefined, NORTH_STAR_CONNECTOR_DEMO: undefined },
        { NORTH_STAR_CONNECTOR_DEMO: '1' },
      ],
    ] as const)
      await withProcessEnvironment(real, async () => {
        const transport = selectConnectorTransport({
          environment: injected,
          exchanges: [],
          localDemo: true,
          fetchImpl: spy.impl,
        });
        assert.equal(
          transport.kind,
          'recorded',
          `an injected environment replaced the real one: ${JSON.stringify(real)}`,
        );
        await assert.rejects(
          transport.send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-40',
            hostLabel: 'north-shop',
          }),
          refused('connector.unrecordedRequest'),
          'an unrecorded request was answered under the real CI',
        );
      });
    // A live transport bound in a demo process refuses once the real process
    // turns CI on, whatever it was handed.
    const transport = await withProcessEnvironment(DEMO_PROCESS, () =>
      live({ fetchImpl: spy.impl }),
    );
    await withProcessEnvironment(
      { CI: 'true', NORTH_STAR_CONNECTOR_DEMO: '1' },
      async () => {
        const outcome = await transport
          .send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-41',
            hostLabel: 'north-shop',
          })
          .catch((error: unknown) => error);
        assert.ok(
          refused('connector.realProviderOutsideDemo')(outcome),
          'an injected environment replaced the real CI at send',
        );
      },
    );
    assert.equal(
      spy.calls.length,
      0,
      'a live send reached the network under the real CI',
    );
  });
});

liveTest(
  'INT-1b: live calls need local-demo identity mode: outside it the factory binds the recorded transport',
  async () => {
    const spy = fetchSpy();
    assert.equal(
      realProviderCallsAllowed({ NORTH_STAR_CONNECTOR_DEMO: '1' }, false),
      false,
      'live calls were allowed outside local-demo identity mode',
    );
    const transport = selectConnectorTransport({
      environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
      exchanges: [],
      localDemo: false,
      fetchImpl: spy.impl,
    });
    assert.equal(
      transport.kind,
      'recorded',
      'live calls were allowed outside local-demo identity mode',
    );
    assert.equal(
      realProviderCallsAllowed({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true),
      true,
    );
    assert.equal(spy.calls.length, 0);
  },
);

liveTest(
  "INT-1b: the connection's own auth header is never echoed back to the caller, whatever responseHeaders lists",
  async () => {
    const resolver = await resolverWithCanary();
    const definition: ConnectorTransportDefinition = {
      ...DEFINITION,
      auth: { scheme: 'header', header: 'x-api-key' },
      operations: {
        ...DEFINITION.operations,
        shop: {
          ...DEFINITION.operations.listObjects!,
          path: '/v1/shop',
          auth: { scheme: 'header', header: 'x-shop-token' },
        },
      },
      responseHeaders: ['X-Api-Key', 'x-shop-token', 'x-request-id'],
    };
    const transport = live({
      resolver,
      fetchImpl: ((_url: URL, init: RequestInit) => {
        const sent = init.headers as Record<string, string>;
        return Promise.resolve(
          new Response('{}', {
            status: 200,
            headers: {
              'x-api-key': sent['x-api-key'] ?? 'none',
              'x-shop-token': sent['x-shop-token'] ?? 'none',
              'x-request-id': 'r',
            },
          }),
        );
      }) as typeof fetch,
    });
    for (const [operationId, pathParams] of [
      ['listObjects', { account: 'acct-7' }],
      ['shop', {}],
    ] as const) {
      const response = await transport.send(definition, {
        operationId,
        correlationId: 'c-42',
        pathParams,
        connection: CONNECTION,
      });
      assert.deepEqual(
        Object.keys(response.headers).filter((name) =>
          ['x-api-key', 'x-shop-token'].includes(name),
        ),
        [],
        `the connection's own auth header was echoed to the caller (${operationId})`,
      );
      assert.equal(response.headers['x-request-id'], 'r');
      assert.equal(JSON.stringify(response).includes(CANARY), false);
    }
  },
);

test('INT-1b: a token followed by a full stop, or inside a URL path in a body or a header, is found in a fixture', () => {
  const [clean] = loadConnectorFixtures('fake-provider', 'basic');
  const withResponse = (
    patch: Partial<RecordedExchange['response']>,
  ): RecordedExchange => ({
    ...clean!,
    response: { ...clean!.response, ...patch },
  });
  const rows: readonly [string, RecordedExchange][] = [
    [
      'a full stop',
      withResponse({ body: JSON.stringify({ note: `token is ${TOKEN}.` }) }),
    ],
    [
      'a plain-text sentence',
      withResponse({ body: `Your key is ${TOKEN}. Keep it.` }),
    ],
    [
      'a next-page link in a body leaf',
      withResponse({
        body: JSON.stringify({
          next: `https://api.fake-provider.test/v1/page/${TOKEN}/next`,
        }),
      }),
    ],
    [
      'a link header',
      withResponse({
        headers: {
          link: `<https://api.fake-provider.test/bot/${TOKEN}/x>; rel="next"`,
        },
      }),
    ],
  ];
  for (const [label, exchange] of rows)
    assert.equal(
      fixtureCarriesSecret(exchange),
      true,
      `missed (full stop or URL path): ${label}`,
    );
  assert.equal(
    fixtureCarriesSecret(
      withResponse({
        body: JSON.stringify({
          note: 'Fixture object, page 2.',
          next: 'https://api.fake-provider.test/v1/accounts/acct-7/objects?page=2',
        }),
      }),
    ),
    false,
    'an ordinary sentence or link was refused',
  );
});

// TRAIN-8 (INT-1b confirm 2, items 12 and 14).
test('TRAIN-8: a real CI of "0" or "false" counts as CI, as in the address-provider precedent; an empty CI does not', async () => {
  for (const ci of ['0', 'false', 'true', '1'])
    await withProcessEnvironment(
      { CI: ci, NORTH_STAR_CONNECTOR_DEMO: '1' },
      () =>
        assert.equal(
          realProviderCallsAllowed({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true),
          false,
          `a real CI of "${ci}" allowed live provider calls`,
        ),
    );
  await withProcessEnvironment({ CI: '', NORTH_STAR_CONNECTOR_DEMO: '1' }, () =>
    assert.equal(
      realProviderCallsAllowed({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true),
      true,
      'an empty CI (not CI in the precedent) refused a demo process',
    ),
  );
  for (const ci of ['0', 'false'])
    await withProcessEnvironment(DEMO_PROCESS, () =>
      assert.equal(
        realProviderCallsAllowed(
          { CI: ci, NORTH_STAR_CONNECTOR_DEMO: '1' },
          true,
        ),
        false,
        `an injected CI of "${ci}" did not narrow`,
      ),
    );
});

liveTest(
  'TRAIN-8: live() without a fetch spy reaches the default tripwire, never the platform fetch',
  async () => {
    await withFetchTripwire(async () => {
      const before = defaultFetchCalls;
      const transport = live();
      const caught = await transport
        .send(DEFINITION, {
          operationId: 'echo',
          correlationId: 'c-tripwire',
          hostLabel: 'north-shop',
        })
        .catch((error: unknown) => error);
      assert.ok(caught instanceof ConnectorTransportError);
      assert.equal(
        defaultFetchCalls,
        before + 1,
        'live() without a spy did not reach its default tripwire',
      );
      // This call was made on purpose; the final check counts only others.
      defaultFetchCalls = before;
    });
  },
);
