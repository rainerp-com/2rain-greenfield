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

import {
  ConnectorSecretError,
  endingSecrets,
  type ConnectorSecretErrorCode,
  looksLikeCredential,
  type SecretResolver,
  type SecretSlotRef,
  type SecretValue,
} from './connector-secrets.js';

export type ConnectorTransportErrorCode =
  | 'connector.hostNotAllowed'
  | 'connector.operationUnknown'
  | 'connector.parameterRefused'
  | 'connector.definitionRefused'
  | 'connector.connectionMismatch'
  | 'connector.requestTooLarge'
  | 'connector.responseTooLarge'
  | 'connector.timeout'
  | 'connector.redirectRefused'
  | 'connector.unavailable'
  | 'connector.realProviderOutsideDemo'
  | 'connector.unrecordedRequest'
  | 'connector.fixtureRefused'
  | 'connector.secretWithoutResolver'
  | 'connector.keysNotKept'
  | 'connector.answerWithoutKeys'
  | ConnectorSecretErrorCode;

export class ConnectorTransportError extends Error {
  override name = 'ConnectorTransportError';
  constructor(
    readonly code: ConnectorTransportErrorCode,
    readonly correlationId: string,
  ) {
    super(code);
  }
}

/**
 * How the connection's secret is applied: `Authorization: Bearer <v>`,
 * `Authorization: Basic base64(<v>)` (the slot holds `user:password`, e.g. an
 * OAuth client pair), or the value in one named header (e.g. a shop token).
 */
export type ConnectorAuth =
  | { readonly scheme: 'bearer' }
  | { readonly scheme: 'basic' }
  | { readonly scheme: 'header'; readonly header: string };

export interface ConnectorOperation {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** One entry of the definition's `allowedHosts`, exact or the pattern. */
  readonly host: string;
  /** Fixed path, `{name}` placeholders filled from `pathParams`. */
  readonly path: string;
  readonly deadlineMs: number;
  readonly maxRequestBytes: number;
  readonly maxResponseBytes: number;
  /** Overrides the definition's `auth` (a token refresh uses Basic). */
  readonly auth?: ConnectorAuth;
  /**
   * `json` (default): `body` is sent as is. `form`: `form` and the
   * connection's `formSecrets` are sent `application/x-www-form-urlencoded`.
   * `text` (MAIL-1): `body` is sent as is, as `text/plain`: a whole email.
   */
  readonly encoding?: 'json' | 'form' | 'text';
  /**
   * MAIL-1: the answer IS a key (a token call). These string members of its JSON
   * body go to the caller's `keep` and nowhere else: the caller is given the
   * rest, and `[secret]` in their place. An answer with a success status that is
   * no JSON object, or lacks one that is `required`, is refused.
   */
  readonly answersWithKeys?: readonly {
    readonly member: string;
    readonly required: boolean;
  }[];
  /** The accept header; default `application/json`. */
  readonly accept?: string;
}

export interface ConnectorTransportDefinition {
  readonly connectorId: string;
  /** Exact host names, or one pattern whose first label is `{name}`. */
  readonly allowedHosts: readonly string[];
  /** How a connection's secret is applied unless an operation says otherwise. */
  readonly auth: ConnectorAuth;
  readonly operations: Readonly<Record<string, ConnectorOperation>>;
  /** Response headers the caller may see (lower case), under the floor. */
  readonly responseHeaders: readonly string[];
}

/** The connection a request is made for: its connector and its secret slots. */
export interface ConnectorConnection {
  readonly connectorId: string;
  /** Applied per the operation's `auth`, inside the resolver only. */
  readonly secret?: SecretSlotRef;
  /** Form fields whose values come from slots (a refresh token). */
  readonly formSecrets?: Readonly<Record<string, SecretSlotRef>>;
}

export interface ConnectorRequest {
  readonly operationId: string;
  readonly correlationId: string;
  /** Fills the `{name}` label of a pattern host (e.g. a shop name). */
  readonly hostLabel?: string;
  readonly pathParams?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  /** The body of a `json` operation. */
  readonly body?: string;
  /** The plain fields of a `form` operation. */
  readonly form?: Readonly<Record<string, string>>;
  readonly connection?: ConnectorConnection;
  /**
   * MAIL-1: what is done with the keys an operation answers with
   * (`answersWithKeys`), while they are in clear: sealed, or used at once. Without
   * it such an operation is refused before anything is sent.
   */
  readonly keep?: (
    keys: Readonly<Record<string, SecretValue>>,
  ) => Promise<void> | void;
}

export interface ConnectorResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface ConnectorTransport {
  readonly kind: 'live' | 'recorded';
  send(
    definition: ConnectorTransportDefinition,
    request: ConnectorRequest,
  ): Promise<ConnectorResponse>;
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
export const FORBIDDEN_RESPONSE_HEADERS: ReadonlySet<string> = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'set-cookie2',
  'x-shopify-access-token',
]);

/** The built URL's host is one the definition lists. The egress gate. */
export function hostAllowed(
  definition: ConnectorTransportDefinition,
  hostname: string,
): boolean {
  return definition.allowedHosts.some((allowed) => {
    const pattern = PATTERN.exec(allowed);
    if (!pattern) return EXACT.test(allowed) && hostname === allowed;
    const suffix = '.' + pattern[1]!;
    return (
      hostname.endsWith(suffix) &&
      LABEL.test(hostname.slice(0, hostname.length - suffix.length))
    );
  });
}

interface BuiltRequest {
  readonly operation: ConnectorOperation;
  readonly auth: ConnectorAuth;
  readonly url: URL;
  readonly contentType: string | null;
  /** The body as recorded: secret form fields hold `RECORDED_SECRET_FIELD`. */
  readonly body: string | null;
  /** The live body, given the resolved secret form fields. */
  readonly liveBody: (
    secrets: Readonly<Record<string, string>>,
  ) => string | null;
}

export function buildConnectorRequest(
  definition: ConnectorTransportDefinition,
  request: ConnectorRequest,
): BuiltRequest {
  const refuse = (code: ConnectorTransportErrorCode) =>
    new ConnectorTransportError(code, request.correlationId);
  const operation = Object.hasOwn(definition.operations, request.operationId)
    ? definition.operations[request.operationId]
    : undefined;
  if (!operation) throw refuse('connector.operationUnknown');
  const connection = request.connection;
  if (connection && connection.connectorId !== definition.connectorId)
    throw refuse('connector.connectionMismatch');
  const auth = operation.auth ?? definition.auth;
  if (
    auth.scheme === 'header' &&
    (!AUTH_HEADER.test(auth.header) ||
      RESERVED_REQUEST_HEADERS.has(auth.header))
  )
    throw refuse('connector.definitionRefused');
  const host = operation.host.replace(/^\{[a-z]+\}/u, request.hostLabel ?? '');
  const used = new Set<string>();
  const path = operation.path.replace(PLACEHOLDER, (_, name: string) => {
    const value = Object.hasOwn(request.pathParams ?? {}, name)
      ? request.pathParams![name]
      : undefined;
    if (value === undefined || value === '' || value === '.' || value === '..')
      throw refuse('connector.parameterRefused');
    used.add(name);
    return encodeURIComponent(value);
  });
  // A placeholder the pattern did not take, or a parameter no placeholder
  // names, is a definition typo: refused rather than sent as a literal.
  if (/[{}]/u.test(path)) throw refuse('connector.parameterRefused');
  for (const name of Object.keys(request.pathParams ?? {}))
    if (!used.has(name)) throw refuse('connector.parameterRefused');
  let url: URL;
  try {
    url = new URL(`https://${host}${path}`);
  } catch {
    throw refuse('connector.hostNotAllowed');
  }
  for (const [name, value] of Object.entries(request.query ?? {}))
    url.searchParams.append(name, value);
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== ''
  )
    throw refuse('connector.hostNotAllowed');
  if (!hostAllowed(definition, url.hostname))
    throw refuse('connector.hostNotAllowed');
  const encoding = operation.encoding ?? 'json';
  const formSecrets = Object.keys(connection?.formSecrets ?? {});
  let contentType: string | null = null;
  let liveBody: BuiltRequest['liveBody'] = () => null;
  if (!!operation.answersWithKeys !== !!request.keep)
    throw refuse('connector.keysNotKept');
  if (encoding !== 'form') {
    if (request.form !== undefined || formSecrets.length > 0)
      throw refuse('connector.parameterRefused');
    const body = request.body ?? null;
    if (body !== null)
      contentType = encoding === 'text' ? 'text/plain' : 'application/json';
    liveBody = () => body;
  } else {
    if (request.body !== undefined) throw refuse('connector.parameterRefused');
    const plain = Object.entries(request.form ?? {});
    for (const name of formSecrets)
      if (Object.hasOwn(request.form ?? {}, name))
        throw refuse('connector.parameterRefused');
    if (plain.length + formSecrets.length > 0) {
      contentType = 'application/x-www-form-urlencoded';
      liveBody = (secrets) =>
        new URLSearchParams([
          ...plain,
          ...formSecrets.map((name): [string, string] => [
            name,
            secrets[name] ?? RECORDED_SECRET_FIELD,
          ]),
        ]).toString();
    }
  }
  const body = liveBody({});
  if (
    body !== null &&
    Buffer.byteLength(body, 'utf8') > operation.maxRequestBytes
  )
    throw refuse('connector.requestTooLarge');
  return { operation, auth, url, contentType, body, liveBody };
}

/**
 * MAIL-1: hands the keys of an answer to whoever keeps them, and takes them out
 * of what the caller is given. An answer that is no success has none.
 */
async function withoutKeys(
  { operation }: BuiltRequest,
  request: ConnectorRequest,
  response: ConnectorResponse,
): Promise<ConnectorResponse> {
  const { answersWithKeys } = operation;
  if (!answersWithKeys) return response;
  const success = response.status >= 200 && response.status < 300;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(response.body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('no object');
    body = parsed as Record<string, unknown>;
  } catch {
    // Its text could hold a key, so nothing of it is told.
    if (!success) return { ...response, body: '' };
    throw new ConnectorTransportError(
      'connector.answerWithoutKeys',
      request.correlationId,
    );
  }
  const keys: Record<string, string> = {};
  for (const { member, required } of answersWithKeys) {
    const value = body[member];
    if (typeof value === 'string' && value !== '') keys[member] = value;
    else if (required && success)
      throw new ConnectorTransportError(
        'connector.answerWithoutKeys',
        request.correlationId,
      );
    if (Object.hasOwn(body, member)) body[member] = RECORDED_SECRET_FIELD;
  }
  if (success) await endingSecrets(keys, (values) => request.keep!(values));
  return { ...response, body: JSON.stringify(body) };
}

/** Every header name the definition sends a secret in (`auth.scheme: 'header'`). */
function authHeaderNames(
  definition: ConnectorTransportDefinition,
): ReadonlySet<string> {
  const names = new Set<string>();
  for (const auth of [
    definition.auth,
    ...Object.values(definition.operations).map((operation) => operation.auth),
  ])
    if (auth?.scheme === 'header') names.add(auth.header.toLowerCase());
  return names;
}

/**
 * The definition's allow-list, under the floor no definition lifts: cookies,
 * credentials, and the connection's own auth header (a provider that echoes it
 * would hand the secret to the caller).
 */
function pickHeaders(
  definition: ConnectorTransportDefinition,
  headers: Iterable<[string, string]>,
): Record<string, string> {
  const allowed = new Set(
    definition.responseHeaders.map((name) => name.toLowerCase()),
  );
  const ownAuth = authHeaderNames(definition);
  const picked: Record<string, string> = {};
  for (const [name, value] of headers) {
    const lower = name.toLowerCase();
    if (FORBIDDEN_RESPONSE_HEADERS.has(lower)) continue;
    if (ownAuth.has(lower)) continue;
    if (allowed.has(lower)) picked[lower] = value;
  }
  return picked;
}

function authorizationHeaders(
  auth: ConnectorAuth,
  secret: string,
): Record<string, string> {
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
async function withConnectionSecrets<T>(
  resolver: SecretResolver | undefined,
  connection: ConnectorConnection | undefined,
  correlationId: string,
  fn: (auth: string | null, form: Record<string, string>) => Promise<T>,
): Promise<T> {
  const slots: [string | null, SecretSlotRef][] = [
    ...(connection?.secret
      ? [[null, connection.secret] as [null, SecretSlotRef]]
      : []),
    ...Object.entries(connection?.formSecrets ?? {}),
  ];
  if (slots.length === 0) return fn(null, {});
  if (!resolver)
    throw new ConnectorTransportError(
      'connector.secretWithoutResolver',
      correlationId,
    );
  const values: SecretValue[] = [];
  const step = (index: number): Promise<T> => {
    if (index === slots.length) {
      const form: Record<string, string> = {};
      let auth: string | null = null;
      slots.forEach(([field], at) => {
        const plain = values[at]!.reveal();
        if (field === null) auth = plain;
        else form[field] = plain;
      });
      return fn(auth, form);
    }
    const [field, slot] = slots[index]!;
    return resolver.use(
      slot,
      field === null ? 'provider-request' : 'oauth-refresh',
      (value) => {
        values[index] = value;
        return step(index + 1);
      },
    );
  };
  try {
    return await step(0);
  } catch (error) {
    if (error instanceof ConnectorSecretError)
      throw new ConnectorTransportError(error.code, correlationId);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Live: demo-only. Not exported: reachable only through
// `selectConnectorTransport`, and every send re-checks the rule.
// ---------------------------------------------------------------------------

interface LiveTransportOptions {
  readonly environment: () => Readonly<Record<string, string | undefined>>;
  readonly localDemo: boolean;
  readonly resolver?: SecretResolver;
  /** Tests inject a spy; production uses the platform `fetch`. */
  readonly fetchImpl?: typeof fetch;
  /** Tests inject the deadline; production uses `AbortSignal.timeout`. */
  readonly deadline?: (milliseconds: number) => AbortSignal;
}

function isRedirectFailure(error: unknown): boolean {
  const cause = (error as { cause?: unknown } | null)?.cause;
  return cause instanceof Error && /redirect/iu.test(cause.message);
}

function liveConnectorTransport(
  options: LiveTransportOptions,
): ConnectorTransport {
  const call = options.fetchImpl ?? fetch;
  const deadline =
    options.deadline ?? ((milliseconds) => AbortSignal.timeout(milliseconds));
  return {
    kind: 'live',
    async send(definition, request) {
      const refuse = (code: ConnectorTransportErrorCode) =>
        new ConnectorTransportError(code, request.correlationId);
      if (!realProviderCallsAllowed(options.environment(), options.localDemo))
        throw refuse('connector.realProviderOutsideDemo');
      const built = buildConnectorRequest(definition, request);
      const exchange = async (
        secret: string | null,
        form: Record<string, string>,
      ) => {
        const body = built.liveBody(form);
        if (
          body !== null &&
          Buffer.byteLength(body, 'utf8') > built.operation.maxRequestBytes
        )
          throw refuse('connector.requestTooLarge');
        const signal = deadline(built.operation.deadlineMs);
        // The only abort is the deadline: an aborted signal is a timeout,
        // whichever phase (headers or body) it interrupted.
        const failed = (error: unknown) =>
          refuse(
            signal.aborted
              ? 'connector.timeout'
              : isRedirectFailure(error)
                ? 'connector.redirectRefused'
                : 'connector.unavailable',
          );
        let response: Response;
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
        } catch (error) {
          throw failed(error);
        }
        if (
          response.type === 'opaqueredirect' ||
          (response.status >= 300 && response.status < 400)
        ) {
          await response.body?.cancel().catch(() => undefined);
          throw refuse('connector.redirectRefused');
        }
        const chunks: Uint8Array[] = [];
        let length = 0;
        if (response.body) {
          const reader = response.body.getReader();
          for (;;) {
            const next = await reader.read().catch((error: unknown) => {
              throw failed(error);
            });
            if (next.done) break;
            length += next.value.byteLength;
            if (length > built.operation.maxResponseBytes) {
              await reader.cancel().catch(() => undefined);
              throw refuse('connector.responseTooLarge');
            }
            chunks.push(next.value);
          }
        }
        return withoutKeys(built, request, {
          status: response.status,
          headers: pickHeaders(definition, response.headers),
          body: Buffer.concat(chunks).toString('utf8'),
        });
      };
      return withConnectionSecrets(
        options.resolver,
        request.connection,
        request.correlationId,
        exchange,
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Recorded: fixtures only, strict.
// ---------------------------------------------------------------------------

export interface RecordedExchange {
  readonly request: {
    readonly method: string;
    readonly url: string;
    readonly body?: string | null;
    /** True when the request carried a resolved secret (its value never recorded). */
    readonly authorized?: boolean;
  };
  readonly response: ConnectorResponse;
}

export function connectorRequestDigest(
  request: RecordedExchange['request'],
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        request.method,
        request.url,
        request.body ?? null,
        request.authorized === true,
      ]),
    )
    .digest('hex');
}

/** Pieces of a text a token can hide in: split on anything not token-ish. */
const NOT_TOKEN = /[^A-Za-z0-9+/_=.-]+/u;
/** A piece split again: a sentence's full stop, a URL path's slashes. */
const PIECE_SEPARATOR = /[./]+/u;
const NESTED_JSON_DEPTH = 4;

function* stringLeaves(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value;
  else if (Array.isArray(value))
    for (const item of value) yield* stringLeaves(item);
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
function textCarriesSecret(text: string, depth = 0): boolean {
  if (looksLikeCredential(text)) return true;
  for (const piece of text.split(NOT_TOKEN)) {
    if (piece === '') continue;
    if (looksLikeCredential(piece)) return true;
    for (const part of piece.split(PIECE_SEPARATOR))
      if (part !== '' && looksLikeCredential(part)) return true;
  }
  if (text.includes('=')) {
    try {
      for (const [name, value] of new URLSearchParams(text))
        if (looksLikeCredential(name) || looksLikeCredential(value))
          return true;
    } catch {
      // not form-encoded
    }
  }
  if (depth < NESTED_JSON_DEPTH && /^\s*[[{"]/u.test(text)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return false;
    }
    for (const leaf of stringLeaves(parsed))
      if (leaf !== text && textCarriesSecret(leaf, depth + 1)) return true;
  }
  return false;
}

/**
 * A fixture holds no credential: no auth or cookie header, and no
 * credential-shaped value in a header value, the URL (path segments and query
 * values), the request body or the response body. An unparseable URL is
 * refused too.
 */
export function fixtureCarriesSecret(exchange: RecordedExchange): boolean {
  for (const [name, value] of Object.entries(exchange.response.headers)) {
    if (FORBIDDEN_RESPONSE_HEADERS.has(name.toLowerCase())) return true;
    if (textCarriesSecret(String(value))) return true;
  }
  let url: URL;
  try {
    url = new URL(exchange.request.url);
  } catch {
    return true;
  }
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text);
    } catch {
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

export interface RecordedTransportOptions {
  readonly resolver?: SecretResolver;
  /**
   * MAIL-1: what stands in an answer in place of `{{name}}`, made up while the
   * test runs: a recorded answer itself holds no key and nothing like one.
   */
  readonly fills?: Readonly<Record<string, () => string>>;
}

export class RecordedTransport implements ConnectorTransport {
  readonly kind = 'recorded' as const;
  readonly #exchanges = new Map<string, ConnectorResponse>();
  readonly #resolver: SecretResolver | undefined;
  readonly #fills: Readonly<Record<string, () => string>>;
  /** Digests answered, in order: what the code under test sent. */
  readonly sent: string[] = [];

  constructor(
    exchanges: readonly RecordedExchange[],
    options: RecordedTransportOptions = {},
  ) {
    for (const exchange of exchanges) {
      if (fixtureCarriesSecret(exchange))
        throw new ConnectorTransportError(
          'connector.fixtureRefused',
          'fixture',
        );
      this.#exchanges.set(
        connectorRequestDigest(exchange.request),
        exchange.response,
      );
    }
    this.#resolver = options.resolver;
    this.#fills = options.fills ?? {};
  }

  async send(
    definition: ConnectorTransportDefinition,
    request: ConnectorRequest,
  ): Promise<ConnectorResponse> {
    const built = buildConnectorRequest(definition, request);
    // The slots must resolve as they would live; their values are never
    // looked at, and secret form fields are recorded as a placeholder.
    return withConnectionSecrets(
      this.#resolver,
      request.connection,
      request.correlationId,
      () => {
        const digest = connectorRequestDigest({
          method: built.operation.method,
          url: built.url.href,
          body: built.body,
          authorized: request.connection?.secret !== undefined,
        });
        const response = this.#exchanges.get(digest);
        if (!response)
          throw new ConnectorTransportError(
            'connector.unrecordedRequest',
            request.correlationId,
          );
        this.sent.push(digest);
        return withoutKeys(built, request, {
          status: response.status,
          headers: pickHeaders(definition, Object.entries(response.headers)),
          body: response.body.replaceAll(
            /\{\{([a-zA-Z]+)\}\}/gu,
            (whole, name: string) =>
              Object.hasOwn(this.#fills, name) ? this.#fills[name]!() : whole,
          ),
        });
      },
    );
  }
}

// ---------------------------------------------------------------------------
// Binding: CI and every non-demo process get the recorded transport.
// ---------------------------------------------------------------------------

export const CONNECTOR_DEMO_VARIABLE = 'NORTH_STAR_CONNECTOR_DEMO';

export interface ConnectorTransportSelection {
  /**
   * Narrows the real `process.env` (which is always read too), at selection
   * and again at every live send. It can refuse live, never allow it.
   */
  readonly environment?: Readonly<Record<string, string | undefined>>;
  /**
   * The process runs in local-demo identity mode (`identityMode ===
   * 'LOCAL_DEMO'`). Required: live calls are refused outside it (D11).
   */
  readonly localDemo: boolean;
  readonly exchanges: readonly RecordedExchange[];
  readonly resolver?: SecretResolver;
  readonly fetchImpl?: typeof fetch;
  readonly deadline?: (milliseconds: number) => AbortSignal;
}

function environmentAllowsLive(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  // As the precedent (address-provider.ts `if (process.env.CI)`): any
  // non-empty CI, "0" and "false" included, counts as CI.
  if (environment.CI) return false;
  return environment[CONNECTOR_DEMO_VARIABLE] === '1';
}

/**
 * Real provider calls are allowed only in local-demo identity mode, with the
 * demo switch set and CI unset in the REAL process environment and in the
 * injected one: an injected environment only narrows.
 */
export function realProviderCallsAllowed(
  environment: Readonly<Record<string, string | undefined>>,
  localDemo: boolean,
): boolean {
  return (
    localDemo === true &&
    environmentAllowsLive(process.env) &&
    environmentAllowsLive(environment)
  );
}

export function selectConnectorTransport(
  selection: ConnectorTransportSelection,
): ConnectorTransport {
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
