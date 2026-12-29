/**
 * MAIL-1: the one way out to a host that a PERSON TYPED. `connector-transport.ts`
 * stays the way out to hosts a definition lists; this file is for a mail server
 * now, and for a typed web address later (DOOR-1).
 *
 * - The name is looked up ONCE. One address of it that is private, local, our
 *   own, reserved, or carries such an IPv4 address inside an IPv6 one refuses
 *   the whole name: a name that answers twice differently gains nothing.
 * - It connects to exactly the address that was checked, never by the name
 *   again, and follows nowhere.
 * - The certificate is checked against the name, TLS 1.2 or newer.
 * - Outside the local demo it refuses before it looks anything up (owner's
 *   ruling D11), as the live connector transport does, at every call.
 *
 * `standIn` replaces the lookup and the dialling for the tests' own server. No
 * product file may name it: `connector-egress-sites.test.ts` holds that.
 */
import { lookup as systemLookup } from 'node:dns/promises';
import { connect, BlockList, isIP, type Socket } from 'node:net';
import { networkInterfaces } from 'node:os';
import { connect as connectSecurely, type TLSSocket } from 'node:tls';

import { realProviderCallsAllowed } from './connector-transport.js';

export type GuardedConnectionErrorCode =
  /** Real hosts are called in the local demo only. */
  | 'guarded.outsideDemo'
  /** No name with a dot, or a port that is not one of the caller's. */
  | 'guarded.hostRefused'
  /** The name leads to an address that is not on the public internet. */
  | 'guarded.addressRefused'
  | 'guarded.nameUnknown'
  | 'guarded.unreachable'
  /** No TLS, or a certificate that is not this host's. */
  | 'guarded.notSecure'
  | 'guarded.timeout';

/** A code and nothing else: no host, no address, no text of the other side. */
export class GuardedConnectionError extends Error {
  override name = 'GuardedConnectionError';
  constructor(readonly code: GuardedConnectionErrorCode) {
    super(code);
  }
}

const REFUSED_IPV4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  // Multicast and everything reserved above it, broadcast with it.
  ['224.0.0.0', 3],
] as const)
  REFUSED_IPV4.addSubnet(net, bits, 'ipv4');
/** Only what is given out for the public internet is allowed at all. So
 * `::1`, `fc00::`, `fe80::`, `::ffff:10.0.0.1` and `64:ff9b::` are not in it. */
const PUBLIC_IPV6 = new BlockList();
PUBLIC_IPV6.addSubnet('2000::', 3, 'ipv6');
const REFUSED_IPV6 = new BlockList();
for (const [net, bits] of [
  // Teredo and the other protocol assignments.
  ['2001::', 23],
  ['2001:db8::', 32],
  // 6to4 carries an IPv4 address.
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  REFUSED_IPV6.addSubnet(net, bits, 'ipv6');

const ourOwn = (): ReadonlySet<string> =>
  new Set(
    Object.values(networkInterfaces()).flatMap((all) =>
      (all ?? []).map(({ address }) => address.toLowerCase()),
    ),
  );

/** Whether an address is on the public internet and is not this machine. */
export function publicAddress(
  address: string,
  own: ReadonlySet<string> = ourOwn(),
): boolean {
  if (own.has(address.toLowerCase())) return false;
  switch (isIP(address)) {
    case 4:
      return !REFUSED_IPV4.check(address, 'ipv4');
    case 6:
      return (
        // A zone names an interface of this machine.
        !address.includes('%') &&
        PUBLIC_IPV6.check(address, 'ipv6') &&
        !REFUSED_IPV6.check(address, 'ipv6')
      );
    default:
      return false;
  }
}

/** A name with a dot, never a number: `10.0.0.1`, `2130706433` and `0x7f.1` are
 * none, because the last label begins with a letter. 0475 holds the same rule. */
const HOST =
  /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/u;
const LOCAL_NAME =
  /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example|onion)$/u;
export const isTypedHost = (host: string): boolean =>
  HOST.test(host) && !LOCAL_NAME.test(host);

/** The tests' own server in place of the internet. */
export interface GuardedStandIn {
  readonly lookup: (host: string) => Promise<readonly string[]>;
  /** Given the checked address; the test leads it to its own server. */
  readonly dial: (address: string, port: number) => Socket;
  readonly ca?: string;
  /** Names the tests use are under reserved endings. */
  readonly anyName?: true;
}
export interface GuardedTarget {
  readonly host: string;
  readonly port: number;
  /** The caller's own ports; a typed one is one of these. */
  readonly ports: readonly number[];
  readonly localDemo: boolean;
  readonly signal: AbortSignal;
  readonly standIn?: GuardedStandIn;
}

/** Runs one step until the signal ends it; what comes later is nobody's. */
const until = <T>(signal: AbortSignal, step: Promise<T>): Promise<T> => {
  if (signal.aborted) {
    step.catch(() => undefined);
    return Promise.reject(new GuardedConnectionError('guarded.timeout'));
  }
  return new Promise<T>((resolve, reject) => {
    const over = () => reject(new GuardedConnectionError('guarded.timeout'));
    signal.addEventListener('abort', over, { once: true });
    step
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', over));
  });
};

const opened = (
  socket: Socket,
  event: 'connect' | 'secureConnect',
  signal: AbortSignal,
  code: GuardedConnectionErrorCode,
): Promise<void> =>
  until(
    signal,
    new Promise<void>((resolve, reject) => {
      const failed = () => reject(new GuardedConnectionError(code));
      socket.once(event, () => {
        socket.removeListener('error', failed);
        socket.removeListener('close', failed);
        resolve();
      });
      socket.once('error', failed);
      socket.once('close', failed);
    }),
  ).catch((error: unknown) => {
    socket.on('error', () => undefined);
    socket.destroy();
    throw error;
  });

/** The connection to a typed host, in clear; `secured` goes on from it. */
export async function guardedConnection(
  target: GuardedTarget,
): Promise<Socket> {
  const { host, port, signal, standIn } = target;
  if (!standIn && !realProviderCallsAllowed(process.env, target.localDemo))
    throw new GuardedConnectionError('guarded.outsideDemo');
  if (
    !(standIn?.anyName ? HOST.test(host) : isTypedHost(host)) ||
    !target.ports.includes(port)
  )
    throw new GuardedConnectionError('guarded.hostRefused');
  const addresses = await until(
    signal,
    standIn
      ? standIn.lookup(host)
      : systemLookup(host, { all: true, verbatim: true }).then((all) =>
          all.map(({ address }) => address),
        ),
  ).catch((error: unknown) => {
    throw error instanceof GuardedConnectionError
      ? error
      : new GuardedConnectionError('guarded.nameUnknown');
  });
  const own = ourOwn();
  const address = addresses[0];
  if (address === undefined)
    throw new GuardedConnectionError('guarded.nameUnknown');
  if (!addresses.every((one) => publicAddress(one, own)))
    throw new GuardedConnectionError('guarded.addressRefused');
  const socket = standIn
    ? standIn.dial(address, port)
    : // An address is no name: nothing is looked up a second time.
      connect({ host: address, port });
  await opened(socket, 'connect', signal, 'guarded.unreachable');
  return socket;
}

/** TLS over it, with the certificate of this very name. */
export async function secured(
  socket: Socket,
  target: Pick<GuardedTarget, 'host' | 'signal' | 'standIn'>,
): Promise<TLSSocket> {
  const secure = connectSecurely({
    socket,
    servername: target.host,
    minVersion: 'TLSv1.2',
    // Said although it is the default: a setting of the process that turns the
    // check off (NODE_TLS_REJECT_UNAUTHORIZED) does not reach this connection.
    rejectUnauthorized: true,
    ...(target.standIn?.ca && { ca: target.standIn.ca }),
  });
  await opened(secure, 'secureConnect', target.signal, 'guarded.notSecure');
  return secure;
}
