"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.viewChanges = exports.VIEWS = exports.RAMP = exports.lateBills = exports.LATE = exports.empty = exports.filled = exports.any = exports.all = exports.compare = exports.number = exports.day = exports.today = exports.value = exports.viewId = exports.types = exports.HIRE_DEPOT = exports.CURRENCY = exports.RATE = exports.BACK = exports.NOTE = exports.HOURS = exports.LEFT = exports.DUE = exports.fieldOf = exports.listOf = exports.entityOf = exports.DEPOT = exports.HIRE = exports.BILL = exports.at = void 0;
exports.viewOf = viewOf;
exports.authoredWith = authoredWith;
/**
 * SMART-LIST-1: lists that know what is due, in trades the block was not made
 * for. A repair shop bills its jobs: an invoice has a due date and what is
 * left to pay. A rental company has hires that go back. The words belong to a
 * test case only; amounts and names are invented.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
const at = (local) => `northstar.app:${local}`;
exports.at = at;
exports.BILL = 'custom_repair_bill';
exports.HIRE = 'custom_machine_hire';
exports.DEPOT = 'custom_depot';
const entityOf = (type) => (0, exports.at)(`entity.${type}`);
exports.entityOf = entityOf;
const listOf = (type) => (0, exports.at)(`surface.${type}_list`);
exports.listOf = listOf;
const fieldOf = (type, field) => (0, exports.at)(`field.${type}_${field}`);
exports.fieldOf = fieldOf;
exports.DUE = (0, exports.fieldOf)(exports.BILL, 'due');
exports.LEFT = (0, exports.fieldOf)(exports.BILL, 'left');
exports.HOURS = (0, exports.fieldOf)(exports.BILL, 'hours');
exports.NOTE = (0, exports.fieldOf)(exports.BILL, 'note');
exports.BACK = (0, exports.fieldOf)(exports.HIRE, 'back');
exports.RATE = (0, exports.fieldOf)(exports.HIRE, 'rate');
exports.CURRENCY = (0, exports.fieldOf)(exports.HIRE, 'currency');
exports.HIRE_DEPOT = (0, exports.at)(`relation.${exports.HIRE}_depot`);
exports.types = [
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Repair bill',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Due', type: 'date' },
            {
                label: 'Left',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
            },
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Note', type: 'text' },
        ],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Depot',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Ramp', type: 'yesNo' },
        ],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addRecordType',
        label: 'Machine hire',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Back', type: 'date' },
            { label: 'Currency', type: 'currency' },
            {
                label: 'Rate',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    }),
    (0, line_host_fixture_js_1.patch)({
        kind: 'addLink',
        entity: (0, exports.entityOf)(exports.HIRE),
        label: 'Depot',
        target: (0, exports.entityOf)(exports.DEPOT),
        required: false,
    }),
];
/** A saved view of every column of one type's list. */
function viewOf(authored, type, label, conditions, sort = []) {
    const { savedView } = (0, index_js_1.customizationTargets)(authored).lists.find(({ surfaceId }) => surfaceId === (0, exports.listOf)(type));
    return {
        kind: 'saveListView',
        surface: (0, exports.listOf)(type),
        label,
        columns: savedView.columns.flatMap(({ columnId, extra }) => extra ? [] : [columnId]),
        sort,
        filters: [],
        conditions,
    };
}
const viewId = (type, label) => (0, exports.at)(`list_view.custom_${type}_list_${label.toLowerCase().replaceAll(' ', '_')}`);
exports.viewId = viewId;
const schemaVersion = 'v6';
const value = (fieldId) => ({
    kind: 'field',
    schemaVersion,
    fieldId,
    select: 'value',
});
exports.value = value;
const today = (add = 0, of = 'day') => ({ kind: 'today', schemaVersion, of, add });
exports.today = today;
const day = (said) => ({
    kind: 'literal',
    schemaVersion,
    scalar: { kind: 'date', value: said },
});
exports.day = day;
const number = (said, currency = null) => ({
    kind: 'literal',
    schemaVersion,
    scalar: {
        kind: 'decimal',
        value: said,
        precision: 38,
        scale: 18,
        currency,
        unit: null,
    },
});
exports.number = number;
const compare = (left, operator, right) => ({ kind: 'comparison', schemaVersion, operator, left, right });
exports.compare = compare;
const all = (...terms) => ({
    kind: 'all',
    schemaVersion,
    terms,
});
exports.all = all;
const any = (...terms) => ({
    kind: 'any',
    schemaVersion,
    terms,
});
exports.any = any;
const filled = (operand) => ({
    kind: 'required',
    schemaVersion,
    operand,
});
exports.filled = filled;
const empty = (operand) => ({
    kind: 'not',
    schemaVersion,
    term: (0, exports.filled)(operand),
});
exports.empty = empty;
exports.LATE = 'Late';
exports.lateBills = (0, exports.all)((0, exports.compare)((0, exports.value)(exports.DUE), 'lessThan', (0, exports.today)()), (0, exports.compare)((0, exports.value)(exports.LEFT), 'greaterThan', (0, exports.number)('0', 'CAD')));
exports.RAMP = (0, exports.fieldOf)(exports.DEPOT, 'ramp');
/** The views of the PostgreSQL journey. */
exports.VIEWS = [
    [exports.BILL, exports.LATE, exports.lateBills],
    [
        exports.BILL,
        'Look at these',
        (0, exports.any)((0, exports.empty)((0, exports.value)(exports.DUE)), (0, exports.compare)((0, exports.value)(exports.DUE), 'lessThan', (0, exports.today)(-20)), (0, exports.all)((0, exports.compare)((0, exports.value)(exports.HOURS), 'greaterThanOrEqual', (0, exports.number)('2')), (0, exports.compare)((0, exports.value)(exports.HOURS), 'lessThanOrEqual', (0, exports.number)('3.5')))),
    ],
    [exports.HIRE, 'Late back', (0, exports.compare)((0, exports.value)(exports.BACK), 'lessThan', (0, exports.today)())],
    [
        exports.HIRE,
        'Dear in dollars',
        (0, exports.all)((0, exports.compare)((0, exports.value)(exports.RATE), 'greaterThan', (0, exports.number)('99.5', 'USD')), (0, exports.filled)({ kind: 'link', schemaVersion, relationId: exports.HIRE_DEPOT })),
    ],
    // By a value of the record a link names.
    [
        exports.HIRE,
        'From a depot with a ramp',
        (0, exports.compare)({
            kind: 'path',
            schemaVersion,
            relationIds: [exports.HIRE_DEPOT],
            fieldId: exports.RAMP,
        }, 'equal', {
            kind: 'literal',
            schemaVersion,
            scalar: { kind: 'boolean', value: true },
        }),
    ],
];
/** The views, each drafted on the design as it then stands, and the card. */
exports.viewChanges = [
    ...exports.VIEWS.map(([type, label, conditions]) => (authored) => viewOf(authored, type, label, conditions)),
    {
        kind: 'addMetricCard',
        label: 'Late bills',
        surface: (0, exports.listOf)(exports.BILL),
        view: (0, exports.viewId)(exports.BILL, exports.LATE),
    },
];
function authoredWith(views, base = (0, time_totals_fixture_js_1.readApp)()) {
    let authored = (0, line_host_fixture_js_1.applied)(base, exports.types);
    if (views)
        for (const change of exports.viewChanges)
            authored = (0, line_host_fixture_js_1.applied)(authored, [
                (0, line_host_fixture_js_1.patch)(typeof change === 'function' ? change(authored) : change),
            ]);
    authored.package = base.package;
    return authored;
}
