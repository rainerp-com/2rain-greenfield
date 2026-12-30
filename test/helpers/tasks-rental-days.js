"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASKS = void 0;
exports.arrange = arrange;
exports.buyLoaders = buyLoaders;
exports.people = people;
exports.prices = prices;
exports.longHireOut = longHireOut;
exports.quoteToBooking = quoteToBooking;
exports.deposit = deposit;
exports.returnAndSettle = returnAndSettle;
exports.delivery = delivery;
exports.downTime = downTime;
exports.longHire = longHire;
exports.monthlyBill = monthlyBill;
exports.longHireBack = longHireBack;
exports.laterPrice = laterPrice;
exports.machineIncome = machineIncome;
exports.closedParts = closedParts;
exports.rentalDays = rentalDays;
/**
 * TASKS-RENTAL: the days of the rental company, task by task in the order of
 * FORTY-TASKS.md. Each task says its amounts, its stock of machines and its
 * entries, is undone, and is done once more for the next one.
 */
const email_forms_js_1 = require("./email-forms.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const document_email_js_1 = require("../../packages/postgres-provider/src/document-email.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_corrections_js_1 = require("./hire-corrections.js");
const document_email_world_js_1 = require("./document-email-world.js");
const link_later_world_js_1 = require("./link-later-world.js");
const prepared_bills_js_1 = require("./prepared-bills.js");
const proof_world_js_1 = require("./proof-world.js");
const tasks_rental_design_js_1 = require("./tasks-rental-design.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const tasks_rental_sign_js_1 = require("./tasks-rental-sign.js");
const tasks_rental_world_js_1 = require("./tasks-rental-world.js");
const N = 'northstar.app:';
/** A page as words, without what stands above it on every page. */
const words = (html) => (0, proof_world_js_1.words)(html).replace(/^.* Fence \d+ /u, '');
/** Tasks 1 and 2, the short way: the books of day 1 and the opening money. */
async function arrange(r) {
    const { nora, books } = r;
    await r.clock((0, tasks_rental_world_js_1.moment)(1, '08:00'));
    strict_1.default.equal(await books('books_start_set', { date: (0, tasks_rental_world_js_1.date)(1), expectedPrior: '' }), 'succeeded');
    strict_1.default.equal(await books('chart_setup', {
        starter: 'canada',
        version: '3',
        jurisdiction: 'CA',
    }), 'succeeded');
    const account = (code, kind, label, active = 'yes', prior = ['', '']) => books('account_put', {
        code,
        kind,
        label,
        active,
        expectedLabel: prior[0],
        expectedActive: prior[1],
    });
    strict_1.default.equal(await account('1000', 'cash', 'Cash on hand', 'no', [
        'Cash on hand',
        'yes',
    ]), 'succeeded');
    for (const [code, kind, label] of [
        ['1590', 'accumulated_depreciation', 'Accumulated depreciation'],
        ['6200', 'expense', 'Depreciation'],
    ])
        strict_1.default.equal(await account(code, kind, label), 'succeeded', code);
    strict_1.default.equal(await books('fixed_asset_accounts', {
        accumulatedAccountCode: '1590',
        expenseAccountCode: '6200',
        disposalAccountCode: '6900',
    }), 'succeeded');
    // The owner puts 60,000.00 into the bank.
    const journal = (0, node_crypto_1.randomUUID)();
    const typed = (name) => `${N}field.bookkeeping_draft_${name}`;
    await nora.press('bookkeeping_draft_create', {
        recordId: journal,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [typed('kind')]: `${N}option.bookkeeping_draft_kind_manual`,
            [typed('currency')]: 'CAD',
            [typed('date')]: (0, tasks_rental_world_js_1.date)(1),
            [typed('memo')]: 'Money of the owner',
        },
        relations: {},
    });
    for (const [index, [account, side]] of [
        ['1010', 'debit'],
        ['3000', 'credit'],
    ].entries())
        await nora.press('bookkeeping_draft_line_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            relations: { [`${N}relation.bookkeeping_draft_line_draft`]: journal },
            values: {
                [typed('line_number')]: String(index + 1),
                [typed('line_account_code')]: account,
                [typed('line_side')]: `${N}option.bookkeeping_draft_line_side_${side}`,
                [typed('line_amount')]: '60000',
            },
        });
    await nora.press('bookkeeping_draft_ready', {
        recordId: journal,
        expectedRevision: 1,
    });
    strict_1.default.equal(await nora.tried('bookkeeping_draft_post', {
        recordId: journal,
        expectedRevision: 2,
    }), 'succeeded');
    strict_1.default.deepEqual(await r.accounts(), {
        '1010': '60000.00',
        '3000': '-60000.00',
    });
}
const START = { '1010': '60000.00', '3000': '-60000.00' };
const LOADERS = { '1010': '31200.00', '1500': '28800.00', '3000': '-60000.00' };
/** The register: number, cost and whether it was taken back. */
const register = async (r) => (await r.pool.query(`SELECT n.asset_number::text AS number, a.cost::text AS cost, a.withdrawn_at IS NOT NULL AS back
         FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id)
        WHERE a.company_id=$1 ORDER BY n.asset_number`, [agent_world_js_1.COMPANY])).rows
    .filter(({ back }) => !back)
    .map(({ number, cost }) => [number, (Number(cost) / 100).toFixed(2)]);
/** 5. Buy two loaders and put them in use. */
async function buyLoaders(r) {
    const { nora, clock, accounts, books } = r;
    const supplier = await r.w.party('Hartwell Machines');
    let numbers = 0;
    const bought = async (...items) => {
        const bill = await nora.create(tasks_rental_design_js_1.BILL, { name: items.join(', '), currency: 'CAD', document_date: (0, tasks_rental_world_js_1.date)(1) }, { supplier });
        for (const [index, item] of items.entries())
            await nora.create(`${tasks_rental_design_js_1.BILL}_lines`, {
                line_number: String(index + 1),
                item,
                amount: '14400',
                posting_role: tasks_rental_design_js_1.EQUIPMENT,
            }, { parent: bill });
        strict_1.default.equal(await nora.issue(tasks_rental_design_js_1.BILL, bill), 'succeeded');
        return bill;
    };
    const paid = async (bills, day) => {
        const payment = await nora.create(tasks_rental_design_js_1.BILL_PAYMENT, {
            name: 'Loaders',
            currency: 'CAD',
            amount: '28800',
            document_date: (0, tasks_rental_world_js_1.date)(day),
        }, { supplier });
        strict_1.default.equal(await nora.issue(tasks_rental_design_js_1.BILL_PAYMENT, payment), 'succeeded');
        const uses = [];
        for (const bill of bills) {
            uses.push((0, node_crypto_1.randomUUID)());
            strict_1.default.equal(await nora.use('custom_bills_paid', tasks_rental_design_js_1.BILL_PAYMENT, payment, bill, '28800', uses.at(-1)), 'succeeded');
        }
        return { payment, uses };
    };
    /** The equipment lines of a bill's entry, as its journal numbers them. */
    const equipment = async (bill) => (await r.pool.query(`SELECT e.entry_number::text AS entry, l.line_number::text AS line, l.amount::text AS cents
           FROM platform.ledger_entries e JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
          WHERE e.record_id=$1 AND l.role_id=$2 AND l.side='D' ORDER BY l.line_number`, [bill, tasks_rental_design_js_1.EQUIPMENT])).rows;
    const inService = async (bill, name, at) => {
        const lines = await equipment(bill);
        // ASSET-LINES-1: a journal line for each loader of the bill.
        strict_1.default.deepEqual(lines.map(({ cents }) => cents), ['1440000', '1440000'], 'two loaders on one bill became one journal line');
        strict_1.default.equal(await books('fixed_asset_register', {
            description: name,
            entryNumber: lines[at].entry,
            lineNumber: lines[at].line,
            inService: (0, tasks_rental_world_js_1.date)(1),
            lifeMonths: '48',
        }), 'succeeded');
        return String((numbers += 1));
    };
    await clock((0, tasks_rental_world_js_1.moment)(1));
    // Both on one bill.
    const both = async () => {
        const bill = await bought('Loader L-1', 'Loader L-2');
        strict_1.default.deepEqual(await accounts(), {
            ...START,
            '1500': '28800.00',
            '2000': '-28800.00',
        });
        return {
            bills: [bill],
            assets: [
                await inService(bill, 'Loader L-1', 0),
                await inService(bill, 'Loader L-2', 1),
            ],
        };
    };
    const first = await both();
    await clock((0, tasks_rental_world_js_1.moment)(2));
    const { payment, uses } = await paid(first.bills, 2);
    strict_1.default.deepEqual(await accounts(), LOADERS);
    strict_1.default.deepEqual(await register(r), first.assets.map((number) => [number, '14400.00']));
    // Undo: a bill whose loader is in use is not voided, and says so.
    for (const used of uses)
        strict_1.default.equal(await nora.release('custom_bills_paid', tasks_rental_design_js_1.BILL_PAYMENT, payment, used), 'succeeded');
    strict_1.default.equal(await nora.voided(tasks_rental_design_js_1.BILL_PAYMENT, payment), 'succeeded');
    strict_1.default.match(await nora.voided(tasks_rental_design_js_1.BILL, first.bills[0]), /fixed asset \(#1\)|asset/u);
    for (const number of first.assets)
        strict_1.default.equal(await books('fixed_asset_register', { withdrawAssetNumber: number }), 'succeeded');
    for (const bill of first.bills)
        strict_1.default.equal(await nora.voided(tasks_rental_design_js_1.BILL, bill), 'succeeded');
    strict_1.default.deepEqual(await accounts(), START);
    strict_1.default.deepEqual(await register(r), []);
    // Once more, for the tasks that follow.
    const again = await both();
    await paid(again.bills, 2);
    strict_1.default.deepEqual(await accounts(), LOADERS);
    strict_1.default.deepEqual((await register(r)).map(([, cost]) => cost), ['14400.00', '14400.00']);
}
/** Who the company hires to, its machines, and the paper of a hire. */
async function people(r) {
    const papers = await (0, tasks_rental_sign_js_1.openPapers)(r.w);
    await r.deskOnly();
    const [aldo, tamsin, brightwater] = [
        await r.w.party('Aldo Reyes'),
        await r.w.party('Tamsin Howe'),
        await r.w.party('Brightwater Farm'),
    ];
    return {
        papers,
        aldo,
        tamsin,
        brightwater,
        l1: await r.machine('L-1'),
        l2: await r.machine('L-2'),
        hires: {},
    };
}
/** What a page of a machine list or a hire says. */
const said = async (r, who, type, id) => words(await who.page(id ? r.w.urlOf(type, id) : listOf(r, type)));
const listOf = (r, type) => {
    const url = new URL('/', r.w.app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_list`);
    url.searchParams.set(`${N}parameter.${type}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    return url;
};
/** An entry of the books more or fewer than before. */
const noEntry = async (r, work) => {
    const before = await r.entries();
    await work();
    strict_1.default.equal(await r.entries(), before, 'an entry was made');
};
const PRICES = { day: '120', week: '480', fourWeek: '1200' };
/** 6. Set up hires and their prices. */
async function prices(r, d) {
    await noEntry(r, async () => {
        const { w, nora, theo } = r;
        // A price is published from the page of a hire; this one goes no further.
        const holder = await r.quote(nora, 'Prices', d.aldo, (0, tasks_rental_world_js_1.moment)(1), (0, tasks_rental_world_js_1.moment)(2));
        d.hires.prices = holder;
        await w.publish(tasks_rental_design_js_1.HIRE, holder, tasks_rental_design_js_1.RENT, PRICES);
        await w.publish(tasks_rental_design_js_1.HIRE, holder, tasks_rental_design_js_1.FEE, { price: '30' });
        const list = await said(r, theo, tasks_rental_design_js_1.MACHINE);
        strict_1.default.match(list, /2 matching records .*(?:L-1 .*L-2|L-2 .*L-1) /u);
        // A wrong customer on a quote is put right on its page, and back again
        // (LINK-SET-LATER-S3); by an edit of the record it stays refused.
        strict_1.default.match(await nora.edit(tasks_rental_design_js_1.HIRE, holder, {}, { customer: d.tamsin }), /MODULE_FIELD_UNSUPPORTED/u);
        const { entry, linkChanges } = w.app.runtime;
        const pages = (0, link_later_world_js_1.linkLaterPages)({
            run: (actor, body) => entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
            gateway: linkChanges,
        });
        for (const [customer, name] of [
            [d.tamsin, /Tamsin Howe/u],
            [d.aldo, /Aldo Reyes/u],
        ]) {
            const done = await pages.change(pages.ask(tasks_rental_design_js_1.HIRE, 'customer', holder, customer));
            strict_1.default.equal(done.kind, 'changed', JSON.stringify(done));
            strict_1.default.match(await said(r, nora, tasks_rental_design_js_1.HIRE, holder), name);
        }
    });
}
const ok = (said, what) => strict_1.default.equal(said, 'succeeded', what);
const interval = (from, to) => ({
    kind: 'time',
    start: (0, tasks_rental_world_js_1.moment)(from),
    end: (0, tasks_rental_world_js_1.moment)(to),
});
const hold = (r, hire, machine, from, to) => r.theo.step(hire, 'hold', {
    resourceId: machine,
    quantity: '1',
    interval: interval(from, to),
});
/** The machines as the page of a hire offers them for some days, and what its
 * review says of one. */
const offered = async (r, hire, from, to, machine = '') => {
    const { post } = r.theo.poster(r.w.urlOf(tasks_rental_design_js_1.HIRE, hire));
    const launch = { compositionAction: `${N}action.${tasks_rental_design_js_1.HIRE}_machines_hold` };
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec((await post(launch)).html)?.[1];
    strict_1.default.ok(taskToken, 'the page does not open Hold Machines');
    const input = `${N}input.${tasks_rental_design_js_1.HIRE}_machines_hold`;
    return words((await post({
        ...launch,
        taskToken,
        taskStage: 'prepare',
        [`${input}_when:start`]: (0, tasks_rental_world_js_1.moment)(from),
        [`${input}_when:end`]: (0, tasks_rental_world_js_1.moment)(to),
        [`${input}_resource`]: machine,
    })).html);
};
const next = async (r, hire, verb, more = {}) => r.theo.step(hire, verb, { ...(await r.now(hire)), ...more });
/** Quoted by Theo, approved by Nora, signed by the customer, contracted. */
async function contracted(r, d, name, customer, days, price, first = true) {
    const { nora, theo } = r;
    const hire = await r.quote(theo, name, customer, (0, tasks_rental_world_js_1.moment)(days[0]), (0, tasks_rental_world_js_1.moment)(days[1]));
    ok(await theo.edit(tasks_rental_design_js_1.HIRE, hire, { agreed_price: price }));
    strict_1.default.equal(await nora.decide(await theo.ask(tasks_rental_design_js_1.HIRE, hire, 'approve'), 'APPROVED', 'Agreed'), 'decided');
    ok(await theo.move(tasks_rental_design_js_1.HIRE, hire, 'approve'));
    await d.papers.signed(hire, customer, first);
    ok(await theo.move(tasks_rental_design_js_1.HIRE, hire, 'contract'));
    return hire;
}
async function booked(r, hire, machine, from, to) {
    ok((await hold(r, hire, machine, from, to)).said);
    ok((await next(r, hire, 'confirm')).said);
}
/** 28, its first day: L-2 goes to Brightwater Farm on day 2. */
async function longHireOut(r, d) {
    await r.clock((0, tasks_rental_world_js_1.moment)(1, '17:00'));
    const h2 = await contracted(r, d, 'H-2', d.brightwater, [2, 30], '1230');
    d.hires.h2 = h2;
    // Both machines are free, and are offered by name.
    strict_1.default.match(await offered(r, h2, 2, 30), /Which Machines Select… (?:L-1 L-2|L-2 L-1) Required/u);
    await booked(r, h2, d.l2, 2, 30);
    await r.clock((0, tasks_rental_world_js_1.moment)(2));
    ok((await next(r, h2, 'start', { reason: null })).said);
}
/** 9. Quote, approve, sign and book a hire. */
async function quoteToBooking(r, d) {
    await noEntry(r, async () => {
        const { nora, theo, clock } = r;
        await clock((0, tasks_rental_world_js_1.moment)(2, '10:00'));
        const h1 = await r.quote(theo, 'H-1', d.aldo, (0, tasks_rental_world_js_1.moment)(3), (0, tasks_rental_world_js_1.moment)(5));
        d.hires.h1 = h1;
        ok(await theo.edit(tasks_rental_design_js_1.HIRE, h1, { agreed_price: '270' }));
        // A quote books nothing.
        strict_1.default.match((await hold(r, h1, d.l1, 3, 5)).said, /ownerStateNotAllowed/u);
        strict_1.default.match(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'approve'), /APPROVAL_REQUIRED/u);
        const asked = await theo.ask(tasks_rental_design_js_1.HIRE, h1, 'approve');
        strict_1.default.equal(await theo.decide(asked, 'APPROVED', 'Mine'), 'notDecidable');
        strict_1.default.equal(await nora.decide(asked, 'APPROVED', 'Agreed'), 'decided');
        ok(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'approve'));
        // Undo before signing: back to a quote, and the approval is asked again.
        ok(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'revise'));
        strict_1.default.match(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'approve'), /APPROVAL_REQUIRED/u);
        strict_1.default.equal(await nora.decide(await theo.ask(tasks_rental_design_js_1.HIRE, h1, 'approve'), 'APPROVED', 'Agreed'), 'decided');
        ok(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'approve'));
        strict_1.default.match(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'contract'), /signature/u);
        // ROLE-PDF-1: the desk makes the contract by its tick.
        strict_1.default.equal(await d.papers.deskPrints(h1), 'made');
        await d.papers.signed(h1, d.aldo);
        ok(await theo.move(tasks_rental_design_js_1.HIRE, h1, 'contract'));
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.HIRE, h1, 'agreed_price'), '270.00');
        await booked(r, h1, d.l1, 3, 5);
        // Day 4 for somebody else.
        const other = await contracted(r, d, 'H-1b', d.tamsin, [4, 5], '150');
        d.hires.other = other;
        strict_1.default.match((await hold(r, other, d.l1, 4, 5)).said, /booking\.noLongerAvailable/u);
        strict_1.default.match(await offered(r, other, 4, 5, d.l1), /L-1 is not available: booked 2027-07-03 09:00 to 2027-07-05 09:00 by Hires H-1/u);
        // Undo after booking: cancelled, the machine is free; then booked again.
        ok((await next(r, h1, 'cancel', { reason: null })).said);
        ok((await hold(r, other, d.l1, 4, 5)).said);
        ok((await next(r, other, 'cancel', { reason: null })).said);
        await booked(r, h1, d.l1, 3, 5);
        strict_1.default.equal((await r.booking(h1))?.state, 'confirmed');
    });
}
/** Money of a customer, issued. */
const paidIn = async (r, customer, amount, day) => {
    const id = await r.theo.create(tasks_rental_design_js_1.PAYMENT, { name: 'Payment', currency: 'CAD', amount, document_date: (0, tasks_rental_world_js_1.date)(day) }, { customer });
    ok(await r.theo.issue(tasks_rental_design_js_1.PAYMENT, id));
    return id;
};
/** Some of a payment held for a hire, or given back to the customer. */
const takenOut = async (r, type, customer, payment, amount, day, hire) => {
    const id = await r.theo.create(type, { name: 'Deposit', currency: 'CAD', amount, document_date: (0, tasks_rental_world_js_1.date)(day) }, { customer, ...(hire && { held_for: hire }) });
    const applicationId = (0, node_crypto_1.randomUUID)();
    ok(await r.theo.issue(type, id, { applicationId, source: payment }));
    return { id, applicationId };
};
/** The books beyond the two loaders. */
const beyond = async (r, more) => strict_1.default.deepEqual(await r.accounts(), { ...LOADERS, ...more });
/** 10. Take a deposit. */
async function deposit(r, d) {
    const { theo, clock } = r;
    await clock((0, tasks_rental_world_js_1.moment)(3, '08:30'));
    const take = async () => {
        const payment = await paidIn(r, d.aldo, '400', 3);
        const held = await takenOut(r, tasks_rental_design_js_1.HELD, d.aldo, payment, '400', 3, d.hires.h1);
        // Income stays 0.00; what is held is owed back (account 2500).
        await beyond(r, { '1050': '400.00', '2500': '-400.00' });
        return { payment, held };
    };
    const { payment, held } = await take();
    ok(await theo.release('custom_deposit_uses', tasks_rental_design_js_1.PAYMENT, payment, held.applicationId));
    ok(await theo.voided(tasks_rental_design_js_1.HELD, held.id));
    ok(await theo.voided(tasks_rental_design_js_1.PAYMENT, payment));
    await beyond(r, {});
    const again = await take();
    d.hires.payment = again.payment;
    d.hires.held = again.held.id;
    d.hires.heldUse = again.held.applicationId;
    await clock((0, tasks_rental_world_js_1.moment)(3));
    ok((await next(r, d.hires.h1, 'start', { reason: null })).said);
    strict_1.default.equal((await r.booking(d.hires.h1))?.state, 'inUse');
    strict_1.default.match(await offered(r, d.hires.other, 4, 5), /L-1 \(not available: out 2027-07-03 09:00 to 2027-07-05 09:00 by Hires H-1/u);
}
/** The charges of a record on a draft invoice, dated, with its machine. */
const billed = async (r, hire, machine, day) => {
    ok(await r.theo.tried(`${tasks_rental_design_js_1.HIRE}_billing_generate`, await r.w.onRecord(tasks_rental_design_js_1.HIRE, hire)));
    const lines = await r.charged(hire);
    const invoice = lines.at(-1).invoice;
    ok(await r.theo.edit(tasks_rental_design_js_1.INVOICE, invoice, { document_date: (0, tasks_rental_world_js_1.date)(day), machine }));
    return { invoice, amounts: lines.map(({ amount }) => amount) };
};
/** 14. Take the loader back, bill it, settle the deposit. */
async function returnAndSettle(r, d) {
    const { theo, clock } = r;
    const { h1, payment, held, heldUse } = d.hires;
    await clock((0, tasks_rental_world_js_1.moment)(5));
    ok((await next(r, h1, 'return', { reason: null })).said);
    strict_1.default.equal((await r.booking(h1))?.state, 'returned');
    const settle = async (holdId, holdUse) => {
        const { invoice, amounts } = await billed(r, h1, 'L-1', 5);
        strict_1.default.deepEqual([...amounts].sort(), ['240.00', '30.00']);
        ok(await theo.issue(tasks_rental_design_js_1.INVOICE, invoice));
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.INVOICE, invoice, 'total'), '270.00');
        ok(await theo.release('custom_deposit_uses', tasks_rental_design_js_1.PAYMENT, payment, holdUse));
        ok(await theo.voided(tasks_rental_design_js_1.HELD, holdId));
        const used = (0, node_crypto_1.randomUUID)();
        ok(await theo.use('custom_payment_uses', tasks_rental_design_js_1.PAYMENT, payment, invoice, '270', used));
        const back = await takenOut(r, tasks_rental_design_js_1.REFUND, d.aldo, payment, '130', 5);
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.INVOICE, invoice, 'balance'), '0.00');
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.PAYMENT, payment, 'balance'), '0.00');
        // 400.00 waits to be banked, 130.00 left the bank: income 270.00.
        await beyond(r, {
            '1010': '31070.00',
            '1050': '400.00',
            '4000': '-270.00',
        });
        return { invoice, used, back };
    };
    const { invoice, used, back } = await settle(held, heldUse);
    ok(await theo.release('custom_refund_uses', tasks_rental_design_js_1.PAYMENT, payment, back.applicationId));
    ok(await theo.voided(tasks_rental_design_js_1.REFUND, back.id));
    ok(await theo.release('custom_payment_uses', tasks_rental_design_js_1.PAYMENT, payment, used));
    ok(await theo.voided(tasks_rental_design_js_1.INVOICE, invoice));
    const again = await takenOut(r, tasks_rental_design_js_1.HELD, d.aldo, payment, '400', 5, h1);
    await beyond(r, { '1050': '400.00', '2500': '-400.00' });
    await settle(again.id, again.applicationId);
}
/** Theo's own cash, and the state of a job. */
const hireOf = async (r, d, name, from, to, price) => {
    const hire = await contracted(r, d, name, d.tamsin, [from, to], price, false);
    await booked(r, hire, d.l1, from, to);
    return hire;
};
/** 18. The driver delivers a loader. */
async function delivery(r, d) {
    const { theo, clock } = r;
    await clock((0, tasks_rental_world_js_1.moment)(8, '08:00'));
    const h3 = await hireOf(r, d, 'H-3', 8, 11, '390');
    d.hires.h3 = h3;
    await clock((0, tasks_rental_world_js_1.moment)(8));
    await noEntry(r, async () => {
        const deliver = async () => {
            const job = await theo.create(tasks_rental_design_js_1.JOB, { name: 'Deliver L-1' }, { hire: h3 });
            const shown = await theo.reviewMove(tasks_rental_design_js_1.JOB, job, 'delivered');
            strict_1.default.deepEqual(shown.review.lines.map((one) => [one.outcome, one.resourceRecordId]), [['handOver', d.l1]]);
            ok(await theo.confirm(`${tasks_rental_design_js_1.JOB}_action_delivered`, shown.input, shown.grant));
            strict_1.default.equal(await r.w.state(tasks_rental_design_js_1.JOB, job), 'done');
            strict_1.default.equal((await r.booking(h3))?.state, 'inUse');
            return job;
        };
        await deliver();
        // Undo on the hire: the machine never left.
        const undo = await (0, hire_corrections_js_1.put)(theo.poster(r.w.urlOf(tasks_rental_design_js_1.HIRE, h3)), 'never', undefined, `${tasks_rental_design_js_1.HIRE}_machines`);
        strict_1.default.match(undo.shown, /The hand-over of L-1 on 2027-07-08 09:00 never happened\. .* The booking stays confirmed/u);
        // CLOSED-WORDS-1: the delivery that handed it over is named, and stays.
        strict_1.default.match(undo.shown, /Deliver L-1.* stays “Done”/u);
        strict_1.default.match(await undo.press(), /COMPOSITION_COMPLETE/u);
        strict_1.default.equal((await r.booking(h3))?.state, 'confirmed');
        // The job of the first press stays done: another job delivers it again.
        await deliver();
    });
}
/** 23. No rent while the loader is down. */
async function downTime(r, d) {
    const { theo, clock } = r;
    const h3 = d.hires.h3;
    await clock((0, tasks_rental_world_js_1.moment)(11));
    const instant = (day) => new Date(r.at((0, tasks_rental_world_js_1.moment)(day))).toISOString();
    const down = async () => next(r, h3, 'down', {
        pauseReason: 'serviceInterrupted',
        effectiveAt: instant(9),
        until: instant(10),
        reason: 'It broke',
    });
    ok((await down()).said);
    ok((await next(r, h3, 'return', { reason: null })).said);
    const bill = async (expected, total) => {
        const { invoice, amounts } = await billed(r, h3, 'L-1', 11);
        strict_1.default.deepEqual([...amounts].sort(), expected);
        ok(await theo.issue(tasks_rental_design_js_1.INVOICE, invoice));
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.INVOICE, invoice, 'total'), total);
        return invoice;
    };
    const first = await bill(['240.00', '30.00'], '270.00');
    // The rent began at 09:00 of day 8, when the driver pressed Delivered.
    strict_1.default.equal(Math.min(...(await r.charged(h3)).map(({ from }) => from.getTime())), r.at((0, tasks_rental_world_js_1.moment)(8)));
    const cash = async (invoice) => {
        const payment = await paidIn(r, d.tamsin, '270', 11);
        const used = (0, node_crypto_1.randomUUID)();
        ok(await theo.use('custom_payment_uses', tasks_rental_design_js_1.PAYMENT, payment, invoice, '270', used));
        await beyond(r, {
            '1010': '31070.00',
            '1050': '670.00',
            '4000': '-540.00',
        });
        return { payment, used };
    };
    const { payment, used } = await cash(first);
    ok(await theo.release('custom_payment_uses', tasks_rental_design_js_1.PAYMENT, payment, used));
    ok(await theo.voided(tasks_rental_design_js_1.PAYMENT, payment));
    ok(await theo.voided(tasks_rental_design_js_1.INVOICE, first));
    await beyond(r, { '1010': '31070.00', '1050': '400.00', '4000': '-270.00' });
    const { rows: [last], } = await r.pool.query(`SELECT evidence_id::text AS id, revision FROM platform.booking_use_revisions
      WHERE booking_id=$1 AND evidence_kind='pause' ORDER BY recorded_at DESC, revision DESC LIMIT 1`, [(await r.booking(h3)).id]);
    ok((await next(r, h3, 'down_undo', {
        evidenceId: last.id,
        evidenceRevision: last.revision,
        void: true,
        reason: 'It ran',
    })).said);
    const whole = await bill(['30.00', '360.00'], '390.00');
    ok(await theo.voided(tasks_rental_design_js_1.INVOICE, whole));
    ok((await down()).said);
    await cash(await bill(['240.00', '30.00'], '270.00'));
}
/** What the list "Ready to bill" of the hires says to Theo. */
const ready = async (r) => {
    const list = await r.theo.page(listOf(r, tasks_rental_design_js_1.HIRE));
    const link = /href="([^"]+)"[^>]*>Ready to bill/u.exec(list)?.[1];
    strict_1.default.ok(link, 'the list has no Ready to bill');
    return words(await r.theo.page(new URL(link.replaceAll('&amp;', '&'), r.w.app.baseUrl)));
};
/** 28. Bill a long hire when the 28-day price is reached. */
async function longHire(r, d) {
    const { theo, clock } = r;
    const h2 = d.hires.h2;
    const gen = async () => theo.tried(`${tasks_rental_design_js_1.HIRE}_billing_generate`, await r.w.onRecord(tasks_rental_design_js_1.HIRE, h2));
    await clock((0, tasks_rental_world_js_1.moment)(16, '10:00'));
    const nothing = /Due now Nothing to bill on these records\./u;
    strict_1.default.match(await ready(r), nothing);
    ok(await gen());
    strict_1.default.deepEqual(await r.charged(h2), [], 'billed before day 17');
    await clock((0, tasks_rental_world_js_1.moment)(17, '10:00'));
    strict_1.default.match(await ready(r), /H-2 .*28-day price was reached on 17 Jul\. .*All rows here: CAD 1,230\.00\./u);
    const bill = async () => {
        const { invoice, amounts } = await billed(r, h2, 'L-2', 17);
        strict_1.default.deepEqual([...amounts].sort(), ['1200.00', '30.00']);
        ok(await theo.issue(tasks_rental_design_js_1.INVOICE, invoice));
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.INVOICE, invoice, 'total'), '1230.00');
        return invoice;
    };
    const first = await bill();
    strict_1.default.match(await ready(r), nothing);
    ok(await theo.voided(tasks_rental_design_js_1.INVOICE, first));
    // Voided, it is offered again, apart from the others, and once.
    const again = /H-2 Brightwater Farm CAD 1,230\.00 Invoice HI-\d+ was voided/u;
    strict_1.default.match(await ready(r), again);
    d.hires.long = await bill();
    strict_1.default.doesNotMatch(await ready(r), again);
    strict_1.default.equal((await r.charged(h2)).length, 2);
}
/** 31. A monthly bill that prepares itself and goes by email. */
async function monthlyBill(r, d) {
    const { nora, theo, clock, w } = r;
    // The place was let on day 20 of the month before: its first month is over
    // on day 20 of this one.
    const place = (name, starts) => theo.create(tasks_rental_design_js_1.YARD, {
        name,
        currency: 'CAD',
        starts_at: (0, proof_world_js_1.when)(starts),
        ends_at: (0, proof_world_js_1.when)('2027-12-20T00:00'),
    }, { customer: d.brightwater });
    await nora.press('party_update', {
        ...(await w.onRecord('party', d.brightwater)),
        patch: { [`${N}field.custom_party_email`]: 'office@brightwater.example' },
    });
    await clock((0, tasks_rental_world_js_1.moment)(19, '10:00'));
    const yard = await place('Place 4', '2027-06-20T00:00');
    await w.publish(tasks_rental_design_js_1.YARD, yard, tasks_rental_design_js_1.YARD_RENT, { price: '160' });
    // Another place, let alike: the draft of it that is taken away unread.
    const other = await place('Place 5', '2027-06-20T00:00');
    await w.publish(tasks_rental_design_js_1.YARD, other, tasks_rental_design_js_1.YARD_RENT, { price: '160' });
    const drafts = async (of = yard) => (await r.charged(of, tasks_rental_design_js_1.YARD_INVOICE)).map(({ amount, invoice }) => ({
        amount,
        invoice,
    }));
    const daily = await (0, prepared_bills_js_1.preparing)({ app: w.app, pool: r.pool });
    try {
        const { scheduleId } = await daily.setUp(await daily.owner(), tasks_rental_design_js_1.YARD);
        await daily.run(scheduleId);
        strict_1.default.deepEqual(await drafts(), [], 'prepared a day too early');
        await clock((0, tasks_rental_world_js_1.moment)(20, '10:00'));
        await daily.run(scheduleId);
        await daily.run(scheduleId);
        const first = await drafts();
        strict_1.default.deepEqual(first.map(({ amount }) => amount), ['160.00']);
        const before = await r.accounts();
        const draft = first[0].invoice;
        strict_1.default.equal(await r.value(tasks_rental_design_js_1.YARD_INVOICE, draft, 'document_date'), (0, tasks_rental_world_js_1.date)(20));
        // Its rule and period are in “Ready to check”; its page names the place.
        strict_1.default.match(await said(r, theo, tasks_rental_design_js_1.YARD_INVOICE, draft), /Raised from Yard places: Place 4 /u);
        // He opens the list from the menu; both places wait there.
        const readyLink = /<a[^>]*href="([^"]*custom_ready_to_check_list[^"]*)"/u;
        const home = await theo.page(new URL('/', w.app.baseUrl));
        const at = readyLink.exec(home)?.[1]?.replaceAll('&amp;', '&');
        strict_1.default.ok(at, `no “${tasks_rental_design_js_1.READY}” in the menu: ${words(home).slice(0, 1200)}`);
        const list = await theo.page(new URL(at, w.app.baseUrl));
        strict_1.default.match(words(list), /2 matching records/u);
        // One row says it all: whose, which place, which month, how much.
        const rows = [...list.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
            .map(([row]) => (0, proof_world_js_1.words)(row))
            .filter((row) => /Place 4/u.test(row));
        strict_1.default.equal(rows.length, 1, words(list));
        strict_1.default.match(rows[0], /Brightwater Farm.* Place 4 .*20 Jun.* to .*20 Jul.* 160\.00 CAD .*Prepared by the system .* for price rule “Yard rent”/u);
        // The rule bills a month when it has ended, and did (nothing on day 19).
        strict_1.default.match(rows[0], /is billed at its end/u);
        strict_1.default.doesNotMatch(rows[0], /billed at its start/u);
        // Undo before the yes: a draft is removed, and stays away.
        const [taken, ...more] = await drafts(other);
        strict_1.default.deepEqual([taken?.amount, more.length], ['160.00', 0]);
        for (const line of await w.linesOf(tasks_rental_design_js_1.YARD_INVOICE, taken.invoice))
            ok(await nora.tried(`${tasks_rental_design_js_1.YARD_INVOICE}_lines_archive`, await w.onRecord(`${tasks_rental_design_js_1.YARD_INVOICE}_lines`, line.recordId)));
        ok(await nora.tried(`${tasks_rental_design_js_1.YARD_INVOICE}_archive`, await w.onRecord(tasks_rental_design_js_1.YARD_INVOICE, taken.invoice)));
        await daily.run(scheduleId);
        strict_1.default.deepEqual(await drafts(other), [], 'a removed draft came back');
        const issued = async (invoice) => {
            ok(await theo.issue(tasks_rental_design_js_1.YARD_INVOICE, invoice));
            strict_1.default.deepEqual(await r.accounts(), {
                ...before,
                '1100': (Number(before['1100'] ?? 0) + 160).toFixed(2),
                '4000': (Number(before['4000'] ?? 0) - 160).toFixed(2),
            });
        };
        // Undo after the yes, on that place too: billed by hand, issued, voided.
        ok(await theo.tried(`${tasks_rental_design_js_1.YARD}_billing_generate`, await w.onRecord(tasks_rental_design_js_1.YARD, other)));
        const [wrong, ...none] = await drafts(other);
        strict_1.default.deepEqual([wrong?.amount, none.length], ['160.00', 0]);
        ok(await theo.edit(tasks_rental_design_js_1.YARD_INVOICE, wrong.invoice, {
            document_date: (0, tasks_rental_world_js_1.date)(20),
        }));
        await issued(wrong.invoice);
        ok(await theo.voided(tasks_rental_design_js_1.YARD_INVOICE, wrong.invoice));
        strict_1.default.deepEqual(await r.accounts(), before);
        // The yes: Theo issues the very draft that was prepared, as it stands.
        strict_1.default.deepEqual(await drafts(), first);
        await issued(draft);
        strict_1.default.deepEqual(await drafts(), first);
        strict_1.default.equal(await r.amount(tasks_rental_design_js_1.YARD_INVOICE, draft, 'balance'), '160.00');
        await emailed(r, d, draft);
    }
    finally {
        await daily.close();
    }
}
/** The email is read with its PDF, gets its yes, and goes out once. */
async function emailed(r, d, invoice) {
    const at = r.w.urlOf(tasks_rental_design_js_1.YARD_INVOICE, invoice);
    const url = new URL(at.search, d.papers.app.baseUrl);
    const send = async (who) => {
        const { post } = who.poster(url);
        const form = await post((0, email_forms_js_1.emailBody)((0, email_forms_js_1.emailForm)(await who.page(url), 'prepare')));
        const shown = await post((0, email_forms_js_1.emailBody)((0, email_forms_js_1.emailForm)(form.html, 'review')));
        strict_1.default.match(words(shown.html), /To the email address on the customer’s record, which is not shown to you This address The address on the record of Brightwater Farm\. .*The total is 160\.00 CAD\. Attached Invoice PDF YI-\d+\.pdf/u);
        return post((0, email_forms_js_1.emailBody)((0, email_forms_js_1.emailForm)(shown.html, 'confirm')));
    };
    // ROLE-PDF-1 and ROLE-SEND-1: Theo makes the PDF and sends it.
    await send(r.theo);
    const { sender, handed } = (0, document_email_world_js_1.testSender)();
    const { host, port, database, user } = r.pool.options;
    const worker = (0, composed_application_runtime_js_1.rolePool)(`postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`, 'north_star_workflow_worker', 2);
    try {
        for (const pass of [1, 2]) {
            await (0, document_email_js_1.registerDocumentEmailWork)(sender, () => undefined)(worker).poll();
            strict_1.default.equal(handed.length, 1, `pass ${String(pass)}`);
        }
    }
    finally {
        await worker.end();
    }
    strict_1.default.deepEqual([handed[0].to, handed[0].file.contentType], ['office@brightwater.example', 'application/pdf']);
}
/** 28, its last days: paid on day 25, back on day 28. */
async function longHireBack(r, d) {
    const { theo, clock } = r;
    await clock((0, tasks_rental_world_js_1.moment)(25));
    const payment = await paidIn(r, d.brightwater, '1230', 25);
    ok(await theo.use('custom_payment_uses', tasks_rental_design_js_1.PAYMENT, payment, d.hires.long, '1230'));
    strict_1.default.equal(await r.amount(tasks_rental_design_js_1.INVOICE, d.hires.long, 'balance'), '0.00');
    await clock((0, tasks_rental_world_js_1.moment)(28));
    ok((await next(r, d.hires.h2, 'return', { reason: null })).said);
    const before = await r.charged(d.hires.h2);
    ok(await theo.tried(`${tasks_rental_design_js_1.HIRE}_billing_generate`, await r.w.onRecord(tasks_rental_design_js_1.HIRE, d.hires.h2)));
    strict_1.default.deepEqual(await r.charged(d.hires.h2), before, 'more was charged');
    strict_1.default.match(await said(r, theo, tasks_rental_design_js_1.HIRE, d.hires.h2), /Already on an invoice, drafts included CAD 1230\.00 Not yet billed CAD 0\.00/u);
    strict_1.default.doesNotMatch(await ready(r), /H-2/u);
}
/** 6, its undo after the approval: a new price from a day on. */
async function laterPrice(r, d) {
    const { w, theo, clock } = r;
    await clock((0, tasks_rental_world_js_1.moment)(11, '12:00'));
    await w.publish(tasks_rental_design_js_1.HIRE, d.hires.prices, tasks_rental_design_js_1.RENT, { day: '130', week: '500', fourWeek: '1300' }, { from: new Date(r.at((0, tasks_rental_world_js_1.moment)(12, '00:00'))).toISOString() });
    const h4 = await hireOf(r, d, 'H-4', 12, 13, '160');
    await clock((0, tasks_rental_world_js_1.moment)(12));
    ok((await next(r, h4, 'start', { reason: null })).said);
    await clock((0, tasks_rental_world_js_1.moment)(13));
    ok((await next(r, h4, 'return', { reason: null })).said);
    const { invoice, amounts } = await billed(r, h4, 'L-1', 13);
    // The new price for a hire that starts later; H-2 keeps its own (task 28).
    strict_1.default.deepEqual([...amounts].sort(), ['130.00', '30.00']);
    // Not one of the ten tasks: it leaves no income behind.
    ok(await theo.issue(tasks_rental_design_js_1.INVOICE, invoice));
    ok(await theo.voided(tasks_rental_design_js_1.INVOICE, invoice));
}
/** A report of the hire invoices for the month, as Nora opens it. */
async function reportRead(r, name) {
    const { w, nora } = r;
    const list = await nora.page(listOf(r, tasks_rental_design_js_1.INVOICE));
    const href = [
        ...list.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu),
    ].find((one) => words(one[2]).trim() === name)?.[1];
    strict_1.default.ok(href, 'the invoices do not offer the report');
    const url = new URL(href.replaceAll('&amp;', '&'), w.app.baseUrl);
    const day = `${N}field.${tasks_rental_design_js_1.INVOICE}_document_date`;
    url.searchParams.set(`${day}.from`, (0, tasks_rental_world_js_1.date)(1));
    url.searchParams.set(`${day}.until`, '2027-08-01');
    const html = await nora.page(url);
    const table = /class="grouped-report-table[\s\S]*?<\/table>/u.exec(html)?.[0];
    strict_1.default.ok(table, words(html).slice(-900));
    const cells = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
        .slice(1)
        .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) => 
    // Beside a figure stands how many records have no such amount.
    words(cell.replace(/<small>[\s\S]*?<\/small>/gu, '')).trim()));
    return { url, html, table, cells };
}
/** 37. What each machine earned. */
async function machineIncome(r) {
    const { w, clock, nora, theo } = r;
    await clock((0, tasks_rental_world_js_1.moment)(31, '17:00'));
    await r.onlyTheDesk();
    await noEntry(r, async () => {
        const { url, html, table, cells } = await reportRead(r, tasks_rental_design_js_1.REPORT);
        // The yard place, 160.00, has an invoice of its own kind and is not in it.
        strict_1.default.deepEqual(cells, [
            ['l-1', 'CAD', '540.00', '0.00'],
            ['l-2', 'CAD', '1,230.00', '0.00'],
            ['All groups', 'CAD', '1,770.00', '0.00'],
        ]);
        strict_1.default.match(words(/data-report-chart[\s\S]*?<\/figure>/u.exec(html)?.[0] ?? ''), /Paid · CAD l-2 1,230\.00 l-1 540\.00/u);
        // REPORT-OPENS-1: a figure opens the invoices behind it.
        const opened = /<a\b[^>]*href="([^"]+)"[^>]*>\s*540\.00/u.exec(table)?.[1];
        strict_1.default.ok(opened, `no figure opens: ${table.slice(0, 900)}`);
        const behind = words(await nora.page(new URL(opened.replaceAll('&amp;', '&'), w.app.baseUrl)));
        strict_1.default.match(behind, /270\.00/u);
        strict_1.default.match(behind, /540\.00/u);
        strict_1.default.doesNotMatch(behind, /1,?230\.00/u, 'the records of another machine');
        // The list of the invoices has the machine on it too.
        strict_1.default.match(words(await theo.page(listOf(r, tasks_rental_design_js_1.INVOICE))), /Jul 17, 2027 1,230\.00 CAD 1,230\.00 CAD 1,230\.00 CAD 0\.00 CAD Settled .*?Brightwater Farm L-2/u);
        strict_1.default.match(words(await theo.page(url)), /not available/u);
    });
    // By the machine that was booked: nobody typed it on an invoice.
    const booked = await reportRead(r, tasks_rental_design_js_1.BOOKED_REPORT);
    strict_1.default.deepEqual(booked.cells.toSorted(([a], [b]) => (a < b ? -1 : 1)), [
        ['All groups', 'CAD', '1,770.00'],
        ['L-1', 'CAD', '540.00'],
        ['L-2', 'CAD', '1,230.00'],
    ]);
    strict_1.default.match(words(/data-report-chart[\s\S]*?<\/figure>/u.exec(booked.html)?.[0] ?? ''), /L-2 1,230\.00 L-1 540\.00/u);
    const figure = /<a\b[^>]*href="([^"]+)"[^>]*>\s*540\.00/u.exec(booked.table)?.[1];
    strict_1.default.ok(figure, 'no figure of the booked machine opens');
    const papers = words(await nora.page(new URL(figure.replaceAll('&amp;', '&'), w.app.baseUrl)));
    strict_1.default.match(papers, /270\.00/u);
    strict_1.default.doesNotMatch(papers, /1,?230\.00/u);
    // The books say the same, with the yard place beside it.
    strict_1.default.equal((await r.accounts())['4000'], '-1930.00');
    // What the form offers can be saved: the report by the State of its invoices.
    const byState = await w.service.draft((0, tasks_rental_design_js_1.stateReport)((0, document_generation_draft_js_1.catalogDefinition)(w.authored())), 'visualBuilder');
    strict_1.default.equal(byState.status, 'drafted', JSON.stringify(byState));
}
/** The record's table names the tasks behind each of these. */
const CLOSED = {
    // The contract the customer signs, and hand-overs that can be put right.
    'Machines and hires': [
        'addLink',
        'addBookingSlotTasks',
        'addDocumentField',
        'guardMove',
    ],
    'A machine that is down is written on the hire': ['addBookingSlotTasks'],
    // A fee that goes with the first bill of its time (FEE-AT-28-1).
    'Hire fee': ['addRatePlanVersion'],
    'Yard rent': ['declarePreparedBills'],
    // The list of what it prepared, with its three buttons over ticked rows.
    'Ready to check': [
        'saveListView',
        'addPopupActionRevision',
        'addPopupActionRevision',
        'addPopupActionRevision',
    ],
    'Hire income by machine': ['addReportRevision'],
    'Hire income by booked machine': ['addReportRevision'],
};
/** Which parts of the design are closed in the real sign-in, by its steps. */
async function closedParts(r) {
    const { changes } = (0, three_in_one_setup_js_1.composeSteps)(tasks_rental_design_js_1.RENTAL_STEPS);
    const { tenantId, environmentId } = r.w.app.runtime.identity;
    const closed = {};
    for (const { name, patch } of changes) {
        const members = patch.kind === 'changeSet' ? patch.patches : [patch];
        for (const member of members) {
            const { rows } = await r.pool.query(`SELECT north_star_internal.staff_member_closed_part($3::jsonb)
             OR north_star_internal.staff_part_waits($1,$2,jsonb_build_object('patches',jsonb_build_array($3::jsonb))) AS closed`, [tenantId, environmentId, JSON.stringify(member)]);
            if (rows[0].closed)
                (closed[name] ??= []).push(member.kind);
        }
    }
    strict_1.default.deepEqual(closed, CLOSED);
}
exports.TASKS = [
    ['5 buy two loaders and put them in use', buyLoaders],
    ['6 set up hires and their prices', prices],
    ['28 first day: out', longHireOut],
    ['9 quote, approve, sign and book a hire', quoteToBooking],
    ['10 take a deposit', deposit],
    ['14 take the loader back, bill it, settle the deposit', returnAndSettle],
    ['18 the driver delivers a loader', delivery],
    ['23 no rent while the loader is down', downTime],
    ['6 undo: a new price from a day on', laterPrice],
    ['28 bill a long hire', longHire],
    ['31 a monthly bill', monthlyBill],
    ['28 its last days', longHireBack],
    ['37 what each machine earned', machineIncome],
    ['the parts that are closed in the real sign-in', closedParts],
];
async function rentalDays(t, r) {
    await t.test('the books', () => arrange(r));
    const days = await people(r);
    try {
        for (const [name, task] of exports.TASKS)
            await t.test(name, () => task(r, days));
    }
    finally {
        await days.papers.close();
    }
}
