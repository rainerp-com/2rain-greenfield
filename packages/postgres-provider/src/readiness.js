import pg from 'pg';
import { assertZoneDataCurrent, } from './zone-data-guard.js';
export function createPostgresReadinessProbe(config) {
    const pool = new pg.Pool({
        connectionString: config.connectionString,
        connectionTimeoutMillis: config.connectionTimeoutMillis ?? 500,
        max: 1,
    });
    let closed = false;
    pool.on('error', () => {
        // A dependency loss is reported by the next explicit readiness check.
    });
    return Object.freeze({
        check: async () => {
            if (closed)
                throw new Error('PostgreSQL readiness probe is closed');
            const client = await pool.connect();
            try {
                await client.query('SELECT 1');
                // TIME-ZONE-DATA-1: Node and PostgreSQL carry current zone data.
                return { zoneData: await assertZoneDataCurrent(client) };
            }
            finally {
                client.release();
            }
        },
        close: async () => {
            if (closed)
                return;
            closed = true;
            await pool.end();
        },
    });
}
