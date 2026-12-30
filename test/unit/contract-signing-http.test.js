"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const customer_access_action_js_1 = require("../../packages/postgres-provider/src/customer-access-action.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const contact_identity_js_1 = require("../../apps/api/src/contact-identity.js");
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
// X14 slice 4a-1: the HTTP edges of signing, without PostgreSQL.
const realm = {
    origin: 'https://contacts.customers.test',
    rpId: 'customers.test',
    generation: (0, node_crypto_1.randomUUID)(),
    tenantId: (0, node_crypto_1.randomUUID)(),
    environmentId: (0, node_crypto_1.randomUUID)(),
};
const host = new URL(realm.origin).host;
const handle = 'h'.repeat(43), flow = 'f'.repeat(43);
const grant = (0, node_crypto_1.randomUUID)();
function rootKey() {
    const { privateKey } = (0, node_crypto_1.generateKeyPairSync)('ed25519');
    const spki = (0, signature_receipt_js_1.spkiOf)(privateKey);
    return {
        kid: (0, signature_receipt_js_1.kidOf)(spki),
        spki: Buffer.from(spki).toString('base64url'),
        activatedAt: '2026-01-01T00:00:00.000000Z',
        retiredAt: null,
        revokedAt: null,
        revocationReason: null,
        predecessorKid: null,
        rotationStatement: null,
    };
}
async function serve(answer, roots = [], proof = {}) {
    const queries = [];
    const calls = [];
    const pool = {
        query: async (sql, values = []) => {
            queries.push(sql);
            return { rows: answer(sql, values), rowCount: 1 };
        },
    };
    const verification = async (path) => {
        calls.push(path);
        return proof;
    };
    const server = (0, node_http_1.createServer)((0, contact_http_js_1.contactHandler)(realm, pool, verification, [], undefined, roots));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { server, queries, calls };
}
const close = (server) => new Promise((resolve) => server.close(() => resolve()));
function call(server, method, path, body, headers = {}) {
    const { port } = server.address();
    return new Promise((resolve, reject) => {
        const req = (0, node_http_1.request)({
            host: '127.0.0.1',
            port,
            method,
            path,
            headers: {
                host,
                ...(method === 'POST'
                    ? {
                        origin: realm.origin,
                        'content-type': 'application/json',
                        cookie: `__Host-contact-flow=${flow}; __Host-contact-session=${handle}`,
                        'x-contact-csrf': (0, staff_protocol_js_1.csrf)(handle),
                    }
                    : {}),
                ...headers,
            },
        }, (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (part) => (text += part));
            res.on('end', () => resolve({
                status: res.statusCode,
                body: text,
                headers: res.headers,
            }));
        });
        req.on('error', reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
    });
}
const assertion = {
    id: 'Y3JlZA',
    rawId: 'Y3JlZA',
    type: 'public-key',
    response: {
        authenticatorData: 'YXV0aA',
        clientDataJSON: Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'a'.repeat(43) })).toString('base64url'),
        signature: 'c2ln',
        userHandle: 'dXNlcg',
    },
    clientExtensionResults: {},
    authenticatorAttachment: 'platform',
};
(0, node_test_1.default)('staff signature choices name a version, or a receipt and a reason', () => {
    const base = {
        company: (0, node_crypto_1.randomUUID)(),
        definition: 'northstar.app:link.sign',
        record: (0, node_crypto_1.randomUUID)(),
    };
    const request = {
        ...base,
        action: 'request-signature',
        version: (0, node_crypto_1.randomUUID)(),
        predecessor: null,
    };
    const voiding = {
        ...base,
        action: 'void-signature',
        version: null,
        predecessor: (0, node_crypto_1.randomUUID)(),
        reason: 'Customer asked to correct the rate',
    };
    strict_1.default.deepEqual((0, contact_identity_js_1.parseContactChoice)(request), request);
    strict_1.default.deepEqual((0, contact_identity_js_1.parseContactChoice)(voiding), voiding);
    for (const invalid of [
        { ...request, version: null },
        { ...request, predecessor: (0, node_crypto_1.randomUUID)() },
        { ...request, reason: 'not for a request' },
        { ...voiding, reason: undefined },
        { ...voiding, predecessor: null },
        { ...voiding, version: (0, node_crypto_1.randomUUID)() },
        { ...voiding, reason: '' },
        { ...voiding, reason: ' padded ' },
        { ...voiding, reason: 'x'.repeat(501) },
        { ...voiding, action: 'issue', version: (0, node_crypto_1.randomUUID)() },
        { ...request, extra: true },
    ])
        strict_1.default.throws(() => (0, contact_identity_js_1.parseContactChoice)(invalid), JSON.stringify(invalid));
    // Existing choices keep parsing without a reason.
    strict_1.default.doesNotThrow(() => (0, contact_identity_js_1.parseContactChoice)({ ...request, action: 'issue' }));
});
(0, node_test_1.default)('typed names and assertions are validated strictly', () => {
    strict_1.default.equal((0, contact_http_js_1.validSignerName)('Morgan Ellison'), true);
    for (const bad of [
        '',
        ' Morgan',
        'Morgan ',
        'x'.repeat(201),
        'Mórgan'.normalize('NFD'),
        'Morgan\nEllison',
        'Morgan Ellison',
        42,
        null,
    ])
        strict_1.default.equal((0, contact_http_js_1.validSignerName)(bad), false, JSON.stringify(bad));
    strict_1.default.equal((0, contact_http_js_1.validAssertion)(assertion), true);
    for (const bad of [
        { ...assertion, rawId: 'b3RoZXI' },
        { ...assertion, type: 'password' },
        { ...assertion, extra: 1 },
        { ...assertion, response: { ...assertion.response, signature: 'no=pad' } },
        { ...assertion, response: { ...assertion.response, attestation: 'x' } },
        { ...assertion, id: 'a'.repeat(1401), rawId: 'a'.repeat(1401) },
        [],
        'credential',
    ])
        strict_1.default.equal((0, contact_http_js_1.validAssertion)(bad), false, JSON.stringify(bad));
});
(0, node_test_1.default)('the sign routes refuse bad requests before PostgreSQL or the identity service', async () => {
    const { server, queries, calls } = await serve(() => {
        throw new Error('no query expected');
    });
    try {
        const at = (route) => `/${route}/${grant}`;
        const refused = [
            ['signing', { extra: 1 }],
            ['signed', { extra: 1 }],
            ['receipt-bundle', { extra: 1 }],
            ['sign-open', {}],
            ['sign-open', { name: '' }],
            ['sign-open', { name: ' Morgan' }],
            ['sign-open', { name: 'Mórgan' }],
            ['sign-open', { name: 'Morgan', extra: 1 }],
            ['sign-open', { name: 'Morgan' }, { 'x-contact-csrf': 'wrong' }],
            ['sign-open', { name: 'Morgan' }, { origin: 'https://other.test' }],
            [
                'sign',
                {
                    name: 'Morgan',
                    key: 'not-a-uuid',
                    authentication: (0, node_crypto_1.randomUUID)(),
                    credential: assertion,
                },
            ],
            [
                'sign',
                {
                    name: 'Morgan',
                    key: (0, node_crypto_1.randomUUID)(),
                    authentication: 'x',
                    credential: assertion,
                },
            ],
            [
                'sign',
                {
                    name: 'Morgan',
                    key: (0, node_crypto_1.randomUUID)(),
                    authentication: (0, node_crypto_1.randomUUID)(),
                    credential: { ...assertion, type: 'x' },
                },
            ],
        ];
        for (const [route, body, headers] of refused) {
            const result = await call(server, 'POST', at(route), body, headers);
            strict_1.default.equal(result.status, 403, route + ' ' + JSON.stringify(body));
            strict_1.default.match(result.body, /unavailable/u);
        }
        // D5: without the page flow, sign-open and sign say so in plain words.
        for (const [route, body] of [
            ['sign-open', { name: 'Morgan' }],
            [
                'sign',
                {
                    name: 'Morgan',
                    key: (0, node_crypto_1.randomUUID)(),
                    authentication: (0, node_crypto_1.randomUUID)(),
                    credential: assertion,
                },
            ],
        ]) {
            const result = await call(server, 'POST', at(route), body, {
                cookie: `__Host-contact-session=${handle}`,
            });
            strict_1.default.equal(result.status, 403, route);
            strict_1.default.match(result.body, /open too long/u);
        }
        strict_1.default.equal((await call(server, 'POST', `/sign/not-a-grant`, {})).status, 403);
        strict_1.default.deepEqual(queries, []);
        strict_1.default.deepEqual(calls, []);
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('the consent shown for signing comes from the signature context', async () => {
    const { server } = await serve((sql) => {
        strict_1.default.match(sql, /contact_signature_context/u);
        return [
            {
                context: {
                    grantId: grant,
                    status: 'open',
                    pointerRevision: 3,
                    pdfSha256: 'ab'.repeat(32),
                    consent: { title: 'Consent', text: 'I agree.', revision: 2 },
                    slotLabel: 'Customer signature',
                    signerLabel: 'Customer',
                    capacityLabel: 'Authorized representative',
                },
            },
        ];
    });
    try {
        const result = await call(server, 'POST', `/signing/${grant}`, {});
        strict_1.default.equal(result.status, 200);
        const body = JSON.parse(result.body);
        strict_1.default.equal(body.pdfSha256, 'abababababab');
        strict_1.default.deepEqual(body.consent, {
            title: 'Consent',
            text: 'I agree.',
            revision: 2,
        });
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('no receipt download without a verified seal', async () => {
    const root = rootKey();
    const receipt = Buffer.from(JSON.stringify({
        occurredAt: new Date().toISOString().replace('Z', '000Z'),
        slot: { pointerRevision: 1 },
    }));
    const { server, queries } = await serve((sql, values) => {
        if (sql.includes('receipt_key_history'))
            return [{ keys: [root] }];
        strict_1.default.match(sql, /contact_signature_receipts/u);
        strict_1.default.equal(values[5], false, 'no receipt-read event before the check');
        return [
            {
                outcome: (0, node_crypto_1.randomUUID)(),
                kind: 'signed',
                receipt,
                receipt_sha256: '0'.repeat(64),
                seals: [],
                document: null,
            },
        ];
    }, [root.kid]);
    try {
        const result = await call(server, 'POST', `/receipt-bundle/${grant}`, {});
        strict_1.default.equal(result.status, 403);
        const signed = await call(server, 'POST', `/signed/${grant}`, {});
        strict_1.default.equal(signed.status, 200);
        strict_1.default.equal(JSON.parse(signed.body).state, 'pending');
        strict_1.default.ok(!queries.some((q) => q.includes('signature_seal_flag')));
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('the published key set holds only keys that chain from a pinned root', async () => {
    const root = rootKey(), stray = rootKey();
    const lines = [];
    const write = process.stderr.write.bind(process.stderr);
    const { server } = await serve((sql) => {
        strict_1.default.match(sql, /receipt_key_history/u);
        return [{ keys: [root, stray] }];
    }, [root.kid]);
    process.stderr.write = ((chunk) => {
        lines.push(String(chunk));
        return true;
    });
    try {
        const result = await call(server, 'GET', '/.well-known/northstar-receipt-keys.json');
        strict_1.default.equal(result.status, 200);
        const set = JSON.parse(result.body);
        strict_1.default.equal(set.schema, 'northstar.receipt-keys/v1');
        strict_1.default.deepEqual(set.keys.map((k) => k.kid), [root.kid]);
        const alarm = lines
            .map((line) => JSON.parse(line))
            .find((line) => line.alarm === 'receipt-key-ignored');
        strict_1.default.equal(alarm?.level, 'error');
        strict_1.default.equal(alarm?.kid, stray.kid);
    }
    finally {
        process.stderr.write = write;
        await close(server);
    }
});
(0, node_test_1.default)("D1 the Record's button for a sign link asks for a signature", async () => {
    const version = (0, node_crypto_1.randomUUID)(), prior = (0, node_crypto_1.randomUUID)();
    const thing = {
        entityId: 'northstar.app:entity.custom_job',
        surfaceId: 'northstar.app:surface.custom_job_detail',
        company: (0, node_crypto_1.randomUUID)(),
        recordId: (0, node_crypto_1.randomUUID)(),
        rowId: null,
    };
    const engine = (kind) => (0, customer_access_action_js_1.customerAccessEngine)({
        contactAccess: () => Promise.resolve({
            events: [],
            commands: [
                {
                    definitionId: 'northstar.app:link.' + kind,
                    kind,
                    canEnroll: false,
                    label: 'Agreement',
                    versions: [{ id: version, label: 'Agreement.pdf' }],
                    grants: [
                        {
                            id: prior,
                            recipient: 'Morgan',
                            publication: 'P',
                            version: 'v1',
                        },
                    ],
                },
            ],
        }),
    });
    const asked = async (kind) => {
        const { read } = engine(kind);
        const given = { filled: false, search: {} };
        const first = await read({}, thing, {}, given);
        strict_1.default.ok(first.kind === 'ask');
        const seen = [];
        for (const { id } of first.choices.act) {
            const on = await read({}, thing, { act: id }, given);
            strict_1.default.ok(on.kind === 'ask');
            for (const one of on.choices.on) {
                const there = await read({}, thing, { act: id, on: one.id }, { filled: true, search: {} });
                strict_1.default.ok(there.kind === 'onward');
                const { values } = there.to;
                strict_1.default.equal(values.company, thing.company);
                strict_1.default.equal(values.record, thing.recordId);
                seen.push([values.action, values.version ?? '', values.predecessor ?? ''].join(' '));
            }
        }
        return seen;
    };
    strict_1.default.deepEqual(await asked('sign'), [
        `request-signature ${version} `,
        `reissue ${version} ${prior}`,
        `revoke  ${prior}`,
    ], 'a sign link offered an update instead of a signature request');
    for (const kind of ['view', 'decide'])
        strict_1.default.equal((await asked(kind))[0], `issue ${version} `, kind);
    // An invitation nobody was offered here leads nowhere, and nor does
    // anything where the record is not this person's to open.
    const forged = await engine('view').read({}, thing, { act: 'revoke', on: `northstar.app:link.view||${(0, node_crypto_1.randomUUID)()}` }, { filled: true, search: {} });
    strict_1.default.equal(forged.kind, 'ask');
    const closed = (0, customer_access_action_js_1.customerAccessEngine)({
        contactAccess: () => Promise.reject(new document_gateway_js_1.DocumentRequestError(403, 'no')),
    });
    strict_1.default.equal(await closed.may({}, thing, {}), false);
});
(0, node_test_1.default)('D5 a reader who takes longer than ten minutes still holds the page flow', async () => {
    const { server, calls } = await serve((sql) => {
        if (sql.includes('contact_task'))
            return [
                {
                    task: {
                        definitionId: 'northstar.app:link.sign',
                        archetype: 'task',
                        audience: 'contact',
                        decision: { slot: 'decision', label: 'Rental agreement' },
                        primaryAction: {
                            slot: 'primaryAction',
                            operation: 'signIssuedVersion',
                        },
                    },
                },
            ];
        if (sql.includes('contact_signature_context'))
            return [{ context: null }];
        throw new Error('unexpected query ' + sql);
    });
    // A cookie jar on an injected clock: a cookie lives until issue + Max-Age.
    const jar = new Map();
    const store = (header, now) => {
        for (const line of [].concat(header ?? [])) {
            const [pair, ...attributes] = line.split(';').map((p) => p.trim());
            const [cookieName, value] = pair.split('=');
            const maxAge = attributes.find((a) => /^max-age=/iu.test(a));
            const seconds = maxAge ? Number(maxAge.split('=')[1]) : Infinity;
            jar.set(cookieName, { value, until: now + seconds * 1000 });
        }
    };
    const cookies = (now) => [...jar]
        .filter(([, c]) => c.until > now)
        .map(([cookieName, c]) => cookieName + '=' + c.value)
        .join('; ');
    try {
        const opened = Date.parse('2026-12-06T10:00:00Z');
        const page = await call(server, 'GET', `/task/${grant}`, undefined, {
            cookie: `__Host-contact-session=${handle}`,
        });
        strict_1.default.equal(page.status, 200);
        store(page.headers['set-cookie'], opened);
        jar.set('__Host-contact-session', {
            value: handle,
            until: opened + contact_http_js_1.CONTACT_SESSION_SECONDS * 1000,
        });
        // Twelve minutes of reading, then Sign: the flow is still there.
        const slow = await call(server, 'POST', `/sign-open/${grant}`, { name: 'Morgan' }, { cookie: cookies(opened + 12 * 60000) });
        strict_1.default.doesNotMatch(slow.body, /open too long/u, 'a slow reader lost the page flow');
        // Past the session's lifetime the flow is gone and the page says why.
        const late = await call(server, 'POST', `/sign-open/${grant}`, { name: 'Morgan' }, {
            cookie: `__Host-contact-session=${handle}; ` +
                cookies(opened + (contact_http_js_1.CONTACT_SESSION_SECONDS + 1) * 1000),
        });
        strict_1.default.equal(late.status, 403);
        strict_1.default.match(late.body, /open too long/u);
        strict_1.default.deepEqual(calls, []);
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('note 8 a sign refused at its time bound is retried once with a new time', async () => {
    const auth = (0, node_crypto_1.randomUUID)();
    let signs = 0, times = 0;
    const receipt = Buffer.from(JSON.stringify({
        occurredAt: '2026-12-06T10:00:02.000000Z',
        slot: { pointerRevision: 1 },
    }));
    const { server, calls } = await serve((sql) => {
        if (sql.includes('signature_proposed_time'))
            return [{ at: `2026-12-06T10:00:0${String(++times)}.000000Z` }];
        if (sql.includes('contact_signature_draft'))
            return [{ draft: { schema: 'northstar.signature-receipt/v1' } }];
        if (sql.includes('platform.contact_sign('))
            return ++signs === 1 ? [] : [{ outcome: (0, node_crypto_1.randomUUID)() }];
        if (sql.includes('contact_signature_receipts'))
            return [
                {
                    outcome: (0, node_crypto_1.randomUUID)(),
                    kind: 'signed',
                    receipt,
                    receipt_sha256: '0'.repeat(64),
                    seals: [],
                    document: null,
                },
            ];
        throw new Error('unexpected query ' + sql);
    }, [], { verified: true, authenticationId: auth });
    try {
        const result = await call(server, 'POST', `/sign/${grant}`, {
            name: 'Morgan',
            key: (0, node_crypto_1.randomUUID)(),
            authentication: auth,
            credential: assertion,
        });
        strict_1.default.equal(result.status, 200, 'a sign refused at its time bound was not retried');
        strict_1.default.equal(signs, 2);
        strict_1.default.equal(times, 2, 'the retry did not propose a new time');
        strict_1.default.deepEqual(calls, ['/contact/sign-finish']);
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('note 10c the office Record says a voided signature was voided', () => {
    const signed = (0, node_crypto_1.randomUUID)();
    const outcome = {
        outcomeId: signed,
        kind: 'signed',
        displayName: 'Morgan Ellison',
        occurredAt: '2026-12-06T10:00:00.000000Z',
        pointerRevision: 1,
        receiptSha256: '0'.repeat(64),
        reason: null,
        voids: null,
        seal: 'sealed',
        canDownload: true,
    };
    const html = (0, surface_runtime_js_1.renderSignaturesSection)({
        roots: [],
        lines: [
            {
                fieldId: 'northstar.app:field.signature',
                label: 'Customer signature',
                definitionId: 'northstar.app:link.sign',
                status: 'voided',
                pointerRevision: 1,
                versionId: (0, node_crypto_1.randomUUID)(),
                fileName: 'Agreement.pdf',
                changedSince: false,
                canVoid: true,
                outcomes: [
                    outcome,
                    {
                        ...outcome,
                        outcomeId: (0, node_crypto_1.randomUUID)(),
                        kind: 'voided',
                        displayName: 'Office Manager',
                        reason: 'Wrong rate',
                        voids: signed,
                        canDownload: false,
                    },
                ],
            },
        ],
    }, { surfaceId: 's', recordId: (0, node_crypto_1.randomUUID)(), companyId: (0, node_crypto_1.randomUUID)() }, undefined);
    strict_1.default.match(html, /this signature was voided/u);
    strict_1.default.match(html, /Download signed receipt and void receipt/u);
});
