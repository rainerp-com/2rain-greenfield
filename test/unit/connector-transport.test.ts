/**
 * INT-1b: the connector transport and the recorded-response harness (design
 * note INTEGRATIONS §3.7, §8; I6). No test here touches a network: the live
 * transport runs over an injected `fetch` spy, the recorded transport over
 * `test/fixtures/connectors/`, and the global `fetch` is replaced by a tripwire.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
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
 * The live transport is reachable only through the gated factory: a demo,
 * non-CI environment and an injected fetch. `environment` is read again at
 * every send.
 */
function live(options: Omit<ConnectorTransportSelection, 'exchanges'> = {}) {
  const transport = selectConnectorTransport({
    environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
    exchanges: [],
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

test('INT-1b: a request whose built host is not in allowedHosts is refused before any I/O', async () => {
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
});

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

test('INT-1b: the live transport refuses redirects, sets a deadline, applies the secret only as Authorization, and filters response headers', async () => {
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
  assert.equal(call!.init.redirect, 'error');
  assert.ok(call!.init.signal instanceof AbortSignal);
  assert.equal(
    (call!.init.headers as Record<string, string>).authorization,
    `Bearer ${CANARY}`,
  );
  assert.equal(JSON.stringify(response).includes(CANARY), false);
});

test('INT-1b: a transport failure carries a code and the correlation id, never the URL or the secret', async () => {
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
});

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
      );
  });
});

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
        body: '{"access_token":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln"}',
      },
    },
    {
      ...clean!,
      request: {
        ...clean!.request,
        url: `${clean!.request.url}&key=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b`,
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

test('INT-1b: CI and every non-demo process bind the recorded transport; a real host is unreachable through it', async () => {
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
      );
    }
    assert.equal(spy.calls.length, 0);
    assert.equal(
      selectConnectorTransport({
        environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
        exchanges: [],
      }).kind,
      'live',
    );
  });
});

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

test('INT-1b: the live send re-checks the demo rule itself: under CI or without the switch it refuses before any I/O', async () => {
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
});

test('INT-1b: a request is refused when its connection belongs to another connector', async () => {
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
  assert.equal(spy.calls.length, 0, 'a crossed connection reached the network');
  assert.ok(refused('connector.connectionMismatch')(outcome));
});

test('INT-1b: a redirect from the provider is refused and never followed to another host', async () => {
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
});

test('INT-1b: a deadline that fires while the body is being read is a timeout, not unavailable', async () => {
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
});

test('INT-1b: cookies and credentials never come back to the caller, whatever the definition lists', async () => {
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
  assert.deepEqual(
    response.headers,
    { 'x-request-id': 'r' },
    'a cookie or credential header reached the caller',
  );
});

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

test('INT-1b: a missing or unreadable slot leaves send with its code and the correlation id', async () => {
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
});

test('INT-1b: the auth scheme and body encoding come from the definition: Bearer, Basic, a named header, a form with a secret field', async () => {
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
});

/** Credential-shaped at run time; no literal token sits in the source. */
const TOKEN = ['tok', 'A1b2C3d4E5f6G7h8I9j0K1l2M3'].join('_');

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
