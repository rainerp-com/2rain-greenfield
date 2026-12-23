import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import type { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';

/** OWNER-DISTRIBUTION-1: what the Inventory value page states for one item,
 * and the same page after one read (or the company's stock accounting
 * routes) is taken away. Whatever is taken away is put back. */
export function inventoryValueReader({
  runtime,
  pool,
  ns,
  item,
}: {
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>;
  pool: Pool;
  ns: string;
  item: string;
}) {
  const values = async () => {
    const result = await runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => {
        const query = registeredSemanticQueryFromPinnedView(
          view,
          ns + 'query.inventory_value_get',
        )!;
        return runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: item,
            includeArchived: false,
            [query.legalEntityScope!.operand.parameterId]: COMPANY,
          },
        });
      },
    );
    return result.records[0]!.values;
  };
  const shown = async () => {
    const row = await values();
    return ['inventory_value', 'average_cost', 'unvalued_quantity'].map(
      (metric) => row[ns + 'metric.' + metric],
    );
  };
  const without = async (permission: string, check: () => Promise<void>) => {
    const { rows } = await pool.query<{ grant: string }>(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE permission_id=$1 AND revoked_at IS NULL RETURNING ctid::text AS grant`,
      [ns + 'permission.' + permission],
    );
    assert.ok(rows.length, 'nobody held ' + permission);
    try {
      await check();
    } finally {
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
          WHERE permission_id=$1 AND ctid=ANY($2::tid[])`,
        [ns + 'permission.' + permission, rows.map((row) => row.grant)],
      );
    }
  };
  // Publishing any design leaves the company with no enabled stock action
  // until the owner enables them again. The rows are immutable, so the
  // superuser sets them aside past the trigger.
  const withoutRoutes = async (check: () => Promise<void>) => {
    const aside = async (sql: string) => {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query("SET LOCAL session_replication_role='replica'");
        await db.query(sql);
        await db.query('COMMIT');
      } finally {
        db.release(true);
      }
    };
    await aside(`CREATE TABLE public.routes_aside AS SELECT * FROM platform.stock_document_routes;
      DELETE FROM platform.stock_document_routes`);
    try {
      await check();
    } finally {
      await aside(`INSERT INTO platform.stock_document_routes SELECT * FROM public.routes_aside;
        DROP TABLE public.routes_aside`);
    }
  };
  /** What the page says of freight and other charges in the value. */
  const coverage = async () =>
    String((await values())[ns + 'metric.landed_cost_coverage']);
  return { coverage, shown, without, withoutRoutes };
}
