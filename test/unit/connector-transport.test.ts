/**
 * INT-1b: the connector transport and the recorded-response harness (design
 * note INTEGRATIONS §3.7, §8; I6). No test here touches a network: the live
 * transport runs over an injected `fetch` spy, the recorded transport over
 * `test/fixtures/connectors/`, and the global `fetch` is replaced by a tripwire.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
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
  fixtureCarriesSecret,
  liveConnectorTransport,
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
  const transport = liveConnectorTransport({ fetchImpl: spy.impl });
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
  const transport = liveConnectorTransport({
    fetchImpl: spy.impl,
    resolver: await resolverWithCanary(),
  });
  const response = await transport.send(DEFINITION, {
    operationId: 'listObjects',
    correlationId: 'c-6',
    pathParams: { account: 'acct-7' },
    secret: SLOT,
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
  const failing = liveConnectorTransport({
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
      secret: SLOT,
    })
    .catch((error: unknown) => error);
  assert.ok(caught instanceof ConnectorTransportError);
  assert.equal(caught.code, 'connector.unavailable');
  assert.equal(caught.correlationId, 'c-7');
  const text = `${caught.message}\n${caught.stack ?? ''}\n${JSON.stringify(caught)}`;
  assert.equal(text.includes(CANARY), false);
  assert.equal(text.includes('fake-provider.test'), false);

  const big = liveConnectorTransport({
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
      secret: SLOT,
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
        secret: SLOT,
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
