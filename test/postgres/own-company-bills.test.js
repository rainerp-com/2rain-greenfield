"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-788 (estimate 120 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, the engine as an action of the blocks asks it: a
 * repair shop bills the rental company of the same owner 314.00 (labour 200.00,
 * parts 114.00). A person says who is who, reads the bill, says yes once, and one
 * draft stands in the other company. Whoever may not do both is told nothing. The
 * same on a pair of types a company made up, which no code names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const own_company_bills_world_js_1 = require("../helpers/own-company-bills-world.js");
(0, node_test_1.default)('INTERCO-BILL-1: an invoice to one of our own companies becomes its draft bill, once', { timeout: 900_000 }, async (t) => (0, own_company_bills_world_js_1.withOwnBills)('own-company-bills', async (w) => {
    const customer = await w.supplier('Quayside');
    const stranger = await w.supplier('Birch and Sons');
    const supplier = await w.supplier('Harbour Repairs');
    const first = await w.invoiceTo(customer);
    const nothing = async (recordId, why) => {
        strict_1.default.equal(await w.offer(recordId), null, why);
        strict_1.default.equal((await w.review(recordId)).press, null, why);
    };
    await t.test('nobody was named: nothing is said', () => nothing(first.recordId, 'a company was guessed from a name'));
    await t.test('a person says who the customer is', async () => {
        const read = await w.companies(w.shop);
        strict_1.default.deepEqual(read, {
            entities: {
                customer: [w.id('entity', 'party')],
                supplier: [w.id('entity', 'party')],
            },
            others: [{ company: w.rental, named: [] }],
        });
        strict_1.default.equal(await w.nameThem(w.shop, customer, null), 1);
        strict_1.default.deepEqual((await w.companies(w.shop)).others[0].named, [
            {
                side: 'customer',
                entity: w.id('entity', 'party'),
                record: customer,
            },
        ]);
        strict_1.default.equal(await w.nameThem(w.shop, customer, null), 0);
    });
    await t.test('without the supplier over there it is refused in words', async () => {
        strict_1.default.deepEqual(await w.offer(first.recordId), {
            buyer: w.rental,
            stands: false,
            issued: true,
        });
        strict_1.default.match(w.refusal((await w.review(first.recordId)).press), /Nobody has said yet which supplier in Quayside Rentals stands for this company/u);
        strict_1.default.equal(await w.nameThem(w.rental, null, supplier), 1);
    });
    const read = await w.review(first.recordId);
    await t.test('what is read is the bill, and makes nothing', async () => {
        const draft = w.drafted(read.press);
        strict_1.default.equal(read.press.status, 'ready');
        strict_1.default.equal(draft.buyer, w.rental);
        strict_1.default.equal(draft.supplier, supplier);
        strict_1.default.equal(draft.date, (0, own_company_bills_world_js_1.today)());
        strict_1.default.equal(draft.currency, 'CAD');
        strict_1.default.equal(Number(draft.total), 314);
        strict_1.default.deepEqual(draft.lines.map((line) => [
            Number(line.amount),
            Object.fromEntries(line.cells.map((c) => [c.label, c.value])),
        ]), [
            [200, { Item: 'Labour', 'Approved at once': '100' }],
            [114, { Item: 'Parts', 'Approved at once': '57' }],
        ]);
        strict_1.default.deepEqual(await w.bills(), [], 'reading alone made a bill');
    });
    await t.test('one yes makes one draft, and posts nothing', async () => {
        const entries = await w.entries();
        const done = await w.confirm(first.recordId, read);
        strict_1.default.equal(done?.status, 'made');
        const [bill, ...more] = await w.bills();
        strict_1.default.equal(more.length, 0);
        strict_1.default.deepEqual(bill.lines, ['Labour 200.00', 'Parts 114.00']);
        strict_1.default.equal(bill.supplier, supplier);
        strict_1.default.equal(bill.state, 'draft');
        strict_1.default.equal(bill.date, (0, own_company_bills_world_js_1.today)());
        strict_1.default.equal(await w.entries(), entries, 'something was posted');
        // The same answer, asked with either paper.
        for (const both of [
            await w.papers(own_company_bills_world_js_1.INVOICE, first.recordId, w.shop),
            await w.papers(own_company_bills_world_js_1.BILL, bill.id, w.rental),
        ]) {
            strict_1.default.equal(both.papers.invoice.number, bill.name);
            strict_1.default.equal(both.papers.invoice.state, 'issued');
            strict_1.default.equal(both.papers.bill.state, 'draft');
            strict_1.default.equal(Number(both.papers.bill.total), 314);
            strict_1.default.equal(both.bill.recordId, bill.id);
            strict_1.default.deepEqual(w.told(both), [], 'the two match');
        }
        strict_1.default.equal((await w.offer(first.recordId)).stands, true);
    });
    await t.test('the same yes again, and a second one: told', async () => {
        const [bill] = await w.bills();
        strict_1.default.deepEqual(await w.confirm(first.recordId, read), {
            status: 'already',
            bill: bill.id,
            billEntity: w.id('entity', own_company_bills_world_js_1.BILL),
            buyer: w.rental,
            over: false,
        });
        strict_1.default.match(w.refusal((await w.review(first.recordId)).press), /has its bill in Quayside Rentals already/u);
        strict_1.default.equal((await w.bills()).length, 1);
    });
    await t.test('two people at one moment make one bill', async () => {
        const next = await w.invoiceTo(customer, [
            { item: 'Labour', amount: '80.5' },
        ]);
        const forms = [
            await w.review(next.recordId),
            await w.review(next.recordId),
        ];
        const answers = await Promise.all(forms.map((form) => w.confirm(next.recordId, form)));
        strict_1.default.deepEqual((await w.bills()).map((b) => b.lines), [['Labour 200.00', 'Parts 114.00'], ['Labour 80.50']], 'one invoice was billed twice');
        strict_1.default.deepEqual(answers.map((a) => a?.status).sort(), ['made', 'stopped'], JSON.stringify(answers));
    });
    await t.test('a yes to something else makes nothing', async () => {
        const count = (await w.bills()).length;
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        const other = await w.confirm(next.recordId, form, w.shop, own_company_bills_world_js_1.INVOICE, 'a'.repeat(64));
        strict_1.default.deepEqual(other, { status: 'changed' });
        // The supplier named there is another one now.
        await w.nameThem(w.rental, null, stranger);
        strict_1.default.deepEqual(await w.confirm(next.recordId, form), {
            status: 'changed',
        });
        strict_1.default.equal((await w.bills()).length, count, 'made what nobody read');
        await w.nameThem(w.rental, null, supplier);
    });
    await t.test('refused in words: a draft, tax, another currency', async () => {
        const count = (await w.bills()).length;
        const said = async (recordId, words) => {
            strict_1.default.match(w.refusal((await w.review(recordId)).press), words);
            strict_1.default.equal((await w.bills()).length, count);
        };
        const draft = await w.invoiceTo(customer, undefined, {
            issue: false,
        });
        strict_1.default.equal((await w.offer(draft.recordId)).issued, false);
        await said(draft.recordId, /Only an issued invoice becomes a bill/u);
        const usd = await w.invoiceTo(customer, undefined, {
            currency: 'USD',
        });
        await said(usd.recordId, /in another currency than the books/u);
        await w.press(own_company_bills_world_js_1.INVOICE, usd.recordId, 'action_void');
        // What an older release assessed: a total above its lines is tax.
        const taxed = await w.invoiceTo(customer);
        const head = w.table(w.id('entity', own_company_bills_world_js_1.INVOICE));
        await w.pool.query(`UPDATE ${head.name} SET ${head.column(w.id('field', `${own_company_bills_world_js_1.INVOICE}_total`))} = 329.70 WHERE record_id=$1`, [taxed.recordId]);
        await said(taxed.recordId, /worked out for tax.*for your accountant/su);
    });
    await t.test('a customer who is no company of ours: nothing', async () => {
        const plain = await w.invoiceTo(stranger);
        await nothing(plain.recordId, 'an ordinary customer got a bill');
    });
    await t.test('who holds only one company is told nothing', async () => {
        const [bill] = await w.bills();
        await w.worksOnlyIn(w.shop, async () => {
            await nothing(first.recordId, 'the other company was told');
            strict_1.default.equal(await w.papers(own_company_bills_world_js_1.INVOICE, first.recordId, w.shop), null, 'the seller was told of the bill');
            const names = await w.companies(w.shop);
            strict_1.default.ok(!JSON.stringify(names).includes(w.rental), 'the other company was named');
            strict_1.default.deepEqual(await w.pairs(w.shop), { pairs: [], more: false }, 'it was told that there is something');
            // What this person's own form did is told whatever closed since.
            const did = await w.did(first.recordId, read.key);
            strict_1.default.equal(did?.bill, bill.id);
            strict_1.default.equal(await w.did(first.recordId, '9d3c1a34-51f7-4a4b-9d41-6f1f3a5e2c11'), null);
            strict_1.default.equal(await w.owed(w.shop, w.rental), null);
        });
        await w.worksOnlyIn(w.rental, async () => {
            strict_1.default.equal(await w.papers(own_company_bills_world_js_1.BILL, bill.id, w.rental), null, 'the seller was told');
            strict_1.default.deepEqual((await w.pairs(w.rental)).pairs, []);
        });
    });
    await t.test('who may make no bill there gets nothing', async () => {
        const count = (await w.bills()).length;
        const next = await w.invoiceTo(customer);
        const form = await w.review(next.recordId);
        for (const right of [`${own_company_bills_world_js_1.BILL}_create`, `${own_company_bills_world_js_1.BILL}_lines_create`])
            await w.without(w.id('permission', right), async () => {
                await nothing(next.recordId, right);
                strict_1.default.equal(await w.confirm(next.recordId, form), null, 'made without the right');
            });
        strict_1.default.equal((await w.bills()).length, count);
    });
    await t.test('it is not merged away while it stands for one', async () => {
        const kept = await w.supplier('Quayside Ltd');
        const guards = () => w.as(async (view) => {
            const answer = await w.app.runtime.recordMerges.preview(view, {
                entityId: w.id('entity', 'party'),
                duplicateId: customer,
                keepId: kept,
            });
            strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
            return answer.guards;
        });
        strict_1.default.ok((await guards()).includes('ownCompany'), 'the record of our own company was merged away');
        await w.nameThem(w.shop, null, null);
        strict_1.default.ok(!(await guards()).includes('ownCompany'));
        // Papers that were linked stay so; the next one makes no bill.
        strict_1.default.deepEqual(w.told(await w.papers(own_company_bills_world_js_1.INVOICE, first.recordId, w.shop)), []);
        const next = await w.invoiceTo(customer);
        await nothing(next.recordId, 'it is offered after it was taken off');
        await w.nameThem(w.shop, customer, null);
    });
    await t.test('a naming that nobody read is not overwritten', async () => {
        try {
            await strict_1.default.rejects(w.as((view) => w.app.runtime.ownCompanyBills.name(view, w.shop, [
                {
                    company: w.rental,
                    side: 'customer',
                    entity: w.id('entity', 'party'),
                    record: stranger,
                    shown: null,
                },
            ], '3c1b1f5e-9d0c-4f52-8f43-0d0a5e0a7c55')), /intercompany\.changed/u, 'the naming of somebody else was overwritten');
        }
        finally {
            await w.nameThem(w.shop, customer, null);
        }
    });
    await t.test('one record stands for one company', async () => {
        const third = '6f0f5a54-0d5c-4c8e-9f43-2f7a1f0c9d11';
        await w.company(third, 'Lakeside Storage');
        await w.openBooks(third);
        await strict_1.default.rejects(w.nameThem(w.shop, customer, null, third), /intercompany\.partyTaken/u, 'one customer became two companies');
        const { others } = (await w.companies(w.shop));
        strict_1.default.deepEqual(others.map((o) => [o.company === third, o.named.length]).sort(), [
            [false, 1],
            [true, 0],
        ]);
    });
    await t.test('the same on types a company made up', async () => {
        const berth = await w.paper(own_company_bills_world_js_1.BERTH, w.shop, { customer }, [
            { item: 'Berth 4, two nights', amount: '96' },
            { item: 'Water', amount: '7.5' },
        ]);
        const form = await w.review(berth.recordId, w.shop, own_company_bills_world_js_1.BERTH);
        strict_1.default.equal((await w.confirm(berth.recordId, form, w.shop, own_company_bills_world_js_1.BERTH))?.status, 'made');
        const [cost, ...more] = await w.bills(own_company_bills_world_js_1.HARBOUR_COST);
        strict_1.default.equal(more.length, 0);
        strict_1.default.deepEqual(cost.lines, [
            'Berth 4, two nights 96.00',
            'Water 7.50',
        ]);
        strict_1.default.equal(cost.state, 'draft');
        const both = await w.papers(own_company_bills_world_js_1.HARBOUR_COST, cost.id, w.rental);
        strict_1.default.equal(both.invoice.recordId, berth.recordId);
        strict_1.default.deepEqual(w.told(both), []);
        strict_1.default.match(w.refusal((await w.review(berth.recordId, w.shop, own_company_bills_world_js_1.BERTH)).press), /It is made once/u);
    });
    await t.test('who may not set up the books names nobody', async () => {
        await w.without('northstar.ledger:permission.books_configure', async () => {
            strict_1.default.equal(await w.companies(w.shop), null, 'read without the right');
            await strict_1.default.rejects(w.nameThem(w.shop, stranger, null), /intercompany\.unavailable/u, 'named without the right');
        });
        const { others } = (await w.companies(w.shop));
        strict_1.default.deepEqual(others
            .find((o) => o.company === w.rental)
            ?.named.map((n) => n.record), [customer]);
    });
    await t.test('the button of a made-up type, as pressed', async () => {
        const berth = await w.paper(own_company_bills_world_js_1.BERTH, w.shop, { customer }, [
            { item: 'Berth 9', amount: '64' },
        ]);
        const button = w.button('makeBillThere', own_company_bills_world_js_1.BERTH, berth.recordId, w.shop);
        strict_1.default.equal(await button.there(), true);
        const form = await button.open();
        strict_1.default.match(form.html, /Company that gets the bill/u);
        strict_1.default.match(form.html, /Quayside Rentals/u);
        const count = (await w.bills(own_company_bills_world_js_1.HARBOUR_COST)).length;
        const elsewhere = await button.review({ company: w.shop });
        strict_1.default.match(elsewhere.html, /cannot become a bill in another company/u);
        const read = await button.review({ company: w.rental });
        strict_1.default.equal(read.status, 200, read.html.slice(0, 900));
        for (const words of [
            /Harbour Repairs/u,
            /Berth 9/u,
            /CAD 64\.00/u,
            /Nothing is posted or paid now, and no stock moves/u,
            /they would be owed twice/u,
        ])
            strict_1.default.match(read.html, words);
        strict_1.default.equal((await w.bills(own_company_bills_world_js_1.HARBOUR_COST)).length, count);
        const done = await button.yes(read);
        strict_1.default.match(done.html, /The draft stands in Quayside Rentals/u);
        // The answer was lost: the same form is sent again.
        const again = await button.yes(read);
        strict_1.default.match(again.html, /done already by this very form/u);
        strict_1.default.equal((await w.bills(own_company_bills_world_js_1.HARBOUR_COST)).length, count + 1);
        strict_1.default.equal(await button.there(), false, 'offered a second time');
    });
    await t.test('no button to who may not do both', async () => {
        const berth = await w.paper(own_company_bills_world_js_1.BERTH, w.shop, { customer }, [
            { item: 'Berth 10', amount: '64' },
        ]);
        const button = w.button('makeBillThere', own_company_bills_world_js_1.BERTH, berth.recordId, w.shop);
        const nothing = async (why) => {
            strict_1.default.equal(await button.there(), false, why);
            const read = await button.review({ company: w.rental });
            strict_1.default.doesNotMatch(read.html, /Quayside Rentals|Berth 10/u, why);
        };
        await w.worksOnlyIn(w.shop, () => nothing('the button told of it'));
        await w.without(w.id('permission', `${own_company_bills_world_js_1.HARBOUR_COST}_create`), () => nothing('a button gave a right'));
        strict_1.default.equal(await button.there(), true);
    });
    await t.test('“This is our own company”, as pressed', async () => {
        const other = await w.supplier('Quayside again');
        const button = w.button('nameOwnCompany', 'party', other, w.shop);
        strict_1.default.equal(await button.there(), true);
        const answers = { books: w.shop, is: w.rental, as: 'customer' };
        const read = await button.review(answers);
        strict_1.default.match(read.html, /Quayside Rentals as a customer/u);
        strict_1.default.match(read.html, /Quayside again/u);
        // Somebody else names another record meanwhile.
        await w.nameThem(w.shop, stranger, null);
        const late = await button.yes(read);
        strict_1.default.match(late.html, /Something changed|named another record/u);
        const now = await button.review(answers);
        strict_1.default.match((await button.yes(now)).html, /It is saved/u);
        strict_1.default.match((await button.yes(now)).html, /done already by this very form/u);
        const off = await button.review({ ...answers, is: 'none' });
        strict_1.default.match(off.html, /Nobody/u);
        await button.yes(off);
        const { others } = (await w.companies(w.shop));
        strict_1.default.deepEqual(others.find((o) => o.company === w.rental)?.named, []);
        await w.without('northstar.ledger:permission.books_configure', async () => strict_1.default.equal(await button.there(), false));
    });
}));
