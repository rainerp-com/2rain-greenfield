"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-309 (estimate 120 s)
/**
 * COUNT-BOOKS-1: a cost that arrives after a count or a scrap, such as freight
 * or labour, in a company that keeps its stock in the books; and the assistant,
 * which has no place to show what a document books. The cents are this file's
 * own arithmetic.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
(0, node_test_1.default)('a late cost follows the goods a count moved, lost or found', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const c = await (0, count_books_world_js_1.countBooks)(w, p);
    await c.account(true, undefined, '5300');
    const costs = await (0, stock_cost_world_js_1.stockCosts)(w, p);
    const south = await c.place('SOUTH');
    const freight = async (item, cents, amount) => {
        const bill = await costs.bill(cents);
        const [receipts] = await costs.received(item);
        const added = await costs.add(bill, {
            amount,
            split: 'value',
            receipts: receipts,
        });
        return { bill, ...added };
    };
    for (const [name, short, there] of [
        ['the missing line first', '1', 'f'],
        ['the found line first', 'f', '1'],
    ])
        await t.test(`300.00 on one machine that only changed place, ${name}`, async () => {
            const id = (first) => first + (0, node_crypto_1.randomUUID)().slice(1);
            const machine = await p.newItem();
            await p.receive(machine, [['1', '5000']]);
            const before = await costs.balances();
            const moved = await c.adjustment([
                { item: machine, quantity: '-1', id: id(short) },
                {
                    item: machine,
                    quantity: '1',
                    location: south,
                    id: id(there),
                },
            ]);
            await c.post(moved);
            const { bill, id: addition } = await freight(machine, 30000, '300.00');
            const after = await costs.balances();
            strict_1.default.deepEqual([after.stock - before.stock, after.sales - before.sales], [30000, 0], 'freight on goods that are still here went to cost of sales');
            strict_1.default.deepEqual(await c.value(machine), [
                '1',
                'CAD 5300.00',
                '0',
            ]);
            await p.agrees('after the freight');
            // It was never gone, so the freight can be taken back as well.
            await costs.undo(bill, addition);
            strict_1.default.deepEqual(await c.value(machine), [
                '1',
                'CAD 5000.00',
                '0',
            ]);
            await p.agrees('after the freight is taken back');
            // Moved once more after a cost: still no reason to refuse.
            const again = await freight(machine, 30000, '300.00');
            await c.post(await c.adjustment([
                {
                    item: machine,
                    quantity: '-1',
                    location: south,
                    id: id(short),
                },
                { item: machine, quantity: '1', id: id(there) },
            ]));
            await costs.undo(again.bill, again.id);
            strict_1.default.deepEqual(await c.value(machine), [
                '1',
                'CAD 5000.00',
                '0',
            ]);
            await p.agrees('after all of it');
        });
    await t.test('a loss carries its part, and brings it back', async () => {
        const item = await p.newItem();
        await p.receive(item, [['10', '8']]);
        const before = await costs.balances();
        // Three missing here, one of them found there: two are gone.
        const count = await c.adjustment([
            { item, quantity: '-3' },
            { item, quantity: '1', location: south },
        ]);
        await c.post(count);
        const { bill, id } = await freight(item, 1000, '10.00');
        const after = await costs.balances();
        // 8 of 10 stay: 8.00 of the 10.00 beside them, 2.00 is gone.
        strict_1.default.deepEqual([after.stock - before.stock, after.sales - before.sales], [-1600 + 800, 200]);
        strict_1.default.deepEqual(await c.value(item), ['8', 'CAD 72.00', '0']);
        await p.agrees('after freight on a loss');
        // Later goods left with the cost: it cannot be taken back.
        await c.post(await c.adjustment([{ item, quantity: '-1' }]));
        await strict_1.default.rejects(costs.undo(bill, id), /stockCost\.stockLeftSince/u);
    });
    await t.test('freight after a loss that was reversed', async () => {
        const item = await p.newItem();
        await p.receive(item, [['4', '10']]);
        const lost = await c.reviewed([{ item, physical: '3' }]);
        await c.post(lost);
        await c.post(await c.reversal(lost.recordId));
        const before = await costs.balances();
        await freight(item, 400, '4.00');
        const after = await costs.balances();
        strict_1.default.deepEqual([after.stock - before.stock, after.sales - before.sales], [400, 0]);
        strict_1.default.deepEqual(await c.value(item), ['4', 'CAD 44.00', '0']);
        await p.agrees('after freight on goods that came back');
    });
    await t.test('the assistant sends the person to the document', async () => {
        const item = await p.newItem();
        await p.receive(item, [['7', '2.67']]);
        const step = await c.reviewed([{ item, physical: '6' }]);
        const scrap = await c.adjustment([{ item, quantity: '-1' }]);
        const asked = [];
        const assistant = new session_js_1.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: w.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: agent_world_js_1.COMPANY,
            autoApproveReversible: true,
            // The widest choice an owner can give an AI employee.
            aiEmployee: {
                approvedArgument: 'approved',
                confirmation: () => Promise.resolve(new Proxy({}, { get: () => 'run' })),
            },
            approve: async (plan) => {
                asked.push(plan);
                return true;
            },
        });
        for (const [name, recordId] of [
            ['stock_count', step.recordId],
            ['inventory_transaction', scrap.recordId],
        ]) {
            const read = await assistant.call('erp_query', {
                queryId: `${w.ns}query.${name}_get`,
                arguments: { recordId: recordId },
            });
            strict_1.default.equal(read.isError, false, JSON.stringify(read.content));
        }
        const before = await costs.balances();
        for (const { operation, recordId } of [step, scrap]) {
            const answer = JSON.stringify(await assistant.call('erp_plan', {
                intents: [
                    {
                        operationId: `${w.ns}operation.${operation}`,
                        target: recordId,
                    },
                ],
            }));
            strict_1.default.match(answer, /open the document and press Post there/u);
        }
        strict_1.default.deepEqual(asked, [], 'a card without figures was shown');
        strict_1.default.deepEqual(await costs.balances(), before);
        await p.agrees('after the assistant asked');
        // A transfer books nothing and stays the assistant's to post; a
        // document that is not there yet may become either.
        const transfer = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await w.world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'MOVE',
            reason_narrative: 'Moved',
            source_id: transfer,
            source_type: 'inventoryTransaction',
            state: `${w.ns}option.inventory_transaction_state_draft`,
            type: `${w.ns}option.inventory_transaction_type_transfer`,
        }, {}, transfer);
        const figures = (recordId) => w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.showsFiguresFirst(view, `${w.ns}operation.inventory_transaction_post`, { recordId, company: agent_world_js_1.COMPANY }));
        strict_1.default.deepEqual([
            await figures(transfer),
            await figures(scrap.recordId),
            await figures(null),
        ], [false, true, true]);
    });
}, true, 'purchases'));
