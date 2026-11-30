import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const token = z.string().uuid();
const capture = z.object({
  kind: z.literal('payment.captured'),
  mode: z.literal('fake'),
  eventId: token,
  occurrence: token,
  session: token,
  payment: token,
  merchant: token,
  currency: z.string().regex(/^[A-Z]{3}$/u),
  minor: z.number().int().positive().max(99_999_999),
  capturedAt: z.iso.datetime(),
});
export type CardCapture = z.infer<typeof capture>;
export interface CardRoute {
  readonly merchant: string;
  readonly keyVersion: string;
  readonly verificationKey: Uint8Array;
  readonly previous?: {
    keyVersion: string;
    verificationKey: Uint8Array;
    until: number;
  };
}

export function verifyHostedCardCapture(
  route: CardRoute,
  body: Buffer,
  signature: string,
  now: number,
) {
  if (body.length === 0 || body.length > 8192 || !Number.isFinite(now))
    throw new Error('card.invalidDelivery');
  const match = /^(\d{10})\.([a-f0-9]{64})$/u.exec(signature);
  if (!match || Math.abs(now - Number(match[1]) * 1000) > 300_000)
    throw new Error('card.staleDelivery');
  const expected = createHmac('sha256', route.verificationKey)
    .update(match[1]! + '.')
    .update(body)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(match[2]!, 'hex')))
    throw new Error('card.invalidSignature');
  const event = capture.parse(JSON.parse(body.toString('utf8')));
  if (event.merchant !== route.merchant) throw new Error('card.wrongMerchant');
  if (Date.parse(event.capturedAt) > now + 300_000)
    throw new Error('card.invalidCaptureTime');
  return {
    event,
    keyVersion: route.keyVersion,
    digest: createHash('sha256').update(body).digest('hex'),
  };
}

/** Only a previously registered key for this same merchant can attest during
 * the host's rotation window. The signed delivery never selects the key. */
export function verifyRegisteredHostedCapture(
  route: CardRoute,
  body: Buffer,
  signature: string,
  now: number,
) {
  try {
    return verifyHostedCardCapture(route, body, signature, now);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      error.message !== 'card.invalidSignature' ||
      !route.previous ||
      now >= route.previous.until
    )
      throw error;
    return verifyHostedCardCapture(
      { merchant: route.merchant, ...route.previous },
      body,
      signature,
      now,
    );
  }
}

interface HostedRequest {
  merchant: string;
  occurrence: string;
  providerKey: string;
  minor: number;
  currency: 'CAD';
}
interface FakeSession extends HostedRequest {
  session: string;
  payment: string;
  bearer: string;
  expires: number;
}

/** The fake provider's acceptance ledger survives worker restarts. Publish a
 * complete immutable record by linking a private temporary file into place. */
async function once<T>(directory: string, id: string, value: T): Promise<T> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, id);
  const temp = join(directory, randomUUID() + '.tmp');
  await writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
  try {
    await link(temp, path);
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } finally {
    await unlink(temp);
  }
}

// The verifier's directory is distinct from the acceptance ledger opened by
// the dispatch worker and staff host. Only the fake signing process opens it.
export async function fakeHostedVerificationRoute(
  directory: string,
  merchant: string,
  version: string,
  now: () => number = Date.now,
): Promise<CardRoute> {
  token.parse(merchant);
  if (!/^synthetic-[1-9][0-9]{0,7}$/u.test(version))
    throw new Error('card.fakeKeyVersion');
  const storedKey = z.object({
    hex: z.string().regex(/^[a-f0-9]{64}$/u),
    activated: z.number().int().nonnegative(),
  });
  const saved = storedKey.parse(
    await once(directory, merchant + '.' + version, {
      hex: randomBytes(32).toString('hex'),
      activated: now(),
    }),
  );
  const route = {
    merchant,
    keyVersion: version,
    verificationKey: Buffer.from(saved.hex, 'hex'),
  };
  const generation = Number(version.slice('synthetic-'.length));
  const until = saved.activated + 24 * 3600_000;
  if (generation === 1 || now() >= until) return route;
  const keyVersion = 'synthetic-' + String(generation - 1);
  try {
    const prior = storedKey.parse(
      JSON.parse(
        await readFile(join(directory, merchant + '.' + keyVersion), 'utf8'),
      ),
    );
    return {
      ...route,
      previous: {
        keyVersion,
        verificationKey: Buffer.from(prior.hex, 'hex'),
        until,
      },
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return route;
  }
}

export class FakeHostedCardProvider {
  constructor(
    private readonly directory: string,
    private readonly now: () => number,
  ) {}

  async create(request: HostedRequest) {
    token.parse(request.providerKey);
    token.parse(request.merchant);
    token.parse(request.occurrence);
    if (
      !Number.isSafeInteger(request.minor) ||
      request.minor <= 0 ||
      request.minor > 99_999_999 ||
      request.currency !== 'CAD'
    )
      throw new Error('card.invalidAmount');
    const accepted = await once<FakeSession>(
      this.directory,
      request.merchant + '.' + request.providerKey,
      {
        ...request,
        session: randomUUID(),
        payment: randomUUID(),
        expires: this.now() + 23 * 3600_000,
        bearer: randomBytes(32).toString('hex'),
      },
    );
    if (
      accepted.occurrence !== request.occurrence ||
      accepted.minor !== request.minor ||
      accepted.currency !== request.currency
    )
      throw new Error('card.providerKeyConflict');
    await once(this.directory, accepted.session, accepted);
    await once(this.directory, accepted.bearer, accepted);
    return { session: accepted.session, payment: accepted.payment };
  }

  async lookup(request: HostedRequest) {
    const key =
      token.parse(request.merchant) + '.' + token.parse(request.providerKey);
    try {
      const accepted = await this.read(key);
      if (
        accepted.occurrence !== request.occurrence ||
        accepted.minor !== request.minor ||
        accepted.currency !== request.currency
      )
        throw new Error('card.providerKeyConflict');
      // Restore either secondary index after a process stopped during create.
      await once(this.directory, accepted.session, accepted);
      await once(this.directory, accepted.bearer, accepted);
      return { session: accepted.session, payment: accepted.payment };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async reveal(merchant: string, session: string) {
    const accepted = await this.read(token.parse(session));
    if (accepted.merchant !== merchant) throw new Error('card.wrongMerchant');
    return '/fake-checkout/' + accepted.bearer;
  }

  async quote(bearer: string) {
    const accepted = await this.checkout(bearer);
    return { minor: accepted.minor, currency: accepted.currency };
  }

  private async checkout(bearer: string) {
    if (!/^[0-9a-f]{64}$/u.test(bearer))
      throw new Error('card.unknownCheckout');
    return this.read(bearer);
  }

  async pay(bearer: string) {
    const accepted = await this.checkout(bearer);
    if (this.now() >= accepted.expires) throw new Error('card.checkoutExpired');
    const capturedAt = await once(
      this.directory,
      accepted.session + '.capture',
      new Date(this.now()).toISOString(),
    );
    return {
      kind: 'payment.captured',
      mode: 'fake',
      merchant: accepted.merchant,
      session: accepted.session,
      payment: accepted.payment,
      occurrence: accepted.occurrence,
      minor: accepted.minor,
      currency: accepted.currency,
      capturedAt,
      eventId: randomUUID(),
    } satisfies CardCapture;
  }

  sign(event: CardCapture, route: CardRoute) {
    if (event.merchant !== route.merchant)
      throw new Error('card.wrongMerchant');
    const body = Buffer.from(JSON.stringify(event));
    const stamp = String(Math.floor(this.now() / 1000));
    return {
      body,
      signature:
        stamp +
        '.' +
        createHmac('sha256', route.verificationKey)
          .update(stamp + '.')
          .update(body)
          .digest('hex'),
    };
  }

  private async read(id: string): Promise<FakeSession> {
    return JSON.parse(
      await readFile(join(this.directory, id), 'utf8'),
    ) as FakeSession;
  }
}

export function hostedCardProvider(
  mode: string,
  directory: string,
  now: () => number,
) {
  if (mode !== 'fake') throw new Error('card.providerUnavailable');
  return new FakeHostedCardProvider(directory, now);
}
