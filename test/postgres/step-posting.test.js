"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-639 (estimate 259 s)
/**
 * STEPS-2 (b), (c): one press takes the parts from stock, issues the invoice
 * and finishes the job, after the person read the same figures those buttons
 * show. All of it happens or none of it: no movement, no number, no invoice of
 * a refused list stays behind.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_account_beside_js_1 = require("../helpers/line-account-beside.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
(0, node_test_1.default)('one press takes the parts, issues the invoice and finishes the job', async (t) => {
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('step-posting');
    const { review, confirm, newOrder, left } = s;
    await s.stock('10');
    const finish = (id) => review('work_order', 'finish', id);
    const nothing = (onHand) => ({
        stage: 'open',
        slips: [],
        invoices: [],
        onHand,
    });
    await t.test('P1: the review shows the slip and the invoice as their own buttons do and leaves nothing; one yes does all of it, and the same request again does nothing more', async () => {
        const { id } = await newOrder('P1', [
            ['2', '120'],
            ['1', '30.5'],
        ]);
        const before = await s.written();
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review.actionLines?.map((line) => [
            line.outcome,
            String(line.refusal?.stack),
        ])));
        const after = await s.written();
        strict_1.default.deepEqual(Object.keys(after).filter((name) => after[name] !== before[name]), 
        // An approval of a rehearsal is written on its own connection and can
        // never be used: it is bound to a transaction that cannot commit.
        [
            'platform.inventory_document_grants',
            'platform.open_item_approval_grants',
        ]);
        strict_1.default.deepEqual(await left('P1', id), nothing(10), 'the review posted');
        const figures = prepared.review.actionLines.flatMap((line) => line.figures ? [line.figures] : []);
        strict_1.default.equal(figures.length, 2);
        strict_1.default.match(figures[0].summary, /^Issue stock/u);
        strict_1.default.deepEqual(figures[0].rows.map((row) => row.slice(0, 3)).sort(), [
            ['Filter (FILTER-1)', 'Van one (VAN-1)', '1'],
            ['Filter (FILTER-1)', 'Van one (VAN-1)', '2'],
        ]);
        strict_1.default.match(figures[1].summary, /^Total CAD 150\.50/u);
        const key = (0, node_crypto_1.randomUUID)();
        const answers = [
            await confirm('work_order', 'finish', prepared, key),
            await confirm('work_order', 'finish', prepared, key),
        ];
        strict_1.default.deepEqual(answers.map(({ outcome }) => outcome), ['done', 'done'], JSON.stringify(answers.map(({ why }) => why)));
        strict_1.default.deepEqual(await left('P1', id), {
            stage: 'done',
            slips: ['taken'],
            invoices: [['FN-000001', '150.5', 'open']],
            onHand: 7,
        });
        strict_1.default.deepEqual(answers[1].result.capabilityResult, answers[0].result.capabilityResult);
    });
    await t.test('BATCH-263: after such a press the one count of a line and its page agree: all is taken, nothing is left to take, and the line is billed whole', async () => {
        const url = new URL(s.world.databaseUrl);
        url.username = 'north_star_runtime';
        const reader = new pg_1.Pool({ connectionString: url.href, max: 1 });
        try {
            const { runtime } = s.world;
            const beside = (recordId) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, line_account_beside_js_1.besideOf)(view, reader, (0, line_stock_position_read_js_1.lineStockPositionRead)(runtime.queryGateway, reader), agent_world_js_1.COMPANY, { entityId: `${agent_world_js_1.NS}:entity.custom_work_order`, recordId }));
            const said = async (id) => {
                const both = await beside(id);
                strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), []);
                return both.accounts.map((a) => [
                    a.asked.quantity,
                    a.out.quantity,
                    a.toTake.quantity,
                    'why' in a.billed ? a.billed.why : a.billed.quantity,
                ]);
            };
            await s.stock('3');
            const { id } = await newOrder('One count', [
                ['2', '20'],
                ['1', '5'],
            ]);
            const { outcome, why } = await confirm('work_order', 'finish', await finish(id));
            strict_1.default.equal(outcome, 'done', why);
            strict_1.default.deepEqual(await said(id), [
                ['2', '2', '0', 'billedWhole'],
                ['1', '1', '0', 'billedWhole'],
            ]);
        }
        finally {
            await reader.end();
        }
    });
    await t.test('P2: two people finish two jobs over the last parts: one gets them, the other is told, and nothing of theirs stays', async () => {
        const [a, b] = [
            await newOrder('P2a', [['5', '10']]),
            await newOrder('P2b', [['5', '20']]),
        ];
        const [first, second] = [await finish(a.id), await finish(b.id)];
        const answers = await Promise.all([
            confirm('work_order', 'finish', first),
            confirm('work_order', 'finish', second),
        ]);
        strict_1.default.equal(answers.filter(({ outcome }) => outcome === 'done').length, 1, JSON.stringify(answers.map(({ outcome, why }) => [outcome, why])));
        const both = [await left('P2a', a.id), await left('P2b', b.id)];
        strict_1.default.deepEqual(both.map(({ stage }) => stage).sort(), ['done', 'open']);
        strict_1.default.deepEqual(both.find(({ stage }) => stage === 'open'), nothing(2), 'a refused list left something behind');
        const late = await finish(both[0].stage === 'open' ? a.id : b.id);
        strict_1.default.equal(late.grant, undefined, 'a yes nobody can carry out');
    });
    await t.test('P3: the price changes between the review and the press: nothing happens, and the refusal says of which step', async () => {
        const { id, lineIds } = await newOrder('P3', [['1', '40']]);
        const prepared = await finish(id);
        await s.press('work_order_lines', 'update', lineIds[0], {
            patch: { 'northstar.app:field.custom_work_order_lines_amount': '45' },
        });
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.deepEqual(await left('P3', id), nothing(2), 'another amount than the person read was issued');
        strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
        strict_1.default.match(refused.why, /“Bill work order” would draft changed/u);
        const again = await finish(id);
        strict_1.default.match(again.review.actionLines.at(-1).figures.summary, /^Total CAD 45\.00/u);
    });
    await t.test('P5: an automation and the assistant cannot press it, not even with the yes of a person: nothing is posted', async () => {
        const { id } = await newOrder('P5', [['1', '15']]);
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant);
        const { entry, operationGateway, operationMediation } = s.world.runtime;
        for (const channel of ['WORKFLOW', 'AGENT', 'SYSTEM', 'API']) {
            await strict_1.default.rejects(entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `${agent_world_js_1.NS}:operation.custom_work_order_action_finish`,
                input: prepared.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: prepared.grant ?? null,
            }, operationMediation.issueInvocation(view, channel))), channel);
            strict_1.default.deepEqual(await left('P5', id), nothing(2), 'posted without a person');
        }
    });
    await t.test('P4: without the right to issue nothing is taken or drafted, the review says so, and no number is lost', async () => {
        const { id } = await newOrder('P4', [['1', '60']]);
        const held = await s.onHand();
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant);
        const counted = () => s.count('SELECT coalesce(sum(last_value),0) AS n FROM platform.open_item_number_counters');
        const numbers = await counted();
        await s.revoke('custom_invoice_action_issue');
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:permission', refused.why);
        strict_1.default.deepEqual(await left('P4', id), nothing(held), 'the parts are gone although the invoice was refused');
        strict_1.default.equal(await counted(), numbers, 'a refused list used a number');
        const told = await finish(id);
        strict_1.default.equal(told.grant, undefined);
        strict_1.default.deepEqual(told.review.actionLines.map(({ outcome }) => outcome), ['run', 'run', 'run', 'run', 'permission']);
    });
});
