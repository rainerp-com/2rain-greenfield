/**
 * A process that dies at one word it says to the database (BULK-1): before the
 * database heard it, or after it was done and before the answer. From then on
 * nothing of it says a word; `end` is the next process, with connections of its
 * own.
 */
import type pg from 'pg';

export class Killed extends Error {
  readonly code = '57P01';
}
export function mortalPool(
  pool: pg.Pool,
  dies: (said: number, text: string, marked: boolean) => boolean,
  answered: boolean,
) {
  const life = { said: 0, dead: false, marked: false };
  const own = pool.connect;
  const connect = own.bind(pool) as () => Promise<pg.PoolClient>;
  const clients = new Set<pg.PoolClient>();
  const cut = (client: pg.PoolClient) =>
    (
      client as unknown as { connection: { stream: { destroy(): void } } }
    ).connection.stream.destroy();
  pool.connect = (async () => {
    if (life.dead) throw new Killed();
    const client = await connect();
    if (clients.has(client)) return client;
    clients.add(client);
    const query = client.query.bind(client) as (
      ...input: unknown[]
    ) => Promise<unknown>;
    const die = () => {
      life.dead = true;
      cut(client);
      throw new Killed();
    };
    client.query = (async (...input: unknown[]) => {
      if (life.dead) throw new Killed();
      life.said += 1;
      const [text] = input as [string | { text: string }];
      const words = typeof text === 'string' ? text : text.text;
      const mine = dies(life.said, words, life.marked);
      if (words.includes('bulk_job_mark')) life.marked = true;
      if (mine && !answered) die();
      const answer = await query(...input);
      if (mine) die();
      return answer;
    }) as never;
    return client;
  }) as never;
  return {
    life,
    end: async () => {
      for (const client of clients) cut(client);
      pool.connect = own;
      // The server notices that they are gone, and lets go of their locks.
      await new Promise((done) => setTimeout(done, 200));
    },
  };
}
