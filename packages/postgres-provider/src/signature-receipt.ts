// Signature receipts: digests, the receipt bytes, seals, the key chain and the
// offline verifier. Pure: no DB, no network, no host clock. The same code runs
// in the API, in the sealer and in scripts/verify-signature-receipt.mjs.
import {
  createHash,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';

export const RECEIPT_SCHEMA = 'northstar.signature-receipt/v1';
export const KEY_SET_SCHEMA = 'northstar.receipt-keys/v1';
export const SEAL_FRAME = 'northstar.signature-seal/v1\n';
export const ROTATION_FRAME = 'northstar.receipt-key-rotation/v1\n';
export const INTENT_FRAME = 'northstar.sign-intent/v1\n';
export const VALID = 'valid';
export const VALID_UNCHECKED_REVOCATION =
  'valid — revocation not checked (no current key set supplied)';
// Note 10a: a key set with no pinned root trusts its own predecessor-less
// rows, so the verdict says so.
export const VALID_UNPINNED =
  'valid against the supplied key set (root not pinned)';

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const HEX = /^[0-9a-f]{64}$/u;
const B64URL = /^[A-Za-z0-9_-]*$/u;

export const sha256Hex = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');
const utf8 = (text: string) => Buffer.from(text, 'utf8');
export const isTime = (value: unknown): value is string =>
  typeof value === 'string' && TIME.test(value);

export interface ConsentFields {
  consentId: string;
  revision: number;
  locale: string;
  title: string;
  text: string;
}
export const consentDigest = (c: ConsentFields) =>
  sha256Hex(
    utf8(
      canonicalize({
        consentId: c.consentId,
        revision: c.revision,
        locale: c.locale,
        title: c.title,
        text: c.text,
      }),
    ),
  );

export function captureDigest(typedName: string): string {
  if (typedName.normalize('NFC') !== typedName)
    throw new Error('The typed name is not NFC.');
  return sha256Hex(utf8(typedName));
}

export interface IntentFields {
  captureDigest: string;
  consentDigest: string;
  grantId: string;
  nonce: string;
  obligationId: string;
  outcome: 'sign';
  pdfSha256: string;
  pointerRevision: number;
  position: number;
  versionId: string;
}
export const intentText = (i: IntentFields) =>
  canonicalize({
    captureDigest: i.captureDigest,
    consentDigest: i.consentDigest,
    grantId: i.grantId,
    nonce: i.nonce,
    obligationId: i.obligationId,
    outcome: i.outcome,
    pdfSha256: i.pdfSha256,
    pointerRevision: i.pointerRevision,
    position: i.position,
    versionId: i.versionId,
  });
/** Raw 32-byte digest; the WebAuthn challenge is its base64url. */
export const challengeDigest = (intent: string) =>
  createHash('sha256')
    .update(utf8(INTENT_FRAME + intent))
    .digest();

export interface SignatureReceipt {
  schema: typeof RECEIPT_SCHEMA;
  receiptId: string;
  kind: 'signed' | 'declined' | 'voided';
  occurredAt: string;
  company: { id: string; legalName: string };
  record: {
    entityId: string;
    recordId: string;
    displayId: string;
    label: string;
  };
  slot: {
    fieldId: string;
    label: string;
    position: number;
    pointerRevision: number;
  };
  document: {
    versionId: string;
    sha256: string;
    byteLength: number;
    fileName: string;
    templateId: string;
    templateRevisionId: string;
    releaseRoot: string;
    servedAt: string;
  };
  consent: ConsentFields & { sha256: string };
  signer: {
    kind: 'contact' | 'staff';
    principalId: string;
    displayName: string;
    roleId: string | null;
    roleLabel: string | null;
    capacityLabel: string | null;
    onBehalfOf: string | null;
  };
  capture: { kind: 'typedName'; value: string; sha256: string } | null;
  authentication: {
    method: 'webauthn-passkey';
    userVerified: true;
    credentialId: string;
    credentialPublicKey: string;
    intent: string;
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
  } | null;
  issuedVia: { grantId: string; definitionId: string } | null;
  reason: string | null;
  voids: { receiptId: string; receiptSha256: string } | null;
}
const RECEIPT_KEYS = [
  'schema',
  'receiptId',
  'kind',
  'occurredAt',
  'company',
  'record',
  'slot',
  'document',
  'consent',
  'signer',
  'capture',
  'authentication',
  'issuedVia',
  'reason',
  'voids',
] as const;

/** The receipt bytes: UTF-8 canonical JSON. Every key is always present. */
export function buildReceipt(receipt: SignatureReceipt): Buffer {
  const value: Record<string, unknown> = {};
  for (const key of RECEIPT_KEYS) {
    if (receipt[key] === undefined) throw new Error(`Receipt ${key} missing.`);
    value[key] = receipt[key];
  }
  if (receipt.schema !== RECEIPT_SCHEMA) throw new Error('Receipt schema.');
  if (!isTime(receipt.occurredAt) || !isTime(receipt.document.servedAt))
    throw new Error('Receipt times must be µs UTC.');
  return utf8(canonicalize(value));
}

export interface Seal {
  kid: string;
  alg: 'Ed25519';
  sealedAt: string;
  sig: string;
}
export interface KeyEntry {
  kid: string;
  spki: string;
  activatedAt: string;
  retiredAt: string | null;
  revokedAt: string | null;
  predecessorKid: string | null;
  rotationStatement: string | null;
  revocationReason?: string | null;
}

export const sealInput = (
  kid: string,
  receiptSha256: string,
  sealedAt: string,
) => utf8(SEAL_FRAME + canonicalize({ kid, receiptSha256, sealedAt }));
export const rotationInput = (entry: {
  activatedAt: string;
  kid: string;
  predecessorKid: string;
  spki: string;
}) =>
  utf8(
    ROTATION_FRAME +
      canonicalize({
        activatedAt: entry.activatedAt,
        kid: entry.kid,
        predecessorKid: entry.predecessorKid,
        spki: entry.spki,
      }),
  );

export const spkiOf = (key: KeyObject) =>
  createPublicKey(key).export({ type: 'spki', format: 'der' });
export const kidOf = (spki: Uint8Array) => sha256Hex(spki);

export function sealReceipt(
  privateKey: KeyObject,
  kid: string,
  receiptBytes: Uint8Array,
  sealedAt: string,
): Seal {
  if (kidOf(spkiOf(privateKey)) !== kid) throw new Error('Seal key mismatch.');
  if (!isTime(sealedAt)) throw new Error('sealedAt must be µs UTC.');
  const input = sealInput(kid, sha256Hex(receiptBytes), sealedAt);
  return {
    kid,
    alg: 'Ed25519',
    sealedAt,
    sig: sign(null, input, privateKey).toString('base64url'),
  };
}

export function rotationStatement(
  predecessorKey: KeyObject,
  entry: {
    activatedAt: string;
    kid: string;
    predecessorKid: string;
    spki: string;
  },
): string {
  if (kidOf(spkiOf(predecessorKey)) !== entry.predecessorKid)
    throw new Error('Rotation key mismatch.');
  return sign(null, rotationInput(entry), predecessorKey).toString('base64url');
}

function publicKey(spki: string): KeyObject | undefined {
  try {
    if (!B64URL.test(spki)) return undefined;
    const key = createPublicKey({
      key: Buffer.from(spki, 'base64url'),
      format: 'der',
      type: 'spki',
    });
    return key.asymmetricKeyType === 'ed25519' ? key : undefined;
  } catch {
    return undefined;
  }
}
function ed25519Verify(spki: string, data: Buffer, sig: unknown): boolean {
  const key = publicKey(spki);
  if (!key || typeof sig !== 'string' || !B64URL.test(sig)) return false;
  const bytes = Buffer.from(sig, 'base64url');
  if (bytes.length !== 64) return false;
  try {
    return verify(null, data, key, bytes);
  } catch {
    return false;
  }
}

function wellFormed(entry: KeyEntry): boolean {
  return (
    typeof entry.kid === 'string' &&
    HEX.test(entry.kid) &&
    typeof entry.spki === 'string' &&
    publicKey(entry.spki) !== undefined &&
    kidOf(Buffer.from(entry.spki, 'base64url')) === entry.kid &&
    isTime(entry.activatedAt) &&
    (entry.retiredAt === null || isTime(entry.retiredAt)) &&
    (entry.revokedAt === null || isTime(entry.revokedAt))
  );
}
function statementValid(entry: KeyEntry, pred: KeyEntry): boolean {
  if (entry.predecessorKid !== pred.kid) return false;
  return ed25519Verify(
    pred.spki,
    rotationInput({
      activatedAt: entry.activatedAt,
      kid: entry.kid,
      predecessorKid: pred.kid,
      spki: entry.spki,
    }),
    entry.rotationStatement,
  );
}

interface Walk {
  /** kid -> the kids on its chain before it (root first). */
  chains: Map<string, string[]>;
  byKid: Map<string, KeyEntry>;
}
/**
 * Walk rotation statements from the given roots. Each step needs the
 * predecessor's signature over the successor. A key certifies at most one
 * successor: the earliest (activatedAt, kid) one counts, later ones never do.
 */
function walk(entries: readonly KeyEntry[], rootKids: readonly string[]): Walk {
  const byKid = new Map<string, KeyEntry>();
  const duplicate = new Set<string>();
  for (const entry of entries) {
    if (!wellFormed(entry)) continue;
    if (byKid.has(entry.kid)) duplicate.add(entry.kid);
    byKid.set(entry.kid, entry);
  }
  for (const kid of duplicate) byKid.delete(kid);
  const successor = new Map<string, KeyEntry>();
  for (const entry of [...byKid.values()].sort(
    (a, b) =>
      a.activatedAt.localeCompare(b.activatedAt) || a.kid.localeCompare(b.kid),
  )) {
    const pred =
      entry.predecessorKid === null
        ? undefined
        : byKid.get(entry.predecessorKid);
    if (!pred || successor.has(pred.kid) || !statementValid(entry, pred))
      continue;
    successor.set(pred.kid, entry);
  }
  const chains = new Map<string, string[]>();
  for (const kid of rootKids) if (byKid.has(kid)) chains.set(kid, []);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [predKid, entry] of successor) {
      const pred = byKid.get(predKid)!;
      // Forward only: a trusted key certifies its successor, never its predecessor.
      const next = chains.has(pred.kid) ? entry : undefined;
      if (!next || chains.has(next.kid)) continue;
      const from = next === entry ? pred.kid : entry.kid;
      chains.set(next.kid, [...chains.get(from)!, from]);
      grew = true;
    }
  }
  return { chains, byKid };
}

export interface TrustedKeys {
  keys: KeyEntry[];
  ignored: { kid: string; reason: string }[];
}
/**
 * The key rows that chain forward from a configured root, minus any whose
 * chain passes through a revoked kid. A revoked kid itself stays (so its
 * revocation is published). Every other row is ignored and should alarm.
 */
export function trustedKeys(
  rows: readonly KeyEntry[],
  rootKids: readonly string[],
): TrustedKeys {
  const { chains, byKid } = walk(rows, rootKids);
  const keys: KeyEntry[] = [];
  const ignored: { kid: string; reason: string }[] = [];
  for (const row of rows) {
    const chain = chains.get(row.kid);
    if (byKid.get(row.kid) !== row || chain === undefined) {
      ignored.push({ kid: row.kid, reason: 'does not chain from a root kid' });
    } else if (chain.some((kid) => byKid.get(kid)!.revokedAt !== null)) {
      ignored.push({
        kid: row.kid,
        reason: 'chain passes through a revoked kid',
      });
    } else keys.push(row);
  }
  return { keys, ignored };
}

export function publishedKeySet(trusted: TrustedKeys) {
  return {
    schema: KEY_SET_SCHEMA,
    keys: trusted.keys.map((k) => ({
      kid: k.kid,
      spki: k.spki,
      activatedAt: k.activatedAt,
      retiredAt: k.retiredAt,
      revokedAt: k.revokedAt,
      revocationReason: k.revocationReason ?? null,
      predecessorKid: k.predecessorKid,
      rotationStatement: k.rotationStatement,
    })),
  };
}

/**
 * Checks (2) and (6) for one seal. `entry` is the sealing kid's trusted row,
 * `chain` the trusted rows before it, `revocation` whether revokedAt is known.
 */
function sealFailure(
  receiptSha256: string,
  occurredAt: string,
  seal: Seal,
  entry: KeyEntry | undefined,
  chain: readonly KeyEntry[],
  revocation: boolean,
): string | undefined {
  if (!seal || typeof seal !== 'object') return 'a seal is malformed';
  if (seal.alg !== 'Ed25519' || !isTime(seal.sealedAt))
    return 'a seal is malformed';
  if (!entry) return 'the sealing kid does not chain from a trusted root';
  if (kidOf(Buffer.from(entry.spki, 'base64url')) !== seal.kid)
    return 'SHA-256(spki) is not the sealing kid';
  if (revocation && chain.some((k) => k.revokedAt !== null))
    return 'the chain to the sealing kid passes through a revoked kid';
  const revoked = revocation && entry.revokedAt !== null; // R12
  if (revoked) return 'the sealing kid is revoked';
  if (seal.sealedAt < entry.activatedAt)
    return 'sealedAt is before the sealing kid was activated';
  if (entry.retiredAt !== null && seal.sealedAt >= entry.retiredAt)
    return 'sealedAt is not before the sealing kid was retired';
  const input = sealInput(seal.kid, receiptSha256, seal.sealedAt);
  const sealOk = ed25519Verify(entry.spki, input, seal.sig); // R1
  if (!sealOk) return 'the seal signature does not verify';
  if (!(occurredAt <= seal.sealedAt)) return 'occurredAt is after sealedAt';
  return undefined;
}

export type Anchor =
  | { keySet: readonly KeyEntry[]; rootKids?: readonly string[] }
  | { rootKids: readonly string[] };
export type Verdict =
  | {
      ok: true;
      text:
        | typeof VALID
        | typeof VALID_UNCHECKED_REVOCATION
        | typeof VALID_UNPINNED;
    }
  | { ok: false; text: string };

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function readReceipt(bytes: Buffer): SignatureReceipt | undefined {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const r = JSON.parse(text) as unknown;
    const o = asRecord(r);
    for (const key of RECEIPT_KEYS) if (!(key in o)) return undefined;
    if (o.schema !== RECEIPT_SCHEMA || !isTime(o.occurredAt)) return undefined;
    for (const key of ['document', 'consent', 'slot'] as const)
      if (Object.keys(asRecord(o[key])).length === 0) return undefined;
    return r as SignatureReceipt;
  } catch {
    return undefined;
  }
}

/** Checks (3), (4) and (5): the parts of R that do not depend on a seal. */
function receiptFailure(r: SignatureReceipt, pdf: Buffer): string | undefined {
  const pdfOk = sha256Hex(pdf) === r.document.sha256; // R11
  if (!pdfOk) return 'document.pdf does not match document.sha256';
  let consent: string;
  try {
    consent = consentDigest(r.consent);
  } catch {
    return 'consent.sha256 does not match the consent text';
  }
  if (consent !== r.consent.sha256)
    return 'consent.sha256 does not match the consent text';
  if (r.capture !== null) {
    let capture: string | undefined;
    try {
      capture = captureDigest(asRecord(r.capture).value as string);
    } catch {
      capture = undefined;
    }
    const stated = asRecord(r.capture).sha256;
    if (capture === undefined || capture !== stated)
      return 'capture.sha256 does not match the typed name';
  }
  if (r.kind !== 'signed') return undefined;
  const auth = r.authentication;
  if (!r.capture || !auth || !r.issuedVia)
    return 'a signed receipt lacks its capture or authentication';
  if (auth.method !== 'webauthn-passkey' || auth.userVerified !== true)
    return 'the authentication is not a user-verified passkey';
  let client: Record<string, unknown>;
  let intent: Record<string, unknown>;
  try {
    client = asRecord(
      JSON.parse(
        Buffer.from(auth.clientDataJSON, 'base64url').toString('utf8'),
      ),
    );
    intent = asRecord(JSON.parse(auth.intent));
  } catch {
    return 'the passkey challenge does not recompute from the intent';
  }
  if (client.challenge !== challengeDigest(auth.intent).toString('base64url'))
    return 'the passkey challenge does not recompute from the intent';
  if (client.type !== 'webauthn.get')
    return 'clientDataJSON.type is not webauthn.get';
  const bound: [string, unknown][] = [
    ['pdfSha256', r.document.sha256],
    ['consentDigest', r.consent.sha256],
    ['captureDigest', r.capture.sha256],
    ['pointerRevision', r.slot.pointerRevision],
    ['position', r.slot.position],
    ['versionId', r.document.versionId],
    ['grantId', r.issuedVia.grantId],
    ['outcome', 'sign'],
  ];
  for (const [field, value] of bound)
    if (intent[field] !== value)
      return `the intent's ${field} differs from the receipt`;
  return undefined;
}

export interface ReceiptBundle {
  receipt: Buffer;
  pdf: Buffer;
  seals: Seal[];
  keys: KeyEntry[];
}

/**
 * Offline verification (§4 checks 1-6). Hashes the receipt file bytes and
 * parses them only to read fields. Valid when at least one seal verifies.
 * The bundle's own keys.json is never an anchor: with a pinned root it only
 * supplies the statements walked forward from that root.
 */
export function verifyReceiptBundle(
  bundle: ReceiptBundle,
  anchor: Anchor,
): Verdict {
  const fail = (text: string): Verdict => ({
    ok: false,
    text: `invalid: ${text}`,
  });
  const receiptSha256 = sha256Hex(bundle.receipt);
  const r = readReceipt(bundle.receipt);
  if (!r) return fail('receipt.json is not a signature receipt');
  const document = receiptFailure(r, bundle.pdf);
  if (document) return fail(document);
  const seals = Array.isArray(bundle.seals) ? bundle.seals : [];
  if (seals.length === 0) return fail('no seal');
  const withSet = 'keySet' in anchor;
  const source = withSet
    ? anchor.keySet
    : Array.isArray(bundle.keys)
      ? bundle.keys
      : [];
  const roots = withSet
    ? (anchor.rootKids ??
      anchor.keySet.filter((k) => k.predecessorKid === null).map((k) => k.kid))
    : anchor.rootKids;
  const { chains, byKid } = walk(source, roots);
  let first: string | undefined;
  for (const seal of seals) {
    const chain = chains.get(seal?.kid);
    const entry = chain === undefined ? undefined : byKid.get(seal.kid);
    const failure = sealFailure(
      receiptSha256,
      r.occurredAt,
      seal,
      entry,
      (chain ?? []).map((kid) => byKid.get(kid)!),
      withSet,
    );
    if (failure === undefined)
      return {
        ok: true,
        text: !withSet
          ? VALID_UNCHECKED_REVOCATION
          : anchor.rootKids?.length
            ? VALID
            : VALID_UNPINNED,
      };
    first ??= failure;
  }
  return fail(first!);
}

/** The receipt's kind, or undefined for bytes that are not a receipt. */
export function receiptKind(receipt: Buffer): string | undefined {
  return readReceipt(receipt)?.kind;
}

/**
 * Note 10c: a void receipt carried in a bundle. It verifies like any receipt
 * (same document, same keys) and must void exactly this bundle's receipt.
 */
export function voidVerdict(
  original: ReceiptBundle,
  voided: { receipt: Buffer; seals: Seal[] },
  anchor: Anchor,
): Verdict {
  const o = readReceipt(original.receipt);
  const r = readReceipt(voided.receipt);
  if (!o || !r || r.kind !== 'voided')
    return { ok: false, text: 'invalid: void.json is not a void receipt' };
  const voids = asRecord(r.voids);
  if (
    voids.receiptSha256 !== sha256Hex(original.receipt) ||
    voids.receiptId !== o.receiptId
  )
    return { ok: false, text: 'invalid: void.json voids another receipt' };
  return verifyReceiptBundle(
    {
      receipt: voided.receipt,
      pdf: original.pdf,
      seals: voided.seals,
      keys: original.keys,
    },
    anchor,
  );
}

export interface StoredSeal {
  sealId: string;
  kid: string;
  sealedAt: string;
  sig: string;
}
export type SealVerdict = {
  sealId: string;
  kid: string;
  /**
   * failed: flag it (a trusted key, and the seal is malformed or its Ed25519
   * signature does not verify); revoked: a trusted but revoked kid;
   * unverifiable: anything else (an untrusted kid, a wrong root setting, an
   * unreadable receipt). Only 'ok' counts; only 'failed' is ever flagged.
   */
  status: 'ok' | 'failed' | 'revoked' | 'unverifiable';
  reason: string | null;
};
const FLAGGED_REASONS = new Set([
  'a seal is malformed',
  'the seal signature does not verify',
]);
/** Server-side seal check against the trusted keys (from trustedKeys). */
export function sealVerdicts(
  receipt: Buffer,
  seals: readonly StoredSeal[],
  trusted: TrustedKeys,
): SealVerdict[] {
  const receiptSha256 = sha256Hex(receipt);
  const r = readReceipt(receipt);
  const byKid = new Map(trusted.keys.map((k) => [k.kid, k]));
  return seals.map((s) => {
    const entry = byKid.get(s.kid);
    const chain: KeyEntry[] = [];
    let walked = entry !== undefined;
    for (let k = entry; k?.predecessorKid;) {
      k = byKid.get(k.predecessorKid);
      if (k) chain.push(k);
      else walked = false;
    }
    const reason = r
      ? sealFailure(
          receiptSha256,
          r.occurredAt,
          { kid: s.kid, alg: 'Ed25519', sealedAt: s.sealedAt, sig: s.sig },
          entry,
          chain,
          true,
        )
      : 'receipt.json is not a signature receipt';
    // D3: a seal is flagged only when its key is trusted (found and its
    // chain walked to a root) and the seal itself is bad. A wrong root
    // setting or an untrusted kid flags nothing: the seal may be good.
    const status =
      reason === undefined
        ? 'ok'
        : reason === 'the sealing kid is revoked'
          ? 'revoked'
          : walked && FLAGGED_REASONS.has(reason)
            ? 'failed'
            : 'unverifiable';
    return { sealId: s.sealId, kid: s.kid, status, reason: reason ?? null };
  });
}
