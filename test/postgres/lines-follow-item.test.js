"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-767 (estimate 220 s)
/**
 * LINES-FOLLOW-1, part 4, on PostgreSQL: a line in words alone, its item chosen
 * later, for a repair and for a sale. Until then nothing is held or taken for
 * it, it costs nothing and no bill takes it. Worked out by hand: 3 seals on the
 * shelf, 1 asked: 1 held and 2 free. A sale here is opened on two ways and holds
 * on one only (review B1), so its own hold says that it holds, not its stage.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const SEAL = 'seal, about 40 mm';
(0, node_test_1.default)('LINES-FOLLOW-1: a line in words alone, its item chosen later', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('lines-follow-item', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)((0, lines_follow_designs_js_1.withFollowing)({ billed: true, itemLater: true, twoWays: [lines_follow_designs_js_1.SALE] }), 'lines-follow-item', connection, pool);
        const told = (type, record) => w.runtime.entry.run(w.manager, (view) => w.runtime.orderedFor.withoutItem(view, w.scope[2], {
            entityId: (0, part_for_record_designs_js_1.entity)(type),
            recordId: record,
        }));
        const bill = (type) => (type === part_for_record_designs_js_1.JOB ? lines_follow_designs_js_1.REPAIR_BILL : lines_follow_designs_js_1.SALE_BILL);
        const billing = (type) => `${part_for_record_designs_js_1.ns}operation.${type}_${bill(type).replace('custom_', '')}_generate`;
        const toBill = (type, record) => w.runtime.entry.run(w.manager, (view) => {
            const button = view.projections.surface.payload.documentGenerations.find((one) => one.operationId === billing(type));
            return w.runtime.unbilledLines.lines(view, w.scope[2], button, record);
        });
        const press = async (type, record) => w.press(billing(type), {
            recordId: record,
            expectedRevision: (await w.world.read(type, record)).revision,
        });
        const billLines = async (type) => (await pool.query(`SELECT count(*)::text AS n FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${bill(type)}_lines`)).name} WHERE archived_at IS NULL`)).rows[0].n;
        const { books, ledger } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        await books.enable(w.of(lines_follow_designs_js_1.SALE).stock.issueOperationId);
        await books.enable(w.of(lines_follow_designs_js_1.SALE).stock.returnOperationId);
        const costOfSales = async () => Number((await ledger())[5000] ?? '0');
        try {
            for (const type of lines_follow_designs_js_1.TRADES) {
                const r = w.of(type);
                const sku = (name) => w.item(`${name}-${type === part_for_record_designs_js_1.JOB ? 'R' : 'S'}`);
                await t.test(`${type}: a described line holds, takes and bills nothing, and each of them names it`, async () => {
                    const hose = await sku('HOSE');
                    await w.shelve(hose, '5');
                    const a = await r.start('Described', [[hose, '2']], w.main, '20');
                    const seal = await r.describe(a.recordId, SEAL, '1', '2', '40');
                    await w.move(type, a.recordId, 'open');
                    strict_1.default.deepEqual(await w.shelf(hose), {
                        here: 5,
                        held: 2,
                        free: 3,
                    });
                    strict_1.default.equal(await w.heldFor(seal), 0);
                    strict_1.default.deepEqual(await told(type, a.recordId), [
                        `Line 2 '${SEAL}'`,
                    ]);
                    // All that can be taken is the hose: 2 at 2.00.
                    const cost = await costOfSales();
                    await r.take(a.recordId);
                    strict_1.default.equal(Math.round(((await costOfSales()) - cost) * 100), 400);
                    const slipLines = w.table((0, part_for_record_designs_js_1.entity)(`${r.slipType}_lines`));
                    strict_1.default.equal((await pool.query(`SELECT 1 FROM ${slipLines.name} WHERE ${slipLines.link((0, line_stock_guard_js_1.frozenLineStockBindings)(await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.projections.operation.payload))).find(({ binding }) => binding.host.lineEntity === (0, part_for_record_designs_js_1.entity)(`${type}_lines`)).binding.slip.hostLine)} = $1`, [seal])).rowCount, 0);
                    strict_1.default.deepEqual(await w.shelf(hose), {
                        here: 3,
                        held: 0,
                        free: 3,
                    });
                    // 2 at 20.00 is billed; the 40.00 typed on the seal is not.
                    strict_1.default.deepEqual(await toBill(type, a.recordId), {
                        status: 'open',
                        amount: 'CAD 40.00',
                        unchosen: [`Line 2 '${SEAL}'`],
                    });
                    const before = Number(await billLines(type));
                    const pressed = await press(type, a.recordId);
                    strict_1.default.match(JSON.stringify(pressed), /Line 2 'seal, about 40 mm': choose its item first\./u, 'the bill does not name what it leaves out');
                    strict_1.default.doesNotMatch(JSON.stringify(pressed), /does not come from stock/u);
                    strict_1.default.equal(Number(await billLines(type)), before + 1, 'a line nobody chose an item for was billed');
                    strict_1.default.deepEqual(await toBill(type, a.recordId), {
                        status: 'open',
                        amount: null,
                        unchosen: [`Line 2 '${SEAL}'`],
                    });
                    // Nothing but such a line: no bill at all, and why.
                    const b = await r.start('Only words', [], w.main, '20');
                    await r.describe(b.recordId, SEAL, '1', '1', '40');
                    await w.move(type, b.recordId, 'open');
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(press(type, b.recordId)), /Line 1 'seal, about 40 mm': choose its item first\./u);
                    strict_1.default.equal(Number(await billLines(type)), before + 1);
                });
                await t.test(`${type}: the item is chosen, 3 free and 1 asked: 1 held and 2 free, and it can be changed while nothing is out`, async () => {
                    const seal = await sku('SEAL-40');
                    const wide = await sku('SEAL-42');
                    const bolt = await sku('BOLT');
                    await w.shelve(seal, '3');
                    await w.shelve(wide, '1');
                    await w.shelve(bolt, '2');
                    const a = await r.open('Chosen', [[bolt, '1']], w.main, '20');
                    const line = await r.describe(a.recordId, SEAL, '1', '2', '40');
                    const stage = await r.stage(a.recordId);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(line, null)), /^MODULE_LINK_SET_LINE: Choose an item for this line/u);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(line, seal, 7)), /revision/u, 'the yes is not bound to what was read');
                    w.succeeded(await r.choose(line, seal));
                    strict_1.default.deepEqual(await w.shelf(seal), {
                        here: 3,
                        held: 1,
                        free: 2,
                    });
                    strict_1.default.equal(await w.heldFor(line), 1);
                    strict_1.default.equal(await r.stage(a.recordId), stage);
                    strict_1.default.deepEqual(await told(type, a.recordId), []);
                    // Another one: what was held of the first is free again.
                    await r.need(line, '2');
                    strict_1.default.equal(await w.heldFor(line), 2);
                    w.succeeded(await r.choose(line, wide));
                    strict_1.default.deepEqual(await w.shelf(seal), {
                        here: 3,
                        held: 0,
                        free: 3,
                    });
                    strict_1.default.deepEqual(await w.shelf(wide), {
                        here: 1,
                        held: 1,
                        free: 0,
                    });
                    const shortLines = await w.runtime.entry.run(w.manager, (view) => w.runtime.orderedFor.heldInPart(view, w.scope[2], {
                        entityId: (0, part_for_record_designs_js_1.entity)(type),
                        recordId: a.recordId,
                    }));
                    strict_1.default.ok(shortLines !== 'withheld');
                    const [short] = shortLines;
                    strict_1.default.deepEqual([short?.needs, short?.held], ['2', '1'], 'the page does not say what is short');
                    // While a slip of the record waits, as any edit of the line.
                    const slip = await r.slip(a.recordId, { [line]: '1' });
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(line, seal)), /^LINE_STOCK_SLIP_WAITING: /u);
                    await r.confirm(slip);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(line, seal)), /^LINE_STOCK_PARTS_OUT: /u, 'the item of a line changes while its parts are out');
                    strict_1.default.deepEqual(await w.shelf(wide), {
                        here: 0,
                        held: 0,
                        free: 0,
                    });
                    // Where the record's lines cannot be edited, neither can this.
                    const c = await r.start('Closed', [[bolt, '1']], w.main, '20');
                    const words = await r.describe(c.recordId, SEAL, '1', '2', '40');
                    await w.move(type, c.recordId, 'open');
                    await w.move(type, c.recordId, 'close');
                    const refused = await (0, lines_follow_world_js_1.refusal)(r.choose(words, seal));
                    strict_1.default.doesNotMatch(refused, /^saved/u);
                    strict_1.default.deepEqual(await w.shelf(seal), {
                        here: 3,
                        held: 0,
                        free: 3,
                    });
                });
                await t.test(`${type}: nobody but a person on the page chooses it, and a billed line keeps its item`, async () => {
                    const belt = await sku('BELT');
                    const other = await sku('BELT-2');
                    await w.shelve(belt, '2');
                    await w.shelve(other, '2');
                    const a = await r.open('Billed', [[belt, '1']], w.main, '20');
                    const [line] = a.lines;
                    const operationId = `${r.itemLink.replace(':relation.', ':operation.')}_set`;
                    const input = {
                        recordId: line,
                        expectedRevision: (await w.world.read(`${type}_lines`, line))
                            .revision,
                        target: other,
                    };
                    for (const channel of ['AGENT', 'WORKFLOW'])
                        strict_1.default.doesNotMatch(await (0, lines_follow_world_js_1.refusal)(w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input,
                            confirmationGrant: w.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        }, w.runtime.operationMediation.issueInvocation(view, channel, w.scope[2])))), /^saved/u, `${channel} chose an item`);
                    if (type !== part_for_record_designs_js_1.JOB)
                        return;
                    // A repair is billed as its lines say, with nothing taken yet.
                    const bills = async () => (await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(bill(type))).name}`)).rows.map(({ id }) => id);
                    const before = await bills();
                    await press(type, a.recordId);
                    const billId = (await bills()).find((id) => !before.includes(id));
                    w.succeeded(await w.world.invoke(`${bill(type)}_update`, {
                        recordId: billId,
                        expectedRevision: (await w.world.read(bill(type), billId))
                            .revision,
                        patch: {
                            [(0, part_for_record_designs_js_1.field)(`${bill(type)}_document_date`)]: (0, part_for_record_designs_js_1.companyDay)(),
                        },
                    }));
                    await w.posted(`${part_for_record_designs_js_1.ns}operation.${bill(type)}_action_issue`, billId);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(r.choose(line, other)), /^DOCGEN_LINE_INVOICED: /u);
                    strict_1.default.deepEqual(await w.shelf(other), {
                        here: 2,
                        held: 0,
                        free: 2,
                    });
                });
            }
            await t.test('an item chosen while the same goods come in: one of them waits, and the sum stands', async () => {
                const r = w.of(part_for_record_designs_js_1.JOB);
                const pad = await w.item('PAD');
                await w.shelve(pad, '1');
                const jobs = await Promise.all(['One', 'Two'].map(async (name) => {
                    const made = await r.open(name, [], w.main, '20');
                    return r.describe(made.recordId, 'a pad', '2', '1', '5');
                }));
                const done = await Promise.allSettled([
                    ...jobs.map((line) => r.choose(line, pad)),
                    w.shelve(pad, '2'),
                ]);
                strict_1.default.deepEqual(done.flatMap((one) => one.status === 'rejected' ? [String(one.reason)] : []), []);
                const shelf = await w.shelf(pad);
                strict_1.default.equal(shelf.here, 3);
                strict_1.default.equal(shelf.held + shelf.free, 3);
                strict_1.default.equal((await w.heldFor(jobs[0])) + (await w.heldFor(jobs[1])), shelf.held);
                strict_1.default.ok(shelf.held >= 1 && shelf.held <= 3);
            });
            await t.test('a sale whose stage holds on one way in only: another item is held as far as it is free, and what comes back stays with it', async () => {
                const r = w.of(lines_follow_designs_js_1.SALE);
                const a = await w.item('HOSE-A');
                const b = await w.item('HOSE-B');
                await w.shelve(a, '6');
                await w.shelve(b, '10');
                const sale = await r.open('Two ways', [[a, '6']], w.main, '5');
                await w.move(lines_follow_designs_js_1.SALE, sale.recordId, 'back_to_plan');
                const [line] = sale.lines;
                w.succeeded(await r.choose(line, b));
                strict_1.default.deepEqual([await w.shelf(a), await w.shelf(b)], [
                    { here: 6, held: 0, free: 6 },
                    { here: 10, held: 6, free: 4 },
                ], 'a record whose stage does not say it holds loses its hold with its item');
                // 3 are asked of the last one: 2 of it are out on line 1.
                const c = await w.item('CLAMP');
                await w.shelve(c, '2');
                const first = await r.open('First', [[c, '2']], w.main, '5');
                const second = await r.add(first.recordId, c, '1', '2', '5');
                const waits = await r.open('Waits too', [], w.main, '5');
                await r.add(waits.recordId, c, '1', '1', '5');
                await r.take(first.recordId, { [first.lines[0]]: '2' });
                const ask = (await r.ask(first.lines[0], '1'));
                w.succeeded(await r.answer(first.lines[0], '1', ask));
                strict_1.default.equal(await w.heldFor(second), 1);
                strict_1.default.deepEqual(await w.shelf(c), {
                    here: 1,
                    held: 1,
                    free: 0,
                });
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
