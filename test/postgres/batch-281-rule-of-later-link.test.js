"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-832 (estimate 120 s)
/**
 * BATCH-281: ROLE-LINE-1 where it meets LINK-SET-LATER-S3. An offer names its
 * product and says its name; a rule compares the two. Whoever may read items
 * changes the product later, and the rule reads the product that is named from
 * now on. A role of one company that sees items by the tick alone, or not at
 * all, does not change it, and no rule tells them what the other product is.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const role_line_world_js_1 = require("../helpers/role-line-world.js");
(0, node_test_1.default)('BATCH-281: a rule reads the record a link names from now on, by the tick of whoever changes it', { timeout: 600_000 }, async () => {
    const w = await (0, role_line_world_js_1.lineWorld)('batch-281-later-link', [
        (0, link_later_change_js_1.mayChange)(role_line_world_js_1.OFFER, ['product']),
    ]);
    try {
        const item = (sku, name) => w.sharedOne('item', {
            item_sku: sku,
            item_name: name,
            item_base_unit: 'EA',
        });
        const [twin, hose] = [
            await item('PUMP-8', 'Fuel pump'),
            await item('HOSE-2', 'Water hose'),
        ];
        const pages = (0, link_later_world_js_1.linkLaterPages)({
            run: (actor, body) => w.world.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
            gateway: w.world.runtime.linkChanges,
        });
        const offer = () => w.made(role_line_world_js_1.OFFER, { name: 'Offer', item_said: 'Fuel pump' }, { product: w.pump });
        const change = (who, id, to) => pages
            .change(pages.ask(role_line_world_js_1.OFFER, 'product', id, to, role_line_world_js_1.COMPANY), who.actor)
            .then((answer) => answer.kind === 'refused'
            ? (answer.sentence ?? answer.reason)
            : answer.kind, (error) => error.message);
        /** The product it names now, as its own page says. */
        const product = async (id) => {
            const seen = await pages.look(pages.ask(role_line_world_js_1.OFFER, 'product', id, undefined, role_line_world_js_1.COMPANY));
            return seen.about?.from?.recordId;
        };
        const RULE = /That is not the name of this product\./u;
        const [owners, his, not] = [await offer(), await offer(), await offer()];
        strict_1.default.match(await change(w.ana, owners, hose), RULE);
        strict_1.default.equal(await change(w.ana, owners, twin), 'changed');
        await w.benHolds({ company: null, names: ['item'] });
        strict_1.default.match(await change(w.ben, his, hose), RULE);
        strict_1.default.equal(await change(w.ben, his, twin), 'changed', 'the rule does not read the product that is named now');
        for (const ticks of [['items'], []]) {
            await w.benHolds({ company: role_line_world_js_1.COMPANY, ticks });
            for (const to of [hose, twin]) {
                const said = await change(w.ben, not, to);
                strict_1.default.notEqual(said, 'changed');
                strict_1.default.doesNotMatch(said, RULE, 'the rule tells what he may not see');
            }
        }
        strict_1.default.deepEqual([await product(owners), await product(his), await product(not)], [twin, twin, w.pump]);
    }
    finally {
        await w.close();
    }
});
