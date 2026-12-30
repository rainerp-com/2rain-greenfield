"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-403 (estimate 170 s)
/**
 * RECORD-FOLLOWS-1, code review: goods that are received move their document
 * to Received by a posting of its own. What follows is not made with it: the
 * person reads what they have to do now.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const CHECK = 'custom_inspection';
const NOTE = 'custom_delivery_note';
const slip = (kind) => direct_delivery_world_js_1.STOCK.slipEntityId.replace(':entity.', `:${kind}.`);
const design = () => [
    {
        kind: 'addRecordType',
        label: 'Inspection',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: (0, part_for_record_designs_js_1.entity)(CHECK),
        label: 'Arrival',
        target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL),
        required: false,
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan inspection',
        source: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL),
        target: {
            kind: 'create',
            entity: (0, part_for_record_designs_js_1.entity)(CHECK),
            backLink: (0, part_for_record_designs_js_1.relation)(`${CHECK}_arrival`),
            header: [
                { from: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ARRIVAL}_name`), to: (0, part_for_record_designs_js_1.field)(`${CHECK}_name`) },
            ],
            repeat: 'once',
        },
    },
    {
        kind: 'declareFollower',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL),
        madeBy: `${part_for_record_designs_js_1.ns}operation.custom_arrivals_inspection_generate`,
        stages: [`${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.ARRIVAL}_received`],
    },
    // Goods taken for a job have a note, also those that never touch our shelf.
    {
        kind: 'addRecordType',
        label: 'Delivery note',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: (0, part_for_record_designs_js_1.entity)(NOTE),
        label: 'Slip',
        target: direct_delivery_world_js_1.STOCK.slipEntityId,
        required: false,
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Write note',
        source: direct_delivery_world_js_1.STOCK.slipEntityId,
        target: {
            kind: 'create',
            entity: (0, part_for_record_designs_js_1.entity)(NOTE),
            backLink: (0, part_for_record_designs_js_1.relation)(`${NOTE}_slip`),
            header: [{ from: `${slip('field')}_name`, to: (0, part_for_record_designs_js_1.field)(`${NOTE}_name`) }],
            repeat: 'once',
        },
    },
    {
        kind: 'declareFollower',
        entity: direct_delivery_world_js_1.STOCK.slipEntityId,
        madeBy: `${slip('operation')}_delivery_note_generate`,
        stages: [`${slip('state')}_taken`],
    },
].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), (0, direct_delivery_designs_js_1.withDirect)());
(0, node_test_1.default)('goods received: the person reads what follows, and presses it', () => (0, postgres_js_1.withEphemeralPostgres)('record-follows-posting', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)(design(), 'record-follows-posting', connection, pool);
    try {
        await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const pump = await w.item('PUMP');
        const order = await w.order('Order 1', [
            { item: pump, quantity: '2', rate: '10' },
        ]);
        const truck = await w.arrival('Truck 1', order.recordId, [
            { item: pump, quantity: '2', cost: '10', origin: order.lines[0] },
        ]);
        const received = await w.tryReceive(truck);
        strict_1.default.equal(received.outcome, 'succeeded');
        strict_1.default.deepEqual(received.capabilityResult.notes, [
            'An Inspection is needed now (Arrivals “Truck 1”), and is not made by this. Press “Plan inspection” on the page of the Arrivals.',
        ]);
        // The button does it, once.
        const { revision } = await w.world.read(part_for_record_designs_js_1.ARRIVAL, truck);
        const made = await w.world.invoke('custom_arrivals_inspection_generate', { recordId: truck, expectedRevision: revision });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        // One press posts two documents: what follows each of them is said.
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        const bench = await w.item('BENCH');
        const job = await d.job('Job 1', [[bench, '1', true]]);
        const straight = await w.order('Order 2', [
            { item: bench, quantity: '1', for: job.lines[0] },
        ]);
        const van = await w.arrival('Van 1', straight.recordId, [
            {
                item: bench,
                quantity: '1',
                cost: '80',
                origin: straight.lines[0],
            },
        ]);
        const both = await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, van));
        strict_1.default.equal(both.outcome, 'succeeded', JSON.stringify(both));
        const { notes } = both.capabilityResult;
        strict_1.default.equal(notes.length, 2, notes.join(' | '));
        strict_1.default.match(notes.join(' '), /An Inspection is needed now \(Arrivals “Van 1”\)/u);
        strict_1.default.match(notes.join(' '), /A Delivery note is needed now .*Press “Write note”/u);
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
