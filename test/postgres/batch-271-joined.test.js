"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-272 (estimate 380 s)
/**
 * BATCH-271, joined tests on PostgreSQL. A journal entry is planned by one
 * function for every press (`ledger_entry_planned`): a payment to a supplier in
 * a run (BOOKS-MONTH-1) and goods a supplier delivers straight to the customer
 * (DROP-SHIP-1) both ask it, in one company.
 *
 * And a job's page has one margin (SECTIONS-ONE-BILL-1), which what is only
 * ordered (SMALL-GAPS-271) never enters; goods a supplier delivers straight to
 * the customer cost the job once, although their order names the job.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('a supplier is paid in a run after a delivery straight to the customer', { timeout: 900_000 }, async () => {
    const authored = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, part_for_record_books_js_1.withBills)((0, direct_delivery_designs_js_1.withDirect)()), (0, monthly_books_designs_js_1.supplierTypes)('RB')), (0, monthly_books_designs_js_1.ticksToPay)());
    await (0, postgres_js_1.withEphemeralPostgres)('batch-271-joined', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(authored, ordered_cost_designs_js_1.countsForJobs, 'batch-271-joined', connection, pool);
        try {
            const { ledger } = await (0, direct_delivery_world_js_1.directBooks)(w, pool);
            const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
            await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')`, w.scope);
            const orderedFor = async (job) => {
                const url = new URL('/', w.origin);
                url.searchParams.set('surface', `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.JOB}_detail`);
                url.searchParams.set('record', job);
                url.searchParams.set(`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.JOB}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const html = await (await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                })).text();
                const said = (0, record_part_pages_js_1.orderedText)(html);
                strict_1.default.ok(said, 'the page says nothing of what is ordered');
                return said;
            };
            const item = await w.item('CRATE');
            const deliver = async (name) => {
                const job = await d.job(name, [[item, '1', true]]);
                const order = await w.order(`${name} order`, [
                    { item, quantity: '1', for: job.lines[0], rate: '80' },
                ]);
                const arrival = await w.arrival(`${name} delivery`, order.recordId, [{ item, quantity: '1', origin: order.lines[0], cost: '80' }]);
                const done = await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, arrival));
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                strict_1.default.equal(await d.cost(job.recordId), '80.00');
                // Kept in stock and delivered: a cost of the job, never on order.
                const shown = await orderedFor(job.recordId);
                strict_1.default.match(shown, /1 ordered line of goods kept in stock is not counted here/u);
                strict_1.default.doesNotMatch(shown, /160\.00/u);
                return { order, arrival };
            };
            await deliver('Job 1');
            const delivered = await ledger();
            // Two suppliers: only a press with several entries is planned.
            const other = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('party_create', {
                recordId: other,
                relations: {},
                values: {
                    [`${part_for_record_designs_js_1.ns}field.party_number`]: 'SECOND-SUPPLIER',
                    [`${part_for_record_designs_js_1.ns}field.party_name`]: 'Second supplier',
                },
            });
            const local = monthly_books_designs_js_1.BILL_TYPE.split(':entity.')[1];
            const bills = [];
            for (const [supplier, amount] of [
                [w.supplier, '100'],
                [other, '25'],
            ]) {
                const { recordId } = await w.world.create(local, { name: 'Rent', currency: 'CAD', document_date: (0, part_for_record_designs_js_1.companyDay)() }, { supplier });
                await w.world.create(`${local}_lines`, { line_number: '1', item: 'Rent', amount }, { parent: recordId });
                await w.posted(`${part_for_record_designs_js_1.ns}operation.${local}_action_issue`, recordId);
                bills.push(recordId);
            }
            const owed = await ledger();
            strict_1.default.equal((Number(owed['2000'] ?? 0) - Number(delivered['2000'] ?? 0)).toFixed(2), '-125.00');
            const run = w.runtime.tickRun;
            const paid = await w.runtime.entry.run(w.manager, async (view) => {
                const [action] = (0, tick_actions_js_1.compiledTickActions)(view.engines);
                strict_1.default.ok(action?.on[0]?.entityId === monthly_books_designs_js_1.BILL_TYPE);
                const wanted = {
                    view,
                    company: agent_world_js_1.COMPANY,
                    action,
                    rows: bills.map((recordId) => ({
                        entityId: monthly_books_designs_js_1.BILL_TYPE,
                        recordId,
                        // Drafted and issued.
                        revision: 2,
                        answers: {},
                    })),
                    answers: { once: { date: (0, part_for_record_designs_js_1.companyDay)() } },
                    // It moves no record.
                    beforeMove: () => Promise.resolve([]),
                };
                const read = await run.review(wanted);
                strict_1.default.ok(read.status === 'ready', `the books refused two payments with one yes: ${read.status === 'refused' ? String(read.error) : read.status}`);
                strict_1.default.equal(read.results.length, 2);
                return run.press(wanted, (0, node_crypto_1.randomUUID)(), read.digest);
            });
            strict_1.default.equal(paid.status, 'done', 'the books refused the payment');
            const after = await ledger();
            strict_1.default.equal(after['1010'], '-125.00');
            strict_1.default.equal(after['2000'] ?? '0.00', delivered['2000'] ?? '0.00');
            // And the other way round: a delivery after the run, and its undo.
            const second = await deliver('Job 2');
            const back = await w.sendBack(second.arrival, [second.order.lines[0]], ['1']);
            await d.confirm(direct_delivery_world_js_1.SEND_BACK, await d.review(direct_delivery_world_js_1.SEND_BACK, back));
            strict_1.default.deepEqual(await ledger(), after);
            strict_1.default.deepEqual((await (0, direct_delivery_world_js_1.stockDifference)(w, pool)).map((row) => row.difference), ['0']);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('144.00 billed, 135.00 posted and 120.00 more ordered is one margin of 9.00', { timeout: 900_000 }, () => (0, proof2_make_open_js_1.withMakeWorld)('batch-271-margin', [
    ...proof2_make_build_js_1.BUILD_STEPS,
    {
        name: 'An outside bill names the order line',
        draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${proof2_make_build_js_1.OUTSIDE}_lines`), 'Order line', (0, proof_names_js_1.entity)(`${proof2_make_build_js_1.ORDER}_lines`), false),
    },
    {
        name: 'What is ordered for a job counts until its bill comes',
        draft: () => ({
            ...ordered_cost_designs_js_1.countsForJobs,
            entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB),
            link: (0, proof_names_js_1.relation)(`${proof2_make_build_js_1.ORDER}_lines_for_jobs`),
            amountField: (0, proof_names_js_1.field)(`${proof2_make_build_js_1.ORDER}_lines_amount`),
            stages: [`${proof_names_js_1.N}state.${proof2_make_build_js_1.ORDER}_open`],
        }),
    },
], async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const grinding = await w.item('GRINDING', {
        inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
    });
    const job = await w.job('Ground', [[grinding, '1']], {}, {}, false);
    const outside = await w.create(proof2_make_build_js_1.OUTSIDE, { name: 'Coating', currency: 'CAD', document_date: (0, proof2_make_world_js_1.day)() }, { supplier: w.supplier });
    await w.create(`${proof2_make_build_js_1.OUTSIDE}_lines`, { line_number: '1', item: 'Coating', amount: '135' }, { parent: outside, job: job.id });
    await w.posted(`${proof2_make_build_js_1.OUTSIDE}_action_issue`, outside);
    await w.buy([[grinding, '1', '120']], { forLine: job.lines[0] });
    const price = await w.create(proof2_make_build_js_1.PRICE, { line_number: '1', section: 'All', agreed: '144' }, { parent: job.id });
    const bill = (await w.press(`${proof2_make_build_js_1.JOB}_customer_invoices_generate`, {
        ...(await w.onRecord(proof2_make_build_js_1.JOB, job.id)),
        shares: [{ lineId: price, upTo: '100' }],
    })).capabilityResult;
    await w.edit(proof2_make_build_js_1.TYPES.invoice, bill.documentId, { document_date: (0, proof2_make_world_js_1.day)() });
    await w.posted(`${proof2_make_build_js_1.TYPES.invoice}_action_issue`, bill.documentId);
    const shown = await w.page(proof2_make_build_js_1.JOB, job.id);
    // Posted, ordered, together; then billed and its one margin.
    strict_1.default.match(shown, /Posted cost Ordered, not billed Posted and ordered together CAD 135\.00 120\.00 255\.00/u);
    strict_1.default.match(shown, /All cost Margin CAD 144\.00 135\.00 (?:0\.00 )?135\.00 9\.00/u);
    strict_1.default.doesNotMatch(shown, /Margin after labour|Invoiced less cost/u);
    strict_1.default.doesNotMatch(shown, /-111\.00|24\.00|-120\.00/u, 'what is only ordered was taken off a margin');
}));
