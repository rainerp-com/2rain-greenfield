"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TAKEN-LINE-1 (d): the question at Close about what is still on order: what it
 * offers, what it says when an order's stage or the person's rights do not
 * allow it, and that only what was read is taken off.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const supply_js_1 = require("../../apps/web/src/engine-answers/supply.js");
const still_to_come_js_1 = require("../../apps/web/src/still-to-come.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const ordered_for_js_1 = require("../../packages/canonical-model/src/ordered-for.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const authored = (0, part_for_record_designs_js_1.withOrderingFor)();
const catalogOf = (app) => (0, helpers_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(app, (0, index_js_2.customPermissionBindings)(app))).application.compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
const view = {
    projections: {
        operation: {
            payload: catalogOf(authored),
        },
    },
};
const LINES = (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`);
const QUANTITY = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`);
const line = (more = {}) => ({
    lineNumber: 1,
    item: 'Seal',
    unit: 'EA',
    order: 'PO-1',
    orderId: 'o1',
    orderLineId: 'l1',
    orderLineNumber: 2,
    ordered: '5',
    received: '3',
    coming: '2',
    revision: 4,
    receipted: more.received !== '0',
    closedTo: null,
    ...more,
});
/** The gateways of a person, with what each write was. */
const person = (lines, may = true, typedMoney = false) => {
    const writes = [];
    return {
        writes,
        gateways: {
            orderedFor: {
                endsWith: () => Promise.resolve(lines.length
                    ? { lineEntityId: LINES, quantity: QUANTITY, typedMoney, lines }
                    : null),
            },
            operationGateway: {
                previewTaskEligibility: () => Promise.resolve(may ? 'eligible' : 'ineligible'),
                invoke: (_, { operationId, input }) => {
                    writes.push([operationId, input]);
                    return Promise.resolve({ outcome: 'succeeded' });
                },
            },
            operationMediation: {
                issueInvocation: () => ({}),
                issueOrdinaryGrant: () => 'grant',
            },
        },
    };
};
const move = { operationId: 'close', recordId: 'r', company: 'c' };
const off = (seen) => ({
    [still_to_come_js_1.STILL_TO_COME]: 'off',
    [still_to_come_js_1.STILL_TO_COME_SEEN]: seen,
});
(0, node_test_1.default)('the question keeps what comes unless the person says otherwise', async () => {
    const question = await (0, still_to_come_js_1.stillToComeQuestion)(view, person([line(), line({ orderLineId: 'l2', order: 'PO-2', received: '0' })])
        .gateways, move);
    strict_1.default.equal(question?.choice?.off, 'Take it off the order: PO-1, line 2 goes from 5 EA to 3 EA, what is here of it; PO-2, line 2 is removed.');
    strict_1.default.equal(question.choice.typed, null);
    strict_1.default.match((0, component_registry_js_1.renderStillToCome)(question), /value="keep" checked>.*value="off"> Take it off/u);
    strict_1.default.equal((0, component_registry_js_1.renderStillToCome)(null), '');
    strict_1.default.equal(await (0, still_to_come_js_1.stillToComeQuestion)(view, person([]).gateways, move), null);
});
(0, node_test_1.default)('money that is typed on the order line is named', async () => {
    const question = await (0, still_to_come_js_1.stillToComeQuestion)(view, person([line()], true, true).gateways, move);
    strict_1.default.match(question?.choice?.typed ?? '', /stays as it is/u);
});
(0, node_test_1.default)('an order that cannot be changed says why and offers nothing', async () => {
    const sent = line({ closedTo: { state: 'Sent', actions: ['Change again'] } });
    const closed = await (0, still_to_come_js_1.stillToComeQuestion)(view, person([sent]).gateways, move);
    strict_1.default.deepEqual(closed, {
        choice: null,
        stays: [
            'PO-1, line 2 stays on the order: the order is Sent, and its lines cannot be changed there. “Change again” on the order opens them.',
        ],
    });
    strict_1.default.doesNotMatch((0, component_registry_js_1.renderStillToCome)(closed), /<input/u);
    const without = person([line()], false);
    strict_1.default.deepEqual(await (0, still_to_come_js_1.stillToComeQuestion)(view, without.gateways, move), {
        choice: null,
        stays: [
            'PO-1, line 2 stays on the order: you may not change lines of this order.',
        ],
    });
    // A form sent by hand gets no further.
    strict_1.default.deepEqual(await (0, still_to_come_js_1.takeOffOrders)(view, without.gateways, move, off('l1~2')), [
        'PO-1, line 2 stays on the order: you may not change lines of this order.',
    ]);
    strict_1.default.deepEqual(without.writes, []);
});
(0, node_test_1.default)('a line with a confirmed receipt is never offered for removal, also when all of it went back', async () => {
    // Ordered 5, 3 came, 3 went back: nothing is here, and the receipt stands.
    const back = person([line({ received: '0', coming: '5', receipted: true })]);
    strict_1.default.deepEqual(await (0, still_to_come_js_1.stillToComeQuestion)(view, back.gateways, move), {
        choice: null,
        stays: [
            'PO-1, line 2 stays on the order: what came on it went back, and its receipt stands. Change it on the order.',
        ],
    }, 'an order line with a receipt is offered for removal');
    await (0, still_to_come_js_1.takeOffOrders)(view, back.gateways, move, off('l1~5'));
    strict_1.default.deepEqual(back.writes, []);
});
(0, node_test_1.default)('the sentence above the offer to take it off does not say that it stays whatever is chosen', () => {
    strict_1.default.equal((0, ordered_for_js_1.stillToComeSentence)([line()]), 'Still on order for this record: line 1 · Seal, 2 EA on PO-1. Unless it is taken off the order, it stays there, and what arrives after this is not kept for this record.');
});
(0, node_test_1.default)('a line that is only partly held says what it needs, what is held and what is not', () => {
    const part = { lineNumber: 2, item: 'Hose', unit: 'EA', needs: '5' };
    strict_1.default.equal((0, ordered_for_js_1.heldInPartSentence)({ ...part, held: '2', open: '3' }), 'Line 2 · Hose: it still needs 5 EA, and 2 EA is held for this record. Nobody keeps the other 3 EA for this record.');
    strict_1.default.equal((0, ordered_for_js_1.heldInPartSentence)({ ...part, held: '0', open: '5' }), 'Line 2 · Hose: it still needs 5 EA, and nothing is held for this record. Nobody keeps it for this record.');
    // The page's part says the same sentence, and has a row for each such line.
    const { rows } = (0, supply_js_1.heldInPartAnswer)([{ ...part, held: '2', open: '3' }]);
    strict_1.default.deepEqual(rows.map(({ cells }) => cells['northstar.supply:column.said']?.text), [(0, ordered_for_js_1.heldInPartSentence)({ ...part, held: '2', open: '3' })]);
    strict_1.default.deepEqual((0, supply_js_1.heldInPartAnswer)([]).rows, []);
});
(0, node_test_1.default)('only what was read is taken off, down to what is here', async () => {
    const seen = person([
        line(),
        line({ orderLineId: 'l2', order: 'PO-2', received: '0', coming: '5' }),
    ]);
    strict_1.default.deepEqual(await (0, still_to_come_js_1.takeOffOrders)(view, seen.gateways, move, off('l1~2 l2~5')), [
        'PO-1, line 2 now orders 3 EA, what is here of it. 2 EA taken off.',
        'PO-2, line 2 was taken off the order.',
    ]);
    const operation = (local) => `northstar.app:operation.${part_for_record_designs_js_1.ORDER}_lines_${local}`;
    strict_1.default.deepEqual(seen.writes, [
        [
            operation('update'),
            { recordId: 'l1', expectedRevision: 4, patch: { [QUANTITY]: '3' } },
        ],
        [operation('archive'), { recordId: 'l2', expectedRevision: 4 }],
    ]);
    const newer = person([line({ received: '4', coming: '1' })]);
    const said = await (0, still_to_come_js_1.takeOffOrders)(view, newer.gateways, move, off('l1~2'));
    strict_1.default.deepEqual(newer.writes, [], 'an old yes changed the order');
    strict_1.default.match(said[0], /not as it was when you confirmed/u);
    const kept = person([line()]);
    await (0, still_to_come_js_1.takeOffOrders)(view, kept.gateways, move, {
        ...off('l1~2'),
        [still_to_come_js_1.STILL_TO_COME]: 'keep',
    });
    strict_1.default.deepEqual(kept.writes, [], 'an order was changed unasked');
});
(0, node_test_1.default)('only a move after which arrivals are no longer held asks: not a way back, not a stage without a mark', () => {
    // Reopen lets go of the hold and leads back to Draft, where what arrives is
    // held. Paused carries no mark and has a shortcut from Draft into it.
    const app = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withOrderingFor)(true), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [{ label: 'Paused' }],
        transitions: [
            { label: 'Pause', from: 'Open', to: 'Paused' },
            { label: 'Skip ahead', from: 'Draft', to: 'Paused' },
            { label: 'Finish', from: 'Paused', to: 'Closed' },
        ],
        stock: {
            lines: `${part_for_record_designs_js_1.ns}relation.${part_for_record_designs_js_1.JOB}_lines_parent`,
            moves: [
                { action: 'Reopen', does: 'releases' },
                { action: 'Finish', does: 'releases' },
            ],
        },
    });
    const catalog = catalogOf(app);
    strict_1.default.deepEqual([
        'open',
        'reopen',
        'pause',
        'skip_ahead',
        'finish',
        'close',
        'cancel',
    ].filter((move) => (0, line_stock_js_1.endsOrderedFor)(catalog, `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_${move}`)), ['finish', 'close', 'cancel'], 'a move that keeps what arrives says it does not');
});
