import type { Server } from 'node:https';
import type { Socket } from 'node:net';

import { MOST_ASKED } from '../../web/src/outside-seek.js';
import { canonicalAddress } from './client-address.js';
import { sourcesOf } from './site-limits.js';

/**
 * OUTSIDE-1, the public site: how many connections it holds, in all and of one
 * address, and how long each may take to ask, to be answered and to end. A
 * connection too many is closed without a word: a word would cost the handshake.
 */
export const SITE_CONNECTIONS = Object.freeze({
  all: 500,
  /** A browser opens six; behind one address there can be an office. */
  address: 50,
  network: 150,
  /** To agree on the keys, and for all of a request to arrive. */
  arriveMs: 10_000,
  /** Between two requests on one connection. */
  idleMs: 5_000,
  /** For an answer to be taken: half a megabyte on a slow phone. */
  takenMs: 60_000,
  /** After a stop, for what is still being answered. */
  stopMs: 10_000,
});
type Bounds = { readonly [K in keyof typeof SITE_CONNECTIONS]: number };

/** What a server is made with, beside its key and its certificate. */
export const serverTimes = (bounds: Bounds = SITE_CONNECTIONS) => ({
  // What a browser says of itself, beside the longest address (outside-seek.ts).
  maxHeaderSize: MOST_ASKED + 12_000,
  handshakeTimeout: bounds.arriveMs,
  headersTimeout: bounds.arriveMs,
  requestTimeout: bounds.arriveMs,
  keepAliveTimeout: bounds.idleMs,
  // How often the two times of a request are looked at.
  connectionsCheckingInterval: Math.min(1_000, bounds.arriveMs),
});

/**
 * Holds a server to these numbers, and stops it: what is being answered may end
 * within `stopMs`, and then whatever is left is closed. The connections of our
 * own servers in front (`servers`) count in all alone, for everybody comes by
 * them.
 */
export function boundServer(
  server: Pick<Server, 'on' | 'close' | 'closeIdleConnections'>,
  servers: ReadonlySet<string>,
  bounds: Bounds = SITE_CONNECTIONS,
): { readonly stop: () => Promise<void> } {
  const sockets = new Set<Socket>();
  const held = new Map<string, number>();
  server.on('connection', (socket: Socket) => {
    const address = canonicalAddress(socket.remoteAddress);
    const of = address !== null && !servers.has(address) && sourcesOf(address);
    const counted = of
      ? [
          [of.own, bounds.address] as const,
          ...(of.network ? [[of.network, bounds.network] as const] : []),
        ]
      : [];
    if (
      address === null ||
      sockets.size >= bounds.all ||
      counted.some(([key, most]) => (held.get(key) ?? 0) >= most)
    ) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    for (const [key] of counted) held.set(key, (held.get(key) ?? 0) + 1);
    socket.once('close', () => {
      sockets.delete(socket);
      for (const [key] of counted) {
        const left = held.get(key)! - 1;
        if (left) held.set(key, left);
        else held.delete(key);
      }
    });
  });
  return {
    stop: () =>
      new Promise((resolve) => {
        const late = setTimeout(() => {
          for (const socket of sockets) socket.destroy();
        }, bounds.stopMs);
        server.close(() => {
          clearTimeout(late);
          resolve();
        });
        server.closeIdleConnections();
      }),
  };
}
