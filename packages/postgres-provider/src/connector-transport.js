/**
 * INT-1b: the connector egress path (design note INTEGRATIONS §3.7, I6).
 *
 * The ONE place connector code may call out. A caller names a definition, an
 * operation and parameters; it never supplies a URL. The URL is built from the
 * operation's fixed host and path template, and `hostAllowed` checks the built
 * URL against the definition's `allowedHosts` before any I/O. HTTPS only,
 * `redirect: 'error'` (a redirect is `connector.redirectRefused`), a deadline
 * per operation (headers and body), request and response byte caps, an
 * allow-listed set of response headers under a floor no definition lifts
 * (cookies and credentials never come back). Errors carry a code and the
 * caller's correlation id, never a URL, a header or a body.
 *
 * How a secret is applied (Bearer, Basic, a named header) and how a body is
 * encoded (JSON, form) is the definition's, so a connector never edits this
 * file. A secret is applied only inside `SecretResolver.use`; it never enters
 * the request digest, the response or an error. A request names its connection
 * (connector id + slot); a connection of another connector is refused.
 *
 * The live transport is not exported. `selectConnectorTransport` binds
 * `RecordedTransport` (fixtures only, strict: an unrecorded request throws)
 * unless the process runs in local-demo identity mode with
 * `NORTH_STAR_CONNECTOR_DEMO=1` set outside CI, and the live send re-checks
 * that rule itself on every call (`connector.realProviderOutsideDemo`) — real
 * provider calls are demo-only (owner decision D11) until SIGNIN-1 slice 2b.
 * The real `process.env` is always read: an injected environment can only
 * narrow it, never replace it. webhook-out's person-supplied destination is NOT this file's job:
 * it gets its own transport file (design read amendment 6).
 *
 * `test/architecture/connector-egress-sites.test.ts` proves this file is the
 * only connector egress site in product code.
 */
import { createHash } from 'node:crypto';
import { ConnectorSecretError, looksLikeCredential, } from './connector-secrets.js';
export class ConnectorTransportError extends Error {
    code;
    correlationId;
    name = 'ConnectorTransportError';
    constructor(code, correlationId) {
        super(code);
        this.code = code;
        this.correlationId = correlationId;
    }
}
const LABEL = /^[a-z0-9][a-z0-9-]{0,59}$/u;
const PATTERN = /^\{[a-z]+\}\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/u;
const EXACT = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u;
const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]{0,63})\}/gu;
const AUTH_HEADER = /^[a-z][a-z0-9-]{0,63}$/u;
/** Request headers a definition's `auth` may not name. */
const RESERVED_REQUEST_HEADERS = new Set([
    'host',
    'accept',
    'content-type',
    'content-length',
    'transfer-encoding',
    'connection',
    'cookie',
]);
/** Placeholder recorded (and digested) in place of a secret form field. */
export const RECORDED_SECRET_FIELD = '[secret]';
/**
 * Never returned to a caller, whatever a definition lists, and never allowed
 * in a fixture: cookies and credentials.
 */
export const FORBIDDEN_RESPONSE_HEADERS = new Set([
    'authorization',
    'proxy-authorization',
    'cookie',
    'set-cookie',
    'set-cookie2',
    'x-shopify-access-token',
]);
/** The built URL's host is one the definition lists. The egress gate. */
export function hostAllowed(definition, hostname) {
    return definition.allowedHosts.some((allowed) => {
        const pattern = PATTERN.exec(allowed);
        if (!pattern)
            return EXACT.test(allowed) && hostname === allowed;
        const suffix = '.' + pattern[1];
        return (hostname.endsWith(suffix) &&
            LABEL.test(hostname.slice(0, hostname.length - suffix.length)));
    });
}
export function buildConnectorRequest(definition, request) {
    const refuse = (code) => new ConnectorTransportError(code, request.correlationId);
    const operation = Object.hasOwn(definition.operations, request.operationId)
        ? definition.operations[request.operationId]
        : undefined;
    if (!operation)
        throw refuse('connector.operationUnknown');
    const connection = request.connection;
    if (connection && connection.connectorId !== definition.connectorId)
        throw refuse('connector.connectionMismatch');
    const auth = operation.auth ?? definition.auth;
    if (auth.scheme === 'header' &&
        (!AUTH_HEADER.test(auth.header) ||
            RESERVED_REQUEST_HEADERS.has(auth.header)))
        throw refuse('connector.definitionRefused');
    const host = operation.host.replace(/^\{[a-z]+\}/u, request.hostLabel ?? '');
    const used = new Set();
    const path = operation.path.replace(PLACEHOLDER, (_, name) => {
        const value = Object.hasOwn(request.pathParams ?? {}, name)
            ? request.pathParams[name]
            : undefined;
        if (value === undefined || value === '' || value === '.' || value === '..')
            throw refuse('connector.parameterRefused');
        used.add(name);
        return encodeURIComponent(value);
    });
    // A placeholder the pattern did not take, or a parameter no placeholder
    // names, is a definition typo: refused rather than sent as a literal.
    if (/[{}]/u.test(path))
        throw refuse('connector.parameterRefused');
    for (const name of Object.keys(request.pathParams ?? {}))
        if (!used.has(name))
            throw refuse('connector.parameterRefused');
    let url;
    try {
        url = new URL(`https://${host}${path}`);
    }
    catch {
        throw refuse('connector.hostNotAllowed');
    }
    for (const [name, value] of Object.entries(request.query ?? {}))
        url.searchParams.append(name, value);
    if (url.protocol !== 'https:' ||
        url.port !== '' ||
        url.username !== '' ||
        url.password !== '')
        throw refuse('connector.hostNotAllowed');
    if (!hostAllowed(definition, url.hostname))
        throw refuse('connector.hostNotAllowed');
    const encoding = operation.encoding ?? 'json';
    const formSecrets = Object.keys(connection?.formSecrets ?? {});
    let contentType = null;
    let liveBody = () => null;
    if (encoding === 'json') {
        if (request.form !== undefined || formSecrets.length > 0)
            throw refuse('connector.parameterRefused');
        const body = request.body ?? null;
        if (body !== null)
            contentType = 'application/json';
        liveBody = () => body;
    }
    else {
        if (request.body !== undefined)
            throw refuse('connector.parameterRefused');
        const plain = Object.entries(request.form ?? {});
        for (const name of formSecrets)
            if (Object.hasOwn(request.form ?? {}, name))
                throw refuse('connector.parameterRefused');
        if (plain.length + formSecrets.length > 0) {
            contentType = 'application/x-www-form-urlencoded';
            liveBody = (secrets) => new URLSearchParams([
                ...plain,
                ...formSecrets.map((name) => [
                    name,
                    secrets[name] ?? RECORDED_SECRET_FIELD,
                ]),
            ]).toString();
        }
    }
    const body = liveBody({});
    if (body !== null &&
        Buffer.byteLength(body, 'utf8') > operation.maxRequestBytes)
        throw refuse('connector.requestTooLarge');
    return { operation, auth, url, contentType, body, liveBody };
}
/** Every header name the definition sends a secret in (`auth.scheme: 'header'`). */
function authHeaderNames(definition) {
    const names = new Set();
    for (const auth of [
        definition.auth,
        ...Object.values(definition.operations).map((operation) => operation.auth),
    ])
        if (auth?.scheme === 'header')
            names.add(auth.header.toLowerCase());
    return names;
}
/**
 * The definition's allow-list, under the floor no definition lifts: cookies,
 * credentials, and the connection's own auth header (a provider that echoes it
 * would hand the secret to the caller).
 */
function pickHeaders(definition, headers) {
    const allowed = new Set(definition.responseHeaders.map((name) => name.toLowerCase()));
    const ownAuth = authHeaderNames(definition);
    const picked = {};
    for (const [name, value] of headers) {
        const lower = name.toLowerCase();
        if (FORBIDDEN_RESPONSE_HEADERS.has(lower))
            continue;
        if (ownAuth.has(lower))
            continue;
        if (allowed.has(lower))
            picked[lower] = value;
    }
    return picked;
}
function authorizationHeaders(auth, secret) {
    switch (auth.scheme) {
        case 'bearer':
            return { authorization: `Bearer ${secret}` };
        case 'basic':
            return {
                authorization: `Basic ${Buffer.from(secret, 'utf8').toString('base64')}`,
            };
        case 'header':
            return { [auth.header]: secret };
    }
}
/**
 * Resolve the connection's slots one inside the other, so every value is
 * plaintext only while `fn` runs; a slot error leaves with the correlation id.
 */
async function withConnectionSecrets(resolver, connection, correlationId, fn) {
    const slots = [
        ...(connection?.secret
            ? [[null, connection.secret]]
            : []),
        ...Object.entries(connection?.formSecrets ?? {}),
    ];
    if (slots.length === 0)
        return fn(null, {});
    if (!resolver)
        throw new ConnectorTransportError('connector.secretWithoutResolver', correlationId);
    const values = [];
    const step = (index) => {
        if (index === slots.length) {
            const form = {};
            let auth = null;
            slots.forEach(([field], at) => {
                const plain = values[at].reveal();
                if (field === null)
                    auth = plain;
                else
                    form[field] = plain;
            });
            return fn(auth, form);
        }
        const [field, slot] = slots[index];
        return resolver.use(slot, field === null ? 'provider-request' : 'oauth-refresh', (value) => {
            values[index] = value;
            return step(index + 1);
        });
    };
    try {
        return await step(0);
    }
    catch (error) {
        if (error instanceof ConnectorSecretError)
            throw new ConnectorTransportError(error.code, correlationId);
        throw error;
    }
}
function isRedirectFailure(error) {
    const cause = error?.cause;
    return cause instanceof Error && /redirect/iu.test(cause.message);
}
function liveConnectorTransport(options) {
    const call = options.fetchImpl ?? fetch;
    const deadline = options.deadline ?? ((milliseconds) => AbortSignal.timeout(milliseconds));
    return {
        kind: 'live',
        async send(definition, request) {
            const refuse = (code) => new ConnectorTransportError(code, request.correlationId);
            if (!realProviderCallsAllowed(options.environment(), options.localDemo))
                throw refuse('connector.realProviderOutsideDemo');
            const built = buildConnectorRequest(definition, request);
            const exchange = async (secret, form) => {
                const body = built.liveBody(form);
                if (body !== null &&
                    Buffer.byteLength(body, 'utf8') > built.operation.maxRequestBytes)
                    throw refuse('connector.requestTooLarge');
                const signal = deadline(built.operation.deadlineMs);
                // The only abort is the deadline: an aborted signal is a timeout,
                // whichever phase (headers or body) it interrupted.
                const failed = (error) => refuse(signal.aborted
                    ? 'connector.timeout'
                    : isRedirectFailure(error)
                        ? 'connector.redirectRefused'
                        : 'connector.unavailable');
                let response;
                try {
                    response = await call(built.url, {
                        method: built.operation.method,
                        headers: {
                            accept: built.operation.accept ?? 'application/json',
                            ...(built.contentType !== null
                                ? { 'content-type': built.contentType }
                                : {}),
                            ...(secret !== null
                                ? authorizationHeaders(built.auth, secret)
                                : {}),
                        },
                        ...(body !== null ? { body } : {}),
                        redirect: 'error',
                        signal,
                    });
                }
                catch (error) {
                    throw failed(error);
                }
                if (response.type === 'opaqueredirect' ||
                    (response.status >= 300 && response.status < 400)) {
                    await response.body?.cancel().catch(() => undefined);
                    throw refuse('connector.redirectRefused');
                }
                const chunks = [];
                let length = 0;
                if (response.body) {
                    const reader = response.body.getReader();
                    for (;;) {
                        const next = await reader.read().catch((error) => {
                            throw failed(error);
                        });
                        if (next.done)
                            break;
                        length += next.value.byteLength;
                        if (length > built.operation.maxResponseBytes) {
                            await reader.cancel().catch(() => undefined);
                            throw refuse('connector.responseTooLarge');
                        }
                        chunks.push(next.value);
                    }
                }
                return {
                    status: response.status,
                    headers: pickHeaders(definition, response.headers),
                    body: Buffer.concat(chunks).toString('utf8'),
                };
            };
            return withConnectionSecrets(options.resolver, request.connection, request.correlationId, exchange);
        },
    };
}
export function connectorRequestDigest(request) {
    return createHash('sha256')
        .update(JSON.stringify([
        request.method,
        request.url,
        request.body ?? null,
        request.authorized === true,
    ]))
        .digest('hex');
}
/** Pieces of a text a token can hide in: split on anything not token-ish. */
const NOT_TOKEN = /[^A-Za-z0-9+/_=.-]+/u;
/** A piece split again: a sentence's full stop, a URL path's slashes. */
const PIECE_SEPARATOR = /[./]+/u;
const NESTED_JSON_DEPTH = 4;
function* stringLeaves(value) {
    if (typeof value === 'string')
        yield value;
    else if (Array.isArray(value))
        for (const item of value)
            yield* stringLeaves(item);
    else if (value !== null && typeof value === 'object')
        for (const [key, item] of Object.entries(value)) {
            yield key;
            yield* stringLeaves(item);
        }
}
/**
 * A text carries a credential: the whole text, each token-ish piece, each
 * form-encoded value, and — when the text is JSON, or a leaf is itself JSON —
 * every leaf, recursively.
 */
function textCarriesSecret(text, depth = 0) {
    if (looksLikeCredential(text))
        return true;
    for (const piece of text.split(NOT_TOKEN)) {
        if (piece === '')
            continue;
        if (looksLikeCredential(piece))
            return true;
        for (const part of piece.split(PIECE_SEPARATOR))
            if (part !== '' && looksLikeCredential(part))
                return true;
    }
    if (text.includes('=')) {
        try {
            for (const [name, value] of new URLSearchParams(text))
                if (looksLikeCredential(name) || looksLikeCredential(value))
                    return true;
        }
        catch {
            // not form-encoded
        }
    }
    if (depth < NESTED_JSON_DEPTH && /^\s*[[{"]/u.test(text)) {
        let parsed;
        try {
            parsed = JSON.parse(text);
        }
        catch {
            return false;
        }
        for (const leaf of stringLeaves(parsed))
            if (leaf !== text && textCarriesSecret(leaf, depth + 1))
                return true;
    }
    return false;
}
/**
 * A fixture holds no credential: no auth or cookie header, and no
 * credential-shaped value in a header value, the URL (path segments and query
 * values), the request body or the response body. An unparseable URL is
 * refused too.
 */
export function fixtureCarriesSecret(exchange) {
    for (const [name, value] of Object.entries(exchange.response.headers)) {
        if (FORBIDDEN_RESPONSE_HEADERS.has(name.toLowerCase()))
            return true;
        if (textCarriesSecret(String(value)))
            return true;
    }
    let url;
    try {
        url = new URL(exchange.request.url);
    }
    catch {
        return true;
    }
    const decode = (text) => {
        try {
            return decodeURIComponent(text);
        }
        catch {
            return text;
        }
    };
    const texts = [
        exchange.request.url,
        ...url.pathname.split('/').map(decode),
        ...[...url.searchParams].flat(),
        exchange.request.body ?? '',
        exchange.response.body,
    ];
    return texts.some((text) => text !== '' && textCarriesSecret(text));
}
export class RecordedTransport {
    kind = 'recorded';
    #exchanges = new Map();
    #resolver;
    /** Digests answered, in order: what the code under test sent. */
    sent = [];
    constructor(exchanges, options = {}) {
        for (const exchange of exchanges) {
            if (fixtureCarriesSecret(exchange))
                throw new ConnectorTransportError('connector.fixtureRefused', 'fixture');
            this.#exchanges.set(connectorRequestDigest(exchange.request), exchange.response);
        }
        this.#resolver = options.resolver;
    }
    async send(definition, request) {
        const built = buildConnectorRequest(definition, request);
        // The slots must resolve as they would live; their values are never
        // looked at, and secret form fields are recorded as a placeholder.
        return withConnectionSecrets(this.#resolver, request.connection, request.correlationId, () => {
            const digest = connectorRequestDigest({
                method: built.operation.method,
                url: built.url.href,
                body: built.body,
                authorized: request.connection?.secret !== undefined,
            });
            const response = this.#exchanges.get(digest);
            if (!response)
                throw new ConnectorTransportError('connector.unrecordedRequest', request.correlationId);
            this.sent.push(digest);
            return Promise.resolve({
                status: response.status,
                headers: pickHeaders(definition, Object.entries(response.headers)),
                body: response.body,
            });
        });
    }
}
// ---------------------------------------------------------------------------
// Binding: CI and every non-demo process get the recorded transport.
// ---------------------------------------------------------------------------
export const CONNECTOR_DEMO_VARIABLE = 'NORTH_STAR_CONNECTOR_DEMO';
function environmentAllowsLive(environment) {
    // As the precedent (address-provider.ts `if (process.env.CI)`): any
    // non-empty CI, "0" and "false" included, counts as CI.
    if (environment.CI)
        return false;
    return environment[CONNECTOR_DEMO_VARIABLE] === '1';
}
/**
 * Real provider calls are allowed only in local-demo identity mode, with the
 * demo switch set and CI unset in the REAL process environment and in the
 * injected one: an injected environment only narrows.
 */
export function realProviderCallsAllowed(environment, localDemo) {
    return (localDemo === true &&
        environmentAllowsLive(process.env) &&
        environmentAllowsLive(environment));
}
export function selectConnectorTransport(selection) {
    const environment = () => selection.environment ?? process.env;
    return realProviderCallsAllowed(environment(), selection.localDemo)
        ? liveConnectorTransport({
            environment,
            localDemo: selection.localDemo,
            ...(selection.resolver ? { resolver: selection.resolver } : {}),
            ...(selection.fetchImpl ? { fetchImpl: selection.fetchImpl } : {}),
            ...(selection.deadline ? { deadline: selection.deadline } : {}),
        })
        : new RecordedTransport(selection.exchanges, {
            ...(selection.resolver ? { resolver: selection.resolver } : {}),
        });
}
