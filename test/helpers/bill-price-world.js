"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withBillPrice = withBillPrice;
/**
 * BILL-PRICE-1 on PostgreSQL: `withSupplierCredit`'s company, on the design in
 * which a supplier bill may say another price than its goods came in at.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const cost_home_world_js_1 = require("./cost-home-world.js");
const bill_price_design_js_1 = require("./bill-price-design.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
async function withBillPrice(slug, run, application = (0, bill_price_design_js_1.billPriceApplication)()) {
    await (0, supplier_credit_world_js_1.withSupplierCredit)(slug, async (w) => {
        await w.setup.enableIssue(w.operation.takeOut);
        await w.setup.enable(w.operation.putBack);
        await w.account('5100', 'purchase_price_variance');
        await run(await onTop(w));
    }, true, application);
}
async function onTop(w) {
    const { operation: op } = w;
    const supplier = await w.supplier('ACME');
    /** What these steps changed, account by account, in cents, debit above zero. */
    const changed = async (run) => {
        const before = await w.balances();
        await run();
        const after = await w.balances();
        return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
            .map((k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)])
            .filter(([, cents]) => cents !== 0)
            .sort(([a], [b]) => (a < b ? -1 : 1)));
    };
    /** On hand, worth and average, as the page "Inventory value" says it. */
    const told = async (item) => {
        const value = await (0, cost_home_world_js_1.valueOf)(w.runtime, cost_home_world_js_1.PEOPLE.MANAGER, item);
        strict_1.default.ok(typeof value === 'object', String(value));
        return [value.on_hand, value.inventory_value, value.average_cost];
    };
    const amountOf = (quantity, price) => String(Math.round(Number(quantity) * Number(price) * 100) / 100);
    const lot = (item, quantity, cost, at) => w.buy(supplier, item, [{ quantity, cost }], at);
    /** A draft bill of one line: `quantity` at `price`, its amount worked out here. */
    const drafted = (bought, quantity, price, header = {}) => w.draftBill(bought, [
        {
            quantity,
            price,
            amount: amountOf(quantity, price),
        },
    ], header);
    const billed = async (bought, quantity, price) => {
        const bill = await drafted(bought, quantity, price);
        const review = await w.confirm(bill, op.issueBill);
        return { bill, review };
    };
    /** Cost of sales one record carries, in cents. */
    const onRecord = async (record) => Number((await w.pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS minor
             FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.company_id,s.set_id)=(l.tenant_id,l.company_id,l.dimension_set_id)
            WHERE l.role_id='northstar.ledger:role.cost_of_sales' AND s.members @> jsonb_build_array(jsonb_build_object('recordId',$1::text))`, [record])).rows[0].minor);
    /** A second arrival of the same order line. */
    const arrive = async (bought, quantity, cost) => {
        const receipt = await w.create(supplier_credit_world_js_1.T.receipt, {
            name: 'Rest',
            currency: 'CAD',
            received_at: (0, supplier_credit_world_js_1.instantOf)(new Date()),
        }, { location: w.location, purchase_order: bought.order });
        await w.create(supplier_credit_world_js_1.T.receipt + '_lines', {
            line_number: '1',
            description: 'Goods',
            received: quantity,
            unit: 'EA',
            unit_cost: cost,
        }, {
            parent: receipt,
            product: bought.itemId,
            stock_location: w.location,
            origin: bought.orderLines[0],
        });
        await w.move(supplier_credit_world_js_1.T.receipt, receipt, 'mark_ready');
        return receipt;
    };
    /** An order of which only a part has come. */
    const buyPart = async (item, ordered, came, cost) => {
        const order = await w.create(supplier_credit_world_js_1.T.order, { name: 'Order', currency: 'CAD' }, { location: w.location, supplier });
        const orderLine = await w.create(supplier_credit_world_js_1.T.order + '_lines', {
            line_number: '1',
            description: 'Goods',
            ordered,
            unit: 'EA',
            unit_price: cost,
            amount: '0',
        }, { parent: order, product: item });
        await w.move(supplier_credit_world_js_1.T.order, order, 'open');
        const bought = {
            order,
            orderLines: [orderLine],
            receipt: order,
            lines: [],
            supplierId: supplier,
            itemId: item,
        };
        return arrived(bought, came, cost);
    };
    /** That much of the rest of the order, received as well. */
    const arrived = async (bought, came, cost) => {
        const receipt = await arrive(bought, came, cost);
        await w.confirm(receipt, op.receive);
        const { rows } = await w.pool.query('SELECT source_line_id::text AS line FROM platform.inventory_movement_facts WHERE source_record_id=$1', [receipt]);
        return { ...bought, receipt, lines: [rows[0].line] };
    };
    /** One bill of lines of several arrivals. */
    const billOf = async (lines) => {
        const bill = await w.create(supplier_credit_world_js_1.T.bill, { name: 'Bill', currency: 'CAD', document_date: (0, supplier_credit_world_js_1.dayOf)() }, { supplier });
        for (const [i, { of, quantity, price, code }] of lines.entries())
            await w.create(supplier_credit_world_js_1.T.bill + '_lines', {
                line_number: String(i + 1),
                billed: quantity,
                unit: 'EA',
                price,
                amount: amountOf(quantity, price),
                ...(code && { tax_code: code }),
            }, {
                parent: bill,
                request: of.orderLines[0],
                delivery: of.lines[0],
                product: of.itemId,
            });
        return bill;
    };
    /** An open job that asks for these goods. */
    const jobFor = async (parts, values = {}, links = {}, 
    /** What each line says beside its goods, once the job is there. */
    lineLinks = () => Promise.resolve([])) => {
        const job = await w.create(supplier_credit_world_js_1.T.sale, { name: 'Job', currency: 'CAD', ...values }, { location: w.location, customer: supplier, ...links });
        const said = await lineLinks(job);
        for (const [i, [product, quantity]] of parts.entries())
            await w.create(supplier_credit_world_js_1.T.sale + '_lines', {
                line_number: String(i + 1),
                description: 'Goods',
                ordered: quantity,
                unit_price: '1',
                amount: quantity,
            }, { parent: job, product, ...said[i] });
        await w.move(supplier_credit_world_js_1.T.sale, job, 'open');
        return job;
    };
    /** A job that takes these goods, all at once. */
    const jobWith = async (...asked) => {
        const job = await jobFor(...asked);
        await w.takeOf(job);
        return job;
    };
    /** A job and the slip of all its goods, not confirmed yet. */
    const jobSlip = async (...asked) => {
        const job = await jobFor(...asked);
        const drafted = await w.world.invoke(supplier_credit_world_js_1.T.sale + '_lines_stock_draft_take', {
            recordId: job,
        });
        strict_1.default.equal(drafted.outcome, 'succeeded', JSON.stringify(drafted));
        return { job, slip: drafted.readBack.recordId };
    };
    /** A refused return is taken apart, so it no longer holds the arrival. */
    const dropReturn = async (sent) => {
        await w.move(supplier_credit_world_js_1.T.sent, sent.id, 'reopen');
        for (const [type, id] of [
            ...sent.lines.map((line) => [supplier_credit_world_js_1.T.sent + '_lines', line]),
            [supplier_credit_world_js_1.T.sent, sent.id],
        ]) {
            const gone = await w.world.invoke(type + '_archive', {
                recordId: id,
                expectedRevision: await w.revision(type, id),
            });
            strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
        }
    };
    /** The slip of a new job for these goods, dated `at`, not confirmed yet. */
    const slipAt = async (item, quantity, at) => {
        const { job, slip } = await jobSlip([[item, quantity]]);
        await dated(supplier_credit_world_js_1.T.sale + '_lines_stock_slip', slip, 'taken_at', at);
        return { job, slip };
    };
    /** A slip's own day is set by its button; an earlier one is this file's to say. */
    const dated = (type, id, field, at) => w.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', `northstar.app:entity.${type}`)}
          SET ${(0, storage_js_1.physicalNameFor)('column', `northstar.app:field.${type}_${field}`)}=$2 WHERE record_id=$1`, [id, at]);
    const takeAt = async (item, quantity, at) => {
        const made = await slipAt(item, quantity, at);
        await w.confirm(made.slip, op.takeOut);
        return made;
    };
    /** A whole slip comes back, dated `at`. */
    const backAt = async (slip, at) => {
        const drafted = await w.world.invoke(supplier_credit_world_js_1.T.sale + '_lines_stock_draft_put_back', { recordId: slip });
        strict_1.default.equal(drafted.outcome, 'succeeded');
        const back = drafted.readBack.recordId;
        await dated(supplier_credit_world_js_1.T.sale + '_lines_stock_return', back, 'returned_at', at);
        await w.confirm(back, op.putBack);
    };
    /** The journal entries of one record, counted. */
    const entriesOf = async (record) => Number((await w.pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries WHERE record_id=$1', [record])).rows[0].n);
    return {
        ...w,
        supplierId: supplier,
        changed,
        told,
        lot,
        drafted,
        billed,
        onRecord,
        entriesOf,
        arrive,
        arrived,
        buyPart,
        billOf,
        jobWith,
        jobSlip,
        dropReturn,
        slipAt,
        takeAt,
        backAt,
    };
}
