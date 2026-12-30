"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WAITING-STOCK-1: how long a receipt takes, and the page of it, when 500 lines
 * wait for its item beside 20,000 old reservations; and the same receipt of an
 * item nobody waits for. In a throwaway database, in no suite:
 *
 *   node --import tsx test/performance/waiting-lines.ts
 *
 * The waiting lines are copies of one the product made, each with its record,
 * written with triggers off.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_console_1 = __importDefault(require("node:console"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_process_1 = __importDefault(require("node:process"));
const pg_1 = require("pg");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
const WAITING = 500;
const RESERVATIONS = 20_000;
const RUNS = 5;
const run = (0, postgres_js_1.withEphemeralPostgres)('waiting-lines', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.withOrderingFor)()), 'waiting-lines', connection, pool);
    try {
        const { truck, bring, held } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const [busy, quiet] = [await w.item('BUSY'), await w.item('QUIET')];
        const first = await w.job('First', [[busy, '3']], true);
        const old = await w.job('Old', [[quiet, '1']], true);
        await bring(quiet, '1');
        const writer = new pg_1.Pool({ ...connection, max: 1 });
        await writer.query('SET session_replication_role = replica');
        const copy = async (type, id, changes, count) => {
            const { name } = w.table((0, part_for_record_designs_js_1.entity)(type));
            const columns = (await (0, unit_stock_world_js_1.writableColumns)(pool, name)).split(',');
            await writer.query(`INSERT INTO ${name} (${columns.join(', ')})
           SELECT ${columns.map((c) => changes[c.replaceAll('"', '')] ?? `r.${c}`).join(', ')}
             FROM ${name} r CROSS JOIN generate_series(1, ${String(count)}) g WHERE r.record_id = $1`, [id]);
        };
        const uuid = (seed) => `md5('${seed}' || g)::uuid`;
        const parent = w
            .table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`))
            .link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`));
        await copy(part_for_record_designs_js_1.JOB, first.recordId, { record_id: uuid('job') }, WAITING - 1);
        await copy(`${part_for_record_designs_js_1.JOB}_lines`, first.lines[0], { record_id: uuid('line'), [parent]: uuid('job') }, WAITING - 1);
        const reservation = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
        const at = (name) => reservation.column((0, part_for_record_designs_js_1.field)(`reservation_${name}`));
        const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${reservation.name} WHERE ${at('held_for_line')} = $1`, [old.lines[0]]);
        await copy('reservation', rows[0].id, {
            record_id: uuid('hold'),
            [at('number')]: `'H-' || g || ' from 0000abcd'`,
            [at('state')]: `'northstar.app:option.reservation_state_released'`,
        }, RESERVATIONS);
        await writer.end();
        await pool.query('ANALYZE');
        const timed = async (what, run) => {
            const times = [];
            for (let k = 0; k < RUNS; k += 1) {
                const started = node_perf_hooks_1.performance.now();
                await run();
                times.push(Math.round(node_perf_hooks_1.performance.now() - started));
            }
            times.sort((a, b) => a - b);
            node_console_1.default.log(`${what}: median ${String(times[2])} ms, slowest ${String(times.at(-1))} ms`);
        };
        const receipts = async (item) => {
            const ready = [];
            for (let k = 0; k < RUNS; k += 1)
                ready.push(await truck(item, '1'));
            return ready;
        };
        const [none, many] = [await receipts(quiet), await receipts(busy)];
        const last = many.at(-1);
        await timed('A receipt nobody waits for', () => w.receive(none.pop()));
        await timed(`A receipt ${String(WAITING)} lines wait for`, () => w.receive(many.pop()));
        strict_1.default.deepEqual(await held(first), [3]);
        await timed('What an arrival held, for its page', () => w.runtime.entry.run(w.manager, (view) => w.runtime.orderedFor.forArrival(view, agent_world_js_1.COMPANY, {
            entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL),
            recordId: last,
        })));
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
run.catch((error) => {
    node_console_1.default.error(error);
    node_process_1.default.exitCode = 1;
});
