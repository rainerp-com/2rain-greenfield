import type { IncomingMessage } from 'node:http';
import { isIP, SocketAddress } from 'node:net';

/** An address in its one spelling, an IPv4 one never as IPv6; null: none. */
export function canonicalAddress(address: unknown): string | null {
  if (typeof address !== 'string' || address.includes('%')) return null;
  const version = isIP(address);
  if (version !== 6) return version ? address : null;
  const canonical = new SocketAddress({ address, family: 'ipv6' }).address;
  return canonical.startsWith('::ffff:') && isIP(canonical.slice(7)) === 4
    ? canonical.slice(7)
    : canonical;
}

/**
 * Who asks: the address of the connection. Only where that is one of our own
 * servers in front, which the settings name (`servers`, in one spelling), it is
 * the one that server says (`x-real-ip`); from anybody else that header is a
 * word of the visitor and is not looked at.
 */
export const clientAddressOf =
  (servers: ReadonlySet<string>) =>
  (req: IncomingMessage): string | null => {
    const peer = canonicalAddress(req.socket.remoteAddress);
    return peer !== null && servers.has(peer)
      ? canonicalAddress(req.headers['x-real-ip'])
      : peer;
  };
