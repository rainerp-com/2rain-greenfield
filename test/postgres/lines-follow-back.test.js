"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-764 (estimate 260 s)
/**
 * LINES-FOLLOW-1, part 2, on PostgreSQL with the stock in the books, for a
 * repair and for a sale. By hand: 3 leave the first shelf at 10.00, then 2 the
 * second one at 12.00, so 54.00 of cost. The line goes from 5 to 3:
 *
 * | what goes back             | worth | cost of sales | first | second shelf |
 * | 1 of each                  | 22.00 |         32.00 |    +1 |           +1 |
 * | the same 5 bought before any left: each costs 54.00 / 5 = 10.80           |
 * | both of the second         | 21.60 |         32.40 |    +0 |           +2 |
 * | and 2 of the first damaged | 21.60 |         10.80 |    +0 | +2, not free |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const cents = (amount) => Math.round(amount * 100) / 100;
for (const type of lines_follow_designs_js_1.TRADES)
    (0, node_test_1.default)(`LINES-FOLLOW-1: one yes puts parts back and lowers their line, in stock and in the books: ${type}`, { timeout: 900_000 }, async (t) => {
        await (0, postgres_js_1.withEphemeralPostgres)(`lines-follow-back-${type}`, async ({ connection, pool }) => {
            const w = await (0, lines_follow_world_js_1.linesFollowWorld)((0, lines_follow_designs_js_1.withFollowing)({ billed: true }), 'lines-follow-back', connection, pool);
            const south = await w.place('SOUTH');
            const { books, ledger } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            const { stock } = w.of(type);
            if (type !== part_for_record_designs_js_1.JOB)
                await books.enable(stock.issueOperationId);
            await books.enable(stock.returnOperationId);
            const sales = async () => Number((await ledger())[5000] ?? '0');
            const shelfWorth = async () => Number((await ledger())[1200] ?? '0');
            const returns = async (type) => Number((await pool.query(`SELECT count(*)::text AS n FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${type}_lines_stock_return`)).name}`)).rows[0].n);
            try {
                {
                    const r = w.of(type);
                    const trade = type === part_for_record_designs_js_1.JOB ? 'R' : 'S';
                    /** 3 out from the first shelf and 2 from the second, 5 asked. */
                    const fiveOut = async (name, average = true) => {
                        const hose = await w.item(`${name}-${trade}`);
                        await w.shelve(hose, '3', '10');
                        if (average)
                            await w.shelve(hose, '2', '12', south);
                        const a = await r.open(`${name} ${trade}`, [[hose, '3']], w.main, '20');
                        const line = a.lines[0];
                        await r.take(a.recordId);
                        if (!average) {
                            // Goods come in after the first ones left: a page names whole
                            // minutes, so the next one has to begin.
                            await (0, promises_1.setTimeout)(60_500 - (Date.now() % 60_000));
                            await w.shelve(hose, '2', '12', south, w.now(0));
                        }
                        // The record is served from the other shop from now on.
                        const header = w.table((0, part_for_record_designs_js_1.entity)(type));
                        await pool.query(`UPDATE ${header.name} SET ${header.link(`${part_for_record_designs_js_1.ns}relation.${type}_location`)} = $2 WHERE record_id = $1`, [a.recordId, south]);
                        await r.need(line, '5');
                        await r.take(a.recordId);
                        return { hose, line, record: a.recordId };
                    };
                    await t.test(`${type}: 5 out, 3 wanted: the page asks, and nothing is written until the yes`, async () => {
                        const before = [await sales(), await shelfWorth()];
                        const { hose, line, record } = await fiveOut('ONE', false);
                        strict_1.default.equal(cents((await sales()) - before[0]), 54);
                        // Without an answer the refusal stands as it did.
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.save(line, { needed: '3' })), /^LINE_STOCK_PARTS_OUT: .*5 EA taken from stock and not put back/u);
                        const made = await returns(type);
                        const ask = (await r.ask(line, '3'));
                        strict_1.default.deepEqual([ask.out, ask.asks, ask.back, ask.unit], ['5', '3', '2', 'EA']);
                        strict_1.default.deepEqual(ask.rows.map((row) => [row.place, row.out, row.suggested]), [
                            ['SOUTH', '2', '2'],
                            ['MAIN', '3', '0'],
                        ], 'the goods that left last are not offered first');
                        strict_1.default.equal(await returns(type), made, 'reading it wrote');
                        strict_1.default.equal(await r.needs(line), 5);
                        strict_1.default.equal(cents((await sales()) - before[0]), 54);
                        // One of each shelf: two returns, two entries, one commit.
                        const key = (0, node_crypto_1.randomUUID)();
                        const given = await r.write(line, '3');
                        const rows = ask.rows.map(({ slipLineId }) => ({
                            slipLineId,
                            quantity: '1',
                            place: null,
                        }));
                        w.succeeded(await r.answer(line, '3', ask, rows, key, given));
                        strict_1.default.equal(await r.needs(line), 3);
                        strict_1.default.equal(cents((await sales()) - before[0]), 32, 'the goods did not come back at the cost they left at');
                        strict_1.default.equal(await returns(type), made + 2);
                        strict_1.default.deepEqual([await w.shelf(hose), await w.shelf(hose, south)], [
                            { here: 1, held: 0, free: 1 },
                            { here: 1, held: 0, free: 1 },
                        ]);
                        // The same yes again is answered, and does nothing new.
                        w.succeeded(await r.answer(line, '3', ask, rows, key, given));
                        strict_1.default.equal(await returns(type), made + 2, 'a yes counted twice');
                        strict_1.default.equal(cents((await sales()) - before[0]), 32);
                        // Asked for 5 again it owes 2, as before they came back.
                        await r.need(line, '5');
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.slip(record, { [line]: '3' })), /Only 2|still to take|2/u);
                    });
                    await t.test(`${type}: both of the second shelf; one set aside is here and not free`, async () => {
                        const before = await sales();
                        const { hose, line } = await fiveOut('TWO');
                        const ask = (await r.ask(line, '3'));
                        w.succeeded(await r.answer(line, '3', ask));
                        strict_1.default.equal(cents((await sales()) - before), 32.4);
                        strict_1.default.deepEqual(await w.shelf(hose, south), {
                            here: 2,
                            held: 0,
                            free: 2,
                        });
                        const damaged = await w.made('location', {
                            code: `DMG-${trade}`,
                            name: `Damaged ${trade}`,
                            type: `${part_for_record_designs_js_1.ns}option.warehouse`,
                            status: `${part_for_record_designs_js_1.ns}option.location_status_damaged`,
                        });
                        const next = (await r.ask(line, '1'));
                        const [row] = next.rows;
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.answer(line, '1', next, [
                            {
                                slipLineId: row.slipLineId,
                                quantity: '2',
                                place: south,
                            },
                        ])), /Choose a place that is in quarantine, damaged/u);
                        strict_1.default.equal(await r.needs(line), 3, 'half of it was saved');
                        w.succeeded(await r.answer(line, '1', next, [
                            {
                                slipLineId: row.slipLineId,
                                quantity: '2',
                                place: damaged,
                            },
                        ]));
                        strict_1.default.equal((await w.shelf(hose, damaged)).here, 2);
                        strict_1.default.equal(await w.heldFor(line), 0);
                        strict_1.default.equal(cents((await sales()) - before), 10.8);
                    });
                    await t.test(`${type}: a line is removed with all it has out; wrong sums are refused whole`, async () => {
                        const before = await sales();
                        const { hose, line } = await fiveOut('ALL');
                        const ask = (await r.ask(line, null));
                        strict_1.default.deepEqual([ask.removed, ask.back], [true, '5']);
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.answer(line, null, ask, [
                            {
                                slipLineId: ask.rows[0].slipLineId,
                                quantity: '1',
                                place: null,
                            },
                        ])), /Put back exactly 5 EA/u);
                        w.succeeded(await r.answer(line, null, ask));
                        strict_1.default.equal(cents(await sales()), cents(before));
                        strict_1.default.deepEqual([
                            (await w.shelf(hose)).free,
                            (await w.shelf(hose, south)).free,
                        ], [3, 2]);
                    });
                    await t.test(`${type}: what is held beside the parts that are out follows too`, async () => {
                        const clip = await w.item(`CLIP-${trade}`);
                        await w.shelve(clip, '10', '1');
                        const a = await r.open(`Clips ${trade}`, [[clip, '10']], w.main, '2');
                        const line = a.lines[0];
                        await r.take(a.recordId, { [line]: '5' });
                        strict_1.default.deepEqual(await w.shelf(clip), {
                            here: 5,
                            held: 5,
                            free: 0,
                        });
                        // 7 wanted, 5 out: nothing goes back, 3 held are free again.
                        strict_1.default.equal(await r.ask(line, '7'), null);
                        await r.need(line, '7');
                        strict_1.default.deepEqual(await w.shelf(clip), {
                            here: 5,
                            held: 2,
                            free: 3,
                        });
                        w.succeeded(await r.answer(line, '3', (await r.ask(line, '3'))));
                        strict_1.default.deepEqual(await w.shelf(clip), {
                            here: 7,
                            held: 0,
                            free: 7,
                        });
                    });
                    await t.test(`${type}: a line is not lowered below what is billed, and the invoice is named`, async () => {
                        const belt = await w.item(`BELT-${trade}`);
                        await w.shelve(belt, '9', '4');
                        const a = await r.open(`Billed ${trade}`, [[belt, '5']], w.main, '12');
                        const line = a.lines[0];
                        await r.take(a.recordId);
                        const bill = type === part_for_record_designs_js_1.JOB ? lines_follow_designs_js_1.REPAIR_BILL : lines_follow_designs_js_1.SALE_BILL;
                        w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${type}_${bill.replace('custom_', '')}_generate`, {
                            recordId: a.recordId,
                            expectedRevision: (await w.world.read(type, a.recordId))
                                .revision,
                        }));
                        const drafted = await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(bill)).name} WHERE archived_at IS NULL`);
                        const billId = drafted.rows[0].id;
                        w.succeeded(await w.world.invoke(`${bill}_update`, {
                            recordId: billId,
                            expectedRevision: (await w.world.read(bill, billId))
                                .revision,
                            patch: { [(0, part_for_record_designs_js_1.field)(`${bill}_document_date`)]: (0, part_for_record_designs_js_1.companyDay)() },
                        }));
                        await w.posted(`${part_for_record_designs_js_1.ns}operation.${bill}_action_issue`, billId);
                        strict_1.default.equal(Number((await ledger())[1100]) % 60, 0);
                        const before = await ledger();
                        const made = await returns(type);
                        const said = /billed on issued (?:repair|sale) bill .+, so it cannot be lowered to 3\. Credit it first\. Nothing was changed\./u;
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.ask(line, '3')), said);
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.need(line, '4')), /Credit it first/u);
                        strict_1.default.deepEqual(await ledger(), before);
                        strict_1.default.equal(await returns(type), made);
                        strict_1.default.equal(await r.needs(line), 5);
                    });
                }
                await t.test(`${type}: stock, costs and books agree to the cent`, async () => {
                    strict_1.default.deepEqual(await (0, direct_delivery_world_js_1.stockDifference)(w, pool), [
                        { difference: '0', first: null },
                    ]);
                });
            }
            finally {
                await w.runtime.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    });
