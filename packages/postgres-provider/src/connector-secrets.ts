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
 * A value thrown inside `use` is walked whole (message, stack, cause, errors,
 * own properties, thrown non-Errors) for the plaintext and its base64,
 * base64url, percent- and form-encoded forms; one that carries any of them, or
 * that cannot be walked, leaves as a fresh code-free error with only its name
 * and a redacted message.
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
import { types } from 'node:util';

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

/** MAIL-1: keys that just arrived, readable only while `fn` runs, as a stored one
 * is inside `SecretResolver.use`; what `fn` throws carries none of them. */
export async function endingSecrets(
  plain: Readonly<Record<string, string>>,
  fn: (values: Readonly<Record<string, SecretValue>>) => Promise<void> | void,
): Promise<void> {
  const values = Object.fromEntries(
    Object.entries(plain).map(([name, value]) => [
      name,
      new SecretValue(value),
    ]),
  );
  try {
    await fn(values);
  } catch (error) {
    throw Object.values(plain).reduce<unknown>(redact, error);
  } finally {
    Object.values(values).forEach(endSecretScope);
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
  /** The highest unretired version of a slot, or null (`secret_slot_read`). */
  read(ref: SecretSlotRef): Promise<SealedSecret | null>;
  /**
   * The highest version ever written to the slot, retired or not (0 if none).
   * The next version is this + 1: a retired top version never comes back.
   */
  latestVersion(ref: SecretSlotRef): Promise<number>;
  /** Insert the next version; refuses any version but latestVersion + 1. */
  write(ref: SecretSlotRef, sealed: SealedSecret): Promise<void>;
}

interface MemorySlot {
  readonly rows: Map<number, SealedSecret>;
  readonly retired: Set<number>;
  latest: number;
}

/** In-process store for fakes and tests; same contract as INT-1a's table. */
export class MemorySecretSlotStore implements SecretSlotStore {
  readonly #slots = new Map<string, MemorySlot>();
  #slot(ref: SecretSlotRef): MemorySlot {
    const key = [
      ref.tenantId,
      ref.environmentId,
      ref.companyId,
      ref.connectionId,
      ref.slot,
    ].join('\0');
    let slot = this.#slots.get(key);
    if (!slot) {
      slot = { rows: new Map(), retired: new Set(), latest: 0 };
      this.#slots.set(key, slot);
    }
    return slot;
  }
  read(ref: SecretSlotRef): Promise<SealedSecret | null> {
    const slot = this.#slot(ref);
    const live = [...slot.rows.keys()].filter((v) => !slot.retired.has(v));
    return Promise.resolve(
      live.length === 0 ? null : slot.rows.get(Math.max(...live))!,
    );
  }
  latestVersion(ref: SecretSlotRef): Promise<number> {
    return Promise.resolve(this.#slot(ref).latest);
  }
  write(ref: SecretSlotRef, sealed: SealedSecret): Promise<void> {
    const slot = this.#slot(ref);
    if (sealed.version !== slot.latest + 1)
      return Promise.reject(
        new ConnectorSecretError('connector.secretVersionConflict'),
      );
    slot.rows.set(sealed.version, sealed);
    slot.latest = sealed.version;
    return Promise.resolve();
  }
  /** Retire one version (a revoked token): `read` no longer returns it. */
  retire(ref: SecretSlotRef, version: number): void {
    this.#slot(ref).retired.add(version);
  }
  /** Test seam: place a raw row (e.g. one copied from another slot). */
  put(ref: SecretSlotRef, sealed: SealedSecret): void {
    const slot = this.#slot(ref);
    slot.rows.clear();
    slot.retired.clear();
    slot.rows.set(sealed.version, sealed);
    slot.latest = Math.max(slot.latest, sealed.version);
  }
}

export type SecretPurpose =
  'provider-request' | 'oauth-refresh' | 'oauth-code' | 'webhook-signing';

/** What a use leaves behind for audit: never the value. */
export interface SecretUseEvent {
  readonly ref: SecretSlotRef;
  readonly purpose: SecretPurpose;
  readonly outcome: 'resolved' | ConnectorSecretErrorCode;
}

/** The forms a secret takes on the wire: plain, URL, form, JSON, base64(url). */
function secretForms(plaintext: string): {
  readonly exact: readonly string[];
  readonly encoded: readonly string[];
} {
  const bytes = Buffer.from(plaintext, 'utf8');
  const encoded = new Set<string>([
    encodeURIComponent(plaintext),
    new URLSearchParams({ v: plaintext }).toString().slice(2),
    JSON.stringify(plaintext).slice(1, -1),
  ]);
  // Inside a longer encoded text (`Basic base64(user:secret)`) the secret
  // starts at any byte offset: one of three alignments puts a whole 3-byte
  // group boundary at its start. Only whole groups are taken, so the fragment
  // does not depend on the bytes around it.
  for (let skip = 0; skip < 3; skip += 1) {
    const whole = Math.floor((bytes.length - skip) / 3) * 3;
    if (whole < 3) continue;
    const group = bytes.subarray(skip, skip + whole);
    encoded.add(group.toString('base64'));
    encoded.add(group.toString('base64url'));
  }
  encoded.delete(plaintext);
  encoded.delete('');
  return { exact: [plaintext], encoded: [...encoded] };
}

const STANDARD_TO_STRING = new Set<unknown>([
  Object.prototype.toString,
  Error.prototype.toString,
  Array.prototype.toString,
  Function.prototype.toString,
]);
const INSPECT = Symbol.for('nodejs.util.inspect.custom');

/** A toJSON, custom inspect or own toString could print what the walk never saw. */
function customSerializer(value: object): boolean {
  const probe = value as {
    toJSON?: unknown;
    toString?: unknown;
    [INSPECT]?: unknown;
  };
  return (
    probe.toJSON !== undefined ||
    probe[INSPECT] !== undefined ||
    (probe.toString !== undefined && !STANDARD_TO_STRING.has(probe.toString))
  );
}

const WALK_DEPTH = 8;
const WALK_NODES = 256;

/**
 * A value the walk cannot see into: what it would print is decided later, by
 * code the walk never runs (a Promise's settled value, an iterator's or a
 * generator's remaining items, a weak reference's target).
 */
function opaque(value: object): boolean {
  return (
    types.isPromise(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isGeneratorObject(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    value instanceof WeakRef ||
    Object.prototype.toString.call(value) === '[object Array Iterator]' ||
    Object.prototype.toString.call(value) === '[object String Iterator]' ||
    Object.prototype.toString.call(value) === '[object RegExp String Iterator]'
  );
}

/** Prototypes whose accessors are the platform's own, not caller code. */
const PLATFORM_PROTOTYPES = new Set<unknown>([
  Object.prototype,
  Function.prototype,
  Array.prototype,
  Map.prototype,
  Set.prototype,
  Error.prototype,
  AggregateError.prototype,
  EvalError.prototype,
  RangeError.prototype,
  ReferenceError.prototype,
  SyntaxError.prototype,
  TypeError.prototype,
  URIError.prototype,
]);

/**
 * An accessor on the value's own prototype chain (a class getter returning a
 * `#private` field): reading it runs caller code, and inspect with getters,
 * a logger or `err.headers` prints what it returns.
 */
function prototypeAccessor(value: object): boolean {
  for (
    let prototype: unknown = Object.getPrototypeOf(value);
    prototype !== null && !PLATFORM_PROTOTYPES.has(prototype);
    prototype = Object.getPrototypeOf(prototype)
  )
    for (const key of Reflect.ownKeys(prototype as object)) {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
      if (descriptor && (descriptor.get || descriptor.set)) return true;
    }
  return false;
}

/**
 * Walk everything a thrown value carries. Returns 'leak' when the plaintext or
 * an encoded form appears anywhere, or when the walk cannot vouch for the value
 * (its bounds are hit, a getter — own or on the prototype chain — or a proxy
 * would run caller code, a custom serializer could print something the walk
 * did not see, a Promise, an iterator or a weak reference hides its contents).
 */
function inspectThrown(
  thrown: unknown,
  forms: ReturnType<typeof secretForms>,
): 'clean' | 'leak' {
  const all = [...forms.exact, ...forms.encoded];
  const lowerEncoded = forms.encoded.map((form) => form.toLowerCase());
  const carries = (text: string) =>
    all.some((form) => text.includes(form)) ||
    lowerEncoded.some((form) => text.toLowerCase().includes(form));
  const seen = new Set<object>();
  let nodes = 0;
  const walk = (value: unknown, depth: number): boolean => {
    if (typeof value === 'string') return carries(value);
    if (typeof value === 'symbol') return carries(value.description ?? '');
    if (
      value === null ||
      (typeof value !== 'object' && typeof value !== 'function')
    )
      return false;
    if (value instanceof SecretValue) return false;
    if (seen.has(value)) return false;
    seen.add(value);
    nodes += 1;
    if (depth > WALK_DEPTH || nodes > WALK_NODES || types.isProxy(value))
      return true;
    // Never walked into: replaced whole by a fresh error (see `redact`).
    if (opaque(value) || prototypeAccessor(value)) return true;
    if (ArrayBuffer.isView(value))
      return carries(
        Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString(
          'utf8',
        ),
      );
    if (value instanceof Map)
      for (const [key, item] of value)
        if (walk(key, depth + 1) || walk(item, depth + 1)) return true;
    if (value instanceof Set)
      for (const item of value) if (walk(item, depth + 1)) return true;
    if (value instanceof Error) {
      // message, stack and name may live on the prototype chain as getters
      // (a subclass); reading them is what every logger does.
      for (const text of [value.name, value.message, value.stack])
        if (walk(text, depth + 1)) return true;
    }
    if (customSerializer(value)) return true;
    for (const key of Reflect.ownKeys(value)) {
      if (walk(key, depth + 1)) return true;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) continue;
      // V8 keeps an error's `stack` as an own accessor; it was read above.
      if (key === 'stack' && value instanceof Error) continue;
      if ('get' in descriptor || 'set' in descriptor) {
        if (descriptor.get || descriptor.set) return true;
        continue;
      }
      if (walk(descriptor.value, depth + 1)) return true;
    }
    return false;
  };
  try {
    return walk(thrown, 0) ? 'leak' : 'clean';
  } catch {
    return 'leak';
  }
}

function redact(error: unknown, plaintext: string): unknown {
  if (plaintext === '') return error;
  const forms = secretForms(plaintext);
  if (inspectThrown(error, forms) === 'clean') return error;
  // A fresh error: the name, and the message with the plaintext replaced; a
  // message carrying an encoded form is replaced whole. No cause, no
  // properties, no stack frames that could quote the value.
  let name = 'Error';
  let message = '';
  try {
    if (error instanceof Error) {
      name = typeof error.name === 'string' ? error.name : 'Error';
      message = typeof error.message === 'string' ? error.message : '';
    } else if (typeof error === 'string') message = error;
  } catch {
    message = '';
  }
  const scrub = (text: string) => {
    const plain = text.split(plaintext).join(REDACTED);
    return inspectThrown(plain, forms) === 'clean' ? plain : REDACTED;
  };
  name = scrub(name) === name ? name : 'Error';
  const clean = new Error(scrub(message));
  clean.name = name;
  clean.stack = `${clean.name}: ${clean.message}`;
  return clean;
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
    const version = (await this.#store.latestVersion(ref)) + 1;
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
