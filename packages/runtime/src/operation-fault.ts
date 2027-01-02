/**
 * DAILY-STEP: what a failure says about the work it ended, sorted at one place.
 *
 *   null       refused: the application or the database said no by its own rule.
 *              Nothing was done, and asking again gives the same answer.
 *   'passing'  a fault of the machinery that undid the work: a deadlock, a lock or
 *              statement timeout, a serialisation failure, a connection lost before
 *              COMMIT was sent. It may be tried again.
 *   'unknown'  the answer to COMMIT was lost, or the failure does not say what it
 *              was. The work may be done: look for its receipt first.
 *
 * Layers that replace an error drop its cause on purpose, because its text may quote
 * a record. They carry only this class across (`carryFault`), and the name of the
 * refusal (`carriedRefusal`): a name of the program's own, never the text behind it.
 * Both are kept beside the error, never on it.
 */
export type OperationFault = 'passing' | 'unknown';

const marks = new WeakMap<object, OperationFault | 'refused'>();

/**
 * Server answers that end the transaction without judging the request. 28 and
 * 3D: this login or this database is not there now; 25006: a server that only
 * reads, as one that is being replaced does.
 */
const PASSING_SQLSTATE = /^(?:08|25006|28|3D|40|53|55P03|57|58|XX)/u;
const PASSING_CODE =
  /^(?:ECONN[A-Z]+|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|ENOTFOUND|EPIPE|ETIMEDOUT|NO_SPARE_CONNECTION|MODULE_WRITE_RELEASE_MOVED|[A-Z_]+_(?:TIMEOUT|BUSY|RETRYABLE))$/u;
/** The driver's own words where it gives no code. */
const CONNECTION_LOST =
  /^(?:Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|Client was closed)/u;
/** Wrappers that say only that something failed. */
const SAYS_NOTHING = new Set([
  'SEMANTIC_OPERATION_EXECUTION_FAILED',
  'MODULE_PROVIDER_FAILURE',
]);

const sqlStateOf = (error: object): string | undefined => {
  const e = error as {
    code?: unknown;
    sqlState?: unknown;
    details?: { sqlstate?: unknown } | null;
    providerMetadata?: { sqlstate?: unknown } | null;
  };
  return [
    e.code,
    e.sqlState,
    e.details?.sqlstate,
    e.providerMetadata?.sqlstate,
  ].find(
    (state): state is string =>
      typeof state === 'string' && /^(?=.*\d)[0-9A-Z]{5}$/u.test(state),
  );
};

function classify(error: unknown, depth = 0): OperationFault | 'refused' {
  if (typeof error !== 'object' || error === null || depth > 6)
    return 'unknown';
  const marked = marks.get(error);
  if (marked) return marked;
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
  if (state) return PASSING_SQLSTATE.test(state) ? 'passing' : 'refused';
  const { code, message, cause } = error as {
    code?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  if (typeof code === 'string' && PASSING_CODE.test(code)) return 'passing';
  if (typeof message === 'string' && CONNECTION_LOST.test(message))
    return 'passing';
  if (cause) return classify(cause, depth + 1);
  return typeof code === 'string' && !SAYS_NOTHING.has(code)
    ? 'refused'
    : 'unknown';
}

/** Whether this error, or one it gathers, was marked as a lost COMMIT answer. */
function marksUnknown(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return (
    marks.get(error) === 'unknown' ||
    (error instanceof AggregateError && error.errors.some(marksUnknown))
  );
}

/**
 * LOST-SAYS-1: what ended a passing fault. `time`: a limit on how long the work
 * may take. `busy`: another person's locks. `other`: any other fault of the
 * machinery. Null: no such fault, or one that says that something changed (a
 * serialisation failure, another release that went live).
 */
export type PassingCause = 'time' | 'busy' | 'other';
const causes = new WeakMap<object, PassingCause | null>();
const CHANGED = new Set(['MODULE_WRITE_RELEASE_MOVED']);

function causeOf(error: unknown, depth = 0): PassingCause | null | undefined {
  if (typeof error !== 'object' || error === null || depth > 6)
    return undefined;
  const kept = causes.get(error);
  if (kept !== undefined) return kept;
  if (error instanceof AggregateError)
    for (const part of error.errors) {
      const found = causeOf(part, depth + 1);
      if (found !== undefined) return found;
    }
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  const word = typeof code === 'string' ? code : '';
  const state = sqlStateOf(error);
  if (state === '40001' || CHANGED.has(word)) return null;
  if (state === '57014') return 'time';
  if (state === '55P03' || state === '40P01') return 'busy';
  if (/_(?:LOCK_TIMEOUT|BUSY)$/u.test(word)) return 'busy';
  if (/_TIMEOUT$/u.test(word)) return 'time';
  return cause === undefined ? undefined : causeOf(cause, depth + 1);
}

export function passingCauseOf(error: unknown): PassingCause | null {
  if (operationFaultOf(error) !== 'passing') return null;
  const found = causeOf(error);
  return found === undefined ? 'other' : found;
}

/** Null when the failure is a refusal, which is final. */
export function operationFaultOf(error: unknown): OperationFault | null {
  const found = classify(error);
  return found === 'refused' ? null : found;
}

/** `family.name` or `CAPITALS_WITH_A_LINE`, at the head of a message. */
const REFUSAL_NAME =
  /^((?:[a-z][A-Za-z_]*(?:\.[A-Za-z]+)+)|(?:[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+))(?=$|[: ])/u;
const names = new WeakMap<object, string>();

/**
 * WORDS-PLAIN: the name of the refusal this error stands in for, where a layer
 * replaced it. The page has a sentence for the name; without it a person read
 * only that "an internal check" had stopped them. Undefined for a refusal that
 * was never replaced, and for a fault, which has no name of its own.
 */
export const carriedRefusal = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null ? names.get(error) : undefined;

function refusalNameOf(from: unknown): string | undefined {
  const carried = carriedRefusal(from);
  if (carried !== undefined) return carried;
  const { message } = (from ?? {}) as { readonly message?: unknown };
  return typeof message === 'string' && classify(from) !== 'passing'
    ? REFUSAL_NAME.exec(message)?.[1]
    : undefined;
}

/** `to` stands in for `from` from here on: it keeps what `from` said. */
export function carryFault<E extends object>(from: unknown, to: E): E {
  if (from !== to && !marks.has(to)) {
    const name = refusalNameOf(from);
    if (name !== undefined) names.set(to, name);
    marks.set(to, classify(from));
    const why = causeOf(from);
    if (why !== undefined) causes.set(to, why);
  }
  return to;
}

/**
 * COMMIT was sent and failed. Only the server's own ERROR says it was undone; a
 * lost connection, or a FATAL that ends the session, may follow a finished commit.
 */
export function noteLostCommit(error: unknown): void {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { severity?: unknown }).severity !== 'ERROR'
  )
    marks.set(error, 'unknown');
}
