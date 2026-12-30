"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-528 (estimate 214 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
// CREDIT-PART-1: a customer invoice of CAD 35 and CAD 65 is credited in part.
// The credit takes back chosen lines, never more than was billed, on the
// accounts the invoice was booked on, and lowers what the invoice owes in the
// same press. Every refusal below leaves the books as they were.
(0, node_test_1.default)('part of an issued invoice is credited once, on its own accounts, never above what was billed', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await (0, staff_credit_lines_js_1.publishBillCredit)(session);
        const ns = 'northstar.app:';
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, bill, credit, review, refusedAs, accounts, customer, other } = c;
        const invoice = await bill(customer, '35', '65');
        const [goods] = invoice.lines;
        const theirs = await bill(other, '50');
        // ---- one press: issued, and the invoice owes less
        const first = await credit(invoice, [[goods, '20']]);
        const issued = await b.issue(staff_held_money_js_1.CREDIT, first, (words) => strict_1.default.match(words, /It lowers what [^ ].*CB-0*1 owes by CAD 20\.00, from CAD 100\.00\./u));
        strict_1.default.equal(issued.balance, '0');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '80');
        strict_1.default.deepEqual(await accounts(invoice.id), [
            '1100 D 10000',
            '4000 C 10000',
        ]);
        strict_1.default.deepEqual(await accounts(first), ['1100 C 2000', '4000 D 2000']);
        const net = { receivable: 13000, revenue: -13000 };
        strict_1.default.deepEqual(await b.net(), net);
        // ---- never more than was billed less what was credited
        await refusedAs(await credit(invoice, [[goods, '15.01']]), /Only CAD 15\.00 of an invoice line is left to credit/u, 'more was credited than billed');
        await refusedAs(await credit(invoice, [
            [goods, '8'],
            [goods, '8'],
        ]), /Only CAD 15\.00 of an invoice line is left/u, 'one line was named twice to credit more');
        await refusedAs(await credit(invoice, [[theirs.lines[0], '5']]), /names a line of another invoice/u, "another invoice's line was credited");
        await refusedAs(await credit(invoice, [[goods, '5']], { party: other }), /belongs to another customer/u, "another customer's invoice was credited");
        const [{ day }] = (await f.pool.query('SELECT ($1::date - 1)::text AS day', [b.terms.document_date])).rows;
        await refusedAs(await credit(invoice, [[goods, '5']], { day }), /dated before the invoice/u, 'a credit was dated before its invoice');
        // Fixture state: the invoice now belongs to another company.
        const table = 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + staff_held_money_js_1.BILL);
        const moveTo = async (company) => {
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                await client.query(`UPDATE ${table} SET legal_entity_id=$1 WHERE record_id=$2`, [company, invoice.id]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        const across = await credit(invoice, [[goods, '5']]);
        await moveTo((0, node_crypto_1.randomUUID)());
        await refusedAs(across, /not an issued invoice of this company/u, "another company's invoice was credited");
        await moveTo(f.company);
        // ---- two people credit the last CAD 15 at the same moment
        const race = await Promise.all([0, 1].map(async () => {
            const id = await credit(invoice, [[goods, '15']]);
            const { review: shown, grant } = await review(id);
            return { id, input: shown.input, grant };
        }));
        const outcomes = await Promise.allSettled(race.map(async ({ input, grant }) => b.invoke({
            ...(await b.request(staff_held_money_js_1.CREDIT + '_lines_archive', {
                recordId: (0, node_crypto_1.randomUUID)(),
                expectedRevision: 1,
            })),
            operationId: ns + 'operation.' + staff_held_money_js_1.CREDIT + '_action_issue',
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: grant,
        })));
        strict_1.default.deepEqual(outcomes.map((one) => one.status).sort(), ['fulfilled', 'rejected'], 'the last part of a line was credited twice');
        const loser = outcomes.find((one) => one.status === 'rejected');
        strict_1.default.match(String(loser.reason), /Only CAD 0(?:\.00)? of an invoice line is left/u);
        strict_1.default.deepEqual(await b.net(), { receivable: 11500, revenue: -11500 });
        const winner = race[outcomes.findIndex((o) => o.status === 'fulfilled')];
        strict_1.default.equal((await b.header(staff_held_money_js_1.CREDIT, winner.id)).balance, '15');
        // ---- a credited invoice is not voided: the credit goes first
        const [used] = await b.applied(staff_held_money_js_1.CREDIT_LINE);
        await b.invoke(await b.request(staff_held_money_js_1.CREDIT_LINE + '_archive', {
            recordId: first,
            expectedRevision: (await b.header(staff_held_money_js_1.CREDIT, first)).revision,
            arguments: { applicationIds: [used.id] },
        }));
        const open = await b.header(staff_held_money_js_1.BILL, invoice.id);
        strict_1.default.equal(open.balance, '100');
        await strict_1.default.rejects(async () => b.invoke(await b.request(staff_held_money_js_1.BILL + '_action_void', {
            recordId: invoice.id,
            expectedRevision: open.revision,
            arguments: {},
        })), /Void the credit note first/u, 'a credited invoice was voided');
    }, { drafts: true, initial: (0, staff_credit_lines_js_1.billInitial)() });
});
