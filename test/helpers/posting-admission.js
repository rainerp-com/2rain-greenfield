"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.liveAdmission = liveAdmission;
async function liveAdmission(service, context) {
    const pool = Reflect.get(service, 'pool');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true),
              set_config('north_star.principal_id', $3, true)`, [context.tenantId, context.environmentId, context.principalId]);
        const result = await client.query(`SELECT pointer_id, fence FROM platform.active_release_pointers
        WHERE tenant_id = $1 AND environment_id = $2`, [context.tenantId, context.environmentId]);
        await client.query('COMMIT');
        const row = result.rows[0];
        if (!row)
            throw new Error('no active release pointer to admit under');
        return { pointerId: row.pointer_id, fence: Number(row.fence) };
    }
    catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
    }
    finally {
        client.release();
    }
}
