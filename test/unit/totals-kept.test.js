"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TOTALS-KEPT-1: a total keeps working when a price rule, a booked unit's
 * stock move or a goods receipt is added to its record type, or to a type that
 * links to it. The design is the configured company of THREE-IN-ONE-1; the
 * figures themselves are proven by test/postgres/totals-kept.test.ts.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const capability_inserts_js_1 = require("../../packages/canonical-model/src/capability-inserts.js");
const filtered_aggregates_js_1 = require("../../packages/canonical-model/src/filtered-aggregates.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_js_1 = require("../../packages/compiler/src/billing.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const totals_kept_steps_js_1 = require("../helpers/totals-kept-steps.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const v6 = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const { authored } = (0, three_in_one_setup_js_1.composeThreeInOne)(totals_kept_steps_js_1.HOST_STEPS);
const apply = (patches, from = authored) => {
    const result = (0, index_js_2.applyCustomizationPatches)(from, patches.map((patch) => index_js_2.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
    return result.authored;
};
const answer = (design) => {
    const bound = (0, index_js_1.bindLineTotals)(v6(design));
    return bound.status === 'refused' ? bound.message : 'bound';
};
const revision = v6(authored);
const own = (ids) => [...ids]
    .map((id) => id.split(':entity.')[1])
    .filter((id) => id.startsWith('custom_'))
    .sort();
const operation = (local) => {
    const found = revision.operations.find((op) => op.operationId === `${NS}:operation.${local}`);
    strict_1.default.ok(found, local);
    return found;
};
const GENERATE = operation(`${three_in_one_setup_js_1.TYPES.rental}_billing_generate`);
const RECEIVE = operation(`${totals_kept_steps_js_1.RECEIPT}_action_receive_stock`);
const MOVE = operation(`${three_in_one_setup_js_1.TYPES.rental}_unit_move_stock`);
const TAKE = operation(`${three_in_one_setup_js_1.TYPES.job}_lines_stock_slip_take`);
const PUT_BACK = operation(`${three_in_one_setup_js_1.TYPES.job}_lines_stock_return_put_back`);
const inserted = (op) => {
    const inserts = (0, capability_inserts_js_1.capabilityInserts)(op, revision);
    strict_1.default.equal(inserts.kind, 'entities', `${op.operationId} is not narrowed`);
    return inserts.kind === 'entities' ? inserts.ids : [];
};
(0, node_test_1.default)('TOTALS-KEPT-1: each total binds beside the price rule, the unit’s stock move and the goods receipt', () => {
    for (const [name, patch] of Object.entries(totals_kept_steps_js_1.TOTALS))
        strict_1.default.equal(answer(apply([patch])), 'bound', `${name} is refused`);
    strict_1.default.equal(answer(apply(Object.values(totals_kept_steps_js_1.TOTALS))), 'bound');
});
(0, node_test_1.default)('TOTALS-KEPT-1: the types an engine makes stay refused, and only those', () => {
    strict_1.default.deepEqual(own((0, filtered_aggregates_js_1.directlyWrittenEntityIds)(revision)), [
        // Amounts owed, their lines and what settles them.
        'custom_customer_invoices',
        'custom_customer_invoices_lines',
        'custom_customer_payment_uses',
        'custom_customer_payments',
        'custom_customer_refunds',
        'custom_deposit_uses',
        'custom_deposits_held',
        'custom_refund_uses',
        'custom_supplier_bills',
        'custom_supplier_bills_lines',
        'custom_supplier_payment_uses',
        'custom_supplier_payments',
        // Slips and returns the stock buttons draft.
        'custom_jobs_lines_stock_return',
        'custom_jobs_lines_stock_slip',
        'custom_jobs_lines_stock_slip_lines',
        'custom_sales_orders_lines_stock_return',
        'custom_sales_orders_lines_stock_slip',
        'custom_sales_orders_lines_stock_slip_lines',
    ].sort(), 'the record types a server writer makes changed');
});
(0, node_test_1.default)('TOTALS-KEPT-1: a price rule makes its invoice and the invoice lines, and nothing else', () => {
    strict_1.default.deepEqual(own(inserted(GENERATE)), [three_in_one_setup_js_1.TYPES.invoice, `${three_in_one_setup_js_1.TYPES.invoice}_lines`], 'Generate charges does not make exactly its invoice and the invoice lines');
    // A Generate no plan names is not known to make one thing.
    strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(GENERATE, { ...revision, billingPlans: [] }), { kind: 'unknown' }, 'a Generate without a plan was narrowed');
});
(0, node_test_1.default)('TOTALS-KEPT-1: a stock document makes the engine’s own books, never the document it posts', () => {
    for (const op of [RECEIVE, MOVE, TAKE]) {
        const ids = inserted(op);
        for (const local of [
            'inventory_movement',
            'inventory_transaction',
            'inventory_transaction_line',
            'posted_stock_balance',
            'reservation',
        ])
            strict_1.default.ok(ids.includes(entity(local)), `${op.operationId} does not state that it makes ${local}`);
        strict_1.default.deepEqual(own(ids), [], `${op.operationId} makes an owner's type`);
    }
    // A return also stores on its own lines what is no longer owed.
    strict_1.default.ok(inserted(PUT_BACK).includes(entity(`${three_in_one_setup_js_1.TYPES.job}_lines_stock_return`)), 'a return does not state that it writes its own lines');
    // The supplied stock commands share the capability and stay module-wide.
    strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(operation('inventory_transaction_post'), revision), { kind: 'unknown' }, 'a supplied stock command was narrowed');
    const effectless = structuredClone(RECEIVE);
    delete effectless.documentPosting.effect;
    strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(effectless, revision), { kind: 'unknown' }, 'a stock document without an effect was narrowed');
});
(0, node_test_1.default)('TOTALS-KEPT-1: a row put back to unknown, or without its moves, refuses the total again; so does a writer of the type', () => {
    const rows = [
        [GENERATE, 'extras', `${three_in_one_setup_js_1.TYPES.rental}_lines`],
        [MOVE, 'units', three_in_one_setup_js_1.TYPES.unit],
        [RECEIVE, 'received', `${totals_kept_steps_js_1.RECEIPT}_lines`],
    ];
    for (const [op, name, counted] of rows) {
        strict_1.default.ok(op.effect.kind === 'registeredCapabilityEffect');
        const id = op.effect.capability.targetId;
        const { moves: _moves, ...silent } = capability_inserts_js_1.CAPABILITY_INSERTS[id];
        void _moves;
        strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(op, revision, {
            ...capability_inserts_js_1.CAPABILITY_INSERTS,
            [id]: silent,
        }), { kind: 'unknown' }, `${id} was narrowed without stating its moves`);
        // An engine nobody classified, working on the same record type.
        const design = apply([totals_kept_steps_js_1.TOTALS[name]]);
        const operations = design.operations;
        const twin = structuredClone(operations.find((o) => o.operationId === op.operationId));
        const { lifecycle: _l, documentPosting: _p, ...plain } = twin;
        void _l;
        void _p;
        operations.push({
            ...plain,
            label: 'Stamp',
            operationId: `${op.operationId}_stamp`,
            effect: {
                ...twin.effect,
                capability: {
                    ...twin.effect.capability,
                    targetId: 'northstar.settlement:capability.stated_total',
                },
            },
        });
        const refused = answer(design);
        strict_1.default.match(refused, /server writes itself/u, `${counted} was admitted`);
        strict_1.default.match(refused, /“Stamp” does not say which records it makes/u);
    }
});
(0, node_test_1.default)('TOTALS-KEPT-1: a receipt’s stage is moved by its posting, so a total by stage is refused in words', () => {
    const stage = (0, filtered_aggregates_js_1.aggregateStageField)(revision, entity(totals_kept_steps_js_1.RECEIPT), 'Arrivals');
    strict_1.default.equal(stage.postedBy, 'Receive stock', 'the move a posting declares is not seen, so a stage total would be admitted without the parent lock');
    strict_1.default.equal(answer(apply([
        (0, totals_kept_steps_js_1.total)(totals_kept_steps_js_1.PURCHASE, {
            ...totals_kept_steps_js_1.TOTALS.arrivals.value,
            stages: ['Received'],
        }),
    ])), "A total cannot count Goods receipts by stage: “Receive stock” moves its stage when it posts, outside the record's own actions. Count Goods receipts without a stage, or by a field that people fill in.");
    // A unit's own stage is moved by people only; its posting declares no move.
    strict_1.default.equal((0, filtered_aggregates_js_1.aggregateStageField)(revision, entity(three_in_one_setup_js_1.TYPES.unit), 'Units')?.movedBy, undefined);
    strict_1.default.equal((0, filtered_aggregates_js_1.aggregateStageField)(revision, entity(totals_kept_steps_js_1.GROUP), 'Groups'), undefined);
});
(0, node_test_1.default)('TOTALS-KEPT-1: the refusal that remains names what stands in the way and what to do', () => {
    const base = 'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. ';
    const count = (local, relationId) => answer(apply([
        (0, totals_kept_steps_js_1.total)(local, {
            label: 'How many',
            relationId: `${NS}:relation.${relationId}`,
            operator: 'count',
        }),
    ]));
    strict_1.default.equal(count(three_in_one_setup_js_1.TYPES.job, `${three_in_one_setup_js_1.TYPES.job}_lines_stock_slip_jobs`), `${base}“Take work lines from stock” makes Jobs work lines slip itself. Total records that people add themselves, or take that action off first.`);
    strict_1.default.match(count(three_in_one_setup_js_1.TYPES.rental, `${three_in_one_setup_js_1.TYPES.deposit}_held_for`), /“Issue” does not say which records it makes, so Deposits held counts as made by it|Deposits held keeps what is owed or paid/u);
});
(0, node_test_1.default)('TOTALS-KEPT-1: an approval on a record that takes stock is refused in words on the form', () => {
    const choice = {
        entity: entity(three_in_one_setup_js_1.TYPES.job),
        action: 'Open',
        required: true,
        requesterMayDecide: true,
    };
    const refused = (0, index_js_2.composeMoveApproval)(revision, authored, choice);
    strict_1.default.deepEqual(refused, {
        status: 'refused',
        field: 'move',
        message: 'Jobs takes stock on its lines, and Take works at every step, so stock could leave before anyone approves. First choose the steps where Take works, under “How Jobs holds stock”; then this action can need an approval.',
    });
    // A record that takes no stock is offered it as before.
    strict_1.default.equal((0, index_js_2.composeMoveApproval)(revision, authored, {
        ...choice,
        entity: entity(three_in_one_setup_js_1.TYPES.rental),
        action: 'Agree',
    }).status, 'proposed');
});
(0, node_test_1.default)('TOTALS-KEPT-1: with a price rule in the design, a refusal about counting blames counting', () => {
    const broken = structuredClone(revision);
    broken.progressLinks[0].quantityField = `${NS}:field.nothing`;
    const problem = (0, billing_js_1.billingBindingProblem)(broken);
    strict_1.default.match(String(problem), /^BILLING_DRAFT_TARGET_INVALID: How lines are counted stands in the way, not the price rule\. \S/u, 'a refusal about counting reads as one about the price rule');
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(revision), undefined);
});
(0, node_test_1.default)('TOTALS-KEPT-1: a ledger post makes no record, and the stage it moves is the one its posting declares', () => {
    const post = operation('bookkeeping_draft_post');
    strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(post, revision), { kind: 'none' }, 'a ledger post is not narrowed');
    strict_1.default.equal((0, filtered_aggregates_js_1.aggregateStageField)(revision, entity('bookkeeping_draft'), 'Drafts')
        ?.postedBy, 'Post');
    const { documentPosting: _posting, ...undeclared } = post;
    void _posting;
    strict_1.default.deepEqual((0, capability_inserts_js_1.capabilityInserts)(undeclared, revision), { kind: 'unknown' }, 'a ledger post that declares no stage move was narrowed');
});
