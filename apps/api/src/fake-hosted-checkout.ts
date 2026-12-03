import { hostedCaptureAmount } from '../../../packages/runtime/src/hosted-card.js';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import {
  type FakeHostedCardProvider,
  type CardCapture,
} from '../../../packages/postgres-provider/src/hosted-card-provider.js';

/** Only the opaque session bearer is accepted on the fake payer origin. */
export function fakeHostedCheckout(
  provider: FakeHostedCardProvider,
  deliver: (event: CardCapture) => Promise<void>,
  callback: {
    merchant: string;
    installation: string;
    currencyMinorUnit: (currency: string) => Promise<number | null>;
    accept: (body: Buffer, signature: string) => Promise<unknown>;
  },
) {
  const server = createServer((req, res) => {
    res.setHeader('cache-control', 'no-store');
    if (
      callback &&
      req.url === '/capture/' + callback.installation &&
      req.method === 'POST'
    ) {
      void receive(req, res, callback.accept);
      return;
    }
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader(
      'content-security-policy',
      "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const bearer = /^\/fake-checkout\/([a-f0-9]{64})$/u.exec(
      req.url ?? '',
    )?.[1];
    if (!bearer || !['GET', 'POST'].includes(req.method ?? '')) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === 'GET') {
      void provider
        .quote(bearer, callback.merchant)
        .then(async ({ currency, minor }) => {
          const scale = await callback.currencyMinorUnit(currency);
          if (scale === null) throw new Error('card.invalidAmount');
          res.end(
            '<main><h1>Fake hosted checkout</h1><form method="post"><button>Pay ' +
              hostedCaptureAmount(currency, String(minor), scale) +
              '</button></form></main>',
          );
        })
        .catch(() => res.writeHead(404).end());
      return;
    }
    if (
      req.headers.origin &&
      req.headers.origin !== 'http://' + req.headers.host
    ) {
      res.writeHead(403).end();
      return;
    }
    void provider
      .pay(bearer, callback.merchant)
      .then((event) =>
        provider.deliver(event, deliver).catch(() => {
          /* The durable callback remains pending. */
        }),
      )
      .then(() => res.end('<main><h1>Fake payment captured</h1></main>'))
      .catch(() => res.writeHead(409).end());
  });
  let retry: NodeJS.Timeout | undefined;
  let closed = false;
  const retryPending = async () => {
    try {
      await provider.retryPending(callback.merchant, deliver);
    } catch {
      process.stderr.write('Fake checkout callback retry unavailable.\n');
    } finally {
      if (!closed) retry = setTimeout(() => void retryPending(), 5_000).unref();
    }
  };
  server.once('listening', () => void retryPending());
  server.once('close', () => {
    closed = true;
    clearTimeout(retry);
  });
  return server;
}

// The host selects exactly one registered installation. Preserve the original
// bytes through verification and acknowledge only a committed inbox entry.
async function receive(
  req: IncomingMessage,
  res: ServerResponse,
  accept: (body: Buffer, signature: string) => Promise<unknown>,
) {
  const signature = req.headers['x-fake-signature'];
  if (typeof signature !== 'string' || signature.length > 96) {
    res.writeHead(400).end();
    return;
  }
  try {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req) {
      const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part);
      size += bytes.length;
      if (size > 8192) {
        res.writeHead(413).end();
        return;
      }
      parts.push(bytes);
    }
    await accept(Buffer.concat(parts, size), signature);
    res.writeHead(202).end();
  } catch (error) {
    const invalid =
      error instanceof SyntaxError ||
      (error instanceof Error &&
        (error.name === 'ZodError' || error.message.startsWith('card.')));
    res.writeHead(invalid ? 400 : 503).end();
  }
}
