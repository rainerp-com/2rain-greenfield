"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const recognition_js_1 = require("../../packages/canonical-model/src/recognition.js");
const open_item_history_js_1 = require("../../packages/canonical-model/src/open-item-history.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const document_posting_admission_js_1 = require("../../packages/compiler/src/document-posting-admission.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const helpers_js_1 = require("../compiler/helpers.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const supplier_money_designs_js_1 = require("../helpers/supplier-money-designs.js");
// BILL-CONTROL-1, point 3: money paid to a supplier before the bill stands on
// the one asset account the company names, and comes back on cash.
const base = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]);
const readable = (0, index_js_2.staffLineReferenceTargets)(base);
const party = `${monthly_books_designs_js_1.NS}:entity.party`;
const PAYABLE = 'northstar.ledger:role.payable';
const recorded = (input) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
};
const applied = (design, input) => (0, index_js_2.applyCustomizationPatches)(design, [recorded(input)], undefined, true);
const intent = {
    label: 'Early money',
    credit: monthly_books_designs_js_1.PAYMENT_TYPE,
    applicationLabel: 'Early use',
    prefix: 'EM',
};
(0, node_test_1.default)('money paid ahead posts to the one account that was named, and is issued only with its payment', () => {
    for (const standsOn of [supplier_money_designs_js_1.PREPAID, supplier_money_designs_js_1.OTHER]) {
        const done = applied(base, (0, supplier_money_designs_js_1.aheadOn)(base, standsOn));
        strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
        const next = done.authored;
        strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(next, supplier_money_designs_js_1.AHEAD), {
            status: 'ready',
            refund: supplier_money_designs_js_1.AHEAD,
            credits: [monthly_books_designs_js_1.PAYMENT_TYPE],
            customer: party,
            targetIssue: true,
            targetIssueCredit: monthly_books_designs_js_1.PAYMENT_TYPE,
            supplier: true,
            standsOn,
        });
        const model = (0, index_js_1.normalizeApplicationPackage)(next);
        strict_1.default.deepEqual([...(0, index_js_1.paidAheadTypes)(model)], [supplier_money_designs_js_1.AHEAD]);
        const bound = (0, index_js_1.bindOpenItems)(model);
        strict_1.default.ok(bound.status === 'bound');
        // No second way in: its only issue takes a payment with it.
        strict_1.default.deepEqual([...bound.binding.operations.values()]
            .flatMap((op) => ('item' in op && op.item.entityId === supplier_money_designs_js_1.AHEAD) ||
            (op.bindingVersion === 'openItem.issueApply/v2' &&
                op.issue.item.entityId === supplier_money_designs_js_1.AHEAD)
            ? [op.bindingVersion]
            : [])
            .sort(), ['openItem.issueApply/v2', 'openItem.void/v1']);
    }
    strict_1.default.deepEqual([...(0, index_js_1.paidAheadTypes)((0, index_js_1.normalizeApplicationPackage)(base))], []);
});
(0, node_test_1.default)('the ledger’s own account for it may be named, and by nothing else', () => {
    const change = (0, supplier_money_designs_js_1.aheadOn)(base, recognition_js_1.SUPPLIER_PREPAYMENTS_ROLE);
    const done = applied(base, change);
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    strict_1.default.deepEqual([...(0, index_js_1.paidAheadTypes)((0, index_js_1.normalizeApplicationPackage)(done.authored))], [supplier_money_designs_js_1.AHEAD]);
    // A bill, or a design that lost the payment used on it, may not.
    const design = JSON.parse(JSON.stringify(done.authored));
    for (const rule of design.openItemPostings)
        if (rule.openItemEntityId === `${monthly_books_designs_js_1.NS}:entity.custom_office_bill`)
            rule.counterRole = {
                ...rule.counterRole,
                defaultRoleId: recognition_js_1.SUPPLIER_PREPAYMENTS_ROLE,
                allowedRoleIds: [recognition_js_1.SUPPLIER_PREPAYMENTS_ROLE],
            };
    strict_1.default.throws(() => {
        const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(design));
        if (bound.status !== 'bound')
            throw new Error(JSON.stringify(bound));
    }, /Counter roles must be/u);
});
(0, node_test_1.default)('money that comes back posts to cash, with the payment it comes from', () => {
    const done = applied(base, (0, supplier_money_designs_js_1.backOn)(base));
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    const check = (0, customer_credit_refund_js_1.checkCustomerCreditRefund)(done.authored, supplier_money_designs_js_1.BACK);
    strict_1.default.ok(check.status === 'ready' && check.supplier && !check.standsOn);
});
(0, node_test_1.default)('no account is chosen silently, and no other document may take one', () => {
    const change = (0, supplier_money_designs_js_1.aheadOn)(base);
    const patches = change.patches;
    const posting = patches.at(-1);
    const swap = (more) => ({
        ...change,
        patches: [...patches.slice(0, -1), { ...posting, ...more }],
    });
    const roles = (id) => ({ defaultRoleId: id, allowedRoleIds: [id] });
    for (const [why, bad] of [
        ['two accounts', { allowedRoleIds: [supplier_money_designs_js_1.PREPAID, supplier_money_designs_js_1.OTHER] }],
        ['a cost', roles('northstar.ledger:role.expense')],
        ['cash, said to be ahead', roles('northstar.ledger:role.cash')],
        ['ahead, said to be back', { supplierMoney: 'back' }],
        ['not said', { ...roles(supplier_money_designs_js_1.OTHER), supplierMoney: undefined }],
        [
            'cash, not said',
            { ...roles('northstar.ledger:role.cash'), supplierMoney: undefined },
        ],
    ]) {
        const result = applied(base, JSON.parse(JSON.stringify(swap(bad))));
        strict_1.default.equal(result.status, 'refused', why);
    }
    // Without the payment used on it, nothing stands as paid ahead.
    const alone = JSON.parse(JSON.stringify(change)
        .replace('"targetIssue":true,', '')
        .replace(',"targetIssue":true', ''));
    strict_1.default.notDeepEqual(alone, change);
    strict_1.default.equal(applied(base, alone).status, 'refused');
});
(0, node_test_1.default)('the form offers a payment only where that is open, and the review rebuilds the change', () => {
    const closed = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable);
    strict_1.default.deepEqual(closed.choices, []);
    strict_1.default.equal((0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, {
        ...intent,
        standsOn: supplier_money_designs_js_1.PREPAID,
    }).status, 'invalid');
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.supplierMoneyTargets)(base, readable).map((c) => [c.credit, c.supplier]), [[monthly_books_designs_js_1.PAYMENT_TYPE, 'paid']]);
    const preview = (request) => (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, request, true);
    const shown = preview({ ...intent, standsOn: supplier_money_designs_js_1.OTHER });
    strict_1.default.ok(shown.status === 'preview', JSON.stringify(shown));
    strict_1.default.deepEqual(shown.refund.issue, {
        debitRoleId: supplier_money_designs_js_1.OTHER,
        creditRoleId: PAYABLE,
    });
    const done = applied(base, shown.change);
    strict_1.default.ok(done.status === 'applied');
    const saved = (0, index_js_2.pinCompiledPostings)(recorded(shown.change), (0, index_js_1.normalizeApplicationPackage)(done.authored));
    strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, saved));
    strict_1.default.equal((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, saved)?.standsOn, supplier_money_designs_js_1.OTHER);
    const tampered = JSON.parse(JSON.stringify(saved).replaceAll(supplier_money_designs_js_1.OTHER, supplier_money_designs_js_1.PREPAID));
    strict_1.default.ok(!(0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, { ...tampered, extra: 1 }));
    for (const bad of [
        { ...intent, standsOn: 'northstar.ledger:role.expense' },
        { ...intent, standsOn: undefined },
        { ...intent, heldFor: party },
    ])
        strict_1.default.equal(preview(bad).status, 'invalid');
    // Its own name opens it, in a set and alone.
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(saved, new Set()), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(saved, new Set(['approvalLines'])), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(saved, new Set(['supplierMoney'])), false);
});
(0, node_test_1.default)('a payment that never posted cannot stand as paid ahead or come back', () => {
    const unposted = JSON.parse(JSON.stringify(base));
    unposted.openItemPostings = unposted.openItemPostings.filter((rule) => rule.openItemEntityId !== monthly_books_designs_js_1.PAYMENT_TYPE);
    const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(unposted, 'Early money', {
        credit: monthly_books_designs_js_1.PAYMENT_TYPE,
        applicationLabel: 'Early use',
        prefix: 'EM',
        standsOn: supplier_money_designs_js_1.PREPAID,
    });
    strict_1.default.equal(made.status, 'creditNotEligible');
});
(0, node_test_1.default)('the assistant drafts the same change from the same list, only where it is open', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(base);
    const draft = async (selection, supplierOpen) => {
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: { kind: 'supplierMoney', ...selection },
                },
            },
        ];
        const seen = [];
        const model = {
            modelId: 'supplier-money',
            next(request) {
                seen.push(request.system + request.tools[0].description);
                return Promise.resolve({
                    text: '',
                    toolCalls: [{ id: `c${seen.length}`, ...answers[seen.length - 1] }],
                });
            },
        };
        const result = await (0, index_js_2.draftPatchFromRequest)(model, 'We paid the supplier before the bill, on prepaid expense', (0, index_js_2.customizationTargets)(definition), {
            definition,
            maximumRepairs: 0,
            refundReadable: readable,
            supplierMoney: supplierOpen,
        });
        return { result, seen };
    };
    const { result, seen } = await draft({ ...intent, standsOn: supplier_money_designs_js_1.PREPAID }, true);
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result));
    strict_1.default.deepEqual(result.patch, recorded((0, supplier_money_designs_js_1.aheadOn)(base)));
    strict_1.default.match(seen[1], /which account is right is the accountant’s decision/u);
    const closed = await draft({ ...intent, standsOn: supplier_money_designs_js_1.PREPAID }, false);
    strict_1.default.ok('status' in closed.result && closed.result.status === 'invalid');
    strict_1.default.doesNotMatch(closed.seen[1], /selection supplierMoney/u);
});
(0, node_test_1.default)('paid in advance is what stands on its account that day, beside what is owed', () => {
    const item = (entityId, side, total, more = {}) => ({
        key: `${entityId}/${total}`,
        entityId,
        recordId: String(total),
        partyId: 'a',
        partyTitle: 'Supplier A',
        label: 'x',
        number: 'x',
        side,
        currency: 'CAD',
        dueDate: null,
        total,
        from: '2026-01-10',
        withdrawn: null,
        ...more,
    });
    const history = {
        scale: 2,
        items: [
            item('bill', 'debit', 80000n),
            item('payment', 'credit', 50000n),
            item('ahead', 'debit', 50000n, { withdrawn: '2026-01-20' }),
        ],
        applications: [
            {
                ends: ['payment/50000', 'ahead/50000'],
                amount: 50000n,
                from: '2026-01-10',
                withdrawn: '2026-01-20',
            },
        ],
    };
    const at = (day) => (0, open_item_history_js_1.paidAheadAt)(history, day, ['ahead']);
    strict_1.default.deepEqual(at('2026-01-19'), [
        {
            currency: 'CAD',
            rows: [
                {
                    partyId: 'a',
                    partyTitle: 'Supplier A',
                    amount: '500.00',
                    owed: '800.00',
                },
            ],
            amount: '500.00',
        },
    ]);
    strict_1.default.deepEqual(at('2026-01-20'), []);
    strict_1.default.deepEqual((0, open_item_history_js_1.paidAheadAt)(history, '2026-01-19', []), []);
    strict_1.default.equal((0, supplier_money_designs_js_1.supplierMoney)().length, 3);
});
(0, node_test_1.default)('a bill that waits for a yes and money paid before the bill stand in one design', () => {
    const both = (0, monthly_books_designs_js_1.booksAuthored)([
        (0, monthly_books_designs_js_1.supplierTypes)(),
        ...(0, bill_control_designs_js_1.agreements)(),
        (0, bill_control_designs_js_1.plainApproval)(),
        ...(0, bill_control_designs_js_1.roles)(),
        (0, bill_control_designs_js_1.limits)(),
        ...(0, supplier_money_designs_js_1.supplierMoney)().slice(1),
    ]);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(both, (0, apply_js_1.customPermissionBindings)(both));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const operations = (0, helpers_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog);
    const problem = () => (0, document_posting_admission_js_1.documentPostingReleaseProblem)((0, index_js_1.normalizeApplicationPackage)(both), operations, queries)?.reason;
    strict_1.default.equal(problem(), undefined);
    // A yes that was taken out of the published act, or changed, is refused.
    const issue = operations.operations.find(({ effect }) => effect.approvedMove !== undefined);
    const { approval, ...without } = issue.effect;
    issue.effect = without;
    strict_1.default.equal(problem(), 'catalog');
    issue.effect = {
        ...without,
        approval: { ...approval, deciderResourceId: monthly_books_designs_js_1.PAYMENT_TYPE },
    };
    strict_1.default.equal(problem(), 'catalog');
});
