"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STARTER-2, what the first review found: a step is known whichever others
 * its change carries; what a company chose itself stays; two starters stand
 * beside each other; and a page that cannot read its changes says so.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const index_js_3 = require("../../packages/domain/src/starters/index.js");
const customize_starter_js_1 = require("../../apps/web/src/customize-starter.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const starter_counter_js_1 = require("../helpers/starter-counter.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const SHOP = index_js_3.DISTRIBUTION_STARTER;
const ORDERS = 'northstar.app:entity.custom_sales_orders';
const ask = (starter, ...ids) => ids.map((id) => ({
    step: id,
    ...(0, index_js_2.starterNames)(starter.steps.find((step) => step.id === id)),
}));
function take(shop, starter, ...ids) {
    const set = shop.draft(ask(starter, ...ids));
    strict_1.default.ok('change' in set, `${ids.join()}: ${JSON.stringify(set)}`);
    shop.put(set.change);
}
/** An order takes goods at their cost, so what brings them in comes first. */
const BUYS = ['purchase-orders', 'goods-receipts'];
const sells = (shop) => {
    for (const id of [...BUYS, 'sales-orders'])
        take(shop, SHOP, id);
};
const compiles = (shop, what) => {
    const compiled = (0, line_totals_fixture_js_1.compileRental)(shop.design(), (0, index_js_2.customPermissionBindings)(shop.design()));
    strict_1.default.equal(compiled.status, 'compiled', what + JSON.stringify('diagnostics' in compiled && compiled.diagnostics));
};
const stock = (shop) => {
    const found = (0, index_js_2.lineStockEditTargets)(shop.design()).find((one) => one.recordType === ORDERS);
    return {
        lines: found.lines,
        take: found.states.filter((one) => one.take).map((one) => one.label),
        moves: Object.fromEntries(found.moves.map(({ label, does }) => [label, does])),
        early: found.beforeApproval,
        waits: found.waits?.from,
    };
};
(0, node_test_1.default)('a step is known as live whichever other steps its change carried', () => {
    // What is live already, and what then goes into one change.
    const goes = [
        [[], ['purchase-orders']],
        [['purchase-orders'], ['goods-receipts', 'buying-list']],
        [
            [...BUYS, 'sales-orders'],
            ['customer-returns', 'supplier-bills'],
        ],
        [
            [...BUYS, 'sales-orders'],
            [
                'customer-payments',
                'list-price',
                'approve-changes',
                'over-limit',
                'billed-and-open',
                'customer-returns',
                'credit-notes',
            ],
        ],
        [
            [...BUYS, 'sales-orders', 'customer-returns', 'credit-notes'],
            ['supplier-bills', 'return-credit', 'customer-refunds'],
        ],
        [
            ['purchase-orders', 'goods-receipts'],
            ['sales-orders', 'supplier-bills', 'goods-back'],
        ],
        [
            [...BUYS, 'sales-orders'],
            ['supplier-bills', 'goods-back', 'hold-stock', 'papers'],
        ],
        [
            ['purchase-orders', 'goods-receipts', 'supplier-bills', 'goods-back'],
            ['sales-orders', 'supplier-payments', 'supplier-credits'],
        ],
    ];
    for (const [before, together] of goes) {
        const shop = (0, starter_rounds_js_1.company)(SHOP);
        for (const id of before)
            take(shop, SHOP, id);
        take(shop, SHOP, ...together);
        for (const id of [...before, ...together])
            strict_1.default.equal(shop.state(id), 'live', `${id} after ${together.join()}`);
        const named = shop.progress().steps;
        for (const id of [...before, ...together])
            strict_1.default.equal(named.find((step) => step.id === id).names.name, SHOP.steps.find((step) => step.id === id).name);
    }
    // What leans on the returns alone opens.
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    sells(shop);
    take(shop, SHOP, 'customer-returns');
    take(shop, SHOP, 'credit-notes');
    strict_1.default.equal(shop.state('return-credit'), 'open');
    strict_1.default.equal(shop.state('supplier-bills'), 'open');
});
const OWN_STAGE = {
    kind: 'extendLifecycle',
    entity: ORDERS,
    states: [{ label: 'Picking' }],
    transitions: [
        { label: 'Pick', from: 'Open', to: 'Picking' },
        { label: 'Finish', from: 'Picking', to: 'Closed' },
    ],
};
const THREE = ['hold-stock', 'approve-changes', 'over-limit', 'credit-limit'];
(0, node_test_1.default)('the stages a company takes goods at stay when stock is held', () => {
    const started = () => {
        const shop = (0, starter_rounds_js_1.company)(SHOP);
        sells(shop);
        return shop;
    };
    const { lines } = stock(started());
    for (const [what, takeIn, expected] of [
        ['chosen both', ['Open', 'Picking'], ['Open', 'Picking']],
        ['chosen its own alone', ['Picking'], ['Picking']],
        // It never chose: every stage but the three the starter named.
        ['never chosen', undefined, ['Open', 'Picking']],
    ])
        for (const order of [THREE, [THREE[1], THREE[2], THREE[0], THREE[3]]]) {
            const shop = started();
            shop.put({ ...OWN_STAGE, ...(takeIn && { stock: { lines, takeIn } }) });
            for (const id of order)
                take(shop, SHOP, id);
            const now = stock(shop);
            strict_1.default.deepEqual(now.take, expected, `${what}: ${order.join()}`);
            strict_1.default.equal(now.waits, 'Open', what);
            strict_1.default.deepEqual(now.moves, {
                Open: 'holds',
                'Open over the limit': 'holds',
                Close: 'releases',
                Cancel: 'releases',
                Change: 'releases',
                Pick: 'leaves',
                Finish: 'releases',
            }, what);
            strict_1.default.deepEqual(now.early.take, expected, what);
            compiles(shop, what);
        }
    // From where its lines wait stays as chosen, too.
    const shop = started();
    shop.put(OWN_STAGE);
    take(shop, SHOP, 'hold-stock');
    shop.put({
        kind: 'extendLifecycle',
        entity: ORDERS,
        states: [],
        transitions: [],
        stock: { lines, waitsFrom: 'Draft' },
    });
    take(shop, SHOP, 'approve-changes');
    strict_1.default.equal(stock(shop).waits, 'Draft');
});
(0, node_test_1.default)('an approval the company has on Open stays, and the steps go beside it', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    sells(shop);
    const { lines } = stock(shop);
    shop.put({
        kind: 'extendLifecycle',
        entity: ORDERS,
        states: [],
        transitions: [],
        stock: { lines, takeIn: ['Open'] },
    });
    shop.put({ kind: 'requireApproval', entity: ORDERS, action: 'Open' });
    take(shop, SHOP, 'hold-stock');
    take(shop, SHOP, 'approve-changes');
    const approved = shop.design().stateMachines
        .find((one) => one.entity.targetId === ORDERS)
        .transitions.filter((one) => one.approval)
        .map((one) => one.label);
    strict_1.default.deepEqual(approved, ['Open', 'Change']);
    // Nothing is held and nothing leaves before that approval.
    strict_1.default.deepEqual(stock(shop).early, { take: [], hold: [] });
    strict_1.default.deepEqual(stock(shop).take, ['Open']);
    // A second way to open would go round it: the person is told what to do.
    const over = shop.draft(ask(SHOP, 'over-limit'));
    strict_1.default.match(over.refusal, /“Open” needs an approval here, and “Open over the limit” would go round it\. Leave this step out, or first add the action/u);
    take(shop, SHOP, 'credit-limit');
    compiles(shop, 'an approval on Open');
});
(0, node_test_1.default)('two starters stand beside each other, each with its own steps', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    (0, starter_rounds_js_1.takeAll)(shop);
    const shopSteps = () => shop.progress().steps;
    const counter = (0, starter_rounds_js_1.company)(starter_counter_js_1.COUNTER, shop.design());
    counter.changes.push(...shop.changes);
    strict_1.default.deepEqual(counter.progress().steps.map(({ id, state }) => [id, state]), starter_counter_js_1.COUNTER.steps.map(({ id }) => [
        id,
        id === 'sales-orders' ? 'open' : 'closed',
    ]), 'nothing of the first reads as the second');
    for (let round = 0; counter.ticked().length; round += 1) {
        strict_1.default.ok(round < 6, JSON.stringify(counter.states()));
        const asked = counter
            .ticked()
            .map((step) => ({ step: step.id, ...step.names }));
        if (asked.some(({ step }) => step === 'credit-notes'))
            strict_1.default.match(JSON.stringify(counter.draft(asked.map((one) => (one.prefix ? { ...one, prefix: 'CN' } : one)))), /Money off: The number prefix CN is already used in this app\./u);
        const set = counter.draft(asked);
        strict_1.default.ok('change' in set, JSON.stringify(set));
        counter.put(set.change);
    }
    strict_1.default.ok(Object.values(counter.states()).every((state) => state === 'live'));
    const papers = counter.design().documentTemplateRevisions.map((one) => one.label);
    strict_1.default.ok(papers.includes('Packing slip'));
    strict_1.default.ok(papers.includes('Repair ticket'));
    compiles(counter, 'two starters');
    // The first is as it was, and the page shows both.
    shop.changes.push(...counter.changes.slice(shop.changes.length));
    const after = (0, starter_rounds_js_1.company)(SHOP, counter.design());
    after.changes.push(...shop.changes);
    strict_1.default.deepEqual(after.progress().steps, shopSteps());
    const page = (0, customize_starter_js_1.starterSections)([
        [SHOP, after],
        [starter_counter_js_1.COUNTER, counter],
    ].map(([starter, at]) => ({
        id: starter.id,
        label: starter.label,
        description: starter.description,
        steps: at.progress().steps,
    })));
    strict_1.default.deepEqual([...page.matchAll(/data-starter-id="([^"]+)"/gu)].map((one) => one[1]), ['distribution', 'counter']);
    strict_1.default.equal([...page.matchAll(/data-starter-state="live"/gu)].length, Object.keys(shop.states()).length + starter_counter_js_1.COUNTER.steps.length);
});
(0, node_test_1.default)('a stage of the company’s own before Open: the refusal says what to choose, and where', () => {
    const own = (transitions) => {
        const shop = (0, starter_rounds_js_1.company)(SHOP);
        sells(shop);
        shop.put({
            kind: 'extendLifecycle',
            entity: ORDERS,
            states: [{ label: 'Checked' }],
            transitions,
        });
        return shop;
    };
    const refused = (shop) => shop.draft(ask(SHOP, 'hold-stock')).refusal;
    const asked = own([
        { label: 'Check', from: 'Draft', to: 'Checked' },
        { label: 'Uncheck', from: 'Checked', to: 'Draft' },
    ]);
    strict_1.default.equal(refused(asked), 'Hold stock for open lines: First choose the stages where goods are taken, under “How Sales orders holds stock for its Order lines” on the Customize page: at Checked nothing would be held for them yet.');
    // Chosen there, the step goes, and the choice stays.
    asked.put({
        kind: 'extendLifecycle',
        entity: ORDERS,
        states: [],
        transitions: [],
        stock: { lines: stock(asked).lines, takeIn: ['Open'] },
    });
    take(asked, SHOP, 'hold-stock');
    strict_1.default.deepEqual(stock(asked).take, ['Open']);
    compiles(asked, 'a stage before Open');
    // Where another way leads into Open, it is that way that has to hold.
    strict_1.default.match(refused(own([
        { label: 'Check', from: 'Draft', to: 'Checked' },
        { label: 'Agree', from: 'Checked', to: 'Open' },
    ])), /Name a move on that way.* Say so under “How Sales orders holds stock for its Order lines” on the Customize page, then take this step\.$/u);
});
(0, node_test_1.default)('drafts that wait do not make the page work the steps out again', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    sells(shop);
    const { lines } = stock(shop);
    // One step cannot be drafted here at all; that is found out once, too.
    shop.put({
        kind: 'extendLifecycle',
        entity: ORDERS,
        states: [],
        transitions: [],
        stock: { lines, takeIn: ['Open'] },
    });
    shop.put({ kind: 'requireApproval', entity: ORDERS, action: 'Open' });
    const live = [...shop.changes];
    const set = shop.draft(ask(SHOP, 'papers'));
    strict_1.default.ok('change' in set);
    const design = shop.design();
    shop.put(set.change);
    const { change } = shop.changes.at(-1);
    const opened = (drafts) => {
        // Every change put on the design and every look at a part reads this.
        let reads = 0;
        const { stateMachines, ...rest } = design;
        const counted = Object.defineProperty({ ...rest }, 'stateMachines', {
            enumerable: true,
            get: () => {
                reads += 1;
                return stateMachines;
            },
        });
        const now = (0, starter_rounds_js_1.company)(SHOP, counted);
        now.changes.push(...live, ...Array.from({ length: drafts }, (_, index) => ({
            patchId: `draft-${String(index)}`,
            // Each is read from the database: another object of the same content.
            change: structuredClone(change),
            live: false,
        })));
        const { steps } = now.progress();
        return { reads, states: steps.map(({ id, state }) => [id, state]) };
    };
    const one = opened(1);
    strict_1.default.ok(one.reads > 5, String(one.reads));
    strict_1.default.ok(one.states.some(([id, state]) => id === 'papers' && state === 'saved'));
    strict_1.default.deepEqual(opened(20), one, 'the drafts are not free');
});
(0, node_test_1.default)('the design after every step is far inside the limit', () => {
    const shop = (0, starter_rounds_js_1.company)(SHOP);
    (0, starter_rounds_js_1.takeAll)(shop);
    // BILL-FIRST-1: and both other ways of buying.
    take(shop, SHOP, 'supplier-papers');
    take(shop, SHOP, 'bill-first', 'no-orders');
    take(shop, SHOP, 'paper-once');
    const bytes = (0, helpers_js_1.normalizedBytes)(shop.design()).byteLength;
    const limit = index_js_1.STRUCTURAL_LIMITS_V0.maximumNormalizedBytes;
    console.log(`# the design after ${String(SHOP.steps.length)} steps: ${String(bytes)} of ${String(limit)} bytes`);
    strict_1.default.ok(bytes < limit / 2, String(bytes));
});
(0, node_test_1.default)('a page that cannot read its changes says so and offers no step', () => {
    const page = (0, customize_starter_js_1.starterSections)('unreadable');
    strict_1.default.match(page, /cannot be read now/u);
    strict_1.default.doesNotMatch(page, /<form/u);
});
