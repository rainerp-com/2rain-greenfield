import type pg from 'pg';

/**
 * BATCH-249G (F6): a backend that ends (a database restart, a terminated
 * connection) makes pg emit `error` on its client. The pool listens only
 * while a client is idle; one checked out had no listener, and an unhandled
 * `error` event ended the process. Every client now has one: the query using
 * it fails, and the pool drops the client when it is released.
 */
export function survivePoolClientErrors(pool: pg.Pool): pg.Pool {
  pool.on('error', () => undefined);
  pool.on('connect', (client) => {
    client.on('error', () => undefined);
  });
  return pool;
}
