"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-424 (estimate 180 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: a void asks why, shows what becomes due again
 * line by line, and takes "do not bill it again" for an answer (PROOF-2,
 * REPAIR S38). No deposit is above the worth for the assistant either.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const VOID = `${money_asks_design_js_1.BILL}_action_void`;
const AGAIN = `${VOID}.bill_again`;
const COMPLETE = /Void complete\./u;
const DENIED = /denied|PERMISSION|POLICY/iu;
const REPAIR = [['Pump repair', '182.00']];
/** What was kept of the void of an invoice. */
const kept = async (w, id) => (await w.pool.query(`SELECT v.reason, v.bill_again, u.reason AS undone, v.recorded_by::text AS by
         FROM platform.open_item_voids v
         LEFT JOIN platform.open_item_void_undos u USING (tenant_id,environment_id,entity_id,record_id)
        WHERE v.record_id=$1`, [id])).rows[0];
const voiding = async (w, id, args) => w.tried(VOID, await w.onRecord(money_asks_design_js_1.BILL, id, args));
const nothingNew = async (w, type, id) => /Nothing new to bill/u.test(await (0, money_asks_world_js_1.said)(w.bill(type, id)));
(0, node_test_1.default)('a void asks', { timeout: 900_000 }, (t) => (0, money_asks_world_js_1.withMoneyWorld)('money-asks-void', async (w) => {
    await t.test('Void asks why, shows what becomes due line by line, and bills again', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Pump', [
            ...REPAIR,
            ['Call-out', '40.00'],
        ]);
        const before = await w.booked('revenue');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        strict_1.default.equal(await w.booked('revenue'), before - 222);
        const asked = await w.pressVoid(bill);
        strict_1.default.equal(asked.status, 200);
        strict_1.default.match(asked.text, /Nothing is voided yet\./u);
        strict_1.default.match(asked.text, /Pump repair\s*CAD 182\.00/u);
        strict_1.default.match(asked.text, /Call-out\s*CAD 40\.00/u);
        strict_1.default.match(asked.text, /Together\s*CAD 222\.00/u);
        strict_1.default.match(asked.text, /Why is it voided\?/u);
        // Neither half of the answer is enough, and hidden text is none.
        for (const answers of [
            { voidReason: 'Wrong customer' },
            { voidReason: '  ', voidAgain: 'bill' },
            { voidReason: 'a\u200bb\u202e', voidAgain: 'bill' },
        ]) {
            const again = await w.goOn(money_asks_design_js_1.BILL, bill, asked.html, answers);
            strict_1.default.match(again.text, /Say in one line why this is voided/u, 'a void was offered without the answer');
            strict_1.default.doesNotMatch(again.html, /confirmationGrant/u);
        }
        const review = await w.goOn(money_asks_design_js_1.BILL, bill, asked.html, {
            voidReason: 'Wrong customer',
            voidAgain: 'bill',
        });
        strict_1.default.match(review.text, /Reason: Wrong customer\. CAD 222\.00 becomes due to be billed again\./u);
        strict_1.default.match(review.text, /Pump repair\s*CAD 182\.00/u);
        const done = await w.goOn(money_asks_design_js_1.BILL, bill, review.html);
        strict_1.default.match(done.text, COMPLETE);
        strict_1.default.equal(await w.booked('revenue'), before);
        const { by, ...said } = (await kept(w, bill));
        strict_1.default.ok(by);
        strict_1.default.deepEqual(said, {
            reason: 'Wrong customer',
            bill_again: true,
            undone: null,
        });
        strict_1.default.match(await w.page(money_asks_design_js_1.BILL, bill), /Voided by .+: Wrong customer/u);
        strict_1.default.doesNotMatch(await w.page(money_asks_design_js_1.JOB, job.id), /Not to be billed/u);
        strict_1.default.deepEqual(await w.amounts((await w.bill(money_asks_design_js_1.JOB, job.id))), [
            '182.00',
            '40.00',
        ]);
    });
    await t.test('an answer that is changed after the review is not what was confirmed', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Changed', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        const review = await w.goOn(money_asks_design_js_1.BILL, bill, (await w.pressVoid(bill)).html, { voidReason: 'Twice', voidAgain: 'bill' });
        const other = await w.goOn(money_asks_design_js_1.BILL, bill, review.html, {
            voidAgain: 'notBilled',
        });
        strict_1.default.doesNotMatch(other.text, COMPLETE);
        strict_1.default.equal(await kept(w, bill), undefined);
    });
    await t.test('“Do not bill it again” holds at every button until it is taken back', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Goodwill', REPAIR);
        const before = await w.booked('revenue');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        const review = await w.goOn(money_asks_design_js_1.BILL, bill, (await w.pressVoid(bill)).html, { voidReason: 'A favour', voidAgain: 'notBilled' });
        strict_1.default.match(review.text, /CAD 182\.00 is not billed again\. That can be taken back/u);
        strict_1.default.match((await w.goOn(money_asks_design_js_1.BILL, bill, review.html)).text, COMPLETE);
        // The invoice is taken out of the books all the same.
        strict_1.default.equal(await w.booked('revenue'), before);
        strict_1.default.ok(await nothingNew(w, money_asks_design_js_1.JOB, job.id), 'work marked as not to be billed was billed');
        const page = await w.page(money_asks_design_js_1.JOB, job.id);
        strict_1.default.match(page, /Not to be billed\s*CAD 182\.00 on B-0*\d+\s*\. Voided by .+ on \S+: A favour/u);
        // The way round, archive and type it again, is closed in true words.
        strict_1.default.match(await w.tried(`${money_asks_design_js_1.JOB}_lines_archive`, await w.onRecord(`${money_asks_design_js_1.JOB}_lines`, job.lines[0])), /marked as not to be billed again.*“Bill it again” first/u);
        // Taken back, by a person who may void, with a reason of its own.
        const own = await w.visit(w.urlOf(money_asks_design_js_1.BILL, bill));
        strict_1.default.match(own.text, /marked as not to be billed again/u);
        const form = (0, money_asks_world_js_1.formsOf)(own.html).find((one) => one.voidAction);
        strict_1.default.ok(form, 'no “Bill it again” on the page');
        const reviewed = await w.visit(w.urlOf(money_asks_design_js_1.BILL, bill), {
            ...form,
            voidReason: 'They pay after all',
        });
        strict_1.default.match(reviewed.text, /Pump repair\s*CAD 182\.00/u);
        const done = await w.goOn(money_asks_design_js_1.BILL, bill, reviewed.html);
        strict_1.default.equal(done.status, 303, done.text);
        strict_1.default.equal((await kept(w, bill)).undone, 'They pay after all');
        strict_1.default.equal(await w.booked('revenue'), before);
        strict_1.default.match(await w.page(money_asks_design_js_1.BILL, bill), /Billed again since .+: They pay after all/u);
        strict_1.default.deepEqual(await w.amounts((await w.bill(money_asks_design_js_1.JOB, job.id))), [
            '182.00',
        ]);
        // Once only.
        strict_1.default.match(await w.tried(AGAIN, await w.onRecord(money_asks_design_js_1.BILL, bill, { reason: 'Again' })), /billAgainNone/u);
        strict_1.default.match(await voiding(w, bill, { reason: 'x', again: 'notBilled' }), /notOpen/u, 'a second void names another reason than its stage');
    });
    await t.test('two people take it back at once: one does', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Both', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        strict_1.default.equal(await voiding(w, bill, { reason: 'x', again: 'notBilled' }), 'succeeded');
        const input = await w.onRecord(money_asks_design_js_1.BILL, bill, { reason: 'Back' });
        const answers = await Promise.all([
            w.tried(AGAIN, input),
            w.tried(AGAIN, input),
        ]);
        strict_1.default.equal(answers.filter((one) => one === 'succeeded').length, 1, JSON.stringify(answers));
    });
    await t.test('what cannot be answered so is refused, and a void without words is as before', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Doors', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        for (const args of [
            { reason: '' },
            { again: 'notBilled' },
            { reason: 'x', again: 'maybe' },
            { reason: 'x', more: 1 },
        ])
            strict_1.default.match(await voiding(w, bill, args), /openItem\.voidInput/u);
        strict_1.default.equal(await voiding(w, bill, {}), 'succeeded');
        strict_1.default.equal(await kept(w, bill), undefined);
        strict_1.default.deepEqual(await w.amounts((await w.bill(money_asks_design_js_1.JOB, job.id))), [
            '182.00',
        ]);
        // A payment has nothing that is billed again; it only says why.
        const money = await w.receive('5');
        strict_1.default.match(await w.tried(`${money_asks_design_js_1.PAYMENT}_action_void`, await w.onRecord(money_asks_design_js_1.PAYMENT, money, {
            reason: 'x',
            again: 'notBilled',
        })), /voidNothingDue/u);
        const asked = await w.pressVoid(money, {}, money_asks_design_js_1.PAYMENT);
        strict_1.default.match(asked.text, /Why is it voided\?/u);
        strict_1.default.doesNotMatch(asked.text, /What happens to the work on it/u);
        const review = await w.goOn(money_asks_design_js_1.PAYMENT, money, asked.html, {
            voidReason: 'Bounced',
        });
        strict_1.default.match((await w.goOn(money_asks_design_js_1.PAYMENT, money, review.html)).text, COMPLETE);
        strict_1.default.match(await w.page(money_asks_design_js_1.PAYMENT, money), /Voided by .+: Bounced/u);
    });
    await t.test('an invoice typed by hand has nothing to leave out', async () => {
        const bill = await w.create(money_asks_design_js_1.BILL, { name: 'By hand', currency: 'CAD' }, { customer: w.customer });
        await w.create(`${money_asks_design_js_1.BILL}_lines`, { line_number: '1', item: 'Typed', amount: '10' }, { parent: bill });
        await w.issue(bill);
        strict_1.default.match(await voiding(w, bill, { reason: 'x', again: 'notBilled' }), /voidNothingDue/u);
        strict_1.default.doesNotMatch((await w.pressVoid(bill)).text, /What happens to the work on it/u);
        strict_1.default.equal(await voiding(w, bill, { reason: 'x' }), 'succeeded');
    });
    await t.test('“Bill it again” is asked under the right to void, and refused without it', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Rights', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        await voiding(w, bill, { reason: 'x', again: 'notBilled' });
        const input = await w.onRecord(money_asks_design_js_1.BILL, bill, { reason: 'Mine' });
        const other = await w.billAndIssue(money_asks_design_js_1.JOB, (await w.priced(money_asks_design_js_1.JOB, 'Other', REPAIR)).id);
        await w.without(`${proof_names_js_1.N}permission.${money_asks_design_js_1.BILL}_action_void`, async () => {
            strict_1.default.match(await w.tried(AGAIN, input), DENIED);
            strict_1.default.match(await voiding(w, other, { reason: 'x', again: 'notBilled' }), DENIED);
            const seen = await w.visit(w.urlOf(money_asks_design_js_1.BILL, bill));
            strict_1.default.match(seen.text, /marked as not to be billed again/u);
            strict_1.default.doesNotMatch(seen.html, /name="voidAction"/u);
        });
        strict_1.default.ok(await nothingNew(w, money_asks_design_js_1.JOB, job.id), 'work marked as not to be billed was billed');
        strict_1.default.equal(await kept(w, other), undefined);
        // Nor does somebody who asks for another company read why.
        const told = (company) => w.runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => w.runtime.itemVoids.said(view, (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL), [company], [bill]));
        strict_1.default.equal((await told(agent_world_js_1.COMPANY)).size, 1);
        strict_1.default.equal((await told((0, node_crypto_1.randomUUID)())).size, 0, 'another company read why it was voided');
    });
    await t.test('the assistant voids nothing: it says where a person is asked', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Assistant', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        const agent = new session_js_1.OperationsAgentSession({
            runtime: w.runtime,
            companyId: agent_world_js_1.COMPANY,
            personHeaders: money_asks_world_js_1.MANAGER.headers,
            immediateEdits: [],
            approve: () => Promise.resolve(true),
        });
        await agent.call('erp_query', {
            queryId: `${money_asks_design_js_1.BILL}_get`,
            arguments: { recordId: bill },
        });
        for (const operation of [VOID, AGAIN]) {
            const planned = await agent.call('erp_plan', {
                intents: [
                    {
                        operationId: `${proof_names_js_1.N}operation.${operation}`,
                        target: bill,
                        arguments: { reason: 'A favour', again: 'notBilled' },
                    },
                ],
            });
            strict_1.default.ok(planned.isError);
            strict_1.default.match(JSON.stringify(planned), /A person voids a document on its own page/u);
        }
        strict_1.default.equal(await kept(w, bill), undefined);
        // A deposit above the price: the person reads both figures there too.
        const money = await w.receive('200');
        const id = await w.draftHold(money_asks_design_js_1.HELD, job.id, '200');
        for (const [queryId, recordId] of [
            [money_asks_design_js_1.HELD, id],
            [money_asks_design_js_1.PAYMENT, money],
        ])
            await agent.call('erp_query', {
                queryId: `${queryId}_get`,
                arguments: { recordId: recordId },
            });
        const held = await agent.call('erp_plan', {
            intents: [
                {
                    operationId: `${proof_names_js_1.N}operation.${money_asks_design_js_1.HELD}_action_issue`,
                    target: id,
                    arguments: { source: money },
                },
            ],
        });
        strict_1.default.match(JSON.stringify(held), /comes to CAD 182\.00\. With this CAD 200\.00 is held for it, CAD 18\.00 more than it bills\./u);
    });
    await t.test('clicked in a browser: void, not billed again, and taken back', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Clicked', REPAIR);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {});
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const main = page.locator('main').first();
            const press = async (name) => {
                // Also one that is kept behind the page's "More" menu.
                const named = page
                    .locator('button')
                    .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') });
                const button = main.locator(named);
                // Behind one menu and no second one: BUTTON-ACTS-2 put "Custom
                // actions" ("Mark as sent") inside "More", beside this button.
                if (!(await button.isVisible()))
                    await main
                        .locator('details')
                        .filter({ has: named })
                        .locator('> summary')
                        .click();
                await Promise.all([page.waitForLoadState('load'), button.click()]);
            };
            await page.goto(w.urlOf(money_asks_design_js_1.BILL, bill).href);
            await press('Void');
            await main.getByText('Nothing is voided yet.').waitFor();
            await main
                .getByRole('row', { name: 'Pump repair CAD 182.00' })
                .waitFor();
            // The browser itself asks for both halves of the answer.
            await main.getByRole('button', { name: 'Continue' }).click();
            await main.getByText('Nothing is voided yet.').waitFor();
            await main.getByLabel('Why is it voided?').fill('A favour');
            await main.getByLabel('Do not bill it again').check();
            await press('Continue');
            await main
                .getByText('CAD 182.00 is not billed again.', { exact: false })
                .waitFor();
            await press('Confirm Void');
            await page.getByText('Void complete.', { exact: false }).waitFor();
            await page.goto(w.urlOf(money_asks_design_js_1.JOB, job.id).href);
            const mark = page.getByRole('region', { name: 'Not to be billed' });
            strict_1.default.match(await mark.innerText(), /CAD 182\.00 on B-/u);
            await mark.getByRole('link').click();
            const told = page.getByRole('region', { name: 'Void', exact: true });
            await told.getByText('Bill it again', { exact: true }).click();
            await told.getByLabel('Why is it billed after all?').fill('They pay');
            await press('Review bill it again');
            await press('Confirm bill it again');
            await page
                .getByRole('region', { name: 'Void', exact: true })
                .getByText('Billed again since', { exact: false })
                .waitFor();
            strict_1.default.deepEqual(await w.amounts((await w.bill(money_asks_design_js_1.JOB, job.id))), [
                '182.00',
            ]);
        }
        finally {
            await browser.close();
        }
    });
}));
