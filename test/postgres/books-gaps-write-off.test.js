"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-692 (estimate 130 s)
/**
 * BOOKS-GAPS-1, point 3 on PostgreSQL: a harbour bills 100.00, 40.00 is paid and
 * 60.00 never will be. One press writes the 60.00 off to the account its company
 * named, with a reason: nobody owes it any more and the statement says so. When
 * 25.00 is paid after all, the write-off is taken back whole and 35.00 is written
 * off again. An invoice with sales tax on it is refused in words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const type = (local) => `${monthly_books_world_js_1.NS}:entity.${local}`;
/** The form of a page that does this, with what it would send. */
const formOf = (html, does) => {
    const form = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => one.includes(`name="paymentAction" value="${does}"`));
    strict_1.default.ok(form, `nothing on the page does ${does}`);
    const plain = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"');
    return {
        action: plain(/ action="([^"]*)"/u.exec(form)?.[1] ?? ''),
        fields: Object.fromEntries([...form.matchAll(/<input[^>]*? name="([^"]+)" value="([^"]*)"/gu)].map(([, name, value]) => [name, plain(value)])),
    };
};
const dayBefore = (day) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
(0, node_test_1.default)('what a customer will never pay is written off, and taken back when they pay', { timeout: 700_000 }, async (t) => {
    const chain = [(0, write_off_designs_js_1.mooringInvoice)()];
    chain.push((0, write_off_designs_js_1.mooringPayment)(chain));
    chain.push((0, write_off_designs_js_1.neverPaid)(chain));
    const off = (0, books_gaps_world_js_1.bookButton)(chain, write_off_designs_js_1.MOORING, 'writeOff', 'This is never paid');
    const taxed = {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: type(write_off_designs_js_1.MOORING),
    };
    await (0, monthly_books_world_js_1.withMonthlyBooks)('books-gaps-write-off', [
        ...chain,
        off.button,
        taxed,
        // BILL-CONTROL-1: above 500.00 somebody says yes before its Issue.
        {
            kind: 'requireApproval',
            entity: type(write_off_designs_js_1.LOST),
            action: 'Issue',
            amount: {
                fieldId: `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.LOST}_subtotal`,
                currencyCode: 'CAD',
            },
            steps: [{ above: '500.00', approver: bill_control_designs_js_1.OWNER }],
        },
        { kind: 'declareOpenItemCarryIn', entity: type(write_off_designs_js_1.MOORING) },
    ], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const f = await (0, ledger_file_world_js_1.ledgerFileWorld)(w);
        const account = async (code, label, company = agent_world_js_1.COMPANY) => {
            const id = (0, node_crypto_1.randomUUID)();
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [company, id, code, 'northstar.ledger:role.other_expense', label]);
            return id;
        };
        const lost = await account('6950', 'Never paid by customers');
        await account('6960', 'Gifts');
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [
            w.tenantId,
            w.environmentId,
            agent_world_js_1.COMPANY,
        ]);
        await taxes.account('2300', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        const member = await w.supplier('Member One');
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const bill = async (amount, code = 'NONE', company = agent_world_js_1.COMPANY) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.MOORING}_${local}`;
            await g.done(`${write_off_designs_js_1.MOORING}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                    [own('name')]: 'Berth 7',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: day,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.MOORING}_customer`]: member },
            });
            await g.done(`${write_off_designs_js_1.MOORING}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [own('lines_line_number')]: '1',
                    [own('lines_item')]: 'Berth',
                    [own('lines_amount')]: amount,
                    [own('lines_tax_code')]: code,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.MOORING}_lines_parent`]: recordId },
            });
            await w.issue(write_off_designs_js_1.MOORING, recordId, undefined, company);
            return recordId;
        };
        /** Money received and used on an invoice. */
        const paid = async (amount, invoice) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.PAID}_${local}`;
            await g.done(`${write_off_designs_js_1.PAID}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: 'Paid',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.today)(),
                    [own('amount')]: amount,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.PAID}_customer`]: member },
            });
            await w.issue(write_off_designs_js_1.PAID, recordId, w.accounts.get(`${agent_world_js_1.COMPANY} 1010`));
            await g.done('custom_payment_use_create', {
                recordId,
                expectedRevision: 2,
                arguments: {
                    lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target: invoice, amount }],
                },
            });
        };
        const at = (id, more = {}) => g.at(write_off_designs_js_1.MOORING, id, off.actionId, more);
        const asked = {
            reason: 'The member left the country',
            day: (0, monthly_books_world_js_1.today)(),
            account: lost,
        };
        /** A draft of the credit note on its own page, by hand. */
        const byHand = async () => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.LOST}_${local}`;
            await g.done(`${write_off_designs_js_1.LOST}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: 'By hand',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.today)(),
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.LOST}_customer`]: member },
            });
            await g.done(`${write_off_designs_js_1.LOST}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('lines_line_number')]: '1',
                    [own('lines_item')]: 'By hand',
                    [own('lines_amount')]: '10',
                    [own('lines_account_number')]: '6950',
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.LOST}_lines_parent`]: recordId },
            });
            return recordId;
        };
        const state = async (id) => {
            const found = (await w.documents(type(write_off_designs_js_1.MOORING))).find((one) => one.id === id);
            return [found.balance, found.state];
        };
        const owed = async (partyId) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
            const answer = await w.app.runtime.openAccounts.read(view, {
                direction: 'receivable',
                company: agent_world_js_1.COMPANY,
                day: (0, monthly_books_world_js_1.today)(),
                ...(partyId && { partyId, since: day }),
            });
            strict_1.default.ok(answer.kind === 'accounts', JSON.stringify(answer));
            return answer;
        });
        // A company of its own, so that the figures below stay as they are.
        const quay = await f.company('QUAY', 'New Quay');
        await t.test('carried in before any paper was issued here: refused, for nobody can say its tax', async () => {
            const opening = (0, node_crypto_1.randomUUID)();
            const theirs = await account('6950', 'Never paid', quay);
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                quay,
                opening,
                '3900',
                'northstar.ledger:role.opening_balance',
                'Opening balances',
            ]);
            const old = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.MOORING}_${local}`;
            await g.done(`${write_off_designs_js_1.MOORING}_create`, {
                recordId: old,
                legalEntityId: quay,
                values: {
                    [own('name')]: 'From the old system',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: '2015-03-02',
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.MOORING}_customer`]: member },
            });
            await g.done(`${write_off_designs_js_1.MOORING}_action_carry_in`, {
                recordId: old,
                expectedRevision: 1,
                arguments: {
                    mode: 'create',
                    number: 'OLD-0001',
                    outstanding: '110',
                },
            });
            const { rows } = await w.pool.query('SELECT count(*)::int AS n FROM platform.document_tax_assessments');
            strict_1.default.equal(rows[0].n, 0, 'a paper was issued with tax already');
            const form = await at(old, { company: quay }).open();
            strict_1.default.match(form.text, /for your accountant to decide/u, `a carried-in invoice may be written off: ${form.text.slice(0, 400)}`);
            const review = await at(old, { company: quay }).review({
                ...asked,
                account: theirs,
            });
            strict_1.default.match(review.text, /for your accountant to decide/u);
            strict_1.default.doesNotMatch(review.text, /What is posted/u);
        });
        const berth = await bill('100');
        await paid('40', berth);
        await t.test('what is left is read, written off and owed no more', async () => {
            strict_1.default.deepEqual(await state(berth), ['60', 'partially_settled']);
            const form = await at(berth).open();
            strict_1.default.match(form.text, /CAD 60\.00 is left to pay/u, form.text.slice(0, 500));
            strict_1.default.match(form.html, /6950 Never paid by customers/u);
            strict_1.default.doesNotMatch(form.html, /6000 Rent|4000 Sales/u);
            const none = await at(berth).review({ ...asked, reason: '' });
            strict_1.default.match(none.text, /Fill in “Reason”/u);
            const review = await at(berth).review(asked);
            strict_1.default.equal(review.status, 200, review.text.slice(0, 800));
            strict_1.default.match(review.text, /The member left the country/u);
            strict_1.default.ok((0, books_gaps_world_js_1.cellsOf)(review.html).some((cells) => /60\.00/u.test(cells.join(' '))));
            strict_1.default.equal((await w.documents(type(write_off_designs_js_1.LOST))).length, 0, 'the review wrote');
            const before = await w.books();
            const key = (0, node_crypto_1.randomUUID)();
            const both = await Promise.all([
                at(berth).yes(review, key),
                at(berth).yes(review, key),
            ]);
            strict_1.default.ok(both.some(({ text }) => /What was left is written off/u.test(text)), both.map(({ text }) => text.slice(0, 400)).join('\n'));
            strict_1.default.deepEqual(await state(berth), ['0', 'settled']);
            const [made, ...more] = await w.documents(type(write_off_designs_js_1.LOST));
            strict_1.default.deepEqual([made?.name, made?.total, made?.state, more.length], ['The member left the country', '60', 'settled', 0], 'one press did not make exactly one credit note');
            strict_1.default.deepEqual(await w.books(), {
                ...before,
                1100: '0',
                6950: '6000',
            });
            const { statement } = await owed(member);
            const { ledger } = await owed();
            strict_1.default.ok(ledger?.kind === 'compared');
            strict_1.default.ok(ledger.rows.every((row) => Number(row.difference) === 0));
            const lines = statement.accounts[0].lines.map((line) => JSON.stringify(line));
            strict_1.default.ok(lines.some((line) => /Never paid/u.test(line) && /60/u.test(line)), `the statement does not say it: ${lines.join('\n')}`);
            const again = await at(berth).open();
            strict_1.default.match(again.text, /Nothing is left to pay/u);
        });
        await t.test('25.00 is paid after all: taken back, used, 35.00 written off again', async () => {
            const [first] = await w.documents(type(write_off_designs_js_1.LOST));
            // On the credit note's own page: Release, read, confirm.
            const page = w.recordUrl(write_off_designs_js_1.LOST, first.id, {
                openBalances: 'applied',
            });
            const shown = await w.visit(page);
            const release = formOf(shown.html, 'unapplyReview');
            const read = await w.visit(new URL(release.action, page).toString(), release.fields);
            strict_1.default.match(read.text, /Release CAD 60\.00 applied from/u, read.text.slice(0, 400));
            const yes = formOf(read.html, 'unapply');
            await w.visit(new URL(yes.action, page).toString(), yes.fields);
            await g.done(`${write_off_designs_js_1.LOST}_action_void`, {
                recordId: first.id,
                expectedRevision: 4,
                arguments: {},
            });
            strict_1.default.deepEqual(await state(berth), ['60', 'partially_settled']);
            await paid('25', berth);
            const review = await at(berth).review(asked);
            strict_1.default.match(review.text, /35\.00/u);
            await at(berth).yes(review);
            strict_1.default.deepEqual(await state(berth), ['0', 'settled']);
            const books = await w.books();
            strict_1.default.deepEqual([books[1010], books[1100], books[6950], books[4000]], ['6500', '0', '3500', '-10000']);
        });
        await t.test('paid between the review and the yes: nothing is written off', async () => {
            const second = await bill('50');
            const review = await at(second).review(asked);
            strict_1.default.equal(review.status, 200);
            await paid('20', second);
            const late = await at(second).yes(review);
            strict_1.default.notEqual(late.status, 200);
            strict_1.default.deepEqual(await state(second), ['30', 'partially_settled']);
            strict_1.default.equal((await w.documents(type(write_off_designs_js_1.LOST))).length, 2);
        });
        await t.test('a closed month, a day before the invoice, another kind of account', async () => {
            const third = await bill('70');
            await w.closeThrough(dayBefore((0, monthly_books_world_js_1.firstOf)(0)));
            const closed = await at(third).review({ ...asked, day });
            strict_1.default.match(closed.text, /The books are closed for that day/u, closed.text.slice(0, 400));
            await w.closeThrough(null);
            const early = await at(third).review({
                ...asked,
                day: dayBefore(day),
            });
            strict_1.default.match(early.text, /the day of the invoice/u);
            const rent = await at(third).review({
                ...asked,
                account: w.accounts.get(`${agent_world_js_1.COMPANY} 6000`),
            });
            strict_1.default.match(rent.text, /of the kind your credit note goes to/u);
            strict_1.default.deepEqual(await state(third), ['70', 'open']);
        });
        await t.test('sales tax on it: refused in words, by every door', async () => {
            const withTax = await bill('100', 'ONLY-A');
            strict_1.default.deepEqual(await state(withTax), ['110', 'open']);
            const form = await at(withTax).open();
            strict_1.default.match(form.text, /for your accountant to decide/u, form.text.slice(0, 400));
            const review = await at(withTax).review(asked);
            strict_1.default.match(review.text, /for your accountant to decide/u);
            // By the credit note's own page: made and issued by hand, then used.
            const recordId = await byHand();
            await w.issue(write_off_designs_js_1.LOST, recordId);
            await strict_1.default.rejects(g.done('custom_never_paid_use_create', {
                recordId,
                expectedRevision: 2,
                arguments: {
                    lines: [
                        {
                            applicationId: (0, node_crypto_1.randomUUID)(),
                            target: withTax,
                            amount: '10',
                        },
                    ],
                },
            }), /for your accountant to decide/u);
            strict_1.default.deepEqual(await state(withTax), ['110', 'open'], 'an invoice with sales tax was written off');
        });
        await t.test('where such a credit note waits for an approval, the press says what to do and writes nothing', async () => {
            const large = await bill('600');
            const before = (await w.documents(type(write_off_designs_js_1.LOST))).length;
            const review = await at(large).review(asked);
            strict_1.default.match(review.text, /asks for an approval before a credit note like this is issued.*ask for its approval there/u);
            strict_1.default.doesNotMatch(review.text, /What is posted/u);
            strict_1.default.deepEqual(await state(large), ['600', 'open']);
            strict_1.default.equal((await w.documents(type(write_off_designs_js_1.LOST))).length, before);
        });
        await t.test('who holds a part of the rights, and another company', async () => {
            const mine = await bill('80');
            const other = await f.company('SHED', 'Tool Shed');
            await account('6950', 'Never paid', other);
            const theirs = await bill('90', 'NONE', other);
            const buyer = (id, company = agent_world_js_1.COMPANY) => at(id, { actor: 'buyer', company });
            await g.holds('buyer', agent_world_js_1.COMPANY);
            const review = await buyer(mine).review(asked);
            strict_1.default.equal(review.status, 200, review.text.slice(0, 400));
            for (const [id, company] of [
                [theirs, other],
                [theirs, agent_world_js_1.COMPANY],
            ]) {
                const foreign = await buyer(id, company).review(asked);
                strict_1.default.notEqual(foreign.status, 200);
                strict_1.default.doesNotMatch(foreign.text, /90\.00/u);
            }
            for (const right of [
                'northstar.ledger:permission.journal_post',
                `${monthly_books_world_js_1.NS}:permission.${write_off_designs_js_1.LOST}_action_issue`,
                `${monthly_books_world_js_1.NS}:permission.custom_never_paid_use_create`,
            ]) {
                await g.holds('buyer', agent_world_js_1.COMPANY, [right]);
                strict_1.default.notEqual((await buyer(mine).yes(review)).status, 200);
                strict_1.default.deepEqual(await state(mine), ['80', 'open'], `written off without ${right}`);
            }
            // Past the act, by the Issue of a credit note made by hand.
            const note = await byHand();
            const issued = () => w.issue(write_off_designs_js_1.LOST, note, undefined, agent_world_js_1.COMPANY, 'buyer');
            await g.holds('buyer', agent_world_js_1.COMPANY, [
                'northstar.ledger:permission.journal_post',
            ]);
            await strict_1.default.rejects(issued(), /Only somebody who may post journals/u, 'a write-off made by hand was issued without the right to post journals');
            const stands = async () => (await w.documents(type(write_off_designs_js_1.LOST))).find(({ id }) => id === note)
                ?.state;
            strict_1.default.equal(await stands(), 'draft');
            await g.holds('buyer', agent_world_js_1.COMPANY);
            await issued();
            strict_1.default.equal(await stands(), 'open', 'with the right it is issued');
        });
    });
});
