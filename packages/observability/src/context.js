import { randomBytes, randomUUID } from 'node:crypto';
const traceParentPattern = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/iu;
const defaultIdFactory = {
    correlationId: randomUUID,
    spanId: () => randomBytes(8).toString('hex'),
    traceId: () => randomBytes(16).toString('hex'),
};
export function createObservationContext(input, ids = defaultIdFactory) {
    const incomingCorrelationId = input.correlationId?.trim();
    const correlationId = incomingCorrelationId && incomingCorrelationId.length > 0
        ? incomingCorrelationId
        : ids.correlationId();
    const incomingTraceParent = parseTraceParent(input.traceParent);
    if (incomingTraceParent) {
        return Object.freeze({
            correlationId,
            traceId: incomingTraceParent.traceId,
            traceParent: incomingTraceParent.value,
        });
    }
    const traceId = requireHexIdentifier(ids.traceId(), 32, 'trace');
    const spanId = requireHexIdentifier(ids.spanId(), 16, 'span');
    return Object.freeze({
        correlationId,
        traceId,
        traceParent: `00-${traceId}-${spanId}-01`,
    });
}
function parseTraceParent(value) {
    const match = traceParentPattern.exec(value?.trim() ?? '');
    if (!match)
        return undefined;
    const version = match[1]?.toLowerCase();
    const traceId = match[2]?.toLowerCase();
    const spanId = match[3]?.toLowerCase();
    const flags = match[4]?.toLowerCase();
    if (!version || !traceId || !spanId || !flags)
        return undefined;
    if (/^0+$/u.test(traceId) || /^0+$/u.test(spanId))
        return undefined;
    return { traceId, value: `${version}-${traceId}-${spanId}-${flags}` };
}
function requireHexIdentifier(value, length, name) {
    const normalized = value.toLowerCase();
    if (normalized.length !== length ||
        !/^[0-9a-f]+$/u.test(normalized) ||
        /^0+$/u.test(normalized)) {
        throw new TypeError(`${name} id factory returned an invalid identifier`);
    }
    return normalized;
}
