"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizedCanonicalBytes = exports.authoredCanonicalBytes = exports.PACKAGE_BYTE_MAXIMUM_V0 = void 0;
exports.packageAtByteBoundary = packageAtByteBoundary;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
/**
 * The v0 package-byte maximum, written as a literal on purpose: the boundary
 * tests pin the VALUE, so moving `STRUCTURAL_LIMITS_V0` without an owner ruling
 * (ADR-0070, STRUCTURAL-LIMITS-RAISE and APP-SIZE-1) reds them instead of silently following.
 */
exports.PACKAGE_BYTE_MAXIMUM_V0 = 7_667_712;
/** One text default may carry at most this many scalars (`maximumStringScalars`). */
const PADDING_VALUE_MAXIMUM = 4_000;
/** Canonical bytes of the authored package, as `normalizeApplicationPackage` measures them first. */
const authoredCanonicalBytes = (authored) => new TextEncoder().encode((0, index_js_1.canonicalize)(authored)).byteLength;
exports.authoredCanonicalBytes = authoredCanonicalBytes;
/** Canonical bytes of the normalized package, as `normalizeApplicationPackage` measures them last. */
const normalizedCanonicalBytes = (authored) => new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(authored)))
    .byteLength;
exports.normalizedCanonicalBytes = normalizedCanonicalBytes;
/**
 * Pads `base` with declared-default text fields on the entity that owns its
 * first field until `measure` reports exactly `target` bytes, then builds the
 * same package one byte larger. Every padding field has fixed-width ids, labels
 * and order keys, so each adds the same byte count and the last defaults absorb
 * the remainder byte for byte; the result is asserted, never assumed.
 */
function packageAtByteBoundary(base, measure, target = exports.PACKAGE_BYTE_MAXIMUM_V0) {
    const one = measure(padded(base, [PADDING_VALUE_MAXIMUM]));
    const perField = measure(padded(base, [PADDING_VALUE_MAXIMUM, PADDING_VALUE_MAXIMUM])) - one;
    let count = Math.ceil((target - one) / perField) + 1;
    let excess = one + (count - 1) * perField - target;
    if (excess === 0) {
        // One default must sit below its maximum so the +1 package exists.
        count += 1;
        excess = perField;
    }
    const lengths = Array.from({ length: count }, () => PADDING_VALUE_MAXIMUM);
    for (let index = count - 1; excess > 0; index -= 1) {
        const shed = Math.min(excess, PADDING_VALUE_MAXIMUM - 1);
        lengths[index] -= shed;
        excess -= shed;
    }
    const atTarget = padded(base, lengths);
    strict_1.default.equal(measure(atTarget), target, 'byte-boundary package missed');
    const grown = [...lengths];
    grown[grown.findLastIndex((length) => length < PADDING_VALUE_MAXIMUM)] += 1;
    const oneByteOver = padded(base, grown);
    strict_1.default.equal((0, exports.authoredCanonicalBytes)(oneByteOver), (0, exports.authoredCanonicalBytes)(atTarget) + 1, 'the one-byte-over package must differ by exactly one authored byte');
    return { atTarget, oneByteOver };
}
function padded(base, lengths) {
    const authored = structuredClone(base);
    const template = authored.fields[0];
    const namespace = authored.package.namespace;
    for (const [index, length] of lengths.entries()) {
        const ordinal = String(index).padStart(4, '0');
        authored.fields.push({
            ...structuredClone(template),
            defaultSemantics: 'declaredDefault',
            defaultValue: {
                kind: 'textValue',
                schemaVersion: template.schemaVersion,
                value: 'x'.repeat(length),
            },
            fieldId: `${namespace}:field.byte_boundary_${ordinal}`,
            fieldType: {
                kind: 'textFieldType',
                maximumLength: PADDING_VALUE_MAXIMUM,
                schemaVersion: template.schemaVersion,
            },
            label: `Byte boundary ${ordinal}`,
            orderKey: 100_000 + index,
        });
    }
    return authored;
}
