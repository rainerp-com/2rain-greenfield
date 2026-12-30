import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
export class RequestWorkMeter {
    #authorization = 0;
    #repeats = 0;
    #statements = 0;
    #transactions = 0;
    #open = new WeakSet();
    #seen = new Set();
    /** One statement sent on `client` (any object identifying the connection). */
    observe(client, text, values) {
        const merged = mergedEnvelopeStatements(text);
        if (merged) {
            for (const statement of merged)
                this.observe(client, statement, values);
            return;
        }
        this.#statements += 1;
        const head = text.trimStart().slice(0, 32).toUpperCase();
        if (/^(?:BEGIN|START\s+TRANSACTION)\b/u.test(head)) {
            this.#open.add(client);
            this.#transactions += 1;
            return;
        }
        if (/^(?:COMMIT|END|ABORT)\b/u.test(head) ||
            /^ROLLBACK\b(?!\s+TO\b)/u.test(head)) {
            this.#open.delete(client);
            return;
        }
        if (/^(?:SAVEPOINT|RELEASE|ROLLBACK\s+TO)\b/u.test(head))
            return;
        if (/^(?:SET|RESET|SHOW|DISCARD)\b/u.test(head))
            return;
        if (!this.#open.has(client))
            this.#transactions += 1;
        if (/\bplatform\.current_policy_/u.test(text))
            this.#authorization += 1;
        if (envelopeStatement(text))
            return;
        const key = `${text}\u0000${parameterKey(values)}`;
        if (this.#seen.has(key))
            this.#repeats += 1;
        else
            this.#seen.add(key);
    }
    counts() {
        return Object.freeze({
            authorization: this.#authorization,
            repeats: this.#repeats,
            statements: this.#statements,
            transactions: this.#transactions,
        });
    }
}
/**
 * PUBLISH-SPEED-1: the trusted envelope sends two statements in one simple
 * query in two places (`RESET ROLE; RESET ALL` when a connection is released,
 * and a module role statement followed by the role read). The server runs and
 * logs them as two statements, so they are counted as the two statements they
 * were before they were merged. Only a leading role statement is split: any
 * other text is one statement, as before.
 */
const MERGED_ENVELOPE = /^\s*(RESET ROLE|SET LOCAL ROLE north_star_module_runtime)\s*;\s*(\S[\s\S]*)$/u;
function mergedEnvelopeStatements(text) {
    const match = MERGED_ENVELOPE.exec(text);
    return match ? [match[1], match[2]] : null;
}
/** The trusted envelope every request transaction carries (request-context.ts and the module role switch). */
function envelopeStatement(text) {
    return (/\bFROM\s+pg_catalog\.pg_roles\b/u.test(text) ||
        /^\s*SELECT\s+set_config\('north_star\.tenant_id'/u.test(text));
}
let unserializable = 0;
function parameterKey(values) {
    if (values === undefined || values === null)
        return '';
    try {
        return JSON.stringify(values, (_key, value) => typeof value === 'bigint' ? `${value.toString()}n` : value);
    }
    catch {
        // An unserializable parameter is never claimed equal to another.
        unserializable += 1;
        return `unserializable:${String(unserializable)}`;
    }
}
const currentMeter = new AsyncLocalStorage();
/**
 * Count every statement a client of `pool` sends while a request meter is
 * current. Installed once per physical connection, before the pool hands it
 * out; without a current meter the wrapper only forwards the call.
 */
export function meterPoolStatements(pool) {
    pool.on('connect', (client) => {
        const query = client.query.bind(client);
        client.query = (...args) => {
            const meter = currentMeter.getStore();
            if (meter) {
                const [first, second] = args;
                const config = typeof first === 'object' && first !== null
                    ? first
                    : undefined;
                const text = typeof first === 'string'
                    ? first
                    : typeof config?.text === 'string'
                        ? config.text
                        : '';
                meter.observe(client, text, typeof first === 'string' ? second : config?.values);
            }
            return query(...args);
        };
    });
    return pool;
}
export function createRequestWorkProbe() {
    return Object.freeze({
        measure(handle) {
            const meter = new RequestWorkMeter();
            const started = performance.now();
            return currentMeter.run(meter, () => handle(() => serverTimingValue(meter.counts(), performance.now() - started)));
        },
    });
}
/** Run `work` under `meter`; for tests and benchmarks that measure without HTTP. */
export function runWithRequestWorkMeter(meter, work) {
    return currentMeter.run(meter, work);
}
export function serverTimingValue(counts, milliseconds) {
    return [
        `db-transactions;desc="${String(counts.transactions)}"`,
        `db-statements;desc="${String(counts.statements)}"`,
        `db-authorization;desc="${String(counts.authorization)}"`,
        `db-repeats;desc="${String(counts.repeats)}"`,
        `app;dur=${milliseconds.toFixed(1)}`,
    ].join(', ');
}
/** The inverse of `serverTimingValue`, for the page budget test. */
export function parseServerTiming(header) {
    if (!header)
        return null;
    const desc = (name) => {
        const match = new RegExp(`(?:^|,\\s*)${name};desc="(\\d+)"`, 'u').exec(header);
        return match ? Number(match[1]) : null;
    };
    const duration = /(?:^|,\s*)app;dur=([\d.]+)/u.exec(header);
    const counts = {
        authorization: desc('db-authorization'),
        repeats: desc('db-repeats'),
        statements: desc('db-statements'),
        transactions: desc('db-transactions'),
    };
    if (Object.values(counts).some((value) => value === null) || !duration)
        return null;
    return Object.freeze({
        authorization: counts.authorization,
        milliseconds: Number(duration[1]),
        repeats: counts.repeats,
        statements: counts.statements,
        transactions: counts.transactions,
    });
}
