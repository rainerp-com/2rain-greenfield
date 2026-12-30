"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-316 (estimate 124 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const erp_process_js_1 = require("../helpers/erp-process.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
// BATCH-249G (F6): a database backend the server holds is terminated (a
// database restart, an administrator, a failover) -- once while it is idle in
// the pool and once while a request is using it. The ERP process lives, the
// request using it fails, and the next request works. Before, a connection
// checked out of the pool had no `error` listener: pg emits `error` on a
// client whose backend dies, and an unhandled `error` event ends the process.
function databaseUrl(pool) {
    const o = pool.options;
    return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}
(0, node_test_1.default)('BATCH-249G (F6): a terminated database backend, idle or busy, never ends the ERP process; the next request works', { timeout: 600_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const server = await (0, erp_process_js_1.startErpProcess)(databaseUrl(fixture.pool), 'order-entry');
        const alive = () => server.child.exitCode === null && server.child.signalCode === null;
        const home = async () => (await fetch(server.baseUrl)).status;
        const serverBackends = async (state) => (await fixture.pool.query(`SELECT pid FROM pg_stat_activity
              WHERE usename LIKE 'north_star%' AND state = $1
                AND application_name = '' AND pid <> pg_backend_pid()
                AND client_port IS NOT NULL`, [state])).rows.map((row) => row.pid);
        try {
            strict_1.default.equal(await home(), 200);
            // Idle: every idle connection of the ERP's pools is terminated.
            const idle = await serverBackends('idle');
            strict_1.default.ok(idle.length > 0, 'the server holds no idle connection');
            for (const pid of idle)
                await fixture.pool.query('SELECT pg_terminate_backend($1)', [pid]);
            await new Promise((resolve) => setTimeout(resolve, 500));
            strict_1.default.ok(alive(), `an idle backend's end ended the process:\n${server.output().slice(-2000)}`);
            strict_1.default.equal(await home(), 200, 'the next request failed');
            // Busy: a request waits on a lock the test holds; its backend ends.
            const holder = await fixture.pool.connect();
            try {
                await holder.query('BEGIN');
                await holder.query('LOCK TABLE platform.current_policy_epochs IN ACCESS EXCLUSIVE MODE');
                const waiting = fetch(server.baseUrl).then((response) => response.status, () => 0);
                let pids = [];
                for (let i = 0; i < 300 && pids.length === 0; i++) {
                    await new Promise((resolve) => setTimeout(resolve, 100));
                    pids = (await fixture.pool.query(`SELECT pid FROM pg_stat_activity
                  WHERE wait_event_type = 'Lock' AND usename LIKE 'north_star%'`)).rows.map((row) => row.pid);
                }
                strict_1.default.ok(pids.length > 0, 'no request waited on the lock');
                for (const pid of pids)
                    await fixture.pool.query('SELECT pg_terminate_backend($1)', [pid]);
                await holder.query('ROLLBACK');
                const status = await waiting;
                strict_1.default.notEqual(status, 0, 'the busy request got no answer');
            }
            finally {
                await holder.query('ROLLBACK').catch(() => undefined);
                holder.release();
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
            strict_1.default.ok(alive(), `a busy backend's end ended the process:\n${server.output().slice(-2000)}`);
            strict_1.default.equal(await home(), 200, 'the next request failed');
        }
        finally {
            await server.kill();
        }
    });
});
