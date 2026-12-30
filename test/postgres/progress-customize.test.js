"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-334 (estimate 136 s)
const planned_line_progress_js_1 = require("../helpers/planned-line-progress.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const progress_chain_js_1 = require("../fixtures/progress-chain.js");
const progress_customize_js_1 = require("../fixtures/progress-customize.js");
const progress_chain_suite_js_1 = require("../helpers/progress-chain-suite.js");
(0, node_test_1.default)('owner-built line progress nets returns, serializes bills and reverses a credit', { timeout: 900_000 }, async (t) => {
    const changes = (0, progress_customize_js_1.ownerChain)(progress_chain_js_1.FABRICATOR_CHAIN);
    const configured = (0, progress_customize_js_1.configure)([...changes, ...(0, planned_line_progress_js_1.plannedChanges)()]);
    strict_1.default.ok(configured.status === 'applied');
    await (0, progress_chain_suite_js_1.inChain)(t, progress_chain_js_1.FABRICATOR_CHAIN, async (suite) => {
        const { order, post, refusedPost, move, draft, kinds, remaining, readRemaining, nets, withoutReadGrant, } = suite;
        const src = await order('10');
        const read = () => remaining(kinds.bill + '_remaining', src);
        await post(kinds.receive, src, '10');
        await post(kinds.giveBack, src, '2');
        await post(kinds.bill, src, '5');
        const available = { cap: '8', consumed: '5', remaining: '3' };
        strict_1.default.deepEqual(await read(), available);
        await withoutReadGrant(kinds.reverse, async () => {
            const denied = await readRemaining(kinds.bill + '_remaining', src);
            strict_1.default.equal(denied.outcome, 'not-found');
            strict_1.default.deepEqual(denied.records, []);
        });
        strict_1.default.match(await refusedPost(kinds.bill, src, '4'), /PROGRESS_QUANTITY_EXCEEDED/u);
        strict_1.default.deepEqual(await read(), available);
        const bills = [
            await draft(kinds.bill, src, '3'),
            await draft(kinds.bill, src, '3'),
        ];
        const results = await Promise.all(bills.map((d) => (0, progress_chain_suite_js_1.errorBody)(move(d, 'issue'))));
        strict_1.default.equal(results.filter((r) => r === null).length, 1);
        strict_1.default.match(results.find((r) => r !== null) ?? '', /PROGRESS_QUANTITY_EXCEEDED/u);
        strict_1.default.equal((await nets(src))[kinds.bill], '8');
        const credit = await post(kinds.credit, src, '2');
        strict_1.default.deepEqual(await read(), {
            cap: '8',
            consumed: '6',
            remaining: '2',
        });
        await move(credit, 'reopen');
        strict_1.default.deepEqual(await read(), {
            cap: '8',
            consumed: '8',
            remaining: '0',
        });
        await (0, planned_line_progress_js_1.plannedProgress)(suite);
    }, configured.authored);
});
