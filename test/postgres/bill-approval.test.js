"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-670 (estimate 150 s)
/**
 * BILL-CONTROL-1, point 2, through the pages: a supplier bill is approved before
 * it is owed. Up to 1,000.00 nobody, above it the head, above 5,000.00 the owner
 * too. A bill nobody approved is a draft: it is not owed, not in the books and
 * not among the bills that are paid, one by one or many with one yes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const NEEDS = /Issue needs an approval/u;
(0, node_test_1.default)('BILL-CONTROL-1: a supplier bill is approved by its amount before it is owed or paid', { timeout: 900_000 }, async (t) => {
    await (0, bill_control_world_js_1.withBillControl)('bill-approval', async (w) => {
        const { cho, hana, owner } = w.people;
        const supplier = await w.supplier('Supplier A');
        const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
        const bill = (name, ...amounts) => w.draft({
            name,
            supplier,
            lines: amounts.map((amount) => ({ amount })),
        });
        const listed = w.listUrl('custom_office_bill');
        const ticked = async (...bills) => {
            const open = await w.visit(listed);
            return w.visit(listed, {
                ...Object.fromEntries(bills.map((id) => [
                    `tick_${id}`,
                    new RegExp(`name="tick_${id}" type="checkbox" value="([^"]+)"`, 'u').exec(open.html)?.[1] ?? '1',
                ])),
                tickButton: 'Pay the ticked bills',
                ask_date: (0, monthly_books_world_js_1.today)(),
                ask_account: bank,
                tickStep: 'review',
            });
        };
        await t.test('exactly 1,000.00 needs nobody; a cent more needs the head, and it is not among those to pay until then', async () => {
            const small = await bill('Small', '600', '400');
            await w.confirm(small, await w.pressIssue(small));
            strict_1.default.equal(await w.stateOf(small), '1000 open');
            const more = await bill('More', '600', '400.01');
            const press = await w.pressIssue(more);
            strict_1.default.match(press.text, NEEDS);
            await w.askFor(more);
            const books = await w.books();
            // Not owed, not in the books, not among those to pay.
            strict_1.default.equal(await w.stateOf(more), 'none draft');
            const both = await ticked(small, more);
            strict_1.default.doesNotMatch(both.text, /2,000\.01/u, 'BILL-CONTROL-1 pay: a bill nobody approved is among those to pay');
            strict_1.default.equal((await w.documents(monthly_books_world_js_1.PAYMENT_TYPE)).length, 0);
            strict_1.default.deepEqual(await w.books(), books);
            const [asked] = await w.waiting(hana, more);
            strict_1.default.deepEqual([asked?.amountStep?.amount, asked?.amountStep?.currency], ['1000.01', 'CAD']);
            strict_1.default.equal(await w.decide(hana, more, 'In the plan'), 'decided');
            await w.confirm(more, await w.pressIssue(more));
            strict_1.default.equal(await w.stateOf(more), '1000.01 open');
            // Now both are paid with one yes.
            const read = await ticked(small, more);
            strict_1.default.match(read.text, /2 rows, CAD 2,000\.01/u);
            const paid = await w.visit(listed, {
                ...read.fields,
                tickStep: 'press',
            });
            strict_1.default.match(paid.text, /Done: 2 rows, CAD 2,000\.01/u);
            strict_1.default.equal(await w.stateOf(more), '0 settled');
            strict_1.default.equal((await w.books())['1010'], '-200001');
        });
        await t.test('above 5,000.00 the owner too, after the head; whoever asks gives neither yes', async () => {
            const large = await bill('Large', '5000.01');
            await w.askFor(large);
            strict_1.default.equal((await w.waiting(owner, large)).length, 0);
            strict_1.default.equal(await w.decide(hana, large), 'nextStep');
            strict_1.default.match((await w.pressIssue(large)).text, /waiting for approval/u);
            strict_1.default.equal(await w.stateOf(large), 'none draft', 'BILL-CONTROL-1 steps: the head alone let 5,000.01 through');
            strict_1.default.equal(await w.decide(owner, large), 'decided');
            await w.confirm(large, await w.pressIssue(large));
            strict_1.default.equal(await w.stateOf(large), '5000.01 open');
        });
        await t.test('a bill changed after the yes needs a new one; a no leaves it a draft', async () => {
            const later = await bill('Later', '2000');
            await w.askFor(later);
            strict_1.default.equal(await w.decide(hana, later), 'decided');
            await w.addLine(later, 2, { amount: '900' });
            const done = await w.confirm(later, await w.pressIssue(later));
            strict_1.default.match(done.text, /no approval that can be used/u, 'BILL-CONTROL-1 changed: 2,900.00 went through on a yes for 2,000.00');
            await w.go(later, done, 'askApproval');
            strict_1.default.equal(await w.decide(hana, later, 'Not ours', 'DECLINED'), 'decided');
            strict_1.default.match((await w.pressIssue(later)).text, /Not ours/u);
            strict_1.default.equal(await w.stateOf(later), 'none draft');
        });
        await t.test('over a line and over an amount: the checker first, then the head, each once', async () => {
            const loom = await w.agreement('Loom', '100', '50');
            const both = await w.draft({
                name: 'Both',
                supplier,
                lines: [
                    { price: '120', quantity: '10', amount: '1200', agreement: loom },
                ],
            });
            await w.askFor(both);
            strict_1.default.equal((await w.waiting(hana, both)).length, 0);
            strict_1.default.equal(await w.decide(cho, both), 'nextStep');
            strict_1.default.equal(await w.decide(hana, both), 'decided');
            await w.confirm(both, await w.pressIssue(both));
            strict_1.default.equal(await w.stateOf(both), '1200 open');
        });
        await t.test('two people issue one approved bill: once', async () => {
            const once = await bill('Once', '1500');
            await w.askFor(once);
            strict_1.default.equal(await w.decide(hana, once), 'decided');
            const [one, two] = [await w.pressIssue(once), await w.pressIssue(once)];
            const entries = await w.entries();
            await Promise.all([w.confirm(once, one), w.confirm(once, two)]);
            strict_1.default.equal(await w.stateOf(once), '1500 open');
            strict_1.default.equal(await w.entries(), entries + 1);
        });
    });
});
(0, node_test_1.default)('BILL-CONTROL-1: what was issued before the approval is counted for its reviewer, and is paid as before', { timeout: 900_000 }, async () => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('bill-before', [(0, monthly_books_world_js_1.supplierTypes)(), (0, monthly_books_world_js_1.ticksToPay)()], async (w) => {
        const supplier = await w.supplier('Supplier A');
        const old = await w.bill(supplier, 'Before', '7000');
        await w.bill(supplier, 'Before too', '10');
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            compiledApplication: w.compiledApplication,
            databaseUrl: w.world.databaseUrl,
            tenantSlug: 'bill-before',
        });
        try {
            const { service } = opened;
            const publish = async (patches) => {
                const drafted = await service.draft((patches.length === 1
                    ? patches[0]
                    : { kind: 'changeSet', patches }), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                const review = await service.reviewChange(drafted.patchId);
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                strict_1.default.ok(review && 'issuedBefore' in review);
                return `${review.renderedDiff}\n${review.issuedBefore ?? ''}`;
            };
            const told = await publish([(0, bill_control_designs_js_1.plainApproval)()]);
            strict_1.default.match(told, /Office bill "Issue": now needs an approval/u);
            strict_1.default.match(told, /“Office bill” issued already: 2, and 2 of them still open\. They stay as they are/u);
        }
        finally {
            await opened.close();
        }
        const listed = w.listUrl('custom_office_bill');
        const read = await w.visit(listed, {
            [`tick_${old}`]: '2',
            tickButton: 'Pay the ticked bills',
            ask_date: (0, monthly_books_world_js_1.today)(),
            ask_account: w.accounts.get(`${agent_world_js_1.COMPANY} 1010`),
            tickStep: 'review',
        });
        strict_1.default.match(read.text, /1 row, CAD 7,000\.00/u);
        const paid = await w.visit(listed, {
            ...read.fields,
            tickStep: 'press',
        });
        strict_1.default.match(paid.text, /Done: 1 row, CAD 7,000\.00/u);
    });
});
void [bill_control_designs_js_1.agreements, bill_control_designs_js_1.BILL, bill_control_designs_js_1.billControl, bill_control_designs_js_1.limits, bill_control_designs_js_1.role, bill_control_designs_js_1.roles, agent_world_js_1.NS];
