"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-748 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a supplier's bill is booked in the press that
 * takes its goods in, and beside no other goods. The way to the check at the end
 * of the transaction is the company's own list; each of its clauses is then
 * asked by itself, on rows changed inside that very transaction.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_planted_js_1 = require("../helpers/bill-first-planted.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const press = (action) => (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.R.paper}_action_${action}`);
const receive = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.arrival}_action_receive_stock`);
const sendBack = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.sent}_action_move_goods`);
const lists = [
    ['Book it', []],
    [
        'Book with other goods',
        [
            {
                operation: `${bill_first_design_js_1.D.arrival}_action_receive_stock`,
                link: `${bill_first_design_js_1.R.paper}_other_goods`,
            },
        ],
    ],
    [
        'Book with goods back',
        [
            {
                operation: `${bill_first_design_js_1.D.sent}_action_move_goods`,
                link: `${bill_first_design_js_1.R.paper}_goods_back`,
            },
        ],
    ],
];
const design = lists.reduce((of, [action, beside]) => [...bill_first_design_js_1.BOOK_IT, ...beside].reduce((list, one) => (0, bill_first_design_js_1.step)(list, bill_first_design_js_1.R.paper, action, one), of), (0, bill_first_design_js_1.besideOthers)((0, bill_first_design_js_1.looseReturns)((0, bill_first_design_js_1.looseBills)((0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.billFirstDesign)({ parts: true }))))));
(0, node_test_1.default)('BILL-FIRST-1: a bill beside its own goods, and no others', async (t) => {
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-beside', design, async (w) => {
        await w.account('5100', 'purchase_price_variance');
        for (const op of [w.operation.receive, receive, sendBack])
            await w.books.enable(op);
        const checked = async (sku, more = {}, links = {}) => {
            const paper = await w.paper(await w.item(sku), { billed: '10', billed_price: '12', billed_amount: '120', ...more }, links);
            await w.move(bill_first_design_js_1.R.paper, paper, 'check');
            return paper;
        };
        /** The entries one press wrote. */
        const wrote = async (paper, action) => {
            const before = (await w.journal()).length;
            const looked = await w.look(paper, press(action));
            strict_1.default.ok(looked.grant, JSON.stringify(looked.review, (_key, value) => value instanceof Error ? value.message : value));
            await w.say(looked, press(action));
            return (await w.journal()).slice(before);
        };
        /** Goods that came without an order, ready to be taken in. */
        const loose = async (sku) => {
            const item = await w.item(sku);
            const arrival = await w.create(bill_first_design_js_1.D.arrival, { name: 'Loose', currency: 'CAD', received_at: (0, bill_first_world_js_1.instantOf)((0, bill_first_world_js_1.ago)(3)) }, {
                location: w.location,
                paper: await w.paper(item),
                supplier: w.supplierId,
            });
            const line = await w.create(`${bill_first_design_js_1.D.arrival}_lines`, {
                line_number: '1',
                description: 'Reeds',
                received: '10',
                unit: 'EA',
                unit_cost: '12',
                amount: '120',
            }, { parent: arrival, product: item, stock_location: w.location });
            await w.move(bill_first_design_js_1.D.arrival, arrival, 'mark_ready');
            return { arrival, line };
        };
        /** Stopped at the end of the transaction, before a yes is asked. */
        const refused = async (paper, action) => {
            const before = [await w.journal(), await w.all(bill_first_design_js_1.R.bill)];
            const { grant, review } = await w.look(paper, press(action));
            strict_1.default.equal(grant, undefined, 'a yes was offered');
            const stop = review.stopped;
            strict_1.default.equal(stop instanceof Error ? stop.message : stop, 'billClaim.postingRequired');
            strict_1.default.deepEqual([await w.journal(), await w.all(bill_first_design_js_1.R.bill)], before);
        };
        await t.test('6 of the 10 that came are on the bill', async () => {
            const paper = await checked('PART', { billed: '6', billed_amount: '72' });
            strict_1.default.deepEqual(await wrote(paper, 'book_it'), [
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(5))}: inventory_asset 12000, accrued_liability -12000`,
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1))}: accrued_liability 7200, payable -7200`,
            ]);
            await w.agree('a part is billed');
            const { posted } = (await w.undoOf(bill_first_design_js_1.R.paper, paper))[0];
            strict_1.default.deepEqual(posted.map(({ kind, entityId }) => [kind, entityId]), [
                ['moved', (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.arrival)],
                ['issued', (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.bill)],
            ], 'the goods, then the bill');
        });
        await t.test('goods that are not on the bill come in too', async () => {
            const { arrival } = await loose('BESIDE');
            const paper = await checked('MAIN', {}, { other_goods: arrival });
            await refused(paper, 'book_with_other_goods');
        });
        await t.test('other goods go back in the same press', async () => {
            const { arrival, line } = await loose('BACK');
            await w.confirm(arrival, receive);
            const back = await w.create(bill_first_design_js_1.D.sent, { name: 'Back', sent_back_at: (0, bill_first_world_js_1.instantOf)(new Date()) }, { arrival });
            await w.create(`${bill_first_design_js_1.D.sent}_lines`, { line_number: '1', description: 'Broken', quantity: '2', unit: 'EA' }, { parent: back, arrival_line: line });
            await w.move(bill_first_design_js_1.D.sent, back, 'mark_ready');
            const paper = await checked('AWAY', {}, { goods_back: back });
            await refused(paper, 'book_with_goods_back');
        });
        await t.test('the goods stand on a later day than the bill', async () => {
            const item = await w.item('LATER');
            const paper = async (more = {}) => {
                const one = await w.paper(item, {
                    billed: '10',
                    billed_price: '12',
                    billed_amount: '120',
                    dated: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4)),
                    ...more,
                });
                await w.move(bill_first_design_js_1.R.paper, one, 'check');
                return one;
            };
            const moved = await paper({ came: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2)), dated: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1)) });
            await wrote(moved, 'book_it');
            const told = async (one) => ((await w.look(one, press('book_it'))).review.actionLines ?? [])
                .flatMap(({ notes }) => notes ?? [])
                .join(' ');
            const late = await paper();
            strict_1.default.match(await told(late), new RegExp(`It is ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4))}, before its goods come in on ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}\\. On the days between, the books show these goods as billed and not received`, 'u'));
            strict_1.default.deepEqual(await wrote(late, 'book_it'), [
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}: inventory_asset 12000, accrued_liability -12000`,
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4))}: accrued_liability 12000, payable -12000`,
            ]);
            // Another price follows the goods, so the bill waits for them.
            const dearer = await paper({ billed_price: '13', billed_amount: '130' });
            strict_1.default.match(await told(dearer), new RegExp(`It is ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}, the day its goods come in, and not ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4))}: it says another price`, 'u'));
            strict_1.default.deepEqual(await wrote(dearer, 'book_it'), [
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}: inventory_asset 12000, accrued_liability -12000`,
                `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}: accrued_liability 12000, inventory_asset 1000, payable -13000`,
            ]);
            await w.agree('a later day, another price');
        });
        await t.test('without the right to one of its steps', async () => {
            const paper = await checked('RIGHT');
            const looked = await w.look(paper, press('book_it'));
            strict_1.default.ok(looked.grant);
            const before = [
                await w.journal(),
                ...(await Promise.all([bill_first_design_js_1.R.order, bill_first_design_js_1.R.arrival, bill_first_design_js_1.R.bill].map(w.all))),
            ];
            const nothing = async () => strict_1.default.deepEqual([
                await w.journal(),
                ...(await Promise.all([bill_first_design_js_1.R.order, bill_first_design_js_1.R.arrival, bill_first_design_js_1.R.bill].map(w.all))),
            ], before);
            for (const right of [
                `${bill_first_design_js_1.R.arrival}_action_receive_stock`,
                `${bill_first_design_js_1.R.bill}_action_issue`,
            ]) {
                const taken = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE permission_id LIKE '%' || $1 AND revoked_at IS NULL RETURNING permission_id AS id`, [right]);
                strict_1.default.ok(taken.rowCount, right);
                // The yes was given while they still had it.
                await strict_1.default.rejects(w.say(looked, press('book_it')));
                await nothing();
                const again = await w.look(paper, press('book_it'));
                strict_1.default.equal(again.grant, undefined);
                strict_1.default.ok(again.review.actionLines?.some(({ operationId, outcome }) => operationId.endsWith(right) && outcome === 'permission'), `the review does not say which right is missing: ${right}`);
                await nothing();
                await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
            WHERE permission_id LIKE '%' || $1`, [right]);
            }
            await wrote(paper, 'book_it');
        });
        await t.test('each clause of the check at the end', async () => {
            const said = await (0, bill_first_planted_js_1.claimChecked)(w.pool);
            const paper = await checked('CLAUSES');
            await wrote(paper, 'book_it');
            const no = 'billClaim.postingRequired';
            strict_1.default.deepEqual(await said(), {
                'as it is': 'passes',
                'a line with a cost is not on the bill': no,
                'goods that left': no,
                'another company': no,
                'taking an arrival back': no,
                'an older arrival, released now': no,
                'no goods that anybody owes for': no,
                'one entry for both': no,
                'the bill is made void': no,
            });
        });
    });
});
