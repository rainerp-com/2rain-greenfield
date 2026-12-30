"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-258 (estimate 88 s)
/**
 * FACTS-1 (migration 0267): what is left on every line of one record, asked
 * once, is what each line says asked alone, under the same rights.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const progress_chain_js_1 = require("../fixtures/progress-chain.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const progress_chain_suite_js_1 = require("../helpers/progress-chain-suite.js");
(0, node_test_1.default)('every line of a record reads the same asked at once as asked alone', { timeout: 900_000 }, (t) => (0, progress_chain_suite_js_1.inChain)(t, progress_chain_js_1.SALES_CHAIN, async (suite) => {
    const { sourceType, kinds, header, line, post, move, sqlRead } = suite;
    const parent = await header(sourceType);
    const add = (qty) => line(sourceType, parent, qty);
    const [billed, reversed, untouched, undone] = [
        await add('100'),
        await add('10'),
        await add('7.5'),
        await add('4'),
    ];
    const elsewhere = await suite.order('9');
    await post(kinds.receive, billed, '100');
    await post(kinds.giveBack, billed, '20');
    await post(kinds.bill, billed, '50');
    await post(kinds.credit, billed, '10');
    await post(kinds.receive, reversed, '10');
    await post(kinds.reverse, reversed, '4');
    await move(await post(kinds.receive, undone, '4'), 'reopen');
    const lines = [billed, reversed, untouched, undone];
    const whole = async (measure, company = agent_world_js_1.COMPANY) => (await sqlRead(measure, parent, company, {
        whole: true,
    }));
    for (const measure of ['received', 'billed']) {
        const answer = await whole(measure);
        for (const one of lines) {
            const { unit, cap, consumed, remaining } = (await sqlRead(measure, one));
            strict_1.default.deepEqual(answer?.[one], { unit, cap, consumed, remaining }, 'a line asked with its whole record reads otherwise than asked alone');
        }
        strict_1.default.deepEqual(Object.keys(answer).sort(), [...lines].sort());
        strict_1.default.equal(answer[elsewhere], undefined);
    }
    // By hand: 100 received, 20 back, 50 billed, 10 credited; 10 less 4.
    const left = await whole('billed');
    strict_1.default.deepEqual(lines.map((one) => left[one].remaining), ['40', '6', '0', '0']);
    // The same rights, in the same company.
    for (const type of [sourceType, kinds.reverse, `${kinds.giveBack}_lines`])
        await suite.withoutReadGrant(type, async () => {
            strict_1.default.equal(await sqlRead('billed', billed), null);
            strict_1.default.equal(await whole('billed'), null, `the lines were told without the right to read ${type}`);
        });
    const other = await suite.createCompany('OTHER');
    strict_1.default.deepEqual((await whole('billed', other)) ?? {}, {});
}));
