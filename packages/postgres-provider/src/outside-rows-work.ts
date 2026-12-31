/**
 * BANK-LINK-1: the process that asks outside services for rows, on a login of its
 * own (`north_star_rows_worker`, 0433). It opens the keys of such connections and no
 * other, asks for one page with one ticket, and hands in what came. What the rows
 * become is the database's.
 *
 * - No transaction is open while a service is asked. If this process dies in
 *   between, the ticket runs out and the same page is asked again.
 * - One call at a time for each service, and each service has a round of its own: a new
 *   one of the others begins while a slow one is still under way.
 *
 * CLOSED. No app starts it, and nothing here binds a transport: without one it asks
 * the database nothing, so no connection is called broken for it. No setting can
 * choose one, also not NORTH_STAR_CONNECTOR_DEMO. Only the tests hand in a stand-in.
 */
import type { Pool, PoolClient } from 'pg';

import {
  ConnectorSecretError,
  SecretResolver,
  type SealedSecret,
  type SecretKeyringStatus,
  type SecretSlotRef,
  type SecretSlotStore,
} from './connector-secrets.js';
import {
  ConnectorTransportError,
  type ConnectorTransport,
} from './connector-transport.js';
import {
  readsOnly,
  type RowsInAdapter,
  type RowsInAnswer,
  type RowsInQuestion,
} from './rows-in-adapter.js';
import type { ScheduledWorker } from './worker-scheduler.js';

export const ROWS_WORKER_LOGIN = 'north_star_rows_worker';
/** The file with the key that seals these keys, and nothing else. */
export const ROWS_KEK_FILE_VARIABLE = 'NORTH_STAR_ROWS_KEK_FILE';
export const ROWS_KEY_SLOT = 'key';
const PAGES_IN_ONE_GO = 40;

interface Due {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connection_id: string;
  readonly connector_id: string;
}
interface Ticket extends RowsInQuestion {
  readonly ticket: string;
  readonly connector: string;
}
type Handed =
  RowsInAnswer | { readonly kind: 'contract'; readonly why: string };

/** One transaction of the rows login in one customer's environment. */
export async function withRowsTransaction<T>(
  pool: Pool,
  scope: Pick<Due, 'tenant_id' | 'environment_id'> | null,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const { rows } = await client.query<{ own: boolean }>(
      `SELECT session_user = $1 AND current_user = session_user AND NOT (rolsuper OR rolbypassrls) AS own
         FROM pg_roles WHERE rolname = current_user`,
      [ROWS_WORKER_LOGIN],
    );
    if (!rows[0]?.own) throw new Error('rows worker login refused');
    if (scope)
      await client.query(
        `SELECT set_config('north_star.tenant_id', $1, true), set_config('north_star.environment_id', $2, true)`,
        [scope.tenant_id, scope.environment_id],
      );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((failure: unknown) => {
      broken = failure instanceof Error ? failure : new Error('rollback');
    });
    throw error;
  } finally {
    client.release(broken);
  }
}

/** The keys as this login may read them; it can write none. */
export const rowsKeyStore = (pool: Pool): SecretSlotStore => ({
  read: (ref) =>
    withRowsTransaction(
      pool,
      { tenant_id: ref.tenantId, environment_id: ref.environmentId },
      async (client) => {
        const { rows } = await client.query<{
          version: number;
          kek_id: string;
          nonce: Buffer;
          ciphertext: Buffer;
          aad: string;
        }>('SELECT * FROM platform.connection_secret_read($1,$2,$3)', [
          ref.companyId,
          ref.connectionId,
          ref.slot,
        ]);
        const [row] = rows;
        return row
          ? ({
              version: row.version,
              kekId: row.kek_id,
              nonce: row.nonce,
              ciphertext: row.ciphertext,
              aad: Buffer.from(row.aad, 'utf8'),
            } satisfies SealedSecret)
          : null;
      },
    ),
  latestVersion: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
  write: () =>
    Promise.reject(new ConnectorSecretError('connector.secretsNotConfigured')),
});

/** The kind of an error by fixed words, never its text: that could quote a row, an
 * address or the key. */
const errorKind = (error: unknown): string => {
  const said = (value: unknown) =>
    typeof value === 'string' && /^[\w.]{1,64}$/u.test(value)
      ? value
      : 'unknown';
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  return `name=${said(name)} code=${said(code)}`;
};
const NOT_REACHED: ReadonlySet<string> = new Set([
  'connector.timeout',
  'connector.unavailable',
]);
const refusalOf = (error: unknown): string =>
  error instanceof Error ? error.message : '';

/** The database could not read the answer as data (class 22): a zero sign, half a sign,
 * a number out of range. That is the answer's fault, and the same page would come again. */
const isUnreadable = (error: unknown): boolean => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^22[0-9A-Z]{3}$/u.test(code);
};

export interface OutsideRowsWorker extends ScheduledWorker {
  /** When every round that `poll` began is over. */
  settled(): Promise<void>;
}
export interface OutsideRowsOptions {
  readonly keyring: SecretKeyringStatus;
  readonly adapters: readonly RowsInAdapter[];
  /** Only the tests have one. */
  readonly transport?:
    ((keys: SecretResolver) => ConnectorTransport) | undefined;
  readonly report?: (line: string) => void;
}

export function registerOutsideRowsWork({
  keyring,
  adapters,
  transport,
  report = (line) => process.stderr.write(line),
}: OutsideRowsOptions) {
  const registered = new Map(
    adapters.map((adapter) => [adapter.definition.connectorId, adapter]),
  );
  if (registered.size !== adapters.length || !adapters.every(readsOnly))
    throw new Error('an adapter only reads, and has an ID of its own');
  return (pool: Pool): OutsideRowsWorker => {
    /** The round of each service that is under way. */
    const rounds = new Map<string, Promise<void>>();
    const keys = new SecretResolver(keyring, rowsKeyStore(pool));
    const outside = transport?.(keys);

    /** The key in an answer, in the forms it travels in: such an answer is not kept. */
    const holdsKey = (ref: SecretSlotRef, answer: RowsInAnswer) =>
      keys.use(ref, 'provider-request', (key) => {
        const text = JSON.stringify(answer);
        const plain = key.reveal();
        return [
          plain,
          JSON.stringify(plain).slice(1, -1),
          encodeURIComponent(plain),
          Buffer.from(plain).toString('base64').replace(/=+$/u, ''),
          Buffer.from(plain).toString('base64url'),
        ].some((form) => text.includes(form));
      });

    const ask = async (due: Due, ticket: Ticket): Promise<Handed> => {
      const adapter = registered.get(ticket.connector);
      if (!adapter) return { kind: 'contract', why: 'noAdapter' };
      const secret: SecretSlotRef = {
        tenantId: due.tenant_id,
        environmentId: due.environment_id,
        companyId: due.company_id,
        connectionId: due.connection_id,
        slot: ROWS_KEY_SLOT,
      };
      try {
        const { account, currency, fromDay, today, bookmark } = ticket;
        const answer = await adapter.ask(
          { account, currency, fromDay, today, bookmark },
          (operationId, query) =>
            outside!.send(adapter.definition, {
              operationId,
              correlationId: ticket.ticket,
              ...(query && { query }),
              // The connection's own service: the transport refuses its key for another.
              connection: { connectorId: ticket.connector, secret },
            }),
        );
        return (await holdsKey(secret, answer))
          ? { kind: 'contract', why: 'keyInAnswer' }
          : answer;
      } catch (error) {
        if (
          error instanceof ConnectorTransportError &&
          NOT_REACHED.has(error.code)
        )
          return { kind: 'notReached' };
        report(`OUTSIDE_ROWS_ASK_FAILED ${errorKind(error)}\n`);
        // Our own key file, not the service: it is asked again and is not to blame.
        if (/^connector\.secret/u.test(refusalOf(error)))
          return { kind: 'notReached' };
        return { kind: 'contract', why: 'unreadable' };
      }
    };

    const hand = (due: Due, ticket: string, answer: Handed) =>
      withRowsTransaction(pool, due, async (client) => {
        const { rows } = await client.query<{ told: { state: string } }>(
          'SELECT platform.outside_answer($1,$2) AS told',
          [ticket, JSON.stringify(answer)],
        );
        return rows[0]!.told.state;
      });

    const one = async (due: Due): Promise<void> => {
      for (let page = 0; page < PAGES_IN_ONE_GO; page += 1) {
        const ticket = await withRowsTransaction(
          pool,
          due,
          async (client) =>
            (
              await client.query<{ ticket: Ticket | null }>(
                'SELECT platform.outside_begin($1) AS ticket',
                [due.connection_id],
              )
            ).rows[0]!.ticket,
        );
        if (!ticket) return;
        const answer = await ask(due, ticket);
        let state: string;
        try {
          state = await hand(due, ticket.ticket, answer);
        } catch (error) {
          const said = refusalOf(error);
          // Ended or overtaken while the service answered: nothing is kept.
          if (said === 'outside.ended' || said === 'outside.ticketOver') return;
          const why = isUnreadable(error)
            ? 'unreadable'
            : /^outside\.contract: ([a-z]+)$/u.exec(said)?.[1];
          if (!why) throw error;
          state = await hand(due, ticket.ticket, { kind: 'contract', why });
        }
        if (state !== 'more') return;
      }
    };

    return {
      async poll() {
        if (!outside) return;
        const due = await withRowsTransaction(
          pool,
          null,
          async (client) =>
            (await client.query<Due>('SELECT * FROM platform.outside_due()'))
              .rows,
        );
        const services = Map.groupBy(due, ({ connector_id }) => connector_id);
        const round = async (feeds: readonly Due[]) => {
          for (const feed of feeds)
            try {
              await one(feed);
            } catch (error) {
              report(`OUTSIDE_ROWS_FAILED ${errorKind(error)}\n`);
            }
        };
        for (const [service, feeds] of services)
          if (!rounds.has(service))
            rounds.set(
              service,
              round(feeds).finally(() => rounds.delete(service)),
            );
      },
      async settled() {
        while (rounds.size) await Promise.all(rounds.values());
      },
    };
  };
}
