/**
 * PAY-ONLINE-1: the door a payment service knocks at, a server of its own. It reads at
 * most so many bytes, hands them on with their headers, and answers one of three things.
 * Whatever is refused is refused alike: a wrong address, a wrong signature, a wrong path.
 * It holds no session and no page. NOTHING STARTS IT: it has no address until the owner
 * gives it one.
 */
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

import type { Heard } from '../../../packages/postgres-provider/src/payment-listener.js';
import { MESSAGE_BYTES } from '../../../packages/postgres-provider/src/payment-service.js';

const STATUS: Readonly<Record<Heard, number>> = {
  kept: 200,
  refused: 400,
  later: 429,
};
const PATH = /^\/in\/([0-9a-f-]{36})$/u;

async function bytesOf(request: IncomingMessage): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of request) {
    const bytes = part as Buffer;
    length += bytes.length;
    if (length > MESSAGE_BYTES) return null;
    parts.push(bytes);
  }
  return Buffer.concat(parts, length);
}

export function paymentDoor(
  hear: (
    address: string,
    headers: Readonly<Record<string, string | undefined>>,
    body: Uint8Array,
  ) => Promise<Heard>,
  /** Told that something broke, never what was sent. */
  broke: () => void = () => undefined,
): Server {
  const answer = (response: ServerResponse, heard: Heard) => {
    response.writeHead(STATUS[heard], {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      // What was not read to its end is not read any more.
      connection: 'close',
      ...(heard === 'later' && { 'retry-after': '60' }),
    });
    response.end(heard);
  };
  const server = createServer(
    { maxHeaderSize: 8_192, requestTimeout: 10_000, headersTimeout: 5_000 },
    (request, response) => {
      void (async () => {
        const address = PATH.exec(request.url ?? '')?.[1];
        if (request.method !== 'POST' || address === undefined)
          return answer(response, 'refused');
        const body = await bytesOf(request);
        if (body === null) return answer(response, 'refused');
        const headers = Object.fromEntries(
          // A header that came twice is no header a service signs with.
          Object.entries(request.headers).map(([name, value]) => [
            name,
            typeof value === 'string' ? value : undefined,
          ]),
        );
        return answer(response, await hear(address, headers, body));
      })().catch(() => {
        // Ours, not theirs: they send it again.
        broke();
        if (!response.headersSent) answer(response, 'later');
        else response.destroy();
      });
    },
  );
  server.maxConnections = 64;
  server.keepAliveTimeout = 1_000;
  return server;
}
