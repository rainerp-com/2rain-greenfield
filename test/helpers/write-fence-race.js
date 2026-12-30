"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trustKeyLock = exports.codeOf = exports.settle = void 0;
exports.waiters = waiters;
exports.within = within;
exports.holding = holding;
const settle = (promise) => promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
exports.settle = settle;
const codeOf = (outcome) => outcome.ok
    ? outcome.value?.error?.code
    : outcome.error.code;
exports.codeOf = codeOf;
/** Resolves once `count` lock requests wait, or `settled` finishes first. */
async function waiters(pool, count, settled) {
    let done = false;
    void settled.finally(() => {
        done = true;
    });
    for (let attempt = 0; attempt < 600; attempt += 1) {
        const result = await pool.query('SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted');
        if (Number(result.rows[0]?.waiting) >= count)
            return true;
        if (done)
            return false;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
}
/** Settles within `milliseconds`, or reports that it did not. */
async function within(promise, milliseconds) {
    let timer;
    const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve('pending'), milliseconds);
    });
    try {
        return await Promise.race([promise, late]);
    }
    finally {
        clearTimeout(timer);
    }
}
/** The trust service's request-key serializer for one operation and key. */
const trustKeyLock = (scope, actionId, key) => [
    [
        scope.tenantId.toLowerCase(),
        scope.environmentId.toLowerCase(),
        actionId,
        key.toLowerCase(),
    ].join('\u001f'),
];
exports.trustKeyLock = trustKeyLock;
async function holding(pool, lock, run) {
    const blocker = await pool.connect();
    let open = true;
    try {
        await blocker.query('BEGIN');
        await lock(blocker);
        return await run(async () => {
            if (!open)
                return;
            open = false;
            await blocker.query('COMMIT');
        });
    }
    finally {
        if (open)
            await blocker.query('ROLLBACK').catch(() => undefined);
        blocker.release();
    }
}
