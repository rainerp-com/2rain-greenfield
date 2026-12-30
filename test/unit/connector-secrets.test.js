"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INT-1b: connection secrets (design note INTEGRATIONS §3.2, I3; design read
 * amendment 6). A canary secret is sealed into a slot, resolved, and pushed
 * through every way a value leaves the process — a log line, an error, a
 * browser JSON response, a model request — and must appear in none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_http_1 = require("node:http");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const connector_transport_js_1 = require("../../packages/postgres-provider/src/connector-transport.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const keys_js_1 = require("../../packages/operations-agent/src/keys.js");
const openai_model_js_1 = require("../../packages/operations-agent/src/openai-model.js");
const logger_js_1 = require("../../packages/observability/src/logger.js");
const connector_secrets_js_1 = require("../../packages/postgres-provider/src/connector-secrets.js");
// Not credential-shaped, so the repository secret scan stays clean.
const CANARY = 'canary-int1b-plaintext-do-not-leak';
const SLOT = {
    tenantId: '00000000-0000-4000-8000-000000000001',
    environmentId: '00000000-0000-4000-8000-000000000002',
    companyId: '00000000-0000-4000-8000-000000000003',
    connectionId: '00000000-0000-4000-8000-000000000004',
    slot: 'access_token',
};
function kekLine(id) {
    return `${id}=${(0, node_crypto_1.randomBytes)(32).toString('base64')}`;
}
function ready(text = kekLine('kek-1')) {
    const keyring = (0, connector_secrets_js_1.keyringFromText)(text);
    strict_1.default.ok(keyring);
    return { status: 'ready', keyring };
}
async function withCanary(fn) {
    const resolver = new connector_secrets_js_1.SecretResolver(ready(), new connector_secrets_js_1.MemorySecretSlotStore());
    await resolver.store(SLOT, CANARY);
    return resolver.use(SLOT, 'provider-request', fn);
}
(0, node_test_1.default)('INT-1b: a sealed slot resolves inside use, and its value is gone once use returns', async () => {
    let escaped;
    const seen = await withCanary((secret) => {
        escaped = secret;
        return secret.reveal();
    });
    strict_1.default.equal(seen, CANARY);
    strict_1.default.throws(() => escaped.reveal(), /connector\.secretScopeEnded/u);
});
(0, node_test_1.default)('INT-1b: the secret value prints [secret] on every serialization path a log line or response takes', async () => {
    const lines = [];
    await withCanary((secret) => {
        const logger = new logger_js_1.StructuredLogger({ sink: (line) => lines.push(line) });
        const context = { correlationId: 'c-1', traceId: 't-1' };
        logger.info('connector.call', context, { token: String(secret) });
        logger.info('connector.call', context, { token: `${secret}` });
        logger.error('connector.failed', context, 'connector.unavailable', secret);
        lines.push(JSON.stringify({ secret }));
        lines.push((0, node_util_1.inspect)({ secret }));
        lines.push((0, node_util_1.format)('%s %o %j', secret, secret, { secret }));
        lines.push(JSON.stringify({ ...secret }));
        lines.push(JSON.stringify(structuredClone({ wrapped: { secret } })));
    });
    const joined = lines.join('\n');
    strict_1.default.ok(joined.includes('[secret]'));
    strict_1.default.equal(joined.includes(CANARY), false, 'the secret reached a log line');
});
(0, node_test_1.default)('INT-1b: an error thrown inside use that carries the plaintext reaches the caller redacted', async () => {
    const caught = await withCanary((secret) => {
        throw new Error(`provider said no to ${secret.reveal()}`);
    }).catch((error) => error);
    strict_1.default.ok(caught instanceof Error);
    strict_1.default.equal(`${caught.message}\n${caught.stack ?? ''}`.includes(CANARY), false, 'the plaintext reached an error');
    strict_1.default.match(caught.message, /\[secret\]/u);
});
(0, node_test_1.default)('INT-1b: a browser JSON response built from a connection never carries the secret', async () => {
    let body = '';
    await withCanary((secret) => {
        const response = {
            setHeader: () => undefined,
            end: (text) => {
                body = text;
            },
        };
        (0, staff_protocol_js_1.json)(response, { connection: SLOT.connectionId, token: secret });
    });
    strict_1.default.equal(body.includes(CANARY), false, 'the secret reached a browser response');
    strict_1.default.match(body, /"token":"\[secret\]"/u);
});
(0, node_test_1.default)('INT-1b: a model request that is handed the secret carries [secret], never the value', async () => {
    const bodies = [];
    const server = (0, node_http_1.createServer)((request, response) => {
        let text = '';
        request.on('data', (chunk) => (text += chunk.toString()));
        request.on('end', () => {
            bodies.push(text);
            response.writeHead(200, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ status: 'completed', output: [] }));
        });
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
        const { port } = server.address();
        const model = (0, openai_model_js_1.openAiModel)({
            key: new keys_js_1.ModelKey('local-stand-in-credential-0123456789'),
            modelId: 'gpt-test',
            effort: 'low',
            baseURL: `http://127.0.0.1:${String(port)}`,
        });
        await withCanary((secret) => model.next({
            system: `Connection context: ${JSON.stringify({ slot: SLOT.slot, secret })}`,
            tools: [],
            conversation: [
                { role: 'user', text: `Map these columns. Token: ${secret}` },
            ],
        }));
    }
    finally {
        server.closeAllConnections();
        await new Promise((done) => server.close(() => done()));
    }
    strict_1.default.equal(bodies.length, 1);
    strict_1.default.ok(bodies[0].includes('[secret]'));
    strict_1.default.equal(bodies[0].includes(CANARY), false, 'the secret reached a model request');
});
(0, node_test_1.default)('INT-1b: a sealed row moved to another connection, slot or version does not open', async () => {
    const store = new connector_secrets_js_1.MemorySecretSlotStore();
    const resolver = new connector_secrets_js_1.SecretResolver(ready(), store);
    await resolver.store(SLOT, CANARY);
    const row = (await store.read(SLOT));
    // INT-1a's generated `aad` column text, byte for byte.
    strict_1.default.equal(Buffer.from(row.aad).toString('utf8'), `${SLOT.tenantId}|${SLOT.environmentId}|${SLOT.companyId}|${SLOT.connectionId}|access_token|1`);
    for (const other of [
        { ...SLOT, connectionId: '00000000-0000-4000-8000-0000000000ff' },
        { ...SLOT, companyId: '00000000-0000-4000-8000-0000000000fe' },
        { ...SLOT, slot: 'refresh_token' },
    ]) {
        store.put(other, row);
        await strict_1.default.rejects(resolver.use(other, 'provider-request', (secret) => secret.reveal()), (error) => error instanceof connector_secrets_js_1.ConnectorSecretError &&
            error.code === 'connector.secretUnreadable');
    }
    store.put(SLOT, { ...row, version: row.version + 1 });
    await strict_1.default.rejects(resolver.use(SLOT, 'provider-request', (secret) => secret.reveal()), /connector\.secretUnreadable/u);
});
(0, node_test_1.default)('INT-1b: a tampered ciphertext or an unknown key id does not open', async () => {
    const store = new connector_secrets_js_1.MemorySecretSlotStore();
    const resolver = new connector_secrets_js_1.SecretResolver(ready(), store);
    await resolver.store(SLOT, CANARY);
    const row = (await store.read(SLOT));
    const flipped = Buffer.from(row.ciphertext);
    flipped[flipped.length - 1] ^= 1;
    store.put(SLOT, { ...row, ciphertext: flipped });
    await strict_1.default.rejects(resolver.use(SLOT, 'provider-request', () => 0), /secretUnreadable/u);
    store.put(SLOT, { ...row, kekId: 'kek-9' });
    await strict_1.default.rejects(resolver.use(SLOT, 'provider-request', () => 0), /secretUnreadable/u);
});
(0, node_test_1.default)('INT-1b: KEK rotation: the newest line seals, every line still opens', async () => {
    const first = kekLine('kek-1');
    const store = new connector_secrets_js_1.MemorySecretSlotStore();
    await new connector_secrets_js_1.SecretResolver(ready(first), store).store(SLOT, CANARY);
    const rotated = new connector_secrets_js_1.SecretResolver(ready(`${first}\n${kekLine('kek-2')}`), store);
    strict_1.default.equal(await rotated.use(SLOT, 'oauth-refresh', (s) => s.reveal()), CANARY);
    strict_1.default.equal(await rotated.store(SLOT, 'next-value'), 2);
    strict_1.default.equal((await store.read(SLOT)).kekId, 'kek-2');
    await strict_1.default.rejects(store.write(SLOT, { ...(await store.read(SLOT)), version: 2 }), /secretVersionConflict/u);
});
(0, node_test_1.default)('INT-1b: a missing or refused KEK file never throws at boot; connections report not configured', async () => {
    strict_1.default.deepEqual(await (0, connector_secrets_js_1.loadSecretKeyring)({}), {
        status: 'not-configured',
        reason: 'unset',
    });
    strict_1.default.deepEqual(await (0, connector_secrets_js_1.loadSecretKeyring)({ [connector_secrets_js_1.SECRET_KEK_FILE_VARIABLE]: 'relative/kek' }), {
        status: 'not-configured',
        reason: 'refused',
    });
    const directory = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'int1b-kek-'));
    const file = (0, node_path_1.join)(directory, 'kek');
    (0, node_fs_1.writeFileSync)(file, kekLine('kek-1'));
    (0, node_fs_1.chmodSync)(file, 0o644);
    const environment = { [connector_secrets_js_1.SECRET_KEK_FILE_VARIABLE]: file };
    strict_1.default.equal((await (0, connector_secrets_js_1.loadSecretKeyring)(environment)).status, 'not-configured', 'a group- or world-readable KEK file was accepted');
    (0, node_fs_1.chmodSync)(file, 0o600);
    strict_1.default.equal((await (0, connector_secrets_js_1.loadSecretKeyring)(environment)).status, 'ready');
    strict_1.default.equal((await (0, connector_secrets_js_1.loadSecretKeyring)(environment, directory)).status, 'not-configured', 'a KEK file inside the checkout is refused');
    (0, node_fs_1.writeFileSync)(file, 'kek-1=short');
    strict_1.default.equal((await (0, connector_secrets_js_1.loadSecretKeyring)(environment)).status, 'not-configured');
    strict_1.default.equal((await (0, connector_secrets_js_1.loadSecretKeyring)({
        [connector_secrets_js_1.SECRET_KEK_FILE_VARIABLE]: (0, node_path_1.join)(directory, 'absent'),
    })).status, 'not-configured');
    const resolver = new connector_secrets_js_1.SecretResolver(await (0, connector_secrets_js_1.loadSecretKeyring)({}), new connector_secrets_js_1.MemorySecretSlotStore());
    strict_1.default.equal(resolver.status, 'not-configured');
    await strict_1.default.rejects(resolver.use(SLOT, 'provider-request', () => 0), (error) => error instanceof connector_secrets_js_1.ConnectorSecretError &&
        error.code === 'connector.secretsNotConfigured' &&
        error.message === 'connector.secretsNotConfigured');
});
/**
 * Secret-shaped values are built at run time from harmless fragments: no
 * credential-shaped literal sits in the source (a leak scanner reads it).
 */
const b64url = (text) => Buffer.from(text).toString('base64url');
const SHAPED = {
    jwt: [
        b64url('{"alg":"HS256"}'),
        b64url('{"sub":"1"}'),
        b64url('signature'),
    ].join('.'),
    card: ['4111', '1111', '1111', '1111'].join(' '),
    base64: Buffer.from(`CHANGE-ME-${'1234567890'.repeat(2)}`).toString('base64'),
    hex: (0, node_crypto_1.createHash)('sha1').update('int1b-classifier').digest('hex'),
};
(0, node_test_1.default)('INT-1b: the credential-shape classifier flags tokens, JWTs and card numbers, not ordinary values', () => {
    for (const value of [
        SHAPED.jwt,
        'Bearer abc',
        SHAPED.card,
        SHAPED.base64,
        SHAPED.hex,
    ])
        strict_1.default.equal((0, connector_secrets_js_1.looksLikeCredential)(value), true, value);
    for (const value of [
        'Fixture object',
        '58',
        '2026-11-30',
        'gid://shopify/Order/1001',
        '1234567890123',
        'customer_number',
        'acct-7',
    ])
        strict_1.default.equal((0, connector_secrets_js_1.looksLikeCredential)(value), false, value);
});
// ---------------------------------------------------------------------------
// Fix round (docs/execution/reviews/INT-1b-review.md findings 1 and 10).
// ---------------------------------------------------------------------------
/** Every way a caught value is printed: inspect (all of it), JSON, String, stack. */
function rendered(value) {
    const parts = [
        (0, node_util_1.inspect)(value, { showHidden: true, depth: Infinity, getters: true }),
    ];
    try {
        parts.push(JSON.stringify(value) ?? '');
    }
    catch {
        // circular: inspect above already walked it
    }
    try {
        parts.push(String(value));
    }
    catch {
        // no string form
    }
    if (value instanceof Error)
        parts.push(value.stack ?? '');
    return parts.join('\n');
}
async function caughtFrom(secret, fn) {
    const resolver = new connector_secrets_js_1.SecretResolver(ready(), new connector_secrets_js_1.MemorySecretSlotStore());
    await resolver.store(SLOT, secret);
    return resolver
        .use(SLOT, 'provider-request', (value) => {
        fn(value);
        return 'returned';
    })
        .then(() => strict_1.default.fail('the thrower returned'), (error) => error);
}
(0, node_test_1.default)('INT-1b: an error that carries the plaintext anywhere in its graph, or in an encoded form, reaches the caller redacted', async () => {
    const base64 = Buffer.from(CANARY).toString('base64');
    const basic = Buffer.from(`client-id:${CANARY}`).toString('base64');
    const rows = [
        [
            'cause',
            CANARY,
            (s) => {
                throw new Error('request failed', {
                    cause: new Error(`401 for Bearer ${s.reveal()}`),
                });
            },
        ],
        [
            'own property',
            CANARY,
            (s) => {
                const error = new Error('bad');
                error.requestHeaders = { authorization: `Bearer ${s.reveal()}` };
                throw error;
            },
        ],
        [
            'thrown non-Error object',
            CANARY,
            (s) => {
                throw { message: `x ${s.reveal()}` };
            },
        ],
        [
            'AggregateError.errors',
            CANARY,
            (s) => {
                throw new AggregateError([new Error(s.reveal())], 'many');
            },
        ],
        [
            'thrown string',
            CANARY,
            (s) => {
                throw `plain ${s.reveal()}`;
            },
        ],
        [
            'base64 of the value',
            base64,
            (s) => {
                throw new Error(`basic ${Buffer.from(s.reveal()).toString('base64')}`);
            },
        ],
        [
            'Basic base64(user:secret)',
            basic,
            (s) => {
                const error = new Error('denied');
                error.header = `Basic ${Buffer.from(`client-id:${s.reveal()}`).toString('base64')}`;
                throw error;
            },
        ],
    ];
    for (const [label, carrier, thrower] of rows) {
        const caught = await caughtFrom(CANARY, thrower);
        const text = rendered(caught);
        strict_1.default.equal(text.includes(CANARY) || text.includes(carrier), false, `the plaintext left use through: ${label}`);
    }
    // A value that carries nothing passes through untouched: codes stay codes.
    const transportError = new connector_transport_js_1.ConnectorTransportError('connector.timeout', 'c-1');
    strict_1.default.equal(await caughtFrom(CANARY, () => {
        throw transportError;
    }), transportError);
    const plain = new Error('upstream said 503', { cause: new Error('reset') });
    strict_1.default.equal(await caughtFrom(CANARY, () => {
        throw plain;
    }), plain);
});
/** A small seeded generator: the property test is the same run every time. */
function seeded(seed) {
    let state = seed >>> 0;
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (below) => Math.floor(next() * below);
    const pick = (items) => items[int(items.length)];
    return { int, pick };
}
(0, node_test_1.default)('INT-1b: property: wherever and however a thrown value carries the secret, the caller never sees it', async () => {
    const random = seeded(0x1b1b);
    const range = (from, count) => Array.from({ length: count }, (_, index) => String.fromCharCode(from.charCodeAt(0) + index));
    const alphabet = [
        ...range('a', 26),
        ...range('A', 26),
        ...range('0', 10),
        ...' +/=&%"\\:?#é-_.',
    ];
    const encodings = [
        ['plain', (text) => text],
        ['percent', (text) => encodeURIComponent(text)],
        ['form', (text) => new URLSearchParams({ v: text }).toString().slice(2)],
        ['json', (text) => JSON.stringify(text).slice(1, -1)],
        ['base64', (text) => Buffer.from(text).toString('base64')],
        ['base64url', (text) => Buffer.from(text).toString('base64url')],
    ];
    for (let run = 0; run < 300; run += 1) {
        const secret = Array.from({ length: 6 + random.int(35) }, () => random.pick(alphabet)).join('');
        const [encodingName, encode] = random.pick(encodings);
        const prefix = random.pick(['', 'client-id:', 'k=', 'Bearer ', 'x']);
        const suffix = random.pick(['', ':tail', '&next=1', '"']);
        const placement = random.int(8);
        const depth = 1 + random.int(3);
        let carrier = '';
        const caught = await caughtFrom(secret, (value) => {
            carrier = encode(`${prefix}${value.reveal()}${suffix}`);
            const text = `failed ${carrier} end`;
            let nested = text;
            for (let level = 0; level < depth; level += 1)
                nested = random.pick([
                    (inner) => ({ detail: inner }),
                    (inner) => [inner],
                    (inner) => new Map([['k', inner]]),
                    (inner) => new Error('wrap', { cause: inner }),
                ])(nested);
            switch (placement) {
                case 0:
                    throw new Error(text);
                case 1:
                    throw new Error('outer', { cause: nested });
                case 2: {
                    const error = new Error('outer');
                    error.extra = nested;
                    throw error;
                }
                case 3:
                    throw new AggregateError([nested], 'many');
                case 4:
                    throw nested;
                case 5:
                    throw text;
                case 6:
                    throw { response: { data: nested } };
                default: {
                    const error = new TypeError(`${prefix}failed`);
                    Object.defineProperty(error, 'hidden', {
                        value: nested,
                        enumerable: false,
                    });
                    throw error;
                }
            }
        });
        const text = rendered(caught);
        strict_1.default.equal(text.includes(secret) || text.includes(carrier), false, `run ${String(run)}: ${encodingName} at placement ${String(placement)} leaked ${JSON.stringify(secret)}`);
    }
});
(0, node_test_1.default)('INT-1b: retiring the top version does not wedge the slot: the next store takes max(all versions) + 1', async () => {
    const store = new connector_secrets_js_1.MemorySecretSlotStore();
    const resolver = new connector_secrets_js_1.SecretResolver(ready(), store);
    strict_1.default.equal(await resolver.store(SLOT, CANARY), 1);
    store.retire(SLOT, 1);
    strict_1.default.equal(await store.read(SLOT), null);
    strict_1.default.equal(await resolver.store(SLOT, 'after-retire'), 2);
    strict_1.default.equal(await resolver.use(SLOT, 'oauth-refresh', (s) => s.reveal()), 'after-retire');
});
// ---------------------------------------------------------------------------
// Fix round 2 (docs/execution/reviews/INT-1b-confirm.md item 5): redaction
// never walks into a Promise, an iterator or an accessor; the thrown value is
// replaced whole by a fresh error that carries none of them.
// ---------------------------------------------------------------------------
/** The fresh error has none of the thrower's properties. */
function fresh(caught) {
    return (caught instanceof Error &&
        Reflect.ownKeys(caught).every((key) => key === 'stack' || key === 'message' || key === 'name') &&
        caught.cause === undefined);
}
(0, node_test_1.default)('INT-1b: a thrown value holding a Promise, an iterator or a weak reference leaves use as a fresh error', async () => {
    const rows = [
        ['a settled Promise', (s) => Promise.resolve(`x ${s.reveal()}`)],
        ['a Map iterator', (s) => new Map([['k', s.reveal()]]).values()],
        ['a Set iterator', (s) => new Set([s.reveal()]).values()],
        ['an Array iterator', (s) => [s.reveal()][Symbol.iterator]()],
        [
            'a generator',
            (s) => (function* () {
                yield s.reveal();
            })(),
        ],
        ['a WeakRef', (s) => new WeakRef({ token: s.reveal() })],
    ];
    for (const [label, hidden] of rows) {
        const caught = await caughtFrom(CANARY, (s) => {
            const error = new Error('request failed');
            error.detail = hidden(s);
            throw error;
        });
        const text = rendered(caught);
        strict_1.default.equal(text.includes(CANARY) || !fresh(caught), false, `walked into an opaque value: ${label}`);
    }
});
(0, node_test_1.default)('INT-1b: a thrown class whose prototype getter returns the secret leaves use as a fresh error', async () => {
    class HttpError extends Error {
        #headers;
        constructor(headers) {
            super('request failed');
            this.#headers = headers;
        }
        get headers() {
            return this.#headers;
        }
    }
    class Response {
        #body;
        constructor(body) {
            this.#body = body;
        }
        get body() {
            return this.#body;
        }
    }
    const rows = [
        [
            'an Error subclass getter',
            (s) => new HttpError({ authorization: `Bearer ${s.reveal()}` }),
        ],
        [
            'a getter on a nested object',
            (s) => {
                const error = new Error('bad');
                error.response = new Response(s.reveal());
                return error;
            },
        ],
    ];
    for (const [label, make] of rows) {
        const caught = await caughtFrom(CANARY, (s) => {
            throw make(s);
        });
        const text = `${rendered(caught)}\n${(0, node_util_1.inspect)(caught.headers)}`;
        strict_1.default.equal(text.includes(CANARY) || !fresh(caught), false, `walked past a prototype accessor: ${label}`);
    }
});
