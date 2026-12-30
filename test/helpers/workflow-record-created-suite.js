"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.occurrences = exports.claim = exports.store = exports.probeAction = exports.trigger = exports.appointmentName = exports.appointment = exports.NS = void 0;
exports.withMigrated = withMigrated;
exports.governed = governed;
exports.occurrenceDispositions = occurrenceDispositions;
exports.withScopedWorker = withScopedWorker;
const node_crypto_1 = require("node:crypto");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const postgres_js_1 = require("../helpers/postgres.js");
exports.NS = 'northstar.app';
exports.appointment = `${exports.NS}:entity.custom_appointment`;
exports.appointmentName = `${exports.NS}:field.custom_appointment_name`;
exports.trigger = schemas_js_1.RecordCreatedTriggerSchema.parse({
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: exports.appointment,
});
async function withMigrated(label, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(label, async ({ pool }) => {
        const { loadMigrations, runMigrations } = await import('../../packages/postgres-provider/src/migrations.js');
        const client = await pool.connect();
        try {
            await runMigrations(client, await loadMigrations('db/migrations'));
            await client.query(`CREATE TABLE north_star_module.workflow_probe (
        tenant_id uuid, environment_id uuid, legal_entity_id uuid, record_id uuid,
        PRIMARY KEY (tenant_id, environment_id, legal_entity_id, record_id))`);
            await run(client);
        }
        finally {
            client.release();
        }
    });
}
exports.probeAction = 'northstar.test:operation.probe_create';
async function governed(client, action) {
    const tenant = (0, node_crypto_1.randomUUID)();
    await client.query('BEGIN');
    await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
            set_config('north_star.environment_id', $1, true),
            set_config('north_star.request_id', $2, true),
            set_config('north_star.creation_action', $3, true)`, [tenant, (0, node_crypto_1.randomUUID)(), action ?? '']);
    return tenant;
}
const store = (client, tenant, company, ids) => client.query(`INSERT INTO north_star_module.workflow_probe
     SELECT $1::uuid, $1::uuid, $2::uuid, unnest($3::uuid[])`, [tenant, company, ids]);
exports.store = store;
const claim = (client, company, ids) => client.query(`SELECT north_star_internal.record_creations('workflow_probe', 'record_id',
       'northstar.test:entity.probe', $1::uuid, $2::uuid[])`, [company, ids]);
exports.claim = claim;
const occurrences = async (client, tenant) => (await client.query(`SELECT record_id, company_id FROM platform.record_creation_occurrences
        WHERE tenant_id = $1 ORDER BY record_id, company_id`, [tenant])).rows;
exports.occurrences = occurrences;
async function occurrenceDispositions(pool, tenantId, records) {
    return (await pool.query(`SELECT c.record_id, d.disposition
         FROM platform.record_creation_occurrences AS c
         LEFT JOIN platform.workflow_record_dispositions AS d USING (tenant_id, environment_id, occurrence_id)
        WHERE c.tenant_id = $1 AND c.record_id = ANY($2::uuid[]) ORDER BY c.record_id`, [tenantId, records])).rows.map((r) => [r.record_id, r.disposition]);
}
async function withScopedWorker(workerPool, scope, run) {
    const client = await workerPool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`, [scope.tenant_id, scope.environment_id]);
        const result = await run(client);
        await client.query('ROLLBACK');
        return result;
    }
    finally {
        client.release();
    }
}
