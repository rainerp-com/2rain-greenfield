/**
 * HOLDS-HOME-1: reads the tests of the holds share. What the database holds is
 * read as its owner; the check and the rebuild run as the processes that run
 * them for a business.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

import pg from 'pg';

import { PostgresModuleStorageMaterializer } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY } from '../agent/agent-world.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import { entity, field, ns } from './part-for-record-designs.js';
import { withoutBuiltInOrders } from './without-built-in-orders.js';

/** The shipped application without its sales module, the holds kept. */
export const withoutSales = () =>
  withoutBuiltInOrders(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Record<string, unknown>,
    ['sales'],
  ).authored;

export interface Finding {
  readonly armId: string;
  readonly code: string;
  readonly severity: string;
}
interface Report {
  readonly outcome: string;
  readonly findings: Finding[];
  readonly arms: readonly {
    readonly armId: string;
    readonly subjectIds: readonly string[];
  }[];
}

/** The stock check, as an operator runs it for one company. */
export async function checkStock(
  w: Pick<PartForRecordWorld, 'runtime' | 'world'>,
  connection: pg.PoolConfig,
): Promise<Report> {
  const { tenantId, environmentId, principalId } = w.runtime.identity;
  const url = `postgresql://north_star_runtime@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/reconcile-inventory.ts',
      tenantId,
      environmentId,
      principalId,
      COMPANY,
    ],
    { env: { ...process.env, DATABASE_URL: url } },
  ).catch((error: unknown) => {
    // It prints its report on exit 2 (discrepant) or 3 (indeterminate) too.
    const printed = (error as { stdout?: string }).stdout;
    if (printed?.trim()) return { stdout: printed };
    throw error;
  });
  return JSON.parse(stdout.trim().split('\n').at(-1)!) as Report;
}

/** The rebuild of what is left of each hold; how many facts it wrote. */
export async function rebuildHolds(
  w: Pick<PartForRecordWorld, 'runtime'>,
  connection: pg.PoolConfig,
): Promise<number> {
  const as = (user: string) => new pg.Pool({ ...connection, user, max: 2 });
  const pools = [
    as('north_star_module_materializer'),
    as('north_star_module_runtime'),
  ] as const;
  try {
    return await new PostgresModuleStorageMaterializer(
      ...pools,
    ).rebuildFulfillmentProjections(
      await new AuthenticatedRequestEntryAdapter(() =>
        Promise.resolve(w.runtime.identity),
      ).enter({}),
    );
  } finally {
    await Promise.all(pools.map((pool) => pool.end()));
  }
}

/** Every hold ever made for a line, with its state and what is left of it. */
export async function holdRows(
  w: Pick<PartForRecordWorld, 'table'>,
  pool: pg.Pool,
  line: string,
) {
  const hold = w.table(entity('reservation'));
  const balance = w.table(entity('reservation_balance'));
  const column = (name: string) => hold.column(field(`reservation_${name}`));
  const { rows } = await pool.query<{
    id: string;
    state: string;
    quantity: string;
    left: string;
  }>(
    `SELECT h.record_id::text AS id,
            replace(h.${column('state')}, $2, '') AS state,
            trim_scale(h.${column('quantity')})::text AS quantity,
            trim_scale(b.${balance.column(field('reservation_balance_remaining_quantity'))})::text AS left
       FROM ${hold.name} h JOIN ${balance.name} b
         ON b.${balance.link(`${ns}relation.reservation_balance_reservation`)} = h.record_id
      WHERE h.${column('held_for_line')} = $1
      ORDER BY 2, 3`,
    [line, `${ns}option.reservation_state_`],
  );
  return rows;
}
