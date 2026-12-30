export class StructuredLogger {
    #clock;
    #sink;
    constructor(options = {}) {
        this.#clock = options.clock ?? (() => new Date());
        this.#sink = options.sink ?? ((line) => process.stdout.write(`${line}\n`));
    }
    info(event, context, fields = {}) {
        return this.#write('info', event, context, fields);
    }
    error(event, context, code, error, fields = {}) {
        return this.#write('error', event, context, fields, {
            code,
            type: error instanceof Error ? error.name : 'UnknownError',
        });
    }
    #write(level, event, context, fields, error) {
        const record = Object.freeze({
            correlationId: context.correlationId,
            ...(error ? { error: Object.freeze({ ...error }) } : {}),
            event,
            fields: Object.freeze(sortFields(fields)),
            level,
            timestamp: this.#clock().toISOString(),
            traceId: context.traceId,
        });
        this.#sink(JSON.stringify(record));
        return record;
    }
}
function sortFields(fields) {
    return Object.fromEntries(Object.entries(fields).sort(([left], [right]) => compareKeys(left, right)));
}
function compareKeys(left, right) {
    return left < right ? -1 : left > right ? 1 : 0;
}
