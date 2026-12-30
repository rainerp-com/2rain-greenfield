"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_STEPS = exports.PART = exports.STOCK_LIST = exports.LIBRARY = exports.LABOUR = exports.SIZED = exports.OUTSIDE = exports.MATERIAL = exports.TASK = exports.SECTION = exports.JOB = void 0;
exports.reads = reads;
/**
 * PROOF-1, SCENARIOS-MAKE.md: jobs made of sections, each with tasks,
 * materials and outside work, and a library a section is filled from. Prices
 * are formulas of Customize; nothing here is known to the program.
 *
 * Jobs and sections are a test case only (rule 17).
 */
const proof_world_js_1 = require("./proof-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.JOB = 'custom_jobs';
exports.SECTION = 'custom_sections';
exports.TASK = `${exports.SECTION}_lines`;
exports.MATERIAL = `${exports.SECTION}_materials`;
exports.OUTSIDE = `${exports.SECTION}_outside_work`;
/** A section whose tasks and materials follow its sizes. */
exports.SIZED = 'custom_sized_sections';
exports.LABOUR = 'custom_labour_types';
exports.LIBRARY = 'custom_library_sections';
exports.STOCK_LIST = 'custom_library_materials';
exports.PART = 'custom_part_prices';
const named = { label: 'Name', type: 'text', required: true };
const number = (label, scale) => ({
    label,
    type: 'exactDecimal',
    precision: 20,
    scale,
});
const decimal = (label, scale) => ({
    label,
    type: 'decimal',
    scale,
});
const f = (fieldId) => ({
    kind: 'field',
    fieldId: (0, proof_world_js_1.field)(fieldId),
});
const of = (label) => ({ kind: 'value', label });
const literal = (value) => ({ kind: 'decimalLiteral', value });
const math = (operator) => (...terms) => terms.reduce((left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
}));
const plus = math('add');
const times = math('multiply');
const cents = (operand, scale = 2) => ({
    kind: 'round',
    operand,
    scale,
    rounding: 'halfAwayFromZero',
});
const atLeast = (left, value) => ({
    kind: 'compare',
    operator: 'greaterThanOrEqual',
    left,
    right: literal(value),
});
/** A number of the line's own record. */
const above = (line, fieldId) => ({
    kind: 'path',
    relationIds: [(0, proof_world_js_1.relation)(`${line}_parent`)],
    fieldId: (0, proof_world_js_1.field)(fieldId),
});
const derived = (type, fieldId, expression, absent = []) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_world_js_1.entity)(type),
    value: {
        kind: 'derived',
        fieldId: (0, proof_world_js_1.field)(fieldId),
        expression,
        ...(absent.length && {
            absentAs: absent.map((one) => ({ fieldId: (0, proof_world_js_1.field)(one), value: '0' })),
        }),
    },
});
/** What a person typed, also 0; else what is worked out. */
const typedOr = (typed, workedOut) => ({
    kind: 'conditional',
    when: atLeast(f(typed), '0'),
    then: f(typed),
    else: workedOut,
});
/** A figure of a record, worked out when it is read. */
const figure = (type, label, expression, typed = [], scale = 2) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_world_js_1.entity)(type),
    value: {
        kind: 'derivedTotal',
        label,
        expression,
        ...(typed.length && {
            absentAs: typed.map((one) => ({ fieldId: (0, proof_world_js_1.field)(one), value: '-1' })),
        }),
        scale,
    },
});
const COUNTED = ['Part of the job', 'Approved'];
const total = (type, label, through, aggregand, more = {}) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_world_js_1.entity)(type),
    value: {
        kind: 'total',
        label,
        relationId: (0, proof_world_js_1.relation)(through),
        operator: 'sum',
        aggregandFieldId: (0, proof_world_js_1.field)(aggregand),
        ...more,
    },
});
const task = (label, scale = 4) => number(label, scale);
/** A section and its line tables. A plain task has a quantity and the hours of
 * each; one of a sized section has hours per metre, per cap and fixed. */
function sectionType(label, sized) {
    const type = sized ? exports.SIZED : exports.SECTION;
    return [
        (0, three_in_one_setup_js_1.recordType)(label, [
            named,
            ...(sized
                ? [decimal('Metres', 2), decimal('Caps', 0), decimal('Times', 0)]
                : [
                    decimal('Typed price', 2),
                    decimal('Price typed', 2),
                    decimal('People', 0),
                    decimal('Hours a day', 2),
                    decimal('Typed days', 0),
                ]),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(type), 'Job', (0, proof_world_js_1.entity)(exports.JOB), !sized),
        ...(sized
            ? [
                (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(type), 'From the library', (0, proof_world_js_1.entity)(exports.LIBRARY), false),
                (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(type), 'Materials from', (0, proof_world_js_1.entity)(exports.STOCK_LIST), false),
            ]
            : []),
        {
            kind: 'declareLifecycle',
            entity: (0, proof_world_js_1.entity)(type),
            initial: 'New',
            states: [
                { label: 'New' },
                { label: 'Part of the job', role: 'success', locked: true },
                { label: 'Waiting', role: 'attention' },
                { label: 'Approved', role: 'success', locked: true },
                { label: 'Declined', role: 'blocked' },
            ],
            transitions: [
                { label: 'Include', from: 'New', to: 'Part of the job' },
                { label: 'Ask', from: 'New', to: 'Waiting' },
                { label: 'Approve', from: 'Waiting', to: 'Approved' },
                { label: 'Back to waiting', from: 'Approved', to: 'Waiting' },
                { label: 'Decline', from: 'Waiting', to: 'Declined' },
                { label: 'Ask again', from: 'Declined', to: 'Waiting' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: (0, proof_world_js_1.entity)(type),
            label: 'Tasks',
            fields: [
                { label: 'Task', type: 'text', required: true },
                ...(sized
                    ? [task('Per metre'), task('Per cap'), task('Fixed hours')]
                    : [task('Quantity', 2), task('Hours each')]),
                number('Rate', 2),
                ...(sized ? [task('Metre hours', 6), task('Cap hours', 6)] : []),
                number('Hours', 2),
                number('Price', 2),
                { label: 'Note', type: 'text' },
            ],
        },
        (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(`${type}_lines`), 'Labour type', (0, proof_world_js_1.entity)(exports.LABOUR), false),
        {
            kind: 'addLineTable',
            entity: (0, proof_world_js_1.entity)(type),
            label: 'Materials',
            fields: [
                { label: 'Material', type: 'text', required: true },
                ...(sized ? [task('Per metre'), task('Fixed quantity')] : []),
                number('Price each', 2),
                ...(sized ? [task('Metre quantity', 6)] : []),
                number('Quantity', 4),
                number('Price', 2),
            ],
        },
        ...(sized
            ? []
            : [
                {
                    kind: 'addLineTable',
                    entity: (0, proof_world_js_1.entity)(type),
                    label: 'Outside work',
                    fields: [
                        { label: 'Work', type: 'text', required: true },
                        { ...number('Cost', 2), required: true },
                        { ...number('Price', 2), required: true },
                    ],
                },
            ]),
    ];
}
/** The hours, quantities and prices of the lines. */
function lineFigures(type, sized) {
    const tasks = `${type}_lines`;
    const materials = `${type}_materials`;
    const product = (line, target, left, right) => derived(line, `${line}_${target}`, cents(times(f(`${line}_${left}`), f(`${line}_${right}`))), [`${line}_${left}`, `${line}_${right}`]);
    const perSize = (line, target, per, size) => derived(line, `${line}_${target}`, times(f(`${line}_${per}`), above(line, `${type}_${size}`)), [`${line}_${per}`]);
    const sum = (line, target, scale, of) => derived(line, `${line}_${target}`, cents(plus(...of.map((one) => f(`${line}_${one}`))), scale), of.map((one) => `${line}_${one}`));
    return [
        ...(sized
            ? [
                perSize(tasks, 'metre_hours', 'per_metre', 'metres'),
                perSize(tasks, 'cap_hours', 'per_cap', 'caps'),
                sum(tasks, 'hours', 2, ['metre_hours', 'cap_hours', 'fixed_hours']),
                perSize(materials, 'metre_quantity', 'per_metre', 'metres'),
                sum(materials, 'quantity', 4, ['metre_quantity', 'fixed_quantity']),
            ]
            : [product(tasks, 'hours', 'quantity', 'hours_each')]),
        product(tasks, 'price', 'hours', 'rate'),
        product(materials, 'price', 'quantity', 'price_each'),
    ];
}
const sectionFigures = [
    total(exports.SECTION, 'Hours', `${exports.TASK}_parent`, `${exports.TASK}_hours`),
    total(exports.SECTION, 'Labour', `${exports.TASK}_parent`, `${exports.TASK}_price`),
    total(exports.SECTION, 'Material price', `${exports.MATERIAL}_parent`, `${exports.MATERIAL}_price`),
    total(exports.SECTION, 'Outside price', `${exports.OUTSIDE}_parent`, `${exports.OUTSIDE}_price`),
    total(exports.SECTION, 'Outside cost', `${exports.OUTSIDE}_parent`, `${exports.OUTSIDE}_cost`),
    figure(exports.SECTION, 'Worked out price', plus(of('Labour'), of('Material price'), of('Outside price'))),
    figure(exports.SECTION, 'Section price', typedOr(`${exports.SECTION}_typed_price`, of('Worked out price')), [`${exports.SECTION}_typed_price`]),
    figure(exports.SECTION, 'Worked out days', {
        kind: 'round',
        operand: {
            kind: 'arithmetic',
            operator: 'divide',
            left: of('Hours'),
            right: times(f(`${exports.SECTION}_people`), f(`${exports.SECTION}_hours_a_day`)),
        },
        scale: 0,
        rounding: 'ceiling',
    }, [], 0),
    figure(exports.SECTION, 'Days', typedOr(`${exports.SECTION}_typed_days`, of('Worked out days')), [`${exports.SECTION}_typed_days`], 0),
    // The program adds up no worked-out figure of another record, so a job adds
    // what its untyped sections are made of, and the typed prices.
    derived(exports.SECTION, `${exports.SECTION}_price_typed`, f(`${exports.SECTION}_typed_price`), [
        `${exports.SECTION}_typed_price`,
    ]),
    ...['Labour', 'Material price', 'Outside price'].map((name) => total(exports.JOB, `${name} of sections`, `${exports.SECTION}_job`, `${exports.SECTION}_${name.toLowerCase().replace(' ', '_')}`, {
        stages: COUNTED,
        where: [
            { fieldId: (0, proof_world_js_1.field)(`${exports.SECTION}_typed_price`), operator: 'absent' },
        ],
        showOn: [],
    })),
    total(exports.JOB, 'Typed prices', `${exports.SECTION}_job`, `${exports.SECTION}_price_typed`, {
        stages: COUNTED,
        showOn: [],
    }),
    figure(exports.JOB, 'Job price', plus(of('Labour of sections'), of('Material price of sections'), of('Outside price of sections'), of('Typed prices'))),
];
/** One press adds a library section's tasks, another its materials. */
const fills = [
    [
        `${exports.SIZED}_lines`,
        exports.LIBRARY,
        'from_the_library',
        ['line_number', 'task', 'per_metre', 'per_cap', 'fixed_hours', 'rate'],
    ],
    [
        `${exports.SIZED}_materials`,
        exports.STOCK_LIST,
        'materials_from',
        ['line_number', 'material', 'per_metre', 'fixed_quantity', 'price_each'],
    ],
].map(([lines, from, sourceLink, names]) => ({
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: (0, proof_world_js_1.entity)(exports.SIZED),
    lines: (0, proof_world_js_1.relation)(`${lines}_parent`),
    sourceLink: (0, proof_world_js_1.relation)(`${exports.SIZED}_${sourceLink}`),
    sourceLines: (0, proof_world_js_1.relation)(`${from}_lines_parent`),
    quantity: (0, proof_world_js_1.field)(`${exports.SIZED}_times`),
    map: names.map((name) => ({
        from: (0, proof_world_js_1.field)(`${from}_lines_${name}`),
        to: (0, proof_world_js_1.field)(`${lines}_${name}`),
        scaled: false,
    })),
    states: ['new', 'part_of_the_job'].map((one) => `${proof_world_js_1.N}state.${exports.SIZED}_${one}`),
    mode: 'append',
}));
exports.PRICE_STEPS = [
    {
        name: 'Labour types and the library',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Labour types', [
                { ...named, unique: 'company' },
                decimal('Rate', 2),
            ]),
            (0, three_in_one_setup_js_1.recordType)('Library sections', [named]),
            {
                kind: 'addLineTable',
                entity: (0, proof_world_js_1.entity)(exports.LIBRARY),
                label: 'Tasks',
                fields: [
                    { label: 'Task', type: 'text', required: true },
                    number('Per metre', 4),
                    number('Per cap', 4),
                    number('Fixed hours', 4),
                    number('Rate', 2),
                ],
            },
            (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(`${exports.LIBRARY}_lines`), 'Labour type', (0, proof_world_js_1.entity)(exports.LABOUR), false),
            (0, three_in_one_setup_js_1.recordType)('Library materials', [named]),
            {
                kind: 'addLineTable',
                entity: (0, proof_world_js_1.entity)(exports.STOCK_LIST),
                label: 'Materials',
                fields: [
                    { label: 'Material', type: 'text', required: true },
                    number('Per metre', 4),
                    number('Fixed quantity', 4),
                    number('Price each', 2),
                ],
            },
        ]),
    },
    {
        name: 'Jobs',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Jobs', [named]),
            (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(exports.JOB), 'Customer', (0, proof_world_js_1.entity)('party')),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_world_js_1.entity)(exports.JOB),
                initial: 'Quote',
                states: [
                    { label: 'Quote' },
                    { label: 'Agreed', role: 'inProgress' },
                    { label: 'Closed', role: 'success' },
                    { label: 'Cancelled', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Agree', from: 'Quote', to: 'Agreed' },
                    { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
                    { label: 'Close', from: 'Agreed', to: 'Closed' },
                    { label: 'Reopen', from: 'Closed', to: 'Agreed' },
                    { label: 'Cancel', from: 'Quote', to: 'Cancelled', cancels: true },
                ],
            },
        ]),
    },
    {
        name: 'Sections with their tasks, materials and outside work',
        draft: () => (0, three_in_one_setup_js_1.set)([...sectionType('Sections', false)]),
    },
    {
        name: 'What a section and a job come to',
        draft: () => (0, three_in_one_setup_js_1.set)([...lineFigures(exports.SECTION, false), ...sectionFigures]),
    },
    {
        name: 'Sections whose lines follow their sizes, filled from the library',
        draft: () => (0, three_in_one_setup_js_1.set)([...sectionType('Sized sections', true)]),
    },
    {
        name: 'What a sized section comes to, and how it is filled',
        draft: () => (0, three_in_one_setup_js_1.set)([
            ...lineFigures(exports.SIZED, true),
            total(exports.SIZED, 'Hours', `${exports.SIZED}_lines_parent`, `${exports.SIZED}_lines_hours`),
            total(exports.SIZED, 'Labour', `${exports.SIZED}_lines_parent`, `${exports.SIZED}_lines_price`),
            ...fills,
        ]),
    },
    {
        name: 'An ordinary section joins a job only while it is a quote',
        draft: () => ({
            kind: 'guardMove',
            entity: (0, proof_world_js_1.entity)(exports.SECTION),
            action: 'Include',
            requires: {
                kind: 'linkedIn',
                link: (0, proof_world_js_1.relation)(`${exports.SECTION}_job`),
                states: ['Quote'],
            },
        }),
    },
    {
        name: 'What was agreed stays, but for an extra that is approved or withdrawn',
        draft: () => ({
            kind: 'declareKeptWhile',
            entity: (0, proof_world_js_1.entity)(exports.SECTION),
            link: (0, proof_world_js_1.relation)(`${exports.SECTION}_job`),
            linkedStates: ['agreed', 'closed'].map((one) => `${proof_world_js_1.N}state.${exports.JOB}_${one}`),
            states: ['part_of_the_job', 'approved'].map((one) => `${proof_world_js_1.N}state.${exports.SECTION}_${one}`),
            actions: ['approve', 'back_to_waiting'].map((one) => `${proof_world_js_1.N}transition.${exports.SECTION}_${one}`),
        }),
    },
    {
        name: 'A labour type can end; what names it keeps it',
        draft: () => ({
            kind: 'declareKeptLinks',
            entity: (0, proof_world_js_1.entity)(exports.LABOUR),
            links: [
                `${exports.LIBRARY}_lines_labour_type`,
                `${exports.TASK}_labour_type`,
                `${exports.SIZED}_lines_labour_type`,
            ].map(proof_world_js_1.relation),
        }),
    },
    {
        name: 'What a customer pays for a part',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Part prices', [
                named,
                decimal('Customer price', 2),
                decimal('Cost', 2),
                decimal('List price', 2),
                decimal('Markup', 2),
                decimal('Cost and markup', 2),
                decimal('Price', 2),
            ]),
            derived(exports.PART, `${exports.PART}_markup`, {
                kind: 'conditional',
                when: {
                    kind: 'compare',
                    operator: 'lessThanOrEqual',
                    left: f(`${exports.PART}_cost`),
                    right: literal('20'),
                },
                then: literal('1.5'),
                else: {
                    kind: 'conditional',
                    when: {
                        kind: 'compare',
                        operator: 'lessThanOrEqual',
                        left: f(`${exports.PART}_cost`),
                        right: literal('100'),
                    },
                    then: literal('1.3'),
                    else: literal('1'),
                },
            }),
            derived(exports.PART, `${exports.PART}_cost_and_markup`, cents(times(f(`${exports.PART}_cost`), f(`${exports.PART}_markup`)))),
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: (0, proof_world_js_1.entity)(exports.PART),
                value: {
                    kind: 'derived',
                    fieldId: (0, proof_world_js_1.field)(`${exports.PART}_price`),
                    expression: {
                        kind: 'conditional',
                        when: atLeast(f(`${exports.PART}_customer_price`), '0'),
                        then: f(`${exports.PART}_customer_price`),
                        else: {
                            kind: 'greatest',
                            left: f(`${exports.PART}_cost_and_markup`),
                            right: f(`${exports.PART}_list_price`),
                        },
                    },
                    absentAs: [
                        { fieldId: (0, proof_world_js_1.field)(`${exports.PART}_customer_price`), value: '-1' },
                        { fieldId: (0, proof_world_js_1.field)(`${exports.PART}_list_price`), value: '0' },
                    ],
                },
            },
        ]),
    },
];
/** The value a page shows under a label's own field. */
function reads(w) {
    const { app } = w;
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    /** A fill, seen first and then confirmed, as its page does it. */
    const fill = async (type, id, name) => {
        const local = `${type}_fill_${name}`;
        const { input } = await app.runtime.entry.run(manager, (view) => app.runtime.operationGateway.previewLineFill(view, `${proof_world_js_1.N}operation.${local}`, id));
        return w.press(local, input);
    };
    const values = async (type, id) => (await w.world.read(type, id)).values;
    const shown = async (type, id, name) => {
        const all = await values(type, id);
        const key = Object.keys(all).find((one) => one.endsWith(`.${type}_${name}`) || one.endsWith(`.${name}`));
        const value = key === undefined ? undefined : all[key];
        return value === null || value === undefined
            ? undefined
            : typeof value === 'object'
                ? JSON.stringify(value)
                : String(value);
    };
    const lines = (type, parent) => w.world.list(`${proof_world_js_1.N}query.${type}_list`, {
        parentScope: { recordId: parent, relationId: (0, proof_world_js_1.relation)(`${type}_parent`) },
    });
    return { fill, shown, lines };
}
