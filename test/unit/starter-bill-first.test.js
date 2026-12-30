"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-FIRST-1: "The bill comes first" and "No orders" are more steps of the
 * starter, as data. A company takes them on purpose, gives them its own names,
 * and changes them afterwards; another business with other names for everything
 * takes the same steps.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_starter_js_1 = require("../../apps/web/src/customize-starter.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const starter_reeds_js_1 = require("../helpers/starter-reeds.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const SHOP = index_js_2.DISTRIBUTION_STARTER;
const BASE = ['purchase-orders', 'goods-receipts', 'supplier-bills'];
const WAYS = ['supplier-papers', 'paper-once', 'bill-first', 'no-orders'];
const ask = (starter, id, names = {}) => ({
    step: id,
    ...(0, index_js_1.starterNames)(starter.steps.find((step) => step.id === id)),
    ...names,
});
/** The steps that make what is bought, and nothing else. */
const bought = (starter) => {
    const shop = (0, starter_rounds_js_1.company)(starter);
    (0, starter_rounds_js_1.takeAll)(shop, starter.steps.map(({ id }) => id).filter((id) => !BASE.includes(id)));
    return shop;
};
const take = (shop, ...asked) => {
    const set = shop.draft(asked);
    strict_1.default.ok('change' in set, JSON.stringify(set));
    shop.put(set.change);
    return set.change;
};
/** What each action of the papers does, by its name. */
const lists = (shop, papers) => Object.fromEntries(shop.design().stateMachines
    .find(({ entity }) => entity.targetId.endsWith(`.custom_${papers}`))
    .transitions.flatMap(({ label, linkedSteps }) => linkedSteps ? [[label, linkedSteps.length]] : []));
for (const [what, starter, names, papers] of [
    ['under the starter’s own names', SHOP, {}, 'supplier_papers'],
    [
        'under names a person gives them',
        SHOP,
        { name: 'Letters from suppliers' },
        'letters_from_suppliers',
    ],
    ['in a business of other names', starter_reeds_js_1.REEDS, {}, 'grower_letters'],
])
    (0, node_test_1.default)(`both ways of buying, ${what}`, () => {
        const shop = bought(starter);
        // Offered, and taken for nobody.
        strict_1.default.equal(shop.state('supplier-papers'), 'open');
        strict_1.default.ok(!shop.ticked().some(({ id }) => WAYS.includes(id)));
        const named = ask(starter, 'supplier-papers', names);
        const set = shop.draft([named]);
        strict_1.default.ok('change' in set, JSON.stringify(set));
        // Saved and not approved yet, it is known as this step under this name.
        shop.changes.push({ patchId: 'saved', change: set.change, live: false });
        const saved = shop
            .progress()
            .steps.find(({ id }) => id === 'supplier-papers');
        strict_1.default.deepEqual([saved.state, saved.names.name], ['saved', named.name]);
        shop.changes.pop();
        shop.put(set.change);
        take(shop, ask(starter, 'bill-first'), ask(starter, 'no-orders'));
        take(shop, ask(starter, 'paper-once'));
        strict_1.default.deepEqual(WAYS.map((id) => shop.state(id)), WAYS.map(() => 'live'));
        strict_1.default.deepEqual(lists(shop, papers), {
            'Book it': 9,
            'Book without an order': 7,
        });
        const compiled = (0, line_totals_fixture_js_1.compileRental)(shop.design(), (0, index_js_1.customPermissionBindings)(shop.design()));
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify('diagnostics' in compiled && compiled.diagnostics));
    });
(0, node_test_1.default)('a taken name is refused, and a company may change what it took', () => {
    const shop = bought(starter_reeds_js_1.REEDS);
    const taken = shop.draft([
        ask(starter_reeds_js_1.REEDS, 'supplier-papers', { name: 'Reed carts' }),
    ]);
    strict_1.default.match('refusal' in taken ? taken.refusal : '', /already used/u);
    take(shop, ask(starter_reeds_js_1.REEDS, 'supplier-papers'));
    take(shop, ask(starter_reeds_js_1.REEDS, 'bill-first'));
    // The list ends at the drafted bill, for a company whose bills need a yes.
    const operation = (local) => `northstar.app:operation.custom_${local}`;
    strict_1.default.ok((0, part_for_record_designs_js_1.changed)(shop.design(), {
        kind: 'addLinkedStep',
        entity: 'northstar.app:entity.custom_grower_letters',
        action: 'Book it',
        operation: operation('grower_notes_action_issue'),
        madeBy: operation('reed_carts_grower_notes_generate'),
        remove: true,
    }));
});
(0, node_test_1.default)('they are offered with no tick, and closed in the signed-in Builder', () => {
    const shop = bought(starter_reeds_js_1.REEDS);
    const page = () => (0, customize_starter_js_1.starterSections)([{ ...starter_reeds_js_1.REEDS, steps: shop.progress().steps }]);
    strict_1.default.match(page(), /Every step is live/u);
    strict_1.default.match(page(), /name="step:supplier-papers" value="yes"> Grower letters<\/label> \(another way of working/u);
    // Once a company took the papers, that none is taken twice is ticked; which
    // way they go is the company's to say.
    take(shop, ask(starter_reeds_js_1.REEDS, 'supplier-papers'));
    strict_1.default.match(page(), /name="step:paper-once" value="yes" checked>/u);
    strict_1.default.match(page(), /name="step:bill-first" value="yes">/u);
    strict_1.default.match(page(), /name="name:no-orders"[^>]*value="Reeds brought along"/u);
    strict_1.default.match(page(), /Name of the bills <input name="second:no-orders"/u);
    strict_1.default.ok(!(0, index_js_1.builderStarter)(SHOP).steps.some(({ id }) => WAYS.includes(id)));
});
