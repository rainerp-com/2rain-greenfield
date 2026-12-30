"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-763 (estimate 200 s)
/**
 * BULK-1: many of the stock documents that every company has, posted at once.
 * They go in the order of their own dates, whatever the order they were chosen
 * in, so that nothing leaves a place before it came there and what is missing is
 * taken off once. The goods came in on arrivals that the company made itself.
 * The amounts are this file's own arithmetic.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_288_design_js_1 = require("../helpers/batch-288-design.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const count_own_world_js_1 = require("../helpers/count-own-world.js");
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const transfer_books_js_1 = require("../helpers/transfer-books.js");
const NS = 'northstar.app:';
const DAYS = 20;
const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
/** Twenty days of documents: the last day has the lowest id. */
const lastDayFirst = () => Array.from({ length: DAYS }, () => (0, node_crypto_1.randomUUID)())
    .sort()
    .map((id, index) => ({ id, day: index + 1 }));
async function many(w, pool) {
    const { runtime, manager } = w;
    await pool.query('UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=60');
    const jobs = runtime.bulkJobs;
    const as = (work) => runtime.entry.run(manager, work);
    /** All of these, posted by one job; what became of them. */
    const post = async (type, recordIds) => {
        const { job } = await as((view) => jobs.prepare(view, agent_world_js_1.COMPANY, {
            operationId: `${NS}operation.${type}_post`,
            queryId: `${NS}query.${type}_list`,
            list: { [`${NS}parameter.${type}_list_legal_entity_scope`]: agent_world_js_1.COMPANY },
            recordIds,
            change: {},
        }));
        await as((view) => jobs.begin(view, agent_world_js_1.COMPANY, job.jobId, (0, node_crypto_1.randomUUID)()));
        const { state, done, skipped, failed } = await as((view) => jobs.advance(view, agent_world_js_1.COMPANY, job.jobId, 60_000));
        const left = await as((view) => jobs.reasons(view, agent_world_js_1.COMPANY, job.jobId));
        return { tally: [state, done, skipped, failed], left };
    };
    /** What stands at each of these places. */
    const at = async (item, ...places) => {
        const { rows } = await pool.query(`SELECT location_id::text AS place,sum(quantity_delta)::float8 AS n
         FROM platform.inventory_movement_facts WHERE company_id=$1 AND item_id=$2 GROUP BY 1`, [agent_world_js_1.COMPANY, item]);
        return places.map((id) => rows.find(({ place }) => place === id)?.n ?? 0);
    };
    /** In which order they were booked. */
    const booked = async (ids) => (await pool.query(`SELECT source_record_id::text AS id FROM platform.inventory_movement_facts
          WHERE source_record_id=ANY($1::uuid[]) GROUP BY 1 ORDER BY min(recorded_at)`, [ids])).rows.map(({ id }) => id);
    let made = 0;
    /** So many of a new item, at so much each, that came in before all of it. */
    const arrived = async (quantity, cost) => {
        const item = await w.item(`DAYS-${String((made += 1))}`);
        const order = await w.order('Early', [{ item, quantity, rate: cost }]);
        await w.receive(await w.arrival('Early truck', order.recordId, [{ item, quantity, cost, origin: order.lines[0] }], {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${(0, part_for_record_designs_js_1.companyDay)(-DAYS - 10)}T12:00`,
        }));
        return item;
    };
    return { post, at, booked, arrived };
}
(0, node_test_1.default)('one piece that went to and fro on twenty days, in the books', { timeout: 600_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('bulk-stock-days-books', async ({ connection, pool }) => {
    const w = await (0, made_cost_world_js_1.madeCostWorld)('bulk-stock-days-books', connection, pool, (0, batch_288_design_js_1.togetherDesign)());
    t.after(() => w.runtime.close());
    const { post, at, booked, arrived } = await many(w, pool);
    const { c: counts } = await (0, count_own_world_js_1.countOwn)(w, pool);
    await (0, count_books_world_js_1.openStockDifferences)(pool, true, 'stockTransfers');
    const yard = await counts.place('YARD2');
    const before = await counts.balances();
    /** What the account changed by; the stock books and it are one. */
    const moved = async () => {
        await w.nothingApart();
        const now = await counts.balances();
        return [
            now.stock - before.stock,
            now.differences - before.differences,
        ];
    };
    const item = await arrived('1', '33.33');
    strict_1.default.deepEqual(await moved(), [3333, 0]);
    const draft = (0, transfer_books_js_1.transfers)({ world: w.world, ns: NS });
    const slips = lastDayFirst();
    // Out on the first day, back on the next, and so on.
    for (const { id, day } of slips) {
        const back = day % 2 === 1;
        await draft([
            {
                item,
                from: back ? yard : w.main,
                to: back ? w.main : yard,
            },
        ], ago(day), id);
    }
    const ids = slips.map(({ id }) => id);
    const { tally, left } = await post('inventory_transaction', ids);
    strict_1.default.deepEqual(tally, ['done', DAYS, 0, 0], JSON.stringify(left));
    strict_1.default.deepEqual(await booked(ids), [...ids].reverse());
    strict_1.default.deepEqual(await at(item, w.main, yard), [1, 0]);
    strict_1.default.deepEqual(await counts.value(item), ['1', 'CAD 33.33', '0']);
    // The account, the stock books and the figure above are one.
    strict_1.default.deepEqual(await moved(), [3333, 0]);
    // It leaves at its whole cost, and nothing stays behind.
    await w.take((await w.job('Takes it', [[item, '1']])).recordId);
    strict_1.default.deepEqual(await counts.value(item), ['0', '0.00', '0']);
    strict_1.default.deepEqual(await moved(), [0, 0]);
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
(0, node_test_1.default)('twenty counts of one shelf, and a piece that was missing once', { timeout: 600_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('bulk-stock-days', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, batch_288_design_js_1.togetherDesign)(), 'bulk-stock-days', connection, pool);
    t.after(() => w.runtime.close());
    const { post, arrived } = await many(w, pool);
    // This company does not keep its stock in the books.
    const counts = await (0, count_books_world_js_1.countBooks)({ ...w, pool, ns: NS, location: w.main }, {});
    const drafts = async (item, physical, days = DAYS) => {
        const all = lastDayFirst().slice(0, days);
        for (const { id, day } of all)
            await counts.countedDaysAgo(await counts.reviewed([{ item, physical }], { id }), day);
        return all.map(({ id }) => id);
    };
    const counted = async (physical) => {
        const item = await arrived('20', '10');
        return {
            item,
            ...(await post('stock_count', await drafts(item, physical))),
        };
    };
    const right = await counted('20');
    strict_1.default.deepEqual(right.tally, ['done', DAYS, 0, 0], JSON.stringify(right.left));
    strict_1.default.deepEqual(await counts.value(right.item), [
        '20',
        'CAD 200.00',
        '0',
    ]);
    // The first count takes the missing piece off. The later ones were read
    // before that and would take it off again, so each is to be read anew.
    const one = await counted('19');
    strict_1.default.deepEqual(await counts.value(one.item), [
        '19',
        'CAD 190.00',
        '0',
    ]);
    strict_1.default.deepEqual(one.tally, ['done', 1, 0, DAYS - 1]);
    for (const { why } of one.left)
        strict_1.default.match(why, /review the count again/u);
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
