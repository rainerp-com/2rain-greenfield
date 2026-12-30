"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-SOURCE-1: the released outgoing order a reservation could
 * hold stock for. One order built through Customize (a repair order is a
 * test case only) plans its lines as demand less what its stock button took.
 * Each negative breaks exactly one released fact of that same order.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const reservation_source_js_1 = require("../../packages/customization/src/reservation-source.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const item_flow_fixture_js_1 = require("../helpers/item-flow-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const LINES = (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent');
const TAKE = `${line_stock_fixture_js_1.NS}:operation.custom_repair_order_lines_stock_draft_take`;
function order(options = {}) {
    const unit = options.unit ?? true;
    const result = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)({ unit }),
        (0, line_stock_fixture_js_1.lineStockMember)({ unit }),
        (0, item_flow_fixture_js_1.itemFlowMember)({ settled: { kind: options.settled ?? 'lineStock' } }),
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
const list = (a, key) => a[key];
const find = (a, key, idKey, id) => {
    const row = list(a, key).find((r) => r[idKey] === id);
    strict_1.default.ok(row, `fixture lost ${id}`);
    return row;
};
const ref = (targetId) => ({
    kind: 'entityReference',
    schemaVersion: 'v6',
    targetId,
});
function refusedFor(a, name) {
    strict_1.default.deepEqual((0, reservation_source_js_1.reservationSources)(a), [], `${name}: offered an ineligible source`);
    try {
        (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES });
    }
    catch (error) {
        return error.message;
    }
    return 'resolved';
}
(0, node_test_1.default)('a released order that plans and takes its lines resolves as one source', () => {
    const a = order();
    const before = JSON.stringify(a);
    const targets = (0, line_stock_draft_js_1.lineStockTargets)(a);
    const [source, ...rest] = (0, reservation_source_js_1.reservationSources)(a);
    strict_1.default.equal(rest.length, 0);
    strict_1.default.deepEqual(source, {
        operationId: TAKE,
        recordType: (0, line_stock_fixture_js_1.ent)('repair_order'),
        recordLabel: 'Repair order',
        lineEntity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
        lines: LINES,
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
        unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_unit'),
        location: { on: 'header', relation: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') },
        issueOperation: `${line_stock_fixture_js_1.NS}:operation.custom_repair_order_lines_stock_slip_take`,
        demand: {
            figureId: source.demand.figureId,
            stateField: source.demand.stateField,
            states: [
                (0, item_flow_fixture_js_1.state)('repair_order', 'parts_used'),
                (0, item_flow_fixture_js_1.state)('repair_order', 'done'),
            ],
        },
    });
    // The normalized release resolves the same source.
    strict_1.default.deepEqual((0, reservation_source_js_1.reservationSources)((0, index_js_1.normalizeApplicationPackage)(a)), [
        source,
    ]);
    // An omitted field keeps the released one; a matching one is accepted.
    strict_1.default.deepEqual((0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES }), source);
    strict_1.default.deepEqual((0, reservation_source_js_1.resolveReservationSource)(a, {
        lines: LINES,
        item: source.item,
        quantity: source.quantity,
        unit: source.unit,
        location: { on: 'header', link: source.location.relation },
    }), source);
    // Reading changes nothing: the release and the stock choices stay as they were.
    strict_1.default.equal(JSON.stringify(a), before, 'the release was modified');
    strict_1.default.deepEqual((0, line_stock_draft_js_1.lineStockTargets)(a), targets);
    // Without a unit field the source carries no unit and a named unit is refused.
    const plain = order({ unit: false });
    strict_1.default.equal((0, reservation_source_js_1.reservationSources)(plain)[0].unit, undefined);
    strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(plain, {
        lines: LINES,
        unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_unit'),
    }), { message: `${reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.changed} unit.` });
});
(0, node_test_1.default)('a choice that differs from the released binding is refused, never replaced', () => {
    const a = order();
    for (const [choice, names] of [
        [{ item: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') }, 'item'],
        [{ quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_price') }, 'quantity'],
        [{ unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_description') }, 'unit'],
        [
            { location: { on: 'line', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') } },
            'location',
        ],
        [
            {
                quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_price'),
                unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_description'),
            },
            'quantity, unit',
        ],
    ])
        strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES, ...choice }), { message: `${reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.changed} ${names}.` }, `accepted a changed ${names}`);
    strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') }), { message: reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.missing });
});
(0, node_test_1.default)('each broken released fact refuses the source in its own words', () => {
    const cases = [
        [
            'stock button retired',
            (a) => (find(a, 'operations', 'operationId', TAKE).lifecycle = 'retired'),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.missing,
        ],
        [
            'record not company owned',
            (a) => (find(a, 'entities', 'entityId', (0, line_stock_fixture_js_1.ent)('repair_order')).companyOwnership =
                'shared'),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.scope,
        ],
        [
            'lines owned by another record',
            (a) => (find(a, 'relations', 'relationId', LINES).targetEntity = ref(`${line_stock_fixture_js_1.NS}:entity.item`)),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.lines,
        ],
        [
            'item link to a Location',
            (a) => (find(a, 'relations', 'relationId', (0, line_stock_fixture_js_1.rel)('repair_order_lines_item')).targetEntity = ref(`${line_stock_fixture_js_1.NS}:entity.location`)),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.item,
        ],
        [
            'quantity as text',
            (a) => (find(a, 'fields', 'fieldId', (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')).fieldType =
                { kind: 'textFieldType', schemaVersion: 'v6' }),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.quantity,
        ],
        [
            'quantity scale beyond nine',
            (a) => (find(a, 'fields', 'fieldId', (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'))
                .fieldType.scale = 10),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.quantity,
        ],
        [
            'unit on the record, not the lines',
            (a) => (find(a, 'fields', 'fieldId', (0, line_stock_fixture_js_1.fld)('repair_order_lines_unit')).entity =
                ref((0, line_stock_fixture_js_1.ent)('repair_order'))),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.unit,
        ],
        [
            'location link to an Item',
            (a) => (find(a, 'relations', 'relationId', (0, line_stock_fixture_js_1.rel)('repair_order_take_from')).targetEntity = ref(`${line_stock_fixture_js_1.NS}:entity.item`)),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.location,
        ],
        [
            'issue retired',
            (a) => (find(a, 'operations', 'operationId', `${line_stock_fixture_js_1.NS}:operation.custom_repair_order_lines_stock_slip_take`).lifecycle = 'retired'),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.issue,
        ],
        ...[
            ['slip line points at another record', 'slip_lines_repair_order_line'],
            ['slip points at another record', 'slip_repair_order'],
            ['return points at another record', 'return_repair_order'],
        ].map(([name, local]) => [
            name,
            (a) => (find(a, 'relations', 'relationId', (0, line_stock_fixture_js_1.rel)(`repair_order_lines_stock_${local}`)).targetEntity = ref(`${line_stock_fixture_js_1.NS}:entity.item`)),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.issue,
        ]),
        [
            'record read retired',
            (a) => (find(a, 'permissions', 'permissionId', `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_read`).lifecycle = 'retired'),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.readable,
        ],
        [
            // LABOUR-COST-2: seeing pay rates is not reading the record.
            'record read retired, pay rates readable',
            (a) => {
                const read = find(a, 'permissions', 'permissionId', `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_read`);
                const rates = `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_pay_rates`;
                list(a, 'permissions').push({
                    ...structuredClone(read),
                    permissionId: rates,
                });
                list(a, 'operations').push({
                    operationId: `${line_stock_fixture_js_1.NS}:operation.custom_repair_order_set_rate`,
                    lifecycle: 'active',
                    timeClock: { operation: 'setRate', rateReadPermission: rates },
                });
                read.lifecycle = 'retired';
            },
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.readable,
        ],
        [
            'line read removed',
            (a) => (a.permissions = list(a, 'permissions').filter((p) => p.permissionId !==
                `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_lines_read`)),
            reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.readable,
        ],
    ];
    for (const [name, breakIt, expected] of cases) {
        const a = order();
        breakIt(a);
        strict_1.default.equal(refusedFor(a, name), expected, name);
    }
});
(0, node_test_1.default)('demand must count the same lines less what the stock button took', () => {
    // Demand that ignores confirmed issues would hold stock twice.
    strict_1.default.equal(refusedFor(order({ settled: 'none' }), 'demand ignores taken stock'), reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.demand);
    // No demand flow at all: nothing says when the order is open.
    const result = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)({ unit: true }),
        (0, line_stock_fixture_js_1.lineStockMember)({ unit: true }),
    ]);
    strict_1.default.equal(result.status, 'applied');
    strict_1.default.equal(refusedFor(result.authored, 'no demand flow'), reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.demand);
});
(0, node_test_1.default)('the released unit is authoritative: another unit field is refused, never substituted', () => {
    const a = order();
    const released = (0, line_stock_fixture_js_1.fld)('repair_order_lines_unit');
    // Description is a text field on the same lines, so it could carry a unit.
    const other = (0, line_stock_fixture_js_1.fld)('repair_order_lines_description');
    strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES, unit: other }), { message: `${reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.changed} unit.` }, 'substituted another unit field');
    strict_1.default.equal((0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES, unit: released }).unit, released);
    // Re-released with the other field as unit: the release decides, and the
    // earlier choice is now the substitution that is refused.
    const take = find(a, 'operations', 'operationId', TAKE);
    take.lineStock.host.unit = other;
    strict_1.default.equal((0, reservation_source_js_1.reservationSources)(a)[0].unit, other);
    strict_1.default.equal((0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES }).unit, other);
    strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES, unit: released }), { message: `${reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.changed} unit.` }, 'kept a unit the release no longer names');
});
(0, node_test_1.default)('an actor without read access to the record or its lines is not offered the source', () => {
    const a = order();
    const header = (0, line_stock_fixture_js_1.ent)('repair_order');
    const lines = (0, line_stock_fixture_js_1.ent)('repair_order_lines');
    const [authoring] = (0, reservation_source_js_1.reservationSources)(a);
    strict_1.default.ok(authoring, 'authoring mode lost the source');
    const both = { readableEntities: [header, lines] };
    strict_1.default.deepEqual((0, reservation_source_js_1.reservationSources)(a, both), [authoring]);
    strict_1.default.deepEqual((0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES }, both), authoring);
    for (const [name, readableEntities] of [
        ['actor without header grant', [lines]],
        ['actor without lines grant', [header]],
        ['actor with no grants', []],
    ]) {
        strict_1.default.deepEqual((0, reservation_source_js_1.reservationSources)(a, { readableEntities }), [], `${name}: offered a withheld source`);
        strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES }, { readableEntities }), { message: reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.withheld }, `${name}: resolved a withheld source`);
    }
    // An actor list never widens: a retired declared read still refuses.
    find(a, 'permissions', 'permissionId', `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_read`).lifecycle = 'retired';
    strict_1.default.throws(() => (0, reservation_source_js_1.resolveReservationSource)(a, { lines: LINES }, both), {
        message: reservation_source_js_1.RESERVATION_SOURCE_SENTENCES.readable,
    });
});
