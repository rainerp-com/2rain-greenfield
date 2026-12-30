"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-680 (estimate 260 s)
/**
 * LINK-SET-LATER S3, C3: the record an exchange is written down as is for the
 * customer of its hire, for the exchange wrote him there. It never goes to
 * another one: what is billed from it would go with it. One that a person
 * typed may.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const link_later_exchange_js_1 = require("../helpers/link-later-exchange.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
(0, node_test_1.default)('the swap of a hire', { timeout: 1_200_000 }, () => (0, exchange_asks_world_js_1.withAsks)('link-later-exchange', async (w, a) => {
    const { runtime } = w.app;
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (actor, body) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
        gateway: runtime.linkChanges,
    });
    const oak = await w.party('Oak Hill');
    const hire = await a.agreed(a.pumps.s1);
    await hire.out();
    const { done } = await a.pressed(hire, a.pumps.s2, 'The seal leaks');
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const [swap] = await a.swaps(hire.id);
    const said = await pages.look(pages.ask(exchange_asks_steps_js_1.SWAP, 'customer', swap.id, oak));
    // Its two trips stand as well; the hire it is of is among the reasons.
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'made made from', JSON.stringify(said));
    strict_1.default.ok(said.kind === 'refused');
    strict_1.default.equal(said.rests.find(({ how }) => how === 'from')?.record?.recordId, hire.id);
    const typed = await w.create(exchange_asks_steps_js_1.SWAP, { name: 'By hand' }, { customer: await w.party('Maple Farm') });
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(exchange_asks_steps_js_1.SWAP, 'customer', typed, oak))), 'changed');
    // B2: out and back again, and no button bills it: an invoice typed by
    // hand would. Whoever had it owes 5 days at 90.00, 450.00.
    const other = await a.agreed(a.pumps.s3);
    await other.out();
    const at = pages.ask(exchange_asks_steps_js_1.HIRE, 'customer', other.id, oak);
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'out');
    await other.back();
    strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'used', 'use that nobody billed yet was taken for free');
}, link_later_exchange_js_1.SWAP_STEPS));
