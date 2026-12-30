"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOM-5 ITEM-FLOW: "Lines count toward stock planning" (`declareItemFlow`,
 * `docs/design-notes/BOM-PLANNING.md` §5, design read amendments 13 and 14).
 *
 * - Without a flow, Stock by item and the Buying worklist are byte for byte
 *   what they were (amendment 13): the domain declarations, the release and
 *   any unrelated Customize change.
 * - One flow adds exactly one figure sum per List and, with the first flow,
 *   Committed and On order; Projected becomes usable + On order - Committed
 *   (a hand-written oracle of the figures).
 * - One lines table counts once per direction (amendment 14): declared
 *   again, the flow changes in place; a state a later lifecycle extension
 *   adds joins it when records can leave that state.
 * - A hidden Incoming or Open demand is refused by name, a person's own
 *   column names stay, and flows named in any script get distinct ids.
 * - Refusals in plain words; the release compiles, its change summary says
 *   what the flow does, and it is refused below reader rung 112.
 *
 * A repair order is a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const item_flow_fixture_js_1 = require("../helpers/item-flow-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const LISTS = ['item_stock_list', 'item_buying_list'];
const surface = (a, local) => a.surfaces.find((s) => s.surfaceId === `${line_stock_fixture_js_1.NS}:surface.${local}`);
const figures = (a, local) => surface(a, local).list.figures;
const digest = (value) => (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(value)).digest('hex');
function applied(chain) {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const refusal = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    return result.status === 'refused'
        ? `${result.code}: ${result.message}`
        : result.status;
};
/**
 * The two Lists as REPLENISHMENT and CATALOG-EXTRAS declared them, pinned on
 * the base this packet was cut from (TRAIN-3): a business that declares no
 * flow sees exactly these bytes.
 */
const PINNED_LISTS = '22a051c1bbd397bba204f1fc1507bbcdb3fe3207337f170e585d8b3033bb51fc';
(0, node_test_1.default)('amendment 13: without a flow both stock Lists are byte for byte as before', () => {
    const declared = (0, design_in_use_js_1.composedApplicationDefinition)();
    const lists = (a) => LISTS.map((local) => surface(a, local));
    strict_1.default.equal(digest(lists(declared)), PINNED_LISTS, 'the domain declarations of Stock by item and the Buying worklist changed');
    strict_1.default.deepEqual(lists((0, line_stock_fixture_js_1.base)()), lists(declared));
    // An unrelated change -- a record type with lines and a lifecycle --
    // leaves them untouched, and no flow is read from them.
    const repair = applied([(0, line_stock_fixture_js_1.hostChange)()]);
    strict_1.default.deepEqual(lists(repair), lists(declared));
    strict_1.default.deepEqual((0, item_flow_js_1.itemFlowsOf)(repair), []);
    strict_1.default.ok(index_js_1.CUSTOMIZATION_PATCH_KINDS.includes('declareItemFlow'));
});
(0, node_test_1.default)('one demand flow adds one sum per List, Committed and On order, and Projected nets them (oracle)', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), (0, item_flow_fixture_js_1.itemFlowMember)()]);
    for (const local of LISTS) {
        const figure = (name) => `${line_stock_fixture_js_1.NS}:list_figure.${local}_${name}`;
        const query = (name) => ({
            kind: 'queryReference',
            schemaVersion: 'v6',
            targetId: `${line_stock_fixture_js_1.NS}:query.${name}`,
        });
        const { sums, totals } = figures(a, local);
        const before = figures((0, line_stock_fixture_js_1.base)(), local);
        strict_1.default.deepEqual(sums.slice(0, -1), before.sums);
        strict_1.default.deepEqual(sums.at(-1), {
            figureId: figure('flow_repair_orders'),
            rows: {
                query: query('custom_repair_order_lines_list'),
                match: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
                quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
                relation: true,
            },
            within: {
                relation: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
                query: query('custom_repair_order_list'),
                field: `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_repair_order`,
                values: [
                    (0, item_flow_fixture_js_1.state)('repair_order', 'parts_used'),
                    (0, item_flow_fixture_js_1.state)('repair_order', 'done'),
                ],
            },
            sum: 'rows',
        });
        const total = (id) => totals.find((t) => t.figureId === figure(id));
        strict_1.default.deepEqual(total('committed'), {
            figureId: figure('committed'),
            plus: [
                { figure: figure('open_demand') },
                { figure: figure('flow_repair_orders') },
            ],
            minus: [],
        });
        strict_1.default.deepEqual(total('on_order'), {
            figureId: figure('on_order'),
            plus: [{ figure: figure('incoming') }],
            minus: [],
        });
        strict_1.default.deepEqual(total('projected'), {
            figureId: figure('projected'),
            plus: [{ figure: figure('usable') }, { figure: figure('on_order') }],
            minus: [{ figure: figure('committed') }],
        });
        // Totals name only figures declared before them.
        const order = totals.map((t) => t.figureId);
        strict_1.default.ok(order.indexOf(figure('committed')) < order.indexOf(figure('projected')));
        const columns = surface(a, local).list.columns.map((c) => c.label);
        strict_1.default.deepEqual(columns.filter((label) => [
            'Purchase orders',
            'On order',
            'Sales orders',
            'Committed',
            'Projected',
        ].includes(String(label))), ['Purchase orders', 'On order', 'Sales orders', 'Committed', 'Projected']);
    }
    strict_1.default.deepEqual((0, item_flow_js_1.itemFlowsOf)(a).map((flow) => [flow.direction, flow.figureId]), [['demand', `${line_stock_fixture_js_1.NS}:list_figure.item_buying_list_flow_repair_orders`]]);
});
(0, node_test_1.default)('a settled number subtracts per line; a supply flow adds into On order', () => {
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        item_flow_fixture_js_1.usedField,
        (0, item_flow_fixture_js_1.itemFlowMember)({
            settled: { kind: 'field', field: (0, line_stock_fixture_js_1.fld)('repair_order_lines_used') },
        }),
        (0, item_flow_fixture_js_1.itemFlowMember)({ label: 'Returns in', direction: 'supply' }),
    ]);
    const { sums, totals } = figures(a, 'item_buying_list');
    const flow = sums.find((s) => s.figureId === `${line_stock_fixture_js_1.NS}:list_figure.item_buying_list_flow_repair_orders`);
    strict_1.default.equal(flow.sum, 'remaining');
    strict_1.default.equal(flow.settled, (0, line_stock_fixture_js_1.fld)('repair_order_lines_used'));
    strict_1.default.deepEqual(totals.find((t) => t.figureId === `${line_stock_fixture_js_1.NS}:list_figure.item_buying_list_on_order`).plus, [
        { figure: `${line_stock_fixture_js_1.NS}:list_figure.item_buying_list_incoming` },
        { figure: `${line_stock_fixture_js_1.NS}:list_figure.item_buying_list_flow_returns_in` },
    ]);
    strict_1.default.deepEqual((0, item_flow_js_1.itemFlowsOf)(a).map((f) => [f.direction, f.settledFieldId ?? null]), [
        ['demand', (0, line_stock_fixture_js_1.fld)('repair_order_lines_used')],
        ['supply', null],
    ]);
});
(0, node_test_1.default)('amendment 14: one lines table counts once per direction, and at most four flows', () => {
    // Declared again for the same lines and direction: that flow changes in
    // place (its states and settled number), under the figure id it had.
    const again = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        item_flow_fixture_js_1.usedField,
        (0, item_flow_fixture_js_1.itemFlowMember)(),
        (0, item_flow_fixture_js_1.itemFlowMember)({
            label: 'Repair parts',
            states: [(0, item_flow_fixture_js_1.state)('repair_order', 'parts_used')],
            settled: { kind: 'field', field: (0, line_stock_fixture_js_1.fld)('repair_order_lines_used') },
        }),
    ]);
    for (const local of LISTS) {
        const { sums, totals } = figures(again, local);
        const flows = sums.filter((sum) => String(sum.figureId).startsWith(`${line_stock_fixture_js_1.NS}:list_figure.${local}_flow_`));
        strict_1.default.deepEqual(flows.map((sum) => [
            sum.figureId,
            sum.within.values,
            sum.settled,
        ]), [
            [
                `${line_stock_fixture_js_1.NS}:list_figure.${local}_flow_repair_orders`,
                [(0, item_flow_fixture_js_1.state)('repair_order', 'parts_used')],
                (0, line_stock_fixture_js_1.fld)('repair_order_lines_used'),
            ],
        ], 'one lines table counts once per direction: declared again, it changes in place');
        strict_1.default.deepEqual(totals.find((t) => t.figureId === `${line_stock_fixture_js_1.NS}:list_figure.${local}_committed`)
            .plus, [
            { figure: `${line_stock_fixture_js_1.NS}:list_figure.${local}_open_demand` },
            { figure: `${line_stock_fixture_js_1.NS}:list_figure.${local}_flow_repair_orders` },
        ]);
    }
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, item_flow_fixture_js_1.itemFlowMember)(),
        (0, item_flow_fixture_js_1.itemFlowMember)({ direction: 'supply' }),
    ]), `CUSTOMIZE_ITEM_FLOW_INVALID: ${index_js_1.ITEM_FLOW_SENTENCES.label('Repair orders')}`);
    const job = (label) => ({
        ...(0, line_stock_fixture_js_1.hostChange)({ label }),
    });
    const flowOn = (label) => {
        const local = label.toLowerCase().replaceAll(' ', '_');
        return (0, item_flow_fixture_js_1.itemFlowMember)({
            label,
            recordType: (0, line_stock_fixture_js_1.ent)(local),
            lines: (0, line_stock_fixture_js_1.rel)(`${local}_lines_parent`),
            item: (0, line_stock_fixture_js_1.rel)(`${local}_lines_item`),
            quantity: (0, line_stock_fixture_js_1.fld)(`${local}_lines_qty`),
            states: [(0, item_flow_fixture_js_1.state)(local, 'parts_used')],
        });
    };
    const five = ['Job a', 'Job b', 'Job c', 'Job d', 'Job e'];
    strict_1.default.equal(refusal([...five.map(job), ...five.map(flowOn)]), `CUSTOMIZE_ITEM_FLOW_INVALID: ${index_js_1.ITEM_FLOW_SENTENCES.tooMany}`);
    const four = applied([
        ...five.slice(0, 4).map(job),
        ...five.slice(0, 4).map(flowOn),
    ]);
    strict_1.default.equal(figures(four, 'item_buying_list').sums.length, 6 + 4);
});
(0, node_test_1.default)('refusals in plain words', () => {
    const refused = (overrides, extra = []) => refusal([(0, line_stock_fixture_js_1.hostChange)(), ...extra, (0, item_flow_fixture_js_1.itemFlowMember)(overrides)]);
    const code = 'CUSTOMIZE_ITEM_FLOW_INVALID: ';
    strict_1.default.equal(refused({ recordType: `${line_stock_fixture_js_1.NS}:entity.item` }), code + index_js_1.ITEM_FLOW_SENTENCES.notCompanyOwned);
    strict_1.default.equal(refused({ recordType: (0, line_stock_fixture_js_1.ent)('repair_order_lines') }), code + index_js_1.ITEM_FLOW_SENTENCES.isLineTable);
    strict_1.default.equal(refused({ lines: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') }), code + index_js_1.ITEM_FLOW_SENTENCES.lines);
    strict_1.default.equal(refused({ item: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') }), code + index_js_1.ITEM_FLOW_SENTENCES.item);
    strict_1.default.equal(refused({ quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_description') }), code + index_js_1.ITEM_FLOW_SENTENCES.quantity);
    strict_1.default.equal(refused({
        settled: { kind: 'field', field: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty') },
    }), code + index_js_1.ITEM_FLOW_SENTENCES.settled);
    strict_1.default.equal(refused({ settled: { kind: 'lineStock' } }), code + index_js_1.ITEM_FLOW_SENTENCES.settledLater);
    // A draft (the first state) never counts, and a record that can never
    // leave a state would count for ever.
    for (const local of ['open', 'invoiced', 'cancelled', 'nowhere'])
        strict_1.default.equal(refused({ states: [(0, item_flow_fixture_js_1.state)('repair_order', local)] }), code + index_js_1.ITEM_FLOW_SENTENCES.states('Repair order'), `a draft, or a state a record never leaves, is refused: ${local}`);
    strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)({ lifecycle: false }), (0, item_flow_fixture_js_1.itemFlowMember)()]), code + index_js_1.ITEM_FLOW_SENTENCES.lifecycle('Repair order'));
});
(0, node_test_1.default)('the release compiles, says what the flow counts, and needs reader rung 107', async () => {
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.ITEM_FLOW_SURFACE_READER, item_flow_js_1.ITEM_FLOW_SURFACE_READER);
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        base: (0, without_line_numbers_js_1.withoutNumberInputs)((0, line_stock_fixture_js_1.base)()),
        chain: [
            (0, line_stock_fixture_js_1.hostChange)(),
            item_flow_fixture_js_1.usedField,
            (0, item_flow_fixture_js_1.itemFlowMember)({
                settled: { kind: 'field', field: (0, line_stock_fixture_js_1.fld)('repair_order_lines_used') },
            }),
        ].map((patch) => (0, index_js_1.preparePatchForRecording)((0, line_stock_fixture_js_1.parse)(patch))),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
    const steps = result.steps;
    const last = steps.at(-1);
    strict_1.default.ok(last.rendered.lines.includes('Lines of "Repair order" count toward stock planning as demand (Committed) on Stock by item and the Buying worklist while the repair order is “Parts used”, “Done”, less what each line records as done.'), last.rendered.lines.join('\n'));
    const floors = (release) => [
        ...JSON.stringify(release).matchAll(/surface-manifest\\?"(?:[^{}]*?)minimumVersion\\?":(\d+)/gu),
    ].map((match) => Number(match[1]));
    strict_1.default.ok(floors(last.release).includes(item_flow_js_1.ITEM_FLOW_SURFACE_READER), String(floors(last.release)));
    strict_1.default.ok(!floors(steps[0].release).includes(item_flow_js_1.ITEM_FLOW_SURFACE_READER), String(floors(steps[0].release)));
});
(0, node_test_1.default)('a state a later lifecycle extension adds joins the flow when records can leave it', () => {
    // Parts used -> In repair -> Done: a record moved into In repair stays in
    // Committed (review finding 3). On hold, which records cannot leave, is
    // done and does not join.
    const extended = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, item_flow_fixture_js_1.itemFlowMember)({ states: [(0, item_flow_fixture_js_1.state)('repair_order', 'parts_used')] }),
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            states: [{ label: 'In repair' }, { label: 'On hold' }],
            transitions: [
                { label: 'Repair', from: 'Parts used', to: 'In repair' },
                { label: 'Finish repair', from: 'In repair', to: 'Done' },
                { label: 'Hold', from: 'Parts used', to: 'On hold' },
            ],
        },
    ]);
    for (const local of LISTS)
        strict_1.default.deepEqual(figures(extended, local).sums.find((sum) => sum.figureId === `${line_stock_fixture_js_1.NS}:list_figure.${local}_flow_repair_orders`).within.values, [(0, item_flow_fixture_js_1.state)('repair_order', 'parts_used'), (0, item_flow_fixture_js_1.state)('repair_order', 'in_repair')], 'a new state records can leave joins the flow');
    const from = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, item_flow_fixture_js_1.itemFlowMember)({ states: [(0, item_flow_fixture_js_1.state)('repair_order', 'parts_used')] }),
    ]);
    const text = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: from,
        to: extended,
        storage: [],
    }).text;
    strict_1.default.ok(text.includes('Lines of "Repair order" now count toward stock planning as demand (Committed) on Stock by item and the Buying worklist while the repair order is “Parts used”, “In repair”.'), text);
    // Past eight counted states the extension is refused, in a sentence:
    // Parts used and Done, and seven new stages records can leave.
    const stages = Array.from({ length: 7 }, (_, index) => ({
        label: `Stage ${String.fromCharCode(97 + index)}`,
    }));
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, item_flow_fixture_js_1.itemFlowMember)(),
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            states: stages,
            transitions: stages.map((stage) => ({
                label: `To ${stage.label}`,
                from: stage.label,
                to: 'Done',
            })),
        },
    ]), `CUSTOMIZE_ITEM_FLOW_INVALID: ${index_js_1.ITEM_FLOW_SENTENCES.joinedTooMany('Repair order')}`);
});
(0, node_test_1.default)('a hidden Incoming or Open demand is refused by name; a person’s own column names stay', () => {
    const figure = (local, name) => `${line_stock_fixture_js_1.NS}:list_figure.${local}_${name}`;
    for (const [local, listLabel] of [
        ['item_stock_list', 'Stock by item'],
        ['item_buying_list', 'Buying worklist'],
    ])
        for (const [name, shipped] of [
            ['incoming', 'Incoming'],
            ['open_demand', 'Open demand'],
        ]) {
            let outcome = '';
            strict_1.default.doesNotThrow(() => {
                outcome = refusal([
                    {
                        kind: 'arrangeLayout',
                        surface: `${line_stock_fixture_js_1.NS}:surface.${local}`,
                        hide: [figure(local, name)],
                    },
                    (0, line_stock_fixture_js_1.hostChange)(),
                    (0, item_flow_fixture_js_1.itemFlowMember)(),
                ]);
            }, 'declareItemFlow never throws when a stock List column is hidden');
            strict_1.default.equal(outcome, `CUSTOMIZE_ITEM_FLOW_INVALID: ${index_js_1.ITEM_FLOW_SENTENCES.hiddenColumn(listLabel, shipped)}`);
        }
    const relabelled = applied([
        {
            kind: 'arrangeLayout',
            surface: `${line_stock_fixture_js_1.NS}:surface.item_buying_list`,
            relabel: [
                { field: figure('item_buying_list', 'incoming'), label: 'Inbound POs' },
            ],
        },
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, item_flow_fixture_js_1.itemFlowMember)(),
    ]);
    const labels = (local) => surface(relabelled, local).list.columns.map((c) => c.label);
    strict_1.default.ok(labels('item_buying_list').includes('Inbound POs') &&
        !labels('item_buying_list').includes('Purchase orders'), `a person's own name for Incoming stays: ${labels('item_buying_list').join(', ')}`);
    strict_1.default.ok(labels('item_stock_list').includes('Purchase orders'));
    strict_1.default.ok(labels('item_buying_list').includes('Sales orders'));
});
(0, node_test_1.default)('flows named in a non-Latin script take distinct ids', () => {
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.hostChange)({ label: 'Transfer in' }),
        (0, item_flow_fixture_js_1.itemFlowMember)({ label: '修理部品' }),
        (0, item_flow_fixture_js_1.itemFlowMember)({
            label: '入庫予定',
            direction: 'supply',
            recordType: (0, line_stock_fixture_js_1.ent)('transfer_in'),
            lines: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_parent'),
            item: (0, line_stock_fixture_js_1.rel)('transfer_in_lines_item'),
            quantity: (0, line_stock_fixture_js_1.fld)('transfer_in_lines_qty'),
            states: [(0, item_flow_fixture_js_1.state)('transfer_in', 'parts_used')],
        }),
    ];
    strict_1.default.equal(refusal(chain), 'applied', 'two flows named in a non-Latin script both apply');
    const ids = (0, item_flow_js_1.itemFlowsOf)(applied(chain)).map((flow) => flow.figureId);
    strict_1.default.equal(new Set(ids).size, 2, `two flows named in Japanese take two ids: ${ids.join(', ')}`);
    // Each is the script-less local plus a hash of the name itself.
    strict_1.default.ok(ids.every((id) => /_flow_field_[0-9a-f]{8}$/u.test(id)));
});
(0, node_test_1.default)('a net demand flow follows its own stock button and raises the surface reader only for this option', async () => {
    const choice = { settled: { kind: 'lineStock' } };
    const stock = (0, line_stock_fixture_js_1.lineStockMember)();
    const demand = (0, item_flow_fixture_js_1.itemFlowMember)(choice);
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), stock, demand];
    const definition = applied(chain);
    const action = line_stock_fixture_js_1.NS + ':operation.custom_repair_order_lines_stock_draft_take';
    strict_1.default.equal((0, item_flow_js_1.itemFlowsOf)(definition)[0]?.settledStockOperationId, action);
    const read = (0, item_flow_js_1.stockSettlementRead)(definition, action);
    strict_1.default.ok(read);
    strict_1.default.equal(read.hostItemRelationId, demand.item);
    strict_1.default.equal(read.hostQuantityFieldId, demand.quantity);
    strict_1.default.equal(read.lineOriginRelationId, (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_repair_order_line'));
    for (const name of LISTS) {
        const sum = figures(definition, name).sums.find((sum) => sum.settledStock === action);
        strict_1.default.ok(sum, 'stock remainder absent on ' + name);
        strict_1.default.equal(sum.sum, 'remaining');
        strict_1.default.equal(sum.related, undefined);
        strict_1.default.equal(sum.settled, undefined);
    }
    const reason = 'CUSTOMIZE_ITEM_FLOW_INVALID: ' + index_js_1.ITEM_FLOW_SENTENCES.settledLater;
    strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), stock, { ...demand, direction: 'supply' }]), reason, 'a stock issue cannot fulfill incoming supply');
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        stock,
        item_flow_fixture_js_1.usedField,
        { ...demand, quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_used') },
    ]), reason, 'a stock issue cannot fulfill a different quantity');
    const built = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        base: (0, without_line_numbers_js_1.withoutNumberInputs)((0, line_stock_fixture_js_1.base)()),
        chain: chain.map((entry) => (0, index_js_1.preparePatchForRecording)((0, line_stock_fixture_js_1.parse)(entry))),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.ok(built.status === 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1800));
    const steps = built.steps;
    const readsStock = (i) => [
        ...JSON.stringify(steps[i].release).matchAll(/surface-manifest\\?"(?:[^{}]*?)minimumVersion\\?":(\d+)/gu),
    ].some((m) => Number(m[1]) === item_flow_js_1.SETTLED_STOCK_SURFACE_READER);
    strict_1.default.equal(readsStock(1), false, 'standalone stock changed the reader floor');
    strict_1.default.equal(readsStock(2), true, 'a reader could silently count confirmed demand twice');
});
