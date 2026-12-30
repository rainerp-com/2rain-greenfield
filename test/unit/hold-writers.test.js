"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HOLD-WRITERS-1 (review H1 of batch 246, owner ruling 1): a customer's
 * Accept or Decline on a link is written by its own door (migration 0127),
 * which holds no stock, checks no waiting slip and runs no calculation. So a
 * move that a "Lines take stock" binding names, or a move of a record type
 * with a calculation reading its step, is never offered on the link form,
 * is refused when the link is drafted, and refuses the whole package at
 * compile, also when the hold or calculation arrives after the link.
 * A repair order is a test case only (rule 17).
 *
 * Controls (test/evidence/HOLD-WRITERS-1.expected-red.json):
 * hold-writers-decide-stock-compile, hold-writers-decide-calculation-compile.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const move_kind_js_1 = require("../../packages/customization/src/move-kind.js");
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const linked_step_runner_js_1 = require("../../packages/postgres-provider/src/linked-step-runner.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const ENTITY = (0, line_stock_fixture_js_1.ent)('repair_order');
const RECIPIENT = `${line_stock_fixture_js_1.NS}:relation.custom_repair_order_approver`;
const REVISION = `${line_stock_fixture_js_1.NS}:revision.custom_repair_order_1`;
const move = (local) => (0, line_stock_fixture_js_1.op)(`repair_order_action_${local}`);
const PLACE = move('parts_used');
const CANCEL = move('cancel');
const hold = {
    hold: {
        on: [PLACE],
        releaseOn: [move('cancel'), move('invoice'), move('reopen')],
    },
};
function applied(chain, from) {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain, from);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
/** A repair order with a recipient and a publication a link can share. */
const shareable = () => applied([
    (0, line_stock_fixture_js_1.hostChange)(),
    {
        kind: 'addLink',
        entity: ENTITY,
        target: `${line_stock_fixture_js_1.NS}:entity.party`,
        recipientScope: 'tenantShared',
        label: 'Approver',
        required: false,
    },
    {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${line_stock_fixture_js_1.NS}:template.custom_repair_order`,
        revisionId: REVISION,
        previousRevisionId: null,
        entityId: ENTITY,
        label: 'Repair order for decision',
        documentKind: 'workOrder',
        headerQueryId: `${line_stock_fixture_js_1.NS}:query.custom_repair_order_get`,
        identityFieldId: `${line_stock_fixture_js_1.NS}:field.custom_repair_order_name`,
        currencyFieldId: null,
        format: {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [{ kind: 'heading', text: 'Repair order' }],
        pageNumbers: true,
    },
]);
/** The patch the link form drafts, from the offers before any hold. */
const decide = (approve, decline) => (0, customer_link_js_1.draftCustomerLink)((0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(shareable())).customerLinkTargets ?? [], {
    kind: 'declareCustomerLink',
    label: 'Repair order decision',
    revisionId: REVISION,
    contactRelationId: RECIPIENT,
    maximumLifetimeHours: 8,
    approveOperationId: approve,
    declineOperationId: decline,
});
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
(0, node_test_1.default)('the link form does not offer a move the hold names, and still offers the others', () => {
    const offered = (authored) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored))
        .customerLinkTargets?.find((t) => t.revisionId === REVISION)
        ?.moves?.map((m) => m.operationId)
        .sort();
    const before = offered(shareable());
    strict_1.default.ok(before?.includes(PLACE) && before.includes(CANCEL));
    const after = offered(applied([(0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold)], shareable()));
    strict_1.default.deepEqual(after, [move('done')]);
});
(0, node_test_1.default)('drafting a decision on a move that holds or releases stock is refused in plain words', () => {
    const holding = applied([(0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold)], shareable());
    const result = (0, line_stock_fixture_js_1.applyChain)([decide(PLACE, CANCEL)], holding);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.message, line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL);
});
(0, node_test_1.default)('a hold declared after the link refuses the package at compile, and the link alone compiles', () => {
    const linked = applied([decide(PLACE, CANCEL)], shareable());
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(normalized(linked), ENTITY, [PLACE, CANCEL]), null);
    const compiledBefore = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(linked));
    strict_1.default.ok(compiledBefore && 'payload' in compiledBefore, JSON.stringify(compiledBefore));
    // Review (lower): saving the hold after the link is refused when it is
    // saved, in the same words; a package carrying both (put together by hand
    // here, as a release from elsewhere could) is still refused whole.
    const late = (0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold)], linked);
    strict_1.default.equal(late.status, 'refused');
    strict_1.default.equal(late.message, `Repair order decision lets a customer make one of these moves. ${line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL} Choose other moves, or change that link first.`);
    const holding = {
        ...applied([(0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold)], shareable()),
        customerLinks: linked.customerLinks,
    };
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(normalized(holding), ENTITY, [PLACE, CANCEL]), line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL);
    // Either move alone is enough: the release move as the decline.
    strict_1.default.equal((0, line_stock_js_1.customerDecisionStaffOnly)(normalized(holding), ENTITY, CANCEL), 'stock');
    const compiled = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(holding));
    strict_1.default.equal(compiled?.message, line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL);
});
(0, node_test_1.default)('review B1: a decline before the take steps is still offered and compiles; a decision out of a take step is refused', () => {
    // Take works at "Parts used" only, with no hold: Cancel (Open to
    // Cancelled) ends outside the take steps but starts before them, where no
    // slip can wait; Done leaves the take step.
    const takeIn = {
        take: {
            when: 'button',
            inStates: [`${line_stock_fixture_js_1.NS}:state.custom_repair_order_parts_used`],
        },
    };
    const taking = applied([(0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, takeIn)], shareable());
    const offered = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(taking))
        .customerLinkTargets?.find((t) => t.revisionId === REVISION)
        ?.moves?.map((m) => m.operationId);
    strict_1.default.ok(offered?.includes(CANCEL), JSON.stringify(offered));
    strict_1.default.ok(!offered?.includes(move('done')), `a customer decision could move the record out of a take step: ${JSON.stringify(offered)}`);
    strict_1.default.equal((0, line_stock_js_1.customerDecisionStaffOnly)(normalized(taking), ENTITY, CANCEL), null);
    strict_1.default.equal((0, line_stock_js_1.customerDecisionStaffOnly)(normalized(taking), ENTITY, move('done')), 'stock', 'a customer decision could move the record out of a take step');
    const linked = applied([decide(PLACE, CANCEL)], taking);
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(normalized(linked), ENTITY, [PLACE, CANCEL]), null);
    const compiled = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(linked));
    strict_1.default.ok(compiled && 'payload' in compiled, JSON.stringify(compiled));
});
(0, node_test_1.default)("a calculation that reads the record's step refuses the decision; one that does not leaves it", () => {
    const linked = normalized(applied([decide(PLACE, CANCEL)], shareable()));
    const machine = linked.stateMachines.find((m) => m.entity.targetId === ENTITY);
    const withUse = (fieldId) => ({
        ...linked,
        logicBlocks: [
            {
                uses: [
                    {
                        entityId: ENTITY,
                        inputs: [{ port: 'step', fieldId }],
                        sets: [],
                        guards: [],
                    },
                ],
            },
        ],
    });
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(withUse(machine.stateField.fieldId), ENTITY, [
        PLACE,
        CANCEL,
    ]), line_stock_js_1.CUSTOMER_DECISION_CALCULATION_REFUSAL);
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(withUse(`${line_stock_fixture_js_1.NS}:field.custom_repair_order_name`), ENTITY, [PLACE, CANCEL]), null);
    // The authored package (no derived field stored) reads the same.
    const authored = {
        ...shareable(),
        logicBlocks: [
            {
                uses: [
                    {
                        entityId: ENTITY,
                        inputs: [{ port: 'step', fieldId: machine.stateField.fieldId }],
                    },
                ],
            },
        ],
    };
    strict_1.default.equal((0, line_stock_js_1.customerDecisionStaffOnly)(authored, ENTITY, move('done')), 'calculation');
});
(0, node_test_1.default)('review L1: a linked hold move refused for stock is the step’s rule, with its sentence', () => {
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('LINE_STOCK_HOLD_REFUSED'), 'rule');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForMoveCode)('LINE_STOCK_SLIP_WAITING'), 'rule');
});
(0, node_test_1.default)('review B2: a hold move that sets a value a chain of line values feeds into the held quantity is seen', () => {
    const holding = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, hold),
    ]);
    const UNITS = (0, line_stock_fixture_js_1.fld)('repair_order_units');
    const FACTOR = (0, line_stock_fixture_js_1.fld)('repair_order_lines_factor');
    const QTY = (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty');
    const lineEdit = (derivedFields) => Object.freeze({
        operations: [
            ...holding.operations,
            {
                lifecycle: 'active',
                effect: {
                    kind: 'updateRecordEffect',
                    entity: { targetId: (0, line_stock_fixture_js_1.ent)('repair_order_lines') },
                },
                inputContract: { derivedFields },
            },
        ],
    });
    const factor = {
        fieldId: FACTOR,
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, line_stock_fixture_js_1.fld)('repair_order_lines_price') },
            right: {
                kind: 'path',
                relationIds: [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')],
                fieldId: UNITS,
            },
        },
    };
    const write = { operationId: PLACE, entityId: ENTITY };
    // Qty = Factor; Factor = Price x the order's Units.
    const chained = lineEdit([
        factor,
        { fieldId: QTY, expression: { kind: 'field', fieldId: FACTOR } },
    ]);
    strict_1.default.equal((0, line_stock_guard_js_1.lineStockHoldMoveFeedsLines)(chained, write, { [UNITS]: '3' }, { [UNITS]: '0' }), true, 'the hold move held the chained lines before their quantities');
    // The same Units again is no change; another move is not a hold move.
    strict_1.default.equal((0, line_stock_guard_js_1.lineStockHoldMoveFeedsLines)(chained, write, { [UNITS]: '3.00' }, { [UNITS]: '3' }), false);
    strict_1.default.equal((0, line_stock_guard_js_1.lineStockHoldMoveFeedsLines)(chained, { operationId: move('done'), entityId: ENTITY }, { [UNITS]: '3' }, { [UNITS]: '0' }), false);
    // A chain that does not reach the held quantity holds as before.
    strict_1.default.equal((0, line_stock_guard_js_1.lineStockHoldMoveFeedsLines)(lineEdit([
        factor,
        {
            fieldId: (0, line_stock_fixture_js_1.fld)('repair_order_lines_note'),
            expression: { kind: 'field', fieldId: FACTOR },
        },
    ]), write, { [UNITS]: '3' }, { [UNITS]: '0' }), false);
});
(0, node_test_1.default)('BATCH-247: marking a move a decide link names as cancelling is refused with the stock sentence while a hold would release on it', () => {
    // The hold names neither linked move until Decline is marked: a cancelling
    // move always joins the hold's release moves. Declined has a way back, so
    // the hold does not have to name Decline before that.
    const link = decide(PLACE, CANCEL);
    const linked = applied([
        {
            ...link,
            purpose: { ...link.purpose, declineOperationId: move('decline') },
        },
    ], applied([
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            hold: {
                on: [move('done')],
                releaseOn: [move('cancel'), move('invoice'), move('reopen')],
            },
        }),
    ], applied([
        {
            kind: 'extendLifecycle',
            entity: ENTITY,
            states: [{ label: 'Declined' }],
            transitions: [
                { label: 'Decline', from: 'Open', to: 'Declined' },
                { label: 'Revisit', from: 'Declined', to: 'Open' },
            ],
        },
    ], shareable())));
    const target = (0, move_kind_js_1.moveKindTargets)(linked).find((t) => t.entity === ENTITY);
    strict_1.default.equal(target.moves.find((m) => m.label === 'Decline').blocked, line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL, 'the form let a move a customer decides cancel a record that holds stock');
    strict_1.default.throws(() => (0, move_kind_js_1.draftMoveKinds)([target], ENTITY, ['Decline']), {
        message: line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL,
    });
    const result = (0, line_stock_fixture_js_1.applyChain)([
        {
            kind: 'extendLifecycle',
            entity: ENTITY,
            states: [],
            transitions: [],
            meanings: [{ action: 'Decline', cancels: true }],
        },
    ], linked);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.message, line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL);
    // A move no link names may still be marked.
    strict_1.default.equal(target.moves.find((m) => m.label === 'Invoice').blocked, undefined);
});
