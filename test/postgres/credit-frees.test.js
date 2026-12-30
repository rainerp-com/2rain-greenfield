"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-594 (estimate 150 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: a credit of all of a billed line says whether
 * its work is billed again (PROOF-2, HIRE S38). 270.00 credited whole is billed
 * again once; 60.00 of it frees nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const RENT = [['Three days', '270.00']];
(0, node_test_1.default)('a whole credit gives back what it credits', { timeout: 900_000 }, (t) => (0, credit_frees_world_js_1.withCredits)('credit-frees', async (w, c) => {
    const billed = async (name, lines = RENT) => {
        const job = await w.priced(money_asks_design_js_1.JOB, name, lines);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        return { job, bill, lines: await c.lines(bill) };
    };
    await t.test('all of 270.00: one press drafts 270.00 again, once', async () => {
        const before = await w.booked('revenue');
        const { job, bill, lines } = await billed('Whole');
        strict_1.default.equal(await c.pressed(job.id), null);
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await strict_1.default.rejects(c.review(credit, 'ask'), (error) => error instanceof semantic_operation_gateway_js_1.CreditAgainChoiceNeeded &&
            error.invoiceId === bill &&
            error.lineIds.join() === lines['270.00']);
        strict_1.default.match(await c.issued(credit, 'bill'), /One billed line is credited in full and becomes due to be billed again\./u);
        strict_1.default.equal(await w.booked('revenue'), before);
        const again = await c.pressed(job.id);
        strict_1.default.deepEqual(again?.amounts, ['270.00'], 'the days were not free');
        await w.issue(again.bill);
        strict_1.default.equal(await w.booked('revenue'), before - 270);
        strict_1.default.equal(await c.pressed(job.id), null, 'billed a third time');
    });
    await t.test('60.00 of 270.00 frees nothing, and the review says so', async () => {
        const { job, bill, lines } = await billed('Too high');
        const credit = await c.draft(bill, { [lines['270.00']]: '60.00' });
        // Nothing is asked, for nothing is credited in full.
        strict_1.default.match(await c.issued(credit, 'ask'), /The credited lines stay billed.+Only a credit of all of a line/u);
        strict_1.default.equal(await c.pressed(job.id), null, 'a part freed the whole');
        // The rest credited later makes it whole.
        const rest = await c.draft(bill, { [lines['270.00']]: '210.00' });
        await c.issued(rest, 'bill');
        const again = await c.pressed(job.id);
        strict_1.default.deepEqual(again?.amounts, ['270.00']);
        // Without the first credit the line is billed again: it waits too.
        await w.issue(again.bill);
        strict_1.default.match(await c.voidCredit(credit), /is billed on issued bill B-/u);
    });
    await t.test('a credit of one line frees only that line', async () => {
        const { job, bill, lines } = await billed('Two lines', [
            ...RENT,
            ['Delivery', '40.00'],
        ]);
        const credit = await c.draft(bill, {
            [lines['270.00']]: '270.00',
            [lines['40.00']]: '15.00',
        });
        await c.issued(credit, 'bill');
        strict_1.default.deepEqual((await c.pressed(job.id))?.amounts, ['270.00'], 'a line credited in part was freed');
    });
    await t.test('“Do not bill it again”, or no answer: it stays billed', async () => {
        for (const answer of ['notBilled', undefined]) {
            const { job, bill, lines } = await billed(`Goodwill ${String(answer)}`);
            const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
            strict_1.default.match(await c.issued(credit, answer), /stays billed: no button bills it again/u);
            strict_1.default.equal(await c.pressed(job.id), null, 'billed without a yes');
            strict_1.default.equal(await c.voidCredit(credit), 'done');
            strict_1.default.equal(await c.pressed(job.id), null);
        }
    });
    await t.test('the credit is voided: billed as it was; refused once it was billed again', async () => {
        const { job, bill, lines } = await billed('Undone');
        const line = lines['270.00'];
        const first = await c.draft(bill, { [line]: '270.00' });
        await c.issued(first, 'bill');
        strict_1.default.equal(await c.voidCredit(first), 'done');
        strict_1.default.equal(await c.pressed(job.id), null, 'billed twice after the void');
        strict_1.default.match(await w.tried(`${money_asks_design_js_1.BILL}_action_void`, await w.onRecord(money_asks_design_js_1.BILL, bill, {})), /succeeded/u);
        // Again, and this time the work is billed before the void.
        const two = await billed('Undone late');
        const credit = await c.draft(two.bill, {
            [two.lines['270.00']]: '270.00',
        });
        await c.issued(credit, 'bill');
        const again = await c.pressed(two.job.id);
        strict_1.default.match(await c.voidCredit(credit), /creditVoidBilledAgain/u, 'a drafted bill was not seen');
        await w.issue(again.bill);
        strict_1.default.match(await c.voidCredit(credit), /is billed on issued bill B-\S+, so it would be billed twice\. Void that bill first/u);
        strict_1.default.equal(await w.tried(`${money_asks_design_js_1.BILL}_action_void`, await w.onRecord(money_asks_design_js_1.BILL, again.bill, {})), 'succeeded');
        strict_1.default.equal(await c.voidCredit(credit), 'done');
        strict_1.default.equal(await c.pressed(two.job.id), null, 'billed twice after the void');
    });
    await t.test('a removed draft does not hold the void of the credit', async () => {
        const { job, bill, lines } = await billed('Draft removed');
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await c.issued(credit, 'bill');
        const again = await c.pressed(job.id);
        for (const { recordId } of await w.linesOf(again.bill))
            await w.press(`${money_asks_design_js_1.BILL}_lines_archive`, await w.onRecord(`${money_asks_design_js_1.BILL}_lines`, recordId));
        await w.press(`${money_asks_design_js_1.BILL}_archive`, await w.onRecord(money_asks_design_js_1.BILL, again.bill));
        strict_1.default.equal(await c.voidCredit(credit), 'done');
        strict_1.default.equal(await c.pressed(job.id), null, 'billed twice after the void');
    });
    await t.test('two people press the button at once: one bill', async () => {
        const { job, bill, lines } = await billed('Both');
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await c.issued(credit, 'bill');
        await Promise.allSettled([w.bill(money_asks_design_js_1.JOB, job.id), w.bill(money_asks_design_js_1.JOB, job.id)]);
        const { rows } = await w.pool.query(`SELECT 1 FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND sources @> $1::jsonb`, [JSON.stringify([{ recordId: job.lines[0] }])]);
        strict_1.default.equal(rows.length, 1, 'the work stands on two bills');
    });
    await t.test('the void of the credit and the button at once: billed once', async () => {
        for (let k = 0; k < 4; k += 1) {
            const { job, bill, lines } = await billed(`Crossing ${String(k)}`);
            const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
            await c.issued(credit, 'bill');
            await Promise.allSettled([c.voidCredit(credit), w.bill(money_asks_design_js_1.JOB, job.id)]);
            const { rows } = await w.pool.query(`SELECT 1 FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND sources @> $1::jsonb`, [JSON.stringify([{ recordId: job.lines[0] }])]);
            strict_1.default.equal(rows.length, 1, 'the work stands on two bills');
        }
    });
    await t.test('the page asks before the yes, and tells it afterwards', async () => {
        const { job, bill, lines } = await billed('On its page', [
            ...RENT,
            ['Delivery', '40.00'],
        ]);
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        const page = await w.visit(w.urlOf(credit_frees_world_js_1.CREDIT, credit));
        const issue = (0, money_asks_world_js_1.formsOf)(page.html).find((one) => one.operationId?.endsWith(`${credit_frees_world_js_1.CREDIT}_action_issue`));
        strict_1.default.ok(issue, 'no Issue on the page');
        const asked = await w.visit(w.urlOf(credit_frees_world_js_1.CREDIT, credit), issue);
        strict_1.default.equal(asked.status, 200, asked.text);
        strict_1.default.match(asked.text, /Nothing is issued yet\./u);
        strict_1.default.match(asked.text, /Three days\s*CAD 270\.00/u);
        strict_1.default.doesNotMatch(asked.text, /Delivery|typed by hand/u);
        strict_1.default.match(asked.text, /Bill it again.+Do not bill it again/u);
        strict_1.default.doesNotMatch(asked.html, /confirmationGrant/u);
        const review = await w.goOn(credit_frees_world_js_1.CREDIT, credit, asked.html, {
            voidAgain: 'bill',
        });
        strict_1.default.match(review.text, /becomes due to be billed again/u);
        strict_1.default.match(review.text, /Three days\s*CAD 270\.00/u);
        const done = await w.goOn(credit_frees_world_js_1.CREDIT, credit, review.html);
        strict_1.default.match(done.text, /Issue complete/u);
        strict_1.default.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
        strict_1.default.match(await w.page(credit_frees_world_js_1.CREDIT, credit), /Billed again\s*What this credit takes back whole, one line, became due to be billed again on/u);
        // A part: no question, and the page says that nothing is freed.
        const part = await billed('Part on its page');
        const small = await c.draft(part.bill, {
            [part.lines['270.00']]: '60.00',
        });
        const own = await w.visit(w.urlOf(credit_frees_world_js_1.CREDIT, small));
        const said = await w.visit(w.urlOf(credit_frees_world_js_1.CREDIT, small), (0, money_asks_world_js_1.formsOf)(own.html).find((one) => one.operationId?.endsWith(`${credit_frees_world_js_1.CREDIT}_action_issue`)));
        strict_1.default.match(said.text, /Only a credit of all of a line can say/u);
        strict_1.default.match(said.html, /confirmationGrant/u);
        strict_1.default.doesNotMatch(said.html, /data-void-due/u, 'a credit of a part says that work becomes due again');
    });
    await t.test('only the credit confirmed now frees, and only its own company reads it', async () => {
        const { job, bill, lines } = await billed('Doors');
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        const { tenantId, environmentId } = w.runtime.identity;
        /** A function of the database as the application's own login calls it. */
        const called = async (sql, values) => {
            const client = await w.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
                await client.query('SET LOCAL ROLE north_star_runtime');
                return await client.query(sql, [...values]).then(() => 'accepted', (error) => error.message);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        await c.issued(credit, 'notBilled');
        const { rows } = await w.pool.query(`SELECT grant_id::text AS id FROM platform.open_item_approval_grants
          WHERE input->>'recordId'=$1 AND consumed_xact IS NOT NULL`, [credit]);
        // Its confirmation is spent: nothing is freed with it afterwards.
        strict_1.default.equal(await called('SELECT platform.open_item_credit_free($1,$2)', [
            rows[0].id,
            credit,
        ]), 'openItem.supplyUnbound', 'a spent confirmation freed work');
        strict_1.default.equal(await c.pressed(job.id), null);
        strict_1.default.equal(await c.voidCredit(credit), 'done');
        const again = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await c.issued(again, 'bill');
        const told = (company) => w.runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => w.runtime.itemVoids.freed(view, company, again));
        strict_1.default.equal((await told(agent_world_js_1.COMPANY))?.lineIds.length, 1);
        strict_1.default.equal(await told((0, node_crypto_1.randomUUID)()), null, 'another company read what a credit freed');
    });
    await t.test('two credits voided one after the other never bill it twice', async () => {
        const { job, bill, lines } = await billed('Two credits');
        const first = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await c.issued(first, 'bill');
        const again = (await c.pressed(job.id)).bill;
        await w.issue(again);
        const second = await c.draft(again, {
            [(await c.lines(again))['270.00']]: '270.00',
        });
        await c.issued(second, 'bill');
        // Nothing is billed now: the first may go, the second no more.
        strict_1.default.equal(await c.voidCredit(first), 'done');
        strict_1.default.match(await c.voidCredit(second), /is billed on issued bill B-\S+, so it would be billed twice/u, 'the same work was billed twice');
        strict_1.default.equal(await c.pressed(job.id), null);
    });
    await t.test('billed again on a bill that was voided and is not to be billed: the way out is said', async () => {
        const { job, bill, lines } = await billed('Waived since');
        const credit = await c.draft(bill, { [lines['270.00']]: '270.00' });
        await c.issued(credit, 'bill');
        const again = (await c.pressed(job.id)).bill;
        await w.issue(again);
        await w.press(`${money_asks_design_js_1.BILL}_action_void`, await w.onRecord(money_asks_design_js_1.BILL, again, {
            reason: 'A favour',
            again: 'notBilled',
        }));
        strict_1.default.match(await c.voidCredit(credit), /on bill B-\S+, which was voided and answered with “Do not bill it again”.+Choose “Bill it again” on that bill first/u);
        await w.press(`${money_asks_design_js_1.BILL}_action_void.bill_again`, await w.onRecord(money_asks_design_js_1.BILL, again, { reason: 'They pay' }));
        strict_1.default.equal(await c.voidCredit(credit), 'done');
        strict_1.default.equal(await c.pressed(job.id), null, 'billed twice after the void');
    });
    await t.test('two parts make the whole: 270.00 is due once, and the question says so', async () => {
        const { job, bill, lines } = await billed('Two parts');
        const line = lines['270.00'];
        await c.issued(await c.draft(bill, { [line]: '60.00' }), 'ask');
        const rest = await c.draft(bill, { [line]: '210.00' });
        await strict_1.default.rejects(c.review(rest, 'ask'), (error) => error instanceof semantic_operation_gateway_js_1.CreditAgainChoiceNeeded &&
            /^CAD 60\.00 of it was credited before this credit/u.test(error.earlier));
        await c.issued(rest, 'bill');
        strict_1.default.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
    });
    await t.test('a part when it was read, the whole when it is issued: read again', async () => {
        const { job, bill, lines } = await billed('Part first');
        const line = lines['270.00'];
        const mine = await c.draft(bill, { [line]: '210.00' });
        const read = await c.review(mine, 'ask');
        await c.issued(await c.draft(bill, { [line]: '60.00' }), 'ask');
        await strict_1.default.rejects(c.confirm(read), 
        // Where the books started, the entry's own review says it first.
        /creditDueChanged|previewChanged/u, 'a whole credit was never asked about');
        await c.issued(mine, 'bill');
        strict_1.default.deepEqual((await c.pressed(job.id))?.amounts, ['270.00']);
    });
    await t.test('what was shown is what is freed', async () => {
        const { job, bill, lines } = await billed('Changed since');
        const line = lines['270.00'];
        const part = await c.draft(bill, { [line]: '60.00' });
        await c.issued(part, undefined);
        const rest = await c.draft(bill, { [line]: '210.00' });
        const reviewed = await c.review(rest, 'bill');
        // The first credit goes meanwhile: the line is no longer whole.
        strict_1.default.equal(await c.voidCredit(part), 'done');
        await strict_1.default.rejects(c.confirm(reviewed));
        strict_1.default.equal(await c.pressed(job.id), null, 'a part freed the whole');
        const input = reviewed.review.input;
        strict_1.default.match(await w.tried(`${credit_frees_world_js_1.CREDIT}_action_issue`, {
            ...input,
            arguments: { ...input.arguments, dueLines: [] },
        }), /invalidOperation/u);
    });
}));
