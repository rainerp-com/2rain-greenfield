const marks = new WeakMap();
/**
 * Server answers that end the transaction without judging the request. 28 and
 * 3D: this login or this database is not there now; 25006: a server that only
 * reads, as one that is being replaced does.
 */
const PASSING_SQLSTATE = /^(?:08|25006|28|3D|40|53|55P03|57|58|XX)/u;
const PASSING_CODE = /^(?:ECONN[A-Z]+|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|ENOTFOUND|EPIPE|ETIMEDOUT|NO_SPARE_CONNECTION|MODULE_WRITE_RELEASE_MOVED|[A-Z_]+_(?:TIMEOUT|BUSY|RETRYABLE))$/u;
/** The driver's own words where it gives no code. */
const CONNECTION_LOST = /^(?:Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|Client was closed)/u;
/** Wrappers that say only that something failed. */
const SAYS_NOTHING = new Set([
    'SEMANTIC_OPERATION_EXECUTION_FAILED',
    'MODULE_PROVIDER_FAILURE',
]);
const sqlStateOf = (error) => {
    const e = error;
    return [
        e.code,
        e.sqlState,
        e.details?.sqlstate,
        e.providerMetadata?.sqlstate,
    ].find((state) => typeof state === 'string' && /^(?=.*\d)[0-9A-Z]{5}$/u.test(state));
};
function classify(error, depth = 0) {
    if (typeof error !== 'object' || error === null || depth > 6)
        return 'unknown';
    const marked = marks.get(error);
    if (marked)
        return marked;
    if (error instanceof AggregateError && error.errors.length > 0) {
        // A failed ROLLBACK or clean-up stands beside the first error. A marked
        // COMMIT decides; then a lost connection, which undid the work.
        const parts = error.errors.map((part) => classify(part, depth + 1));
        return parts.includes('passing') && !error.errors.some(marksUnknown)
            ? 'passing'
            : parts.includes('unknown')
                ? 'unknown'
                : 'refused';
    }
    const state = sqlStateOf(error);
    if (state)
        return PASSING_SQLSTATE.test(state) ? 'passing' : 'refused';
    const { code, message, cause } = error;
    if (typeof code === 'string' && PASSING_CODE.test(code))
        return 'passing';
    if (typeof message === 'string' && CONNECTION_LOST.test(message))
        return 'passing';
    if (cause)
        return classify(cause, depth + 1);
    return typeof code === 'string' && !SAYS_NOTHING.has(code)
        ? 'refused'
        : 'unknown';
}
/** Whether this error, or one it gathers, was marked as a lost COMMIT answer. */
function marksUnknown(error) {
    if (typeof error !== 'object' || error === null)
        return false;
    return (marks.get(error) === 'unknown' ||
        (error instanceof AggregateError && error.errors.some(marksUnknown)));
}
const causes = new WeakMap();
const CHANGED = new Set(['MODULE_WRITE_RELEASE_MOVED']);
function causeOf(error, depth = 0) {
    if (typeof error !== 'object' || error === null || depth > 6)
        return undefined;
    const kept = causes.get(error);
    if (kept !== undefined)
        return kept;
    if (error instanceof AggregateError)
        for (const part of error.errors) {
            const found = causeOf(part, depth + 1);
            if (found !== undefined)
                return found;
        }
    const { code, cause } = error;
    const word = typeof code === 'string' ? code : '';
    const state = sqlStateOf(error);
    if (state === '40001' || CHANGED.has(word))
        return null;
    if (state === '57014')
        return 'time';
    if (state === '55P03' || state === '40P01')
        return 'busy';
    if (/_(?:LOCK_TIMEOUT|BUSY)$/u.test(word))
        return 'busy';
    if (/_TIMEOUT$/u.test(word))
        return 'time';
    return cause === undefined ? undefined : causeOf(cause, depth + 1);
}
export function passingCauseOf(error) {
    if (operationFaultOf(error) !== 'passing')
        return null;
    const found = causeOf(error);
    return found === undefined ? 'other' : found;
}
/** Null when the failure is a refusal, which is final. */
export function operationFaultOf(error) {
    const found = classify(error);
    return found === 'refused' ? null : found;
}
/** `to` stands in for `from` from here on: it keeps what `from` said. */
export function carryFault(from, to) {
    if (from !== to && !marks.has(to)) {
        marks.set(to, classify(from));
        const why = causeOf(from);
        if (why !== undefined)
            causes.set(to, why);
    }
    return to;
}
/**
 * COMMIT was sent and failed. Only the server's own ERROR says it was undone; a
 * lost connection, or a FATAL that ends the session, may follow a finished commit.
 */
export function noteLostCommit(error) {
    if (typeof error === 'object' &&
        error !== null &&
        error.severity !== 'ERROR')
        marks.set(error, 'unknown');
}
