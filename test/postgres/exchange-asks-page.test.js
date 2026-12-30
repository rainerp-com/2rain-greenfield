"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-649 (estimate 220 s)
/**
 * EXCHANGE-ASKS-1, the pages: what a person reads before the yes of a Hand
 * over that nobody signed for and of an exchange, and one yes for all of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const input = (name) => `${proof_names_js_1.N}input.${exchange_asks_steps_js_1.HIRE}_pump_exchange_${name}`;
(0, node_test_1.default)('the pages of an exchange that asks', { timeout: 1_200_000 }, async (t) => {
    await (0, exchange_asks_world_js_1.withAsks)('exchange-asks-page', async (w, a) => {
        const { s1, s2, big } = a.pumps;
        const hire = await a.agreed(s1);
        const page = a.page(hire.id);
        await t.test('Hand over says that nobody signed, once, and refuses nothing', async () => {
            await page.post('pump_start');
            const review = await page.post('pump_start', {
                taskStage: 'prepare',
            });
            const said = [...review.matchAll(/data-task-unsigned>([^<]*)</gu)];
            strict_1.default.deepEqual(said.map((one) => one[1]), ['“Customer signature” is not signed. You can still confirm.'], (0, proof_world_js_1.words)(review));
            const done = await page.post('pump_start', {
                taskStage: 'confirm',
                preparedId: (0, hire_correct_world_js_1.preparedId)(review),
            });
            strict_1.default.match(done, /data-task-result/u, (0, proof_world_js_1.words)(done));
            strict_1.default.equal(await a.pieces(), '2/1');
        });
        const asked = async (other, reason) => {
            const task = a.page(hire.id);
            await w.clock(Date.now());
            await task.post(exchange_asks_world_js_1.TASK);
            const review = await task.post(exchange_asks_world_js_1.TASK, {
                taskStage: 'prepare',
                [input('other')]: other,
                [input('reason')]: reason,
            });
            return { task, review };
        };
        await t.test('a Large, and an empty reason, are refused before the yes, by name', async () => {
            const { review } = await asked(big, 'Broken');
            strict_1.default.match(review, /data-task-review-refusal><p>L-1 is “Large” and S-1 is “Small”\. Only one with the same Size can take its place/u, (0, proof_world_js_1.words)(review));
            const empty = await asked(s2, '');
            strict_1.default.doesNotMatch(empty.review, /name="preparedId"/u);
            strict_1.default.match(empty.review, /Reason/u);
            strict_1.default.equal(await a.pieces(), '2/1');
        });
        const yes = async (other, reason) => {
            const { task, review } = await asked(other, reason);
            strict_1.default.match(review, /name="preparedId"/u, (0, proof_world_js_1.words)(review));
            const done = await task.post(exchange_asks_world_js_1.TASK, {
                taskStage: 'confirm',
                preparedId: (0, hire_correct_world_js_1.preparedId)(review),
            });
            strict_1.default.match(done, /data-task-result/u, (0, proof_world_js_1.words)(done));
            return { review: (0, proof_world_js_1.words)(review), done: (0, proof_world_js_1.words)(done) };
        };
        await t.test('read before the yes: the Swap, both trips and the stock; afterwards the reason stands on the page', async () => {
            const { review, done } = await yes(s2, 'The seal leaks');
            strict_1.default.match(review, /written down as one Swap record/u);
            strict_1.default.match(review, /This also changes records that follow/u);
            strict_1.default.match(review, /Trip \(Out\) for .* is planned/u);
            strict_1.default.match(review, /Trip \(Back\) for .* is planned/u);
            strict_1.default.match(review, /Comes back to stock: 1 EA/u);
            strict_1.default.match(done, /Trip \(Out\)/u);
            const [swap] = await a.swaps(hire.id);
            strict_1.default.equal(swap.trips.length, 2);
            strict_1.default.match((0, proof_world_js_1.words)(await a.page(hire.id).actions()), /S-2 took the place of S-1\. Reason: The seal leaks/u);
        });
        await t.test('the undo is read first too: which Swap is called off, how, and the way out', async () => {
            const [check] = await a.checks(hire.id);
            await w.move('custom_checks', check.recordId, 'in_order');
            const { review } = await yes(s1, 'The wrong one');
            strict_1.default.match(review, /puts back what the last exchange changed, so its Swap “[^”]+” is called off \(Take back\) and no new one is written\. If that exchange was carried out, finish the Swap/u);
            strict_1.default.match(review, /Trip \(Back\) .* is called off/u);
            const all = await a.swaps(hire.id);
            strict_1.default.deepEqual(all.map(({ state }) => state), ['taken_back']);
        });
    });
});
