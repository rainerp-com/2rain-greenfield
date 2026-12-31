/**
 * PAY-ONLINE-1: the half that hears a service. The bytes are measured, then their
 * signature is compared, and only then is anything of them read. The key belongs to the
 * address, and so does the company; what a message says of itself is never asked.
 *
 * It says one of three things, and none of them tells whether an address exists, what a
 * message was about or what became of it. NOTHING STARTS IT and there is no address.
 */
import type { Pool } from 'pg';

import {
  type SecretKeyring,
  SecretResolver,
  type SecretSlotRef,
} from './connector-secrets.js';
import {
  MESSAGE_BYTES,
  messageIsSigned,
  PaymentServiceError,
  type PaymentServiceDeclaration,
  readMessage,
} from './payment-service.js';
import { type PaymentServices, SIGNING_SLOT } from './payment-worker.js';

export type Heard = 'kept' | 'later' | 'refused';
/** So many false messages a minute are written down for one address; `pay_message_refused`
 * holds the same number, for every listener together. */
export const FALSE_ONES_COUNTED = 60;
const ADDRESS =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

interface Key {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connector_id: string;
  readonly version: number;
  readonly kek_id: string;
  readonly nonce: Buffer;
  readonly ciphertext: Buffer;
  readonly aad: string;
  readonly places: Readonly<Record<string, number>>;
}

export function paymentListener(options: {
  readonly pool: Pool;
  readonly services: PaymentServices;
  /** The sealing keys of signing keys, and of nothing else. */
  readonly keyring: SecretKeyring;
  readonly now?: () => number;
  /** Given what is still being counted after the answer; who closes the pool waits for it. */
  readonly after?: (work: Promise<void>) => void;
}) {
  const {
    pool,
    services,
    keyring,
    now = Date.now,
    after = () => undefined,
  } = options;
  /** The same work for an address that is not there. */
  const nobody: PaymentServiceDeclaration | undefined = [
    ...services.values(),
  ][0];
  /** False ones of this minute, by address; only addresses that exist stand here. */
  let minute = 0;
  const falseOnes = new Map<string, number>();
  const counts = (address: string): boolean => {
    const at = Math.floor(now() / 60_000);
    if (at !== minute) {
      minute = at;
      falseOnes.clear();
    }
    const many = (falseOnes.get(address) ?? 0) + 1;
    falseOnes.set(address, many);
    return many <= FALSE_ONES_COUNTED;
  };
  return async (
    address: string,
    headers: Readonly<Record<string, string | undefined>>,
    body: Uint8Array,
  ): Promise<Heard> => {
    if (
      !ADDRESS.test(address) ||
      body.length === 0 ||
      body.length > MESSAGE_BYTES
    )
      return 'refused';
    const key = (
      await pool.query<Key>('SELECT * FROM platform.pay_listen_key($1)', [
        address,
      ])
    ).rows[0];
    const service = key && services.get(key.connector_id);
    if (!key || !service) {
      if (nobody) messageIsSigned(nobody, 'nobody', headers, body, now());
      return 'refused';
    }
    const slot: SecretSlotRef = {
      tenantId: key.tenant_id,
      environmentId: key.environment_id,
      companyId: key.company_id,
      connectionId: address,
      slot: SIGNING_SLOT,
    };
    /** The answer is out before anything is written, as for an address that is not there. */
    const falsely = (): Heard => {
      // Enough of them: the database is not asked again, and a signed one need not wait for it.
      if (!counts(address)) return 'refused';
      after(
        pool.query('SELECT platform.pay_message_refused($1)', [address]).then(
          () => undefined,
          () => undefined,
        ),
      );
      return 'refused';
    };
    const signed = await new SecretResolver(
      { status: 'ready', keyring },
      {
        read: () =>
          Promise.resolve({
            version: key.version,
            kekId: key.kek_id,
            nonce: key.nonce,
            ciphertext: key.ciphertext,
            aad: Buffer.from(key.aad, 'utf8'),
          }),
        latestVersion: () => Promise.resolve(key.version),
        write: () => Promise.reject(new Error('pay.unavailable')),
      },
    )
      .use(slot, 'webhook-signing', (value) =>
        Promise.resolve(
          messageIsSigned(service, value.reveal(), headers, body, now()),
        ),
      )
      .catch(() => {
        // A key that cannot be opened: from outside it is an address that is not there.
        messageIsSigned(service, 'nobody', headers, body, now());
        return false;
      });
    if (!signed) return falsely();
    let message;
    try {
      message = readMessage(service, body, (currency) =>
        Object.hasOwn(key.places, currency) ? key.places[currency]! : null,
      );
    } catch (error) {
      if (error instanceof PaymentServiceError) return falsely();
      throw error;
    }
    const { rows } = await pool.query<{ told: 'kept' | 'later' }>(
      'SELECT platform.pay_message_put($1,$2,$3,$4,$5) AS told',
      [
        address,
        message.number,
        message.digest,
        `v${String(key.version)}`,
        JSON.stringify(message.kept),
      ],
    );
    return rows[0]!.told;
  };
}
