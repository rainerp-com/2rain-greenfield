"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-542 (estimate 250 s)
/**
 * SECTIONS-ONE-BILL-1, round 2, on PostgreSQL: the one margin of a job takes
 * off what credit notes took back of its invoices, and counts an invoice once
 * whose lines are posted to the job; an order is billed in part; and a sum
 * stands for each currency. The workshop of PROOF-2 with a second kind of
 * invoice, whose lines name the job they are for.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const sections_tables_js_1 = require("../helpers/sections-tables.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const JOB_INVOICE = 'custom_job_invoices';
const MORE = [
    {
        name: 'An outside bill names the order line, and how much of it it bills',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${proof2_make_build_js_1.OUTSIDE}_lines`), 'Order line', (0, proof_names_js_1.entity)(`${proof2_make_build_js_1.ORDER}_lines`), false),
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(`${proof2_make_build_js_1.OUTSIDE}_lines`),
                field: { label: 'Quantity', type: 'decimal', scale: 2 },
            },
        ]),
    },
    three_in_one_setup_js_1.STEPS.find(({ name }) => name === 'Credit notes'),
    {
        name: 'Invoices whose lines are posted to their job',
        draft: () => {
            const patches = [
                ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(JOB_INVOICE), 'Job invoices', (0, proof_names_js_1.entity)('party'), 'JI'),
            ];
            const posting = patches.pop();
            return (0, three_in_one_setup_js_1.set)([
                ...patches,
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${JOB_INVOICE}_lines`), 'Job', (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB), false),
                { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${JOB_INVOICE}_lines_job`) },
            ]);
        },
    },
    {
        name: 'A price is billed onto them',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB) &&
                one.document === (0, proof_names_js_1.entity)(JOB_INVOICE) &&
                one.amount === (0, proof_names_js_1.field)(`${proof2_make_build_js_1.PRICE}_agreed`) &&
                !one.share?.deposit);
            strict_1.default.equal(offers.length, 1, 'one way to bill a price on them');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill on the job').member;
        },
    },
];
(0, node_test_1.default)('credits, and orders billed in part, on the page of a job', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('sections-job-credits', [...proof2_make_build_js_1.BUILD_STEPS, ...MORE], async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const table = await (0, sections_tables_js_1.recordTables)(w.pool);
    const page = (job) => w.page(proof2_make_build_js_1.JOB, job);
    const outside = async (more, links) => {
        const bill = await w.create(proof2_make_build_js_1.OUTSIDE, { name: 'Coating', currency: 'CAD', document_date: (0, proof2_make_world_js_1.day)() }, { supplier: w.supplier });
        await w.create(`${proof2_make_build_js_1.OUTSIDE}_lines`, { line_number: '1', item: 'Coating', ...more }, { parent: bill, ...links });
        await w.posted(`${proof2_make_build_js_1.OUTSIDE}_action_issue`, bill);
    };
    await t.test('4 of 10 billed leaves 61.20; dollars stand beside, and an order not sent yet has no amount', async () => {
        const resin = await w.item('RESIN', {
            inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
        });
        const job = await w.job('Parts of it', [[resin, '30']], {}, {}, false);
        const order = await w.buy([[resin, '10', '10.2']], {
            forLine: job.lines[0],
        });
        await outside({ amount: '40.8', quantity: '4' }, { order_line: order.lines[0] });
        const reads = async (cells, sum) => {
            const shown = await page(job.id);
            strict_1.default.match(shown, cells);
            strict_1.default.match(shown, sum);
        };
        await reads(/0 EA CAD 61\.20/u, /deliver or bill CAD 61\.20 for this record/u);
        const dollars = await w.create(proof2_make_build_js_1.ORDER, { name: 'In dollars', currency: 'USD' }, { supplier: w.supplier, location: w.main });
        await w.create(`${proof2_make_build_js_1.ORDER}_lines`, {
            line_number: '1',
            description: 'Resin',
            ordered: '2',
            unit: 'EA',
            unit_price: '15',
            amount: '30',
        }, { parent: dollars, product: resin, for_jobs: job.lines[0] });
        await reads(/\(draft, not sent yet\) — 0 EA —/u, /deliver or bill CAD 61\.20 for this record/u);
        await w.move(proof2_make_build_js_1.ORDER, dollars, 'open');
        await reads(/0 EA USD 30\.00/u, /deliver or bill CAD 61\.20 and USD 30\.00 for this record/u);
    });
    for (const [what, press, invoice, credit] of [
        [
            'not posted to the job',
            `${proof2_make_build_js_1.JOB}_customer_invoices_generate`,
            proof2_make_build_js_1.TYPES.invoice,
            proof2_make_build_js_1.TYPES.credit,
        ],
        // No form of Customize makes a credit of lines that name a job: the
        // arithmetic of that is in record-invoiced-words.test.ts.
        [
            'posted to the job',
            `${proof2_make_build_js_1.JOB}_job_invoices_generate`,
            JOB_INVOICE,
            null,
        ],
    ])
        await t.test(credit
            ? `a credit of 100.00 on 600.00 ${what}: 287.50, void 387.50, in full -212.50`
            : `600.00 ${what} is billed once: 387.50`, async () => {
            const brace = await w.item('BRACE');
            await (await w.buy([[brace, '10', '7.25']])).receive();
            const job = await w.job(`Credit ${what}`, [[brace, '4']]);
            await w.take(job.id);
            await w.payRate(job.id, '38', (0, proof2_make_world_js_1.day)(40));
            await w.clocked(proof2_make_build_js_1.JOB, job.id, 135);
            await outside({ amount: '98' }, { job: job.id });
            const price = await w.create(proof2_make_build_js_1.PRICE, { line_number: '1', section: 'All', agreed: '600' }, { parent: job.id });
            const { documentId } = (await w.press(press, {
                ...(await w.onRecord(proof2_make_build_js_1.JOB, job.id)),
                shares: [{ lineId: price, upTo: '100' }],
            })).capabilityResult;
            if (invoice === JOB_INVOICE) {
                // No button writes the job onto the line it drafts today, and a line a
                // person changes is drafted again: the link is put there as one would.
                const lines = table(`${JOB_INVOICE}_lines`);
                await w.pool.query(`UPDATE ${lines.name} SET ${lines.link('job')}=$1 WHERE ${lines.link('parent')}=$2`, [job.id, documentId]);
            }
            await w.edit(invoice, documentId, { document_date: (0, proof2_make_world_js_1.day)() });
            await w.posted(`${invoice}_action_issue`, documentId);
            const [line] = await w.linesOf(invoice, documentId);
            const credited = async (amount) => {
                strict_1.default.ok(credit);
                const id = await w.create(credit, { name: 'Credit', currency: 'CAD', document_date: (0, proof2_make_world_js_1.day)() }, { customer: w.customer, invoice: documentId });
                await w.create(`${credit}_lines`, { line_number: '1', item: 'Less', amount }, { parent: id, invoice_line: line });
                return id;
            };
            const reads = async (figures) => strict_1.default.match(await page(job.id), new RegExp(`All cost Margin CAD ${figures.replaceAll('.', '\\.')} `, 'u'), 'a credit is not taken off once');
            const whole = '600.00 127.00 85.50 212.50 387.50';
            if (invoice === JOB_INVOICE)
                strict_1.default.match(await page(job.id), /Posted to this record .*CAD 600\.00 29\.00/u, 'the invoice is not posted to the job');
            await reads(whole);
            if (!credit)
                return;
            const part = await credited('100');
            await reads(whole);
            await w.posted(`${credit}_action_issue`, part);
            await reads('500.00 127.00 85.50 212.50 287.50');
            strict_1.default.equal(await w.tried(`${credit}_action_void`, await w.onRecord(credit, part, {})), 'succeeded');
            await reads(whole);
            const all = await credited('600');
            await w.posted(`${credit}_action_issue`, all);
            await reads('0.00 127.00 85.50 212.50 -212.50');
            // CREDIT-FREES-1: credited whole and billed again counts once.
            strict_1.default.equal(await w.tried(`${credit}_action_void`, await w.onRecord(credit, all, {})), 'succeeded');
            await (0, credit_frees_world_js_1.answering)(w.app.runtime, credit).issued(await credited('600'), 'bill');
            const again = (await w.press(press, {
                ...(await w.onRecord(proof2_make_build_js_1.JOB, job.id)),
                shares: [{ lineId: price, upTo: '100' }],
            })).capabilityResult;
            await w.edit(invoice, again.documentId, { document_date: (0, proof2_make_world_js_1.day)() });
            await w.posted(`${invoice}_action_issue`, again.documentId);
            await reads(whole);
        });
}));
