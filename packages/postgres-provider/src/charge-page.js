import { AsyncLocalStorage } from 'node:async_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';
class Page {
    #scopes = new Map();
    #parked = new Set();
    #running = 0;
    #unstarted;
    /** Runs a flush in the context the page was opened in, not a row's. */
    #inPageContext = AsyncLocalStorage.snapshot();
    constructor(total) {
        this.#unstarted = total;
    }
    started() {
        this.#unstarted -= 1;
        this.#running += 1;
    }
    finished(row) {
        if (!row.parked)
            this.#running -= 1;
        this.#settle();
    }
    park(row, scope, key, load) {
        const pending = this.#scopes.get(scope) ?? {
            load,
            waiters: new Map(),
        };
        this.#scopes.set(scope, pending);
        const value = new Promise((resolve, reject) => {
            const list = pending.waiters.get(key) ?? [];
            list.push({ resolve: resolve, reject });
            pending.waiters.set(key, list);
        });
        row.parked = true;
        this.#parked.add(row);
        this.#running -= 1;
        row.release();
        this.#settle();
        return value;
    }
    #settle() {
        if (this.#running > 0 || this.#unstarted > 0 || this.#scopes.size === 0)
            return;
        const scopes = [...this.#scopes.values()];
        this.#scopes.clear();
        // The parked rows run again from here: count them before any load
        // settles, so no second flush starts while this one is reading.
        for (const row of this.#parked) {
            row.parked = false;
            this.#running += 1;
        }
        this.#parked.clear();
        for (const scope of scopes)
            void this.#inPageContext(() => flush(scope));
    }
}
async function flush(scope) {
    const keys = [...scope.waiters.keys()];
    let values;
    try {
        values = await scope.load(keys);
    }
    catch (error) {
        for (const list of scope.waiters.values())
            for (const waiter of list)
                waiter.reject(error);
        return;
    }
    for (const [key, list] of scope.waiters) {
        const missing = !values.has(key);
        for (const waiter of list)
            if (missing)
                waiter.reject(new Error('A page read did not return its key.'));
            else
                waiter.resolve(values.get(key));
        // The rows go on one by one, so other people's requests are served between
        // two of them. A pause in each row would not do: all would end together.
        await nextTurn();
    }
}
const current = new AsyncLocalStorage();
/**
 * Read each id with `readRow`, `concurrency` rows at a time; the result is
 * keyed by id. `readRow` settles each row itself (a row's refusal is its own
 * value); a row that throws rejects the whole read.
 */
export async function readPageRows(ids, concurrency, readRow) {
    const page = new Page(ids.length);
    const results = new Map();
    const rows = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, async () => {
        while (next < ids.length) {
            const id = ids[next++];
            let release;
            const parkedOnce = new Promise((resolve) => {
                release = resolve;
            });
            const row = { parked: false, release };
            page.started();
            const done = current
                .run({ page: { of: page, row }, reads: new Map() }, () => readRow(id))
                .then((value) => {
                results.set(id, value);
            })
                .finally(() => page.finished(row));
            rows.push(done);
            await Promise.race([done, parkedOnce]).catch(() => undefined);
        }
    }));
    await Promise.all(rows);
    return results;
}
/**
 * Inside `readPageRows`: park this row until every row of the page has asked,
 * then read all of `scope`'s keys with one `loadMany`. Outside a page:
 * `alone()`, the one-key read, exactly as before.
 */
export function pageBatchedRead(scope, key, loadMany, alone) {
    const page = current.getStore()?.page;
    if (!page)
        return alone();
    return page.of.park(page.row, scope, key, loadMany);
}
/**
 * Inside `readPageRows`: a read the row's review makes more than once (the
 * quote, the fence and the charge set each rate the same evidence) is made
 * once. The page is one read snapshot, so a second read would answer the
 * same. `key` names the query and everything it is asked. Outside a page
 * (a single quote, Generate) every read is made, as before.
 */
export function rowRead(key, load) {
    const reads = current.getStore()?.reads;
    if (!reads)
        return load();
    const made = reads.get(key);
    if (made)
        return made;
    const value = load();
    reads.set(key, value);
    return value;
}
/**
 * SEVERAL-UNITS-1: reviews run in the scope it returns read once what many
 * lines of one record share (the prices of one rule for one customer), and
 * once each line's own use.
 * Only for reviews that end before anything is written, by a caller that
 * afterwards holds the bookings of all of them and compares what was read: a
 * use that moved in between is refused there, for all lines in one call.
 */
export const readsOnce = () => {
    const shared = { reads: new Map() };
    return (review) => current.run(shared, review);
};
/** Whether this read is a page's (read only, nothing is locked for a write) or
 * one of many whose use is held together afterwards (`readsOnce`). */
export const readingPage = () => current.getStore() !== undefined;
