"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.idleDesign = exports.IDLE_LOADERS = exports.IDLE_LOADERS_INPUT = void 0;
/** CODE-READ-1: "which loaders stood idle while a customer was refused one". */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ID = 'tenant.sample';
exports.IDLE_LOADERS_INPUT = {
    title: 'Idle loaders while a customer was refused one',
    description: 'Loaders not hired for more than the given days, when a customer was refused one of that kind in the time they stood.',
};
/** The day is 30 June 2026: idle 25, 12 and 40 days; two requests refused. */
exports.IDLE_LOADERS = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'idle-loaders',
    label: exports.IDLE_LOADERS_INPUT.title,
    description: exports.IDLE_LOADERS_INPUT.description,
    inputs: [
        { key: 'today', label: 'Today', type: 'date' },
        {
            key: 'longerThan',
            label: 'Idle for more than (days)',
            type: 'integer',
        },
        {
            key: 'machines',
            label: 'Machines',
            type: 'rows',
            columns: [
                { key: 'id', label: 'Machine', type: 'text' },
                { key: 'name', label: 'Name', type: 'text' },
                { key: 'sort', label: 'Kind', type: 'text' },
                { key: 'back', label: 'Last back', type: 'date', optional: true },
            ],
        },
        {
            key: 'refused',
            label: 'Refused requests',
            type: 'rows',
            columns: [
                { key: 'sort', label: 'Kind', type: 'text' },
                { key: 'day', label: 'Day', type: 'date' },
            ],
        },
    ],
    outputs: [
        {
            key: 'idle',
            label: 'Idle machines',
            type: 'rows',
            columns: [
                { key: 'machine', label: 'Machine', type: 'text' },
                { key: 'name', label: 'Name', type: 'text' },
                { key: 'days', label: 'Days idle', type: 'integer' },
                { key: 'missed', label: 'Requests refused', type: 'integer' },
            ],
        },
    ],
    body: [
        "const dayNumber = (day: string) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400); };",
        'const idle = input.machines.flatMap((machine) => {',
        '  const back = machine.back;',
        '  if (back === null) return [];',
        '  const days = dayNumber(input.today) - dayNumber(back);',
        '  const missed = input.refused.filter((one) => one.sort === machine.sort && one.day >= back).length;',
        '  return days > input.longerThan && missed > 0 ? [{ machine: machine.id, name: machine.name, days, missed }] : [];',
        '});',
        'return { idle: idle.sort((a, b) => b.days - a.days) };',
    ].join('\n'),
    examples: [
        {
            label: 'Two of three loaders stood too long',
            input: {
                today: '2026-06-30',
                longerThan: 20,
                machines: [
                    { id: 'a', name: 'Loader A', sort: 'loader', back: '2026-06-05' },
                    { id: 'b', name: 'Loader B', sort: 'loader', back: '2026-06-18' },
                    { id: 'c', name: 'Loader C', sort: 'loader', back: '2026-05-21' },
                    { id: 'd', name: 'Loader D', sort: 'loader', back: null },
                ],
                refused: [
                    { sort: 'loader', day: '2026-06-10' },
                    { sort: 'loader', day: '2026-06-20' },
                ],
            },
            output: {
                idle: [
                    { machine: 'c', name: 'Loader C', days: 40, missed: 2 },
                    { machine: 'a', name: 'Loader A', days: 25, missed: 2 },
                ],
            },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'machines',
                from: { kind: 'records', queryId: `${ID}:query.machine_list` },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'name', of: `${ID}:field.machine_name` },
                    { key: 'sort', of: `${ID}:field.machine_sort` },
                    { key: 'back', of: `${ID}:field.machine_back` },
                ],
                most: 2000,
            },
            {
                port: 'refused',
                from: { kind: 'records', queryId: `${ID}:query.request_list` },
                columns: [
                    { key: 'sort', of: `${ID}:field.request_sort` },
                    { key: 'day', of: `${ID}:field.request_day` },
                ],
                only: [
                    { of: `${ID}:field.request_answer`, value: `${ID}:option.refused` },
                ],
                most: 2000,
            },
        ],
        asks: [
            { port: 'today', start: { kind: 'today' }, fixed: true },
            { port: 'longerThan', start: { kind: 'value', value: 20 } },
        ],
        gives: {
            kind: 'rows',
            port: 'idle',
            row: 'One loader that stood idle',
            columns: [
                {
                    key: 'machine',
                    value: {
                        kind: 'record',
                        typeId: `${ID}:entity.machine`,
                    },
                },
                { key: 'name', value: { kind: 'text' } },
                { key: 'days', value: { kind: 'count', unit: 'days' } },
                { key: 'missed', value: { kind: 'count', unit: 'requests' } },
            ],
            standsFor: 'machine',
        },
    },
});
const ref = (targetId) => ({ targetId });
const field = (entity, name, label, fieldType, presence = 'optional') => ({
    fieldId: `${ID}:field.${name}`,
    entity: ref(`${ID}:entity.${entity}`),
    label,
    fieldType,
    presence,
});
const listQuery = (entity, fields) => ({
    queryId: `${ID}:query.${entity}_list`,
    tier: 'q0',
    queryType: 'list',
    sourceEntity: ref(`${ID}:entity.${entity}`),
    selections: fields.map((name) => ({ field: ref(`${ID}:field.${name}`) })),
});
const text = { kind: 'textFieldType' };
/** Two record types a company made, as a design holds them. */
const idleDesign = (logicBlocks = [exports.IDLE_LOADERS]) => ({
    entities: [
        { entityId: `${ID}:entity.machine`, label: 'Machine' },
        {
            entityId: `${ID}:entity.request`,
            label: 'Request',
            reportSource: {
                amounts: [
                    {
                        fieldId: `${ID}:field.request_worth`,
                        currency: {
                            kind: 'stored',
                            fieldId: `${ID}:field.request_currency`,
                        },
                    },
                ],
            },
        },
    ],
    fields: [
        field('machine', 'machine_name', 'Name', text, 'required'),
        field('machine', 'machine_sort', 'Kind', text),
        field('machine', 'machine_back', 'Last back', { kind: 'dateFieldType' }),
        field('request', 'request_name', 'Request', text, 'required'),
        field('request', 'request_sort', 'Kind', text),
        field('request', 'request_day', 'Day', { kind: 'dateFieldType' }),
        field('request', 'request_worth', 'Worth', {
            kind: 'exactDecimalFieldType',
            precision: 12,
            scale: 2,
        }),
        field('request', 'request_currency', 'Currency', text),
        field('request', 'request_answer', 'Answer', {
            kind: 'enumFieldType',
            options: [
                { optionId: `${ID}:option.refused`, label: 'Refused' },
                { optionId: `${ID}:option.given`, label: 'Given' },
            ],
        }),
    ],
    relations: [
        {
            relationId: `${ID}:relation.request_machine`,
            sourceEntity: ref(`${ID}:entity.request`),
            targetEntity: ref(`${ID}:entity.machine`),
            cardinality: 'manyToOne',
        },
    ],
    stateMachines: [],
    queries: [
        listQuery('machine', ['machine_name', 'machine_sort', 'machine_back']),
        listQuery('request', [
            'request_name',
            'request_sort',
            'request_day',
            'request_worth',
            'request_currency',
            'request_answer',
        ]),
    ],
    logicBlocks,
});
exports.idleDesign = idleDesign;
