"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-625 (estimate 260 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a repair shop: the credit limit of 300.00 and
 * "everything taken is billed" ask the same question as the bill, so 150.00
 * agreed counts and not 314.00; a credited total is billed again as 150.00; the
 * undo leaves the line of somebody else; and a person without the right to one
 * of the buttons is refused, and nothing happens.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const bill_stage_words_js_1 = require("../../apps/web/src/bill-stage-words.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const let_go_js_1 = require("../helpers/let-go.js");
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const stage_bills_limits_js_1 = require("../helpers/stage-bills-limits.js");
const stage_bills_shop_js_1 = require("../helpers/stage-bills-shop.js");
const stage_bills_steps_js_1 = require("../helpers/stage-bills-steps.js");
(0, node_test_1.default)('the limit, the closing and the undo', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('stage-bills-limits', stage_bills_limits_js_1.LIMIT_STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    const credited = async (bill, amount) => {
        const [line] = await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, bill);
        const credit = await w.create(proof_jobs_js_1.CREDIT, { name: 'Credit', currency: 'CAD', document_date: (0, proof2_repair_shop_js_1.day)() }, { customer: w.customer, invoice: bill });
        await w.create(`${proof_jobs_js_1.CREDIT}_lines`, { line_number: '1', item: 'All of it', amount }, { parent: credit, invoice_line: line.recordId });
        const operationId = `${proof_names_js_1.N}operation.${proof_jobs_js_1.CREDIT}_action_issue`;
        const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const { runtime } = w.app;
        // The credit asks whether the work is billed again: yes.
        const reviewed = await runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, credit, w.company, undefined, undefined, true, undefined, 'bill'));
        const done = await runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded');
    };
    await t.test('150.00 agreed is within a limit of 300.00', async () => {
        const buyer = async () => w.create('party', {
            number: `C-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            name: 'Account A',
            contact_summary: 'Terms',
            default_currency: `${proof_names_js_1.N}option.party_default_currency_cad`,
            credit_limit: '300',
        });
        const opened = async (total, extra) => {
            const { id } = await w.job('Limited', [], {
                open: false,
                of: await buyer(),
            });
            await b.cost(id, 'Travel', '100');
            await b.cost(id, 'Welding', '214');
            await b.cost(id, 'Our own rag', '500', 'ours');
            if (total)
                await b.cost(id, 'All', total, 'agreed_total');
            if (extra)
                await b.cost(id, 'On top', extra, 'extra');
            return w.said(w.move(proof_jobs_js_1.JOB, id, 'open'));
        };
        strict_1.default.match(await opened(), /CAD 314\.00.*CAD 14\.00 is over/su);
        strict_1.default.equal(await opened('150'), 'done');
        strict_1.default.equal(await opened('150', '150'), 'done');
        strict_1.default.match(await opened('150', '150.01'), /CAD 0\.01 is over/u);
    });
    await t.test('filed once the agreed total is issued', async () => {
        const id = await b.pump('Filed');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        await b.complete(id);
        const file = () => w.said(w.move(proof_jobs_js_1.JOB, id, 'file'));
        // Only drafted: the 54.00 of filters is on no issued bill.
        strict_1.default.match(await file(), /54\.00|not billed|issued/u);
        await w.issue(proof_jobs_js_1.BILL, (await b.bills())[0].id);
        strict_1.default.equal(await file(), 'done');
        // Without a total, as before: each line for itself.
        const plain = await b.pump('Plain');
        await b.complete(plain);
        await w.issue(proof_jobs_js_1.BILL, (await b.bills())[0].id);
        strict_1.default.equal(await w.said(w.move(proof_jobs_js_1.JOB, plain, 'file')), 'done');
    });
    await t.test('credited whole and billed again: 150.00', async () => {
        const id = await b.pump('Credited');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        await credited(bill.id, '150');
        await b.reopen(id);
        const said = await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00'], ['150.00']], said);
    });
    await t.test('issued and void since: the undo goes back', async () => {
        const id = await b.pump('Void');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, bill.id), 'done');
        await b.undone(id);
        await b.complete(id);
        strict_1.default.deepEqual((await b.bills())
            .filter(({ state }) => state === 'draft')
            .map(({ lines }) => lines.map(({ amount }) => amount)), [['128.00', '54.00']]);
    });
    await t.test('a line of somebody else stays on the draft', async () => {
        const id = await b.pump('Beside');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.create(`${proof_jobs_js_1.BILL}_lines`, { line_number: '90', item: 'Typed by hand', amount: '7' }, { parent: bill.id });
        await b.undone(id);
        strict_1.default.deepEqual(await b.amounts(), [['7.00']]);
    });
    await t.test('drafted anew by a button since: said, and stays', async () => {
        const id = await b.pump('Anew');
        await b.cost(id, 'Travel', '32');
        await b.complete(id);
        const travel = (await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, (await b.bills())[0].id)).find(({ values }) => Object.values(values).some((one) => Number(one) === 32));
        // Removed from the draft by hand, and billed anew by its own button.
        await w.press(`${proof_jobs_js_1.BILL}_lines_archive`, await w.onRecord(`${proof_jobs_js_1.BILL}_lines`, travel.recordId));
        await w.button(id, stage_bills_shop_js_1.COSTS);
        const back = await b.review(proof_jobs_js_1.JOB, id, 'undo_complete');
        strict_1.default.match(JSON.stringify(back.review), /Something of this record stays on a draft bill/u);
        await b.undone(id);
        strict_1.default.deepEqual(await b.amounts(), [['32.00']]);
    });
    await t.test('an open job is asked again by its marks', async () => {
        const buyer = await w.create('party', {
            number: `C-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            name: 'Account B',
            contact_summary: 'Terms',
            default_currency: `${proof_names_js_1.N}option.party_default_currency_cad`,
            credit_limit: '300',
        });
        const { id } = await w.job('Asked again', [], { open: false, of: buyer });
        await b.cost(id, 'Travel', '100');
        const work = await b.cost(id, 'Welding', '214');
        const total = await b.cost(id, 'All', '150', 'agreed_total');
        await w.move(proof_jobs_js_1.JOB, id, 'open');
        // Without the total 314.00 is owed; as an extra 464.00; with an extra of
        // 214.00 beside it 364.00. Each is more than 300.00.
        strict_1.default.match(await w.said((async () => w.press(`${proof2_repair_stock_steps_js_1.COST}_archive`, await w.onRecord(proof2_repair_stock_steps_js_1.COST, total)))()), /CAD 14\.00 is over/u);
        strict_1.default.match(await w.said(w.edit(proof2_repair_stock_steps_js_1.COST, total, { kind: (0, stage_bills_steps_js_1.kind)('extra') })), /CAD 164\.00 is over/u);
        strict_1.default.match(await w.said(w.edit(proof2_repair_stock_steps_js_1.COST, work, { kind: (0, stage_bills_steps_js_1.kind)('extra') })), /CAD 64\.00 is over/u);
        // One more line that the total stands for is no more.
        await b.cost(id, 'More work', '500');
    });
    await t.test('a total written on an open job lowers what it owes', async () => {
        const buyer = await w.create('party', {
            number: `C-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            name: 'Account C',
            contact_summary: 'Terms',
            default_currency: `${proof_names_js_1.N}option.party_default_currency_cad`,
            credit_limit: '300',
        });
        const { id } = await w.job('Agreed later', [], { of: buyer });
        await b.cost(id, 'Welding', '214');
        // 150.00 is owed from now on, not 364.00.
        await b.cost(id, 'All', '150', 'agreed_total');
        await strict_1.default.rejects(b.cost(id, 'On top', '150.01', 'extra'));
        await b.cost(id, 'On top', '150', 'extra');
    });
    await t.test('0.00 agreed is filed; one not filled in is not', async () => {
        const id = await b.pump('Goodwill');
        await b.cost(id, 'Goodwill', '0', 'agreed_total');
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), []);
        strict_1.default.equal(await w.said(w.move(proof_jobs_js_1.JOB, id, 'file')), 'done');
        const open = await b.pump('Not filled in');
        await b.cost(open, 'All of the job', null, 'agreed_total');
        await b.complete(open);
        strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, open, 'file')), /MODULE_TRANSITION_GUARD_REFUSED/u);
    });
    await t.test('a taken part that waits is not forgotten', async () => {
        const inspection = await w.create(stage_bills_limits_js_1.INSPECTION, { name: 'Pressure test' });
        const kit = await w.item('Seal kit');
        await w.buy(kit, '5', '20');
        const rag = await w.item('Rag');
        await w.buy(rag, '5', '3');
        const { id, lines } = await w.job('Sealed', [
            { item: kit, needed: '1', price: '54', words: 'Seal kit' },
            { item: rag, needed: '1', price: '10', words: 'Rag' },
        ], { links: { inspection } });
        // A rag of our own is never billed, and does not hide the kit.
        await w.edit(proof_jobs_js_1.PART_LINE, lines[1], { billed: stage_bills_limits_js_1.OUR_OWN });
        await w.edit(proof_jobs_js_1.PART_LINE, lines[0], { billed: stage_bills_limits_js_1.AFTER_INSPECTION });
        await w.take(id);
        const { runtime } = w.app;
        const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const listed = async () => runtime.entry.run(manager, async (view) => {
            const read = await runtime.unbilledLines.ready(view, w.company, view.projections.surface.payload.documentGenerations.find(({ label }) => label === 'Bill what was taken'));
            strict_1.default.equal(read.status, 'read');
            return read.status === 'read'
                ? read.rows.find(({ recordId }) => recordId === id)
                : undefined;
        });
        const row = await listed();
        strict_1.default.equal(row?.amount, 'CAD 54.00');
        strict_1.default.match(String(row?.waits), /Seal kit waits: it is billed once the Inspections it waits for is “Done”/u);
        // Closed by an action that bills nothing: the page says what is to come.
        const closing = await runtime.entry.run(manager, (view) => (0, bill_stage_words_js_1.moveBillStopWarning)(view, runtime.unbilledLines, {
            entityId: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            operationId: `${proof_names_js_1.N}operation.${proof_jobs_js_1.JOB}_action_close_completed`,
            recordId: id,
            company: w.company,
        }));
        strict_1.default.match(String(closing), /Seal kit waits: .* Press “Bill what was taken” then\./u);
        await b.fresh();
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), []);
        await w.move(stage_bills_limits_js_1.INSPECTION, inspection, 'finish');
        await w.button(id, w.TAKEN);
        strict_1.default.deepEqual(await b.amounts(), [['54.00']]);
        strict_1.default.equal((await listed())?.waits, undefined);
    });
    await t.test('void and not billed again: the undo goes on', async () => {
        const id = await b.pump('Let go');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        await (0, let_go_js_1.letGo)(w.world, proof_jobs_js_1.BILL, bill.id);
        await b.undone(id);
        // What was let go is not billed by the next press either.
        await b.complete(id);
        strict_1.default.equal((await b.bills()).filter(({ state }) => state === 'draft').length, 0);
    });
    await t.test('a visit that billed its job: issued, it stays', async () => {
        await b.fresh();
        const { id } = await w.job('Visited', []);
        await b.cost(id, 'Delivery', '45');
        const visit = await w.create(stage_bills_limits_js_1.VISIT, { name: 'Visit' }, { job: id });
        await b.press(stage_bills_limits_js_1.VISIT, visit, 'finish_visit');
        strict_1.default.deepEqual(await b.amounts(), [['45.00']]);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        const back = await b.review(stage_bills_limits_js_1.VISIT, visit, 'undo_finish_visit');
        strict_1.default.equal(back.grant ?? null, null);
        strict_1.default.match(b.words(back), /was issued since, on JI-\d+\. Void that bill/u);
        strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, bill.id), 'done');
        await b.press(stage_bills_limits_js_1.VISIT, visit, 'undo_finish_visit');
        strict_1.default.equal(await w.state(stage_bills_limits_js_1.VISIT, visit), 'planned');
    });
    await t.test('who may not read bills is told no number', async () => {
        const id = await b.pump('Not told');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        const reading = `${proof_names_js_1.N}permission.${proof_jobs_js_1.BILL}_read`;
        const taken = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE revoked_at IS NULL AND permission_id=$1`, [reading]);
        strict_1.default.ok(taken.rowCount, reading);
        const back = b.words(await b.review(proof_jobs_js_1.JOB, id, 'undo_complete'));
        await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [reading]);
        strict_1.default.match(back, /Ask somebody who may read the invoices/u);
        strict_1.default.doesNotMatch(back, /JI-|issued since, on/u);
    });
    await t.test('the company beside it is billed as before', async () => {
        const other = await world.secondCompany('Southfield', 'SOUTH');
        const south = await (0, proof2_repair_shop_js_1.workshop)(world.over(other), w.ana);
        const theirs = (0, stage_bills_shop_js_1.billing)(south);
        // The same job in both: 160.00 of work; only the first agreed on 150.00.
        const work = async (shop, of) => {
            await shop.fresh();
            const { id } = await of.job('Both', [], {
                values: { typed_rate: '64' },
            });
            await of.clocked(id, 120);
            await shop.cost(id, 'Travel', '32');
            return id;
        };
        const here = await work(b, w);
        await b.cost(here, 'All of the job', '150', 'agreed_total');
        const there = await work(theirs, south);
        await b.complete(here);
        await theirs.complete(there);
        strict_1.default.deepEqual(await b.amounts(), [['150.00']]);
        strict_1.default.deepEqual(await theirs.amounts(), [['128.00', '32.00']]);
        const [bill] = await theirs.bills();
        strict_1.default.equal(await south.issue(proof_jobs_js_1.BILL, bill.id), '160.00');
    });
    await t.test('a missing right stops all of it', async () => {
        const id = await b.pump('No right');
        await b.cost(id, 'Travel', '32');
        const reviewed = await b.review(proof_jobs_js_1.JOB, id, 'complete');
        strict_1.default.ok(reviewed.grant, b.words(reviewed));
        const { rows } = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE revoked_at IS NULL AND permission_id LIKE '%' || $1 || '%' RETURNING permission_id AS id`, [w.TIME]);
        strict_1.default.ok(rows.length, 'the button has no right of its own');
        const done = await b
            .confirm(proof_jobs_js_1.JOB, 'complete', reviewed)
            .then(({ outcome }) => outcome, String);
        strict_1.default.notEqual(done, 'succeeded');
        strict_1.default.deepEqual(await b.amounts(), []);
        const again = await b.review(proof_jobs_js_1.JOB, id, 'complete');
        strict_1.default.equal(again.grant ?? null, null);
        strict_1.default.match(JSON.stringify(again.review.actionLines?.find(({ outcome }) => outcome !== 'run')), /time_generate.*permission/su);
    });
}));
(0, node_test_1.default)('a difference has the tax code of its line', { timeout: 600_000 }, () => (0, proof2_repair_world_js_1.withRepairWorld)('stage-bills-taxed', stage_bills_limits_js_1.TAX_STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    const { id } = await w.job('Taxed', []);
    const line = await b.cost(id, 'Welding', '144', undefined, {
        expected: '120',
    });
    await w.edit(proof2_repair_stock_steps_js_1.COST, line, { came_in_at: '135' });
    await b.complete(id);
    strict_1.default.deepEqual(await b.amounts(), [['144.00', '18.00']]);
    const [bill] = await b.bills();
    const codes = (await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, bill.id)).map(({ values }) => Object.entries(values).find(([name]) => /tax_code/u.test(name))?.[1]);
    strict_1.default.deepEqual(codes, ['ZERO', 'ZERO']);
}));
