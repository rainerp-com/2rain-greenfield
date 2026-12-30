"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * DROP-SHIP-1 without a database: what the owner's choice adds, what its lines
 * then are to every reader, and what a delivered line costs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_schema_js_1 = require("../../packages/canonical-model/src/document-posting-schema.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const document_stock_cost_inputs_js_1 = require("../../packages/postgres-provider/src/document-stock-cost-inputs.js");
const document_stock_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-cost.js");
const paired_press_js_1 = require("../../packages/runtime/src/paired-press.js");
const ordered_for_js_1 = require("../../apps/web/src/ordered-for.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const base = (0, direct_delivery_designs_js_1.withoutDirect)();
const change = (0, direct_delivery_designs_js_1.directChange)(base);
const direct = (0, part_for_record_designs_js_1.changed)(base, change);
const rows = (authored, key) => authored[key];
const takeOf = (authored) => rows(authored, 'operations').find((o) => o.lineStock?.host?.entity === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
const orderedOn = (authored) => takeOf(authored).lineStock.host.orderedOn;
(0, node_test_1.default)('DROP-SHIP-1: the choice adds a mark, an address and a link; no right and no button', () => {
    strict_1.default.ok(!('direct' in orderedOn(base)), 'a design got it by itself');
    const added = (key, id) => rows(direct, key)
        .map((r) => r[id])
        .filter((r) => !rows(base, key).some((b) => b[id] === r));
    strict_1.default.deepEqual({
        fields: added('fields', 'fieldId'),
        relations: added('relations', 'relationId'),
        operations: added('operations', 'operationId'),
        permissions: added('permissions', 'permissionId'),
        entities: added('entities', 'entityId'),
    }, {
        fields: [
            (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_supplier_delivers_it`),
            (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_deliver_to`),
        ],
        relations: [`${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.JOB}_lines_stock_slip_lines_delivered_with`],
        operations: [],
        permissions: [],
        entities: [],
    });
    // Saved, it opens with the same choice; afterwards it is "present".
    strict_1.default.deepEqual((0, index_js_1.savedRecordAdditions)(base, (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change))), { target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), boxes: { direct: { address: direct_delivery_designs_js_1.SITE } } });
    strict_1.default.equal((0, index_js_1.recordAdditionOffers)(direct, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB))?.direct?.state, 'present');
});
(0, node_test_1.default)('DROP-SHIP-1: it is offered only where a delivery can be recorded and taken back', () => {
    // Nothing can be ordered for these lines: the box is not there at all.
    strict_1.default.equal((0, index_js_1.recordAdditionOffers)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER))?.direct, undefined, 'offered on a type whose lines nobody orders for');
    // Goods of an arrival cannot go back yet: there would be no way to undo it.
    const noWayBack = (0, direct_delivery_designs_js_1.withSite)((0, part_for_record_designs_js_1.withOrderingFor)());
    const offer = (0, index_js_1.recordAdditionOffers)(noWayBack, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB))?.direct;
    strict_1.default.equal(offer?.state, 'unavailable');
    strict_1.default.match(offer?.why ?? '', /First let goods of Arrivals go back/u);
    strict_1.default.equal((0, index_js_1.draftRecordAdditions)(noWayBack, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), { direct: { address: direct_delivery_designs_js_1.SITE } }), null);
    // Another field than a listed text is refused, never replaced.
    strict_1.default.equal((0, index_js_1.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        direct: { address: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_name`) },
    }), null);
});
(0, node_test_1.default)('DROP-SHIP-1: the approver reads what the author read, and an older runtime refuses it', () => {
    const [choice] = (0, index_js_1.recordAdditionOffers)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).direct.choices;
    strict_1.default.ok(choice);
    const said = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: base,
        to: direct,
        storage: [],
    }).lines.join('\n');
    strict_1.default.equal(said.split(choice.sentence).length - 1, 1, 'the approver does not read the sentence once');
    const floor = (a) => Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(a));
    strict_1.default.ok(floor(base) < line_stock_js_1.LINE_STOCK_DIRECT_OPERATION_READER);
    strict_1.default.equal(floor(direct), line_stock_js_1.LINE_STOCK_DIRECT_OPERATION_READER);
});
(0, node_test_1.default)('DROP-SHIP-1: such a line is never to take, and counts what was delivered', () => {
    const line = {
        lineId: 'l1',
        lineNumber: 1,
        itemId: 'i1',
        stocked: true,
        direct: false,
        quantity: '2',
        item: 'Crate',
        baseUnit: 'EA',
        lineUnit: null,
        limit: null,
    };
    const slip = (quantity, returned = false) => ({
        slipId: 's1',
        slipName: 'Job 1/1',
        slipState: 'taken',
        returned,
        hostLineId: 'l1',
        itemId: 'i1',
        quantity,
    });
    const status = (slips) => (0, line_stock_js_1.lineStockPosition)([{ ...line, direct: true }], slips).lines[0].status;
    strict_1.default.deepEqual(status([]), {
        kind: 'toDeliver',
        quantity: '2',
        taken: '0',
    });
    strict_1.default.deepEqual(status([slip('1')]), {
        kind: 'toDeliver',
        quantity: '1',
        taken: '1',
    });
    strict_1.default.deepEqual(status([slip('2')]), { kind: 'taken', quantity: '2' });
    strict_1.default.deepEqual(status([slip('2', true)]), {
        kind: 'toDeliver',
        quantity: '2',
        taken: '0',
    });
    strict_1.default.equal((0, line_stock_js_1.lineStockFigures)([{ ...line, direct: true }], [])[0].next, '0', 'Take offers it from the shelf');
    strict_1.default.equal((0, line_stock_js_1.lineStockFigures)([line], [])[0].next, '2');
});
(0, node_test_1.default)('DROP-SHIP-1: delivered goods leave at the cents they came at, not at the average', () => {
    const at = '2026-12-01T12:00:00.000Z';
    const movement = (id, quantity, recordedAt) => ({
        id,
        item: 'i1',
        unit: 'EA',
        quantity,
        effectiveAt: at,
        recordedAt,
        sourceType: 'documentStock',
        sourceId: `doc-${id}`,
        sourceLine: `line-${id}`,
        role: quantity.startsWith('-') ? 'issue' : 'receive',
        reversal: null,
    });
    const came = (quantity, unit, minor) => ({
        disposition: 'complete',
        coverageReason: null,
        unvaluedQuantityDelta: { n: '0', d: '1' },
        components: [
            {
                currency: 'CAD',
                minorScale: 2,
                coveredQuantityDelta: { n: quantity, d: '1' },
                unitCost: { n: unit, d: '1' },
                valueDelta: { n: String(Number(quantity) * Number(unit)), d: '1' },
                minorDelta: minor,
            },
        ],
    });
    const inputs = {
        minorUnits: { CAD: 2 },
        history: [
            movement('shelf', '5', '2026-12-01T12:00:01.000Z'),
            movement('truck', '2', '2026-12-01T12:00:02.000Z'),
        ],
        receipts: new Map(),
        charges: new Map(),
        invalidItems: new Map(),
        facts: new Map([
            ['shelf', came('5', '50', '25000')],
            ['truck', came('2', '80', '16000')],
        ]),
    };
    const leaves = [movement('out', '-2', '2026-12-01T12:00:03.000Z')];
    const minor = (arrived) => (0, document_stock_cost_js_1.freezeStockCosts)(inputs, leaves, undefined, arrived)['line-out']
        .components[0].minorDelta;
    strict_1.default.equal(minor(new Map([['line-out', 'truck']])), '-16000');
    // 7 are worth 410.00: at the average the two would leave at 117.14.
    strict_1.default.equal(minor(), '-11714');
});
(0, node_test_1.default)('DROP-SHIP-1: only the receipt and its undo have another half, and only in such a design', () => {
    const op = (local) => `${part_for_record_designs_js_1.ns}operation.${local}`;
    const receive = op('custom_arrivals_action_receive_stock');
    const back = op('custom_sent_back_action_move_goods');
    for (const id of [receive, back])
        strict_1.default.deepEqual((0, paired_press_js_1.otherHalves)(base, id), []);
    const [take, issue] = (0, paired_press_js_1.otherHalves)(direct, receive);
    strict_1.default.equal(take, takeOf(direct).operationId);
    const effect = (id) => {
        const parsed = document_posting_schema_js_1.DocumentPostingBinding.parse(rows(direct, 'operations').find((o) => o.operationId === id)
            .documentPosting);
        return 'effect' in parsed ? parsed.effect : undefined;
    };
    strict_1.default.equal(effect(issue), 'issue');
    strict_1.default.equal(effect((0, paired_press_js_1.otherHalves)(direct, back)[1]), 'return');
    strict_1.default.deepEqual((0, paired_press_js_1.otherHalves)(direct, issue), []);
});
(0, node_test_1.default)('DROP-SHIP-1: the words of both halves, of the record and of its order', () => {
    const half = (operationId, summary) => ({
        operationId,
        review: {
            input: { recordId: 'r', arguments: { company: 'c' } },
            summary,
            columns: ['Item'],
            rows: [[operationId]],
        },
    });
    const deliver = (0, paired_press_js_1.pairedReview)({ kind: 'deliver', company: 'c', record: 'Job 1', steps: [], told: '' }, 'receive', [half('receive', 'Receive stock'), half('issue', 'Issue stock.')], 'digest');
    strict_1.default.match(deliver.summary, /straight to the customer for Job 1\. .* First: Receive stock\. Then: Issue stock\.$/u);
    strict_1.default.deepEqual(deliver.input, {
        recordId: 'r',
        arguments: { company: 'c', bothHalves: 'digest' },
    });
    strict_1.default.deepEqual(deliver.rows, [['receive']]);
    const key = { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), recordId: crypto.randomUUID() };
    strict_1.default.deepEqual((0, ordered_for_js_1.readOrderFor)((0, ordered_for_js_1.orderForValue)(key)), key);
    strict_1.default.deepEqual((0, ordered_for_js_1.readOrderFor)((0, ordered_for_js_1.orderForValue)(key, true)), {
        ...key,
        deliver: true,
    });
    const words = (0, ordered_for_js_1.supplyWords)({
        orderEntityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
        status: 'ready',
        offered: false,
        deliverable: true,
        shelfRead: true,
        drafts: [],
        lines: [
            {
                lineId: 'l1',
                lineNumber: 1,
                item: 'Crate',
                unit: 'EA',
                fromStock: true,
                direct: true,
                owed: '2',
                held: '0',
                toOrder: '1',
                followed: false,
                letGo: [],
                orders: [
                    {
                        orderId: 'o1',
                        order: 'Order 1',
                        status: 'open',
                        misfit: null,
                        ordered: '1',
                        received: '0',
                        expected: null,
                    },
                ],
            },
        ],
    });
    strict_1.default.deepEqual(words?.notes, [
        'Line 1 · Crate: 1 EA still to order; the supplier delivers it to the customer.',
        'Line 1 · Crate: the supplier delivers 1 EA straight to the customer. When you receive it, it counts as taken at once; nothing is put in stock.',
    ]);
    strict_1.default.match((0, ordered_for_js_1.purposeWords)({
        lineId: 'x',
        lineNumber: 1,
        item: null,
        stocked: true,
        record: null,
        says: { kind: 'delivered', needs: '1', coming: '2' },
    }), /receive no more than it needs/u);
    strict_1.default.match((0, ordered_for_js_1.offerNotice)({
        record: 'Job 1',
        delivers: 'empty',
        header: {},
        lines: [{ lineNumber: 1, quantity: '2', values: {} }],
    }), /has no address you can see: fill in where to deliver/u);
});
(0, node_test_1.default)('DROP-SHIP-1: nothing but the whole member makes the change', () => {
    const [member] = change.patches;
    const attempt = (patch, on = base) => (0, index_js_1.applyCustomizationPatches)(on, [
        (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches: [patch],
        })),
    ], undefined, true).status;
    strict_1.default.equal(attempt(member), 'applied');
    // Twice, or together with another choice, or without ordering for its lines.
    strict_1.default.equal(attempt(member, direct), 'refused');
    strict_1.default.equal(attempt({ ...member, partReturns: true }), 'refused');
});
(0, node_test_1.default)('DROP-SHIP-1: the signed-in Builder keeps it closed until a deployment opens it by name', () => {
    const recordedChange = (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change));
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(recordedChange, new Set()), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(recordedChange, new Set(['directDelivery'])), false, 'something else of it waits');
});
(0, node_test_1.default)('DROP-SHIP-1: goods go back to the supplier after they came back from the customer, also on one tick', async () => {
    const tick = '2026-12-01T12:00:00.000Z';
    let asked = 0;
    const client = {
        query: () => {
            asked += 1;
            return Promise.resolve({ rows: [{ at: new Date(tick) }] });
        },
    };
    const storage = (relationId) => ({
        relations: [{ relationId }],
        entities: [
            {
                factStorage: true,
                physicalTableName: 'm',
                columns: ['recorded_at', 'source_line', 'item_id'].map((name) => ({
                    canonicalFieldId: `x:field.inventory_movement_${name}`,
                    physicalName: name,
                })),
            },
        ],
    });
    const at = (relationId, sendsBack) => (0, document_stock_cost_inputs_js_1.afterItsArrival)(client, storage(relationId), { tenantId: 't', environmentId: 'e' }, [{ itemId: 'i' }], sendsBack, tick);
    const link = 'x:relation.slip_lines_delivered_with';
    strict_1.default.equal(await at(link, true), '2026-12-01T12:00:00.001Z', 'both halves of an undo share an instant');
    strict_1.default.equal(asked, 1);
    // Any other return, and any application without the choice, asks nothing.
    strict_1.default.equal(await at(link, false), tick);
    strict_1.default.equal(await at('x:relation.other', true), tick);
    strict_1.default.equal(asked, 1);
});
