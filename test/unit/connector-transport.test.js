"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INT-1b: the connector transport and the recorded-response harness (design
 * note INTEGRATIONS §3.7, §8; I6). No test here touches a network: the live
 * transport runs over an injected `fetch` spy, the recorded transport over
 * `test/fixtures/connectors/`, and the global `fetch` is replaced by a tripwire.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const connector_secrets_js_1 = require("../../packages/postgres-provider/src/connector-secrets.js");
const connector_transport_js_1 = require("../../packages/postgres-provider/src/connector-transport.js");
const connector_fixtures_js_1 = require("../helpers/connector-fixtures.js");
const CANARY = 'canary-int1b-transport-do-not-leak';
const DEFINITION = {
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
const SLOT = {
    tenantId: '00000000-0000-4000-8000-000000000001',
    environmentId: '00000000-0000-4000-8000-000000000002',
    companyId: '00000000-0000-4000-8000-000000000003',
    connectionId: '00000000-0000-4000-8000-000000000004',
    slot: 'access_token',
};
const CONNECTION = { connectorId: 'fake-provider', secret: SLOT };
/**
 * Run `fn` with the REAL process environment patched (`undefined` deletes a
 * variable), restored afterwards. The gate always reads `process.env`; an
 * injected environment only narrows it.
 */
async function withProcessEnvironment(patch, fn) {
    const saved = Object.fromEntries(Object.keys(patch).map((name) => [name, process.env[name]]));
    const apply = (values) => {
        for (const [name, value] of Object.entries(values))
            if (value === undefined)
                delete process.env[name];
            else
                process.env[name] = value;
    };
    apply(patch);
    try {
        return await fn();
    }
    finally {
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
});
node_test_1.default.after(() => {
    strict_1.default.equal(defaultFetchCalls, 0, 'a live() transport without a fetch spy reached the default fetch');
});
/** A local-demo process: the demo switch set, CI unset, in the real env. */
const DEMO_PROCESS = { CI: undefined, NORTH_STAR_CONNECTOR_DEMO: '1' };
/** A test whose body runs in a local-demo process (the live transport's). */
function liveTest(name, fn) {
    (0, node_test_1.default)(name, () => withProcessEnvironment(DEMO_PROCESS, fn));
}
/**
 * The live transport is reachable only through the gated factory: local-demo
 * identity, a demo non-CI process and environment, and an injected fetch.
 * `environment` is read again at every send.
 */
function live(options = {}) {
    const transport = (0, connector_transport_js_1.selectConnectorTransport)({
        environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
        exchanges: [],
        localDemo: true,
        // TRAIN-8 (INT-1b confirm 2, item 14): a call that forgets its fetch spy
        // reaches this tripwire, never the platform fetch.
        fetchImpl: defaultFetchTripwire,
        ...options,
    });
    strict_1.default.equal(transport.kind, 'live');
    return transport;
}
async function resolverWithCanary() {
    const keyring = (0, connector_secrets_js_1.keyringFromText)(`kek-1=${(0, node_crypto_1.randomBytes)(32).toString('base64')}`);
    const resolver = new connector_secrets_js_1.SecretResolver({ status: 'ready', keyring }, new connector_secrets_js_1.MemorySecretSlotStore());
    await resolver.store(SLOT, CANARY);
    return resolver;
}
function fetchSpy(reply = () => new Response('{}', { status: 200 })) {
    const calls = [];
    const impl = ((url, init) => {
        calls.push({ url: String(url), init });
        return Promise.resolve(reply());
    });
    return { calls, impl };
}
/** Replace the global fetch for one test; any call is a failure. */
async function withFetchTripwire(fn) {
    const original = globalThis.fetch;
    let called = 0;
    globalThis.fetch = (() => {
        called += 1;
        return Promise.reject(new Error('global fetch reached'));
    });
    try {
        await fn();
    }
    finally {
        globalThis.fetch = original;
    }
    strict_1.default.equal(called, 0, 'the global fetch was reached');
}
const refused = (code) => (error) => error instanceof connector_transport_js_1.ConnectorTransportError &&
    error.code === code &&
    error.message === code;
liveTest('INT-1b: a request whose built host is not in allowedHosts is refused before any I/O', async () => {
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
        await strict_1.default.rejects(transport.send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-1',
            hostLabel,
        }), refused('connector.hostNotAllowed'), hostLabel);
    await strict_1.default.rejects(transport.send(DEFINITION, {
        operationId: 'misdeclared',
        correlationId: 'c-2',
    }), refused('connector.hostNotAllowed'));
    strict_1.default.equal(spy.calls.length, 0, 'a refused request reached the network');
});
(0, node_test_1.default)('INT-1b: the caller supplies parameters, never a URL; unknown operations and traversal are refused', () => {
    const built = (0, connector_transport_js_1.buildConnectorRequest)(DEFINITION, {
        operationId: 'listObjects',
        correlationId: 'c-3',
        pathParams: { account: 'a/../b?c#d' },
        query: { page: '1', next: 'x&y=z' },
    });
    strict_1.default.equal(built.url.href, 'https://api.fake-provider.test/v1/accounts/a%2F..%2Fb%3Fc%23d/objects?page=1&next=x%26y%3Dz');
    for (const account of ['..', '.', ''])
        strict_1.default.throws(() => (0, connector_transport_js_1.buildConnectorRequest)(DEFINITION, {
            operationId: 'listObjects',
            correlationId: 'c-4',
            pathParams: { account },
        }), refused('connector.parameterRefused'));
    strict_1.default.throws(() => (0, connector_transport_js_1.buildConnectorRequest)(DEFINITION, {
        operationId: 'toString',
        correlationId: 'c-5',
    }), refused('connector.operationUnknown'));
});
liveTest('INT-1b: the live transport refuses redirects, sets a deadline, applies the secret only as Authorization, and filters response headers', async () => {
    const spy = fetchSpy(() => new Response('{"ok":true}', {
        status: 200,
        headers: {
            'content-type': 'application/json',
            'set-cookie': 'a=b',
            'x-request-id': 'r',
        },
    }));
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
    strict_1.default.deepEqual(response, {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-request-id': 'r' },
        body: '{"ok":true}',
    });
    const [call] = spy.calls;
    strict_1.default.equal(call.init.redirect, 'error', 'the live request does not refuse redirects');
    strict_1.default.ok(call.init.signal instanceof AbortSignal);
    strict_1.default.equal(call.init.headers.authorization, `Bearer ${CANARY}`);
    strict_1.default.equal(JSON.stringify(response).includes(CANARY), false);
});
liveTest('INT-1b: a transport failure carries a code and the correlation id, never the URL or the secret', async () => {
    const resolver = await resolverWithCanary();
    const failing = live({
        resolver,
        fetchImpl: ((_url, init) => Promise.reject(new Error(`connect failed for ${String(init.headers.authorization)}`))),
    });
    const caught = await failing
        .send(DEFINITION, {
        operationId: 'listObjects',
        correlationId: 'c-7',
        pathParams: { account: 'acct-7' },
        connection: CONNECTION,
    })
        .catch((error) => error);
    strict_1.default.ok(caught instanceof connector_transport_js_1.ConnectorTransportError);
    strict_1.default.equal(caught.code, 'connector.unavailable');
    strict_1.default.equal(caught.correlationId, 'c-7');
    const text = `${caught.message}\n${caught.stack ?? ''}\n${JSON.stringify(caught)}`;
    strict_1.default.equal(text.includes(CANARY), false);
    strict_1.default.equal(text.includes('fake-provider.test'), false);
    const big = live({
        fetchImpl: fetchSpy(() => new Response('x'.repeat(2_048))).impl,
    });
    await strict_1.default.rejects(big.send(DEFINITION, {
        operationId: 'echo',
        correlationId: 'c-8',
        hostLabel: 'north-shop',
    }), refused('connector.responseTooLarge'));
    await strict_1.default.rejects(big.send(DEFINITION, {
        operationId: 'echo',
        correlationId: 'c-9',
        hostLabel: 'north-shop',
        body: 'y'.repeat(65),
    }), refused('connector.requestTooLarge'));
});
(0, node_test_1.default)('INT-1b: the recorded transport answers only from fixtures; the secret resolves but is never part of the recording', async () => {
    await withFetchTripwire(async () => {
        const transport = new connector_transport_js_1.RecordedTransport((0, connector_fixtures_js_1.loadConnectorFixtures)('fake-provider', 'basic'), {
            resolver: await resolverWithCanary(),
        });
        const listed = await transport.send(DEFINITION, {
            operationId: 'listObjects',
            correlationId: 'c-10',
            pathParams: { account: 'acct-7' },
            query: { page: '1' },
            connection: CONNECTION,
        });
        strict_1.default.equal(listed.status, 200);
        strict_1.default.deepEqual(listed.headers, {
            'content-type': 'application/json',
            'x-request-id': 'fake-req-1',
        });
        strict_1.default.equal(JSON.parse(listed.body).objects[0].id, '58');
        const echoed = await transport.send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-11',
            hostLabel: 'north-shop',
            body: '{"hello":"fixture"}',
        });
        strict_1.default.equal(echoed.status, 201);
        strict_1.default.equal(transport.sent.length, 2);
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
            await strict_1.default.rejects(transport.send(DEFINITION, request), refused('connector.unrecordedRequest'), `an unrecorded request was answered: ${request.correlationId}`);
    });
});
/**
 * Secret-shaped values are built at run time from harmless fragments: no
 * credential-shaped literal sits in the source (a leak scanner reads it).
 */
const b64url = (text) => Buffer.from(text).toString('base64url');
const JWT = [
    b64url('{"alg":"HS256"}'),
    b64url('{"sub":"1"}'),
    b64url('sig'),
].join('.');
const HEX_KEY = (0, node_crypto_1.createHash)('sha1').update('int1b-fixture-key').digest('hex');
(0, node_test_1.default)('INT-1b: a fixture that carries a credential or an auth header is refused, and every committed fixture is clean', () => {
    const [clean] = (0, connector_fixtures_js_1.loadConnectorFixtures)('fake-provider', 'basic');
    const tainted = [
        {
            ...clean,
            response: { ...clean.response, headers: { 'Set-Cookie': 'session=1' } },
        },
        {
            ...clean,
            response: {
                ...clean.response,
                body: JSON.stringify({ access_token: JWT }),
            },
        },
        {
            ...clean,
            request: {
                ...clean.request,
                url: `${clean.request.url}&key=${HEX_KEY}`,
            },
        },
    ];
    for (const exchange of tainted) {
        strict_1.default.equal((0, connector_transport_js_1.fixtureCarriesSecret)(exchange), true);
        strict_1.default.throws(() => new connector_transport_js_1.RecordedTransport([exchange]), refused('connector.fixtureRefused'));
    }
    const scenarios = (0, connector_fixtures_js_1.connectorFixtureScenarios)();
    strict_1.default.ok(scenarios.length > 0);
    for (const [connector, scenario] of scenarios)
        for (const exchange of (0, connector_fixtures_js_1.loadConnectorFixtures)(connector, scenario))
            strict_1.default.equal((0, connector_transport_js_1.fixtureCarriesSecret)(exchange), false, `${connector}/${scenario}`);
});
liveTest('INT-1b: CI and every non-demo process bind the recorded transport; a real host is unreachable through it', async () => {
    await withFetchTripwire(async () => {
        const spy = fetchSpy();
        for (const environment of [
            {},
            { CI: 'true', NORTH_STAR_CONNECTOR_DEMO: '1' },
            { CI: '1', NORTH_STAR_CONNECTOR_DEMO: '1' },
            { NORTH_STAR_CONNECTOR_DEMO: 'yes' },
        ]) {
            const transport = (0, connector_transport_js_1.selectConnectorTransport)({
                environment,
                exchanges: [],
                localDemo: true,
                fetchImpl: spy.impl,
            });
            strict_1.default.equal(transport.kind, 'recorded', JSON.stringify(environment));
            const real = {
                ...DEFINITION,
                allowedHosts: ['quickbooks.api.intuit.com'],
                operations: {
                    query: {
                        ...DEFINITION.operations.listObjects,
                        host: 'quickbooks.api.intuit.com',
                        path: '/v3/company/1/query',
                    },
                },
            };
            await strict_1.default.rejects(transport.send(real, { operationId: 'query', correlationId: 'c-15' }), refused('connector.unrecordedRequest'), 'an unrecorded request to a real host was answered');
        }
        strict_1.default.equal(spy.calls.length, 0);
        strict_1.default.equal((0, connector_transport_js_1.selectConnectorTransport)({
            environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
            exchanges: [],
            localDemo: true,
        }).kind, 'live');
    });
});
// ---------------------------------------------------------------------------
// Fix round (docs/execution/reviews/INT-1b-review.md).
// ---------------------------------------------------------------------------
/** Two local HTTP servers; the transport's https URL is rewritten onto them. */
async function localServer(handler) {
    const server = (0, node_http_1.createServer)(handler);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address();
    return {
        server,
        origin: `http://127.0.0.1:${String(port)}`,
        close: async () => {
            server.closeAllConnections();
            await new Promise((done) => server.close(() => done()));
        },
    };
}
/** The platform fetch, pointed at a local server: no outbound network. */
function localFetch(origin, after) {
    return (async (url, init) => {
        const target = new URL(String(url));
        const response = await globalThis.fetch(`${origin}${target.pathname}${target.search}`, init);
        after?.();
        return response;
    });
}
liveTest('INT-1b: the live send re-checks the demo rule itself: under CI or without the switch it refuses before any I/O', async () => {
    const spy = fetchSpy();
    const environment = {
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
            .catch((error) => error);
        strict_1.default.equal(spy.calls.length, 0, 'a live send reached the network outside the demo');
        strict_1.default.ok(refused('connector.realProviderOutsideDemo')(outcome));
        strict_1.default.equal(outcome.correlationId, 'c-20');
    }
});
liveTest('INT-1b: a request is refused when its connection belongs to another connector', async () => {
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
        .catch((error) => error);
    strict_1.default.equal(spy.calls.length, 0, 'a crossed connection reached the network');
    strict_1.default.ok(refused('connector.connectionMismatch')(outcome));
});
liveTest('INT-1b: a redirect from the provider is refused and never followed to another host', async () => {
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
            .catch((error) => error);
        strict_1.default.equal(targetHits, 0, 'the redirect was followed to another host');
        strict_1.default.ok(refused('connector.redirectRefused')(outcome), String(outcome));
        strict_1.default.equal(outcome.correlationId, 'c-22');
    }
    finally {
        await provider.close();
        await target.close();
    }
});
liveTest('INT-1b: a deadline that fires while the body is being read is a timeout, not unavailable', async () => {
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
            fetchImpl: localFetch(provider.origin, () => setImmediate(() => deadline.abort(new DOMException('deadline', 'TimeoutError')))),
        });
        const outcome = await transport
            .send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-23',
            hostLabel: 'north-shop',
        })
            .catch((error) => error);
        strict_1.default.equal(outcome.code, 'connector.timeout', 'a deadline during the body was not reported as a timeout');
        strict_1.default.equal(outcome.correlationId, 'c-23');
    }
    finally {
        await provider.close();
    }
});
liveTest('INT-1b: cookies and credentials never come back to the caller, whatever the definition lists', async () => {
    const transport = live({
        fetchImpl: fetchSpy(() => new Response('{}', {
            status: 200,
            headers: {
                'set-cookie': 'session=1',
                authorization: 'Bearer echoed',
                'x-request-id': 'r',
            },
        })).impl,
    });
    const response = await transport.send({
        ...DEFINITION,
        responseHeaders: ['set-cookie', 'Authorization', 'x-request-id'],
    }, { operationId: 'echo', correlationId: 'c-24', hostLabel: 'north-shop' });
    // Only the floor is asserted here; the allow-list has its own test.
    strict_1.default.deepEqual(Object.keys(response.headers).filter((name) => ['set-cookie', 'authorization'].includes(name)), [], 'a cookie or credential header reached the caller');
    strict_1.default.equal(response.headers['x-request-id'], 'r');
});
(0, node_test_1.default)('INT-1b: a path placeholder left unfilled, or a parameter no placeholder names, is refused rather than sent', () => {
    const definition = {
        ...DEFINITION,
        operations: {
            snake: {
                ...DEFINITION.operations.listObjects,
                path: '/v1/{order_id}/x/{id}',
            },
            typo: { ...DEFINITION.operations.listObjects, path: '/v1/{order-id}/x' },
        },
    };
    strict_1.default.equal((0, connector_transport_js_1.buildConnectorRequest)(definition, {
        operationId: 'snake',
        correlationId: 'c-25',
        pathParams: { order_id: '5', id: '7' },
    }).url.href, 'https://api.fake-provider.test/v1/5/x/7');
    for (const [operationId, pathParams, label] of [
        ['typo', {}, 'an unfilled placeholder was sent'],
        [
            'snake',
            { order_id: '5', id: '7', extra: '9' },
            'an unused parameter was accepted',
        ],
    ])
        strict_1.default.throws(() => (0, connector_transport_js_1.buildConnectorRequest)(definition, {
            operationId,
            correlationId: 'c-26',
            pathParams,
        }), refused('connector.parameterRefused'), label);
});
liveTest('INT-1b: a missing or unreadable slot leaves send with its code and the correlation id', async () => {
    const resolver = await resolverWithCanary();
    const missing = { ...SLOT, slot: 'refresh_token' };
    for (const transport of [
        live({ fetchImpl: fetchSpy().impl, resolver }),
        new connector_transport_js_1.RecordedTransport((0, connector_fixtures_js_1.loadConnectorFixtures)('fake-provider', 'basic'), {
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
            .catch((error) => error);
        strict_1.default.ok(outcome instanceof connector_transport_js_1.ConnectorTransportError, `${transport.kind}: a slot error left send without a correlation id`);
        strict_1.default.equal(outcome.code, 'connector.secretMissing');
        strict_1.default.equal(outcome.correlationId, 'c-27');
    }
});
liveTest('INT-1b: the auth scheme and body encoding come from the definition: Bearer, Basic, a named header, a form with a secret field', async () => {
    const keyring = (0, connector_secrets_js_1.keyringFromText)(`kek-1=${(0, node_crypto_1.randomBytes)(32).toString('base64')}`);
    const resolver = new connector_secrets_js_1.SecretResolver({ status: 'ready', keyring }, new connector_secrets_js_1.MemorySecretSlotStore());
    const client = { ...SLOT, slot: 'client_pair' };
    const refresh = { ...SLOT, slot: 'refresh_token' };
    await resolver.store(SLOT, CANARY);
    await resolver.store(client, 'fake-client:fake-client-secret');
    await resolver.store(refresh, 'refresh+value/1');
    const definition = {
        ...DEFINITION,
        operations: {
            ...DEFINITION.operations,
            token: {
                ...DEFINITION.operations.echo,
                host: 'api.fake-provider.test',
                path: '/oauth/token',
                auth: { scheme: 'basic' },
                encoding: 'form',
                maxRequestBytes: 256,
            },
            shop: {
                ...DEFINITION.operations.listObjects,
                path: '/v1/shop',
                auth: { scheme: 'header', header: 'x-shopify-access-token' },
            },
            reserved: {
                ...DEFINITION.operations.listObjects,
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
    const headers = spy.calls.map((call) => call.init.headers);
    strict_1.default.equal(headers[0].authorization, `Bearer ${CANARY}`);
    strict_1.default.equal(headers[1].authorization, `Basic ${Buffer.from('fake-client:fake-client-secret').toString('base64')}`, 'Basic auth is not base64(user:password)');
    strict_1.default.equal(headers[1]['content-type'], 'application/x-www-form-urlencoded');
    strict_1.default.equal(spy.calls[1].init.body, 'grant_type=refresh_token&refresh_token=refresh%2Bvalue%2F1');
    strict_1.default.equal(headers[2]['x-shopify-access-token'], CANARY);
    strict_1.default.equal(headers[2].authorization, undefined);
    await strict_1.default.rejects(transport.send(definition, {
        operationId: 'reserved',
        correlationId: 'c-33',
        connection: CONNECTION,
    }), refused('connector.definitionRefused'));
    await strict_1.default.rejects(transport.send(definition, {
        operationId: 'token',
        correlationId: 'c-34',
        body: '{}',
    }), refused('connector.parameterRefused'));
    // Recorded: the secret form field is recorded as a placeholder.
    const recorded = new connector_transport_js_1.RecordedTransport([
        {
            request: {
                method: 'POST',
                url: 'https://api.fake-provider.test/oauth/token',
                body: 'grant_type=refresh_token&refresh_token=%5Bsecret%5D',
                authorized: true,
            },
            response: { status: 200, headers: {}, body: '{"expires_in":3600}' },
        },
    ], { resolver });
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
    strict_1.default.equal(answered.status, 200);
});
/** Credential-shaped at run time; no literal token sits in the source. */
const TOKEN = [
    'tok',
    Array.from({ length: 13 }, (_, index) => String.fromCharCode(65 + index) + String(index % 10)).join(''),
].join('_');
(0, node_test_1.default)('INT-1b: a credential is found wherever a fixture can hide it', () => {
    const [clean] = (0, connector_fixtures_js_1.loadConnectorFixtures)('fake-provider', 'basic');
    const withResponse = (patch) => ({
        ...clean,
        response: { ...clean.response, ...patch },
    });
    const rows = [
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
                ...clean,
                request: {
                    ...clean.request,
                    url: `https://api.fake-provider.test/bot/${TOKEN}/send`,
                },
            },
        ],
        [
            // Only the decoded segment shows it: raw, `%2B` splits it in two.
            'a percent-encoded URL path segment',
            {
                ...clean,
                request: {
                    ...clean.request,
                    url: `https://api.fake-provider.test/bot/${encodeURIComponent(`${TOKEN.slice(0, 15)}+${TOKEN.slice(15)}`)}/send`,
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
            { ...clean, request: { ...clean.request, url: 'not a url' } },
        ],
    ];
    for (const [label, exchange] of rows) {
        strict_1.default.equal((0, connector_transport_js_1.fixtureCarriesSecret)(exchange), true, `missed: ${label}`);
        strict_1.default.throws(() => new connector_transport_js_1.RecordedTransport([exchange]), refused('connector.fixtureRefused'), label);
    }
});
// ---------------------------------------------------------------------------
// Fix round 2 (docs/execution/reviews/INT-1b-confirm.md, items 2, 3, 6, 7).
// ---------------------------------------------------------------------------
(0, node_test_1.default)('INT-1b: under the real CI, or without the real demo switch, the factory refuses live whatever environment the caller injects', async () => {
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
        ])
            await withProcessEnvironment(real, async () => {
                const transport = (0, connector_transport_js_1.selectConnectorTransport)({
                    environment: injected,
                    exchanges: [],
                    localDemo: true,
                    fetchImpl: spy.impl,
                });
                strict_1.default.equal(transport.kind, 'recorded', `an injected environment replaced the real one: ${JSON.stringify(real)}`);
                await strict_1.default.rejects(transport.send(DEFINITION, {
                    operationId: 'echo',
                    correlationId: 'c-40',
                    hostLabel: 'north-shop',
                }), refused('connector.unrecordedRequest'), 'an unrecorded request was answered under the real CI');
            });
        // A live transport bound in a demo process refuses once the real process
        // turns CI on, whatever it was handed.
        const transport = await withProcessEnvironment(DEMO_PROCESS, () => live({ fetchImpl: spy.impl }));
        await withProcessEnvironment({ CI: 'true', NORTH_STAR_CONNECTOR_DEMO: '1' }, async () => {
            const outcome = await transport
                .send(DEFINITION, {
                operationId: 'echo',
                correlationId: 'c-41',
                hostLabel: 'north-shop',
            })
                .catch((error) => error);
            strict_1.default.ok(refused('connector.realProviderOutsideDemo')(outcome), 'an injected environment replaced the real CI at send');
        });
        strict_1.default.equal(spy.calls.length, 0, 'a live send reached the network under the real CI');
    });
});
liveTest('INT-1b: live calls need local-demo identity mode: outside it the factory binds the recorded transport', async () => {
    const spy = fetchSpy();
    strict_1.default.equal((0, connector_transport_js_1.realProviderCallsAllowed)({ NORTH_STAR_CONNECTOR_DEMO: '1' }, false), false, 'live calls were allowed outside local-demo identity mode');
    const transport = (0, connector_transport_js_1.selectConnectorTransport)({
        environment: { NORTH_STAR_CONNECTOR_DEMO: '1' },
        exchanges: [],
        localDemo: false,
        fetchImpl: spy.impl,
    });
    strict_1.default.equal(transport.kind, 'recorded', 'live calls were allowed outside local-demo identity mode');
    strict_1.default.equal((0, connector_transport_js_1.realProviderCallsAllowed)({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true), true);
    strict_1.default.equal(spy.calls.length, 0);
});
liveTest("INT-1b: the connection's own auth header is never echoed back to the caller, whatever responseHeaders lists", async () => {
    const resolver = await resolverWithCanary();
    const definition = {
        ...DEFINITION,
        auth: { scheme: 'header', header: 'x-api-key' },
        operations: {
            ...DEFINITION.operations,
            shop: {
                ...DEFINITION.operations.listObjects,
                path: '/v1/shop',
                auth: { scheme: 'header', header: 'x-shop-token' },
            },
        },
        responseHeaders: ['X-Api-Key', 'x-shop-token', 'x-request-id'],
    };
    const transport = live({
        resolver,
        fetchImpl: ((_url, init) => {
            const sent = init.headers;
            return Promise.resolve(new Response('{}', {
                status: 200,
                headers: {
                    'x-api-key': sent['x-api-key'] ?? 'none',
                    'x-shop-token': sent['x-shop-token'] ?? 'none',
                    'x-request-id': 'r',
                },
            }));
        }),
    });
    for (const [operationId, pathParams] of [
        ['listObjects', { account: 'acct-7' }],
        ['shop', {}],
    ]) {
        const response = await transport.send(definition, {
            operationId,
            correlationId: 'c-42',
            pathParams,
            connection: CONNECTION,
        });
        strict_1.default.deepEqual(Object.keys(response.headers).filter((name) => ['x-api-key', 'x-shop-token'].includes(name)), [], `the connection's own auth header was echoed to the caller (${operationId})`);
        strict_1.default.equal(response.headers['x-request-id'], 'r');
        strict_1.default.equal(JSON.stringify(response).includes(CANARY), false);
    }
});
(0, node_test_1.default)('INT-1b: a token followed by a full stop, or inside a URL path in a body or a header, is found in a fixture', () => {
    const [clean] = (0, connector_fixtures_js_1.loadConnectorFixtures)('fake-provider', 'basic');
    const withResponse = (patch) => ({
        ...clean,
        response: { ...clean.response, ...patch },
    });
    const rows = [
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
        strict_1.default.equal((0, connector_transport_js_1.fixtureCarriesSecret)(exchange), true, `missed (full stop or URL path): ${label}`);
    strict_1.default.equal((0, connector_transport_js_1.fixtureCarriesSecret)(withResponse({
        body: JSON.stringify({
            note: 'Fixture object, page 2.',
            next: 'https://api.fake-provider.test/v1/accounts/acct-7/objects?page=2',
        }),
    })), false, 'an ordinary sentence or link was refused');
});
// TRAIN-8 (INT-1b confirm 2, items 12 and 14).
(0, node_test_1.default)('TRAIN-8: a real CI of "0" or "false" counts as CI, as in the address-provider precedent; an empty CI does not', async () => {
    for (const ci of ['0', 'false', 'true', '1'])
        await withProcessEnvironment({ CI: ci, NORTH_STAR_CONNECTOR_DEMO: '1' }, () => strict_1.default.equal((0, connector_transport_js_1.realProviderCallsAllowed)({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true), false, `a real CI of "${ci}" allowed live provider calls`));
    await withProcessEnvironment({ CI: '', NORTH_STAR_CONNECTOR_DEMO: '1' }, () => strict_1.default.equal((0, connector_transport_js_1.realProviderCallsAllowed)({ NORTH_STAR_CONNECTOR_DEMO: '1' }, true), true, 'an empty CI (not CI in the precedent) refused a demo process'));
    for (const ci of ['0', 'false'])
        await withProcessEnvironment(DEMO_PROCESS, () => strict_1.default.equal((0, connector_transport_js_1.realProviderCallsAllowed)({ CI: ci, NORTH_STAR_CONNECTOR_DEMO: '1' }, true), false, `an injected CI of "${ci}" did not narrow`));
});
liveTest('TRAIN-8: live() without a fetch spy reaches the default tripwire, never the platform fetch', async () => {
    await withFetchTripwire(async () => {
        const before = defaultFetchCalls;
        const transport = live();
        const caught = await transport
            .send(DEFINITION, {
            operationId: 'echo',
            correlationId: 'c-tripwire',
            hostLabel: 'north-shop',
        })
            .catch((error) => error);
        strict_1.default.ok(caught instanceof connector_transport_js_1.ConnectorTransportError);
        strict_1.default.equal(defaultFetchCalls, before + 1, 'live() without a spy did not reach its default tripwire');
        // This call was made on purpose; the final check counts only others.
        defaultFetchCalls = before;
    });
});
