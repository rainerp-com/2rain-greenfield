"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STARTER-2: the steps made of parts, taken in rounds on one application by
 * the functions behind the forms, for two trades; what is recognised as live,
 * what is refused, and what an older starter reads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const customize_starter_js_1 = require("../../apps/web/src/customize-starter.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const starter_repair_shop_js_1 = require("../helpers/starter-repair-shop.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const SHOP = index_js_2.DISTRIBUTION_STARTER;
const PARTS = SHOP.steps.filter((step) => step.kind === 'parts');
const ask = (starter, ...ids) => ids.map((id) => ({
    step: id,
    ...(0, index_js_1.starterNames)(starter.steps.find((step) => step.id === id)),
}));
const refusal = (set) => set.refusal ?? '';
for (const [trade, starter] of [
    ['a distributor', SHOP],
    ['a repair shop with a counter', starter_repair_shop_js_1.REPAIR_SHOP],
])
    (0, node_test_1.default)(`${trade}: every step goes live in six changes, and it compiles`, () => {
        const shop = (0, starter_rounds_js_1.company)(starter);
        const rounds = (0, starter_rounds_js_1.takeAll)(shop);
        strict_1.default.equal(rounds.length, 6, JSON.stringify(rounds));
        strict_1.default.deepEqual(rounds.at(-1), ['credit-limit'], 'reviewed by itself');
        strict_1.default.deepEqual(Object.entries(shop.states()).filter(([, state]) => state !== 'live'), []);
        const compiled = (0, line_totals_fixture_js_1.compileRental)(shop.design(), (0, index_js_3.customPermissionBindings)(shop.design()));
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify('diagnostics' in compiled ? compiled.diagnostics : ''));
        // Nothing is left, so nothing can be sent again.
        for (const step of starter.steps.filter(({ id }) => id in shop.states()))
            strict_1.default.match(refusal(shop.draft(ask(starter, step.id))), /already live|is not part|already used/u, step.id);
    });
(0, node_test_1.default)('a company with the older starter reads its steps as before and is offered only the new ones', () => {
    const old = (0, starter_rounds_js_1.company)((0, index_js_1.builderStarter)(SHOP));
    (0, starter_rounds_js_1.takeAll)(old);
    const names = old.progress().steps;
    const now = (0, starter_rounds_js_1.company)(SHOP, old.design());
    now.changes.push(...old.changes);
    const steps = now.progress().steps;
    strict_1.default.deepEqual(steps.slice(0, 6).map(({ id, state, names: given }) => [id, state, given]), names.map(({ id, names: given }) => [id, 'live', given]));
    strict_1.default.deepEqual(now.ticked().map(({ id }) => id), PARTS.filter((step) => step.kind === 'parts' &&
        !step.alone &&
        !step.choice &&
        step.needs.every((id) => (0, index_js_1.builderStarter)(SHOP).steps.some((s) => s.id === id))).map(({ id }) => id));
    (0, starter_rounds_js_1.takeAll)(now);
    strict_1.default.ok(Object.values(now.states()).every((state) => state === 'live'));
});
(0, node_test_1.default)('each step can be left out, and only what leans on it stays closed', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    (0, starter_rounds_js_1.takeAll)(shop, [
        'hold-stock',
        'credit-notes',
        'goods-back',
        'papers',
        'today',
        'credit-limit',
    ]);
    strict_1.default.deepEqual(Object.entries(shop.states()).filter(([, state]) => state !== 'live'), [
        ['hold-stock', 'open'],
        ['credit-limit', 'open'],
        ['credit-notes', 'open'],
        ['return-credit', 'closed'],
        ['customer-refunds', 'closed'],
        ['goods-back', 'open'],
        ['supplier-credits', 'closed'],
        ['papers', 'open'],
        ['today', 'open'],
    ]);
});
(0, node_test_1.default)('the credit limit alone stops; the way over it has to come first', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    for (const id of [
        'purchase-orders',
        'goods-receipts',
        'sales-orders',
        'credit-limit',
    ]) {
        const set = shop.draft(ask(SHOP, id));
        strict_1.default.ok('change' in set, refusal(set));
        shop.put(set.change);
    }
    strict_1.default.equal(shop.state('credit-limit'), 'live');
    strict_1.default.equal(shop.state('over-limit'), 'passed');
    strict_1.default.match(refusal(shop.draft(ask(SHOP, 'over-limit'))), /has to come before Stop at the customer’s credit limit, which is live/u);
});
(0, node_test_1.default)('what cannot be taken together or yet is refused in words', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    strict_1.default.match(refusal(shop.draft(ask(SHOP, 'purchase-orders', 'hold-stock'))), /Hold stock for open lines: Not open yet\. Opens once Purchase orders and Sales orders are live/u);
    // An order takes goods at their cost; nothing here brings any in at one yet.
    strict_1.default.match(refusal(shop.draft(ask(SHOP, 'purchase-orders', 'sales-orders'))), /Sales orders: Not open yet\. Opens once Goods receipts is live/u);
    strict_1.default.match(refusal(shop.draft([])), /Tick at least one step/u);
    strict_1.default.match(refusal(shop.draft(ask(SHOP, 'sales-orders', 'sales-orders'))), /asked for twice/u);
    for (const id of ['purchase-orders', 'goods-receipts', 'sales-orders']) {
        const set = shop.draft(ask(SHOP, id));
        strict_1.default.ok('change' in set, refusal(set));
        shop.put(set.change);
    }
    strict_1.default.match(refusal(shop.draft(ask(SHOP, 'list-price', 'credit-limit'))), /is reviewed by itself/u);
    strict_1.default.match(refusal(shop.draft([{ step: 'list-price', name: 'Another name' }])), /has no names to change/u);
    strict_1.default.match(refusal(shop.draft([{ step: 'unknown', name: 'x' }])), /not part of the starter app/u);
});
(0, node_test_1.default)('a draft that waits is shown on its steps, and a renamed credit note is known', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    (0, starter_rounds_js_1.takeAll)(shop, PARTS.map(({ id }) => id));
    const set = shop.draft([
        ...ask(SHOP, 'papers'),
        {
            step: 'credit-notes',
            name: 'Money off',
            second: 'Money off uses',
            prefix: 'MO',
        },
    ]);
    strict_1.default.ok('change' in set, refusal(set));
    // Sent twice it is the same change, so it is recorded once.
    strict_1.default.deepEqual(shop.draft(ask(SHOP, 'papers', 'list-price')), shop.draft(ask(SHOP, 'papers', 'list-price')));
    const design = shop.design();
    shop.put(set.change);
    const recorded = shop.changes.pop();
    const waiting = (0, starter_rounds_js_1.company)(SHOP, design);
    waiting.changes.push(...shop.changes, { ...recorded, live: false });
    strict_1.default.equal(waiting.state('papers'), 'saved');
    strict_1.default.equal(waiting.state('credit-notes'), 'saved');
    strict_1.default.equal(waiting.state('today'), 'open');
    shop.changes.push(recorded);
    const known = shop.progress().steps.find((one) => one.id === 'credit-notes');
    strict_1.default.equal(known.state, 'live');
    strict_1.default.equal(known.names.name, 'Money off');
    // The payment of those invoices is still the payment, not the credit.
    const paid = shop
        .progress()
        .steps.find((one) => one.id === 'customer-payments');
    strict_1.default.equal(paid.names.name, 'Customer payments');
    (0, starter_rounds_js_1.takeAll)(shop);
    strict_1.default.equal(shop.state('return-credit'), 'live');
});
(0, node_test_1.default)('the form sends ticks and names only', () => {
    strict_1.default.deepEqual((0, customize_starter_js_1.starterSubmission)({
        action: 'starter',
        'step:papers': 'yes',
        'step:today': 'no',
        'step:credit-notes': 'yes',
        'name:credit-notes': 'Credits',
        'second:credit-notes': 'Credit uses',
        'prefix:credit-notes': 'CR',
        'creditRole:credit-notes': 'northstar.ledger:role.cash',
    }), [
        { step: 'papers' },
        {
            step: 'credit-notes',
            name: 'Credits',
            second: 'Credit uses',
            prefix: 'CR',
        },
    ]);
});
(0, node_test_1.default)('no step says what it does not do: the words name the trade’s own records', () => {
    for (const step of PARTS)
        strict_1.default.ok(step.about.length > 40, step.id);
    const repair = starter_repair_shop_js_1.REPAIR_SHOP.steps.filter((step) => step.kind === 'parts');
    strict_1.default.doesNotMatch(repair.map((step) => step.about + step.name).join(' '), /Sales orders|Purchase orders|Customer invoices|Supplier bills/u);
});
