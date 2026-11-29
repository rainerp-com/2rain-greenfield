import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier, type Pool } from 'pg';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  h,
  l,
  NS,
  PARENT,
  rentalApplication,
  rentalContractAuthored,
  type RentalOptions,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

export /** "0.50" and "0.5" are one value; compare canonical spellings. */
const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
export const outcome = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) => JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );

export /** The module table holding one record (physical names are hashed). */
async function tableHolding(pool: Pool, recordId: string): Promise<string> {
  const tables = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
  );
  for (const { table_name } of tables.rows) {
    const hit = await pool.query(
      `SELECT 1 FROM north_star_module.${escapeIdentifier(table_name)} WHERE record_id = $1`,
      [recordId],
    );
    if (hit.rowCount) return table_name;
  }
  throw new Error(`no module table holds ${recordId}`);
}

export /**
 * The database's detected-deadlock count. With `previous`, it waits out the
 * statistics flush (backends report within ten seconds of going idle) and
 * returns as soon as the count moves, or the unchanged count after 12 s.
 */
async function deadlocks(pool: Pool, previous?: number): Promise<number> {
  const read = async () => {
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_stat_clear_snapshot()');
      const result = await client.query<{ n: string }>(
        `SELECT deadlocks::text AS n FROM pg_stat_database
          WHERE datname = current_database()`,
      );
      return Number(result.rows[0]?.n ?? 0);
    } finally {
      client.release();
    }
  };
  if (previous === undefined) return read();
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const count = await read();
    if (count !== previous) return count;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return read();
}

export /** Wait until at least `count` sessions of this database wait on a lock. */
async function lockWaiters(pool: Pool, count: number): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const waiting = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if ((waiting.rows[0]?.n ?? 0) >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`fewer than ${String(count)} sessions waited on a lock`);
}

export async function withRental(
  label: string,
  options: RentalOptions,
  run: (
    world: AgentWorld,
    pool: Pool,
    install: { databaseUrl: string; compiledApplication: unknown },
  ) => Promise<void>,
) {
  await withEphemeralPostgres(
    label,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      // Installing runs release verification on the declaring release.
      const compiledApplication = rentalApplication(
        rentalContractAuthored(options),
      );
      const runtime = await startRuntime(databaseUrl, label, {
        compiledApplication,
      }).catch((error: unknown) =>
        assert.fail(
          `a declaring release failed to install: ${String(
            (error as { code?: string }).code,
          )} ${(error as Error).message}`,
        ),
      );
      try {
        await run(worldOver(runtime, String(connection.database)), pool, {
          databaseUrl,
          compiledApplication,
        });
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

export function arrange(world: AgentWorld, shared = false) {
  const scope = (company: string) => (shared ? {} : { legalEntityId: company });
  const contract = async (
    company: string = COMPANY,
    currency = 'USD',
    name = 'Spring hire',
  ) => {
    const created = await world.invoke('custom_rental_contract_create', {
      recordId: randomUUID(),
      ...scope(company),
      values: { [h('name')]: name, [h('currency')]: currency },
    });
    assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
    return created.readBack!;
  };
  let number = 0;
  const line = (
    parent: string,
    values: Record<string, string>,
    company: string = COMPANY,
  ) =>
    world.invoke('custom_rental_contract_lines_create', {
      recordId: randomUUID(),
      ...scope(company),
      values: {
        [l('line_number')]: String(++number),
        [l('item')]: 'Excavator',
        ...Object.fromEntries(
          Object.entries(values).map(([local, value]) => [l(local), value]),
        ),
      },
      relations: { [PARENT]: parent },
    });
  const lifecycle = (
    verb: 'archive' | 'restore' | 'update',
    record: { recordId: string; revision: number },
    patch?: Record<string, string>,
  ) =>
    world.invoke(`custom_rental_contract_lines_${verb}`, {
      recordId: record.recordId,
      expectedRevision: record.revision,
      ...(patch
        ? {
            patch: Object.fromEntries(
              Object.entries(patch).map(([local, value]) => [l(local), value]),
            ),
          }
        : {}),
    });
  /** A get as the demo manager, in one company's scope (owned records). */
  const get = (
    local: string,
    recordId: string,
    company: string | null = shared ? null : COMPANY,
  ) =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.${local}_get`,
          arguments: {
            recordId,
            ...(company
              ? { [`${NS}:parameter.${local}_get_legal_entity_scope`]: company }
              : {}),
          },
        }),
    );
  const read = async (recordId: string) => {
    const result = await get('custom_rental_contract_lines', recordId);
    assert.equal(result.records.length, 1, JSON.stringify(result));
    return result.records[0]!;
  };
  const header = async (recordId: string, company?: string | null) => {
    const result = await get('custom_rental_contract', recordId, company);
    assert.equal(result.records.length, 1, JSON.stringify(result));
    return result.records[0]!;
  };
  return { contract, line, lifecycle, read, header, get };
}
