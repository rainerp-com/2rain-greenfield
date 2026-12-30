"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-599 (estimate 160 s)
/**
 * BILL-PRICE-1 beside MAKE-STOCK-1: parts taken for a job are billed at another
 * price, and the job's cost then goes into what it made. One entry of a bill
 * holds the difference of several lines, and it counts once: 240.00 of parts and
 * 20.00 of difference are 260.00 of finished goods.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const FINISHED = 'custom_finished_goods';
const FINISH = `northstar.app:operation.${FINISHED}_action_receive_stock`;
(0, node_test_1.default)('BILL-PRICE-1: a difference on a job goes once into what the job made', async (t) => {
    await (0, bill_price_world_js_1.withBillPrice)('bill-price-finish', async (w) => {
        const { operation: op, told } = w;
        await w.setup.enable(FINISH);
        const making = (makes, parts) => w.jobWith(parts, { how_many: '1' }, { makes });
        const finish = async (job, item) => {
            const goods = await w.create(FINISHED, { name: 'Finish', finished_at: (0, supplier_credit_world_js_1.instantOf)(new Date()) }, { made_on: job });
            await w.create(FINISHED + '_lines', { line_number: '1', quantity: '1', unit: 'EA' }, { parent: goods, item, stock_location: w.location });
            await w.move(FINISHED, goods, 'mark_ready');
            return w.confirm(goods, FINISH);
        };
        await t.test('two lines of one bill, each dearer', async () => {
            const [a, b] = [await w.item('PARTA'), await w.item('PARTB')];
            const made = await w.item('MADE1');
            const [lotA, lotB] = [
                await w.lot(a, '10', '12'),
                await w.lot(b, '10', '12'),
            ];
            const job = await making(made, [
                [a, '10'],
                [b, '10'],
            ]);
            strict_1.default.equal(await w.onRecord(job), 24000);
            await w.confirm(await w.billOf([
                { of: lotA, quantity: '10', price: '13' },
                { of: lotB, quantity: '10', price: '13' },
            ]), op.issueBill);
            strict_1.default.equal(await w.onRecord(job), 26000);
            await finish(job, made);
            strict_1.default.deepEqual(await told(made), ['1', 'CAD 260.00', 'CAD 260']);
            strict_1.default.equal(await w.onRecord(job), 0);
            await w.agree('finished once');
        });
        await t.test('one line of goods the job makes itself', async () => {
            const part = await w.item('PARTC');
            const made = await w.item('MADE2');
            const [lotP, lotM] = [
                await w.lot(part, '10', '12'),
                await w.lot(made, '1', '100'),
            ];
            const job = await making(made, [
                [part, '10'],
                [made, '1'],
            ]);
            await w.confirm(await w.billOf([
                { of: lotP, quantity: '10', price: '13' },
                { of: lotM, quantity: '1', price: '105' },
            ]), op.issueBill);
            // 120.00 and 10.00 go into the new one; 100.00 and 5.00 were goods, not work.
            strict_1.default.equal(await w.onRecord(job), 23500);
            await finish(job, made);
            strict_1.default.deepEqual(await told(made), ['1', 'CAD 130.00', 'CAD 130']);
            strict_1.default.equal(await w.onRecord(job), 10500);
            await w.agree('finished without its own goods');
        });
        await t.test('a bill with sales tax does not stop the job', async () => {
            const part = await w.item('PARTD');
            const made = await w.item('MADE3');
            const lot = await w.lot(part, '10', '12');
            const job = await making(made, [[part, '10']]);
            const { bill } = await w.billed(lot, '10', '13');
            // As a taxed bill keeps its evidence; the difference is before tax.
            await w.pool.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
             invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
           SELECT tenant_id,environment_id,gen_random_uuid(),company_id,$2,$1,gen_random_uuid(),'input','charge','CAD',accounting_date,'documentDate',2,130,6.5,136.5
             FROM platform.ledger_entries WHERE record_id=$1`, [bill, `northstar.app:entity.${supplier_credit_world_js_1.T.bill}`]);
            await finish(job, made);
            strict_1.default.deepEqual(await told(made), ['1', 'CAD 130.00', 'CAD 130']);
            strict_1.default.equal(await w.onRecord(job), 0);
        });
        await t.test('cheaper after the job was finished', async () => {
            const part = await w.item('PARTE');
            const made = await w.item('MADE4');
            const lot = await w.lot(part, '20', '12');
            const job = await making(made, [[part, '10']]);
            await finish(job, made);
            strict_1.default.equal(await w.onRecord(job), 0);
            // The review says so; nobody reads it only after the yes.
            await strict_1.default.rejects(w.review(await w.drafted(lot, '20', '11'), op.issueBill), /finished goods have already taken its cost into stock, so a lower price can take nothing off it any more\. Bill these goods at the price they came in at, and enter the difference as a credit note\./u, 'the review promised a cheaper bill');
            // Dearer stays on the job, as freight that comes afterwards does.
            await w.billed(lot, '20', '13');
            strict_1.default.equal(await w.onRecord(job), 1000);
            strict_1.default.deepEqual(await told(part), ['10', 'CAD 130.00', 'CAD 13']);
            await w.agree('billed after finishing');
        });
    }, (0, bill_price_design_js_1.billPriceApplication)((0, bill_price_design_js_1.makingDesign)()));
});
