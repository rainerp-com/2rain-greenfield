"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NUMBERED = exports.RECORD_STEPS = exports.oneThing = exports.HOURS_NEEDED = exports.NOT_THEIRS = exports.WHOSE = exports.ONE_THING = exports.PRICED = exports.TASK = exports.VISIT = exports.JOB = exports.ESTIMATE = exports.SERVICE = exports.READING = exports.MACHINE = exports.KIND = void 0;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: the records of a workshop without its stock:
 * machines with their meters and services, estimates that become jobs, tasks
 * of people, and prices worked out from a cost. Every change is one a
 * Customize form sends; nothing here is known to the program (rule 17).
 */
const proof_names_js_1 = require("./proof-names.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.KIND = 'custom_machine_types';
exports.MACHINE = 'custom_machines';
exports.READING = 'custom_readings';
exports.SERVICE = 'custom_services';
exports.ESTIMATE = 'custom_estimates';
exports.JOB = 'custom_jobs';
exports.VISIT = 'custom_visits';
exports.TASK = 'custom_tasks';
exports.PRICED = 'custom_priced_jobs';
const V = 'v6';
const named = { label: 'Name', type: 'text', required: true };
const text = (label) => ({ label, type: 'text' });
const day = (label) => ({ label, type: 'date' });
const number = (label, scale) => ({
    label,
    type: 'decimal',
    scale,
});
const f = (fieldId) => ({
    kind: 'field',
    fieldId: (0, proof_names_js_1.field)(fieldId),
});
const lit = (value) => ({ kind: 'decimalLiteral', value });
const math = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const round = (operand, scale) => ({
    kind: 'round',
    operand,
    scale,
    rounding: 'halfAwayFromZero',
});
const when = (operator, left, right, then, otherwise) => ({
    kind: 'conditional',
    when: { kind: 'compare', operator, left, right },
    then,
    else: otherwise,
});
const above = (line, fieldId) => ({
    kind: 'path',
    relationIds: [(0, proof_names_js_1.relation)(`${line}_parent`)],
    fieldId: (0, proof_names_js_1.field)(fieldId),
});
const derived = (type, fieldId, expression, absent = {}) => ({
    kind: 'addDerivedValue',
    schemaVersion: V,
    entity: (0, proof_names_js_1.entity)(type),
    value: {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(fieldId),
        expression,
        ...(Object.keys(absent).length && {
            absentAs: Object.entries(absent).map(([one, value]) => ({
                fieldId: (0, proof_names_js_1.field)(one),
                value,
            })),
        }),
    },
});
const lifecycle = (type, states, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: states[0][0],
    states: states.map(([label, role]) => ({ label, ...(role && { role }) })),
    transitions: moves.map(([label, from, to, cancels]) => ({
        label,
        from,
        to,
        ...(cancels && { cancels }),
    })),
});
const given = (operand) => ({
    schemaVersion: V,
    kind: 'required',
    operand: { schemaVersion: V, ...operand },
});
const own = (fieldId) => ({
    kind: 'field',
    fieldId: (0, proof_names_js_1.field)(fieldId),
    select: 'value',
});
const any = (...terms) => ({
    schemaVersion: V,
    kind: 'any',
    terms,
});
/** A field of the one record this one links to. */
const to = (linkId, fieldId) => ({
    kind: 'path',
    relationIds: [(0, proof_names_js_1.relation)(linkId)],
    fieldId: (0, proof_names_js_1.field)(fieldId),
});
const compare = (operator, left, right) => ({
    schemaVersion: V,
    kind: 'comparison',
    operator,
    left: { schemaVersion: V, ...left },
    right: { schemaVersion: V, ...right },
});
const machines = {
    name: 'Machines, known by one of five things',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)('party'),
            field: number('Account number', 0),
        },
        (0, three_in_one_setup_js_1.recordType)('Machine types', [named, number('Every hours', 0)]),
        // The program makes the first field the name every record needs.
        (0, three_in_one_setup_js_1.recordType)('Machines', [
            text('Number'),
            { ...text('Serial'), unique: 'company' },
            text('Second serial'),
            text('Plate'),
            text('Make and model'),
            { label: 'One of ours', type: 'yesNo' },
            number('Owner number', 0),
            number('Own hours', 0),
            number('Service hours', 0),
            number('Type hours', 0),
            day('Last service'),
            number('Hours at last service', 0),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.MACHINE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.MACHINE), 'Kind', (0, proof_names_js_1.entity)(exports.KIND), false),
        (0, three_in_one_setup_js_1.recordType)('Readings', [
            named,
            day('Read on'),
            number('Hours', 1),
            text('Reason'),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.READING), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE)),
        (0, three_in_one_setup_js_1.recordType)('Services', [
            named,
            day('Done on'),
            number('Hours', 1),
            text('Reason'),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SERVICE), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE)),
        lifecycle(exports.SERVICE, [['Open'], ['Done', 'success']], [
            ['Finish', 'Open', 'Done'],
            ['Reopen', 'Done', 'Open'],
        ]),
    ]),
};
/** S40: a machine's own figure, else its type's. */
const interval = {
    name: 'The closest interval counts',
    draft: () => (0, three_in_one_setup_js_1.set)([
        derived(exports.MACHINE, `${exports.MACHINE}_type_hours`, {
            kind: 'path',
            relationIds: [(0, proof_names_js_1.relation)(`${exports.MACHINE}_kind`)],
            fieldId: (0, proof_names_js_1.field)(`${exports.KIND}_every_hours`),
        }, {}),
        derived(exports.MACHINE, `${exports.MACHINE}_service_hours`, when('greaterThan', f(`${exports.MACHINE}_own_hours`), lit('0'), f(`${exports.MACHINE}_own_hours`), f(`${exports.MACHINE}_type_hours`)), { [`${exports.MACHINE}_own_hours`]: '0', [`${exports.MACHINE}_type_hours`]: '0' }),
    ]),
};
const reading = (type, dayField) => ({
    kind: 'addMeterReading',
    entity: (0, proof_names_js_1.entity)(type),
    meter: 'Hours',
    link: (0, proof_names_js_1.relation)(`${type}_machine`),
    dayField: (0, proof_names_js_1.field)(`${type}_${dayField}`),
    readingField: (0, proof_names_js_1.field)(`${type}_hours`),
    reasonField: (0, proof_names_js_1.field)(`${type}_reason`),
});
const service = {
    name: 'A machine is due for service',
    draft: () => (0, three_in_one_setup_js_1.set)([
        reading(exports.READING, 'read_on'),
        reading(exports.SERVICE, 'done_on'),
        {
            kind: 'declareDue',
            entity: (0, proof_names_js_1.entity)(exports.MACHINE),
            followUp: (0, proof_names_js_1.relation)(`${exports.SERVICE}_machine`),
            label: 'Service',
            every: '4',
            unit: 'month',
            soonDays: '14',
            meter: 'Hours',
            useField: (0, proof_names_js_1.field)(`${exports.MACHINE}_service_hours`),
            useSoon: '20',
            doneStates: [`${proof_names_js_1.N}state.${exports.SERVICE}_done`],
            doneDay: (0, proof_names_js_1.field)(`${exports.SERVICE}_done_on`),
            startDay: (0, proof_names_js_1.field)(`${exports.MACHINE}_last_service`),
            startReading: (0, proof_names_js_1.field)(`${exports.MACHINE}_hours_at_last_service`),
        },
    ]),
};
const LINE_FIELDS = [
    { label: 'Work', type: 'text', required: true },
    number('Quantity', 2),
    { ...number('Hours', 2), required: true },
    number('Unit price', 3),
    { ...number('Amount', 2), required: true },
];
const papers = {
    name: 'Estimates and jobs',
    draft: () => (0, three_in_one_setup_js_1.set)([
        ...[
            ['Estimates', exports.ESTIMATE],
            ['Jobs', exports.JOB],
        ].flatMap(([label, type]) => [
            (0, three_in_one_setup_js_1.recordType)(label, [
                named,
                { label: 'For ourselves', type: 'yesNo' },
                number('Agreed amount', 2),
                number('Quoted hours', 2),
                number('Account', 0),
                text('Reason'),
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), 'Customer', (0, proof_names_js_1.entity)('party'), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE), false),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(type),
                label: 'Lines',
                fields: LINE_FIELDS,
            },
        ]),
        // A typed amount for some: the price of one, to a tenth of a cent.
        derived(`${exports.ESTIMATE}_lines`, `${exports.ESTIMATE}_lines_unit_price`, round(math('divide', f(`${exports.ESTIMATE}_lines_amount`), f(`${exports.ESTIMATE}_lines_quantity`)), 3)),
        ...[
            ['Total', 'amount', 'agreed_amount'],
            ['Hours of the lines', 'hours', 'quoted_hours'],
        ].flatMap(([label, of, kept]) => [
            {
                kind: 'addDerivedValue',
                schemaVersion: V,
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                value: {
                    kind: 'total',
                    label,
                    relationId: (0, proof_names_js_1.relation)(`${exports.ESTIMATE}_lines_parent`),
                    operator: 'sum',
                    aggregandFieldId: (0, proof_names_js_1.field)(`${exports.ESTIMATE}_lines_${of}`),
                },
            },
            // Kept with the estimate, so that a yes can copy it.
            derived(exports.ESTIMATE, `${exports.ESTIMATE}_${kept}`, { kind: 'value', label }),
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Estimate', (0, proof_names_js_1.entity)(exports.ESTIMATE), false),
        lifecycle(exports.ESTIMATE, [['Draft'], ['Accepted', 'success'], ['Rejected', 'blocked']], [
            ['Accept', 'Draft', 'Accepted'],
            ['Reject', 'Draft', 'Rejected'],
        ]),
        lifecycle(exports.JOB, [
            ['Draft'],
            ['Open', 'inProgress'],
            ['Completed', 'success'],
            ['Cancelled', 'blocked'],
        ], [
            ['Open job', 'Draft', 'Open'],
            ['Complete', 'Open', 'Completed'],
            ['Cancel', 'Draft', 'Cancelled', true],
        ]),
    ]),
};
const accepted = (0, returned_unit_setup_js_1.opening)({
    from: exports.ESTIMATE,
    action: 'Accept',
    opens: exports.JOB,
    copies: {
        Name: 'Name',
        Customer: 'Customer',
        'Agreed amount': 'Agreed amount',
        'Quoted hours': 'Quoted hours',
        Account: 'Account',
    },
    lines: {
        table: /^Lines/u,
        copies: {
            Work: 'Work',
            Quantity: 'Quantity',
            Hours: 'Hours',
            'Unit price': 'Unit price',
            Amount: 'Amount',
        },
    },
});
const rejected = {
    name: 'Reject asks why',
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
        action: 'Reject',
        requires: { kind: 'textGiven', field: (0, proof_names_js_1.field)(`${exports.ESTIMATE}_reason`) },
    }),
};
const visits = {
    name: 'Visits to a machine of a customer',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Visits', [
            named,
            { ...number('Account', 0), required: true },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Customer', (0, proof_names_js_1.entity)('party')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE)),
    ]),
};
const tasks = {
    name: 'Tasks of people',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Tasks', [
            named,
            day('Day'),
            { label: 'Order', type: 'decimal', scale: 0 },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TASK), 'Job', (0, proof_names_js_1.entity)(exports.JOB)),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TASK), 'Person', (0, proof_names_js_1.entity)('party')),
        lifecycle(exports.TASK, [['Open'], ['Done', 'success']], [
            ['Finish', 'Open', 'Done'],
            ['Open again', 'Done', 'Open'],
        ]),
    ]),
};
/** S20: "mine, not finished, by day and order", kept as a list. */
const mine = {
    name: 'A list of my open tasks',
    draft: () => ({
        kind: 'saveListView',
        surface: `${proof_names_js_1.N}surface.${exports.TASK}_list`,
        label: 'My open tasks',
        columns: ['name', 'day', 'order'].map((one) => `${proof_names_js_1.N}list_column.${exports.TASK}_list_${one}`),
        sort: ['day', 'order'].map((one) => ({
            column: `${proof_names_js_1.N}list_column.${exports.TASK}_list_${one}`,
            direction: 'ascending',
        })),
        filters: [
            { field: (0, proof_names_js_1.relation)(`${exports.TASK}_person`), viewer: 'linkedRecord' },
            {
                field: `${proof_names_js_1.N}derived_state_field.machine.${exports.TASK}`,
                value: `${proof_names_js_1.N}state.${exports.TASK}_open`,
            },
        ],
    }),
};
/** S10: the bands and rates of the general list, copied onto the job. */
const bands = {
    name: 'Prices worked out from cost',
    draft: () => {
        const line = `${exports.PRICED}_lines`;
        const cost = f(`${line}_cost`);
        return (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Priced jobs', [
                named,
                number('First band', 2),
                number('Second band', 2),
                number('Third band', 2),
            ]),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.PRICED),
                label: 'Parts',
                fields: [
                    { label: 'Part', type: 'text', required: true },
                    number('Quantity', 2),
                    number('Cost', 2),
                    number('List price', 2),
                    number('Typed price', 3),
                    number('Band', 2),
                    number('From cost', 3),
                    number('Unit price', 3),
                    number('Amount', 2),
                ],
            },
            derived(line, `${line}_band`, when('lessThan', cost, lit('20'), above(line, `${exports.PRICED}_first_band`), when('lessThan', cost, lit('80'), above(line, `${exports.PRICED}_second_band`), above(line, `${exports.PRICED}_third_band`)))),
            derived(line, `${line}_from_cost`, round(math('multiply', cost, f(`${line}_band`)), 3)),
            derived(line, `${line}_unit_price`, when('greaterThanOrEqual', f(`${line}_typed_price`), lit('0'), f(`${line}_typed_price`), {
                kind: 'greatest',
                left: f(`${line}_from_cost`),
                right: f(`${line}_list_price`),
            }), { [`${line}_typed_price`]: '-1', [`${line}_list_price`]: '0' }),
            derived(line, `${line}_amount`, round(math('multiply', f(`${line}_quantity`), f(`${line}_unit_price`)), 2)),
        ]);
    },
};
exports.ONE_THING = 'Give a number, a serial, a plate or make and model.';
exports.WHOSE = 'A job for a customer names the customer.';
exports.NOT_THEIRS = 'This machine belongs to another customer.';
exports.HOURS_NEEDED = 'Type the hours and the day of the service.';
/** S3, for a unit test: one of several texts has to be there. */
const KNOWN_BY = [
    'number',
    'serial',
    'second_serial',
    'plate',
    'make_and_model',
];
/** `from` 1 leaves out “Number”, which every machine has. */
const oneThing = (count, from = 0) => (0, proof_hire_stock_steps_js_1.rule)('machine_one_thing', exports.MACHINE, ['create', 'update'], KNOWN_BY[from], exports.ONE_THING, any(...KNOWN_BY.slice(from, count).map((one) => given(own(`${exports.MACHINE}_${one}`)))));
exports.oneThing = oneThing;
const rules = [
    (0, proof_hire_stock_steps_js_1.rule)('job_whose', exports.JOB, ['create', 'update'], 'account', exports.WHOSE, any(compare('equal', own(`${exports.JOB}_for_ourselves`), {
        kind: 'literal',
        scalar: { kind: 'boolean', value: true },
    }), given(own(`${exports.JOB}_account`)))),
    // S5: two links are not compared, but a number typed beside them is.
    ...[
        ['customer', 'custom_party_account_number'],
        ['machine', `${exports.MACHINE}_owner_number`],
    ].map(([one, number]) => (0, proof_hire_stock_steps_js_1.rule)(`visit_${one}_agrees`, exports.VISIT, ['create', 'update'], 'account', exports.NOT_THEIRS, compare('equal', own(`${exports.VISIT}_account`), to(`${exports.VISIT}_${one}`, number)))),
    (0, proof_hire_stock_steps_js_1.rule)('service_hours', exports.SERVICE, ['action_finish'], 'hours', exports.HOURS_NEEDED, {
        schemaVersion: V,
        kind: 'all',
        terms: ['hours', 'done_on'].map((one) => given(own(`${exports.SERVICE}_${one}`))),
    }),
];
exports.RECORD_STEPS = [
    machines,
    interval,
    service,
    papers,
    accepted,
    rejected,
    visits,
    tasks,
    mine,
    bands,
    ...rules,
];
/** S8: estimates and jobs give themselves a number. */
exports.NUMBERED = [
    [exports.ESTIMATE, 'Estimate number', 'E'],
    [exports.JOB, 'Job number', 'J'],
].map(([type, label, prefix]) => ({
    name: `${label}s`,
    draft: () => ({
        kind: 'declareNumbering',
        entity: (0, proof_names_js_1.entity)(type),
        label,
        prefix,
        start: '0001',
        earlier: 'inOrder',
    }),
}));
