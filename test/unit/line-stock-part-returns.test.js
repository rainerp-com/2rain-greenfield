"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const PARTS = { noun: 'parts' };
const RETURN = 'custom_repair_order_lines_stock_return';
const rows = (a, key) => (a[key] ?? []);
const operation = (a, local) => rows(a, 'operations').find((o) => o.operationId === `${line_stock_fixture_js_1.NS}:operation.custom_${local}`);
const authored = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? '' : result));
    return result.authored;
};
const postingOf = (a) => operation(a, 'repair_order_lines_stock_return_put_back')
    .documentPosting;
(0, node_test_1.default)('RETURN-PART-2: a new design and one its owner upgrades put back parts alike', () => {
    const fresh = authored([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true }),
    ]);
    const before = authored([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]);
    const upgraded = authored([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS),
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true }),
    ]);
    strict_1.default.equal(postingOf(before).bindingVersion, 'documentStock/v3');
    strict_1.default.equal(postingOf(before).lines, undefined);
    for (const design of [fresh, upgraded]) {
        const posting = postingOf(design);
        strict_1.default.equal(posting.bindingVersion, 'documentStock/v7');
        strict_1.default.deepEqual(posting.lines, {
            entity: `${line_stock_fixture_js_1.NS}:entity.${RETURN}_lines`,
            relation: `${line_stock_fixture_js_1.NS}:relation.${RETURN}_lines_parent`,
            originalLine: `${line_stock_fixture_js_1.NS}:relation.${RETURN}_lines_slip_line`,
            quantity: `${line_stock_fixture_js_1.NS}:field.${RETURN}_lines_quantity`,
            place: `${line_stock_fixture_js_1.NS}:relation.${RETURN}_lines_put_in`,
        });
    }
    strict_1.default.deepEqual(JSON.parse(JSON.stringify(upgraded)), JSON.parse(JSON.stringify(fresh)), 'an upgraded design differs from a new one');
});
(0, node_test_1.default)('RETURN-PART-2: a published design changes only by its owner’s own change', () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)];
    const published = authored(chain);
    // Any other change leaves its returns whole.
    const later = authored([
        ...chain,
        {
            kind: 'addField',
            entity: `${line_stock_fixture_js_1.NS}:entity.custom_repair_order`,
            field: { label: 'Remark', type: 'text' },
        },
    ]);
    strict_1.default.deepEqual(postingOf(later), postingOf(published));
    strict_1.default.equal(postingOf(later).bindingVersion, 'documentStock/v3');
    // Asking for anything else with it, or twice, is refused.
    for (const [what, extra] of [
        ['a hold', { hold: { on: [`${line_stock_fixture_js_1.NS}:operation.x`] } }],
        ['another costing', { costing: 'withCost' }],
        ['a cost link', { costObjectLink: 'record' }],
    ])
        strict_1.default.equal((0, line_stock_fixture_js_1.applyChainWithArrivals)([
            ...chain,
            (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true, ...extra }),
        ]).status, 'refused', `${what} came along with the upgrade`);
    const twice = (0, line_stock_fixture_js_1.applyChainWithArrivals)([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true }),
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true }),
    ]);
    strict_1.default.match(JSON.stringify(twice), /can already be put back/u);
});
(0, node_test_1.default)('RETURN-PART-2: both compile, through the ordinary customization compiler', async () => {
    for (const chain of [
        [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true })],
        [
            (0, line_stock_fixture_js_1.hostChange)(),
            (0, line_stock_fixture_js_1.lineStockMember)(PARTS),
            (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { partReturns: true }),
        ],
    ]) {
        const result = await (0, index_js_1.compileInSandbox)({
            acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
            base: (0, line_stock_fixture_js_1.baseWithArrivals)(),
            chain: chain.map(line_stock_fixture_js_1.parse).map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
            tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
        });
        strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 1500));
    }
});
const line = (quantity) => ({
    lineId: 'l1',
    lineNumber: 1,
    itemId: 'i1',
    item: 'Kit',
    baseUnit: 'EA',
    lineUnit: null,
    limit: null,
    stocked: true,
    direct: false,
    quantity,
});
const slip = (returnedQuantity, notAgain) => ({
    slipId: 's1',
    slipName: 'A/1',
    slipState: 'taken',
    returned: false,
    returnedQuantity,
    ...(notAgain !== undefined && { notAgain }),
    hostLineId: 'l1',
    itemId: 'i1',
    quantity: '7',
});
(0, node_test_1.default)('RETURN-PART-2: what is not sent again is no longer owed; the ordered quantity stays', () => {
    const owed = (quantity, back, notAgain) => {
        const [figure] = (0, line_stock_js_1.lineStockFigures)([line(quantity)], [slip(back, notAgain)]);
        return [
            figure.ordered,
            figure.taken,
            figure.putBack,
            figure.notAgain,
            figure.owed,
            figure.next,
        ];
    };
    strict_1.default.deepEqual(owed('7', '3'), ['7', '7', '3', undefined, '3', '3']);
    strict_1.default.deepEqual(owed('7', '3', '2'), ['7', '7', '3', '2', '1', '1']);
    strict_1.default.deepEqual(owed('7', '3', '3'), ['7', '7', '3', '3', '0', '0']);
    strict_1.default.deepEqual(owed('10', '3', '2'), ['10', '7', '3', '2', '4', '4']);
    // The order lowered by a person afterwards asks for nothing back.
    strict_1.default.deepEqual(owed('5', '3', '3'), ['5', '7', '3', '3', '0', '0']);
    // Goods out beyond the order are still to put back.
    strict_1.default.equal(owed('3', '2', '2')[4], '-2');
    strict_1.default.equal((0, line_stock_js_1.lineStockPosition)([line('7')], [slip('3', '3')]).settled, true, 'an order whose rest is not sent again is settled');
});
const ORDER = `${line_stock_fixture_js_1.NS}:entity.custom_order`;
const orderChoice = (over = {}) => ({
    linesLabel: 'Goods',
    valueLabel: 'Quantity',
    headerReference: { target: `${line_stock_fixture_js_1.NS}:entity.party`, label: 'Customer' },
    reference: { target: `${line_stock_fixture_js_1.NS}:entity.item`, label: 'Product' },
    stock: 'demandAndTakeWithCost',
    ...over,
});
const order = (over = {}, on = (0, line_stock_fixture_js_1.baseWithArrivals)()) => (0, index_js_1.draftLinkedDocument)(on, `${line_stock_fixture_js_1.NS}:entity.location`, 'Order', 'exactDecimal', orderChoice(over));
const recorded = (change) => (0, index_js_1.preparePatchForRecording)((0, line_stock_fixture_js_1.parse)(change));
const said = (from, to) => (0, index_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    from: from,
    to: to,
    storage: [],
}).lines.join('\n');
(0, node_test_1.default)('RETURN-PART-2: "New record with lines" offers it, and the reviewer’s rebuild keeps the choice', () => {
    const whole = recorded(order());
    const parts = recorded(order({ partReturns: true }));
    strict_1.default.ok((0, index_js_1.matchesLinkedDocument)((0, line_stock_fixture_js_1.baseWithArrivals)(), whole));
    strict_1.default.ok((0, index_js_1.matchesLinkedDocument)((0, line_stock_fixture_js_1.baseWithArrivals)(), parts), 'a design with part returns can be drafted and never approved');
    strict_1.default.notDeepEqual(parts, whole);
    const posting = rows(authored([parts]), 'operations').find((o) => o.documentPosting?.effect === 'return').documentPosting;
    strict_1.default.equal(posting.bindingVersion, 'documentStock/v7');
    strict_1.default.equal(posting.costing, 'movingAverage');
    // Only a record whose lines take stock has slips to put back.
    strict_1.default.equal(order({ stock: 'demand', partReturns: true }), null);
    strict_1.default.match(said((0, line_stock_fixture_js_1.baseWithArrivals)(), authored([parts])), /Put back asks how many of each line come back, never more than is still out/u);
});
(0, node_test_1.default)('RETURN-PART-2: "Add to" offers it on a type in use, rebuilds it, and says what it means', () => {
    const live = authored([recorded(order({ stockLimitLabel: 'Most' }))]);
    const offers = (0, index_js_1.recordAdditionOffers)(live, ORDER);
    strict_1.default.deepEqual(offers.partReturns, { state: 'offered' });
    for (const boxes of [
        { partReturns: true },
        { partReturns: true, recordCost: true },
    ]) {
        const change = recorded((0, index_js_1.draftRecordAdditions)(live, ORDER, boxes));
        strict_1.default.deepEqual((0, index_js_1.savedRecordAdditions)(live, change)?.boxes, boxes, 'the upgrade can be drafted and never approved');
        const next = (0, line_stock_fixture_js_1.applyChainWithArrivals)([change], live);
        strict_1.default.ok(next.status === 'applied', JSON.stringify(next));
        strict_1.default.deepEqual((0, index_js_1.recordAdditionOffers)(next.authored, ORDER).partReturns, {
            state: 'present',
        });
        const text = said(live, next.authored);
        strict_1.default.match(text, /From now on part of a slip of a "Order" can come back/u);
        strict_1.default.match(text, /it stops when this goes live/u);
    }
    // Not on a type whose lines take no stock.
    const idle = authored([(0, line_stock_fixture_js_1.hostChange)()]);
    strict_1.default.equal((0, index_js_1.recordAdditionOffers)(idle, `${line_stock_fixture_js_1.NS}:entity.custom_repair_order`).partReturns, undefined);
});
(0, node_test_1.default)('RETURN-PART-2: the form and the assistant draft the same choice, one addition at a time', () => {
    // The company's own purchases take stock too; this is about the repairs.
    const repairs = (of) => (0, index_js_1.lineStockTargets)(of).filter(({ recordType }) => recordType === `${line_stock_fixture_js_1.NS}:entity.custom_repair_order`);
    const [fresh] = repairs(authored([(0, line_stock_fixture_js_1.hostChange)()]));
    const choice = {
        kind: 'declareLineStock',
        lineTable: fresh.lines,
        item: fresh.items[0].id,
        quantity: fresh.quantities.find((q) => q.label === 'Qty').id,
        location: { on: fresh.locations[0].on, link: fresh.locations[0].id },
    };
    strict_1.default.equal((0, index_js_1.draftLineStock)([fresh], choice).partReturns, undefined);
    strict_1.default.equal((0, index_js_1.draftLineStock)([fresh], { ...choice, partReturns: true }).partReturns, true);
    const live = authored([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]);
    const targets = repairs(live);
    strict_1.default.deepEqual(targets.map((t) => t.adds), ['partReturns']);
    const again = { ...choice, costing: 'quantityOnly', partReturns: true };
    strict_1.default.equal((0, line_stock_fixture_js_1.applyChainWithArrivals)([(0, index_js_1.draftLineStock)(targets, again)], live).status, 'applied');
    strict_1.default.match((0, index_js_1.lineStockSentence)(targets[0]), /already take stock, and a slip comes back whole/u);
    for (const other of [
        choice,
        { ...again, noun: 'kits' },
        { ...again, costing: 'withCost' },
        { ...again, takeIn: ['x'] },
    ])
        strict_1.default.throws(() => (0, index_js_1.draftLineStock)(targets, other), /only lets part of a slip come back/u);
});
(0, node_test_1.default)('RETURN-PART-2: no more comes back than is still out, after what is back already', () => {
    const taken = { quantity: '7', returned: false, returnedQuantity: '3' };
    const typed = (quantity) => (0, line_stock_js_1.chosenSlipQuantity)(quantity, {
        owed: (0, line_stock_js_1.stillOutOf)(taken),
        limit: null,
        scale: 2,
        back: true,
    });
    strict_1.default.deepEqual(typed('4'), { quantity: '4' });
    strict_1.default.deepEqual(typed('5'), { problem: 'only 4 is still out, not 5.' }, 'more can come back than is still out');
    strict_1.default.equal((0, line_stock_js_1.stillOutOf)({ ...taken, returned: true }), '0');
    strict_1.default.deepEqual(typed('0.001'), { problem: 'enter at most 2 decimals.' });
});
(0, node_test_1.default)('RETURN-PART-2: "No" closes only what was owed, in every order of steps', () => {
    // The model beside it keeps no closed quantity: it follows what the order
    // still asks for, as a person would on paper. `owed` below zero: too many out.
    const steps = [
        ['order', 1n],
        ['order', 2n],
        ['order', -1n],
        ['order', -2n],
        ['no', 1n],
        ['no', 2n],
        ['yes', 1n],
        ['take', 0n],
    ];
    let visited = 0;
    const walk = (s, path) => {
        strict_1.default.equal(s.ordered - s.out - s.closed, s.owed, `after ${path.join(', ')}`);
        strict_1.default.ok(s.closed >= 0n);
        visited += 1;
        if (path.length === 6)
            return;
        for (const [kind, by] of steps) {
            const next = { ...s };
            if (kind === 'order') {
                if (s.ordered + by < 0n)
                    continue;
                next.ordered += by;
                next.closed = (0, line_stock_js_1.closedAfterEdit)(s.closed, next.ordered, s.out);
                // A raise counts in full. A lowering first takes what is still owed,
                // then what was closed, and only then asks for goods back.
                next.owed =
                    by > 0n || s.owed + by >= 0n
                        ? s.owed + by
                        : s.owed > 0n || s.closed > 0n
                            ? s.owed + by + s.closed >= 0n
                                ? 0n
                                : s.owed + by + s.closed
                            : s.owed + by;
            }
            else if (kind === 'take') {
                if (s.owed <= 0n)
                    continue;
                next.out += s.owed;
                next.owed = 0n;
            }
            else {
                if (s.out < by)
                    continue;
                next.out -= by;
                const open = next.ordered - next.out - s.closed;
                if (kind === 'no')
                    next.closed += (0, line_stock_js_1.closedByReturn)(by, open);
                // Sent again: all that came back. Not: nothing more than before, and
                // goods that were too many are simply no longer out.
                next.owed =
                    kind === 'yes'
                        ? s.owed + by
                        : s.owed + by < 0n
                            ? s.owed + by
                            : s.owed > 0n
                                ? s.owed
                                : 0n;
            }
            walk(next, [...path, `${kind} ${by.toString()}`]);
        }
    };
    walk({ ordered: 7n, out: 7n, closed: 0n, owed: 0n }, ['7 taken of 7']);
    strict_1.default.ok(visited > 25_000, String(visited));
});
(0, node_test_1.default)('RETURN-PART-2: the order page says that a button bills what is ordered, only where that is so', () => {
    const words = (figure, more = {}) => (0, line_position_js_1.linePositionWords)({
        takeOperationId: 'take',
        noun: 'parts',
        status: 'ready',
        waiting: null,
        strays: false,
        lines: [
            {
                lineId: 'l1',
                lineNumber: 1,
                item: 'Kit',
                unit: 'EA',
                ordered: '7',
                taken: '7',
                putBack: '2',
                owed: '0',
                next: '0',
                limit: null,
                ...figure,
            },
        ],
        ...more,
    }).notes;
    const button = { billsAsOrdered: 'Bill lines' };
    const sentence = (0, line_stock_js_1.billsAsOrdered)('Bill lines');
    strict_1.default.ok(words({ notAgain: '2' }, button).includes(sentence));
    strict_1.default.ok(!words({ notAgain: '2' }).includes(sentence), 'no such button');
    strict_1.default.ok(!words({}, button).includes(sentence), 'the goods are owed again');
    strict_1.default.ok(!words({ notAgain: '2', onBill: true }, button).includes(sentence), 'the line is billed already; the page says so');
});
(0, node_test_1.default)('RETURN-PART-2: Customize says why a used change is not rolled back, instead of the button', async () => {
    const page = async (rollback) => {
        const service = {
            status: () => Promise.resolve({
                activeChain: [],
                activeFence: 1,
                upgrades: [],
                upgradeRefusal: null,
                activeReleaseId: 'r',
                patches: [],
                ...rollback,
            }),
            targets: () => Promise.resolve((0, index_js_1.customizationTargets)((0, line_stock_fixture_js_1.baseWithArrivals)())),
        };
        return JSON.stringify(await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null));
    };
    const button = /Roll back the latest change/u;
    const offered = await page({ rollbackAvailable: true });
    strict_1.default.match(offered, button);
    strict_1.default.doesNotMatch(offered, /data-rollback-refused/u);
    const refused = await page({
        rollbackAvailable: false,
        rollbackRefused: 'This change can no longer be rolled back. <1 return>',
    });
    strict_1.default.match(refused, /can no longer be rolled back\. &lt;1 return&gt;/u);
    strict_1.default.doesNotMatch(refused, button);
});
