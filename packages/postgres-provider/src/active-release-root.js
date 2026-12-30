import { servingPointersSql } from './verified-release-generation.js';
import pg from 'pg';
import { readCustomizationLineage } from './customization-lineage.js';
export async function readActiveRelease(options) {
    const pool = new pg.Pool({
        connectionString: options.databaseUrl,
        connectionTimeoutMillis: 5000,
        max: 1,
    });
    pool.on('error', () => undefined);
    try {
        const present = await pool.query(`SELECT to_regclass('platform.active_release_pointers') IS NOT NULL
              AND to_regclass('platform.tenant_releases') IS NOT NULL
              AND to_regclass('platform.tenants') IS NOT NULL
              AND to_regclass('platform.environments') IS NOT NULL AS ready`);
        if (present.rows[0]?.ready !== true)
            return null;
        const result = await pool.query(`SELECT pointer.tenant_id, pointer.environment_id, pointer.release_id, pointer.fence
         FROM platform.tenants AS tenant
         JOIN platform.environments AS env ON env.tenant_id = tenant.id AND env.slug = $2
         JOIN ${servingPointersSql} AS pointer ON pointer.tenant_id = tenant.id AND pointer.environment_id = env.id
        WHERE tenant.slug = $1 AND pointer.release_id IS NOT NULL`, [options.tenantSlug, options.environmentSlug ?? 'production']);
        const pointer = result.rows[0];
        if (!pointer)
            return null;
        const chain = await readCustomizationLineage(pool, {
            tenantId: pointer.tenant_id,
            environmentId: pointer.environment_id,
            releaseId: pointer.release_id,
            beforeFence: String(BigInt(pointer.fence) + 1n),
        });
        return {
            releaseRoot: chain[0].content_hash,
            customized: chain[0].provenance === 'tenantAuthored',
            baseReleaseRoot: chain.at(-1).content_hash,
        };
    }
    finally {
        await pool.end();
    }
}
