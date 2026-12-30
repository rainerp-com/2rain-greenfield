"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.onPoolOfOne = onPoolOfOne;
exports.pressedTogether = pressedTogether;
/**
 * GENERATE-POOL-1: an action that asks the pool for a second connection while
 * its own transaction is open works while the pool has one to spare, and
 * stands still for ever when as many people press as the pool has
 * connections. `onPoolOfOne` runs one action with nothing to spare, so one
 * press shows what six would: run every new money or stock action through it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
/** Long past any wait the product ends itself (5 s for a second connection). */
const STANDSTILL_MILLISECONDS = 20_000;
const RUNTIME = 'north_star_runtime';
const loginOf = (pool) => pool.options.user ??
    (pool.options.connectionString
        ? decodeURIComponent(new URL(pool.options.connectionString).username)
        : undefined);
/** Every pool of `login` that is asked for a connection meanwhile. */
async function overPools(size, login, work) {
    const pools = new Map();
    const original = pg_1.default.Pool.prototype.connect;
    // Connections already open are used whatever `max` says: close them.
    const closeOpen = async (pool) => {
        const open = await Promise.all(Array.from({ length: pool.totalCount }, () => original.call(pool)));
        for (const client of open)
            client.release(true);
    };
    const shrink = async (pool) => {
        if (size === null)
            return;
        await closeOpen(pool);
        pool.options.max = size;
    };
    const patched = function (callback) {
        // Pool.query asks with a callback, and holds nothing while it waits.
        if (callback !== undefined || loginOf(this) !== login)
            return original.call(this, callback);
        let known = pools.get(this);
        if (!known) {
            known = { max: this.options.max, ready: shrink(this) };
            pools.set(this, known);
        }
        return known.ready.then(() => original.call(this));
    };
    Object.assign(pg_1.default.Pool.prototype, { connect: patched });
    try {
        return await work({
            [Symbol.iterator]: () => pools.keys(),
        });
    }
    finally {
        Object.assign(pg_1.default.Pool.prototype, { connect: original });
        for (const [pool, { max }] of pools) {
            // What resolved a standstill leaves nothing spare to the next case.
            if (pool.totalCount > max)
                await closeOpen(pool);
            pool.options.max = max;
        }
    }
}
/** The answer, or a failure after `limit`; a standstill is then resolved so
 * the test can end, by lending each pool the connections it lacks. */
async function orStandstill(what, pools, work, limit = STANDSTILL_MILLISECONDS) {
    let timer;
    const late = new Promise((resolve) => {
        timer = setTimeout(resolve, limit, 'late');
    });
    const settled = work.then((value) => ({ value }), (error) => ({ error }));
    const first = await Promise.race([settled, late]);
    clearTimeout(timer);
    if (first === 'late') {
        const waiting = [...pools].map((pool) => `${String(pool.waitingCount)} waiting, ${String(pool.totalCount - pool.idleCount)} held`);
        for (const pool of pools) {
            pool.options.max += 20;
            // A new request makes the pool serve the ones already waiting.
            void pool.connect().then((client) => client.release());
        }
        await settled;
        strict_1.default.fail(`${what} stood still: it asked the pool for a connection while holding one (${waiting.join('; ')})`);
    }
    if ('error' in first)
        throw first.error;
    return first.value;
}
/** Run one action while every pool of the runtime login has ONE connection. */
function onPoolOfOne(what, action) {
    return overPools(1, RUNTIME, (pools) => orStandstill(what, pools, action()));
}
/** Run actions pressed at one moment, on the pools as the product made them. */
function pressedTogether(what, actions, options = {}) {
    return overPools(null, options.login ?? RUNTIME, (pools) => orStandstill(what, pools, Promise.all(actions()), options.limit));
}
