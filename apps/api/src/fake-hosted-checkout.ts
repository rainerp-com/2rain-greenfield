import { createServer } from 'node:http';
import {
  hostedCardProvider,
  type FakeHostedCardProvider,
  type CardCapture,
} from '../../../packages/postgres-provider/src/hosted-card-provider.js';

/** Only the opaque session bearer is accepted on the fake payer origin. */
export function fakeHostedCheckout(
  provider: FakeHostedCardProvider,
  deliver: (event: CardCapture) => Promise<void>,
) {
  return createServer((req, res) => {
    res.setHeader('cache-control', 'no-store');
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
        .quote(bearer)
        .then(({ currency, minor }) =>
          res.end(
            '<main><h1>Fake hosted checkout</h1><form method="post"><button>Pay ' +
              currency +
              ' ' +
              (minor / 100).toFixed(2) +
              '</button></form></main>',
          ),
        )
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
      .pay(bearer)
      .then(deliver)
      .then(() => res.end('<main><h1>Fake payment captured</h1></main>'))
      .catch(() => res.writeHead(409).end());
  });
}

export function fakeCardHost(config: { directory: string; origin: string }) {
  const url = new URL(config.origin);
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.origin !== config.origin
  )
    throw new Error('card.fakeOrigin');
  return {
    origin: url.origin,
    provider: hostedCardProvider('fake', config.directory, Date.now),
  };
}
