"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-424 (estimate 300 s)
/**
 * BATCH-273, joined tests on PostgreSQL: "Do not bill it again" (MONEY-ASKS-1)
 * where a bill holds its record (BILLED-STANDS-1) and the sections of a job
 * share one bill (SECTIONS-ONE-BILL-1). A voided bill holds nothing, whatever
 * was answered; what was left as not to be billed is billed by no button and
 * is no part of what a deposit can cover.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_273_steps_js_1 = require("../helpers/batch-273-steps.js");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const let_go_js_1 = require("../helpers/let-go.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const LATER = /^A later part of the agreed price of .+ is billed on .+\. Parts are taken back last first/u;
(0, node_test_1.default)('BATCH-273: work that is not billed again', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('batch-273-let-go', [...billed_stands_fixture_js_1.STANDS_STEPS, ...batch_273_steps_js_1.HELD_STEPS], async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const said = (run) => run.then(() => 'done', (error) => error.sentence ?? error.message);
    /** Agreed, each section in work, so that it can be billed. */
    const working = async (name, agreed) => {
        const deal = await o.deal(name, agreed.map((one, k) => ({
            name: `Part ${String(k + 1)}`,
            agreed: one,
        })));
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        for (const { id } of deal.sections) {
            await o.create(proof2_make_contract_js_1.WORK, { name: 'Alone' }, { section: id });
            await o.move(proof2_make_contract_js_1.SECTION, id, 'start_work');
        }
        return deal;
    };
    await t.test('a job whose 182.00 was waived can be cancelled; one whose 182.00 stands cannot', async () => {
        const { id } = await o.repair('Waived', ['182']);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
        const { documentId } = await o.billCosts(id);
        await o.issue(documentId);
        strict_1.default.equal(await o.draftTotal(documentId), '182.00');
        strict_1.default.notEqual(await o.go(id, 'cancel'), 'done');
        await (0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, documentId);
        strict_1.default.equal(await o.go(id, 'cancel'), 'done', 'a voided bill holds the job it was for');
    });
    await t.test('an earlier share waits for a later one, whichever answer is given; a waived later one does not hold it', async () => {
        const { sections } = await working('Shares', ['1000']);
        const [one] = sections;
        const first = await o.issue((await o.billUpTo(one, '40')).documentId);
        const rest = await o.issue((await o.billUpTo(one, '100')).documentId);
        for (const answer of [let_go_js_1.voided, let_go_js_1.letGo])
            strict_1.default.match(await said(answer(w.world, proof2_make_contract_js_1.BILL, first)), LATER, 'an earlier share was voided under a later one that stands');
        await (0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, rest);
        strict_1.default.equal(await said((0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, first)), 'done');
        // Both are waived, so none of them stands before the other.
        strict_1.default.equal(await said((0, let_go_js_1.billAgain)(w.world, proof2_make_contract_js_1.BILL, first)), 'done');
    });
    await t.test('three sections, one waived: the next bill leaves it out, and a deposit covers the others only', async () => {
        const { id, sections } = await working('Three', [
            '2400',
            '1500',
            '700',
        ]);
        const [a, b, c] = sections;
        const waived = await o.issue((await o.billUpTo(c, '100')).documentId);
        await (0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, waived);
        const { documentId } = await o.billUpTo(a, '100');
        strict_1.default.equal((await o.billUpTo(b, '100')).documentId, documentId);
        strict_1.default.notEqual(await said(o.billUpTo(c, '100')), 'done', 'a waived section was billed again');
        strict_1.default.equal(await o.draftTotal(documentId), '3900.00');
        // 5,000.00 held for a job that still bills 3,900.00.
        const payment = await o.receive('5000');
        const hold = await w.create(proof2_make_contract_js_1.HELD, {
            name: 'Held',
            currency: 'CAD',
            document_date: (0, proof2_make_deal_js_1.day)(),
            amount: '5000',
        }, { customer: o.customer, held_for: id });
        const reviewed = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.operationGateway.prepareIssueConfirmation(view, `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.HELD}_action_issue`, hold, agent_world_js_1.COMPANY, { source: payment, applicationId: (0, node_crypto_1.randomUUID)() }));
        const words = JSON.stringify(reviewed.review);
        strict_1.default.match(words, /comes to CAD 3,900\.00/u);
        strict_1.default.match(words, /CAD 1,100\.00 more than it bills/u);
        // The bill of both sections, waived whole: neither is billed again.
        await o.issue(documentId);
        await (0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, documentId);
        for (const part of [a, b])
            strict_1.default.notEqual(await said(o.billUpTo(part, '100')), 'done');
        await (0, let_go_js_1.billAgain)(w.world, proof2_make_contract_js_1.BILL, documentId);
        const again = (await o.billUpTo(a, '100')).documentId;
        strict_1.default.equal((await o.billUpTo(b, '100')).documentId, again);
        strict_1.default.equal(await o.draftTotal(again), '3900.00');
    });
}));
