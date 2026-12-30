"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAIRS-1: which parts of Customize refuse to work together. The list of parts
 * is complete, every pair has its answer in both orders, and each sentence an
 * owner is refused with is still the one that is said. The pairs that work are
 * tried in `part-pairs-1..10`; docs/execution/packets/PAIRS-1-list.md explains
 * the refusals.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const part_pairs_parts_js_1 = require("../helpers/part-pairs-parts.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const part_pairs_sets_js_1 = require("../helpers/part-pairs-sets.js");
(0, node_test_1.default)('every change kind is a part, or says why it is none', () => {
    const named = new Set(part_pairs_parts_js_1.PARTS.flatMap(({ kinds }) => kinds));
    strict_1.default.deepEqual(index_js_1.CUSTOMIZATION_PATCH_KINDS.filter((kind) => !named.has(kind) && !(kind in part_pairs_parts_js_1.NO_PART)), [], 'add a part to test/helpers/part-pairs-parts.ts');
    strict_1.default.deepEqual(Object.keys(part_pairs_parts_js_1.NO_PART).filter((kind) => named.has(kind)), []);
    strict_1.default.equal(new Set(part_pairs_parts_js_1.PARTS.map(({ id }) => id)).size, part_pairs_parts_js_1.PARTS.length);
});
const key = (first, second) => `${first} > ${second}`;
(0, node_test_1.default)('every two parts have an answer, whichever comes first', () => {
    const answered = (0, part_pairs_sets_js_1.answeredOrders)(part_pairs_sets_js_1.RATCHET);
    const open = part_pairs_parts_js_1.PARTS.flatMap((a) => part_pairs_parts_js_1.PARTS.filter((b) => b !== a && typeof (0, part_pairs_run_js_1.orderOf)(a, b) !== 'string')
        .map((b) => key(a.id, b.id))
        .filter((pair) => !answered.has(pair)));
    strict_1.default.deepEqual(open, [], 'a new part is tried with every other one: node --import tsx test/helpers/part-pairs-generate.ts');
});
(0, node_test_1.default)('two parts that go together are found when they stop', () => {
    // The control takes the connection between these two away.
    strict_1.default.equal((0, part_pairs_sets_js_1.setSays)([
        'stage.plain',
        'count.delivered',
        'view.metric',
        'raise.once',
        'books.bill',
        'raise.bill',
    ]), null);
});
(0, node_test_1.default)('no two parts crash', () => {
    strict_1.default.deepEqual(part_pairs_sets_js_1.RATCHET.refused.filter(({ where }) => !['form', 'saved', 'compiler'].includes(where)), []);
});
(0, node_test_1.default)('each refusal still says what the list says', async (t) => {
    // One pair for each part that is refused and each sentence.
    const seen = new Set();
    for (const { first, second, at, where, says } of part_pairs_sets_js_1.RATCHET.refused) {
        const same = `${(0, part_pairs_run_js_1.partOf)(at).id}|${says}`;
        const said = says.replaceAll(/custom_\w+|“[^”]+”/gu, '');
        if (seen.has(same) || seen.has(said))
            continue;
        seen.add(same).add(said);
        await t.test(`${first}, then ${second}`, () => {
            strict_1.default.deepEqual((0, part_pairs_sets_js_1.pairSays)(first, second), { where, at, says }, 'they work now, or say something else: generate the list again');
        });
    }
});
/**
 * PAIRS-FIX-1: a refusal is a sentence somebody without the code can act on.
 * It says what to do, and holds no rule code, ID or word of the engines.
 */
(0, node_test_1.default)('every refusal of the list is in plain words and says what to do', () => {
    const engine = /northstar\.|undefined|NOT OFFERED|BILLING_|\b[a-z]+\.[a-zA-Z]+\b|capability|posting seat|transition|\bguard\b|\bbind\b|binding|predicate|operand|component|lifecycle block|unique ID|declares?\b/iu;
    const act = /\b(?:take|choose|leave|let|set|put|use|give|add|remove|keep|bill|credit|total|first|change|name|say|say|call|retire|press)\b/iu;
    const words = (says) => says.replace(/^[A-Z][A-Z_]+: /u, '');
    strict_1.default.deepEqual(part_pairs_sets_js_1.RATCHET.refused
        .map((one) => ({ ...one, says: words(one.says) }))
        .filter(({ says }) => engine.test(says) || !act.test(says))
        .map(({ first, second, says }) => `${first}, then ${second}: ${says}`), []);
});
/** Refused in one order only, and the reason a person gives for it. */
const ONE_WAY = [
    [
        /a rule covers every action there is when it is made/u,
        'A rule that waits is made over the actions there are. A new one would walk around it, so it is refused; made first, it is covered.',
    ],
    [
        /and the customer signature “[^”]+”: take one|^CUSTOMIZE_SIGNATURE_CONFLICT: The signature “[^”]+” was ended/u,
        'A signature that was ended leaves the record free. One that stands does not.',
    ],
    [
        /^A list of steps hands over or takes back first/u,
        'A list of steps has one order, and the sentence says how to reach it.',
    ],
    [
        /^CUSTOMIZE_LINE_STOCK_INVALID: These lines already take stock/u,
        'The change must repeat what the lines do already; the form does.',
    ],
    [
        /Use the form “Sales tax” in Customize, which turns both on in one change\.$/u,
        'A credit form on a taxed invoice taxes its credits itself. Where the credits stand first, tax goes on both in one change, as the form does.',
    ],
];
(0, node_test_1.default)('what works in one order is refused in the other only for a named reason', () => {
    const refused = new Set(part_pairs_sets_js_1.RATCHET.refused.map((r) => key(r.first, r.second)));
    const unnamed = part_pairs_sets_js_1.RATCHET.refused.filter(({ first, second, says }) => typeof (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(second), (0, part_pairs_run_js_1.partOf)(first)) !== 'string' &&
        !refused.has(key(second, first)) &&
        !ONE_WAY.some(([reason]) => reason.test(says)));
    strict_1.default.deepEqual(unnamed.map((r) => `${r.first}, then ${r.second}: ${r.says}`), []);
});
