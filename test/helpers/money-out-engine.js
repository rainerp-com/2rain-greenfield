"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moneyOutEngine = exports.OUT_FIELDS = exports.OUT_TYPES = exports.BILL_SAID = exports.BILL_TWICE_IN = exports.BILL_TWICE = exports.BILL_LATE = exports.OUT_LIMIT = exports.OUT_PARTS = exports.OUT = exports.MONEY_OUT = exports.MONEY_OUT_PROVIDER = void 0;
/**
 * SMART-LIST-1, RULE ZERO 11: an engine that only the tests register, over
 * record types the tests make up: what repair bills and machine hires still
 * have to bring in. No runtime code knows it. A list over it, made in
 * Customize, has to work by its declaration alone.
 *
 * It is imported by a compile worker too (`--import`), so this half reads no
 * database.
 */
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const P = 'acme.moneyout';
exports.MONEY_OUT_PROVIDER = P;
exports.MONEY_OUT = `${P}:source.open`;
exports.OUT = {
    record: `${P}:column.record`,
    name: `${P}:column.name`,
    kind: `${P}:column.kind`,
    due: `${P}:column.due`,
    late: `${P}:column.late`,
    left: `${P}:column.left`,
    currency: `${P}:column.currency`,
    asked: `${P}:column.asked`,
    said: `${P}:column.said`,
};
exports.OUT_PARTS = {
    bills: `${P}:part.bills`,
    hires: `${P}:part.hires`,
};
exports.OUT_LIMIT = 500;
/** Figures of a repair bill: known for every one, but for the last. */
exports.BILL_LATE = `${P}:figure.bill_late`;
exports.BILL_TWICE = `${P}:figure.bill_twice`;
exports.BILL_TWICE_IN = `${P}:figure.bill_twice_currency`;
exports.BILL_SAID = `${P}:figure.bill_said`;
const N = 'northstar.app:';
exports.OUT_TYPES = {
    bills: `${N}entity.custom_repair_bill`,
    hires: `${N}entity.custom_machine_hire`,
};
exports.OUT_FIELDS = {
    bills: {
        name: `${N}field.custom_repair_bill_name`,
        due: `${N}field.custom_repair_bill_due`,
        left: `${N}field.custom_repair_bill_left`,
    },
    hires: {
        name: `${N}field.custom_machine_hire_name`,
        due: `${N}field.custom_machine_hire_back`,
        left: `${N}field.custom_machine_hire_rate`,
        currency: `${N}field.custom_machine_hire_currency`,
    },
};
const columns = [
    {
        columnId: exports.OUT.record,
        label: 'Record',
        value: {
            kind: 'record',
            typeIds: Object.values(exports.OUT_TYPES),
            title: { columnId: exports.OUT.name },
        },
    },
    { columnId: exports.OUT.name, label: 'Name', value: { kind: 'text' }, empty: true },
    {
        columnId: exports.OUT.kind,
        label: 'What it is',
        value: {
            kind: 'choice',
            options: [
                { optionId: exports.OUT_PARTS.bills, label: 'A bill' },
                { optionId: exports.OUT_PARTS.hires, label: 'A hire' },
            ],
        },
    },
    { columnId: exports.OUT.due, label: 'Due', value: { kind: 'date' }, empty: true },
    {
        columnId: exports.OUT.late,
        label: 'Days late',
        value: { kind: 'count', unit: 'days' },
        empty: true,
    },
    {
        columnId: exports.OUT.left,
        label: 'Left',
        value: { kind: 'money', currency: { columnId: exports.OUT.currency } },
        empty: true,
        adds: true,
        // Beyond its rows: an amount is told only to who may see it on the record.
        rests: {
            queryIds: [],
            fieldIds: [exports.OUT_FIELDS.bills.left, exports.OUT_FIELDS.hires.left],
        },
    },
    {
        columnId: exports.OUT.currency,
        label: 'Currency',
        value: { kind: 'text' },
        empty: true,
    },
    { columnId: exports.OUT.asked, label: 'Asked for', value: { kind: 'yesNo' } },
    {
        columnId: exports.OUT.said,
        label: 'In words',
        value: { kind: 'text' },
        empty: true,
        known: 'shown',
    },
];
/** Tests may put other answers in its place, as a later version of it would
 * give; they put these back. */
exports.moneyOutEngine = {
    provider: P,
    figures: (revision) => {
        const there = (revision
            .entities ?? []).some(({ entityId }) => entityId === exports.OUT_TYPES.bills);
        if (!there)
            return [];
        const of = {
            ofTypeId: exports.OUT_TYPES.bills,
            speaksOf: 'now',
            limits: { rows: exports.OUT_LIMIT },
        };
        const queryIds = [`${N}query.custom_repair_bill_list`];
        return [
            {
                ...of,
                figureId: exports.BILL_LATE,
                label: 'Days late',
                value: { kind: 'count', unit: 'days' },
                known: 'every',
                rests: { queryIds, fieldIds: [exports.OUT_FIELDS.bills.due] },
            },
            {
                ...of,
                figureId: exports.BILL_TWICE,
                label: 'Twice what is left',
                value: { kind: 'money', currency: { columnId: exports.BILL_TWICE_IN } },
                beside: [
                    {
                        columnId: exports.BILL_TWICE_IN,
                        label: 'Currency',
                        value: { kind: 'text' },
                    },
                ],
                known: 'every',
                rests: { queryIds, fieldIds: [exports.OUT_FIELDS.bills.left] },
            },
            {
                ...of,
                figureId: exports.BILL_SAID,
                label: 'In words',
                value: { kind: 'text' },
                known: 'shown',
                rests: { queryIds, fieldIds: [] },
            },
        ];
    },
    sources: (revision) => {
        const entities = new Set((revision
            .entities ?? []).map(({ entityId }) => String(entityId)));
        const parts = ['bills', 'hires'].filter((part) => entities.has(exports.OUT_TYPES[part]));
        if (parts.length < 2)
            return [];
        return [
            {
                sourceId: exports.MONEY_OUT,
                label: 'Money still to come',
                row: 'One bill or hire, with what is still to be paid.',
                columns,
                standsFor: { columnId: exports.OUT.record },
                parts: parts.map((part) => ({
                    partId: exports.OUT_PARTS[part],
                    label: part === 'bills' ? 'Bills' : 'Hires',
                    rests: {
                        queryIds: [
                            `${N}query.${exports.OUT_TYPES[part].split(':entity.')[1]}_list`,
                        ],
                        fieldIds: [],
                        nameFieldIds: [exports.OUT_FIELDS[part].name],
                    },
                })),
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [exports.OUT.record],
                order: [{ columnId: exports.OUT.due, direction: 'ascending' }],
                limits: { rows: exports.OUT_LIMIT },
            },
        ];
    },
};
(0, engine_sources_js_1.registerEngineSourceProvider)(exports.moneyOutEngine);
