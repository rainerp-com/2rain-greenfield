"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-857 (estimate 150 s)
/**
 * BATCH-288: the three pieces about cost, and the income when paid of batch 287,
 * in ONE company of its own types. Worked out by hand; tax A is 5 % and claimed
 * back, of tax H (7 %) half is claimed, all invented.
 *
 * | step                                          | stock   | being built | tax claimed | owed    |
 * | the bill first: 10 at 12.00, 4.20 not claimed |  124.20 |             |       10.20 | -134.40 |
 * | 8 go into two frames, 2 hours at 40.00 wait   |   24.84 |      179.36 |             |         |
 * | both frames are finished, 89.68 each          |  204.20 |        0.00 |             |         |
 * | one is sold for 200.00                        |  114.52 |             |             |         |
 * | one of the 10 goes back, 12.00 is credited    |  102.10 |             |        9.18 | -120.96 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_288_design_js_1 = require("../helpers/batch-288-design.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const count_own_world_js_1 = require("../helpers/count-own-world.js");
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const part_for_record_bills_js_1 = require("../helpers/part-for-record-bills.js");
const postgres_js_1 = require("../helpers/postgres.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const when_paid_world_js_1 = require("../helpers/when-paid-world.js");
const operation = (local) => (0, bill_first_design_js_1.id)('operation', local);
const today = (0, made_cost_world_js_1.companyDay)();
/** Every account a figure stands on, in the order of the table below. */
const STAND = {
    bank: '1010',
    notDeposited: '1050',
    customers: '1100',
    taxA: '1190',
    taxH: '1191',
    stock: '1200',
    built: '1410',
    owed: '2000',
    notBilled: '2100',
    sales: '4000',
    sold: '5000',
    difference: '5100',
    outside: '6000',
    wages: '6100',
    lost: '5200',
};
(0, node_test_1.default)('BATCH-288: the bill first, tax not claimed, goods made with hours, sold, sent back, and paid', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-288-one-company', async ({ connection, pool }) => {
        const w = await (0, made_cost_world_js_1.madeCostWorld)('batch-288', connection, pool, (0, batch_288_design_js_1.togetherDesign)());
        try {
            await w.account('1010', 'cash', 'Bank');
            await w.account('1050', 'undeposited_funds', 'Not deposited yet');
            await w.account('5100', 'purchase_price_variance', 'Difference');
            const receive = operation(`${bill_first_design_js_1.D.arrival}_action_receive_stock`);
            const sendBack = operation(`${bill_first_design_js_1.D.sent}_action_move_goods`);
            await w.stockBooks.enable(receive);
            await w.stockBooks.enable(sendBack);
            const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(pool, w.scope);
            await taxes.account('1190', [supplier_tax_world_js_1.TAX_A]);
            await taxes.account('1191', [supplier_tax_world_js_1.TAX_H]);
            const rates = { [supplier_tax_world_js_1.TAX_A]: '5', [supplier_tax_world_js_1.TAX_B]: '7', [supplier_tax_world_js_1.TAX_H]: '7' };
            await taxes.code('A-AND-HALF', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_H], undefined, rates);
            await taxes.code('JUST-B', [supplier_tax_world_js_1.TAX_B], undefined, rates);
            await taxes.code('FIVE-NOT', [supplier_tax_world_js_1.TAX_B], undefined, { [supplier_tax_world_js_1.TAX_B]: '5' });
            /** What stands on each account now, those with nothing left out. */
            const stand = async () => {
                const all = await w.books(...Object.values(STAND));
                return Object.fromEntries(Object.keys(STAND)
                    .map((name, at) => [name, all[at]])
                    .filter(([, amount]) => Number(amount) !== 0));
            };
            const quiet = async (now) => {
                strict_1.default.deepEqual(await stand(), now);
                await w.nothingApart();
            };
            const made = async (type, values, links) => (await w.world.create(type, values, links))
                .recordId;
            const paper = async (item, code) => {
                const record = await made(bill_first_design_js_1.R.paper, {
                    name: 'Paper',
                    currency: 'CAD',
                    number: `P-${(0, node_crypto_1.randomUUID)()}`,
                    dated: (0, made_cost_world_js_1.companyDay)(-1),
                    came_on: (0, made_cost_world_js_1.companyDay)(-2),
                }, { location: w.main, supplier: w.supplier });
                await made(`${bill_first_design_js_1.R.paper}_lines`, {
                    line_number: '1',
                    description: 'Filters',
                    quantity: '10',
                    unit: 'EA',
                    unit_price: '12',
                    amount: '120',
                    tax_code: code,
                }, { parent: record, product: item, place: w.main });
                return record;
            };
            /** The review of an action, its list and all, and the one yes. */
            const press = async (type, record, action) => {
                const op = operation(`${type}_action_${action}`);
                const { entry, operationGateway, operationMediation } = w.runtime;
                const seen = await entry.run(w.manager, (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), op, record, agent_world_js_1.COMPANY));
                const done = await entry.run(w.manager, (view) => operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: op,
                    input: seen.input ?? null,
                    confirmationGrant: seen.grant ?? null,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                }, operationMediation.issueInvocation(view, 'UI')));
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const newest = async (type) => (await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, bill_first_design_js_1.id)('entity', type)).name} ORDER BY age(xmin) LIMIT 1`)).rows[0].id;
            /** Money, or a credit, used on a paper that is owed. */
            const uses = async (type, of, by, target, amount) => w.succeeded(await w.press(operation(`${type}_create`), {
                recordId: by,
                expectedRevision: (await w.world.read(of, by)).revision,
                arguments: {
                    lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }],
                },
            }));
            const paid = async (type, use, party, target, amount) => {
                const money = await made(type, {
                    name: 'Money',
                    currency: 'CAD',
                    document_date: today,
                    amount,
                }, party);
                await w.posted(operation(`${type}_action_issue`), money);
                await uses(use, type, money, target, amount);
            };
            const [filter, frame] = [
                await w.item('FILTER'),
                await w.item('FRAME'),
            ];
            let bill = '';
            let arrival = '';
            await t.test('the bill comes before the goods, a part of its tax is not claimed', async () => {
                const first = await paper(filter, 'A-AND-HALF');
                await w.move(bill_first_design_js_1.R.paper, first, 'check');
                strict_1.default.deepEqual(await stand(), {}, 'a paper alone books');
                // One press, one yes: the goods of the day they came, and the bill.
                await press(bill_first_design_js_1.R.paper, first, 'book_it');
                [arrival, bill] = [await newest(bill_first_design_js_1.D.arrival), await newest(bill_first_design_js_1.D.bill)];
                strict_1.default.deepEqual(await w.held(filter), ['10', '124.20']);
                await quiet({
                    taxA: '6.00',
                    taxH: '4.20',
                    stock: '124.20',
                    owed: '-134.40',
                });
            });
            await t.test('two frames of them and two hours stand at 179.36', async () => {
                const { recordId: job } = await w.making('Frames', frame, '2', [
                    [filter, '8'],
                ]);
                await w.choose(job, [
                    { line: 'parts', waits: true },
                    { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
                ]);
                await w.rate('40', { work: 'welding' });
                await w.take(job);
                await w.clocked(job, 120, { work: 'welding' });
                // The wage is paid: 80.00, on the account the hours leave.
                await w.scoped(async (db, release) => db.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
                    release,
                    agent_world_js_1.COMPANY,
                    JSON.stringify({ civil: today }),
                    JSON.stringify([
                        {
                            accountId: w.accounts.get('6100'),
                            side: 'D',
                            amount: 8000,
                        },
                        {
                            accountId: w.accounts.get('1010'),
                            side: 'C',
                            amount: 8000,
                        },
                    ]),
                    JSON.stringify({
                        operationReceiptId: (0, node_crypto_1.randomUUID)(),
                        entryOrdinal: 1,
                    }),
                ]));
                await w.put(job);
                const waits = {
                    bank: '-80.00',
                    taxA: '6.00',
                    taxH: '4.20',
                    stock: '24.84',
                    built: '179.36',
                    owed: '-134.40',
                };
                await quiet(waits);
                await w.finish(job, frame, '2');
                strict_1.default.deepEqual(await w.held(frame), ['2', '179.36']);
                const { built, ...rest } = waits;
                strict_1.default.ok(built);
                await quiet({ ...rest, stock: '204.20' });
            });
            await t.test('one is sold, and one filter goes back', async () => {
                const sale = await w.job('Sale', [[frame, '1']]);
                await w.confirmTake(await w.takeSlip(sale.recordId));
                const invoice = await w.drafted(part_for_record_bills_js_1.JOB_INVOICE, { item: 'Frame' }, { job: sale.recordId }, '200');
                await w.posted(operation(`${part_for_record_bills_js_1.JOB_INVOICE}_action_issue`), invoice);
                const back = await made(bill_first_design_js_1.D.sent, { name: 'Back', sent_back_at: (0, supplier_credit_world_js_1.instantOf)(new Date()) }, { arrival });
                const line = await made(`${bill_first_design_js_1.D.sent}_lines`, {
                    line_number: '1',
                    description: 'Broken',
                    quantity: '1',
                    unit: 'EA',
                }, {
                    parent: back,
                    arrival_line: (await w.linesOf(bill_first_design_js_1.D.arrival, arrival))[0],
                });
                await w.move(bill_first_design_js_1.D.sent, back, 'mark_ready');
                await w.posted(sendBack, back);
                strict_1.default.deepEqual(await w.held(filter), ['1', '12.42']);
                const credit = await made(bill_first_design_js_1.D.credit, { name: 'Credit', currency: 'CAD', document_date: today }, { supplier: w.supplier, goods_sent_back: back });
                await made(`${bill_first_design_js_1.D.credit}_lines`, { line_number: '1', quantity: '1', amount: '12' }, { parent: credit, line_sent_back: line });
                await w.posted(operation(`${bill_first_design_js_1.D.credit}_action_issue`), credit);
                await uses(batch_288_design_js_1.CREDIT_USE, bill_first_design_js_1.D.credit, credit, bill, '13.44');
                await quiet({
                    bank: '-80.00',
                    customers: '200.00',
                    taxA: '5.40',
                    taxH: '3.78',
                    stock: '102.10',
                    owed: '-120.96',
                    sales: '-200.00',
                    sold: '89.68',
                });
                await paid(batch_288_design_js_1.MONEY_IN, batch_288_design_js_1.MONEY_USE, { customer: w.customer }, invoice, '200');
                await paid(batch_288_design_js_1.PAID_OUT, batch_288_design_js_1.PAID_USE, { supplier: w.supplier }, bill, '120.96');
                await quiet({
                    bank: '-200.96',
                    notDeposited: '200.00',
                    taxA: '5.40',
                    taxH: '3.78',
                    stock: '102.10',
                    sales: '-200.00',
                    sold: '89.68',
                });
            });
            await t.test('income and costs when paid agree with that, to the cent', async () => {
                const [tenantId, environmentId, principalId, releaseId] = await w.runtime.entry.run(w.manager, (view) => Promise.resolve([
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                    view.release.releaseId,
                ]));
                const on = {
                    pool,
                    tenantId: tenantId,
                    environmentId: environmentId,
                    principalId: principalId,
                    releaseId: releaseId,
                    company: agent_world_js_1.COMPANY,
                    accounts: w.accounts,
                    table: () => strict_1.default.fail('nothing is written here'),
                };
                const told = async (goods) => {
                    const days = [(0, made_cost_world_js_1.companyDay)(-40), today];
                    return {
                        rows: (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.whenPaid)(on, goods, ...days), ({ what, account }) => `${what} ${account ?? '-'}`),
                        profit: (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.whenPaid)(on, goods, ...days), (row) => row.counts === 'yes' ? 'yes' : 'no').yes,
                        why: (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.steps)(on, goods, ...days), ({ reason }) => reason),
                    };
                };
                const bought = [`${STAND.notBilled}`, `${STAND.stock}`];
                const always = {
                    'cost 6100': -8000,
                    'income 4000': 20000,
                    'tax 1190': -540,
                    'tax 1191': -378,
                };
                // When goods count once they are paid for: 200.00 less the wage
                // and less 111.78 of goods; the hours that waited count once.
                const first = await told('paid');
                strict_1.default.deepEqual(first.rows, {
                    ...always,
                    [`goods ${bought[0]}`]: -10758,
                    [`goods ${bought[1]}`]: -420,
                });
                strict_1.default.equal(first.profit, 822);
                // When they count once sold: the profit of the books, 110.32.
                const second = await told('sold');
                strict_1.default.deepEqual(second.rows, {
                    ...always,
                    'goods 5000': -8968,
                    'moved 6100': 8000,
                    [`stock ${bought[0]}`]: -10758,
                    [`stock ${bought[1]}`]: -420,
                });
                strict_1.default.equal(second.profit, 11032);
                for (const { why, profit } of [first, second]) {
                    strict_1.default.equal(why.books, 11032);
                    for (const left of ['not_explained', 'tie_money', 'tie_owed'])
                        strict_1.default.equal(why[left], undefined, JSON.stringify(why));
                    strict_1.default.equal(Object.values(why).reduce((a, b) => a + b, 0), profit);
                }
            });
            /** The difference on some accounts while something is done. */
            const changes = async (run) => {
                const cents = async () => Object.fromEntries(Object.entries(await stand()).map(([name, amount]) => [
                    name,
                    Math.round(Number(amount) * 100),
                ]));
                const before = await cents();
                await run();
                const after = await cents();
                return Object.fromEntries(Object.keys(STAND)
                    .map((name) => [name, (after[name] ?? 0) - (before[name] ?? 0)])
                    .filter(([, amount]) => amount !== 0));
            };
            await t.test('tax not claimed on a job’s own bill waits with it: 172.50, into goods, out and back', async () => {
                const part = await w.item('BOLT');
                await w.shelf([[part, '10', '12']]);
                const gate = await w.item('GATE');
                const { recordId: job } = await w.making('Taxed work', gate, '1', [[part, '10']]);
                await w.take(job);
                await w.posted(operation(`${part_for_record_bills_js_1.OUTSIDE}_action_issue`), await w.drafted(part_for_record_bills_js_1.OUTSIDE, { item: 'Zinc', tax_code: 'FIVE-NOT' }, { job }, '50'));
                strict_1.default.deepEqual(await changes(() => w.put(job)), {
                    built: 17250,
                    sold: -12000,
                    outside: -5250,
                });
                let finish = '';
                strict_1.default.deepEqual(await changes(async () => {
                    ({ id: finish } = await w.finish(job, gate, '1'));
                }), { stock: 17250, built: -17250 });
                strict_1.default.deepEqual(await changes(async () => {
                    await w.takeOut(await w.undone(finish, '1'));
                }), { stock: -17250, built: 17250 });
                strict_1.default.deepEqual(await changes(() => w.back(job)), {
                    built: -17250,
                    sold: 12000,
                    outside: 5250,
                });
                await w.nothingApart();
            });
            await t.test('goods a job took before their bill: their part of the tax comes with the next press', async () => {
                const part = await w.item('PLATE');
                const { recordId: arrived } = await w.world.create(bill_first_design_js_1.D.arrival, {
                    name: 'Plates',
                    currency: 'CAD',
                    received_at: w.now(86_400_000),
                }, {
                    location: w.main,
                    supplier: w.supplier,
                    paper: await paper(part, 'JUST-B'),
                });
                const line = await made(`${bill_first_design_js_1.D.arrival}_lines`, {
                    line_number: '1',
                    description: 'Plates',
                    received: '10',
                    unit: 'EA',
                    unit_cost: '12',
                    amount: '120',
                    tax_code: 'JUST-B',
                }, { parent: arrived, product: part, stock_location: w.main });
                await w.move(bill_first_design_js_1.D.arrival, arrived, 'mark_ready');
                await w.posted(receive, arrived);
                const { recordId: job } = await w.making('Before the bill', await w.item('DOOR'), '1', [[part, '4']]);
                await w.take(job);
                strict_1.default.deepEqual(await changes(() => w.put(job)), {
                    built: 4800,
                    sold: -4800,
                });
                const late = await made(bill_first_design_js_1.D.bill, { name: 'Late', currency: 'CAD', document_date: today }, { supplier: w.supplier });
                await made(`${bill_first_design_js_1.D.bill}_lines`, {
                    line_number: '1',
                    billed: '10',
                    unit: 'EA',
                    price: '12',
                    amount: '120',
                    tax_code: 'JUST-B',
                }, { parent: late, delivery: line, product: part });
                strict_1.default.deepEqual(await changes(() => w.posted(operation(`${bill_first_design_js_1.D.bill}_action_issue`), late)), { stock: 504, owed: -12840, notBilled: 12000, sold: 336 });
                strict_1.default.deepEqual(await changes(() => w.put(job)), {
                    built: 336,
                    sold: -336,
                });
                await w.nothingApart();
            });
            await t.test('two counts miss the same frame and filter: 102.10 is lost once', async () => {
                const { o } = await (0, count_own_world_js_1.countOwn)(w, pool);
                const { monday, tuesday } = await o.pair([
                    { item: frame, physical: '0' },
                    { item: filter, physical: '0' },
                ]);
                strict_1.default.deepEqual(await changes(async () => strict_1.default.equal((await o.outcome(tuesday)).code, 'posted')), 
                // A frame with its hours and its part of the tax, 89.68, and a
                // filter with its part of the tax, 12.42.
                { stock: -10210, lost: 10210 });
                strict_1.default.deepEqual(await changes(async () => strict_1.default.equal((await o.outcome(monday)).code, 'INVENTORY_COUNTED_LATER')), {});
                strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
                await w.nothingApart();
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
