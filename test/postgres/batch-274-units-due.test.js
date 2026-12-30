"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-569 (estimate 240 s)
/**
 * BATCH-274: an order with two units (SEVERAL-UNITS-1) beside the days to pay
 * (CUSTOMER-TERMS-1) and beside income booked over months. By hand: 90.00 a
 * day, 3 and 5 days, 270.00 + 450.00 = 720.00 on one draft; 45 days from
 * 3 June are 18 July, 14 days are 17 June.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_terms_world_js_1 = require("../helpers/customer-terms-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The same steps without stock, whose days lie in the past here; the lines of
 * the new invoice may run over months. */
const STEPS = several_units_js_1.OPEN_STEPS.filter(({ name }) => !/move the pump in stock/u.test(name)).map((step) => ({
    ...step,
    draft: (...args) => {
        const patch = step.draft(...args);
        return {
            ...patch,
            ...(Array.isArray(patch.patches) && {
                patches: patch.patches.map((one) => one.kind === 'declareOpenItemPosting' &&
                    one.entity === (0, proof_names_js_1.entity)(several_units_js_1.INVOICE)
                    ? { ...one, recognizeOverTime: 'periods' }
                    : one),
            }),
        };
    },
}));
const terms = {
    name: 'When it is due: the unit, then its order, the customer, 30 days',
    draft: () => ({
        kind: 'declareDueTerms',
        entity: (0, proof_names_js_1.entity)(several_units_js_1.INVOICE),
        companyDays: '30',
        orders: [`${(0, proof_names_js_1.entity)(several_units_js_1.UNIT)} new`, `${(0, proof_names_js_1.relation)(`${several_units_js_1.UNIT}_parent`)} new`],
    }),
};
(0, node_test_1.default)('two units of one order: one due date, and income over months beside them', {
    timeout: 1_200_000,
}, (t) => (0, proof_world_js_1.withProofWorld)('batch-274-units-due', STEPS, async (w) => {
    const s = await (0, several_units_js_1.openOrders)(w);
    const { runtime } = w.app;
    /** What the page of a confirmed press says, and its yes. */
    const confirmed = async (operationId, record, whole = false) => runtime.entry.run(MANAGER, async (view) => {
        const { review, grant } = await runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, agent_world_js_1.COMPANY, undefined, undefined, ...(whole ? [true] : []));
        const done = await runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: grant,
        }, runtime.operationMediation.issueInvocation(view, 'UI'));
        strict_1.default.equal(done.outcome, 'succeeded');
        return review.summary;
    });
    const ISSUE = `${proof_world_js_1.N}operation.${several_units_js_1.INVOICE}_action_issue`;
    const issue = (invoice) => confirmed(ISSUE, invoice);
    const due = async (invoice) => (await w.world.read(several_units_js_1.INVOICE, invoice)).values[(0, proof_names_js_1.field)(`${several_units_js_1.INVOICE}_due_date`)];
    await w.clock('2026-04-01T09:00');
    const priced = await s.order(s.alder, 'Prices');
    await s.prices((await priced.unit('2026-04-02T09:00', '2026-04-03T09:00')).line);
    await (0, hire_invoices_js_1.publishedEarlier)(w, '2026-03-01');
    await w.ship([terms]);
    /** Two units, 3 and 5 days, on one draft dated 3 June. */
    const drafted = async (start, own) => {
        await w.clock((0, proof_hire_price_js_1.later)(start, -1));
        const o = await s.ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)]);
        const [a, b] = o.units.map(({ line }) => line);
        await w.edit(several_units_js_1.ORDER, o.id, { days_to_pay: '45' });
        if (own)
            await w.edit(several_units_js_1.UNIT, b, { days_to_pay: own });
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        strict_1.default.equal(await s.generate(o.id), 'succeeded');
        const [invoice, ...more] = await s.invoicesOf(a, b);
        strict_1.default.equal(more.length, 0);
        strict_1.default.deepEqual([await s.cents(a), await s.cents(b)], [['27000'], ['45000']]);
        await w.clock('2026-06-03T12:00');
        await w.edit(several_units_js_1.INVOICE, invoice, { document_date: '2026-06-03' });
        return { o, a, b, invoice: invoice };
    };
    await t.test('an order of 45 days: one draft of 720.00, due 18 July; income over months stands beside its units', async () => {
        const { o, a, b, invoice } = await drafted('2026-05-08T09:00');
        const read = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, ISSUE, invoice, agent_world_js_1.COMPANY));
        strict_1.default.match(read.review.summary, /Total CAD 720\.00/u);
        strict_1.default.match(read.review.summary, /Due 2026-07-18: 45 days, as the /u);
        // A charge is billed as it was worked out: months typed on the line of
        // a unit are refused by its name, and Generate puts the line back.
        await w.edit(`${several_units_js_1.INVOICE}_lines`, (await w.charges(a, several_units_js_1.INVOICE))[0].line, { recognize_from: '2026-06-01', recognition_periods: '2' });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(issue(invoice)), /Unit 1.* was changed by hand after it was drafted \(.*and that is part of what it bills\. Use .* again to put back what is billed\./u);
        strict_1.default.equal(await s.generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await s.invoicesOf(a, b), [invoice]);
        strict_1.default.deepEqual([await s.cents(a), await s.cents(b)], [['27000'], ['45000']]);
        // 90.00 typed by hand, over June and July: 61 days.
        await w.create(`${several_units_js_1.INVOICE}_lines`, {
            line_number: '99',
            item: 'Care plan',
            amount: '90',
            recognize_from: '2026-06-01',
            recognition_periods: '2',
        }, { parent: invoice });
        // Each unit is earned by the end of its own days: the second on 13 May.
        await w.edit(several_units_js_1.INVOICE, invoice, { document_date: '2026-05-12' });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(issue(invoice)), /unearnedSuppliedLine/u);
        await w.edit(several_units_js_1.INVOICE, invoice, { document_date: '2026-06-03' });
        const said = await issue(invoice);
        strict_1.default.match(said, /Total CAD 810\.00/u);
        strict_1.default.match(said, /Due 2026-07-18: 45 days, as the /u);
        strict_1.default.equal(await due(invoice), '2026-07-18');
        const booked = async () => Object.fromEntries((await w.pool.query(`SELECT to_char(x.accounting_date,'YYYY-MM') AS month,
                        sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS cents
                   FROM platform.ledger_lines l
                   JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
                      =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                  WHERE l.company_id=$1 AND a.kind_role_id='northstar.ledger:role.revenue'
                  GROUP BY 1 ORDER BY 1`, [agent_world_js_1.COMPANY])).rows.map(({ month, cents }) => [month, Number(cents)]));
        strict_1.default.deepEqual(await booked(), { '2026-06': 72_000 });
        await w.clock('2026-08-01T09:00');
        for (let month = 0; month < 2; month += 1)
            await confirmed(`${proof_world_js_1.N}operation.bookkeeping_recognition_run`, agent_world_js_1.COMPANY, true);
        // 720.00 and 44.26 in June, 45.74 in July.
        strict_1.default.deepEqual(await booked(), {
            '2026-06': 76_426,
            '2026-07': 4_574,
        });
    });
    await t.test('one unit with 14 days of its own: not issued, one date typed on the draft is the way out', async () => {
        const { invoice } = await drafted('2026-05-20T09:00', '14');
        const said = await (0, customer_terms_world_js_1.refusal)(issue(invoice));
        strict_1.default.match(said, /different days to pay: due 2026-06-17 and 2026-07-18\. Type the one due date on this draft\. Nothing was issued\./u);
        await w.edit(several_units_js_1.INVOICE, invoice, { due_date: '2026-07-01' });
        const typed = await issue(invoice);
        strict_1.default.match(typed, /Total CAD 720\.00/u);
        strict_1.default.match(typed, /Due 2026-07-01, as typed/u);
        strict_1.default.equal(await due(invoice), '2026-07-01');
    });
}));
