"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.twoSessions = twoSessions;
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:timers/promises");
/** Two presses in a forced order, and how often PostgreSQL ended one of two
 * that waited for each other. */
function twoSessions(pool) {
    const waits = async (n) => {
        for (let i = 0;; i += 1) {
            const { rows } = await pool.query(`SELECT wait_event AS on FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY 1`);
            if (rows.length >= n)
                return rows.map((r) => r.on);
            strict_1.default.ok(i < 400, `only ${String(rows.length)} sessions queued`);
            await (0, promises_1.setTimeout)(25);
        }
    };
    return {
        /** `first` runs until it writes to `table`; `second` starts then. */
        inOrder: async (table, first, second, 
        /** While both wait. */
        meanwhile) => {
            const blocker = await pool.connect();
            const both = [];
            let queued = [];
            try {
                await blocker.query('BEGIN');
                await blocker.query(`LOCK TABLE ${table} IN SHARE MODE`);
                both.push(first());
                await waits(1);
                both.push(second());
                queued = await waits(2);
                await meanwhile?.();
                await blocker.query('COMMIT');
            }
            catch (error) {
                await blocker.query('ROLLBACK').catch(() => undefined);
                throw error;
            }
            finally {
                blocker.release();
                await Promise.allSettled(both);
            }
            await Promise.all(both);
            return queued;
        },
        deadlocks: async () => Number((await pool.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()')).rows[0].n),
    };
}
