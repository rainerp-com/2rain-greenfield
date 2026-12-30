"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** APP-SIZE-1, cure 3: a worker's hold on a review it is preparing. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const review_claim_js_1 = require("../../packages/postgres-provider/src/review-claim.js");
function clock() {
    let tick = () => undefined;
    const state = { stopped: false };
    return {
        state,
        pass: async () => {
            if (!state.stopped)
                tick();
            await new Promise((resolve) => setImmediate(resolve));
        },
        repeat: (run) => {
            tick = run;
            return () => {
                state.stopped = true;
            };
        },
    };
}
(0, node_test_1.default)('a claim is renewed while the work goes on, and not once it is over', async () => {
    const time = clock();
    let asked = 0;
    const claim = (0, review_claim_js_1.holdReviewClaim)(async () => {
        asked += 1;
        return true;
    }, time.repeat);
    await time.pass();
    await time.pass();
    strict_1.default.equal(asked, 2);
    strict_1.default.equal(await claim.held(), true);
    await claim.release();
    await time.pass();
    strict_1.default.equal(asked, 3);
});
(0, node_test_1.default)('a claim that is gone stays gone, whatever is answered later', async () => {
    const time = clock();
    const answers = [true, false, true];
    const claim = (0, review_claim_js_1.holdReviewClaim)(async () => answers.shift() ?? true, time.repeat);
    await time.pass();
    strict_1.default.equal(await claim.held(), false);
    strict_1.default.equal(await claim.held(), false);
    strict_1.default.equal(answers.length, 1, 'it was asked for again');
});
(0, node_test_1.default)('the end waits for the renewal that is under way; one that could not be asked decides nothing', async () => {
    const time = clock();
    let answer = () => undefined;
    const claim = (0, review_claim_js_1.holdReviewClaim)(() => new Promise((resolve) => (answer = resolve)), time.repeat);
    await time.pass();
    let over = false;
    const release = claim.release().then(() => (over = true));
    await new Promise((resolve) => setImmediate(resolve));
    strict_1.default.equal(over, false, 'marked beside a renewal');
    answer(true);
    await release;
    let failing = true;
    const other = (0, review_claim_js_1.holdReviewClaim)(async () => {
        if (failing)
            throw new Error('connection lost');
        return true;
    }, clock().repeat);
    await strict_1.default.rejects(other.held(), /connection lost/u);
    failing = false;
    strict_1.default.equal(await other.held(), true);
});
