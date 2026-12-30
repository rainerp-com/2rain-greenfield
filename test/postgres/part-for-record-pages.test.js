"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-336 (estimate 134 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: what the pages say was ordered, came and is
 * held for a record, what a new order for it starts with, and what an order's
 * lines are for. Worked out by hand:
 * to order = needed - taken - held - still coming - free on the shelf.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const postgres_js_1 = require("../helpers/postgres.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const ordered_for_js_1 = require("../../apps/web/src/ordered-for.js");
const line_account_beside_js_1 = require("../helpers/line-account-beside.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const line_stock_hold_js_1 = require("../../packages/postgres-provider/src/line-stock-hold.js");
const stock_numbers_read_js_1 = require("../../packages/postgres-provider/src/stock-numbers-read.js");
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
/** What suppliers still have to deliver or bill, in the words of the page. */
const still = (amount) => `Suppliers still have to deliver or bill CAD ${amount} for this record, before tax. An order that is not sent yet is not in it, and neither is a bill that names no line of the order.`;
(0, node_test_1.default)('PART-FOR-JOB-1: a record says what was ordered for it and offers what is still short', { timeout: 900_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.withOrderingFor)();
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-pages', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-pages', connection, pool);
        const reader = new pg_1.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 4,
        });
        // A page reads everything in one read-only snapshot; so does this.
        const as = (read) => w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => read(view)));
        const orderedFor = (0, ordered_for_read_js_1.orderedForRead)(w.runtime.queryGateway, reader);
        const page = async (recordId) => {
            const supply = await as((view) => orderedFor.forRecord(view, agent_world_js_1.COMPANY, {
                entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                recordId,
            }));
            strict_1.default.ok(supply?.status === 'ready', JSON.stringify(supply));
            return supply;
        };
        /** Owed, held, still to order. */
        const row = async (recordId) => {
            const supply = await page(recordId);
            // QUANTITY-1: the line's one account says the same, at every step.
            strict_1.default.deepEqual(await as((view) => (0, line_account_beside_js_1.orderDifferences)(view, reader, agent_world_js_1.COMPANY, { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), recordId }, supply)), []);
            return supply.lines.map((l) => [l.owed, l.held, l.toOrder]);
        };
        const offer = (recordId) => as((view) => orderedFor.offer(view, agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), {
            entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            recordId,
        }));
        const purposes = async (recordId) => {
            const read = await as((view) => orderedFor.forOrder(view, agent_world_js_1.COMPANY, {
                entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
                recordId,
            }));
            strict_1.default.ok(read?.status === 'ready', JSON.stringify(read));
            return read.lines.map((line) => [
                line.lineNumber,
                line.record && [line.record.name, line.record.lineNumber],
                line.says,
            ]);
        };
        try {
            const pump = await w.item('PUMP');
            const seal = await w.item('SEAL');
            await t.test('short lines, step by step', async () => {
                // Two pumps on the shelf, for nobody.
                const shelf = await w.order('Shelf', [
                    { item: pump, quantity: '2' },
                ]);
                await w.receive(await w.arrival('Shelf truck', shelf.recordId, [
                    {
                        item: pump,
                        quantity: '2',
                        origin: shelf.lines[0],
                        cost: '10',
                    },
                ]));
                // Lines 1 and 2 share the shelf: 2 free cover line 1 only in part.
                const job = await w.job('Job 1', [
                    [pump, '3'],
                    [pump, '1'],
                    [seal, '4'],
                ]);
                strict_1.default.deepEqual(await row(job.recordId), [
                    ['3', '0', '1'],
                    ['1', '0', '1'],
                    ['4', '0', '4'],
                ]);
                const offered = await offer(job.recordId);
                strict_1.default.equal(offered?.record, 'Job 1');
                strict_1.default.deepEqual(offered.lines.map((l) => [
                    l.lineNumber,
                    l.quantity,
                    l.values[(0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB)],
                    l.values[(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)],
                    l.values[(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`)],
                    l.values[(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit`)],
                    l.values[(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_description`)],
                ]), [
                    [
                        1,
                        '1',
                        job.lines[0],
                        pump,
                        '1',
                        'EA',
                        'Sample PUMP for Job 1',
                    ],
                    [
                        2,
                        '1',
                        job.lines[1],
                        pump,
                        '1',
                        'EA',
                        'Sample PUMP for Job 1',
                    ],
                    [
                        3,
                        '4',
                        job.lines[2],
                        seal,
                        '4',
                        'EA',
                        'Sample SEAL for Job 1',
                    ],
                ], 'the order starts with something other than what is short');
                strict_1.default.deepEqual(offered.header, {
                    [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_location`)]: w.main,
                });
                // Ordered in draft: nothing is short any more, and it says draft.
                const order = await w.order('Order 1', [
                    { item: pump, quantity: '1', for: job.lines[0] },
                    { item: seal, quantity: '4', for: job.lines[2] },
                ], true);
                const expected = (0, part_for_record_designs_js_1.companyDay)(3);
                w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.ORDER}_update`, {
                    recordId: order.recordId,
                    expectedRevision: 1,
                    patch: { [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_expected_on`)]: expected },
                }));
                strict_1.default.deepEqual(await row(job.recordId), [
                    ['3', '0', '0'],
                    ['1', '0', '1'],
                    ['4', '0', '0'],
                ], 'what is ordered already is offered to be ordered again');
                let supply = await page(job.recordId);
                strict_1.default.deepEqual(supply.lines[2].orders, [
                    {
                        orderId: order.recordId,
                        order: 'Order 1',
                        status: 'draft',
                        misfit: null,
                        ordered: '4',
                        received: '0',
                        expected,
                        // Not sent yet: nothing is on order.
                        open: null,
                    },
                ]);
                strict_1.default.equal(supply.offered, true);
                strict_1.default.deepEqual(supply.drafts, [
                    { recordId: order.recordId, name: 'Order 1' },
                ]);
                await w.move(part_for_record_designs_js_1.ORDER, order.recordId, 'open');
                // 3 of the 4 seals come: held for the job, one still coming.
                await w.receive(await w.arrival('Truck 1', order.recordId, [
                    {
                        item: seal,
                        quantity: '3',
                        origin: order.lines[1],
                        cost: '2',
                    },
                ]));
                strict_1.default.deepEqual((await row(job.recordId))[2], ['4', '3', '0']);
                supply = await page(job.recordId);
                strict_1.default.deepEqual(supply.lines[2].orders.map((o) => [
                    o.status,
                    o.ordered,
                    o.received,
                ]), [['open', '4', '3']]);
                // The order is closed short: the last seal has to be ordered.
                await w.move(part_for_record_designs_js_1.ORDER, order.recordId, 'close');
                strict_1.default.deepEqual((await row(job.recordId))[2], ['4', '3', '1']);
                // And the pump that never came: 2 free for 3 and 1 again.
                strict_1.default.deepEqual((await row(job.recordId)).slice(0, 2), [
                    ['3', '0', '1'],
                    ['1', '0', '1'],
                ]);
                // Another job sees the two free pumps, never the held seals.
                const other = await w.job('Job 2', [
                    [pump, '2'],
                    [seal, '1'],
                ]);
                strict_1.default.deepEqual(await row(other.recordId), [
                    ['2', '0', '0'],
                    ['1', '0', '1'],
                ], 'what is held for one record is offered to another');
            });
            await t.test('an order says what each line is for', async () => {
                const j = await w.job('Job 3', [
                    [seal, '5'],
                    [seal, '2'],
                    [seal, '1'],
                ]);
                const gone = await w.job('Job 4', [[pump, '2']]);
                const o = await w.order('Order 3', [
                    { item: seal, quantity: '5', for: j.lines[0] },
                    { item: seal, quantity: '2', for: j.lines[1] },
                    { item: pump, quantity: '1', for: j.lines[2] },
                    { item: pump, quantity: '2', for: gone.lines[0] },
                    { item: pump, quantity: '9' },
                ]);
                await w.move(part_for_record_designs_js_1.JOB, gone.recordId, 'cancel');
                await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'reopen');
                await w.setNeeded(j.lines[0], '3');
                strict_1.default.deepEqual(await purposes(o.recordId), [
                    [1, ['Job 3', 1], { kind: 'less', needs: '3' }],
                    [2, ['Job 3', 2], { kind: 'waits' }],
                    [3, ['Job 3', 3], { kind: 'otherItem' }],
                    [4, ['Job 4', 1], { kind: 'over', state: 'Cancelled' }],
                ]);
                // Nothing is offered for a cancelled job.
                const supply = await page(gone.recordId);
                strict_1.default.equal(supply.offered, false);
                strict_1.default.equal(await offer(gone.recordId), null);
            });
            await t.test('ordered twice is never without a word', async () => {
                const gasket = await w.item('GASKET');
                const j = await w.job('Job 14', [[gasket, '3']]);
                const beyond = (quantity, lineId = null) => as((view) => orderedFor.beyond(view, agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), {}, [
                    {
                        lineId,
                        values: {
                            [(0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB)]: j.lines[0],
                            [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)]: gasket,
                            [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`)]: quantity,
                        },
                    },
                ]));
                // Two forms open: each starts with 3, and neither is over.
                const [ann, bob] = [
                    await offer(j.recordId),
                    await offer(j.recordId),
                ];
                strict_1.default.deepEqual([ann, bob].map((o) => o?.lines.map((l) => l.quantity)), [['3'], ['3']]);
                const nothing = { extras: [], keys: [] };
                strict_1.default.deepEqual(await beyond('3'), nothing);
                strict_1.default.deepEqual(await beyond('5'), nothing, 'nothing covers it yet');
                const first = await w.order('PO-7', [
                    { item: gasket, quantity: '3', for: j.lines[0] },
                ]);
                // The second save is asked, by name and figure, then goes through.
                const asked = await beyond('3');
                strict_1.default.deepEqual((0, ordered_for_js_1.extraSentences)(asked.extras), [
                    'Job 14, line 1 · Sample GASKET: still needs 3, with 3 already coming on PO-7. 3 of the 3 on this order would be free stock.',
                ], 'a line that is covered already is ordered again without a word');
                strict_1.default.deepEqual(await beyond('3', first.lines[0]), nothing);
                orderedFor.agree(asked);
                const second = await w.order('PO-8', [
                    { item: gasket, quantity: '3', for: j.lines[0] },
                ]);
                const words = async () => (0, ordered_for_js_1.supplyWords)(await page(j.recordId)).notes;
                const twice = {
                    kind: 'shared',
                    needs: '3',
                    coming: '6',
                    least: '0',
                    most: '3',
                };
                for (const { recordId } of [first, second])
                    strict_1.default.deepEqual((await purposes(recordId)).map(([, , says]) => says), [twice], 'both orders say that all of it will be held');
                strict_1.default.deepEqual(await words(), [
                    still('6.00'),
                    'Line 1 · Sample GASKET: 6 EA still to come, and it needs 3 EA. What comes first is held, up to that; the rest is free stock.',
                ]);
                await w.receive(await w.arrival('Truck 14', first.recordId, [
                    {
                        item: gasket,
                        quantity: '3',
                        origin: first.lines[0],
                        cost: '1',
                    },
                ]));
                strict_1.default.deepEqual([
                    (await purposes(first.recordId))[0][2],
                    (await purposes(second.recordId))[0][2],
                ], [{ kind: 'done' }, { kind: 'less', needs: '0' }]);
                strict_1.default.deepEqual(await words(), [
                    // Three came and no supplier billed them yet.
                    still('6.00'),
                    'Line 1 · Sample GASKET: 3 EA here and held for this record. Nobody else can take it.',
                    'Line 1 · Sample GASKET: 3 EA still to come, and it needs no more. What comes is free stock.',
                ]);
                // What is held can be let go from here, one hold at a time.
                strict_1.default.deepEqual((await page(j.recordId)).lines[0].letGo.map((h) => h.quantity), ['3']);
            });
            await t.test('a line that is not kept in stock', async () => {
                const weld = await w.item('WELD', {
                    inventory_policy: `northstar.app:option.item_inventory_policy_non_stocked`,
                });
                const j = await w.job('Job 30', [[weld, '3']]);
                const values = (quantity) => ({
                    [(0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB)]: j.lines[0],
                    [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)]: weld,
                    [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit`)]: 'EA',
                    [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`)]: quantity,
                });
                const beyond = (quantity) => as((view) => orderedFor.beyond(view, agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), { [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_location`)]: w.main }, [{ lineId: null, values: values(quantity) }]));
                const words = async () => (0, ordered_for_js_1.supplyWords)(await page(j.recordId))?.notes ?? null;
                const says = async (order) => (await purposes(order.recordId)).map(([, , said]) => said);
                strict_1.default.deepEqual(await beyond('3'), { extras: [], keys: [] }, 'a line that nothing covers is called covered');
                // Nobody said yet that it is bought: it can be own work.
                strict_1.default.deepEqual(await row(j.recordId), [['3', '0', '0']]);
                strict_1.default.equal(await words(), null);
                // The write itself (the line's own form, the assistant) agrees.
                const first = await w.order('PO-30', [
                    { item: weld, quantity: '3', for: j.lines[0] },
                ]);
                strict_1.default.deepEqual(await row(j.recordId), [['3', '0', '0']]);
                strict_1.default.deepEqual(await words(), [
                    still('3.00'),
                    'Line 1 · Sample WELD is not kept in stock, so nothing is held. 3 EA on order: what comes is received for this line.',
                ]);
                strict_1.default.deepEqual(await says(first), [
                    { kind: 'notStocked', needs: '3', coming: '3' },
                ]);
                // A second order: asked by name on the form, refused by the write.
                const asked = await beyond('3');
                strict_1.default.deepEqual((0, ordered_for_js_1.extraSentences)(asked.extras), [
                    'Job 30, line 1 · Sample WELD: still needs 3, with 3 already coming on PO-30. 3 of the 3 on this order would be more than it needs; this item is not kept in stock.',
                ]);
                const draft = await w.order('PO-31', [], true);
                const save = () => w.orderLine(draft.recordId, 1, weld, '3', j.lines[0]);
                await strict_1.default.rejects(save, /covered already.*This line was not/u);
                await save();
                strict_1.default.deepEqual(await says(draft), [
                    { kind: 'notStocked', needs: '3', coming: '6' },
                ]);
                strict_1.default.deepEqual(await words(), [
                    // The second order is not sent yet.
                    still('3.00'),
                    'Line 1 · Sample WELD is not kept in stock, so nothing is held. 6 EA on order: what comes is received for this line. It still needs 3 EA, so more is ordered than it needs.',
                ]);
                // It arrives: nothing is held, and the line has it.
                await w.receive(await w.arrival('Truck 30', first.recordId, [
                    {
                        item: weld,
                        quantity: '2',
                        origin: first.lines[0],
                        cost: '9',
                    },
                ]));
                strict_1.default.equal(await w.heldFor(j.lines[0]), 0);
                strict_1.default.deepEqual(await row(j.recordId), [['1', '0', '0']]);
                await w.move(part_for_record_designs_js_1.ORDER, first.recordId, 'close');
                await w.setNeeded(j.lines[0], '6').catch(async () => {
                    await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'reopen');
                    await w.setNeeded(j.lines[0], '6');
                });
                // 6 needed, 2 came, 3 on the draft.
                strict_1.default.deepEqual(await row(j.recordId), [['4', '0', '1']]);
                strict_1.default.deepEqual((await offer(j.recordId))?.lines.map((l) => l.quantity), ['1']);
            });
            await t.test('a page of shelves is read at once', async () => {
                const [tenantId, environmentId] = w.scope;
                const shelves = [pump, seal].flatMap((item) => [w.main, w.supplier].map((location) => ({ item, location })));
                const free = await (0, request_context_js_1.withReadSnapshot)(reader, () => w.runtime.entry.run(w.manager, (view) => (0, stock_numbers_read_js_1.moduleRead)(reader, view, (client) => (0, line_stock_hold_js_1.freeOnShelves)(client, w.storage, { tenantId, environmentId }, agent_world_js_1.COMPANY, [...shelves, ...shelves]))));
                const live = await w.holds();
                const balance = w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance'));
                const c = (name) => balance.column((0, part_for_record_designs_js_1.field)(`posted_stock_balance_${name}`));
                const { rows } = await pool.query(`SELECT ${c('item_id')} AS item, ${c('location_id')} AS location,
                      ${c('posted_quantity')}::text AS n FROM ${balance.name}`);
                const lineItems = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
                const items = new Map((await pool.query(`SELECT record_id::text AS id, ${lineItems.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_product`))}::text AS item FROM ${lineItems.name}`)).rows.map((r) => [r.id, r.item]));
                strict_1.default.equal(free.size, shelves.length);
                for (const { item, location } of shelves) {
                    const sum = (list) => list.reduce((n, [mine, q]) => (mine ? n + Number(q) : n), 0);
                    const expected = sum(rows.map((r) => [
                        r.item === item && r.location === location,
                        r.n,
                    ])) -
                        sum(live.map((h) => [
                            items.get(h.line) === item && h.location === location,
                            h.quantity,
                        ]));
                    strict_1.default.equal(Number(free.get((0, line_stock_hold_js_1.lineStockHoldIdentityKey)(item, location))), expected);
                }
            });
            await t.test('only what still fits counts for a line', async () => {
                const [bolt, nut] = [await w.item('BOLT'), await w.item('NUT')];
                const yard = await w.place('YARD');
                const [tenantId, environmentId] = w.scope;
                const scope = { tenantId, environmentId };
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
                const lot = await w.item('LOT', {
                    tracking: `northstar.app:option.item_tracking_batch`,
                });
                const j = await w.job('Job 20', [
                    [bolt, '3'],
                    [bolt, '2'],
                    [lot, '4'],
                ]);
                const other = await w.order('PO-20', [
                    { item: nut, quantity: '3', for: j.lines[0] },
                    { item: lot, quantity: '4', for: j.lines[2] },
                ]);
                const away = await w.order('PO-21', [{ item: bolt, quantity: '2', for: j.lines[1] }], false, yard);
                strict_1.default.deepEqual((await row(j.recordId)).map(([, , toOrder]) => toOrder), ['3', '2', '0'], 'an order of another part or for another place counts for the line');
                strict_1.default.deepEqual((0, ordered_for_js_1.supplyWords)(await page(j.recordId)).notes, [
                    still('9.00'),
                    'Line 1 · Sample BOLT: 3 EA still to order.',
                    'Line 1 · Sample BOLT: PO-20 brings another part than this line now asks for. It is not counted for this line.',
                    'Line 2 · Sample BOLT: 2 EA still to order.',
                    'Line 2 · Sample BOLT: PO-21 goes to another place than this line is taken from. It is not counted for this line.',
                    'Line 3 · Sample LOT is followed by lot or serial number, so nothing is held by itself. Take it when it is here, and choose its number then.',
                ]);
                strict_1.default.deepEqual([
                    ...(await purposes(other.recordId)),
                    ...(await purposes(away.recordId)),
                ].map(([, , says]) => says), [
                    { kind: 'otherItem' },
                    { kind: 'followed' },
                    { kind: 'otherPlace' },
                ]);
            });
            await t.test('what a person may not read is not told', async () => {
                const j = await w.job('Job 5', [[seal, '6']]);
                const o = await w.order('Order 5', [
                    { item: seal, quantity: '1', for: j.lines[0] },
                ]);
                const denying = (...hidden) => (0, ordered_for_read_js_1.orderedForRead)({
                    invoke: (view, request) => hidden.includes(request.queryId)
                        ? Promise.reject(new Error('denied'))
                        : w.runtime.queryGateway.invoke(view, request),
                    previewEligibility: (view, queryId, company) => hidden.includes(queryId)
                        ? Promise.resolve('denied')
                        : w.runtime.queryGateway.previewEligibility(view, queryId, company),
                }, reader);
                const query = (local) => `northstar.app:query.${local}`;
                const job = { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), recordId: j.recordId };
                const ordered = { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), recordId: o.recordId };
                // No right to stock figures: no hold and no shelf, and said so.
                const blind = await as((view) => denying(query('reservation_list')).forRecord(view, agent_world_js_1.COMPANY, job));
                strict_1.default.ok(blind?.status === 'ready');
                strict_1.default.equal(blind.shelfRead, false);
                strict_1.default.deepEqual(blind.lines.map((l) => [l.held, l.toOrder]), [[null, '5']], 'a figure the person may not read is shown');
                // No right to orders: nothing about them, not "none".
                strict_1.default.deepEqual(await as((view) => denying(query(`${part_for_record_designs_js_1.ORDER}_get`)).forRecord(view, agent_world_js_1.COMPANY, job)), {
                    orderEntityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
                    offered: false,
                    status: 'withheld',
                });
                // No right to jobs: the order says so and names nobody.
                const hidden = await as((view) => denying(query(`${part_for_record_designs_js_1.JOB}_get`)).forOrder(view, agent_world_js_1.COMPANY, ordered));
                strict_1.default.ok(hidden?.status === 'ready');
                strict_1.default.deepEqual(hidden.lines.map((l) => [l.record, l.says]), [[null, { kind: 'hidden' }]]);
            });
            await t.test('nothing for a record that cannot be ordered for', async () => {
                strict_1.default.equal(await as((view) => orderedFor.forRecord(view, agent_world_js_1.COMPANY, {
                    entityId: (0, part_for_record_designs_js_1.entity)('item'),
                    recordId: pump,
                })), null);
            });
        }
        finally {
            await reader.end();
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
