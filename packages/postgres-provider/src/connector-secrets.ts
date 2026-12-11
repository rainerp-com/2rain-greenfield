/**
 * INT-1b: connection secrets (design note INTEGRATIONS §3.2, owner decision D1).
 *
 * A secret slot is stored envelope-encrypted: a fresh data key seals the value
 * with AES-256-GCM, and the key-encryption key (KEK) from an owner-readable file
 * seals the data key. Both seals bind the same associated data — tenant,
 * environment, company, connection, slot and version — so a row moved to
 * another connection, slot or version does not open.
 *
 * Plaintext exists only inside `SecretResolver.use(slot, purpose, fn)`, as a
 * `SecretValue` that prints `[secret]` through every serialization path
 * (string, template, JSON, inspect) and refuses `reveal()` once `fn` returns.
 * An error thrown inside `use` that carries the plaintext leaves it redacted.
 *
 * A missing or refused KEK file never stops boot (design read amendment 6): the
 * keyring reports `not-configured`, and `use` refuses with a code.
 *
 * The rows live in INT-1a's `north_star_secrets.connection_secret_slots`; this
 * module reaches them only through `SecretSlotStore` (the seam the design
 * names: `secret_slot_read`, readable by the connector worker role only).
 */
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { open, realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';

export const SECRET_KEK_FILE_VARIABLE = 'NORTH_STAR_SECRET_KEK_FILE';

export type ConnectorSecretErrorCode =
  | 'connector.secretsNotConfigured'
  | 'connector.secretMissing'
  | 'connector.secretUnreadable'
  | 'connector.secretScopeEnded'
  | 'connector.secretVersionConflict';

/** Errors carry a code only: never a value, a key, or a file line. */
export class ConnectorSecretError extends Error {
  override name = 'ConnectorSecretError';
  constructor(readonly code: ConnectorSecretErrorCode) {
    super(code);
  }
}

const REDACTED = '[secret]';
let endSecretScope: (value: SecretValue) => void = () => undefined;

/** A resolved secret. Printing it, by any path, shows `[secret]`. */
export class SecretValue {
  #value: string | null;
  static {
    endSecretScope = (value) => {
      value.#value = null;
    };
  }
  constructor(value: string) {
    this.#value = value;
  }
  /** The plaintext, only while the `use` call that produced it is running. */
  reveal(): string {
    if (this.#value === null)
      throw new ConnectorSecretError('connector.secretScopeEnded');
    return this.#value;
  }
  toString(): string {
    return REDACTED;
  }
  toJSON(): string {
    return REDACTED;
  }
  [Symbol.toPrimitive](): string {
    return REDACTED;
  }
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return REDACTED;
  }
}

// ---------------------------------------------------------------------------
// Keyring: the KEK file. Lines `kek-id=<base64 of 32 bytes>`; the last line is
// the active key for sealing, every line opens. Same file checks as the
// connector key file (absolute, outside the checkout, regular, owner-only,
// owned by this user, at most 64 KiB).
// ---------------------------------------------------------------------------

export interface SecretKeyring {
  readonly activeKekId: string;
  key(kekId: string): Buffer | undefined;
}

export type SecretKeyringStatus =
  | { readonly status: 'ready'; readonly keyring: SecretKeyring }
  | {
      readonly status: 'not-configured';
      readonly reason: 'unset' | 'refused';
    };

const KEK_ID = /^[a-z0-9][a-z0-9-]{0,31}$/u;

export function keyringFromText(text: string): SecretKeyring | null {
  const keys = new Map<string, Buffer>();
  let active: string | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/u, '').trim();
    if (line === '' || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at < 1) return null;
    const id = line.slice(0, at);
    const encoded = line.slice(at + 1);
    if (
      !KEK_ID.test(id) ||
      keys.has(id) ||
      !/^[A-Za-z0-9+/]+=*$/u.test(encoded)
    )
      return null;
    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32) return null;
    keys.set(id, key);
    active = id;
  }
  if (active === null || keys.size > 16) return null;
  const activeKekId = active;
  return Object.freeze({
    activeKekId,
    key: (kekId: string) => keys.get(kekId),
  });
}

/** Never throws and never reports file contents: boot goes on without it. */
export async function loadSecretKeyring(
  environment: Readonly<Record<string, string | undefined>> = process.env,
  checkout: string = process.cwd(),
): Promise<SecretKeyringStatus> {
  const file = environment[SECRET_KEK_FILE_VARIABLE];
  if (!file) return { status: 'not-configured', reason: 'unset' };
  const refused = { status: 'not-configured', reason: 'refused' } as const;
  if (!isAbsolute(file)) return refused;
  try {
    const location = await realpath(file);
    const fromCheckout = relative(checkout, location);
    if (fromCheckout !== '..' && !fromCheckout.startsWith('..' + sep))
      return refused;
    const handle = await open(location, 'r');
    try {
      const stat = await handle.stat();
      if (
        !stat.isFile() ||
        stat.mode & 0o077 ||
        stat.size > 65536 ||
        stat.uid !== process.getuid?.()
      )
        return refused;
      const keyring = keyringFromText(await handle.readFile('utf8'));
      return keyring ? { status: 'ready', keyring } : refused;
    } finally {
      await handle.close();
    }
  } catch {
    return refused;
  }
}

// ---------------------------------------------------------------------------
// Sealing. ciphertext = 0x01 ‖ wrapNonce(12) ‖ wrappedKey(32) ‖ wrapTag(16)
//                      ‖ data ciphertext ‖ dataTag(16); `nonce` is the data nonce.
// ---------------------------------------------------------------------------

/** One slot of one connection (INT-1a's key columns). */
export interface SecretSlotRef {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly companyId: string;
  readonly connectionId: string;
  readonly slot: string;
}

/** One stored version: the columns of `connection_secret_slots`. */
export interface SealedSecret {
  readonly version: number;
  readonly kekId: string;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
  readonly aad: Uint8Array;
}

const FORMAT = 0x01;

/**
 * tenant|env|company|connection|slot|version, byte-for-byte INT-1a's generated
 * `connection_secret_slots.aad` text (ids are uuids, a slot matches
 * `^[a-z][a-z0-9_]{0,47}$`, so `|` cannot occur inside a part).
 */
export function secretAad(ref: SecretSlotRef, version: number): Buffer {
  return Buffer.from(
    [
      ref.tenantId,
      ref.environmentId,
      ref.companyId,
      ref.connectionId,
      ref.slot,
      String(version),
    ].join('|'),
    'utf8',
  );
}

function gcmSeal(key: Buffer, nonce: Buffer, aad: Buffer, plain: Buffer) {
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(aad);
  return Buffer.concat([
    cipher.update(plain),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

function gcmOpen(key: Buffer, nonce: Buffer, aad: Buffer, sealed: Buffer) {
  if (sealed.length < 16) throw new Error('short');
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(aad);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  return Buffer.concat([
    decipher.update(sealed.subarray(0, sealed.length - 16)),
    decipher.final(),
  ]);
}

export function sealSecret(
  keyring: SecretKeyring,
  ref: SecretSlotRef,
  version: number,
  plaintext: string,
): SealedSecret {
  const kek = keyring.key(keyring.activeKekId)!;
  const aad = secretAad(ref, version);
  const dataKey = randomBytes(32);
  const wrapNonce = randomBytes(12);
  const nonce = randomBytes(12);
  const ciphertext = Buffer.concat([
    Buffer.from([FORMAT]),
    wrapNonce,
    gcmSeal(kek, wrapNonce, aad, dataKey),
    gcmSeal(dataKey, nonce, aad, Buffer.from(plaintext, 'utf8')),
  ]);
  dataKey.fill(0);
  return Object.freeze({
    version,
    kekId: keyring.activeKekId,
    nonce,
    ciphertext,
    aad,
  });
}

function openSealed(
  keyring: SecretKeyring,
  ref: SecretSlotRef,
  sealed: SealedSecret,
): string {
  const unreadable = new ConnectorSecretError('connector.secretUnreadable');
  const aad = secretAad(ref, sealed.version);
  const stored = Buffer.from(sealed.aad);
  if (aad.length !== stored.length || !timingSafeEqual(aad, stored))
    throw unreadable;
  const kek = keyring.key(sealed.kekId);
  const body = Buffer.from(sealed.ciphertext);
  if (!kek || body.length < 1 + 12 + 48 + 16 || body[0] !== FORMAT)
    throw unreadable;
  try {
    const dataKey = gcmOpen(
      kek,
      body.subarray(1, 13),
      aad,
      body.subarray(13, 61),
    );
    try {
      return gcmOpen(
        dataKey,
        Buffer.from(sealed.nonce),
        aad,
        body.subarray(61),
      ).toString('utf8');
    } finally {
      dataKey.fill(0);
    }
  } catch {
    throw unreadable;
  }
}

// ---------------------------------------------------------------------------
// The store seam (INT-1a) and the resolver.
// ---------------------------------------------------------------------------

export interface SecretSlotStore {
  /** The current, unretired version of a slot, or null (`secret_slot_read`). */
  read(ref: SecretSlotRef): Promise<SealedSecret | null>;
  /** Insert the next version; refuses any version but current + 1. */
  write(ref: SecretSlotRef, sealed: SealedSecret): Promise<void>;
}

/** In-process store for fakes and tests; same contract as INT-1a's table. */
export class MemorySecretSlotStore implements SecretSlotStore {
  readonly #rows = new Map<string, SealedSecret>();
  #key(ref: SecretSlotRef): string {
    return [
      ref.tenantId,
      ref.environmentId,
      ref.companyId,
      ref.connectionId,
      ref.slot,
    ].join('\0');
  }
  read(ref: SecretSlotRef): Promise<SealedSecret | null> {
    return Promise.resolve(this.#rows.get(this.#key(ref)) ?? null);
  }
  write(ref: SecretSlotRef, sealed: SealedSecret): Promise<void> {
    const current = this.#rows.get(this.#key(ref))?.version ?? 0;
    if (sealed.version !== current + 1)
      return Promise.reject(
        new ConnectorSecretError('connector.secretVersionConflict'),
      );
    this.#rows.set(this.#key(ref), sealed);
    return Promise.resolve();
  }
  /** Test seam: place a raw row (e.g. one copied from another slot). */
  put(ref: SecretSlotRef, sealed: SealedSecret): void {
    this.#rows.set(this.#key(ref), sealed);
  }
}

export type SecretPurpose =
  'provider-request' | 'oauth-refresh' | 'webhook-signing';

/** What a use leaves behind for audit: never the value. */
export interface SecretUseEvent {
  readonly ref: SecretSlotRef;
  readonly purpose: SecretPurpose;
  readonly outcome: 'resolved' | ConnectorSecretErrorCode;
}

function redact(error: unknown, plaintext: string): unknown {
  if (plaintext === '') return error;
  const leaks = (text: unknown) =>
    typeof text === 'string' && text.includes(plaintext);
  if (error instanceof Error) {
    if (!leaks(error.message) && !leaks(error.stack)) return error;
    const clean = new Error(error.message.split(plaintext).join(REDACTED));
    clean.name = error.name;
    clean.stack = `${clean.name}: ${clean.message}`;
    return clean;
  }
  return leaks(error)
    ? new Error(String(error).split(plaintext).join(REDACTED))
    : error;
}

export class SecretResolver {
  readonly #keyring: SecretKeyringStatus;
  readonly #store: SecretSlotStore;
  readonly #observe: (event: SecretUseEvent) => void;

  constructor(
    keyring: SecretKeyringStatus,
    store: SecretSlotStore,
    observe: (event: SecretUseEvent) => void = () => undefined,
  ) {
    this.#keyring = keyring;
    this.#store = store;
    this.#observe = observe;
  }

  /** `ready`, or `not-configured` — what a connection screen reports. */
  get status(): 'ready' | 'not-configured' {
    return this.#keyring.status;
  }

  /** Seal and store the next version of a slot (connect, refresh, rotate). */
  async store(ref: SecretSlotRef, plaintext: string): Promise<number> {
    if (this.#keyring.status !== 'ready')
      throw new ConnectorSecretError('connector.secretsNotConfigured');
    const version = ((await this.#store.read(ref))?.version ?? 0) + 1;
    await this.#store.write(
      ref,
      sealSecret(this.#keyring.keyring, ref, version, plaintext),
    );
    return version;
  }

  async use<T>(
    ref: SecretSlotRef,
    purpose: SecretPurpose,
    fn: (secret: SecretValue) => Promise<T> | T,
  ): Promise<T> {
    let plaintext: string;
    try {
      if (this.#keyring.status !== 'ready')
        throw new ConnectorSecretError('connector.secretsNotConfigured');
      const sealed = await this.#store.read(ref);
      if (!sealed) throw new ConnectorSecretError('connector.secretMissing');
      plaintext = openSealed(this.#keyring.keyring, ref, sealed);
    } catch (error) {
      const code =
        error instanceof ConnectorSecretError
          ? error.code
          : 'connector.secretUnreadable';
      this.#observe({ ref, purpose, outcome: code });
      throw new ConnectorSecretError(code);
    }
    this.#observe({ ref, purpose, outcome: 'resolved' });
    const value = new SecretValue(plaintext);
    try {
      return await fn(value);
    } catch (error) {
      throw redact(error, plaintext);
    } finally {
      endSecretScope(value);
    }
  }
}

// ---------------------------------------------------------------------------
// Credential shape: a value that must never sit in a fixture, an item, or a
// model request. Value shape only; column-name stripping is INT-3's.
// ---------------------------------------------------------------------------

function luhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export function looksLikeCredential(value: string): boolean {
  const text = value.trim();
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/u.test(text))
    return true;
  if (/^(?:Bearer|Basic)\s+\S+/iu.test(text)) return true;
  const digits = text.replace(/[ -]/gu, '');
  if (/^\d{13,19}$/u.test(digits) && luhn(digits)) return true;
  return (
    /^[A-Za-z0-9+/=_-]{24,}$/u.test(text) &&
    /[0-9]/u.test(text) &&
    /[A-Za-z]/u.test(text)
  );
}
