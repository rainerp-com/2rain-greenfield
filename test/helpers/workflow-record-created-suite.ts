import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { RecordCreatedTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

export const NS = 'northstar.app';
export const appointment = `${NS}:entity.custom_appointment`;
export const appointmentName = `${NS}:field.custom_appointment_name`;
export const trigger = RecordCreatedTriggerSchema.parse({
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId: appointment,
});

export /** One migrated database for the schema-level proofs; each test isolates one check. */
async function withMigrated(
  label: string,
  run: (client: pg.PoolClient) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(label, async ({ pool }) => {
    const { loadMigrations, runMigrations } =
      await import('../../packages/postgres-provider/src/migrations.js');
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      await client.query(`CREATE TABLE north_star_module.workflow_probe (
        tenant_id uuid, environment_id uuid, legal_entity_id uuid, record_id uuid,
        PRIMARY KEY (tenant_id, environment_id, legal_entity_id, record_id))`);
      await run(client);
    } finally {
      client.release();
    }
  });
}

export const probeAction = 'northstar.test:operation.probe_create';
export async function governed(
  client: pg.PoolClient,
  action: string | null,
): Promise<string> {
  const tenant = randomUUID();
  await client.query('BEGIN');
  await client.query(
    `SELECT set_config('north_star.tenant_id', $1, true),
            set_config('north_star.environment_id', $1, true),
            set_config('north_star.request_id', $2, true),
            set_config('north_star.creation_action', $3, true)`,
    [tenant, randomUUID(), action ?? ''],
  );
  return tenant;
}
export const store = (
  client: pg.PoolClient,
  tenant: string,
  company: string,
  ids: string[],
) =>
  client.query(
    `INSERT INTO north_star_module.workflow_probe
     SELECT $1::uuid, $1::uuid, $2::uuid, unnest($3::uuid[])`,
    [tenant, company, ids],
  );
export const claim = (client: pg.PoolClient, company: string, ids: string[]) =>
  client.query(
    `SELECT north_star_internal.record_creations('workflow_probe', 'record_id',
       'northstar.test:entity.probe', $1::uuid, $2::uuid[])`,
    [company, ids],
  );
export const occurrences = async (client: pg.PoolClient, tenant: string) =>
  (
    await client.query<{ record_id: string; company_id: string }>(
      `SELECT record_id, company_id FROM platform.record_creation_occurrences
        WHERE tenant_id = $1 ORDER BY record_id, company_id`,
      [tenant],
    )
  ).rows;

export async function occurrenceDispositions(
  pool: pg.Pool,
  tenantId: string,
  records: readonly string[],
) {
  return (
    await pool.query<{ record_id: string; disposition: string | null }>(
      `SELECT c.record_id, d.disposition
         FROM platform.record_creation_occurrences AS c
         LEFT JOIN platform.workflow_record_dispositions AS d USING (tenant_id, environment_id, occurrence_id)
        WHERE c.tenant_id = $1 AND c.record_id = ANY($2::uuid[]) ORDER BY c.record_id`,
      [tenantId, records],
    )
  ).rows.map((r) => [r.record_id, r.disposition]);
}

export async function withScopedWorker<T>(
  workerPool: pg.Pool,
  scope: { tenant_id: string; environment_id: string },
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await workerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    const result = await run(client);
    await client.query('ROLLBACK');
    return result;
  } finally {
    client.release();
  }
}
