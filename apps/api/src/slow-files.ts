import type { IncomingMessage, Server } from 'node:http';
import type { Server as SecureServer } from 'node:https';

/** How long any other request may take to arrive. */
const USUAL = 15000;

/** The two ways a file comes in: a person's, and a customer's by a link. */
const bringsFile = ({ method, url = '' }: IncomingMessage) =>
  method === 'POST' &&
  (/^\/documents\?(?:.*&)?mode=upload(?:&|$)/u.test(url) ||
    url.startsWith('/upload/'));

/**
 * FILE-ROOM-1: a large file over a slow line may take `most` to arrive. All
 * else must be there, whole, in 15 seconds, as before: nobody holds this server
 * with requests that never end.
 */
export function onlyFilesTakeLong(
  server: Server | SecureServer,
  most: number,
  usual = USUAL,
): void {
  server.headersTimeout = usual;
  server.requestTimeout = most;
  server.on('request', (request: IncomingMessage) => {
    if (bringsFile(request)) return;
    const timer = setTimeout(() => {
      if (!request.complete) request.destroy();
    }, usual);
    request.once('close', () => clearTimeout(timer));
  });
}
