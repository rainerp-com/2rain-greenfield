"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-766 (estimate 240 s)
/**
 * LINES-FOLLOW-1 on PostgreSQL, what must not happen: goods that left on a day
 * that is closed, a slip that waits, a stage without Put back, a delivery that
 * never lay on a shelf; the record's own other line before an older one that
 * waits; and two presses at once. In each, what is here, held and out adds up to what came in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
/** Its jobs wait for stock from Open on, and the supplier may deliver them. */
const authored = () => {
    const base = (0, part_for_record_designs_js_1.withWaits)((0, direct_delivery_designs_js_1.withSite)((0, part_for_record_designs_js_1.withGoodsBack)((0, lines_follow_designs_js_1.withFollowing)({ ordered: true }))), 'Open');
    return (0, part_for_record_designs_js_1.changed)(base, (0, direct_delivery_designs_js_1.directChange)(base));
};
(0, node_test_1.default)('LINES-FOLLOW-1: what must not happen when a line and its stock change together', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('lines-follow-edges', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)(authored(), 'lines-follow-edges', connection, pool);
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        const tenantId = w.scope[0];
        const company = w.scope[2];
        const south = await w.place('SOUTH');
        const { books, ledger: accounts } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const sale = w.of(lines_follow_designs_js_1.TRADES[1]);
        const job = w.of(part_for_record_designs_js_1.JOB);
        await books.enable(sale.stock.issueOperationId);
        for (const { stock } of [job, sale])
            await books.enable(stock.returnOperationId);
        const booksClosed = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through = $2::date WHERE company_id = $1', [company, through]);
        const dayOf = async (days) => (await pool.query('SELECT (north_star_internal.inventory_business_period($1, clock_timestamp()) + $2::int)::text AS day', [tenantId, days])).rows[0].day;
        const returns = async (type) => (await pool.query(`SELECT 1 FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${type}_lines_stock_return`)).name}`)).rowCount;
        try {
            await t.test('an older job waits: the line of the same job is served first, then the older one, and the rest is free', async () => {
                const hose = await w.item('HOSE');
                await w.shelve(hose, '6');
                const a = await job.open('Fourteen', [[hose, '6']]);
                const nine = await job.open('Nine', [[hose, '2']]);
                const second = await job.add(a.recordId, hose, '1', '2');
                const now = async () => [
                    await w.heldFor(a.lines[0]),
                    await w.heldFor(second),
                    await w.heldFor(nine.lines[0]),
                    (await w.shelf(hose)).free,
                ];
                strict_1.default.deepEqual(await now(), [6, 0, 0, 0]);
                await job.need(a.lines[0], '5');
                strict_1.default.deepEqual(await now(), [5, 1, 0, 0], 'the older job got it before the line of the same job');
                await job.need(a.lines[0], '4');
                strict_1.default.deepEqual(await now(), [4, 1, 1, 0]);
                w.succeeded(await job.remove(a.lines[0]));
                strict_1.default.deepEqual(await now(), [0, 1, 2, 3]);
            });
            for (const type of lines_follow_designs_js_1.TRADES) {
                const r = w.of(type);
                const mark = type === part_for_record_designs_js_1.JOB ? 'R' : 'S';
                await t.test(`${type}: closed days, a waiting slip and a stage without Put back refuse, and nothing is written`, async () => {
                    const belt = await w.item(`BELT-${mark}`);
                    await w.shelve(belt, '5', '10');
                    const a = await r.open('Closed days', [[belt, '5']]);
                    const line = a.lines[0];
                    const slip = await r.take(a.recordId, { [line]: '4' });
                    const stands = {
                        shelf: await w.shelf(belt),
                        accounts: await accounts(),
                        returns: await returns(type),
                    };
                    const same = async (what) => {
                        strict_1.default.deepEqual({
                            shelf: await w.shelf(belt),
                            accounts: await accounts(),
                            returns: await returns(type),
                        }, stands, what);
                        strict_1.default.equal(await r.needs(line), 5, what);
                    };
                    const ask = (await r.ask(line, '2'));
                    strict_1.default.equal(ask.back, '2');
                    // The books close between the question and the yes.
                    await booksClosed(await dayOf(0));
                    try {
                        const shut = /The books are closed for today, so nothing can be put back\. The first open day is /u;
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '2')), shut);
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.answer(line, '2', ask)), shut);
                        await same('books closed today');
                    }
                    finally {
                        await booksClosed(null);
                    }
                    // It left three days ago, and the day before yesterday is closed.
                    const table = w.table((0, part_for_record_designs_js_1.entity)(r.slipType));
                    const catalog = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.projections.operation.payload));
                    const found = (0, line_stock_guard_js_1.frozenLineStockBindings)(catalog).find(({ binding }) => binding.host.entity === (0, part_for_record_designs_js_1.entity)(type));
                    const takenAt = table.column((0, line_stock_guard_js_1.lineStockMachines)(catalog, found.operationId, found.binding)
                        .slip.takenAtFieldId);
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, `UPDATE ${table.name} SET ${takenAt} = clock_timestamp() - interval '3 days' WHERE record_id = $1`, [slip]);
                    await booksClosed(await dayOf(-2));
                    try {
                        const again = (await r.ask(line, '2').catch(() => null)) ?? ask;
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.answer(line, '2', again)), /and that day is closed \(the first open day is /u);
                        await same('what left on a closed day');
                    }
                    finally {
                        await booksClosed(null);
                    }
                    const waits = await r.slip(a.recordId, { [line]: '1' });
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '2')), /is waiting for this record\. Confirm or discard it first/u);
                    await same('a slip that waits');
                    await r.confirm(waits);
                    // Out is not what it was when the page was read: 5, not 4.
                    const stale = await (0, lines_follow_world_js_1.refusal)(r.answer(line, '2', ask));
                    strict_1.default.match(stale, /LINE_PUT_BACK_CHANGED/u, 'a yes to other figures was carried out');
                    strict_1.default.equal(await returns(type), stands.returns);
                    await w.move(type, a.recordId, 'close');
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '2')), /nothing is put back while the record is in this stage/u);
                    strict_1.default.doesNotMatch(await (0, lines_follow_world_js_1.refusal)(r.answer(line, '2', ask)), /^saved/u);
                    strict_1.default.equal(await r.needs(line), 5);
                    strict_1.default.equal(await returns(type), stands.returns);
                });
            }
            await t.test('delivered by the supplier: never offered for a shelf, and the refusal stays as it was', async () => {
                const lamp = await w.item('LAMP');
                const a = await d.job('Straight there', [[lamp, '2', true]]);
                const line = a.lines[0];
                strict_1.default.ok(direct_delivery_designs_js_1.DIRECT);
                const order = await w.order('Straight', [
                    { item: lamp, quantity: '2', for: line },
                ]);
                const truck = await w.arrival('Straight truck', order.recordId, [
                    {
                        item: lamp,
                        quantity: '2',
                        origin: order.lines[0],
                        cost: '8',
                    },
                ]);
                await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, truck));
                strict_1.default.equal(await job.ask(line, '1'), null);
                strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(job.need(line, '1')), /^LINE_STOCK_PARTS_OUT: .*delivered/u);
                strict_1.default.equal(await job.needs(line), 2);
                strict_1.default.equal((await w.shelf(lamp)).here, 0);
            });
            await t.test('two shelves put back beside a slip of the job that waits: neither waits for the other for good, and the sum stands', async () => {
                for (const round of [1, 2, 3]) {
                    const pump = await w.item(`PUMP-${String(round)}`);
                    await w.shelve(pump, '3', '10');
                    await w.shelve(pump, '3', '12', south);
                    const a = await job.open('Two shelves', [[pump, '3']]);
                    const line = a.lines[0];
                    await job.take(a.recordId);
                    const header = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
                    const at = header.link(`${(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB).split(':')[0]}:relation.${part_for_record_designs_js_1.JOB}_location`);
                    await pool.query(`UPDATE ${header.name} SET ${at} = $2 WHERE record_id = $1`, [a.recordId, south]);
                    await job.need(line, '5');
                    await job.take(a.recordId);
                    // Job nine waits at the second shelf with one held and asks more.
                    const nine = await job.open('Nine', [[pump, '4']], south);
                    strict_1.default.equal(await w.heldFor(nine.lines[0]), 1);
                    const slip = await job.slip(nine.recordId, {
                        [nine.lines[0]]: '1',
                    });
                    const ask = (await job.ask(line, '3'));
                    const each = ask.rows.map((row) => ({
                        slipLineId: row.slipLineId,
                        quantity: '1',
                        place: null,
                    }));
                    const done = await Promise.allSettled([
                        job.answer(line, '3', ask, each),
                        job.confirm(slip),
                        job.need(nine.lines[0], '3'),
                    ]);
                    const failed = done.flatMap((one) => one.status === 'rejected' ? [String(one.reason)] : []);
                    for (const why of failed)
                        strict_1.default.doesNotMatch(why, /deadlock|40P01/iu);
                    strict_1.default.equal(done[0].status, 'fulfilled', failed.join('\n'));
                    // Goods that came back later than the slip was prepared make
                    // it say a later time; nothing of it is written then.
                    const left = done[1].status === 'fulfilled' ? 1 : 0;
                    if (!left)
                        strict_1.default.match(failed.join('\n'), /INVENTORY_DOCUMENT_COST_ORDER/u);
                    const [north, there] = [
                        await w.shelf(pump),
                        await w.shelf(pump, south),
                    ];
                    // 6 came in; 3 are out for the first job and up to 1 for nine.
                    strict_1.default.equal(north.here + there.here, 3 - left);
                    strict_1.default.equal(await job.needs(line), 3);
                    strict_1.default.equal(there.held, await w.heldFor(nine.lines[0]), 'what came back is not held for the job that waits there');
                }
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
