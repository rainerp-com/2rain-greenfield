"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-671 (estimate 200 s)
/**
 * BATCH-285 on PostgreSQL: one order on which every way to a bill meets. Work
 * agreed at 324.00, a line of it that the supplier charged 15.00 more for than
 * was expected (18.00 to the customer), 700.00 for its ground by the day but
 * for the days it was struck off, and an extra of 350.00 agreed beside it.
 * Every amount stands on one issued bill, once; its tent goes out only when it
 * is paid; and the books are in balance.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const going_out_world_js_1 = require("../helpers/going-out-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
const one_order_design_js_1 = require("../helpers/one-order-design.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const DAY = 86_400_000;
/** The wall clock of the company at an instant. */
const wall = (at) => new Date(at)
    .toLocaleString('sv-SE', { timeZone: proof_names_js_1.ZONE })
    .slice(0, 16)
    .replace(' ', 'T');
async function office(w) {
    const today = wall(Date.now()).slice(0, 10);
    const outfitter = await w.create('party', {
        number: 'S-1',
        name: 'Outfitter',
    });
    /** A job on its ground from `began` until `ends`, instants. */
    const job = async (name, began, ends) => {
        const at = (instant) => ({
            schemaVersion: 'northstar.date-time-value/v1',
            civil: wall(instant),
            zone: proof_names_js_1.ZONE,
        });
        return w.create(money_asks_design_js_1.JOB, { name, currency: 'CAD', starts_at: at(began), ends_at: at(ends) }, { customer: w.customer });
    };
    let lines = 0;
    const work = (on, what, values, links = {}) => w.create(one_order_design_js_1.WORK, { line_number: String((lines += 1)), work: what, ...values }, { parent: on, ...links });
    /** Ten ropes asked for at 120.00 in all, for this job. */
    const wish = async (on) => {
        const request = await w.create(one_order_design_js_1.REQUEST, { name: 'Ask', currency: 'CAD' });
        return w.create(one_order_design_js_1.WISH, {
            line_number: '1',
            wish: 'Ropes',
            count: '10',
            measure: 'pcs',
            worth: '120',
            agreed: '120',
        }, { parent: request, for_the_job: on });
    };
    /** The outfitter's bill for it, a draft. */
    const note = async (on, asked, amount) => {
        const id = await w.create(one_order_design_js_1.NOTE, { name: 'Note', currency: 'CAD', document_date: today }, { supplier: outfitter });
        await w.create(`${one_order_design_js_1.NOTE}_lines`, { line_number: '1', item: 'Ropes', amount, count: '10', measure: 'pcs' }, { parent: id, job: on, wish: asked });
        return id;
    };
    const issueNote = async (id) => w.confirm(`${one_order_design_js_1.NOTE}_action_issue`, await w.review(`${one_order_design_js_1.NOTE}_action_issue`, id));
    /** Asked for, and let through by one who holds the role, with a reason. */
    const letThrough = async (id) => {
        const input = await w.onRecord(one_order_design_js_1.NOTE, id);
        await w.runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => w.runtime.recordApprovals.submit(view, `${proof_names_js_1.N}operation.${one_order_design_js_1.NOTE}_action_issue`, input, agent_world_js_1.COMPANY));
        await asChecker(w, async (run) => {
            const [asked] = (await run((view) => w.runtime.recordApprovals.worklist(view))).filter((one) => one.recordId === id && one.status === 'PENDING');
            strict_1.default.ok(asked, 'nothing waits for the checker');
            await run((view) => w.runtime.recordApprovals.decide(view, asked.approvalId, 'APPROVED', 'Agreed by phone'));
        });
    };
    /** So much paid to the outfitter before its note, for this job. */
    const paidAhead = async (on, amount) => {
        const paper = async (type, more) => w.create(type, { name: 'Ahead', currency: 'CAD', document_date: today, amount }, { supplier: outfitter, ...more });
        const payment = await paper(one_order_design_js_1.PAID_OUT, {});
        const { rows } = await w.pool.query(`SELECT account_id::text AS id FROM platform.ledger_accounts
        WHERE kind_role_id='northstar.ledger:role.cash' ORDER BY account_code LIMIT 1`);
        await w.confirm(`${one_order_design_js_1.PAID_OUT}_action_issue`, await w.runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, `${proof_names_js_1.N}operation.${one_order_design_js_1.PAID_OUT}_action_issue`, payment, agent_world_js_1.COMPANY, undefined, rows[0].id)));
        const id = await paper(one_order_design_js_1.AHEAD, { held_for: on });
        await w.confirm(`${one_order_design_js_1.AHEAD}_action_issue`, await w.review(`${one_order_design_js_1.AHEAD}_action_issue`, id, {
            source: payment,
            applicationId: (0, node_crypto_1.randomUUID)(),
        }));
    };
    /** 100.00 a day from the start of the year, on the page of a job. */
    const priced = async (on) => {
        const url = w.urlOf(money_asks_design_js_1.JOB, on);
        url.searchParams.set('prices', '1');
        const shown = await w.visit(url, {
            ...(0, rate_hires_js_1.controls)((await w.visit(url)).html, 'name="priceAmount0"'),
            priceAmount0: '100',
            priceFrom: '2026-01-01',
        });
        const done = await w.visit(url, (0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, done.text.slice(-900));
        await (0, hire_invoices_js_1.publishedEarlier)(w);
    };
    /** Its last change by that action, as if it had been made at that moment. */
    const madeAt = async (on, action, instant) => {
        const client = await w.pool.connect();
        const table = 'platform.trust_business_change_documents';
        const rule = 'trust_business_change_documents_reject_update';
        try {
            await client.query('SET session_replication_role = replica');
            await client.query(`ALTER TABLE ${table} DISABLE RULE ${rule}`);
            const { rowCount } = await client.query(`UPDATE ${table} SET recorded_at=$3 WHERE record_id=$1 AND action_id LIKE '%' || $2`, [on, action, new Date(instant).toISOString()]);
            strict_1.default.equal(rowCount, 1, action);
            await client.query(`ALTER TABLE ${table} ENABLE RULE ${rule}`);
            await client.query('RESET session_replication_role');
        }
        finally {
            client.release();
        }
    };
    const moved = async (on, action, instant) => {
        strict_1.default.equal(await w.move(money_asks_design_js_1.JOB, action, on), 'done');
        await madeAt(on, action, instant);
    };
    /** "Generate charges" on the job's page, seen and done: what it showed. */
    const charge = async (on) => {
        const read = await w.task(money_asks_design_js_1.JOB, on, 'billing_generate');
        if (read.offered)
            await read.yes();
        return read.review.text;
    };
    /** Every line of every bill that is not void: what it says and its amount. */
    const billed = async () => {
        const found = [];
        for (const { recordId, values } of await w.world.list(`northstar.app:query.${money_asks_design_js_1.BILL}_list`)) {
            const state = String(Object.values(values).find((value) => typeof value === 'string' && value.includes(':state.')))
                .split('_')
                .at(-1);
            for (const line of await w.linesOf(recordId))
                found.push({
                    state,
                    amount: Number(line.values[(0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_lines_amount`)]).toFixed(2),
                    item: String(line.values[(0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_lines_item`)]),
                });
        }
        return found;
    };
    /** The one draft there is, issued. */
    const issueDraft = async () => {
        const drafts = [];
        for (const { recordId, values } of await w.world.list(`northstar.app:query.${money_asks_design_js_1.BILL}_list`))
            if (JSON.stringify(values).includes('_draft"'))
                drafts.push(recordId);
        strict_1.default.equal(drafts.length, 1, 'one draft');
        await w.issue(drafts[0]);
        return drafts[0];
    };
    return {
        job,
        work,
        wish,
        note,
        issueNote,
        letThrough,
        paidAhead,
        priced,
        moved,
        charge,
        billed,
        issueDraft,
    };
}
/** What one person who holds the role "Checker" does, signed in. */
async function asChecker({ app, pool }, work) {
    const { tenantId, environmentId } = app.runtime.identity;
    const { host, port, user, database } = pool.options;
    const connection = { host, port, user, database };
    const own = new pg_1.default.Pool({
        ...connection,
        max: 3,
        user: 'north_star_runtime',
    });
    try {
        await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ account, give }) => {
            const principalId = await account('Cho Checker');
            await give(principalId, 'Checker');
            const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(own), new current_policy_js_1.PostgresCurrentPolicyGateway(own, []));
            await work((ask) => entry.run({}, ask));
        });
    }
    finally {
        await own.end();
    }
}
(0, node_test_1.default)('one order, and every way to a bill', { timeout: 900_000 }, (t) => (0, going_out_world_js_1.withGoingWorld)('one-order-every-bill', async (w) => {
    const x = await office(w);
    const now = Date.now();
    const began = now - 8.5 * DAY;
    const order = await x.job('Gala', began, began + 8.25 * DAY);
    await x.priced(order);
    const asked = await x.wish(order);
    await x.work(order, 'Ropes', { agreed: '144', guessed: '120' }, { asked_for_as: asked });
    await x.work(order, 'Stage', { agreed: '180' });
    const extra = await w.priced(money_asks_design_js_1.EXTRA, 'Fire bowl', [['Bowl', '350']], {
        job: order,
    });
    const bills = [];
    await t.test('the days it was struck off are not charged', async () => {
        // Five days have begun, two pass struck off, and two more to its end.
        await x.moved(order, 'strike_off', began + 4.25 * DAY);
        await x.moved(order, 'take_up_again', began + 6.25 * DAY);
        const shown = await x.charge(order);
        strict_1.default.match(shown, /700\.00/u);
        bills.push(await x.issueDraft());
        strict_1.default.deepEqual(await w.amounts(bills[0]), ['700.00']);
        strict_1.default.match(await x.charge(order), /Nothing new to charge/u);
    });
    await t.test('work, what it cost more, and the extra', async () => {
        await w.bill(money_asks_design_js_1.JOB, order);
        bills.push(await x.issueDraft());
        strict_1.default.deepEqual(await w.amounts(bills[1]), ['144.00', '180.00']);
        // 135.00 for what was expected at 120.00. It waits for a yes, and until
        // then the customer is charged nothing for it.
        const dearer = await x.note(order, asked, '135');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(x.issueNote(dearer)), /approv/iu, 'a note above what was agreed was issued without a yes');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.bill(money_asks_design_js_1.JOB, order)), /Nothing new to bill/u);
        await x.letThrough(dearer);
        await x.issueNote(dearer);
        await w.bill(money_asks_design_js_1.JOB, order);
        bills.push(await x.issueDraft());
        strict_1.default.deepEqual(await w.amounts(bills[2]), ['18.00']);
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.bill(money_asks_design_js_1.JOB, order)), /Nothing new to bill/u);
        await w.bill(money_asks_design_js_1.EXTRA, extra.id);
        bills.push(await x.issueDraft());
        strict_1.default.deepEqual(await w.amounts(bills[3]), ['350.00']);
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.bill(money_asks_design_js_1.EXTRA, extra.id)), /Nothing new to bill/u);
    });
    const tent = await w.booked(money_asks_design_js_1.JOB, order);
    const owes = (amount) => new RegExp(`Gala is not paid yet: CAD ${amount} is missing`, 'u');
    await t.test('what the outfitter is paid ahead pays nothing', async () => {
        await x.paidAhead(order, '500');
        // By a rule that ticks every kind on offer, and by one that ticks none.
        for (const action of ['make_ready', 'settle']) {
            const why = (await w.stops(money_asks_design_js_1.JOB, action, order)) ?? 'it may go';
            strict_1.default.match(why, owes('1,042\\.00'));
            strict_1.default.doesNotMatch(why, /Paid ahead|500\.00/u, 'money paid to a supplier is said to be held for the customer');
        }
    });
    await t.test('nothing goes out before all of it is paid', async () => {
        const ready = () => w.move(money_asks_design_js_1.JOB, 'make_ready', order);
        // The extra has a bill of its own, which is not the order's.
        strict_1.default.match(await ready(), owes('1,042\\.00'));
        strict_1.default.match(await tent.out(), owes('1,042\\.00'));
        await w.pay(bills[0], '700');
        strict_1.default.match(await ready(), owes('342\\.00'));
        await w.pay(bills[1], '324');
        strict_1.default.match(await ready(), owes('18\\.00'));
        strict_1.default.match(await tent.out(), owes('18\\.00'));
        strict_1.default.equal(await tent.state(), 'confirmed');
        const last = await w.pay(bills[2], '18');
        strict_1.default.equal(await ready(), 'done');
        await last.back();
        strict_1.default.match(await tent.out(), owes('18\\.00'));
        await last.again();
        strict_1.default.equal(await tent.out(), 'done');
        strict_1.default.equal(await tent.state(), 'inUse');
        // Half of the extra is enough for it, and none of the order's money.
        strict_1.default.match(await w.move(money_asks_design_js_1.EXTRA, 'go', extra.id), /CAD 175\.00 is missing/u);
        await w.pay(bills[3], '350');
        strict_1.default.equal(await w.move(money_asks_design_js_1.EXTRA, 'go', extra.id), 'done');
    });
    await t.test('one that is struck off for good', async () => {
        // Its work was asked for and charged by the supplier all the same: that
        // is billed to nobody, and only the four days before are charged.
        const gone = await x.job('Fair', began, began + 8.25 * DAY);
        const for_it = await x.wish(gone);
        await x.work(gone, 'Ropes', { agreed: '144', guessed: '120' }, { asked_for_as: for_it });
        await x.moved(gone, 'strike_off', began + 3.25 * DAY);
        // Not above 10 %: it asks nobody.
        await x.issueNote(await x.note(gone, for_it, '132'));
        strict_1.default.notEqual(await (0, money_asks_world_js_1.said)(w.bill(money_asks_design_js_1.JOB, gone)), 'done');
        strict_1.default.match(await x.charge(gone), /400\.00/u);
        strict_1.default.deepEqual(await w.amounts(await x.issueDraft()), ['400.00']);
        strict_1.default.match(await x.charge(gone), /Nothing new to charge/u);
    });
    await t.test('every amount once, and the books in balance', async () => {
        const lines = await x.billed();
        strict_1.default.deepEqual(lines.map(({ amount }) => Number(amount)).sort((a, b) => a - b), [18, 144, 180, 350, 400, 700]);
        const { rows } = await w.pool.query(`SELECT a.kind_role_id AS role,
                  sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            GROUP BY 1 ORDER BY 1`);
        const uneven = await w.pool.query(`SELECT entry_id FROM platform.ledger_lines GROUP BY 1
           HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END)<>0`);
        strict_1.default.equal(uneven.rows.length, 0, 'an entry that is not even');
        // Two notes, 135.00 and 132.00, are owed and 500.00 is paid ahead; all
        // but the 400.00 of Fair is paid.
        strict_1.default.deepEqual(rows.map(({ role, net }) => [role.split('.').at(-1), Number(net)]), [
            ['cash', -500_00],
            ['expense', 267_00],
            ['payable', -267_00],
            ['prepaid_expense', 500_00],
            ['receivable', 400_00],
            ['revenue', -1_792_00],
            ['undeposited_funds', 1_392_00],
        ]);
    });
}, one_order_design_js_1.ONE_ORDER_STEPS));
