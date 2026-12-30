"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK = exports.START = void 0;
exports.waitingAndSaved = waitingAndSaved;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * BATCH-273: jobs whose lines wait for stock (WAITING-STOCK-1) and follow
 * their stock when they are saved (TAKEN-LINE-1). Opening holds, the start
 * may wait for an approval, a paused job says nothing about holding, and what a
 * line needs is a fixed number and, for each set of the job, some more or less.
 */
const LINES = `${part_for_record_designs_js_1.JOB}_lines`;
exports.START = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_start`;
exports.STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(LINES));
const suppliedFirst = (0, part_for_record_designs_js_1.supplyFirst)().length > 0;
const application = suppliedFirst
    ? (0, part_for_record_designs_js_1.withOrders)(customization_fixture_js_1.firstPartyAuthored)
    : customization_fixture_js_1.firstPartyAuthored;
/** The jobs as the form drafts them, with a needed quantity that is worked out. */
function jobs() {
    const drafted = (0, index_js_1.draftLinkedDocument)(application, (0, part_for_record_designs_js_1.entity)('location'), 'Jobs', 'exactDecimal', {
        linesLabel: 'Parts',
        valueLabel: 'Needed',
        headerReference: { label: 'Customer', target: (0, part_for_record_designs_js_1.entity)('party') },
        reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
    });
    const decimal = (type, label) => ({
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(type),
        field: { label, type: 'decimal', scale: 2 },
    });
    const workedOut = [
        decimal(part_for_record_designs_js_1.JOB, 'Sets'),
        decimal(LINES, 'Fixed'),
        decimal(LINES, 'Each set'),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, part_for_record_designs_js_1.entity)(LINES),
            value: {
                kind: 'derived',
                fieldId: (0, part_for_record_designs_js_1.field)(`${LINES}_needed`),
                expression: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${LINES}_fixed`) },
                    right: {
                        kind: 'arithmetic',
                        operator: 'multiply',
                        left: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${LINES}_each_set`) },
                        right: {
                            kind: 'path',
                            relationIds: [(0, part_for_record_designs_js_1.relation)(`${LINES}_parent`)],
                            fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_sets`),
                        },
                    },
                },
            },
        },
    ];
    const patches = drafted.patches.flatMap((patch) => {
        if (patch.kind === 'declareLineStock')
            return [...workedOut, patch];
        if (patch.kind !== 'addLineTable')
            return [patch];
        // What is worked out may be missing, so it is not required.
        const fields = patch.fields.map((column) => column.label === 'Needed' ? { ...column, required: false } : column);
        return [{ ...patch, fields }];
    });
    return (0, part_for_record_designs_js_1.changed)(application, { ...drafted, patches });
}
/** An opened job is never both edited and approved: Customize refuses it. */
function waitingAndSaved(asks) {
    const holding = (0, part_for_record_designs_js_1.changed)(jobs(), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [],
        transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
        stock: {
            lines: (0, part_for_record_designs_js_1.relation)(`${LINES}_parent`),
            moves: [
                { action: 'Open', does: 'holds' },
                { action: 'Close', does: 'releases' },
                { action: 'Cancel', does: 'releases' },
            ],
            takeIn: ['Open'],
        },
    });
    const orders = suppliedFirst ? holding : (0, part_for_record_designs_js_1.withOrders)(holding);
    const ordering = (0, part_for_record_designs_js_1.changed)(orders, (0, part_for_record_designs_js_1.orderingChange)(orders));
    const parts = (0, index_js_1.draftRecordAdditions)(ordering, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        partReturns: true,
    });
    strict_1.default.ok(parts, 'putting back a part is not offered');
    return (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(ordering, parts), {
        kind: 'changeSet',
        patches: [
            {
                kind: 'extendLifecycle',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                states: [{ label: 'Working' }, { label: 'Paused' }],
                transitions: [
                    { label: 'Start', from: 'Open', to: 'Working' },
                    { label: 'Step back', from: 'Working', to: 'Open' },
                    { label: 'Drop', from: 'Working', to: 'Cancelled', cancels: true },
                    { label: 'Pause', from: 'Open', to: 'Paused' },
                    { label: 'Finish', from: 'Paused', to: 'Closed' },
                    // Reached past the opening too, so Paused does not say whether a job
                    // there holds.
                    ...(asks === 'edits'
                        ? [{ label: 'Skip ahead', from: 'Draft', to: 'Paused' }]
                        : []),
                ],
                ...(asks === 'edits' && { editableIn: ['Open', 'Paused'] }),
                stock: {
                    lines: (0, part_for_record_designs_js_1.relation)(`${LINES}_parent`),
                    moves: [{ action: 'Finish', does: 'releases' }],
                },
            },
            ...(asks === 'approval'
                ? [
                    {
                        kind: 'requireApproval',
                        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                        action: 'Start',
                        requesterMayDecide: true,
                    },
                ]
                : []),
            {
                kind: 'extendLifecycle',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                states: [],
                transitions: [],
                stock: {
                    lines: (0, part_for_record_designs_js_1.relation)(`${LINES}_parent`),
                    takeIn: ['Working'],
                    ...(asks === 'approval' && {
                        beforeApproval: { take: [], hold: ['Open'] },
                    }),
                    waitsFrom: 'Draft',
                },
            },
        ],
    });
}
