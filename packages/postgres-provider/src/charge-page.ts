import { AsyncLocalStorage } from 'node:async_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';

/**
 * RUNNING-CHARGE-2: one page's per-row charge reads, where a read
 * that is the same for every row of the page is made once for all of them.
 *
 * `readPageRows` runs `readRow` for each id, at most `concurrency` rows at a
 * time. Each row is its own read and settles on its own: one row's failure is
 * that row's. A row that reaches `pageBatchedRead` parks there, and its worker
 * moves on to the next row. When every row has been started and none is
 * running, each scope's parked keys are loaded in one call and the parked rows
 * resume. Outside `readPageRows`, `pageBatchedRead` reads its one key alone.
 *
 * Only a read whose answer depends on nothing but its scope and its key may be
 * batched: the scope names everything the rows share (the caller builds it),
 * the key is the row's own part.
 */

interface Waiter<V> {
  readonly resolve: (value: V) => void;
  readonly reject: (error: unknown) => void;
}

interface PendingScope {
  readonly load: (
    keys: readonly string[],
  ) => Promise<ReadonlyMap<string, unknown>>;
  readonly waiters: Map<string, Waiter<unknown>[]>;
}

interface RowState {
  parked: boolean;
  /** Releases the row's worker the first time the row parks. */
  release: () => void;
}

class Page {
  readonly #scopes = new Map<string, PendingScope>();
  readonly #parked = new Set<RowState>();
  #running = 0;
  #unstarted: number;
  /** Runs a flush in the context the page was opened in, not a row's. */
  readonly #inPageContext = AsyncLocalStorage.snapshot();

  constructor(total: number) {
    this.#unstarted = total;
  }

  started(): void {
    this.#unstarted -= 1;
    this.#running += 1;
  }

  finished(row: RowState): void {
    if (!row.parked) this.#running -= 1;
    this.#settle();
  }

  park<V>(
    row: RowState,
    scope: string,
    key: string,
    load: PendingScope['load'],
  ): Promise<V> {
    const pending = this.#scopes.get(scope) ?? {
      load,
      waiters: new Map<string, Waiter<unknown>[]>(),
    };
    this.#scopes.set(scope, pending);
    const value = new Promise<V>((resolve, reject) => {
      const list = pending.waiters.get(key) ?? [];
      list.push({ resolve: resolve as (value: unknown) => void, reject });
      pending.waiters.set(key, list);
    });
    row.parked = true;
    this.#parked.add(row);
    this.#running -= 1;
    row.release();
    this.#settle();
    return value;
  }

  #settle(): void {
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
    for (const scope of scopes) void this.#inPageContext(() => flush(scope));
  }
}

async function flush(scope: PendingScope): Promise<void> {
  const keys = [...scope.waiters.keys()];
  let values: ReadonlyMap<string, unknown>;
  try {
    values = await scope.load(keys);
  } catch (error) {
    for (const list of scope.waiters.values())
      for (const waiter of list) waiter.reject(error);
    return;
  }
  for (const [key, list] of scope.waiters) {
    const missing = !values.has(key);
    for (const waiter of list)
      if (missing)
        waiter.reject(new Error('A page read did not return its key.'));
      else waiter.resolve(values.get(key));
    // The rows go on one by one, so other people's requests are served between
    // two of them. A pause in each row would not do: all would end together.
    await nextTurn();
  }
}

const current = new AsyncLocalStorage<{
  /** None while one press reviews the lines of a record (`readsOnce`). */
  readonly page?: { readonly of: Page; readonly row: RowState };
  /** The row's own reads, each made once (`rowRead`). */
  readonly reads: Map<string, Promise<unknown>>;
}>();

/**
 * Read each id with `readRow`, `concurrency` rows at a time; the result is
 * keyed by id. `readRow` settles each row itself (a row's refusal is its own
 * value); a row that throws rejects the whole read.
 */
export async function readPageRows<T>(
  ids: readonly string[],
  concurrency: number,
  readRow: (id: string) => Promise<T>,
): Promise<ReadonlyMap<string, T>> {
  const page = new Page(ids.length);
  const results = new Map<string, T>();
  const rows: Promise<void>[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, ids.length) }, async () => {
      while (next < ids.length) {
        const id = ids[next++]!;
        let release!: () => void;
        const parkedOnce = new Promise<void>((resolve) => {
          release = resolve;
        });
        const row: RowState = { parked: false, release };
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
    }),
  );
  await Promise.all(rows);
  return results;
}

/**
 * Inside `readPageRows`: park this row until every row of the page has asked,
 * then read all of `scope`'s keys with one `loadMany`. Outside a page:
 * `alone()`, the one-key read, exactly as before.
 */
export function pageBatchedRead<V>(
  scope: string,
  key: string,
  loadMany: (keys: readonly string[]) => Promise<ReadonlyMap<string, V>>,
  alone: () => Promise<V>,
): Promise<V> {
  const page = current.getStore()?.page;
  if (!page) return alone();
  return page.of.park<V>(page.row, scope, key, loadMany);
}

/**
 * Inside `readPageRows`: a read the row's review makes more than once (the
 * quote, the fence and the charge set each rate the same evidence) is made
 * once. The page is one read snapshot, so a second read would answer the
 * same. `key` names the query and everything it is asked. Outside a page
 * (a single quote, Generate) every read is made, as before.
 */
export function rowRead<V>(key: string, load: () => Promise<V>): Promise<V> {
  const reads = current.getStore()?.reads;
  if (!reads) return load();
  const made = reads.get(key) as Promise<V> | undefined;
  if (made) return made;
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
  const shared = { reads: new Map<string, Promise<unknown>>() };
  return <T>(review: () => Promise<T>): Promise<T> =>
    current.run(shared, review);
};

/** Whether this read is a page's (read only, nothing is locked for a write) or
 * one of many whose use is held together afterwards (`readsOnce`). */
export const readingPage = (): boolean => current.getStore() !== undefined;
