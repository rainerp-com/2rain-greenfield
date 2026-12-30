"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-706 (estimate 85 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const said_account_world_js_1 = require("../helpers/said-account-world.js");
// BILL-ACCOUNT-1, review round 1 (ADR-0094 point 9): who saves a line takes the
// line and then the header. An issue that took a line after the header would meet
// them in a deadlock.
(0, node_test_1.default)('a bill is issued while somebody holds one of its lines', async () => {
    await (0, said_account_world_js_1.saidAccountWorld)('line-accounts-saving', async (w) => {
        const owner = await w.company();
        const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850', account: '6050' },
        ]);
        strict_1.default.equal(await w.whileSaving(bill.recordId, await bill.reviewed()), 'succeeded', 'the issue takes a line after the header');
        strict_1.default.deepEqual(await w.byAccount(owner), {
            '2000': -85_000,
            '6050': 85_000,
        });
    }, 'plain');
});
