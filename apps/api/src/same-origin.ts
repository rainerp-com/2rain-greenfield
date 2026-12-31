import type { IncomingMessage } from 'node:http';

/**
 * Whether a press comes from a page of this very host. A sibling host is one
 * site with it for a browser, so what a cookie says of the same site does not
 * part the two; the origin that the browser names does.
 */
export function pressedHere(req: IncomingMessage, origin: string): boolean {
  const source = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  return (
    req.method === 'POST' &&
    req.headers.host === new URL(origin).host &&
    (source === origin || (!source && site === 'same-origin')) &&
    (!site || site === 'same-origin')
  );
}
