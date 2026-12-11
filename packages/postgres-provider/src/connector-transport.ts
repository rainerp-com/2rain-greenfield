/**
 * INT-1b: the connector egress path (design note INTEGRATIONS §3.7, I6).
 *
 * The ONE place connector code may call out. A caller names a definition, an
 * operation and parameters; it never supplies a URL. The URL is built from the
 * operation's fixed host and path template, and `hostAllowed` checks the built
 * URL against the definition's `allowedHosts` before any I/O. HTTPS only,
 * `redirect: 'error'`, a deadline per operation, request and response byte
 * caps, an allow-listed set of response headers. Errors carry a code and the
 * caller's correlation id, never a URL, a header or a body.
 *
 * A secret slot is applied only inside `SecretResolver.use` and only as the
 * Authorization header; it never enters the request digest, the response or
 * an error.
 *
 * `selectConnectorTransport` binds `RecordedTransport` (fixtures only, strict:
 * an unrecorded request throws) unless `NORTH_STAR_CONNECTOR_DEMO=1` is set
 * outside CI — real provider calls are demo-only (owner decision D11) until
 * SIGNIN-1 slice 2b. webhook-out's person-supplied destination is NOT this
 * file's job: it gets its own transport file (design read amendment 6).
 *
 * `test/architecture/connector-egress-sites.test.ts` proves this file is the
 * only connector egress site in product code.
 */
import { createHash } from 'node:crypto';

import {
  looksLikeCredential,
  type SecretResolver,
  type SecretSlotRef,
} from './connector-secrets.js';

export type ConnectorTransportErrorCode =
  | 'connector.hostNotAllowed'
  | 'connector.operationUnknown'
  | 'connector.parameterRefused'
  | 'connector.requestTooLarge'
  | 'connector.responseTooLarge'
  | 'connector.timeout'
  | 'connector.unavailable'
  | 'connector.unrecordedRequest'
  | 'connector.fixtureRefused'
  | 'connector.secretWithoutResolver';

export class ConnectorTransportError extends Error {
  override name = 'ConnectorTransportError';
  constructor(
    readonly code: ConnectorTransportErrorCode,
    readonly correlationId: string,
  ) {
    super(code);
  }
}

export interface ConnectorOperation {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** One entry of the definition's `allowedHosts`, exact or the pattern. */
  readonly host: string;
  /** Fixed path, `{name}` placeholders filled from `pathParams`. */
  readonly path: string;
  readonly deadlineMs: number;
  readonly maxRequestBytes: number;
  readonly maxResponseBytes: number;
}

export interface ConnectorTransportDefinition {
  readonly connectorId: string;
  /** Exact host names, or one pattern whose first label is `{name}`. */
  readonly allowedHosts: readonly string[];
  readonly operations: Readonly<Record<string, ConnectorOperation>>;
  /** Response headers the caller may see (lower case). */
  readonly responseHeaders: readonly string[];
}

export interface ConnectorRequest {
  readonly operationId: string;
  readonly correlationId: string;
  /** Fills the `{name}` label of a pattern host (e.g. a shop name). */
  readonly hostLabel?: string;
  readonly pathParams?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Applied as `Authorization: Bearer …` inside the resolver only. */
  readonly secret?: SecretSlotRef;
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
  readonly url: URL;
  readonly body: string | null;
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
  const host = operation.host.replace(/^\{[a-z]+\}/u, request.hostLabel ?? '');
  const path = operation.path.replace(
    /\{([a-zA-Z]+)\}/gu,
    (_, name: string) => {
      const value = request.pathParams?.[name];
      if (
        value === undefined ||
        value === '' ||
        value === '.' ||
        value === '..'
      )
        throw refuse('connector.parameterRefused');
      return encodeURIComponent(value);
    },
  );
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
  const body = request.body ?? null;
  if (
    body !== null &&
    Buffer.byteLength(body, 'utf8') > operation.maxRequestBytes
  )
    throw refuse('connector.requestTooLarge');
  return { operation, url, body };
}

function pickHeaders(
  definition: ConnectorTransportDefinition,
  headers: Iterable<[string, string]>,
): Record<string, string> {
  const allowed = new Set(
    definition.responseHeaders.map((name) => name.toLowerCase()),
  );
  const picked: Record<string, string> = {};
  for (const [name, value] of headers)
    if (allowed.has(name.toLowerCase())) picked[name.toLowerCase()] = value;
  return picked;
}

// ---------------------------------------------------------------------------
// Live: demo-only.
// ---------------------------------------------------------------------------

export interface LiveTransportOptions {
  readonly resolver?: SecretResolver;
  /** Tests inject a spy; production uses the platform `fetch`. */
  readonly fetchImpl?: typeof fetch;
}

export function liveConnectorTransport(
  options: LiveTransportOptions = {},
): ConnectorTransport {
  const call = options.fetchImpl ?? fetch;
  return {
    kind: 'live',
    async send(definition, request) {
      const built = buildConnectorRequest(definition, request);
      const refuse = (code: ConnectorTransportErrorCode) =>
        new ConnectorTransportError(code, request.correlationId);
      const exchange = async (authorization: string | null) => {
        let response: Response;
        try {
          response = await call(built.url, {
            method: built.operation.method,
            headers: {
              accept: 'application/json',
              ...(built.body !== null
                ? { 'content-type': 'application/json' }
                : {}),
              ...(authorization !== null ? { authorization } : {}),
            },
            ...(built.body !== null ? { body: built.body } : {}),
            redirect: 'error',
            signal: AbortSignal.timeout(built.operation.deadlineMs),
          });
        } catch (error) {
          throw refuse(
            error instanceof Error && error.name === 'TimeoutError'
              ? 'connector.timeout'
              : 'connector.unavailable',
          );
        }
        const chunks: Uint8Array[] = [];
        let length = 0;
        if (response.body) {
          const reader = response.body.getReader();
          for (;;) {
            const next = await reader.read().catch(() => {
              throw refuse('connector.unavailable');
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
        return {
          status: response.status,
          headers: pickHeaders(definition, response.headers),
          body: Buffer.concat(chunks).toString('utf8'),
        };
      };
      if (!request.secret) return exchange(null);
      if (!options.resolver) throw refuse('connector.secretWithoutResolver');
      return options.resolver.use(
        request.secret,
        'provider-request',
        (secret) => exchange(`Bearer ${secret.reveal()}`),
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

const FORBIDDEN_FIXTURE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'proxy-authorization',
  'x-shopify-access-token',
]);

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

/** A fixture holds no credential: no auth headers, no credential-shaped value. */
export function fixtureCarriesSecret(exchange: RecordedExchange): boolean {
  for (const name of Object.keys(exchange.response.headers))
    if (FORBIDDEN_FIXTURE_HEADERS.has(name.toLowerCase())) return true;
  const texts = [
    exchange.request.url,
    exchange.request.body ?? '',
    exchange.response.body,
  ];
  for (const text of texts) {
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // not JSON: check the text as one value, and each query value
    }
    for (const leaf of stringLeaves(parsed))
      if (looksLikeCredential(leaf)) return true;
  }
  for (const value of new URL(exchange.request.url).searchParams.values())
    if (looksLikeCredential(value)) return true;
  return false;
}

export interface RecordedTransportOptions {
  readonly resolver?: SecretResolver;
}

export class RecordedTransport implements ConnectorTransport {
  readonly kind = 'recorded' as const;
  readonly #exchanges = new Map<string, ConnectorResponse>();
  readonly #resolver: SecretResolver | undefined;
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
  }

  async send(
    definition: ConnectorTransportDefinition,
    request: ConnectorRequest,
  ): Promise<ConnectorResponse> {
    const built = buildConnectorRequest(definition, request);
    const answer = () => {
      const digest = connectorRequestDigest({
        method: built.operation.method,
        url: built.url.href,
        body: built.body,
        authorized: request.secret !== undefined,
      });
      const response = this.#exchanges.get(digest);
      if (!response)
        throw new ConnectorTransportError(
          'connector.unrecordedRequest',
          request.correlationId,
        );
      this.sent.push(digest);
      return {
        status: response.status,
        headers: pickHeaders(definition, Object.entries(response.headers)),
        body: response.body,
      };
    };
    if (!request.secret) return answer();
    if (!this.#resolver)
      throw new ConnectorTransportError(
        'connector.secretWithoutResolver',
        request.correlationId,
      );
    // The slot must resolve as it would live; its value is never looked at.
    return this.#resolver.use(request.secret, 'provider-request', () =>
      answer(),
    );
  }
}

// ---------------------------------------------------------------------------
// Binding: CI and every non-demo process get the recorded transport.
// ---------------------------------------------------------------------------

export const CONNECTOR_DEMO_VARIABLE = 'NORTH_STAR_CONNECTOR_DEMO';

export interface ConnectorTransportSelection {
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly exchanges: readonly RecordedExchange[];
  readonly resolver?: SecretResolver;
  readonly fetchImpl?: typeof fetch;
}

export function realProviderCallsAllowed(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  const ci = environment.CI;
  if (ci !== undefined && ci !== '' && ci !== '0' && ci !== 'false')
    return false;
  return environment[CONNECTOR_DEMO_VARIABLE] === '1';
}

export function selectConnectorTransport(
  selection: ConnectorTransportSelection,
): ConnectorTransport {
  const environment = selection.environment ?? process.env;
  return realProviderCallsAllowed(environment)
    ? liveConnectorTransport({
        ...(selection.resolver ? { resolver: selection.resolver } : {}),
        ...(selection.fetchImpl ? { fetchImpl: selection.fetchImpl } : {}),
      })
    : new RecordedTransport(selection.exchanges, {
        ...(selection.resolver ? { resolver: selection.resolver } : {}),
      });
}
