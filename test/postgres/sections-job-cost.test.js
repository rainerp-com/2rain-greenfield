"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-439 (estimate 300 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL: a job's page says what suppliers still
 * have to deliver or bill for it, as an amount, and one margin: billed less all
 * cost. The workshop of PROOF-2, set up with the changes of Customize; every
 * record and press goes through the operation its page sends, and every figure
 * is read from the page or from the reader behind it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** A bill for outside work that names the line of the order it is for. */
const NAMES_THE_ORDER = {
    name: 'An outside bill names the order line',
    draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${proof2_make_build_js_1.OUTSIDE}_lines`), 'Order line', (0, proof_names_js_1.entity)(`${proof2_make_build_js_1.ORDER}_lines`), false),
};
(0, node_test_1.default)('what is on order for a job, and its one margin', {
    timeout: 1_200_000,
}, (t) => (0, proof2_make_open_js_1.withMakeWorld)('sections-job-cost', [...proof2_make_build_js_1.BUILD_STEPS, NAMES_THE_ORDER], async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const page = (job) => w.page(proof2_make_build_js_1.JOB, job);
    /** The last column of "Ordered for this record", line by line. */
    const open = async (job) => {
        const html = await (await fetch(w.urlOf(proof2_make_build_js_1.JOB, job), MANAGER)).text();
        return [
            ...html.matchAll(/data-column-label="Still to deliver or bill">([^<]*)</gu),
        ].map(([, cell]) => cell);
    };
    const billOf = async (line, amount, job) => {
        const bill = await w.create(proof2_make_build_js_1.OUTSIDE, { name: 'Coating', currency: 'CAD', document_date: (0, proof2_make_world_js_1.day)() }, { supplier: w.supplier });
        await w.create(`${proof2_make_build_js_1.OUTSIDE}_lines`, {
            line_number: '1',
            item: 'Coating',
            amount,
        }, {
            parent: bill,
            ...(line && { order_line: line }),
            ...(job && { job }),
        });
        return bill;
    };
    await t.test('102.00 on order; a draft bill leaves it, the issued one takes it off, and its void brings it back', async () => {
        const coating = await w.item('COATING', {
            inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
        });
        const job = await w.job('Coated', [[coating, '1']], {}, {}, false);
        const order = await w.buy([[coating, '1', '102']], {
            forLine: job.lines[0],
        });
        strict_1.default.deepEqual(await open(job.id), ['CAD 102.00']);
        strict_1.default.match(await page(job.id), /Received Still to deliver or bill .*1 EA — 0 EA CAD 102\.00/u);
        const bill = await billOf(order.lines[0], '102');
        strict_1.default.deepEqual(await open(job.id), ['CAD 102.00']);
        await w.posted(`${proof2_make_build_js_1.OUTSIDE}_action_issue`, bill);
        strict_1.default.deepEqual(await open(job.id), ['CAD 0.00']);
        strict_1.default.doesNotMatch(await page(job.id), /Suppliers still have to deliver or bill/u);
        strict_1.default.equal(await w.tried(`${proof2_make_build_js_1.OUTSIDE}_action_void`, await w.onRecord(proof2_make_build_js_1.OUTSIDE, bill, {})), 'succeeded');
        strict_1.default.deepEqual(await open(job.id), ['CAD 102.00']);
        // Received and not billed: it is still to be billed.
        await order.receive();
        strict_1.default.deepEqual(await open(job.id), ['CAD 102.00']);
    });
    await t.test('who may not read the orders, or a kind of supplier bill, is told no amount', async () => {
        const wax = await w.item('WAX', {
            inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
        });
        const job = await w.job('Waxed', [[wax, '1']], {}, {}, false);
        await w.buy([[wax, '1', '61.5']], { forLine: job.lines[0] });
        const without = async (type, run) => {
            const id = `${proof_names_js_1.N}permission.${type}_read`;
            const taken = await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [id]);
            strict_1.default.ok(taken.rowCount, `nobody held ${id}`);
            try {
                await run();
            }
            finally {
                await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [id]);
            }
        };
        strict_1.default.deepEqual(await open(job.id), ['CAD 61.50']);
        await without(proof2_make_build_js_1.OUTSIDE, async () => {
            strict_1.default.deepEqual(await open(job.id), ['Not shown to you'], 'an amount is told to somebody who may not read the bills');
            const shown = await page(job.id);
            strict_1.default.match(shown, /1 EA — 0 EA Not shown to you/u);
            strict_1.default.doesNotMatch(shown, /61\.50|Suppliers still have/u);
        });
        await without(proof2_make_build_js_1.ORDER, async () => {
            strict_1.default.doesNotMatch(await page(job.id), /61\.50/u);
        });
        strict_1.default.deepEqual(await open(job.id), ['CAD 61.50']);
    });
    await t.test('two orders for one job: one sum; what is ordered for another job is not in it', async () => {
        const valve = await w.item('VALVE');
        const job = await w.job('Valves', [[valve, '5']], {}, {}, false);
        const other = await w.job('Other', [[valve, '1']], {}, {}, false);
        await w.buy([[valve, '3', '1000.25']], { forLine: job.lines[0] });
        await w.buy([[valve, '2', '10']], { forLine: job.lines[0] });
        await w.buy([[valve, '1', '7']], { forLine: other.lines[0] });
        strict_1.default.deepEqual((await open(job.id)).sort(), [
            'CAD 20.00',
            'CAD 3,000.75',
        ]);
        strict_1.default.match(await page(job.id), /Suppliers still have to deliver or bill CAD 3,020\.75 for this record/u);
    });
    await t.test('600.00 billed less 29.00 of parts, 98.00 outside and 85.50 of labour is 387.50, in one figure', async () => {
        const clamp = await w.item('CLAMP');
        await (await w.buy([[clamp, '10', '7.25']])).receive();
        const job = await w.job('Section', [[clamp, '4']]);
        await w.take(job.id);
        await w.clocked(proof2_make_build_js_1.JOB, job.id, 135);
        const outside = await billOf(undefined, '98', job.id);
        await w.posted(`${proof2_make_build_js_1.OUTSIDE}_action_issue`, outside);
        const price = await w.create(proof2_make_build_js_1.PRICE, { line_number: '1', section: 'All', agreed: '600' }, { parent: job.id });
        // An hour without a rate is named, and there is no margin.
        strict_1.default.match(await page(job.id), /The margin is not shown, because 1 time entry has no pay rate on its work day\./u);
        await w.payRate(job.id, '38', (0, proof2_make_world_js_1.day)(40));
        const bill = (await w.press(`${proof2_make_build_js_1.JOB}_customer_invoices_generate`, {
            ...(await w.onRecord(proof2_make_build_js_1.JOB, job.id)),
            shares: [{ lineId: price, upTo: '100' }],
        })).capabilityResult;
        const margin = (figures) => new RegExp(`All cost Margin CAD ${figures.replaceAll('.', '\\.')} `, 'u');
        // A draft is not billed yet.
        strict_1.default.match(await page(job.id), margin('0.00 127.00 85.50 212.50 -212.50'));
        await w.edit(proof2_make_build_js_1.TYPES.invoice, bill.documentId, {
            document_date: (0, proof2_make_world_js_1.day)(),
        });
        await w.posted(`${proof2_make_build_js_1.TYPES.invoice}_action_issue`, bill.documentId);
        const shown = await page(job.id);
        strict_1.default.match(shown, margin('600.00 127.00 85.50 212.50 387.50'));
        strict_1.default.doesNotMatch(shown, /473\.00|-127\.00|Margin after labour|Invoiced less cost/u, 'a second margin stands on the page');
    });
}));
