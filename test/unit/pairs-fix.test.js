"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAIRS-FIX-1: two parts of Customize go together whichever an owner adds
 * first. Each case is an order that was refused while the other one worked.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const staff_approval_screen_js_1 = require("../../apps/web/src/staff-approval-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const part_pairs_sets_js_1 = require("../helpers/part-pairs-sets.js");
const rental_discovery_steps_js_1 = require("../helpers/rental-discovery-steps.js");
const made = (first, second) => {
    const order = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(first), (0, part_pairs_run_js_1.partOf)(second));
    strict_1.default.ok(typeof order !== 'string');
    const { authored, said } = (0, part_pairs_run_js_1.tryParts)(order);
    strict_1.default.ok(authored, said);
    return authored;
};
const operations = (first, second) => (0, part_pairs_run_js_1.normalized)(made(first, second)).operations;
(0, node_test_1.default)('lines take stock first, stages afterwards: the same design as the other way round', () => {
    strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)('stock.lines', 'stage.plain'), null);
    strict_1.default.deepEqual((0, part_pairs_run_js_1.differences)((0, part_pairs_run_js_1.normalized)(made('stock.lines', 'stage.plain')), (0, part_pairs_run_js_1.normalized)(made('stage.plain', 'stock.lines'))), []);
    // The way back to the first stage waits for a slip that is not issued.
    const [take] = operations('stock.lines', 'stage.plain').filter((o) => o.lineStock);
    strict_1.default.deepEqual(take.lineStock.host.reopenMoves, [
        'northstar.app:operation.custom_orders_action_reopen',
    ]);
});
(0, node_test_1.default)('edits need approval first, a button afterwards: the same design as the other way round', () => {
    strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)('approval.edits', 'raise.bill'), null);
    strict_1.default.deepEqual((0, part_pairs_run_js_1.differences)((0, part_pairs_run_js_1.normalized)(made('approval.edits', 'raise.bill')), (0, part_pairs_run_js_1.normalized)(made('raise.bill', 'approval.edits'))), []);
});
(0, node_test_1.default)('edits need approval first, a price afterwards: Edit alone keeps it, and prices keep the stages Edit has', () => {
    strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)('approval.edits', 'price.day'), null);
    const all = operations('approval.edits', 'price.day');
    const edit = 'northstar.app:operation.custom_orders_update';
    strict_1.default.deepEqual(all.filter((o) => o.changeApproval).map((o) => o.operationId), [edit]);
    const { precondition } = all.find((o) => o.operationId === edit);
    const priced = all.filter((o) => (o.effect.capability?.targetId ?? '') ===
        'northstar.billing:capability.terms');
    strict_1.default.equal(priced.length, 3);
    for (const action of priced)
        strict_1.default.deepEqual(action.precondition, precondition);
});
// ---- an approval on an order that takes stock: the one missing question ----
const approvalOn = (first, second) => {
    const authored = made(first, second);
    const definition = (0, part_pairs_run_js_1.normalized)(authored);
    const choice = {
        entity: 'northstar.app:entity.custom_orders',
        action: 'Agree',
        required: true,
        requesterMayDecide: false,
    };
    return { authored, definition, choice };
};
const compose = ({ authored, definition, choice }, more = {}) => (0, index_js_2.composeMoveApproval)(definition, authored, { ...choice, ...more });
(0, node_test_1.default)('an approval on an order that takes stock asks in which stages Take works, and answers it in one change', () => {
    const at = approvalOn('stock.lines', 'stage.plain');
    const refused = compose(at);
    strict_1.default.equal(refused.status, 'refused');
    const stockQuestion = (0, index_js_2.moveApprovalStockQuestion)(at.authored, at.choice);
    strict_1.default.deepEqual(stockQuestion, {
        label: 'Orders',
        stages: [
            { label: 'Draft', approved: false },
            { label: 'Agreed', approved: true },
            { label: 'Done', approved: true },
            { label: 'Cancelled', approved: false },
        ],
    });
    // The page asks with nothing chosen, and posts what is chosen.
    const screen = {
        types: (0, index_js_2.moveApprovalTargets)(at.definition),
        roles: [],
        request: at.choice,
        refusal: refused,
        ...(stockQuestion && { stockQuestion }),
    };
    const html = (0, component_registry_js_1.approvalForm)('base', screen);
    const asked = [
        ...html.matchAll(/<select name="(previewApprovalTake\d+)" required>(.*?)<\/select>/gu),
    ];
    strict_1.default.equal(asked.length, 4);
    for (const [, , options] of asked)
        strict_1.default.doesNotMatch(options, /selected/u);
    const posted = (0, staff_approval_screen_js_1.previewApproval)({
        previewBase: 'base',
        previewLabel: 'Approval of a move',
        previewApprovalMove: `${at.choice.entity}|Agree`,
        previewApprovalNeed: 'yes',
        previewApprovalRole: '',
        previewApprovalTake1: 'no|Draft',
        previewApprovalTake2: 'yes|Agreed',
        previewApprovalTake3: 'no|Done',
        previewApprovalTake4: 'no|Cancelled',
    });
    strict_1.default.deepEqual(posted, {
        ...at.choice,
        stock: { takeIn: ['Agreed'], early: [] },
    });
    const both = compose(at, posted);
    strict_1.default.ok(both.status === 'proposed', JSON.stringify(both));
    strict_1.default.ok(both.change.kind === 'changeSet');
    strict_1.default.deepEqual(both.change.patches.map(({ kind }) => kind), ['requireApproval', 'extendLifecycle']);
    strict_1.default.deepEqual((0, index_js_2.savedMoveApproval)(both.change), posted);
    strict_1.default.ok((0, index_js_2.matchesMoveApproval)(at.definition, at.authored, both.change));
    const read = both.sentences.join(' ');
    strict_1.default.match(read, /Agree.* now needs an approval/u);
    strict_1.default.match(read, /Take works at: every step → Agreed\./u);
});
(0, node_test_1.default)('Take before the approval is never allowed without being said', () => {
    const at = approvalOn('stock.lines', 'stage.plain');
    const early = compose(at, { stock: { takeIn: ['Draft'], early: [] } });
    strict_1.default.ok(early.status === 'refused');
    strict_1.default.match(early.message, /Take at Draft could run before the approval/u);
    const said = compose(at, { stock: { takeIn: ['Draft'], early: ['Draft'] } });
    strict_1.default.ok(said.status === 'proposed', JSON.stringify(said));
    strict_1.default.match(said.sentences.join(' '), /Take before the approval at: no step → Draft\./u);
    const none = compose(at, { stock: { takeIn: [], early: [] } });
    strict_1.default.ok(none.status === 'refused');
    strict_1.default.match(none.message, /Choose at least one stage of Orders/u);
});
(0, node_test_1.default)('an order whose stock setting already fits the approval is not asked', () => {
    const at = approvalOn('stage.plain', 'stock.stage');
    strict_1.default.equal((0, index_js_2.moveApprovalStockQuestion)(at.authored, at.choice), undefined);
    const alone = compose(at);
    strict_1.default.ok(alone.status === 'proposed');
    strict_1.default.equal(alone.change.kind, 'requireApproval');
    // An answer nobody asked for is not taken along.
    const more = compose(at, { stock: { takeIn: ['Draft'], early: ['Draft'] } });
    strict_1.default.ok(more.status === 'refused');
    strict_1.default.match(more.message, /already says in which stages Take works/u);
});
// ---- bill lines that choose their account ----
const ORDERS = 'northstar.app:entity.custom_orders';
for (const [second, of] of [
    ['raise.bill', document_generation_draft_js_1.lineBillingTargets],
    ['raise.billTaken', document_generation_draft_js_1.takenBillingTargets],
])
    (0, node_test_1.default)(`bill lines that choose their account, then ${second}: the form asks which, and the approver reads it`, () => {
        strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)('books.lineAccount', second), null);
        const withStock = (0, part_pairs_run_js_1.tryParts)([
            ...(0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('books.lineAccount'), (0, part_pairs_run_js_1.partOf)('stock.lines')),
        ]);
        const before = withStock.authored;
        const [offer] = of(before).filter((t) => t.source === ORDERS &&
            t.amount === 'northstar.app:field.custom_orders_lines_amount');
        strict_1.default.ok(offer ?? second === 'raise.billTaken');
        const target = offer ?? of(before).find((t) => t.source === ORDERS);
        strict_1.default.deepEqual(target.roles?.map(({ id }) => id.split('.').at(-1)), ['other_income', 'revenue'].sort());
        const total = target.taken?.totals[0]?.id;
        const draft = (roleId) => (0, document_generation_draft_js_1.draftLineBilling)([target], (0, document_generation_draft_js_1.lineBillingKey)(target), 'Bill lines', {}, total, undefined, undefined, roleId);
        // Nothing is chosen for the person.
        strict_1.default.throws(() => draft(), /The lines of this bill choose their account/u);
        strict_1.default.throws(() => draft('northstar.app:role.elsewhere'), /choose/iu);
        const chosen = target.roles.find(({ id }) => id.endsWith('other_income'));
        const { member, account } = draft(chosen.id);
        strict_1.default.deepEqual(member.target.lines.role, {
            roleId: chosen.id,
        });
        strict_1.default.equal(account, `Each line is posted to ${chosen.label}.`);
        const live = (0, part_pairs_run_js_1.applyOn)(withStock.chain, (0, part_pairs_company_js_1.recorded)(member));
        strict_1.default.ok('chain' in live, JSON.stringify(live));
        const compiled = (0, index_js_2.compileCustomizationCandidate)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: (0, part_pairs_company_js_1.companyAuthored)(),
            chain: live.chain,
            parent: rental_discovery_steps_js_1.tip,
            sandbox: {
                kind: 'processIsolatedCompile',
                heapLimitBytes: 2 * 1024 * 1024 * 1024,
                wallClockLimitMilliseconds: 120_000,
            },
        });
        strict_1.default.ok(compiled.status === 'compiled');
        strict_1.default.ok(JSON.stringify(compiled.rendered).includes(`posting to ${chosen.label}`), 'the approver does not read the account');
        const html = (0, customize_screen_js_1.lineBillingAccount)(target, {
            billMapping: 'kept',
            label: 'Bill lines',
            action: 'draft',
        });
        strict_1.default.match(html, /<option value="">Choose an account role<\/option>/u);
        strict_1.default.match(html, /name="billMapping" value="kept"/u);
        strict_1.default.doesNotMatch(html, /selected/u);
    });
(0, node_test_1.default)('a bill with one account for every line is asked nothing and stores nothing new', () => {
    const before = (0, part_pairs_run_js_1.tryParts)((0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('books.bill'))).authored;
    const target = (0, document_generation_draft_js_1.lineBillingTargets)(before).find((t) => t.source === ORDERS);
    strict_1.default.ok(!('roles' in target));
    const { member, account } = (0, document_generation_draft_js_1.draftLineBilling)([target], (0, document_generation_draft_js_1.lineBillingKey)(target), 'Bill lines');
    strict_1.default.equal(account, null);
    strict_1.default.ok(!('role' in member.target.lines));
});
// ---- deliveries counted per line, beside everything else ----
(0, node_test_1.default)('counting stands beside the named writers on the order side only', () => {
    for (const second of [
        'booking.tracked',
        'price.day',
        'raise.bill',
        'time.order',
        'time.log',
    ])
        strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)('count.delivered', second), null, second);
    const design = (0, part_pairs_run_js_1.normalized)(made('count.delivered', 'time.log'));
    strict_1.default.equal((0, index_js_1.bindProgress)(design).status, 'bound');
    const log = (revision) => revision.operations.find((o) => o.workLog);
    // A capability nobody named stays refused on the order.
    const invented = structuredClone(design);
    const op = log(invented);
    op.effect.capability.targetId =
        'northstar.invented:capability.writer';
    delete op.workLog;
    const refused = (0, index_js_1.bindProgress)(invented);
    strict_1.default.ok(refused.status === 'refused');
    strict_1.default.match(refused.message, /cannot stand on Orders, because quantities/u);
    // On the delivery every one of them is refused, as before.
    const moved = structuredClone(design);
    const delivery = 'northstar.app:entity.custom_deliveries';
    const read = moved.queries.find((q) => q.sourceEntity.targetId === delivery && q.queryType === 'get');
    log(moved).readBack.targetId = read.queryId;
    const there = (0, index_js_1.bindProgress)(moved);
    strict_1.default.ok(there.status === 'refused');
    strict_1.default.equal(there.message, index_js_1.PROGRESS_HOST_SENTENCES.log('Deliveries'));
});
// ---- the assistant drafts the same change, and asks the same question ----
(0, node_test_1.default)('the assistant bills onto a listed account and never picks one', () => {
    const before = (0, part_pairs_run_js_1.tryParts)((0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('books.lineAccount'))).authored;
    const lineBilling = (0, document_generation_draft_js_1.lineBillingTargets)(before);
    const target = lineBilling.find((t) => t.source === ORDERS);
    const [account] = target.roles;
    const ask = (more) => (0, document_generation_draft_js_1.draftDocumentGenerationFromInput)({ lineBilling }, {
        kind: 'declareDocumentGeneration',
        label: 'Bill lines',
        billMapping: (0, document_generation_draft_js_1.lineBillingKey)(target),
        ...more,
    });
    strict_1.default.throws(() => ask({}), /The lines of this bill choose their account/u);
    strict_1.default.deepEqual(ask({ billRole: account.id }), (0, document_generation_draft_js_1.draftLineBilling)([target], (0, document_generation_draft_js_1.lineBillingKey)(target), 'Bill lines', {}, undefined, undefined, undefined, account.id).member);
});
(0, node_test_1.default)('a change typed without the answer is refused in the words of the form', () => {
    // `pairSays` is what Save says to the approval alone.
    const typed = (0, part_pairs_sets_js_1.pairSays)('stock.lines', 'approval.order');
    const at = approvalOn('stock.lines', 'stage.plain');
    const form = compose(at);
    strict_1.default.ok(form.status === 'refused');
    strict_1.default.equal(typed?.says, form.message);
});
// ---- a refusal names the cause that is there ----
(0, node_test_1.default)('a customer decision is refused for the rule, the automation or the contact that stands in its way', () => {
    const said = (rule, change) => {
        const definition = structuredClone((0, part_pairs_run_js_1.normalized)((0, part_pairs_run_js_1.tryParts)((0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('paper.decide'))).authored));
        change(definition);
        const [link] = definition.customerLinks;
        return (0, index_js_2.plainWords)(rule, {
            definition,
            subject: String(link.definitionId),
        });
    };
    const decision = 'A customer decision needs two different ordinary moves of this record type.';
    const orders = `${ORDERS.replace(':entity.', ':state.')}_`;
    const rule = (id) => (design) => {
        design.formulaRules = [
            {
                label: 'Paid first',
                boundOperationIds: [
                    `${ORDERS.replace(':entity.', ':operation.')}_action_${id}`,
                ],
            },
        ];
    };
    strict_1.default.match(said(decision, rule('agree')), /your rule “Paid first” checks/u);
    strict_1.default.doesNotMatch(said(decision, rule('finish')), /Paid first/u);
    const starts = (stage) => (design) => {
        design.workflows = [
            {
                trigger: {
                    kind: 'recordTransitioned',
                    recordTypeId: ORDERS,
                    toStateId: orders + stage,
                },
            },
        ];
    };
    strict_1.default.match(said(decision, starts('agreed')), /an automation starts/u);
    // An automation of another stage has nothing to do with it.
    strict_1.default.doesNotMatch(said(decision, starts('done')), /automation/u);
    const link = 'A customer link needs a unique ID, and more.';
    strict_1.default.match(said(link, () => undefined), /sends a paper to the customer/u);
    strict_1.default.match(said(link, (design) => {
        for (const one of design.relations)
            delete one.recipientScope;
    }), /goes to a contact, and Orders has no link that names one/u);
});
