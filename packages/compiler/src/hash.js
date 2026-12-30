import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { HASH_ALGORITHM } from './protocol.js';
const separator = Uint8Array.of(0);
export function canonicalBytes(value) {
    return new TextEncoder().encode(canonicalize(value));
}
export function hashCanonical(domainTag, value) {
    const bytes = canonicalBytes(value);
    return { bytes, digest: hashBytes(domainTag, bytes) };
}
export function hashBytes(domainTag, bytes) {
    return createHash(HASH_ALGORITHM)
        .update(domainTag, 'utf8')
        .update(separator)
        .update(bytes)
        .digest('hex');
}
export function isSha256(value) {
    return /^[0-9a-f]{64}$/.test(value);
}
export function equalBytes(left, right) {
    if (left.byteLength !== right.byteLength)
        return false;
    return Buffer.from(left.buffer, left.byteOffset, left.byteLength).equals(Buffer.from(right.buffer, right.byteOffset, right.byteLength));
}
