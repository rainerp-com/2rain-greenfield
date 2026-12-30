"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.books = books;
exports.monthEnd = monthEnd;
/**
 * TASKS-BOOKS: the ten shared tasks of the forty, one after the other, in one
 * company on one database: the amounts first, then the undo, then once more.
 * What the program does otherwise than a person needs is asserted as it is
 * today, under a name that says so. Invented names and amounts only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("./count-books-world.js");
const proof_names_js_1 = require("./proof-names.js");
const tasks_books_company_js_1 = require("./tasks-books-company.js");
const tasks_books_world_js_1 = require("./tasks-books-world.js");
/** The sentence a page shows for a refusal. */
const said = (work) => work.then(() => 'done', (error) => (0, plain_refusals_js_1.plainRefusalSentence)(error) ??
    (0, ledger_refusals_js_1.issueAccountGuidance)(error) ??
    error.message);
/** What each account gained or lost between two looks at the books. */
const changes = (before, after) => Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .map((code) => [
    code,
    (Number(after[code] ?? 0) - Number(before[code] ?? 0)).toFixed(2),
])
    .filter(([, net]) => Number(net) !== 0));
const DENIED = /POLICY_DENIED|denied/u;
/** A product to the cent, as a form sends it: without closing zeros. */
const times = (a, b) => String(Number((Number(a) * Number(b)).toFixed(2)));
const TAKE = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(`${tasks_books_company_js_1.JOB}_lines`)).takeOperationId.split(':operation.')[1];
/** What a person writes on the forms of the office. */
function office(w) {
    /** One account more, or one switched off, on the company's page. */
    const account = (code, kind, label, active = 'yes', before) => w.did('account_put', {
        account_put_code: code,
        account_put_kind: kind,
        account_put_label: label,
        account_put_active: active,
        ...(before && {
            account_put_prior_label: before.label,
            account_put_prior_active: before.active,
        }),
    });
    /** A journal typed line by line, read and posted. */
    const journal = async (date, memo, lines) => {
        const id = await w.create('bookkeeping_draft', {
            kind: `${proof_names_js_1.N}option.bookkeeping_draft_kind_manual`,
            currency: 'CAD',
            date,
            memo,
        });
        for (const [at, [code, side, amount]] of lines.entries())
            await w.create('bookkeeping_draft_line', {
                number: String(at + 1),
                account_code: code,
                side: `${proof_names_js_1.N}option.bookkeeping_draft_line_side_${side}`,
                amount: String(Number(amount)),
            }, { draft: id });
        await w.press('bookkeeping_draft_ready', await w.onRecord('bookkeeping_draft', id));
        await w.post('bookkeeping_draft_post', id);
        return id;
    };
    /** A bill for anything but goods: each line says its account. */
    const bill = async (supplier, name, date, lines, actor = tasks_books_world_js_1.OWNER) => {
        const id = await w.create(tasks_books_company_js_1.BILL, { name, currency: 'CAD', document_date: date }, { supplier }, actor);
        for (const [at, line] of lines.entries())
            await w.create(`${tasks_books_company_js_1.BILL}_lines`, {
                line_number: String(at + 1),
                item: line.item,
                amount: String(Number(line.amount)),
                posting_role: `northstar.ledger:role.${line.account ?? 'expense'}`,
                ...(line.code && { account_number: line.code }),
                ...(line.from && {
                    cost_from: line.from,
                    number_of_months: line.months,
                }),
            }, { parent: id }, actor);
        const review = await w.post(`${tasks_books_company_js_1.BILL}_action_issue`, id, actor);
        return { id, review };
    };
    /** The whole of some bills paid from the bank with one payment. */
    const pay = async (supplier, name, date, bills, actor = tasks_books_world_js_1.OWNER, of = { type: tasks_books_company_js_1.PAID, uses: 'custom_office_allocation' }) => {
        const total = bills.reduce((sum, [, amount]) => sum + Number(amount), 0);
        const id = await w.create(of.type, {
            name,
            currency: 'CAD',
            document_date: date,
            amount: String(Number(total.toFixed(2))),
        }, { supplier }, actor);
        await w.post(`${of.type}_action_issue`, id, actor);
        const uses = [];
        for (const [target, amount] of bills)
            uses.push(await w.use(of.uses, of.type, id, target, amount, actor));
        return { id, uses };
    };
    /** Goods ordered from a supplier, one line for each. */
    const order = async (shop, supplier, name, goods, actor = tasks_books_world_js_1.OWNER) => {
        const id = await w.create(tasks_books_company_js_1.ORDER, { name, currency: 'CAD' }, { supplier, location: shop.store }, actor);
        const lines = [];
        for (const [at, one] of goods.entries())
            lines.push(await w.create(`${tasks_books_company_js_1.ORDER}_lines`, {
                line_number: String(at + 1),
                description: one.name,
                ordered: one.count,
                unit: 'EA',
                unit_price: one.cost,
                amount: times(one.count, one.cost),
            }, { parent: id, product: one.item }, actor));
        await w.move(tasks_books_company_js_1.ORDER, id, 'open', actor);
        return { id, lines };
    };
    /** All of an order arrives, that morning. */
    const arrive = async (shop, from, date, goods, actor = tasks_books_world_js_1.OWNER) => {
        const id = await w.create(tasks_books_company_js_1.ARRIVAL, {
            name: 'Arrival',
            currency: 'CAD',
            received_at: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: `${date}T10:00`,
            },
        }, { purchase_order: from.id, location: shop.store }, actor);
        const lines = [];
        for (const [at, one] of goods.entries())
            lines.push(await w.create(`${tasks_books_company_js_1.ARRIVAL}_lines`, {
                line_number: String(at + 1),
                description: one.name,
                received: one.count,
                unit: 'EA',
                unit_cost: one.cost,
            }, {
                parent: id,
                product: one.item,
                origin: from.lines[at],
                stock_location: shop.store,
            }, actor));
        await w.move(tasks_books_company_js_1.ARRIVAL, id, 'mark_ready', actor);
        await w.post(`${tasks_books_company_js_1.ARRIVAL}_action_receive_stock`, id, actor);
        return { id, lines };
    };
    /** The supplier's bill for what arrived, at the price the paper says. */
    const goodsBill = async (supplier, name, date, ordered, arrived, goods, actor = tasks_books_world_js_1.OWNER) => {
        const id = await w.create(tasks_books_company_js_1.GOODS_BILL, { name, currency: 'CAD', document_date: date }, { supplier }, actor);
        for (const [at, one] of goods.entries())
            await w.create(`${tasks_books_company_js_1.GOODS_BILL}_lines`, {
                line_number: String(at + 1),
                description: one.name,
                billed: one.count,
                unit: 'EA',
                price: one.cost,
                amount: times(one.count, one.cost),
            }, {
                parent: id,
                product: one.item,
                request: ordered.lines[at],
                delivery: arrived.lines[at],
            }, actor);
        return id;
    };
    /** An invoice of one line, typed and issued. */
    const invoice = async (customer, name, date, amount) => {
        const id = await w.create(tasks_books_company_js_1.INVOICE, { name, currency: 'CAD', document_date: date }, { customer });
        await w.create(`${tasks_books_company_js_1.INVOICE}_lines`, { line_number: '1', item: name, amount: String(Number(amount)) }, { parent: id });
        await w.post(`${tasks_books_company_js_1.INVOICE}_action_issue`, id);
        return id;
    };
    /** Money from a customer, for this invoice or for nothing yet. */
    const receive = async (customer, name, date, amount, invoiced) => {
        const id = await w.create(tasks_books_company_js_1.RECEIPT, {
            name,
            currency: 'CAD',
            document_date: date,
            amount: String(Number(amount)),
        }, { customer });
        await w.post(`${tasks_books_company_js_1.RECEIPT}_action_issue`, id);
        if (invoiced)
            await w.use('custom_customer_payment_uses', tasks_books_company_js_1.RECEIPT, id, invoiced, amount);
        return id;
    };
    /** Money given back from the bank, out of a payment or a credit note. */
    const giveBack = async (type, customer, source, date, amount) => {
        const id = await w.create(type, {
            name: 'Money back',
            currency: 'CAD',
            document_date: date,
            amount: String(Number(amount)),
        }, { customer });
        await w.post(`${type}_action_issue`, id, tasks_books_world_js_1.OWNER, source);
        return id;
    };
    /** Goods of the store taken out for a job, at cost. */
    const takeFor = async (shop, customer, name, goods) => {
        const id = await w.create(tasks_books_company_js_1.JOB, { name, currency: 'CAD' }, { customer, location: shop.store });
        for (const [at, one] of goods.entries())
            await w.create(`${tasks_books_company_js_1.JOB}_lines`, {
                line_number: String(at + 1),
                description: one.name,
                quantity: one.count,
                charge: '0',
            }, { parent: id, product: one.item });
        await w.move(tasks_books_company_js_1.JOB, id, 'open');
        const slip = (await w.press(TAKE, { recordId: id })).readBack.recordId;
        await w.post(`${tasks_books_company_js_1.JOB}_lines_stock_slip_take`, slip);
        return id;
    };
    return {
        account,
        journal,
        bill,
        pay,
        order,
        arrive,
        goodsBill,
        invoice,
        receive,
        giveBack,
        takeFor,
    };
}
/**
 * The money and the goods of the other shops up to that day, arranged the short
 * way with the amounts of 'The books at the end': freight stands in the price
 * the goods came in at, and what the frames cost is put right by a journal.
 */
async function otherShops(w, shop) {
    const o = office(w);
    const party = (number, name) => w.create('party', { number, name });
    const goods = (item, name, count, cost) => ({
        item,
        name,
        count,
        cost,
    });
    const bought = async (supplier, name, comes, paid, of, total) => {
        await w.clock(comes);
        const ordered = await o.order(shop, supplier, name, of);
        const arrived = await o.arrive(shop, ordered, comes, of);
        await w.clock(paid);
        const bill = await o.goodsBill(supplier, name, paid, ordered, arrived, of);
        await w.post(`${tasks_books_company_js_1.GOODS_BILL}_action_issue`, bill);
        await o.pay(supplier, `${name} paid`, paid, [[bill, total]], tasks_books_world_js_1.OWNER, {
            type: tasks_books_company_js_1.GOODS_PAID,
            uses: 'custom_supplier_payment_uses',
        });
    };
    const { parties } = shop;
    const early = {
        /** Tasks 5, 10 and 14 to 29. */
        async first() {
            parties.machines = await party('S-10', 'Northern Machines');
            parties.steel = await party('S-11', 'Ridge Steel');
            parties.pumps = await party('S-12', 'Pump House');
            parties.zinc = await party('S-13', 'Zinc Works');
            parties.aldo = parties['Aldo Reyes'];
            parties.tamsin = parties['Tamsin Howe'];
            parties.casey = parties['Casey Lund'];
            parties.ruben = parties['Ruben Oak'];
            parties.brightwater = parties['Brightwater Farm'];
            parties.elm = parties['Elm Yard'];
            parties.delmar = parties['Delmar Gates'];
            await w.clock((0, tasks_books_world_js_1.day)(1));
            // Two lines of one bill are one line of 28,800.00 in the journal, and a
            // machine is put in service from a journal line: so one bill for each.
            shop.loaders = [];
            for (const name of ['Loader L-1', 'Loader L-2'])
                shop.loaders.push((await o.bill(parties.machines, name, (0, tasks_books_world_js_1.day)(1), [
                    { item: name, amount: '14400', account: 'fixed_asset' },
                ])).id);
            await w.clock((0, tasks_books_world_js_1.day)(2));
            await o.pay(parties.machines, 'Loaders paid', (0, tasks_books_world_js_1.day)(2), shop.loaders.map((id) => [id, '14400']));
            await w.clock((0, tasks_books_world_js_1.day)(3));
            const deposit = await o.receive(parties.aldo, 'Deposit', (0, tasks_books_world_js_1.day)(3), '400');
            await w.clock((0, tasks_books_world_js_1.day)(5));
            const hire = await o.invoice(parties.aldo, 'Hire of L-1', (0, tasks_books_world_js_1.day)(5), '270');
            await w.use('custom_customer_payment_uses', tasks_books_company_js_1.RECEIPT, deposit, hire, '270');
            await o.giveBack(tasks_books_company_js_1.REFUND, parties.aldo, deposit, (0, tasks_books_world_js_1.day)(5), '130');
            await bought(parties.steel, 'Steel', (0, tasks_books_world_js_1.day)(7), (0, tasks_books_world_js_1.day)(10), [
                goods(shop.bar, 'Steel bars', '24', '14.7'),
                goods(shop.kit, 'Hinge kits', '6', '23.1'),
            ], '491.40');
            await bought(parties.pumps, 'Pumps', (0, tasks_books_world_js_1.day)(10), (0, tasks_books_world_js_1.day)(10), [goods(shop.pump, 'Fuel pumps', '2', '52')], '104');
            await o.takeFor(shop, parties.casey, 'J-1', [
                goods(shop.pump, 'Fuel pump', '1', '52'),
            ]);
            await w.clock((0, tasks_books_world_js_1.day)(11));
            const second = await o.invoice(parties.tamsin, 'Hire H-3', (0, tasks_books_world_js_1.day)(11), '270');
            const cash = await o.receive(parties.tamsin, 'Cash of H-3', (0, tasks_books_world_js_1.day)(11), '270', second);
            await w.clock((0, tasks_books_world_js_1.day)(12));
            const repair = await o.invoice(parties.casey, 'Repair J-1', (0, tasks_books_world_js_1.day)(12), '373');
            const card = await o.receive(parties.casey, 'Repair paid', (0, tasks_books_world_js_1.day)(12), '373', repair);
            await o.takeFor(shop, parties.delmar, 'Frames', [
                goods(shop.bar, 'Steel bars', '20', '14.7'),
                goods(shop.kit, 'Hinge kits', '5', '23.1'),
            ]);
            shop.waiting = [deposit, cash, card];
            await w.clock((0, tasks_books_world_js_1.day)(15));
            await o.invoice(parties.ruben, 'Two hours', (0, tasks_books_world_js_1.day)(15), '190');
            await w.clock((0, tasks_books_world_js_1.day)(17));
            shop.long = await o.invoice(parties.brightwater, 'Hire H-2', (0, tasks_books_world_js_1.day)(17), '1230');
            await w.clock((0, tasks_books_world_js_1.day)(18));
            const [line] = await w.linesOf(tasks_books_company_js_1.INVOICE, repair);
            const credit = await w.create(tasks_books_company_js_1.CREDIT, { name: 'Less labour', currency: 'CAD', document_date: (0, tasks_books_world_js_1.day)(18) }, { customer: parties.casey, invoice: repair });
            await w.create(`${tasks_books_company_js_1.CREDIT}_lines`, { line_number: '1', amount: '45' }, { parent: credit, invoice_line: line.recordId });
            await w.post(`${tasks_books_company_js_1.CREDIT}_action_issue`, credit);
            await o.giveBack(tasks_books_company_js_1.CREDIT_REFUND, parties.casey, credit, (0, tasks_books_world_js_1.day)(18), '45');
        },
        /** Tasks 31 to 35. */
        async second() {
            await w.clock((0, tasks_books_world_js_1.day)(20));
            await o.invoice(parties.brightwater, 'Yard place', (0, tasks_books_world_js_1.day)(20), '160');
            await o.invoice(parties.elm, 'Canopy, 30 percent', (0, tasks_books_world_js_1.day)(20), '1500');
            await w.clock((0, tasks_books_world_js_1.day)(24));
            await o.bill(parties.zinc, 'Galvanising', (0, tasks_books_world_js_1.day)(24), [
                { item: 'Galvanising of 5 frames', amount: '75' },
            ]);
            await w.clock((0, tasks_books_world_js_1.day)(25));
            await o.invoice(parties.delmar, 'Four frames', (0, tasks_books_world_js_1.day)(25), '1240');
            shop.late = await o.receive(parties.brightwater, 'Hire H-2 paid', (0, tasks_books_world_js_1.day)(25), '1230', shop.long);
            // 5 frames cost 409.50 and 75.00; 4 are sold at 96.90, one is our own.
            await w.clock((0, tasks_books_world_js_1.day)(29));
            await o.journal((0, tasks_books_world_js_1.day)(29), 'Galvanising to the frames, one of them ours', [
                ['1500', 'debit', '96.9'],
                ['6000', 'credit', '75'],
                ['5000', 'credit', '21.9'],
            ]);
        },
    };
    return early;
}
async function thirty(t, w, shop) {
    const o = office(w);
    await t.test('task 30: a bill that is higher than the order', async () => {
        await w.clock((0, tasks_books_world_js_1.day)(19));
        const supplier = await w.create('party', {
            number: 'S-3',
            name: 'Alder Parts',
        });
        await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.PRIYA);
        const before = await w.books();
        const ten = (cost) => [
            { item: shop.filter, name: 'Oil filters', count: '10', cost },
        ];
        const ordered = await o.order(shop, supplier, 'Filters', ten('8'), tasks_books_world_js_1.STAFF);
        // The office writes what arrived itself (ROLE-LINE-1).
        const arrived = await o.arrive(shop, ordered, (0, tasks_books_world_js_1.day)(19), ten('8'), tasks_books_world_js_1.STAFF);
        strict_1.default.equal(await w.shelf(shop.filter), '10 / 80.00');
        strict_1.default.deepEqual(changes(before, await w.books()), {
            '1200': '80.00',
            '2400': '-80.00',
        });
        const bill = await o.goodsBill(supplier, 'Filters', (0, tasks_books_world_js_1.day)(19), ordered, arrived, ten('8.3'), tasks_books_world_js_1.STAFF);
        // Today's rule: the price follows the goods, so nothing is a price
        // difference; the filters stand at 83.00.
        const issue = () => w.post(`${tasks_books_company_js_1.GOODS_BILL}_action_issue`, bill, tasks_books_world_js_1.STAFF);
        strict_1.default.match((await issue()).summary, /Oil filter \(FILTER\): 10 EA, received at CAD 8\.00 each, billed at CAD 8\.30\. The difference is CAD 3\.00 more: CAD 3\.00 goes to the goods still in stock\./u);
        const billed = { '1200': '83.00', '2000': '-83.00' };
        strict_1.default.deepEqual(changes(before, await w.books()), billed);
        strict_1.default.equal(await w.shelf(shop.filter), '10 / 83.00');
        strict_1.default.equal(await w.voided(tasks_books_company_js_1.GOODS_BILL, bill, tasks_books_world_js_1.STAFF), 'succeeded');
        strict_1.default.deepEqual(changes(before, await w.books()), {
            '1200': '80.00',
            '2400': '-80.00',
        });
        strict_1.default.equal(await w.shelf(shop.filter), '10 / 80.00');
        const again = await o.goodsBill(supplier, 'Filters', (0, tasks_books_world_js_1.day)(19), ordered, arrived, ten('8.3'), tasks_books_world_js_1.STAFF);
        await w.post(`${tasks_books_company_js_1.GOODS_BILL}_action_issue`, again, tasks_books_world_js_1.STAFF);
        strict_1.default.deepEqual(changes(before, await w.books()), billed);
    });
}
const CUSTOMERS = [
    'Aldo Reyes',
    'Tamsin Howe',
    'Casey Lund',
    'Ruben Oak',
    'Brightwater Farm',
    'Elm Yard',
    'Delmar Gates',
    'Maple Farm',
    'Corner Bakery',
    'North Marina',
];
async function books(t, w) {
    const o = office(w);
    await w.ownerSeat();
    await w.clock((0, tasks_books_world_js_1.day)(1));
    await t.test('task 1: the books are opened', async () => {
        await w.did('books_start_set', { books_start_date: (0, tasks_books_world_js_1.day)(1) });
        await w.did('chart_setup', {
            chart_setup_starter: 'canada',
            chart_setup_version: '3',
            chart_setup_jurisdiction: 'CA',
        });
        await o.account('1000', 'cash', 'Cash on hand', 'no', {
            label: 'Cash on hand',
            active: 'yes',
        });
        await o.account('1590', 'accumulated_depreciation', 'Accumulated depreciation');
        // The chart of today brings 1200 Inventory with it.
        strict_1.default.match(await w.account('1200'), /"name":"Inventory"/u);
        const opened = () => o.journal((0, tasks_books_world_js_1.day)(1), 'The owner puts money in', [
            ['1010', 'debit', '60000'],
            ['3000', 'credit', '60000'],
        ]);
        const first = await opened();
        const even = { '1010': '60000.00', '3000': '-60000.00' };
        strict_1.default.deepEqual(await w.books(), even);
        // Undo: a posted journal has no Reverse; the same journal the other way
        // round takes it back, and both stay readable.
        const back = await o.journal((0, tasks_books_world_js_1.day)(1), 'Taken back: the owner puts money in', [
            ['1010', 'credit', '60000'],
            ['3000', 'debit', '60000'],
        ]);
        strict_1.default.deepEqual(await w.books(), {});
        strict_1.default.equal(await w.entries(), 2);
        for (const id of [first, back])
            strict_1.default.match((await w.visit(w.urlOf('bookkeeping_draft', id))).text, /Lifecycle Posted/u);
        await opened();
        strict_1.default.deepEqual(await w.books(), even);
    });
    const shop = {
        store: '',
        bar: '',
        kit: '',
        pump: '',
        filter: '',
        supplier: '',
        parties: {},
    };
    await t.test('task 2: buying, stock and selling are there', async () => {
        for (const type of tasks_books_company_js_1.SIX_KINDS) {
            const { status, text } = await w.visit(w.listUrl(type));
            strict_1.default.equal(status, 200, text.slice(0, 400));
        }
        shop.store = await w.create('location', {
            code: 'MAIN',
            name: 'Main store',
            type: `${proof_names_js_1.N}option.warehouse`,
        });
        const item = (sku, name) => w.create('item', { sku, name, base_unit: 'EA' });
        shop.bar = await item('BAR', 'Steel bar');
        shop.kit = await item('KIT', 'Hinge kit');
        shop.pump = await item('PUMP', 'Fuel pump');
        shop.filter = await item('FILTER', 'Oil filter');
        for (const [operation, cost] of [
            [`${tasks_books_company_js_1.ARRIVAL}_action_receive_stock`],
            [`${tasks_books_company_js_1.SALE}_lines_stock_slip_take`, '5000'],
            [`${tasks_books_company_js_1.JOB}_lines_stock_slip_take`, '5000'],
        ])
            await w.press('bookkeeping_stock_setup', await w.onRecord('legal_entity', agent_world_js_1.COMPANY, {
                operationId: `${proof_names_js_1.N}operation.${operation}`,
                inventoryAccount: await w.account('1200'),
                clearingAccount: await w.account('2400'),
                ...(cost && { costOfSalesAccount: await w.account(cost) }),
                permanent: 'yes',
            }));
        for (const one of [shop.bar, shop.kit, shop.pump, shop.filter])
            strict_1.default.equal(await w.shelf(one), '0 / 0.00');
        strict_1.default.equal(await w.entries(), 3, 'the set-up wrote in the books');
        // Undo: an item nobody used is archived; a design that is live has no undo
        // for the owner, as the task says.
        const wrong = await item('WRONG', 'Never used');
        strict_1.default.equal(await w.tried('item_archive', await w.onRecord('item', wrong)), 'succeeded');
    });
    await t.test('task 4: the old customer list', async (s) => {
        const entries = await w.entries();
        /** The live customers by their names. */
        const customers = async () => Object.fromEntries((await w.shared('party')).flatMap((one) => {
            const name = String(one.values[`${proof_names_js_1.N}field.party_name`]);
            return CUSTOMERS.includes(name)
                ? [[name, one.recordId]]
                : [];
        }));
        await s.test('twelve rows from a file: rows 7 and 11 are named, ten are saved; taken back in one press, and again', async () => {
            const list = await w.visit(w.listUrl('party'));
            strict_1.default.equal(list.status, 200);
            strict_1.default.match(list.text, /Import from a file/u);
            strict_1.default.equal(await w.takesFiles(), true);
            // Row 7 has no name; row 11 has the number of row 3 and another name (two
            // rows that are the same in every cell are asked about, file-import.test).
            const rows = [
                ...CUSTOMERS.slice(0, 6).map((name, at) => [at + 1, name]),
                [12, ''],
                ...CUSTOMERS.slice(6, 9).map((name, at) => [at + 7, name]),
                [3, 'Casey Lund Rentals'],
                [10, CUSTOMERS[9]],
            ];
            const file = {
                name: 'customers.csv',
                text: [
                    'Party number,Party name',
                    ...rows.map(([number, name]) => `C-${String(number)},${String(name)}`),
                    '',
                ].join('\n'),
            };
            const kind = { [`kind:${proof_names_js_1.N}option.customer`]: 'yes' };
            const first = await w.fromFile('party', file, kind);
            strict_1.default.match(first.check, /10 of 12 rows are good/u);
            strict_1.default.match(first.check, /8 Party name This value is required/u);
            strict_1.default.match(first.check, /12 Party number /u);
            strict_1.default.match(first.done, /Added 10 records/u);
            strict_1.default.equal(Object.keys(await customers()).length, 10);
            strict_1.default.match(await first.takeBack(), /10 records archived/u);
            strict_1.default.deepEqual(await customers(), {});
            await w.fromFile('party', file, kind);
            Object.assign(shop.parties, await customers());
            strict_1.default.equal(CUSTOMERS.filter((name) => shop.parties[name]).length, 10);
        });
        // Nothing is in the books.
        // The same number twice is refused; the same name twice is not.
        const typed = (number, name) => w.tried('party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [`${proof_names_js_1.N}field.party_number`]: number,
                [`${proof_names_js_1.N}field.party_name`]: name,
            },
            relations: {},
        });
        strict_1.default.match(await typed('C-3', 'Casey Lund'), /"Party number" already has this value on another record/u);
        strict_1.default.match(await typed('C-12', ''), /MODULE_REQUIRED_FIELD_MISSING/u);
        strict_1.default.equal(await w.entries(), entries);
    });
    await t.test('task 38, day 1: the budget is entered', async () => {
        for (const [account, amount] of [
            ['4000', '5500'],
            ['5000', '500'],
            ['6000', '1000'],
        ])
            await w.create(tasks_books_company_js_1.BUDGET, { account, month: (0, tasks_books_world_js_1.day)(1), amount });
    });
    await w.clock((0, tasks_books_world_js_1.day)(2));
    await t.test('task 8: the rent, and a year of insurance', async (s) => {
        await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.PRIYA);
        await s.test('TODAY MISSING: a role of one company adds no supplier', async () => {
            strict_1.default.match(await w.tried('party_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [`${proof_names_js_1.N}field.party_number`]: 'S-0',
                    [`${proof_names_js_1.N}field.party_name`]: 'Nobody',
                },
                relations: {},
            }, tasks_books_world_js_1.STAFF), DENIED);
        });
        const landlord = await w.create('party', {
            number: 'S-1',
            name: 'Yard Lane Rentals',
        });
        const insurer = await w.create('party', {
            number: 'S-2',
            name: 'Harbour Insurance',
        });
        const before = await w.books();
        const rented = [{ item: 'Yard rent of January', amount: '850' }];
        await s.test('with a second account for costs the bill says which: 850.00 on Rent', async () => {
            await o.account('6050', 'expense', 'Rent');
            strict_1.default.match(await said(o.bill(landlord, 'Rent', (0, tasks_books_world_js_1.day)(2), rented, tasks_books_world_js_1.STAFF)), /^Line 1 says no account, and this company has more than one of the kind “Expense”/u);
            const { id } = await o.bill(landlord, 'Rent', (0, tasks_books_world_js_1.day)(2), [{ ...rented[0], code: '6050' }], tasks_books_world_js_1.STAFF);
            strict_1.default.deepEqual(changes(before, await w.books()), {
                '2000': '-850.00',
                '6050': '850.00',
            });
            strict_1.default.equal(await w.voided(tasks_books_company_js_1.BILL, id, tasks_books_world_js_1.STAFF), 'succeeded');
            strict_1.default.deepEqual(await w.books(), before);
            await o.account('6050', 'expense', 'Rent', 'no', {
                label: 'Rent',
                active: 'yes',
            });
        });
        const both = async () => {
            const rent = await o.bill(landlord, 'Rent', (0, tasks_books_world_js_1.day)(2), rented, tasks_books_world_js_1.STAFF);
            const cover = await o.bill(insurer, 'Insurance', (0, tasks_books_world_js_1.day)(2), [
                {
                    item: 'Insurance of 12 months',
                    amount: '1440',
                    from: (0, tasks_books_world_js_1.day)(1),
                    months: '12',
                },
            ], tasks_books_world_js_1.STAFF);
            strict_1.default.match(cover.review.summary, /CAD 1440\.00 waits in Prepaid expenses and is booked as a cost in 12 monthly shares, 2026-01 to 2026-12: 120\.00 a month\./u);
            const owed = { '1400': '1440.00', '2000': '-2290.00', '6000': '850.00' };
            strict_1.default.deepEqual(changes(before, await w.books()), owed);
            const paid = [
                await o.pay(landlord, 'Rent paid', (0, tasks_books_world_js_1.day)(2), [[rent.id, '850']], tasks_books_world_js_1.STAFF),
                await o.pay(insurer, 'Paid', (0, tasks_books_world_js_1.day)(2), [[cover.id, '1440']], tasks_books_world_js_1.STAFF),
            ];
            strict_1.default.deepEqual(changes(before, await w.books()), {
                '1010': '-2290.00',
                '1400': '1440.00',
                '6000': '850.00',
            });
            return { bills: [rent.id, cover.id], paid };
        };
        const { bills, paid } = await both();
        // Undo: the payments first, then the bills.
        for (const { id, uses } of paid) {
            for (const one of uses)
                await w.release('custom_office_allocation', tasks_books_company_js_1.PAID, id, one, tasks_books_world_js_1.STAFF);
            strict_1.default.equal(await w.voided(tasks_books_company_js_1.PAID, id, tasks_books_world_js_1.STAFF), 'succeeded');
        }
        for (const id of bills)
            strict_1.default.equal(await w.voided(tasks_books_company_js_1.BILL, id, tasks_books_world_js_1.STAFF), 'succeeded');
        strict_1.default.deepEqual(await w.books(), before);
        await both();
    });
    const others = await otherShops(w, shop);
    await others.first();
    await thirty(t, w, shop);
    await others.second();
    return shop;
}
void [tasks_books_company_js_1.GOODS_BILL, tasks_books_company_js_1.ILSE, tasks_books_company_js_1.INVOICE, tasks_books_company_js_1.OMAR, tasks_books_company_js_1.ORDER, tasks_books_company_js_1.THEO, DENIED];
async function monthEnd(t, w, shop) {
    const o = office(w);
    await t.test('task 36: the store is counted', async () => {
        await w.clock((0, tasks_books_world_js_1.day)(30));
        await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.OMAR);
        const before = await w.books();
        const opt = (name) => `${proof_names_js_1.N}option.stock_count_${name}`;
        const review = async (id) => w.press('stock_count_review', await w.onRecord('stock_count', id), tasks_books_world_js_1.STAFF);
        const post = (id, actor = tasks_books_world_js_1.OWNER) => w.shownStep('stock_count_post', id, 'stock_count', actor);
        /** Omar counts everything in the store and sends it for review. */
        const count = async () => {
            const id = await w.create('stock_count', {
                kind: opt('kind_initial'),
                state: opt('state_draft'),
                location_id: shop.store,
                counted_at: new Date().toISOString(),
                reason_code: 'PHYSICAL_COUNT',
                reason_narrative: 'Lost',
                count_type: opt('count_type_annual'),
                counting_mode: opt('counting_mode_open'),
            }, {}, tasks_books_world_js_1.STAFF);
            await w.press('stock_count_start', await w.onRecord('stock_count', id), tasks_books_world_js_1.STAFF);
            const lines = await w.world.list(`${proof_names_js_1.N}query.stock_count_line_list`, {
                parentScope: {
                    recordId: id,
                    relationId: `${proof_names_js_1.N}relation.stock_count_line_session`,
                },
            });
            strict_1.default.equal(lines.length, 4, 'not everything in the store is listed');
            const counted = {
                [shop.bar]: '4',
                [shop.kit]: '0',
                [shop.pump]: '1',
                [shop.filter]: '10',
            };
            for (const line of lines)
                await w.edit('stock_count_line', line.recordId, {
                    physical_quantity: counted[String(line.values[`${proof_names_js_1.N}field.stock_count_line_item_id`])],
                }, tasks_books_world_js_1.STAFF);
            await review(id);
            return id;
        };
        const first = await count();
        // Closed until the installer opens it by name with the owner's yes.
        await strict_1.default.rejects(post(first), /Posting counts and stock adjustments into the books is not open here yet\. Nothing was changed\./u);
        await (0, count_books_world_js_1.openStockDifferences)(w.pool);
        await strict_1.default.rejects(post(first), /has no account for stock differences yet, so nothing was posted and stock did not change\. On the company page, use Put account to add one of the kind stock_differences, for example 5200 Stock differences\./u);
        await o.account('5200', 'stock_differences', 'Stock differences');
        // Omar counts; the yes is Nora's.
        await strict_1.default.rejects(post(first, tasks_books_world_js_1.STAFF), DENIED);
        const lost = { '1200': '-23.10', '5200': '23.10' };
        const shown = await post(first);
        strict_1.default.match(shown.summary, /^CAD 23\.10 goes from Inventory to 5200 Stock differences\./u);
        strict_1.default.deepEqual(shown.rows.map((row) => row.slice(1)), [['Hinge kit', '-1 EA', 'CAD -23.10']]);
        strict_1.default.deepEqual(changes(before, await w.books()), lost);
        const shelves = () => Promise.all([shop.bar, shop.kit, shop.pump, shop.filter].map((one) => w.shelf(one)));
        const left = ['4 / 58.80', '0 / 0.00', '1 / 52.00', '10 / 83.00'];
        strict_1.default.deepEqual(await shelves(), left);
        // Undo: the count reversed.
        const back = await w.create('stock_count', {
            kind: opt('kind_reversal'),
            state: opt('state_counting'),
            location_id: shop.store,
            counted_at: new Date().toISOString(),
            reason_code: 'REVERSE',
            reason_narrative: 'Counted wrong',
        }, { supersedes: first }, tasks_books_world_js_1.STAFF);
        await review(back);
        await post(back);
        strict_1.default.deepEqual(await w.books(), before);
        strict_1.default.equal(await w.shelf(shop.kit), '1 / 23.10');
        await post(await count());
        strict_1.default.deepEqual(changes(before, await w.books()), lost);
        strict_1.default.deepEqual(await shelves(), left);
    });
    await t.test('task 8, day 31: a month of the insurance', async (s) => {
        await w.clock(tasks_books_world_js_1.LAST);
        const before = await w.books();
        const share = { '1400': '-120.00', '6000': '120.00' };
        await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.PRIYA);
        await s.test('the right to book the month opens no company page; the box “May book the month’s due costs” does, and the office books 120.00', async () => {
            strict_1.default.match(await said(w.post('bookkeeping_recognition_run', agent_world_js_1.COMPANY, tasks_books_world_js_1.STAFF)), DENIED);
            strict_1.default.match((await w.visit(w.urlOf('legal_entity', agent_world_js_1.COMPANY), tasks_books_world_js_1.STAFF)).text, /Access denied/u);
            strict_1.default.deepEqual(await w.books(), before);
            // ROLE-SHARED-1.
            await w.grant(tasks_books_world_js_1.STAFF, {
                ...tasks_books_company_js_1.PRIYA,
                ticks: [...tasks_books_company_js_1.PRIYA.ticks, 'prepareMonth'],
            });
            const own = await w.visit(w.urlOf('legal_entity', agent_world_js_1.COMPANY), tasks_books_world_js_1.STAFF);
            strict_1.default.match(own.text, /Book the months that are due/u);
            strict_1.default.doesNotMatch(own.text, /Close books through|Reopen books/u);
            const { summary } = await w.post('bookkeeping_recognition_run', agent_world_js_1.COMPANY, tasks_books_world_js_1.STAFF, undefined, 'tick');
            strict_1.default.match(summary, /2026-01 \(1 of 12\): 120\.00\./u);
            strict_1.default.deepEqual(changes(before, await w.books()), share);
            // Taking a run back is not hers.
            strict_1.default.match(await said(w.post('bookkeeping_recognition_reverse', agent_world_js_1.COMPANY, tasks_books_world_js_1.STAFF, undefined, 'tick')), DENIED);
            await w.post('bookkeeping_recognition_reverse', agent_world_js_1.COMPANY);
            strict_1.default.deepEqual(await w.books(), before);
            await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.PRIYA);
        });
        const { summary } = await w.post('bookkeeping_recognition_run', agent_world_js_1.COMPANY);
        strict_1.default.match(summary, /2026-01 \(1 of 12\): 120\.00\./u);
        strict_1.default.deepEqual(changes(before, await w.books()), share);
        await w.post('bookkeeping_recognition_reverse', agent_world_js_1.COMPANY);
        strict_1.default.deepEqual(await w.books(), before);
        await w.post('bookkeeping_recognition_run', agent_world_js_1.COMPANY);
        strict_1.default.deepEqual(changes(before, await w.books()), share);
    });
    await t.test('task 39: the bank', async () => {
        const before = await w.books();
        const numbers = async (ids) => (await Promise.all(ids.map((id) => w.entriesOf(id)))).flat();
        /** The waiting receipts ticked on the page of the deposit. */
        const deposit = async (date, receipts, total) => {
            await w.clock(date);
            return w.did('bank_deposit', {
                bank_deposit_date: date,
                bank_deposit_bank: '1010',
                ...Object.fromEntries((await numbers(receipts)).map((entry) => [
                    `bank_deposit_receipts@${entry}:2`,
                    'yes',
                ])),
                bank_deposit_total: total,
            });
        };
        strict_1.default.match(await deposit((0, tasks_books_world_js_1.day)(15), shop.waiting, '1043.00'), /3 payments: .*CAD 400\.00; .*CAD 270\.00; .*CAD 373\.00/u);
        await deposit((0, tasks_books_world_js_1.day)(26), [shop.late], '1230.00');
        const banked = { '1010': '2273.00', '1050': '-2273.00' };
        strict_1.default.deepEqual(changes(before, await w.books()), banked);
        strict_1.default.equal((await w.books())['1050'], undefined);
        await w.clock(tasks_books_world_js_1.LAST);
        // The bank's own file: what a bank saw of the month. What was undone in the
        // books never reached it.
        const moved = await w.bankLines();
        const file = [
            ...moved.map(({ date, amount }) => `${date},${amount},Bank`),
            `${tasks_books_world_js_1.LAST},-14.50,Monthly fee`,
        ];
        strict_1.default.deepEqual(moved.map(({ amount }) => amount), [
            '60000.00',
            '-850.00',
            '-1440.00',
            '-28800.00',
            '-130.00',
            '-491.40',
            '-104.00',
            '1043.00',
            '-45.00',
            '1230.00',
        ]);
        const fee = String(file.length);
        // Priya prepares: the file and its matches, on the company's page by the
        // box of her role. What posts, completes or opens again is Nora's.
        await w.grant(tasks_books_world_js_1.STAFF, { ...tasks_books_company_js_1.PRIYA, ticks: [...tasks_books_company_js_1.PRIYA.ticks, 'prepareMonth'] });
        const hers = await w.visit(w.urlOf('legal_entity', agent_world_js_1.COMPANY), tasks_books_world_js_1.STAFF);
        strict_1.default.match(hers.text, /Start bank reconciliation/u);
        strict_1.default.match(hers.text, /Match statement lines/u);
        strict_1.default.doesNotMatch(hers.text, /Complete bank reconciliation|Post bank fee or interest|Reopen bank reconciliation|Deposit receipts/u);
        const statement = {
            bank_statement_bank: '1010',
            bank_statement_currency: 'CAD',
            bank_statement_start: (0, tasks_books_world_js_1.day)(1),
            bank_statement_end: tasks_books_world_js_1.LAST,
            bank_statement_opening: '0.00',
            bank_statement_closing: '30398.10',
            bank_statement_csv: ['Date,Amount,Description', ...file, ''].join('\r\n'),
        };
        await w.did('bank_statement', statement, tasks_books_world_js_1.STAFF);
        const pairs = {
            bank_match_bank: '1010',
            bank_match_pairs: moved
                .map(({ entry }, at) => `${String(at + 1)}=${entry}`)
                .join(', '),
        };
        await w.did('bank_match', pairs, tasks_books_world_js_1.STAFF);
        // To prepare books nothing.
        strict_1.default.deepEqual(changes(before, await w.books()), banked);
        await w.grant(tasks_books_world_js_1.STAFF, tasks_books_company_js_1.PRIYA);
        const complete = async () => {
            await w.did('bank_line_post', {
                bank_line_post_bank: '1010',
                bank_line_post_line: fee,
                bank_line_post_account: '6100',
            });
            strict_1.default.deepEqual(changes(before, await w.books()), {
                ...banked,
                '1010': '2258.50',
                '6100': '14.50',
            });
            strict_1.default.equal((await w.books())['1010'], '30398.10');
            return w.did('bank_complete', { bank_complete_bank: '1010' });
        };
        // Only the pairs that were undone in the books are left, 0.00 together.
        strict_1.default.match(await complete(), /0\.00 CAD \(statement 2026-01-01 to 2026-01-31\)/u);
        // Undo: opened again with a reason, and the fee taken back.
        await w.did('bank_reopen', {
            bank_reopen_bank: '1010',
            bank_reopen_reason: 'The fee belongs to next month',
        });
        await w.did('bank_match', {
            bank_match_bank: '1010',
            bank_match_unmatch: fee,
        });
        strict_1.default.deepEqual(changes(before, await w.books()), banked);
        await complete();
    });
    const run = { fixed_asset_run_month: (0, tasks_books_world_js_1.day)(1).slice(0, 7) };
    await t.test('task 40: a month of the two loaders', async (s) => {
        const before = await w.books();
        // A second account for costs stops no bill any more (BILL-ACCOUNT-1).
        await o.account('6200', 'expense', 'Depreciation');
        await w.did('fixed_asset_accounts', {
            fixed_asset_accounts_accumulated_account_code: '1590',
            fixed_asset_accounts_expense_account_code: '6200',
            fixed_asset_accounts_disposal_account_code: '6900',
        });
        for (const [at, id] of shop.loaders.entries())
            await w.did('fixed_asset_register', {
                fixed_asset_register_description: `Loader L-${String(at + 1)}`,
                fixed_asset_register_entry_number: (await w.entriesOf(id))[0],
                fixed_asset_register_line_number: '1',
                fixed_asset_register_in_service: (0, tasks_books_world_js_1.day)(1),
                fixed_asset_register_life_months: '48',
                fixed_asset_register_residual: '0',
            });
        await s.test('two machines on one bill are two lines of the journal, and the second goes in service by its own', async () => {
            const { id } = await o.bill(shop.parties.machines, 'Two', tasks_books_world_js_1.LAST, [
                { item: 'Machine A', amount: '100', account: 'fixed_asset' },
                { item: 'Machine B', amount: '100', account: 'fixed_asset' },
            ]);
            const [entry] = await w.entriesOf(id);
            await w.did('fixed_asset_register', {
                fixed_asset_register_description: 'Machine B',
                fixed_asset_register_entry_number: entry,
                fixed_asset_register_line_number: '2',
                fixed_asset_register_in_service: tasks_books_world_js_1.LAST,
                fixed_asset_register_life_months: '48',
                fixed_asset_register_residual: '0',
            });
            await w.did('fixed_asset_register', {
                fixed_asset_register_withdraw_asset_number: '3',
            });
            strict_1.default.equal(await w.voided(tasks_books_company_js_1.BILL, id), 'succeeded');
            strict_1.default.deepEqual(await w.books(), before);
        });
        const review = await w.did('fixed_asset_run', run);
        strict_1.default.match(review, /Loader L-1: 300\.00 CAD posts.*Loader L-2: 300\.00 CAD posts/u);
        strict_1.default.deepEqual(changes(before, await w.books()), {
            '1590': '-600.00',
            '6200': '600.00',
        });
    });
    await t.test('task 38: the budget against what happened', async (s) => {
        const compared = async () => {
            const [accounts, whole] = (await w.statement('income_statement')).tables;
            return {
                accounts: Object.fromEntries(accounts.rows.map(({ cells }) => [cells[2], cells.slice(4, 7)])),
                whole: Object.fromEntries(whole.rows.map(({ cells }) => [cells[1], cells.slice(2, 5)])),
            };
        };
        const books = await w.books();
        const month = {
            accounts: {
                '4000': ['5188.00', '5500.00', '-312.00, less income than budgeted'],
                '5000': ['439.60', '500.00', '60.40 under budget'],
                '5200': ['23.10', 'No budget', ''],
                '6000': ['970.00', '1000.00', '30.00 under budget'],
                '6100': ['14.50', 'No budget', ''],
                '6200': ['600.00', 'No budget', ''],
            },
            // BUDGET-GROUPS-1: the same figures, by the kind of their account.
            whole: {
                Income: ['5188.00', '5500.00', '-312.00, less income than budgeted'],
                'Cost of sales': [
                    '462.70',
                    '500.00',
                    '37.30 under budget; 23.10 without a budget (5200)',
                ],
                'Gross result': [
                    '4725.30',
                    '5000.00',
                    '-274.70, worse than budgeted; costs 23.10 without a budget (5200)',
                ],
                'Operating expenses': [
                    '1584.50',
                    '1000.00',
                    '584.50 over budget; 614.50 without a budget (6100; 6200)',
                ],
                Result: [
                    '3140.80',
                    '4000.00',
                    '-859.20, worse than budgeted; costs 637.60 without a budget (5200; 6100; 6200)',
                ],
            },
        };
        strict_1.default.deepEqual(await compared(), month);
        await s.test('a line for each group of accounts: 37.30 under and 584.50 over', async () => {
            const { whole } = await compared();
            // 439.60 + 23.10 against 500.00; 970.00 + 14.50 + 600.00 against 1,000.00.
            strict_1.default.deepEqual(whole['Cost of sales'], [
                '462.70',
                '500.00',
                '37.30 under budget; 23.10 without a budget (5200)',
            ]);
            strict_1.default.deepEqual(whole['Operating expenses'], [
                '1584.50',
                '1000.00',
                '584.50 over budget; 614.50 without a budget (6100; 6200)',
            ]);
        });
        // Undo: a line of the budget changed; only the comparison moves.
        const row = (await w.world.list(`${proof_names_js_1.N}query.${tasks_books_company_js_1.BUDGET}_list`)).find(({ values }) => values[`${proof_names_js_1.N}field.${tasks_books_company_js_1.BUDGET}_account`] === '6000');
        await w.edit(tasks_books_company_js_1.BUDGET, row.recordId, { amount: '1200' });
        const { accounts, whole } = await compared();
        strict_1.default.deepEqual(accounts['6000'], [
            '970.00',
            '1200.00',
            '230.00 under budget',
        ]);
        strict_1.default.equal(whole.Result[1], '3800.00');
        strict_1.default.deepEqual(await w.books(), books);
        await w.edit(tasks_books_company_js_1.BUDGET, row.recordId, { amount: '1000' });
        strict_1.default.deepEqual(await compared(), month);
    });
    await t.test('task 40: the month is closed', async (s) => {
        const end = await w.books();
        strict_1.default.deepEqual(end, {
            '1010': '30398.10',
            '1100': '3090.00',
            '1200': '193.80',
            '1400': '1320.00',
            '1500': '28896.90',
            '1590': '-600.00',
            '2000': '-158.00',
            '3000': '-60000.00',
            '4000': '-5188.00',
            '5000': '439.60',
            '5200': '23.10',
            '6000': '970.00',
            '6100': '14.50',
            '6200': '600.00',
        });
        const [, both] = (await w.statement('balance_sheet')).tables;
        strict_1.default.deepEqual(both.rows.map(({ cells }) => [cells[1], cells[2], cells[4]]), [
            ['Current assets', '35001.90', ''],
            ['Fixed assets', '28296.90', ''],
            ['Assets', '63298.80', ''],
            ['Current liabilities', '158.00', ''],
            ['Equity', '63140.80', ''],
            ['Liabilities and equity', '63298.80', ''],
            ['Difference', '0.00', 'Balanced'],
        ]);
        /** Who owes what, each with its total, beside the account. */
        const owing = async (direction, total, each) => {
            const { text } = await w.visit(`/?openAccounts=${direction}&company=${agent_world_js_1.COMPANY}&day=${tasks_books_world_js_1.LAST}`);
            strict_1.default.ok(text.includes(`this total equals the ledger’s ${direction} account, ${total}.`), text);
            for (const [name, amount] of Object.entries(each))
                strict_1.default.match(text, new RegExp(`${name} (?:[\\d.,]+ )+${amount} `, 'u'));
        };
        await owing('receivable', '3,090.00', {
            'Brightwater Farm': '160.00',
            'Delmar Gates': '1,240.00',
            'Elm Yard': '1,500.00',
            'Ruben Oak': '190.00',
        });
        await owing('payable', '158.00', {
            'Alder Parts': '83.00',
            'Zinc Works': '75.00',
        });
        // The store is worth what its account holds.
        strict_1.default.deepEqual(await Promise.all([shop.bar, shop.kit, shop.pump, shop.filter].map((one) => w.shelf(one))), ['4 / 58.80', '0 / 0.00', '1 / 52.00', '10 / 83.00']);
        const close = (prior = '') => ({
            books_close_date: tasks_books_world_js_1.LAST,
            ...(prior && { books_close_prior: prior }),
        });
        await s.test('on its last day the month cannot be closed, and the page says why', async () => {
            const { done } = await w.task('books_close', close());
            strict_1.default.match(done, /A month can be closed from the day after its last day\./u);
            strict_1.default.doesNotMatch(done, /Earlier steps may have committed/u);
        });
        await w.clock('2026-02-01', '09:00');
        await w.did('books_close', close());
        const late = await w.create(tasks_books_company_js_1.BILL, { name: 'Late', currency: 'CAD', document_date: tasks_books_world_js_1.LAST }, { supplier: shop.parties.zinc });
        await w.create(`${tasks_books_company_js_1.BILL}_lines`, {
            line_number: '1',
            item: 'Late',
            amount: '10',
            posting_role: 'northstar.ledger:role.expense',
        }, { parent: late });
        await s.test('the bill is refused, and the page names the closed month', async () => {
            const at = w.urlOf(tasks_books_company_js_1.BILL, late);
            const pressed = await w.visit(at, tasks_books_world_js_1.OWNER, (0, tasks_books_world_js_1.formWith)((await w.visit(at)).html, `operation.${tasks_books_company_js_1.BILL}_action_issue`));
            strict_1.default.equal(pressed.status, 422);
            strict_1.default.match(pressed.text, /The books are closed through 31 January 2026\. Use a later date, or ask who may reopen them\./u);
        });
        strict_1.default.deepEqual(await w.books(), end);
        // Undo: opened again with a reason, one machine's month taken back and run
        // once more, and closed.
        await w.did('books_reopen', {
            books_reopen_date: '2025-12-31',
            books_reopen_prior: tasks_books_world_js_1.LAST,
            books_reopen_reason: 'The month of loader L-1 again',
        });
        await w.did('fixed_asset_run', {
            ...run,
            fixed_asset_run_reverse_asset_number: '1',
        });
        strict_1.default.deepEqual(changes(end, await w.books()), {
            '1590': '300.00',
            '6200': '-300.00',
        });
        await w.did('fixed_asset_run', run);
        strict_1.default.deepEqual(await w.books(), end);
        await w.did('books_close', close('2025-12-31'));
        strict_1.default.match(await w.post(`${tasks_books_company_js_1.BILL}_action_issue`, late).then(() => 'done', (error) => (0, plain_refusals_js_1.refusalSentence)(error) ?? String(error)), /The books are closed through 31 January 2026\./u);
        strict_1.default.deepEqual(await w.books(), end);
    });
    await t.test('task 4, at the end: a customer nobody used goes', async () => {
        const gone = async (name) => {
            // The file said that each is a customer: that stands beside the name.
            for (const { recordId } of await w.shared('party_role', {
                recordId: shop.parties[name],
                relationId: `${proof_names_js_1.N}relation.party_role_party`,
            }))
                await w.tried('party_role_archive', await w.onRecord('party_role', recordId));
            return w.tried('party_archive', await w.onRecord('party', shop.parties[name]));
        };
        strict_1.default.equal(await gone('North Marina'), 'succeeded');
        // One that was used stays.
        strict_1.default.match(await gone('Aldo Reyes'), /MODULE_ARCHIVE_RESTRICTED/u);
    });
}
