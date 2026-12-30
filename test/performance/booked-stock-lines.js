"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKED-STOCK-1: what live bookings add to posting one slip of 100 lines, each
 * of which takes stock away. In a throwaway database, in no suite. The timing is
 * half a minute; making the database and its release takes a minute and a half:
 *
 *   node --import tsx test/performance/booked-stock-lines.ts
 *
 * The slip is a stock transfer of 100 items. Every booking is a unit that is out
 * with somebody (the costliest kind: each has a stored hand-over to read), of
 * another item at another place, so nothing is refused. One is handed over by the
 * product; the others are copies of its rows, written with triggers off.
 */
const node_crypto_1 = require("node:crypto");
const node_console_1 = __importDefault(require("node:console"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_process_1 = __importDefault(require("node:process"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const LINES = 100;
const BOOKINGS = [1, 10, 200, 1000];
const RUNS = 3;
async function each(items, work) {
    for (let at = 0; at < items.length; at += 8)
        await Promise.all(items.slice(at, at + 8).map(work));
}
const run = (0, agent_world_js_1.withAgentWorlds)('booked-stock-lines', async (worlds) => {
    const world = await worlds.fresh('booked-stock-lines', (0, unit_stock_fixture_js_1.costedUnitStock)().release);
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
        const [shelf, van] = [await u.location('Shelf'), await u.location('Van')];
        const items = Array.from({ length: LINES }, () => (0, node_crypto_1.randomUUID)());
        await each(items, (recordId) => world.invoke('item_create', {
            recordId,
            values: {
                [`${agent_world_js_1.NS}:field.item_sku`]: `P-${recordId.slice(0, 8)}`,
                [`${agent_world_js_1.NS}:field.item_name`]: 'Part',
                [`${agent_world_js_1.NS}:field.item_description`]: null,
                [`${agent_world_js_1.NS}:field.item_base_unit`]: 'EA',
                [`${agent_world_js_1.NS}:field.item_price_cad`]: '25',
            },
            relations: {},
        }));
        const lineTable = u.table('inventory_transaction_line');
        const lineColumns = await (0, unit_stock_world_js_1.writableColumns)(admin, lineTable);
        const column = (field) => u.storage.entities
            .find((e) => e.entityId === `${agent_world_js_1.NS}:entity.inventory_transaction_line`)
            .columns.find((c) => c.canonicalFieldId ===
            `${agent_world_js_1.NS}:field.inventory_transaction_line_${field}`).physicalName;
        /** One stock document of 100 lines; the answer is the time to post it. */
        const slip = async (type, from, quantity) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const now = new Date().toISOString();
            await world.create('inventory_transaction', {
                actor_id: 'perf',
                recorded_at: now,
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
                effective_at: now,
                reason_code: 'PERF',
                reason_narrative: 'Timing',
                type: `${agent_world_js_1.NS}:option.inventory_transaction_type_${type}`,
            }, {}, recordId);
            const line = await world.create('inventory_transaction_line', {
                from_location_id: from,
                to_location_id: from === null ? shelf : van,
                item_id: items[0],
                line_number: '1',
                quantity,
                unit_id: 'EA',
            }, { transaction: recordId });
            // The other lines are copies of the first: only the posting is timed.
            await admin.query(`INSERT INTO ${lineTable} (${lineColumns}) SELECT ${lineColumns} FROM
          (SELECT (jsonb_populate_record(r,jsonb_build_object('record_id',gen_random_uuid(),$2::text,i.item,$3::text,i.n))).*
             FROM ${lineTable} r,unnest($4::text[]) WITH ORDINALITY i(item,n) WHERE r.record_id=$1 AND i.n>1) copies`, [line.recordId, column('item_id'), column('line_number'), items]);
            const { revision } = await world.read('inventory_transaction', recordId);
            const start = node_perf_hooks_1.performance.now();
            const posted = await world.invoke('inventory_transaction_post', {
                recordId,
                expectedRevision: revision,
            });
            if (posted.outcome !== 'succeeded')
                throw new Error(posted.outcome);
            return node_perf_hooks_1.performance.now() - start;
        };
        await slip('adjustment', null, '1000');
        const s = await u.stockedUnit();
        const { bookingId, handOver } = await u.confirmedVisit(s.unit);
        await handOver();
        let live = 1;
        const copies = async (count) => {
            if (count === 0)
                return;
            const db = await admin.connect();
            try {
                await db.query('SET session_replication_role=replica');
                await db.query(`CREATE TEMP TABLE made AS SELECT gen_random_uuid() AS unit,
          gen_random_uuid() AS resource,gen_random_uuid() AS booking,gen_random_uuid() AS owner
          FROM generate_series(1,${String(count)})`);
                const booked = `(SELECT f FROM platform.booking_commitments f WHERE f.booking_id='${bookingId}')`;
                /** The row of `from` that `where` picks, once for each copy, with new keys. */
                const copy = async (from, where, changes) => {
                    const columns = await (0, unit_stock_world_js_1.writableColumns)(db, from);
                    await db.query(`INSERT INTO ${from} (${columns}) SELECT ${columns} FROM
            (SELECT (jsonb_populate_record(r,${changes})).* FROM ${from} r,made WHERE ${where}) copies`);
                };
                await copy(u.table('custom_equipment'), `r.record_id='${s.unit}'`, `jsonb_build_object('record_id',made.unit)`);
                await copy('platform.booking_resources', `r.record_id='${s.unit}'`, `jsonb_build_object('resource_key',made.resource,'record_id',made.unit)`);
                await copy('platform.booking_owner_cursors', `r.owner_key=(${booked}).owner_key`, `jsonb_build_object('owner_key',made.owner,'record_id',made.owner)`);
                await copy('platform.booking_commitments', `r.booking_id='${bookingId}'`, `jsonb_build_object('booking_id',made.booking,'owner_key',made.owner,'resource_key',made.resource,'assigned_unit_key',made.resource)`);
                await copy('platform.inventory_document_grants', `r.reviewed#>>'{custody,bookingId}'='${bookingId}'`, `jsonb_build_object('grant_id',gen_random_uuid(),'invocation_id',gen_random_uuid(),'transaction_id',gen_random_uuid(),
              'source_record_id',made.unit,'reviewed',jsonb_set(r.reviewed,'{custody,bookingId}',to_jsonb(made.booking::text)))`);
                await db.query('DROP TABLE made');
                await db.query('RESET session_replication_role');
                await db.query('ANALYZE');
            }
            finally {
                db.release();
            }
            live += count;
        };
        for (const bookings of BOOKINGS) {
            await copies(bookings - live);
            const { rows } = await admin.query(`SELECT count(*)::int AS n FROM platform.active_release_pointers p,
           north_star_internal.booking_stock_held(p.tenant_id,p.environment_id,p.release_id,
             (SELECT company_id FROM platform.booking_resources WHERE record_id=$1),NULL,NULL) WHERE is_out`, [s.unit]);
            if (rows[0].n !== bookings)
                throw new Error(`${String(rows[0].n)} units read as out, not ${String(bookings)}`);
            const times = [];
            for (let n = 0; n < RUNS; n += 1)
                times.push(await slip('transfer', shelf, '1'));
            times.sort((a, b) => a - b);
            node_console_1.default.log(`${String(bookings).padStart(5)} live bookings: ${String(LINES)} lines posted in ${times.map((t) => `${(t / 1000).toFixed(2)} s`).join(', ')}`);
        }
    }
    finally {
        await admin.end();
        await world.close();
    }
});
run.catch((error) => {
    node_console_1.default.error(error);
    node_process_1.default.exitCode = 1;
});
