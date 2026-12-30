"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const moving_over_world_js_1 = require("../helpers/moving-over-world.js");
(0, node_test_1.default)('p', { timeout: 900000 }, async () => (0, moving_over_world_js_1.withMovingOver)('p', async (w) => {
    await w.books();
    await w.put('3000', 'owner_equity', 'Owner');
    const codes = Array.from({ length: 1499 }, (_, i) => String(70000 + i));
    await w.asOwner(`SELECT count(north_star_internal.ledger_put_account($1,gen_random_uuid(),c,'northstar.ledger:role.expense','Cost '||c,true)) FROM unnest($2::text[]) c`, [agent_world_js_1.COMPANY, codes]);
    const t0 = performance.now();
    const page = await w.brought(moving_over_world_js_1.JOURNAL, [['Account', 'Debit', 'Credit'], ...codes.map((c) => [c, '1.00', '']), ['3000', '', '1,499.00']]);
    console.error(page.text.slice(0, 300));
    const t1 = performance.now();
    const done = await w.begun(moving_over_world_js_1.JOURNAL, page);
    console.error(done.text.slice(0, 300));
    const t2 = performance.now();
    const b = await w.back(moving_over_world_js_1.JOURNAL, page.jobId);
    console.error(b.text.slice(0, 200), Math.round(t1 - t0), Math.round(t2 - t1), Math.round(performance.now() - t2));
}));
