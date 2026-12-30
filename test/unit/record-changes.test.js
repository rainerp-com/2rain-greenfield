"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** HISTORY-1: the list itself, from stored documents, without a database. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_changes_read_js_1 = require("../../packages/postgres-provider/src/record-changes-read.js");
const NS = 'northstar.app';
const at = (local) => `${NS}:field.custom_order_${local}`;
const type = (over = {}) => ({
    entityId: `${NS}:entity.custom_order`,
    label: 'Order',
    readQueryId: 'q',
    permissionId: 'p',
    stateFieldId: `${NS}:derived_state_field.machine.custom_order`,
    fields: [
        { id: at('price'), label: 'Price', compare: 'number' },
        { id: at('cost'), label: 'Cost', compare: 'number' },
        { id: at('total'), label: 'Total', compare: 'number' },
        { id: at('revision'), label: 'Drawing revision' },
        { id: at('currency'), label: 'Currency' },
        {
            id: `${NS}:relation.custom_order_customer`,
            label: 'Customer',
            target: `${NS}:entity.party`,
        },
        {
            id: `${NS}:derived_state_field.machine.custom_order`,
            label: 'State',
            options: [
                { id: 's.open', label: 'Open' },
                { id: 's.done', label: 'Done' },
            ],
        },
    ],
    ...over,
});
const RECORD = '10000000-0000-4000-8000-000000000001';
const LINE = '10000000-0000-4000-8000-000000000002';
const [ANNA, BEN] = ['a', 'b'];
const audit = (id) => id.replace(':', '.');
let serial = 0;
const value = (v) => v === null
    ? { state: 'CLEARED' }
    : { state: 'VALUE', representation: 'VALUE', value: v };
const document = (day, who, changes, over = {}) => ({
    id: String(serial++),
    entityId: `${NS}:entity.custom_order`,
    recordId: RECORD,
    at: `${day}T10:00:00.000Z`,
    actionId: 'edit',
    channel: 'UI',
    actorKind: 'HUMAN',
    actorId: who,
    humanId: who,
    releaseId: 'today',
    changes: changes.map(([fieldId, from, to]) => ({
        fieldId: audit(fieldId),
        oldState: value(from),
        newState: value(to),
    })),
    ...over,
});
const subject = (now, readable = type().fields.map(({ id }) => id)) => ({
    type: type(),
    recordId: RECORD,
    readable: new Set(readable),
    now,
});
const tell = (documents, record, lines = [], workedOut = []) => (0, record_changes_read_js_1.changesFrom)({
    record,
    lines,
    documents,
    names: new Map([
        [ANNA, 'Anna Example'],
        [BEN, 'Ben Example'],
    ]),
    workedOut: (releaseId) => new Set('today' in workedOut || !Array.isArray(workedOut)
        ? workedOut[releaseId ?? 'today']
        : workedOut),
    actionLabel: ({ actionId }) => actionId === 'post' ? 'Post the invoice' : 'Another action',
    linkName: (_, id) => id === 'known' ? 'North Yard' : 'a record you cannot open',
});
const values = (told) => told.changes.map((c) => c.what.kind === 'value'
    ? [
        c.at.slice(0, 10),
        c.who.kind === 'person' ? c.who.name : c.who.kind,
        c.what.label,
        c.what.from && 'text' in c.what.from
            ? c.what.from.text
            : (c.what.from?.value ?? null),
        c.what.to && 'text' in c.what.to
            ? c.what.to.text
            : (c.what.to?.value ?? null),
    ]
    : [c.at.slice(0, 10), c.what.kind]);
(0, node_test_1.default)('a price from 85.00 to 90.00 on 3 March and back on 5 March: two rows, right names, newest first', () => {
    const told = tell([
        document('2026-03-05', BEN, [[at('price'), '90.00', '85.00']]),
        document('2026-03-03', ANNA, [[at('price'), '85.00', '90.00']]),
    ], subject({ [at('price')]: '85.000000000' }));
    strict_1.default.deepEqual(values(told), [
        ['2026-03-05', 'Ben Example', 'Price', '90.00', '85.00'],
        ['2026-03-03', 'Anna Example', 'Price', '85.00', '90.00'],
    ]);
    strict_1.default.equal(told.leftOut, false);
});
(0, node_test_1.default)('a field the person may not read is left out and said to be, wherever it stands', () => {
    const told = tell([
        document('2026-03-05', BEN, [
            [at('cost'), '41.17', '52.93'],
            [at('price'), '85.00', '90.00'],
        ]),
        document('2026-03-03', ANNA, [[at('cost'), '40.00', '41.17']]),
    ], subject({ [at('price')]: '90.00' }, [at('price')]));
    strict_1.default.deepEqual(values(told), [
        ['2026-03-05', 'Ben Example', 'Price', '85.00', '90.00'],
    ]);
    strict_1.default.equal(told.leftOut, true);
    strict_1.default.doesNotMatch(JSON.stringify(told), /41\.17|52\.93|40\.00/u);
});
(0, node_test_1.default)('what a posting stored beside its record is named by the action, never by a figure', () => {
    const told = tell([
        document('2026-03-05', BEN, [['northstar.ledger.fact.cost', null, '733.10']], { actionId: 'post' }),
    ], subject({}));
    strict_1.default.deepEqual(told.changes.map(({ what }) => what), [{ kind: 'action', label: 'Post the invoice' }]);
    strict_1.default.doesNotMatch(JSON.stringify(told), /733/u);
});
(0, node_test_1.default)('a value that changed without a document is said to have, with no name', () => {
    const told = tell([
        document('2026-03-05', BEN, [[at('price'), '95.00', '90.00']]),
        document('2026-03-03', ANNA, [[at('price'), '80.00', '85.00']]),
    ], subject({ [at('price')]: '99.00' }));
    strict_1.default.deepEqual(values(told), [
        ['2026-03-05', 'unrecorded', 'Price', '90.00', '99.00'],
        ['2026-03-05', 'Ben Example', 'Price', '95.00', '90.00'],
        ['2026-03-05', 'unrecorded', 'Price', '85.00', '95.00'],
        ['2026-03-03', 'Anna Example', 'Price', '80.00', '85.00'],
    ]);
    strict_1.default.deepEqual(told.changes.map(({ unrecorded }) => unrecorded), ['since', undefined, 'before', undefined]);
});
(0, node_test_1.default)('an amount carries the currency it had then', () => {
    const told = tell([
        document('2026-03-05', BEN, [[at('currency'), 'CAD', 'USD']]),
        document('2026-03-03', ANNA, [[at('price'), '85.00', '90.00']]),
    ], subject({ [at('price')]: '90.00', [at('currency')]: 'USD' }));
    const [, price] = told.changes;
    strict_1.default.ok(price?.what.kind === 'value');
    strict_1.default.equal(price.what.toValues[at('currency')], 'CAD');
    strict_1.default.equal(price.what.fromValues[at('currency')], 'CAD');
    strict_1.default.equal(price.what.fromValues[at('price')], '85.00');
});
(0, node_test_1.default)('a worked-out total, a resent value and an automatic step', () => {
    const state = `${NS}:derived_state_field.machine.custom_order`;
    const told = tell([
        document('2026-03-06', BEN, [[state, 's.open', 's.done']], {
            channel: 'WORKFLOW',
        }),
        document('2026-03-05', BEN, [
            [at('price'), '85.00', '85.0'],
            [at('total'), '85.00', '90.00'],
        ]),
        document('2026-03-04', BEN, [
            [`${NS}:relation.custom_order_customer`, 'known', 'hidden'],
        ]),
    ], subject({ [at('price')]: '85.00', [state]: 's.done' }), [], [at('total')]);
    strict_1.default.deepEqual(values(told), [
        ['2026-03-06', 'automatic', 'State', 'Open', 'Done'],
        [
            '2026-03-04',
            'Ben Example',
            'Customer',
            'North Yard',
            'a record you cannot open',
        ],
    ]);
    strict_1.default.equal(told.workedOut, true);
});
(0, node_test_1.default)('a line changed through its record stands under the line; one that may not be opened is left out', () => {
    const lineField = `${NS}:field.custom_order_lines_price`;
    const line = {
        type: type({
            entityId: `${NS}:entity.custom_order_lines`,
            label: 'Lines',
            stateFieldId: null,
            fields: [{ id: lineField, label: 'Unit price' }],
        }),
        recordId: LINE,
        line: { type: 'Lines', name: 'Rope (no. 1)' },
        readable: new Set([lineField]),
        now: { [lineField]: '7.00' },
    };
    const through = document('2026-03-05', BEN, [
        [`line.${LINE}.${audit(lineField)}`, '6.00', '7.00'],
    ]);
    const told = tell([through], subject({}), [line]);
    strict_1.default.deepEqual(values(told), [
        ['2026-03-05', 'Ben Example', 'Unit price', '6.00', '7.00'],
    ]);
    strict_1.default.equal(told.changes[0].line?.name, 'Rope (no. 1)');
    const without = tell([through], subject({}));
    strict_1.default.deepEqual(without.changes, []);
    strict_1.default.equal(without.leftOut, true);
});
/** What the posting service writes beside its record, in words of its own. */
const posting = (from, to, over = {}) => ({
    actionId: 'capability',
    posting: { label: 'Posted' },
    changes: [
        { fieldId: 'state', oldState: value(from), newState: value(to) },
        {
            fieldId: 'quantityDelta',
            oldState: { state: 'ABSENT' },
            newState: value(['-1', '1']),
        },
    ],
    ...over,
});
(0, node_test_1.default)('the link of a line to its own record is no change that is left out', () => {
    const parent = `${NS}:relation.custom_order_lines_parent`;
    const lineType = type({
        entityId: `${NS}:entity.custom_order_lines`,
        label: 'Lines',
        stateFieldId: null,
        parents: [parent],
        fields: [{ id: at('qty'), label: 'Quantity', compare: 'number' }],
    });
    const line = {
        type: lineType,
        recordId: LINE,
        line: { type: 'Lines', name: 'Rope (no. 1)' },
        readable: new Set([at('qty')]),
        now: { [at('qty')]: '2' },
    };
    const added = document('2026-03-05', ANNA, [], { recordId: LINE });
    const made = {
        ...added,
        entityId: lineType.entityId,
        changes: [
            {
                fieldId: 'recordLifecycle',
                oldState: { state: 'ABSENT' },
                newState: value('created'),
            },
            {
                fieldId: audit(at('qty')),
                oldState: { state: 'ABSENT' },
                newState: value('2'),
            },
            {
                fieldId: audit(parent),
                oldState: { state: 'ABSENT' },
                newState: value(RECORD),
            },
        ],
    };
    const told = tell([made], subject({}), [line]);
    strict_1.default.deepEqual(values(told), [['2026-03-05', 'created']]);
    strict_1.default.equal(told.leftOut, false);
});
(0, node_test_1.default)('a unit handed over and returned: one row each, and its stage did not change', () => {
    const state = `${NS}:derived_state_field.machine.custom_order`;
    const told = tell([
        document('2026-03-06', BEN, [], posting('reviewed', 'posted', { posting: { label: 'Returned' } })),
        document('2026-03-05', BEN, [], posting('reviewed', 'posted', { posting: { label: 'Handed over' } })),
        document('2026-03-04', ANNA, [[state, 's.done', 's.open']]),
    ], subject({ [state]: 's.open' }));
    strict_1.default.deepEqual(told.changes.map(({ who, what }) => [
        who.kind === 'person' ? who.name : who.kind,
        what.kind === 'action' ? what.label : what.kind,
    ]), [
        ['Ben Example', 'Returned'],
        ['Ben Example', 'Handed over'],
        ['Anna Example', 'value'],
    ]);
    strict_1.default.equal(told.leftOut, false);
});
(0, node_test_1.default)('a posted goods receipt is one row with the person, not a stage nobody recorded', () => {
    const field = at('state_choice');
    const receipt = {
        ...subject({ [field]: 'o.posted' }),
        type: type({
            stateFieldId: null,
            fields: [
                {
                    id: field,
                    label: 'State',
                    options: [
                        { id: 'o.draft', label: 'draft' },
                        { id: 'o.posted', label: 'posted' },
                    ],
                },
            ],
        }),
        readable: new Set([field]),
    };
    const made = document('2026-03-03', ANNA, [[field, null, 'o.draft']]);
    const told = tell([
        document('2026-03-05', BEN, [], posting('draft', 'posted', {
            posting: {
                label: 'Posted',
                state: { fieldId: field, from: 'o.draft', to: 'o.posted' },
            },
        })),
        {
            ...made,
            changes: [
                {
                    fieldId: 'recordLifecycle',
                    oldState: { state: 'ABSENT' },
                    newState: value('created'),
                },
                ...made.changes,
            ],
        },
    ], receipt);
    strict_1.default.deepEqual(told.changes.map(({ at: when, who, what }) => [
        when.slice(0, 10),
        who.kind === 'person' ? who.name : who.kind,
        what.kind === 'action' ? what.label : what.kind,
    ]), [
        ['2026-03-05', 'Ben Example', 'Posted'],
        ['2026-03-03', 'Anna Example', 'created'],
    ]);
});
(0, node_test_1.default)('a text is compared as text, a number by its value', () => {
    const told = tell([
        document('2026-03-05', BEN, [
            [at('revision'), '1.10', '1.1'],
            [at('price'), '85.00', '85.0'],
        ]),
    ], subject({ [at('revision')]: '1.1', [at('price')]: '85.000' }));
    strict_1.default.deepEqual(values(told), [
        ['2026-03-05', 'Ben Example', 'Drawing revision', '1.10', '1.1'],
    ]);
});
(0, node_test_1.default)('what people typed before a field was worked out stays listed', () => {
    const told = tell([
        document('2026-03-12', BEN, [[at('price'), '64.00', '72.00']]),
        document('2026-03-03', ANNA, [[at('price'), '85.00', '90.00']], {
            releaseId: 'typed',
        }),
    ], subject({ [at('price')]: '72.00' }), [], { today: [at('price')], typed: [] });
    strict_1.default.deepEqual(values(told), [
        ['2026-03-03', 'Anna Example', 'Price', '85.00', '90.00'],
    ]);
    strict_1.default.equal(told.workedOut, true);
    // Nothing was worked out while a document stood: nothing is said of it.
    const typed = tell([
        document('2026-03-03', ANNA, [[at('price'), '85.00', '90.00']], {
            releaseId: 'typed',
        }),
    ], subject({ [at('price')]: '90.00' }), [], { today: [at('price')], typed: [] });
    strict_1.default.equal(typed.workedOut, false);
});
(0, node_test_1.default)('the postings of one press on a record are one row; an owner’s document says its stage', () => {
    const corrected = (day) => document(day, BEN, [], posting('reviewed', 'posted', {
        posting: { label: 'Hand-over or return corrected', press: 'one' },
    }));
    const told = tell([corrected('2026-03-05'), corrected('2026-03-05')], subject({}));
    strict_1.default.deepEqual(told.changes.map(({ what }) => what), [{ kind: 'action', label: 'Hand-over or return corrected' }]);
    const state = `${NS}:derived_state_field.machine.custom_order`;
    const taken = tell([
        document('2026-03-05', BEN, [], posting('s.open', 's.done', {
            posting: { label: 'Take from stock', stage: state },
        })),
    ], subject({ [state]: 's.done' }));
    strict_1.default.deepEqual(values(taken), [
        ['2026-03-05', 'Ben Example', 'State', 'Open', 'Done'],
    ]);
});
(0, node_test_1.default)('a limit that the going live emptied is told as a change of that field, or left out with it', () => {
    const limit = at('price');
    const kept = [
        document('2026-03-09', BEN, [[at('revision'), 'A', 'B']]),
        document('2026-03-02', ANNA, [[limit, '50', '0']]),
    ];
    const emptied = (older = false, day = '2026-03-05') => (0, record_changes_read_js_1.withEmptied)(kept, [
        {
            at: new Date(`${day}T10:00:00.000Z`),
            fieldId: limit,
            releaseId: 'today',
            sentence: 'The credit limit was 0.',
        },
    ], { entityId: type().entityId, recordId: RECORD, older });
    const now = { [limit]: null, [at('revision')]: 'B' };
    const told = tell(emptied(), subject(now));
    strict_1.default.deepEqual(values(told), [
        ['2026-03-09', 'Ben Example', 'Drawing revision', 'A', 'B'],
        ['2026-03-05', 'automatic', 'Price', '0', null],
        ['2026-03-02', 'Anna Example', 'Price', '50', '0'],
    ]);
    strict_1.default.equal(told.leftOut, false);
    // Who may not read the limit is told that something is left out, no more.
    const less = tell(emptied(), subject(now, [at('revision')]));
    strict_1.default.deepEqual(values(less), [
        ['2026-03-09', 'Ben Example', 'Drawing revision', 'A', 'B'],
    ]);
    strict_1.default.equal(less.leftOut, true);
    strict_1.default.doesNotMatch(JSON.stringify(less), /limit|"0"|"50"|Price/u);
    // One that stands behind older changes is told when they are.
    strict_1.default.equal(emptied(true, '2026-03-01').length, 2);
    strict_1.default.equal(emptied(false, '2026-03-01').at(-1).at.slice(0, 10), '2026-03-01');
});
