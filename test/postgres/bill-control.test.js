"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-840 (estimate 150 s)
/**
 * BILL-CONTROL-1, point 1, through the pages: a company's own supplier bills
 * name its own loom agreements. A price may be 5 % or 0.50 above the agreed one,
 * and all bills together never more than what came. A line that is over is
 * named with both figures, and the bill is not issued until a checker lets it
 * through and says why. What is posted is what the bill says, as ever.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const NEEDS = /Issue needs an approval/u;
(0, node_test_1.default)('BILL-CONTROL-1: a line of a bill above what was agreed waits until somebody lets it through', { timeout: 900_000 }, async (t) => {
    await (0, bill_control_world_js_1.withBillControl)('bill-control', async (w) => {
        const { cho, hana, owner } = w.people;
        const supplier = await w.supplier('Supplier A');
        const bill = (name, agreement, price, quantity, amount, more = {}) => w.draft({
            name,
            supplier,
            ...more,
            lines: [{ price, quantity, amount, ...(agreement && { agreement }) }],
        });
        await t.test('exactly at both limits nobody is asked', async () => {
            const warp = await w.agreement('Warp', '10', '6');
            const at = await bill('At the limit', warp, '10.5', '6', '63');
            strict_1.default.doesNotMatch((await w.visit(w.page(at))).text, /waits until/u);
            const read = await w.pressIssue(at);
            strict_1.default.match(read.text, /Confirm Issue/u);
            strict_1.default.match((await w.confirm(at, read)).text, /Issue complete/u);
            strict_1.default.equal(await w.stateOf(at), '63 open');
        });
        await t.test('one cent more: the page names the line with both figures, and only the reason of a checker lets it through', async () => {
            const weft = await w.agreement('Weft', '10', '6');
            const over = await bill('A cent over', weft, '10.51', '6', '63.06');
            const named = /1 Thread Unit price CAD 10\.51 Loom agreement: Agreed price \(at most 5 % or 0\.5 more\) CAD 10\.00/u;
            strict_1.default.match((await w.visit(w.page(over))).text, named);
            const press = await w.pressIssue(over);
            strict_1.default.match(press.text, NEEDS);
            strict_1.default.match(press.text, named);
            strict_1.default.doesNotMatch(press.html, /name="confirmationGrant"/u);
            const before = await w.books();
            strict_1.default.match((await w.askFor(over)).text, /Approval asked for/u);
            const [asked] = await w.waiting(cho, over);
            strict_1.default.deepEqual(asked?.amountStep?.over?.map((one) => [
                one.line,
                one.value,
                one.limit,
            ]), [['1 Thread', '10.51', '10']], 'BILL-CONTROL-1 named: who decides is not told which line is over');
            // Not hers to give: the head approves amounts, not lines.
            strict_1.default.equal((await w.waiting(hana, over)).length, 0);
            await strict_1.default.rejects(w.decide(cho, over, '  '), {
                code: 'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
            });
            strict_1.default.equal(await w.stateOf(over), 'none draft');
            strict_1.default.equal(await w.decide(cho, over), 'decided');
            const read = await w.pressIssue(over);
            strict_1.default.match((await w.confirm(over, read)).text, /Issue complete/u);
            strict_1.default.equal(await w.stateOf(over), '63.06 open');
            const after = await w.books();
            strict_1.default.equal(Number(after['6000']) - Number(before['6000'] ?? 0), 6306, 'what is posted is not what the bill says');
            strict_1.default.equal(Number(after['2000']) - Number(before['2000'] ?? 0), -6306);
            const page = await w.visit(w.page(over));
            strict_1.default.match(page.text, /Agreed by phone with the supplier/u);
            strict_1.default.match(page.text, named);
        });
        await t.test('ten came: six and six billed are twelve, and a bill that was withdrawn uses nothing up', async () => {
            const silk = await w.agreement('Silk', '20', '10');
            const first = await bill('Silk one', silk, '20', '6', '120');
            const second = await bill('Silk two', silk, '20', '6', '120');
            // A draft of somebody else takes nothing yet.
            await w.confirm(first, await w.pressIssue(first));
            strict_1.default.equal(await w.stateOf(first), '120 open');
            const press = await w.pressIssue(second);
            strict_1.default.match(press.text, NEEDS);
            strict_1.default.match(press.text, /1 Thread Quantity \(all lines that name the same record\) 12 Loom agreement: Came \(at most 0 % more\) 10/u);
            const voided = await w.world.invoke('custom_office_bill_action_void', { recordId: first, expectedRevision: 2, arguments: {} });
            strict_1.default.equal(voided.outcome, 'succeeded', JSON.stringify(voided));
            strict_1.default.equal(await w.stateOf(first), '0 void');
            const free = await w.pressIssue(second);
            strict_1.default.match(free.text, /Confirm Issue/u);
        });
        await t.test('two people issue at one moment: the second of two halves counts the first', async () => {
            const wool = await w.agreement('Wool', '5', '10');
            const [a, b] = [
                await bill('Wool one', wool, '5', '6', '30'),
                await bill('Wool two', wool, '5', '6', '30'),
            ];
            const [one, two] = [await w.pressIssue(a), await w.pressIssue(b)];
            const said = await Promise.all([
                w.confirm(a, one),
                w.confirm(b, two),
            ]);
            const states = [await w.stateOf(a), await w.stateOf(b)].sort();
            strict_1.default.deepEqual(states, ['30 open', 'none draft'], 'BILL-CONTROL-1 together: twelve of ten were billed by two people at one moment');
            strict_1.default.match(said.map(({ text }) => text).join(' | '), NEEDS);
        });
        await t.test('a yes is for these lines at these figures: a changed line or a changed agreement asks again', async () => {
            const jute = await w.agreement('Jute', '10', '50');
            const over = await bill('Jute', jute, '12', '5', '60');
            await w.askFor(over);
            strict_1.default.equal(await w.decide(cho, over), 'decided');
            await w.addLine(over, 2, {
                amount: '1',
                price: '13',
                quantity: '1',
                agreement: jute,
            });
            const press = await w.pressIssue(over);
            const done = await w.confirm(over, press);
            strict_1.default.match(done.text, /no approval that can be used/u, 'BILL-CONTROL-1 changed: a line added after the yes was issued on it');
            strict_1.default.equal(await w.stateOf(over), 'none draft');
            await w.go(over, done, 'askApproval');
            strict_1.default.equal(await w.decide(cho, over), 'decided');
            // The agreement goes down: the same lines are further above it.
            const { revision } = await w.world.read('custom_loom_agreement', jute);
            await w.world.invoke('custom_loom_agreement_update', {
                recordId: jute,
                expectedRevision: revision,
                patch: { [`${agent_world_js_1.NS}:field.custom_loom_agreement_agreed_price`]: '9' },
            });
            strict_1.default.match((await w.confirm(over, await w.pressIssue(over))).text, /no approval that can be used/u, 'BILL-CONTROL-1 agreed: a yes at 10.00 let a line through at 9.00');
            strict_1.default.equal(await w.stateOf(over), 'none draft');
        });
        await t.test('a line that names nothing goes through; another currency or a missing price is not compared and asks', async () => {
            const free = await bill('No agreement', undefined, '999', '1', '999');
            strict_1.default.match((await w.pressIssue(free)).text, /Confirm Issue/u);
            const usd = await w.agreement('Dollar', '10', '9', agent_world_js_1.COMPANY, 'USD');
            const other = await bill('Other currency', usd, '9', '1', '9');
            strict_1.default.match((await w.pressIssue(other)).text, /The currencies differ, so they are not compared\. USD 10\.00/u);
            const empty = await w.agreement('No price', null, '9');
            strict_1.default.match((await w.pressIssue(await bill('Unknown', empty, '9', '1', '9')))
                .text, /that record has no such figure/u);
        });
        await t.test('every way in meets the rule: a confirmed request that no page made is refused by the one writer of stages', async () => {
            const felt = await w.agreement('Felt', '10', '5');
            const over = await bill('By another way', felt, '20', '1', '20');
            const operationId = `${agent_world_js_1.NS}:operation.custom_office_bill_action_issue`;
            await strict_1.default.rejects(w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const { review, grant } = await w.app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, over, agent_world_js_1.COMPANY);
                return w.app.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: grant,
                }, w.app.runtime.operationMediation.issueInvocation(view, 'UI'));
            }), { code: 'MODULE_MOVE_APPROVAL_REQUIRED' });
            strict_1.default.equal(await w.stateOf(over), 'none draft');
        });
        await t.test('another company counts by itself, and its bills are nobody’s here', async () => {
            const second = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                    [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                    [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            await w.openBooks(second);
            const theirs = await w.agreement('Theirs', '10', '5', second);
            const over = await bill('Theirs', theirs, '20', '1', '20', {
                company: second,
            });
            strict_1.default.match((await w.pressIssue(over, second)).text, NEEDS);
            await w.askFor(over, second);
            strict_1.default.equal((await w.waiting(cho, over)).length, 0, 'BILL-CONTROL-1 company: a checker of one company is asked for another');
            // Nobody holds the right there, so it is the owner's to give.
            strict_1.default.deepEqual((await w.waiting(owner, over)).map((one) => one.viewerMayDecide), [true]);
        });
    });
});
