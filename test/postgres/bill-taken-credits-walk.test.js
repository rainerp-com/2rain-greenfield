"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-478 (estimate 200 s)
/**
 * BILL-TAKEN-1, rounds 3 and 4, on PostgreSQL: a generated walk of ships,
 * returns, presses, issues, credits, voids and edits, also two at once, and
 * one of credits that stand in for each other, held against a plain model.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const taken_credit_walk_js_1 = require("../helpers/taken-credit-walk.js");
(0, node_test_1.default)('BILL-TAKEN-1: billed less credited is never more than was out, whatever the order', async (t) => {
    await (0, taken_credit_world_js_1.withCreditedBills)('bill-taken-credits-walk', async (company) => {
        await t.test('a generated walk bills exactly what is out, also with two at once', async (walked) => {
            const began = performance.now();
            const counts = { steps: 0, pairs: 0, refused: 0 };
            const answers = new Set();
            for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'stand-in']) {
                const name = `Walk ${String(seed)}`;
                await (0, taken_credit_walk_js_1.walkOrder)(company, seed, name, counts, answers);
            }
            walked.diagnostic(`${String(counts.steps)} steps, ${String(counts.pairs)} pairs at once, ${String(counts.refused)} refused, ${String(Math.round((performance.now() - began) / 1000))} s`);
            for (const answer of answers)
                walked.diagnostic(answer);
            strict_1.default.ok(![...answers].some((a) => /deadlock/iu.test(a)), 'two at once blocked each other');
            strict_1.default.ok(counts.pairs > 20 && counts.refused > 20);
        });
    });
});
