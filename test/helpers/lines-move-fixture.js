"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linesMadeRelease = exports.linesStandRelease = exports.NUMBERS = exports.BUY = exports.COST = exports.PURCHASE = exports.linesMoveRelease = exports.linesMoveTypes = exports.moveGoods = exports.moveButton = exports.MOVE_GOODS = exports.MOVE = exports.GOODS = exports.DELIVERY = exports.UNDO = exports.MAKE = exports.STAGE = exports.PARTS = exports.TASK = exports.WO = void 0;
/**
 * LINES-MOVE-1 test fixture (test cases only, no business word in code): two
 * trades on one part.
 *   Workshop:  a Work order (Open, Under way, Done) with Tasks (planned hours
 *              and cost) and Parts that name their task; a customer, a unit,
 *              and what its tasks cost together.
 *   Wholesale: a Delivery (Draft, Confirmed) with Order lines.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
exports.WO = 'work_order';
exports.TASK = 'work_order_lines';
exports.PARTS = 'work_order_parts';
exports.STAGE = 'stage_of_work';
exports.MAKE = (0, record_follows_fixture_js_1.id)('operation', `${exports.STAGE}_${exports.WO}_generate`);
exports.UNDO = (0, record_follows_fixture_js_1.id)('operation', `${exports.STAGE}_undo_${exports.STAGE}_${exports.WO}_generate_generate`);
exports.DELIVERY = 'delivery';
exports.GOODS = 'delivery_lines';
exports.MOVE = (0, record_follows_fixture_js_1.id)('operation', 'work_order_move_work_order_lines_generate');
exports.MOVE_GOODS = (0, record_follows_fixture_js_1.id)('operation', 'delivery_move_delivery_lines_generate');
const entity = (local) => (0, record_follows_fixture_js_1.id)('entity', local);
const number = (label, scale, more = {}) => ({
    label,
    type: 'decimal',
    scale,
    ...more,
});
const lines = (of, label, fields) => ({
    kind: 'addLineTable',
    entity: entity(of),
    label,
    fields,
});
const text = (label) => ({ label, type: 'text', required: true });
const total = (of, line, from) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(of),
    value: {
        kind: 'total',
        label: 'Cost together',
        relationId: (0, record_follows_fixture_js_1.id)('relation', `${line}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, record_follows_fixture_js_1.id)('field', from),
    },
});
const moveButton = (more = {}) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Move chosen lines',
    source: entity(exports.WO),
    gate: {
        states: [
            (0, record_follows_fixture_js_1.id)('state', 'work_order_open'),
            (0, record_follows_fixture_js_1.id)('state', 'work_order_under_way'),
        ],
    },
    target: {
        kind: 'moveLines',
        lines: (0, record_follows_fixture_js_1.id)('relation', `${exports.TASK}_parent`),
        along: [
            {
                lines: (0, record_follows_fixture_js_1.id)('relation', `${exports.PARTS}_parent`),
                by: (0, record_follows_fixture_js_1.id)('relation', `${exports.PARTS}_task`),
            },
        ],
        same: [(0, record_follows_fixture_js_1.id)('relation', 'work_order_unit')],
        ...more,
    },
});
exports.moveButton = moveButton;
exports.moveGoods = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Move to another delivery',
    source: entity(exports.DELIVERY),
    gate: { states: [(0, record_follows_fixture_js_1.id)('state', 'delivery_draft')] },
    target: {
        kind: 'moveLines',
        lines: (0, record_follows_fixture_js_1.id)('relation', `${exports.GOODS}_parent`),
    },
};
/** `made`: a button makes the tasks, so no total can count them. */
const linesMoveTypes = (made = false) => {
    const types = [
        (0, record_follows_fixture_js_1.type)('Unit', []),
        (0, record_follows_fixture_js_1.type)('Work order', []),
        (0, record_follows_fixture_js_1.link)(exports.WO, 'Customer', '../party'),
        (0, record_follows_fixture_js_1.link)(exports.WO, 'Unit', 'unit'),
        (0, record_follows_fixture_js_1.life)(exports.WO, [
            { label: 'Open' },
            { label: 'Under way', role: 'inProgress' },
            { label: 'Done', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
        ], [
            { label: 'Start', from: 'Open', to: 'Under way' },
            { label: 'Finish', from: 'Under way', to: 'Done' },
            { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
        ]),
        // What a work order is made from: a stage of a job, with tasks of its own.
        (0, record_follows_fixture_js_1.type)('Stage of work', []),
        (0, record_follows_fixture_js_1.link)(exports.STAGE, 'Customer', '../party'),
        (0, record_follows_fixture_js_1.link)(exports.STAGE, 'Unit', 'unit'),
        lines(exports.STAGE, 'Tasks', [
            text('Task'),
            number('Hours', 2),
            number('Cost', 2, { required: true }),
        ]),
        (0, record_follows_fixture_js_1.link)(exports.WO, 'Stage of work', exports.STAGE),
        lines(exports.WO, 'Tasks', [
            text('Task'),
            number('Hours', 2),
            number('Cost', 2, { required: true }),
        ]),
        lines(exports.WO, 'Parts', [text('Part'), number('Needed', 0)]),
        (0, record_follows_fixture_js_1.link)(exports.PARTS, 'Task', exports.TASK),
        ...(made ? [] : [total(exports.WO, exports.TASK, `${exports.TASK}_cost`)]),
        {
            kind: 'extendLifecycle',
            entity: entity(exports.WO),
            states: [],
            transitions: [],
            editableIn: ['Under way'],
        },
        (0, record_follows_fixture_js_1.type)('Delivery', []),
        (0, record_follows_fixture_js_1.link)(exports.DELIVERY, 'Customer', '../party'),
        (0, record_follows_fixture_js_1.life)(exports.DELIVERY, [{ label: 'Draft' }, { label: 'Confirmed' }], [
            { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
            { label: 'Reopen', from: 'Confirmed', to: 'Draft' },
        ]),
        lines(exports.DELIVERY, 'Order lines', [text('Goods'), number('Quantity', 0)]),
    ].map(fixTarget);
    const drawn = (0, record_follows_fixture_js_1.applyFollows)(types);
    if (drawn.status !== 'applied')
        throw new Error(JSON.stringify(drawn));
    return [
        ...types,
        ...(0, index_js_1.draftTimeEntries)(drawn.authored, {
            entityId: entity(exports.TASK),
        }),
    ];
};
exports.linesMoveTypes = linesMoveTypes;
/** The customer is the platform's own party. */
const fixTarget = (one) => one.kind === 'addLink' && String(one.target).includes('../')
    ? { ...one, target: 'northstar.app:entity.party' }
    : one;
/** A stage makes its work order, once, and that press can be undone. */
const makes = [
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make work order',
        source: entity(exports.STAGE),
        target: {
            kind: 'create',
            entity: entity(exports.WO),
            backLink: (0, record_follows_fixture_js_1.id)('relation', `${exports.WO}_stage_of_work`),
            header: [
                { from: (0, record_follows_fixture_js_1.id)('field', `${exports.STAGE}_name`), to: (0, record_follows_fixture_js_1.id)('field', `${exports.WO}_name`) },
                ...['customer', 'unit'].map((name) => ({
                    from: (0, record_follows_fixture_js_1.id)('relation', `${exports.STAGE}_${name}`),
                    to: (0, record_follows_fixture_js_1.id)('relation', `${exports.WO}_${name}`),
                })),
            ],
            lines: {
                from: (0, record_follows_fixture_js_1.id)('relation', `${exports.STAGE}_lines_parent`),
                to: (0, record_follows_fixture_js_1.id)('relation', `${exports.TASK}_parent`),
                map: ['task', 'hours', 'cost'].map((name) => ({
                    from: (0, record_follows_fixture_js_1.id)('field', `${exports.STAGE}_lines_${name}`),
                    to: (0, record_follows_fixture_js_1.id)('field', `${exports.TASK}_${name}`),
                })),
            },
            repeat: 'once',
        },
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Undo this start',
        source: entity(exports.STAGE),
        target: { kind: 'takeBack', press: exports.MAKE },
    },
];
const linesMoveRelease = (more = []) => (0, record_follows_fixture_js_1.followsRelease)([...(0, exports.linesMoveTypes)(), (0, exports.moveButton)(), exports.moveGoods, ...more]);
exports.linesMoveRelease = linesMoveRelease;
/** An amount of a line that is worked out with a value of its record. */
const amounts = [
    {
        kind: 'addField',
        entity: entity(exports.DELIVERY),
        field: number('Part charged', 2),
    },
    { kind: 'addField', entity: entity(exports.GOODS), field: number('Price', 2) },
    { kind: 'addField', entity: entity(exports.GOODS), field: number('Amount', 2) },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(exports.GOODS),
        value: {
            kind: 'derived',
            fieldId: (0, record_follows_fixture_js_1.id)('field', `${exports.GOODS}_amount`),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, record_follows_fixture_js_1.id)('field', `${exports.GOODS}_price`) },
                right: {
                    kind: 'path',
                    relationIds: [(0, record_follows_fixture_js_1.id)('relation', `${exports.GOODS}_parent`)],
                    fieldId: (0, record_follows_fixture_js_1.id)('field', `${exports.DELIVERY}_part_charged`),
                },
            },
        },
    },
];
exports.PURCHASE = 'purchase';
exports.COST = 'job_cost';
exports.BUY = (0, record_follows_fixture_js_1.id)('operation', `${exports.WO}_${exports.PURCHASE}_generate`);
exports.NUMBERS = (0, record_follows_fixture_js_1.id)('sequence', exports.DELIVERY);
/**
 * What can stand on a record itself, and what a button makes of each of its
 * lines: a Purchase for every task, a Job cost that names its work order, time
 * on the work order, and a delivery that is numbered.
 */
const linesStandRelease = () => {
    const more = [
        (0, record_follows_fixture_js_1.type)('Purchase', [number('Cost', 2)]),
        (0, record_follows_fixture_js_1.link)(exports.PURCHASE, 'Work order', exports.WO),
        (0, record_follows_fixture_js_1.life)(exports.PURCHASE, [{ label: 'Open' }, { label: 'Called off' }], [
            {
                label: 'Call off',
                from: 'Open',
                to: 'Called off',
                cancels: true,
            },
        ]),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Buy for each task',
            source: entity(exports.WO),
            target: {
                kind: 'create',
                entity: entity(exports.PURCHASE),
                backLink: (0, record_follows_fixture_js_1.id)('relation', `${exports.PURCHASE}_${exports.WO}`),
                header: [
                    {
                        from: (0, record_follows_fixture_js_1.id)('field', `${exports.TASK}_task`),
                        to: (0, record_follows_fixture_js_1.id)('field', `${exports.PURCHASE}_name`),
                    },
                    {
                        from: (0, record_follows_fixture_js_1.id)('field', `${exports.TASK}_cost`),
                        to: (0, record_follows_fixture_js_1.id)('field', `${exports.PURCHASE}_cost`),
                    },
                ],
                perLine: { relation: (0, record_follows_fixture_js_1.id)('relation', `${exports.TASK}_parent`) },
                repeat: 'once',
            },
        },
        (0, record_follows_fixture_js_1.type)('Job cost', [number('Amount', 2)]),
        (0, record_follows_fixture_js_1.link)(exports.COST, 'Work order', exports.WO),
        {
            kind: 'declareNumbering',
            entity: entity(exports.DELIVERY),
            label: 'Delivery number',
            prefix: 'D',
            start: '0101',
            earlier: 'inOrder',
        },
    ];
    const drawn = (0, record_follows_fixture_js_1.applyFollows)([...(0, exports.linesMoveTypes)(), ...more]);
    if (drawn.status !== 'applied')
        throw new Error(JSON.stringify(drawn));
    return (0, exports.linesMoveRelease)([
        ...more,
        ...(0, index_js_1.draftTimeEntries)(drawn.authored, {
            entityId: entity(exports.WO),
        }),
    ]);
};
exports.linesStandRelease = linesStandRelease;
const linesMadeRelease = () => (0, record_follows_fixture_js_1.followsRelease)([
    ...(0, exports.linesMoveTypes)(true),
    ...makes,
    ...amounts,
    (0, exports.moveButton)(),
    exports.moveGoods,
]);
exports.linesMadeRelease = linesMadeRelease;
