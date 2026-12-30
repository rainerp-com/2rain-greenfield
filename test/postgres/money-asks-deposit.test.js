"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-490 (estimate 270 s)
/**
 * MONEY-ASKS-1 on PostgreSQL, in a company that says a deposit is a part of the
 * price: money is held for a record only up to what its work is worth (PROOF-2,
 * MAKE 32), with what is held or used already.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const let_go_js_1 = require("../helpers/let-go.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
(0, node_test_1.default)('a deposit and what the work is worth', { timeout: 900_000 }, (t) => (0, money_asks_world_js_1.withMoneyWorld)('money-asks-deposit', async (w) => {
    await t.test('a deposit above what the job is worth is refused, with what is still possible', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Gate', [
            ['North', '8000.00'],
            ['South', '2000.00'],
        ]);
        const money = await w.receive('20000.02');
        strict_1.default.equal(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '10000.01')), 'What that record bills comes to CAD 10,000.00. So at most CAD 10,000.00 can be held for it, not CAD 10,000.01. If a line is still missing on that record, add it first. Nothing was held.', 'a deposit above the worth was held');
        const first = await w.hold(money, job.id, '1800');
        strict_1.default.match(first.summary, /What that record bills comes to CAD 10,000\.00\. After this at most CAD 8,200\.00 more can be held for it\./u);
        strict_1.default.equal(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '8200.01')), 'What that record bills comes to CAD 10,000.00, and CAD 1,800.00 is held for it already. So at most CAD 8,200.00 more can be held for it, not CAD 8,200.01. If a line is still missing on that record, add it first. Nothing was held.', 'the first deposit was forgotten');
        strict_1.default.equal(await w.booked('other_current_liability'), -1800);
        await w.hold(money, job.id, '8200');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '0.01')), /So nothing more can be held for it\./u);
        strict_1.default.equal(await w.booked('other_current_liability'), -10000);
        // Undo: the first one is given back and voided, and so much is free.
        const { rows } = await w.pool.query(`SELECT a.record_id::text AS id FROM north_star_module.${await tableOf(w, 'custom_deposits_held_uses')} a
            WHERE a.archived_at IS NULL AND to_jsonb(a)::text LIKE '%' || $1 || '%'`, [first.id]);
        await w.press('custom_deposits_held_uses_archive', {
            recordId: money,
            expectedRevision: (await w.read(money_asks_design_js_1.PAYMENT, money)).revision,
            arguments: { applicationIds: [rows[0].id] },
        });
        await w.press(`${money_asks_design_js_1.HELD}_action_void`, await w.onRecord(money_asks_design_js_1.HELD, first.id, { reason: 'Paid back' }));
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '1800.01')), /at most CAD 1,800\.00 more can be held/u);
        await w.hold(money, job.id, '1800');
    });
    await t.test('a deposit that was used on a bill of the job still counts', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Used', [
            ['North', '8000'],
            ['South', '2000'],
        ]);
        const money = await w.receive('1800');
        await w.hold(money, job.id, '1800');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        await w.useHeld(money, bill, '1800');
        const more = await w.receive('9000');
        strict_1.default.equal(await (0, money_asks_world_js_1.said)(w.hold(more, job.id, '8200.01')), 'What that record bills comes to CAD 10,000.00, and CAD 1,800.00 that was held for it is used on its bills. So at most CAD 8,200.00 more can be held for it, not CAD 8,200.01. If a line is still missing on that record, add it first. Nothing was held.', 'money used on a bill was forgotten');
        await w.hold(more, job.id, '8200');
        // The same payment used on another job's bill takes nothing off here.
        const other = await w.priced(money_asks_design_js_1.JOB, 'Elsewhere', [['Work', '500']]);
        const third = await w.receive('500');
        await w.hold(third, other.id, '500');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(more, other.id, '1')), /comes to CAD 500\.00, and CAD 500\.00 is held for it already\. So nothing more/u);
    });
    await t.test('work that a void left as not to be billed is worth nothing for a deposit', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Waived', [['Repair', '182.00']]);
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
        await (0, let_go_js_1.letGo)(w.world, money_asks_design_js_1.BILL, bill);
        await w.create(`${money_asks_design_js_1.JOB}_lines`, { line_number: '2', work: 'Call-out', agreed: '40' }, { parent: job.id });
        const money = await w.receive('200');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '41')), /comes to CAD 40\.00, without CAD 182\.00 that is marked as not to be billed\. So at most CAD 40\.00 can be held/u, 'waived work was worth a deposit');
        await (0, let_go_js_1.billAgain)(w.world, money_asks_design_js_1.BILL, bill);
        await w.hold(money, job.id, '200');
    });
    await t.test('an extra linked to the job adds to what it is worth; one put away does not', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Fence', [['Fence', '1000']]);
        const extra = await w.priced(money_asks_design_js_1.EXTRA, 'Lock', [['Lock', '200']], {
            job: job.id,
        });
        const money = await w.receive('5000');
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '1200.01')), /comes to CAD 1,200\.00\./u);
        await w.press(`${money_asks_design_js_1.EXTRA}_lines_archive`, {
            ...(await w.onRecord(`${money_asks_design_js_1.EXTRA}_lines`, extra.lines[0])),
        });
        strict_1.default.match(await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '1000.01')), /comes to CAD 1,000\.00\./u);
        await w.hold(money, job.id, '1000');
    });
    await t.test('a record without an amount stays as it was, and the review says so', async () => {
        const money = await w.receive('9000');
        const job = await w.priced(money_asks_design_js_1.JOB, 'Open', [['Later', null]]);
        strict_1.default.match((await w.hold(money, job.id, '100')).summary, /not compared with what that record is worth: an amount on it is not filled in\./u);
        const empty = await w.priced(money_asks_design_js_1.JOB, 'Empty', []);
        strict_1.default.match((await w.hold(money, empty.id, '100')).summary, /it has no amount that is billed as agreed\./u);
        const dollars = await w.priced(money_asks_design_js_1.JOB, 'Dollars', [['Work', '10']], {}, 'USD');
        strict_1.default.match((await w.hold(money, dollars.id, '100')).summary, /its amounts are in another currency\./u);
    });
    await t.test('two people hold for one job at once, for two customers: together never above it', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Shed', [['Shed', '1000']]);
        const op = `${money_asks_design_js_1.HELD}_action_issue`;
        const ready = [];
        for (const [amount, customer] of [
            ['700', w.customer],
            ['600', await w.create('party', { number: 'C-2', name: 'B' })],
        ]) {
            const money = await w.receive(amount, customer);
            const id = await w.draftHold(money_asks_design_js_1.HELD, job.id, amount, customer);
            ready.push(await w.review(op, id, {
                source: money,
                applicationId: (0, node_crypto_1.randomUUID)(),
            }));
        }
        // Somebody else is in the middle of holding for this very job.
        const first = await w.pool.connect();
        const answers = [];
        let both = [];
        try {
            await first.query('BEGIN');
            await first.query(`SELECT pg_advisory_xact_lock(hashtextextended(
               'northstar.openitem:heldFor:' || p.tenant_id || ':' || p.environment_id || ':' || $1::text, 0))
               FROM platform.active_release_pointers p`, [job.id]);
            both = ready.map((one) => (0, money_asks_world_js_1.said)(w.confirm(op, one)).then((answer) => answers.push(answer)));
            const waiting = async () => (await w.pool.query(`SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted`)).rowCount;
            for (let k = 0; k < 200 && !answers.length; k += 1) {
                if ((await waiting()) === 2)
                    break;
                await new Promise((done) => setTimeout(done, 50));
            }
            strict_1.default.deepEqual(answers, [], 'a hold did not wait for the other');
        }
        finally {
            await first.query('COMMIT');
            await Promise.all(both);
            first.release();
        }
        strict_1.default.equal(answers.filter((one) => one === 'done').length, 1, 'both holds went through');
        strict_1.default.match(answers.find((one) => one !== 'done'), /So at most CAD (?:300|400)\.00 more can be held for it/u);
    });
    await t.test('whoever may not read the prices is refused without a figure', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Secret', [['Work', '1234.56']]);
        const money = await w.receive('9999');
        await w.without(`${proof_names_js_1.N}permission.${money_asks_design_js_1.EXTRA}_read`, async () => {
            const refused = await (0, money_asks_world_js_1.said)(w.hold(money, job.id, '1234.57'));
            strict_1.default.match(refused, /You may not read all of those amounts; ask someone who may\. Nothing was held\./u);
            strict_1.default.doesNotMatch(refused, /1,234/u, 'a hidden price was told');
            strict_1.default.doesNotMatch((await w.hold(money, job.id, '1')).summary, /1,234/u, 'a hidden price was told');
        });
    });
    await t.test('the page of a hold says the same words, and the draft stays a draft', async () => {
        const job = await w.priced(money_asks_design_js_1.JOB, 'Page', [['Work', '50']]);
        const money = await w.receive('60');
        const id = await w.draftHold(money_asks_design_js_1.HELD, job.id, '60');
        const page = await w.visit(w.urlOf(money_asks_design_js_1.HELD, id));
        const form = (0, money_asks_world_js_1.formsOf)(page.html).find((one) => one.operationId?.endsWith(`${money_asks_design_js_1.HELD}_action_issue`));
        strict_1.default.ok(form);
        const refused = await w.visit(w.urlOf(money_asks_design_js_1.HELD, id), {
            ...form,
            targetIssueSource: money,
        });
        strict_1.default.equal(refused.status, 422, 'a hold above the worth was offered');
        strict_1.default.match(refused.text, /at most CAD 50\.00 can be held for it, not CAD 60\.00\. If a line is still missing on that record, add it first\. Nothing was held\./u);
        strict_1.default.match(await w.page(money_asks_design_js_1.HELD, id), /Draft/u);
    });
}, money_asks_design_js_1.PRICE_STEPS));
async function tableOf(w, local) {
    const { rows } = await w.pool.query(`SELECT DISTINCT e->>'physicalTableName' AS name
       FROM platform.active_release_pointers p,
            jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
      WHERE e->>'entityId'=$1`, [(0, proof_names_js_1.entity)(local)]);
    strict_1.default.equal(rows.length, 1, local);
    return `"${rows[0].name}"`;
}
