"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-676 (estimate 160 s)
/**
 * BILL-PRICE-1 beside SHOP-RESULT-2 and PARTS-BY-SECTION-1: the difference of a
 * bill goes to the shop each take was booked for, and to the section of the job
 * its goods were for, as a later cost does. 1.00 on 3 of 10 pieces: 2.00 and
 * 1.00, never 3.00 on a job and nothing on its shop or its sections.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const FINISHED = 'custom_finished_goods';
const FINISH = `northstar.app:operation.${FINISHED}_action_receive_stock`;
(0, node_test_1.default)('BILL-PRICE-1: a difference goes to the shop and the section of each take', async (t) => {
    await (0, bill_price_world_js_1.withBillPrice)('bill-price-places', async (w) => {
        const { operation: op, told } = w;
        await w.setup.enable(FINISH);
        const shop = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke(`${bill_price_design_js_1.SHOP}_create`, {
                recordId,
                values: { [`northstar.app:field.${bill_price_design_js_1.SHOP}_name`]: name },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
        };
        const names = { North: await shop('North'), South: await shop('South') };
        /** What the steps changed for each shop, in cents of cost. */
        const byShop = async (run) => {
            const before = await (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names);
            await run();
            const after = await (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names);
            return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
                .map((k) => [k, (after[k] ?? 0) - (before[k] ?? 0)])
                .filter(([, cents]) => cents !== 0));
        };
        const jobFor = (item, quantity, of) => w.jobWith([[item, quantity]], {}, of ? { shop: of } : {});
        await t.test('each shop that took goods, and what named none', async () => {
            const item = await w.item('SHOPS');
            const lot = await w.lot(item, '10', '12');
            const north = await jobFor(item, '2', names.North);
            await jobFor(item, '1', names.South);
            await jobFor(item, '1');
            const bill = await w.drafted(lot, '10', '13');
            let said = '';
            strict_1.default.deepEqual(await byShop(async () => {
                said = (await w.confirm(bill, op.issueBill)).summary;
            }), { North: 200, South: 100, '-': 100 }, 'the difference stands on the wrong shop');
            strict_1.default.match(said, /CAD 2\.00 on [^,)]+ for North\b/u);
            strict_1.default.match(said, /CAD 1\.00 on [^,)]+ for South\b/u);
            strict_1.default.equal(await w.onRecord(north), 2600);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            strict_1.default.deepEqual(await byShop(() => w.voidIt(supplier_credit_world_js_1.T.bill, bill)), { North: -200, South: -100, '-': -100 }, 'the void left a part on a shop');
            strict_1.default.deepEqual(await byShop(() => w.billed(lot, '10', '11')), { North: -200, South: -100, '-': -100 }, 'the difference stands on the wrong shop');
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 66.00', 'CAD 11']);
            await w.agree('each shop');
        });
        const shopArchived = (id, gone) => w.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', `northstar.app:entity.${bill_price_design_js_1.SHOP}`)}
              SET archived_at=CASE WHEN $2 THEN clock_timestamp() END WHERE record_id=$1`, [id, gone]);
        await t.test('a shop archived since it took the goods', async () => {
            const item = await w.item('OLDSHOP');
            const lot = await w.lot(item, '10', '12');
            await jobFor(item, '2', names.North);
            const bill = await w.drafted(lot, '10', '13');
            await shopArchived(names.North, true);
            try {
                // The mark was asked for when the goods went; it is copied, not asked again.
                strict_1.default.deepEqual(await byShop(() => w.confirm(bill, op.issueBill)), { North: 200 }, 'the difference stands on the wrong shop');
                strict_1.default.deepEqual(await byShop(() => w.voidIt(supplier_credit_world_js_1.T.bill, bill)), { North: -200 }, 'the void left a part on a shop');
                strict_1.default.deepEqual(await told(item), ['8', 'CAD 96.00', 'CAD 12']);
                await w.agree('an archived shop');
            }
            finally {
                await shopArchived(names.North, false);
            }
        });
        await t.test('the whole way and back, to the cent at every step', async () => {
            const item = await w.item('ROUND');
            const lot = await w.lot(item, '10', '12');
            await jobFor(item, '2', names.North);
            await jobFor(item, '1', names.South);
            await jobFor(item, '1');
            const first = await w.balances();
            const shops = await (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names);
            const step = async (why, run, worth, awaited) => {
                await run();
                strict_1.default.deepEqual(await told(item), worth, why);
                strict_1.default.equal(await w.agree(why), awaited, why);
            };
            const bill = await w.drafted(lot, '10', '13');
            await step('billed', () => w.confirm(bill, op.issueBill), ['6', 'CAD 78.00', 'CAD 13'], '0');
            const sent = await w.draftReturn(lot, [{ quantity: '5' }]);
            await step('sent back', () => w.confirm(sent.id, op.sendBack), ['1', 'CAD 13.00', 'CAD 13'], '6500');
            const credit = await w.draftCredit(w.supplierId, sent, [
                { line: sent.lines[0], quantity: '5', amount: '65' },
            ]);
            await step('credited', () => w.confirm(credit, op.issueCredit), ['1', 'CAD 13.00', 'CAD 13'], '0');
            strict_1.default.deepEqual(await (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names), {
                ...shops,
                North: (shops.North ?? 0) + 200,
                South: (shops.South ?? 0) + 100,
                '-': (shops['-'] ?? 0) + 100,
            });
            await step('the credit void', () => w.voidIt(supplier_credit_world_js_1.T.credit, credit), ['1', 'CAD 13.00', 'CAD 13'], '6500');
            const again = await w.draftAgain(sent, lot, '5');
            await step('taken in again', () => w.confirm(again, op.takeBack), ['6', 'CAD 78.00', 'CAD 13'], '0');
            await step('the bill void', () => w.voidIt(supplier_credit_world_js_1.T.bill, bill), ['6', 'CAD 72.00', 'CAD 12'], '0');
            strict_1.default.deepEqual(await w.balances(), first, 'the last is not the first');
            strict_1.default.deepEqual(await (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names), shops);
        });
        const section = (name, job) => w.create(bill_price_design_js_1.SECTION, { name }, { job });
        const partsOf = async (type, id) => {
            const { partsFor } = await w.world.read(type, id);
            strict_1.default.ok(partsFor?.status === 'available', JSON.stringify(partsFor));
            return partsFor.totals.map((one) => one.amount);
        };
        await t.test('the section each line of the job names', async () => {
            const item = await w.item('SECTIONS');
            const lot = await w.lot(item, '10', '12');
            let [frame, gate] = ['', ''];
            const job = await w.jobWith([
                [item, '2'],
                [item, '1'],
            ], {}, {}, async (id) => {
                [frame, gate] = [
                    await section('Frame', id),
                    await section('Gate', id),
                ];
                return [{ for_section: frame }, { for_section: gate }];
            });
            const sections = async () => [
                ...(await partsOf(bill_price_design_js_1.SECTION, frame)),
                ...(await partsOf(bill_price_design_js_1.SECTION, gate)),
                ...(await partsOf(bill_price_design_js_1.JOBS.split('.').at(-1), job)),
            ];
            strict_1.default.deepEqual(await sections(), ['24.00', '12.00', '36.00']);
            const { bill } = await w.billed(lot, '10', '13');
            strict_1.default.deepEqual(await sections(), ['26.00', '13.00', '39.00']);
            await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
            strict_1.default.deepEqual(await sections(), ['24.00', '12.00', '36.00']);
            // Cheaper, and two lines of one entry, each with its own difference.
            const other = await w.lot(item, '10', '12', new Date());
            await w.confirm(await w.billOf([
                { of: lot, quantity: '10', price: '11' },
                { of: other, quantity: '10', price: '13' },
            ]), op.issueBill);
            strict_1.default.deepEqual(await sections(), ['22.00', '11.00', '33.00']);
            await w.agree('each section');
        });
        const finish = async (job, made) => {
            const goods = await w.create(FINISHED, { name: 'Finish', finished_at: (0, supplier_credit_world_js_1.instantOf)(new Date()) }, { made_on: job });
            await w.create(FINISHED + '_lines', { line_number: '1', quantity: '1', unit: 'EA' }, { parent: goods, item: made, stock_location: w.location });
            await w.move(FINISHED, goods, 'mark_ready');
            return w.confirm(goods, FINISH);
        };
        await t.test('a job of two shops, and goods it makes itself', async () => {
            const part = await w.item('PARTS');
            const made = await w.item('MADES');
            const [lotP, lotM] = [
                await w.lot(part, '10', '12'),
                await w.lot(made, '1', '100'),
            ];
            const { job, slip } = await w.jobSlip([
                [part, '10'],
                [made, '1'],
            ], { how_many: '1' }, { makes: made });
            const slipLine = supplier_credit_world_js_1.T.sale + '_lines_stock_slip_lines';
            const link = (name) => (0, storage_js_1.physicalNameFor)('column', `northstar.app:relation.${slipLine}_${name}/target-record-id`);
            for (const [item, of] of [
                [part, names.North],
                [made, names.South],
            ]) {
                const { rowCount } = await w.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', `northstar.app:entity.${slipLine}`)}
                SET ${link('shop')}=$1 WHERE ${link('parent')}=$2 AND ${link('item')}=$3`, [of, slip, item]);
                strict_1.default.equal(rowCount, 1);
            }
            await w.confirm(slip, op.takeOut);
            strict_1.default.deepEqual(await byShop(async () => w.confirm(await w.billOf([
                { of: lotP, quantity: '10', price: '13' },
                { of: lotM, quantity: '1', price: '105' },
            ]), op.issueBill)), { North: 1000, South: 500 }, 'the difference stands on the wrong shop');
            strict_1.default.equal(await w.onRecord(job), 23500);
            // 130.00 of North's parts go into the new one; South's goods were goods, not work.
            strict_1.default.deepEqual(await byShop(() => finish(job, made)), { North: -13000 }, 'the finished goods took the wrong part of a shop’s cost');
            strict_1.default.deepEqual(await told(made), ['1', 'CAD 130.00', 'CAD 130']);
            strict_1.default.equal(await w.onRecord(job), 10500);
            await w.agree('finished for two shops');
        });
    }, (0, bill_price_design_js_1.billPriceApplication)((0, bill_price_design_js_1.placesDesign)()));
});
