"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-673 (estimate 140 s)
/**
 * BILL-CONTROL-1, through the pages: bills that were open when the books start
 * come in without the yes a new one needs; a price in another unit is not
 * compared and asks; and a yes does not travel when two bills are merged.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const NEEDS = /Lines above their limit|needs an approval|These lines are above/u;
const lines = (0, bill_control_designs_js_1.limits)().lines;
const carried = (0, as_drafted_js_1.asDrafted)((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]), {
    kind: 'declareOpenItemCarryIn',
    entity: bill_control_designs_js_1.BILL,
});
const chain = [
    (0, monthly_books_designs_js_1.supplierTypes)(),
    ...(0, bill_control_designs_js_1.agreements)(),
    ...(0, bill_control_designs_js_1.units)(),
    carried,
    (0, bill_control_designs_js_1.plainApproval)(),
    ...(0, bill_control_designs_js_1.roles)(),
    (0, bill_control_designs_js_1.limits)({
        lines: {
            ...lines,
            checks: (0, bill_control_designs_js_1.checks)().map((check) => ({ ...check, ...bill_control_designs_js_1.COUNTED_IN })),
        },
    }),
];
(0, node_test_1.default)('BILL-CONTROL-1: old bills, other units and merged bills beside a rule of the lines', { timeout: 900_000 }, async (t) => {
    await (0, bill_control_world_js_1.withBillControl)('bill-control-old-bills', async (w) => {
        const { cho } = w.people;
        await w.asOwner("SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance','Opening balances',true)", [agent_world_js_1.COMPANY]);
        const supplier = await w.supplier('Supplier A');
        const file = `${w.app.baseUrl}/?${new URLSearchParams({
            importFile: 'northstar.app:surface.custom_office_bill_list',
            importCompany: agent_world_js_1.COMPANY,
        }).toString()}`;
        const bring = (...rows) => w.visit(file, (0, move_in_world_js_1.pastedBills)([
            ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
            ...rows,
        ]));
        const old = (0, monthly_books_world_js_1.firstOf)(-9);
        await t.test('an old bill far below the limit and one above it come in; a new one of that size waits', async () => {
            const read = await bring(['Supplier A', 'OLD-1', old, '', '80.00'], ['Supplier A', 'OLD-2', old, '', '2000.00']);
            strict_1.default.match(read.html, /confirmToken/u, read.text);
            strict_1.default.match(read.text, /without the approval that Issue asks for, as long as \S+ is open/u);
            const done = await w.visit(file, (0, move_in_world_js_1.formOf)(read.html));
            strict_1.default.match(done.text, /Added 2 records/u, done.text);
            strict_1.default.deepEqual((await w.documents(bill_control_designs_js_1.BILL))
                .map(({ balance, state }) => `${balance ?? ''} ${state}`)
                .sort(), ['2000 open', '80 open']);
            strict_1.default.deepEqual(await w.books(), {
                '2000': '-208000',
                '3900': '208000',
            });
            const fresh = await w.draft({
                name: 'New',
                supplier,
                lines: [{ amount: '2000' }],
            });
            strict_1.default.match((await w.pressIssue(fresh)).text, NEEDS);
            strict_1.default.equal(await w.stateOf(fresh), 'none draft');
        });
        await t.test('a bill dated on or after the start day does not come in this way', async () => {
            for (const day of [(0, monthly_books_world_js_1.firstOf)(-8), (0, monthly_books_world_js_1.today)()])
                strict_1.default.match((await bring(['Supplier A', 'NEW-1', day, '', '2000.00'])).text, /on or after the day the books start/u, 'BILL-CONTROL-1 old: a bill of today came in without a yes');
            // Nor where the page is passed by and the act itself is asked.
            const draft = await w.draft({ name: 'Today', supplier, lines: [] });
            const said = await w.world
                .invoke(carryIn(), {
                recordId: draft,
                expectedRevision: 1,
                arguments: {
                    mode: 'create',
                    number: 'NEW-2',
                    outstanding: '2000.00',
                },
            })
                .then((done) => JSON.stringify(done))
                .catch((error) => String(error));
            strict_1.default.match(said, /dateNotBeforeStart/u, 'BILL-CONTROL-1 old: a bill of today came in without a yes');
            strict_1.default.equal(await w.stateOf(draft), 'none draft');
        });
        await t.test('ten boxes at 12.00 billed as 120 pieces at 1.50 are not compared and ask, with both units', async () => {
            const boxes = await w.agreement('Boxes', '12', '10', agent_world_js_1.COMPANY, 'CAD', 'box');
            const bill = (name, more) => w.draft({
                name,
                supplier,
                lines: [
                    {
                        amount: '180',
                        price: '1.5',
                        quantity: '120',
                        agreement: boxes,
                        ...more,
                    },
                ],
            });
            const other = await bill('Pieces', { unit: 'each' });
            const press = await w.pressIssue(other);
            strict_1.default.match(press.text, NEEDS);
            strict_1.default.match(press.text, /CAD 1\.50 each .*Different units, so they are not compared\. CAD 12\.00 box/u, 'BILL-CONTROL-1 unit: another unit was compared or not told');
            strict_1.default.match(press.text, /120 each .*Different units, so they are not compared\. 10 box/u);
            strict_1.default.equal(await w.stateOf(other), 'none draft');
            strict_1.default.match((await w.pressIssue(await bill('No unit', { unit: '' }))).text, /A unit is missing on one side/u);
            const same = await bill('Boxes', {
                unit: ' Box ',
                price: '12',
                quantity: '10',
                amount: '120',
            });
            strict_1.default.match((await w.pressIssue(same)).text, /Confirm Issue/u);
            await w.confirm(same, await w.pressIssue(same));
            strict_1.default.equal(await w.stateOf(same), '120 open');
        });
        await t.test('a bill with lines is not merged away, with its yes or without; the other one needs a yes of its own', async () => {
            const wool = await w.agreement('Wool', '10', '50', agent_world_js_1.COMPANY, 'CAD', 'kg');
            const over = (name) => w.draft({
                name,
                supplier,
                lines: [
                    {
                        amount: '60',
                        price: '12',
                        quantity: '5',
                        agreement: wool,
                        unit: 'kg',
                    },
                ],
            });
            const [gone, stays] = [await over('Wool A'), await over('Wool B')];
            await w.askFor(gone);
            strict_1.default.equal(await w.decide(cho, gone), 'decided');
            const merged = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const both = {
                    entityId: bill_control_designs_js_1.BILL,
                    duplicateId: gone,
                    keepId: stays,
                };
                const shown = await w.app.runtime.recordMerges.preview(view, both);
                if (shown.kind !== 'preview' || !shown.confirmation)
                    return { kind: 'stopped', by: shown };
                return w.app.runtime.recordMerges.confirm(view, {
                    ...both,
                    ...shown.confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                });
            });
            strict_1.default.equal(merged.kind, 'stopped');
            strict_1.default.match(JSON.stringify(merged), /"blockers":\[\{/u);
            const press = await w.pressIssue(stays);
            const pressed = press.html.includes('confirmationGrant')
                ? await w.confirm(stays, press)
                : press;
            strict_1.default.equal(await w.stateOf(stays), 'none draft', 'BILL-CONTROL-1 merged: issued on the yes of another bill');
            strict_1.default.match(pressed.text, /approval/u);
        });
    }, chain);
});
/** The act that brings an old bill in, as the design names it. */
function carryIn() {
    const item = (0, monthly_books_designs_js_1.booksAuthored)(chain).openItems.find((one) => one.entityId === bill_control_designs_js_1.BILL);
    return String(item.carryIn.operationId).split(':operation.')[1];
}
