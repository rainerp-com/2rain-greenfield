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
  readonly row: RowState;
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
  /** For how many things it waits: a read of the page, its turn, its own rows. */
  waits: number;
  finished: boolean;
  /** Releases the row's worker the first time the row waits. */
  release: () => void;
}

/** What one question to the database takes (`billing_quote_terms_for`,
 * `booking_owner_page`, `billing_charges_page`); more are asked in parts. */
const KEYS_OF_ONE_READ = 50;

class Page {
  readonly #scopes = new Map<string, PendingScope>();
  /** When each scope was first asked by any row: how far along it is. */
  readonly #order = new Map<string, number>();
  #running = 0;
  #unstarted = 0;
  /** Runs a flush in the context the page was opened in, not a row's. */
  readonly #inPageContext = AsyncLocalStorage.snapshot();

  expect(rows: number): void {
    this.#unstarted += rows;
  }

  started(): void {
    this.#unstarted -= 1;
    this.#running += 1;
  }

  finished(row: RowState): void {
    row.finished = true;
    if (row.waits === 0) this.#running -= 1;
    this.#settle();
  }

  /** The row waits: the others need not wait for it before they are read for. */
  rest(row: RowState): void {
    row.waits += 1;
    if (row.waits === 1) this.#running -= 1;
    row.release();
    this.#settle();
  }

  wake(row: RowState): void {
    row.waits -= 1;
    if (row.waits === 0 && !row.finished) this.#running += 1;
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
    if (!this.#order.has(scope)) this.#order.set(scope, this.#order.size);
    const value = new Promise<V>((resolve, reject) => {
      const list = pending.waiters.get(key) ?? [];
      list.push({ row, resolve: resolve as (value: unknown) => void, reject });
      pending.waiters.set(key, list);
    });
    this.rest(row);
    return value;
  }

  #settle(): void {
    if (this.#running > 0 || this.#unstarted > 0 || this.#scopes.size === 0)
      return;
    // One question at a time, the one the rows come to first: whoever is behind
    // catches up with those that wait further on, and they ask that together.
    // It holds up nobody: the page is one snapshot, on one connection.
    const [name, scope] = [...this.#scopes].reduce((first, one) =>
      this.#order.get(one[0])! < this.#order.get(first[0])! ? one : first,
    );
    this.#scopes.delete(name);
    // The parked rows run again from here: count them before the load
    // settles, so no second flush starts while this one is reading.
    for (const list of scope.waiters.values())
      for (const { row } of list) this.wake(row);
    void this.#inPageContext(() => flush(scope));
  }
}

async function flush(scope: PendingScope): Promise<void> {
  const asked = [...scope.waiters];
  for (let k = 0; k < asked.length; k += KEYS_OF_ONE_READ) {
    const part = asked.slice(k, k + KEYS_OF_ONE_READ);
    let values: ReadonlyMap<string, unknown>;
    try {
      values = await scope.load(part.map(([key]) => key));
    } catch (error) {
      for (const [, list] of asked.slice(k))
        for (const waiter of list) waiter.reject(error);
      return;
    }
    for (const [key, list] of part) {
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
}

const current = new AsyncLocalStorage<{
  /** None while one press reviews the lines of a record (`readsOnce`). */
  readonly page?: { readonly of: Page; readonly row: RowState };
  /** The row's own reads, each made once (`rowRead`). */
  readonly reads: Map<string, Promise<unknown>>;
}>();

/**
 * CHARGE-SPEED-1: what the tests hold a page against. In `read` nothing is asked
 * together: every row asks for itself, one question after the other.
 */
const asksAlone = new AsyncLocalStorage<true>();
export const askingAlone = <T>(read: () => Promise<T>): Promise<T> =>
  asksAlone.run(true, read);

/**
 * Read each id with `readRow`, `concurrency` rows at a time; the result is
 * keyed by id. `readRow` settles each row itself (a row's refusal is its own
 * value); a row that throws rejects the whole read, once every row has ended.
 *
 * CHARGE-SPEED-1: rows read inside a row belong to the same page (the lines of
 * a record on a list), so the lines of all its records ask together. The row
 * they are read in waits for them.
 */
export async function readPageRows<T>(
  ids: readonly string[],
  concurrency: number,
  readRow: (id: string) => Promise<T>,
): Promise<ReadonlyMap<string, T>> {
  const within = current.getStore()?.page;
  const page = within?.of ?? new Page();
  page.expect(ids.length);
  within?.of.rest(within.row);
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
        const row: RowState = { waits: 0, finished: false, release };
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
  const ended = await Promise.allSettled(rows);
  within?.of.wake(within.row);
  for (const row of ended) if (row.status === 'rejected') throw row.reason;
  return results;
}

/** Reads each of some things: on a page together, else one after the other. */
export async function readEach<T>(
  ids: readonly string[],
  read: (id: string) => Promise<T>,
): Promise<ReadonlyMap<string, T>> {
  if (current.getStore()?.page && !asksAlone.getStore())
    return readPageRows(ids, 4, read);
  const found = new Map<string, T>();
  for (const id of ids) found.set(id, await read(id));
  return found;
}

/** A row that waits for another one's turn: what the others ask is read
 * meanwhile, or the one whose turn it is could wait for this one. */
export async function pageWait<T>(turn: Promise<T>): Promise<T> {
  const page = current.getStore()?.page;
  page?.of.rest(page.row);
  try {
    return await turn;
  } finally {
    page?.of.wake(page.row);
  }
}

/** Whether what is asked here is asked together with the page's other rows. */
export const asksTogether = (): boolean =>
  current.getStore()?.page !== undefined && !asksAlone.getStore();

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
  if (!page || asksAlone.getStore()) return alone();
  return page.of.park<V>(page.row, scope, key, loadMany);
}

/**
 * CHARGE-SPEED-1: what is found of some keys, by key; one that nothing is found
 * of is left out. On a page the keys of all rows are read with one `load`;
 * outside a page `load` reads these. The scope names everything else the
 * answer depends on.
 */
export async function pageSetRead<V>(
  scope: string,
  keys: readonly string[],
  load: (keys: readonly string[]) => Promise<ReadonlyMap<string, V>>,
): Promise<ReadonlyMap<string, V>> {
  if (!keys.length) return new Map();
  return pageBatchedRead<ReadonlyMap<string, V>>(
    scope,
    JSON.stringify(keys),
    async (asked) => {
      const sets = asked.map((one) => JSON.parse(one) as string[]);
      const found = await load([...new Set(sets.flat())]);
      return new Map(
        asked.map((one, k) => [
          one,
          new Map(
            sets[k]!.flatMap((key) =>
              found.has(key) ? [[key, found.get(key)!] as const] : [],
            ),
          ),
        ]),
      );
    },
    () => load(keys),
  );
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
