"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PART-FOR-JOB-1: what the page of a record with 40 lines and of an order with
 * 100 lines read of what is ordered for them, with 10,000 other open orders and
 * 100,000 other reservations, and what a write of one line looks up. In a
 * throwaway database, in no suite; about a minute, most of it the set-up:
 *
 *   node --import tsx test/performance/ordered-for-lines.ts
 *
 * The 10,000 orders are copies of one that the product made, written with
 * triggers off; each names a line of a record of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_console_1 = __importDefault(require("node:console"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_process_1 = __importDefault(require("node:process"));
const pg_1 = require("pg");
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const RELEASED = 'northstar.app:option.reservation_state_released';
const OPEN_ORDERS = 10_000;
const RESERVATIONS = 100_000;
const RUNS = 7;
const run = (0, postgres_js_1.withEphemeralPostgres)('ordered-for-lines', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.withOrderingFor)(), 'ordered-for-lines', connection, pool);
    const reader = new pg_1.Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 4,
    });
    try {
        const items = await Promise.all(Array.from({ length: 40 }, (_, k) => w.item(`P-${String(k)}`)));
        const big = await w.job('Forty lines', items.map((item) => [item, '5']));
        const others = [];
        for (let k = 0; k < 60; k += 1)
            others.push(await w.job(`Job ${String(k)}`, [[items[k % 40], '2']]));
        const order = await w.order('A hundred lines', [
            ...big.lines.map((line, k) => ({
                item: items[k],
                quantity: '3',
                for: line,
            })),
            ...others.map(({ lines }, k) => ({
                item: items[k % 40],
                quantity: '2',
                for: lines[0],
            })),
        ]);
        const one = await w.order('Copied', [{ item: items[0], quantity: '1' }]);
        // One new row a copy: its own identity, and its own record's line.
        const writer = new pg_1.Pool({ ...connection, max: 1 });
        writer.on('error', () => undefined);
        await writer.query('SET session_replication_role = replica');
        const copy = async (type, id, changes, count = OPEN_ORDERS) => {
            const { name } = w.table((0, part_for_record_designs_js_1.entity)(type));
            const columns = (await (0, unit_stock_world_js_1.writableColumns)(pool, name)).split(',');
            await writer.query(`INSERT INTO ${name} (${columns.join(', ')})
           SELECT ${columns.map((c) => changes[c.replaceAll('"', '')] ?? `r.${c}`).join(', ')}
             FROM ${name} r CROSS JOIN generate_series(1, ${String(count)}) g WHERE r.record_id = $1`, [id]);
        };
        const lines = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`));
        const uuid = (seed) => `md5('${seed}' || g)::uuid`;
        await copy(part_for_record_designs_js_1.ORDER, one.recordId, { record_id: uuid('order') });
        await copy(`${part_for_record_designs_js_1.ORDER}_lines`, one.lines[0], {
            record_id: uuid('line'),
            [lines.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_parent`))]: uuid('order'),
            [lines.link((0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB))]: uuid('needed'),
        });
        // One hold of 3 of the first item, and copies of it for other lines: one
        // in ten is live, at a place of its own, the others were let go.
        await w.receive(await w.arrival('Truck', order.recordId, [
            {
                item: items[0],
                quantity: '3',
                origin: order.lines[0],
                cost: '1',
            },
        ]));
        const reservation = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
        const at = (name) => reservation.column((0, part_for_record_designs_js_1.field)(`reservation_${name}`));
        const held = await pool.query(`SELECT record_id::text AS id FROM ${reservation.name} WHERE ${at('held_for_line')} = $1`, [big.lines[0]]);
        strict_1.default.equal(held.rows.length, 1);
        await copy('reservation', held.rows[0].id, {
            record_id: uuid('hold'),
            [at('number')]: `'H-' || g`,
            [at('held_for_record')]: `${uuid('record')}::text`,
            [at('held_for_line')]: `${uuid('needed')}::text`,
            [at('location_id')]: `${uuid('place')}::text`,
            [at('state')]: `CASE WHEN g % 10 = 0 THEN r.${at('state')} ELSE '${RELEASED}' END`,
        }, RESERVATIONS);
        await writer.end();
        await pool.query('ANALYZE');
        const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)).name}`);
        strict_1.default.ok(rows[0].n > OPEN_ORDERS);
        const orderedFor = (0, ordered_for_read_js_1.orderedForRead)(w.runtime.queryGateway, reader);
        const measure = async (what, read) => {
            const times = [];
            for (let run = 0; run < RUNS; run += 1) {
                const started = node_perf_hooks_1.performance.now();
                await w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => read(view)));
                times.push(Math.round(node_perf_hooks_1.performance.now() - started));
            }
            node_console_1.default.log(`${what}: median ${String(times.toSorted((a, b) => a - b)[3])} ms, slowest ${String(Math.max(...times))} ms`);
            strict_1.default.ok(Math.max(...times) < 1000, `${what} takes over a second`);
        };
        // What a write of one line asks for its holds: the table has no index
        // over it (the record says why), so this is a scan of all of them.
        const { rows: plan } = await pool.query(`EXPLAIN ANALYZE SELECT record_id FROM ${reservation.name}
          WHERE tenant_id = $1 AND environment_id = $2 AND ${at('held_for_line')} = $3
            AND ${reservation.link((0, part_for_record_designs_js_1.relation)('reservation_order_line'))} IS NULL
            AND ${at('state')} = $4 AND archived_at IS NULL`, [
            ...w.scope.slice(0, 2),
            big.lines[0],
            'northstar.app:option.reservation_state_active',
        ]);
        node_console_1.default.log('The holds of one line:', plan
            .map((row) => row['QUERY PLAN'].trim())
            .filter((line) => /Scan|Execution/u.test(line))
            .join('; '));
        const job = { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), recordId: big.recordId };
        await measure('A record of 40 lines', async (view) => {
            const page = await orderedFor.forRecord(view, agent_world_js_1.COMPANY, job);
            strict_1.default.ok(page?.status === 'ready' && page.lines.length === 40);
            strict_1.default.equal(page.lines[1].toOrder, '2');
            strict_1.default.equal(page.lines[0].held, '3');
        });
        await measure('An order of 100 lines for 61 records', async (view) => {
            const page = await orderedFor.forOrder(view, agent_world_js_1.COMPANY, {
                entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
                recordId: order.recordId,
            });
            strict_1.default.ok(page?.status === 'ready' && page.lines.length === 100);
            strict_1.default.deepEqual(page.lines.map((line) => line.says.kind), page.lines.map((_, k) => (k === 0 ? 'done' : 'waits')));
        });
        await measure('A form filled for 40 lines', async (view) => {
            const form = await orderedFor.offer(view, agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), job);
            strict_1.default.equal(form?.lines.length, 40);
        });
        await measure('The question at save, 40 lines', async (view) => {
            const { extras } = await orderedFor.beyond(view, agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), {}, big.lines.map((line, k) => ({
                lineId: null,
                values: {
                    [(0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB)]: line,
                    [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)]: items[k],
                    [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`)]: '3',
                },
            })));
            strict_1.default.equal(extras.length, 40);
        });
    }
    finally {
        await reader.end();
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
run.catch((error) => {
    node_console_1.default.error(error);
    node_process_1.default.exitCode = 1;
});
