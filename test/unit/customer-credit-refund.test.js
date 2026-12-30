"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const CASH = 'northstar.ledger:role.cash';
const invoice = 'northstar.app:entity.custom_customer_bill';
const receipt = 'northstar.app:entity.custom_customer_receipt';
const party = 'northstar.app:entity.party';
const refund = 'northstar.app:entity.custom_customer_refund';
const choice = {
    credit: receipt,
    applicationLabel: 'Refund allocation',
    prefix: 'RF',
};
function patch(input) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
}
function apply(base, input) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [patch(input)], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
    return result.authored;
}
// A posted invoice type and a posted customer receipt applied to it: the
// receipt is the customer credit a refund draws on.
function receiptBase() {
    const withInvoice = apply(authored, (0, index_js_2.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Dispatch orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: { label: 'Buyer', target: party },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    }));
    return apply(withInvoice, (0, index_js_2.draftCustomerReceipt)(withInvoice, 'Customer receipt', {
        target: invoice,
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    }));
}
const base = receiptBase();
// What the engine's binder accepts (the posting rule Customize cannot yet
// author): the refund's own counter role, set on the compiled definition.
function withRefundPosting(definition, roles) {
    const next = structuredClone(definition);
    next.openItemPostings = [
        ...next.openItemPostings,
        {
            id: 'northstar.app:posting.custom_refund_probe',
            version: 1,
            openItemEntityId: refund,
            counterRole: { defaultRoleId: roles[0], allowedRoleIds: [...roles] },
        },
    ];
    return next;
}
function unpostedRefund(targetIssue = true) {
    const drafted = (0, customer_credit_refund_js_1.customerCreditRefundPatches)(base, 'Customer refund', {
        ...choice,
        targetIssue,
    });
    strict_1.default.ok(drafted);
    return apply(base, {
        kind: 'changeSet',
        patches: drafted.patches.filter((p) => p.kind !== 'declareOpenItemPosting'),
    });
}
(0, node_test_1.default)('customer credit refund offers only posted receivable credits with a readable customer', () => {
    const readable = (0, index_js_2.staffLineReferenceTargets)(base);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.customerCreditRefundTargets)(base, readable).map((c) => [
        c.credit,
        c.customer,
    ]), [[receipt, party]], 'refund offered a debit-side invoice as a customer credit');
    for (const hidden of [receipt, party])
        strict_1.default.deepEqual((0, customer_credit_refund_js_1.customerCreditRefundTargets)(base, readable.filter((r) => r.target !== hidden)), [], 'refund offered a credit whose record or customer is unreadable');
    const unposted = structuredClone(base);
    unposted.openItemPostings = unposted.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.customerCreditRefundTargets)(unposted, readable), [], 'refund offered a credit that never posted');
    strict_1.default.equal((0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', {
        ...choice,
        credit: invoice,
    }).status, 'creditNotEligible');
    // A posted supplier payment is a payable credit of the same party type:
    // never a customer credit.
    const supplier = apply(base, (0, index_js_2.draftSupplierSettlement)(base, 'Supplier bill', {
        target: party,
        prefix: 'SB',
        paymentLabel: 'Supplier payment',
        paymentPrefix: 'SP',
        applicationLabel: 'Supplier allocation',
    }));
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.customerCreditRefundTargets)(supplier, (0, index_js_2.staffLineReferenceTargets)(supplier)).map((c) => c.credit), [receipt], 'refund offered a payable credit as a customer credit');
    strict_1.default.equal((0, customer_credit_refund_js_1.draftCustomerCreditRefund)(supplier, 'Customer refund', {
        ...choice,
        credit: 'northstar.app:entity.custom_supplier_payment',
    }).status, 'creditNotEligible');
});
(0, node_test_1.default)('customer credit refund draft posts Dr receivable / Cr cash and applies the credit to it', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', choice);
    strict_1.default.ok(drafted.status === 'drafted', 'refund draft did not apply: ' + JSON.stringify(drafted));
    strict_1.default.equal(drafted.change.patches.at(-1).kind, 'declareOpenItemPosting');
    const next = apply(base, drafted.change);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(next, refund), {
        status: 'ready',
        refund,
        credits: [receipt],
        customer: party,
        targetIssue: true,
        targetIssueCredit: receipt,
    });
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(next));
    strict_1.default.ok(result.status === 'bound');
    const ops = [...result.binding.operations.values()];
    // The refund's issue is the combined operation: its posted issue binding
    // sits inside it (OPEN-ITEM-TARGET-AUTHOR-1).
    const combined = ops.find((op) => op.bindingVersion === 'openItem.issueApply/v2' &&
        op.issue.item.entityId === refund);
    strict_1.default.ok(combined?.bindingVersion === 'openItem.issueApply/v2');
    const issue = combined.issue;
    strict_1.default.ok(issue.bindingVersion === 'openItem.issue/v2');
    // The poster books the control on the item's side and every counter on
    // the other (open_item_post_plan): a receivable debit is Dr receivable,
    // so its only counter, cash, is credited. Cash leaves; the customer's
    // receivable is restored.
    strict_1.default.deepEqual([
        issue.item.direction,
        issue.item.side,
        issue.item.lines,
        issue.item.posting?.counterRole.allowedRoleIds,
    ], ['receivable', 'debit', undefined, [CASH]]);
    const move = ops.find((op) => op.bindingVersion === 'openItem.apply/v1' &&
        op.target.entityId === refund);
    strict_1.default.ok(move?.bindingVersion === 'openItem.apply/v1');
    strict_1.default.deepEqual([
        move.source.entityId,
        move.source.side,
        move.source.direction,
        move.target.entityId,
    ], [receipt, 'credit', 'receivable', refund]);
    // The credit keeps its own posting and void, untouched.
    for (const key of ['openItems', 'openItemPostings'])
        strict_1.default.deepEqual(next[key].find((i) => i.entityId === receipt || i.openItemEntityId === receipt), base[key].find((i) => i.entityId === receipt || i.openItemEntityId === receipt));
    for (const invalid of [
        { ...choice, prefix: 'rf' },
        { ...choice, applicationLabel: '' },
        { ...choice, applicationLabel: 'Customer refund' },
        { ...choice, applicationLabel: 'Payment allocation' },
    ])
        strict_1.default.equal((0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', invalid).status, 'invalidChoice', 'refund draft accepted an unusable label or prefix');
    strict_1.default.equal((0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer receipt', choice).status, 'invalidChoice', 'refund draft reused an existing record type');
});
(0, node_test_1.default)('customer credit refund patches build a cash refund of the same customer and leave the credit untouched', () => {
    const drafted = (0, customer_credit_refund_js_1.customerCreditRefundPatches)(base, 'Customer refund', choice);
    strict_1.default.ok(drafted);
    const posting = drafted.patches.find((p) => p.kind === 'declareOpenItemPosting');
    strict_1.default.deepEqual([posting.entity, posting.defaultRoleId, posting.allowedRoleIds], [refund, CASH, [CASH]]);
    const declared = drafted.patches.find((p) => p.kind === 'declareOpenItem');
    strict_1.default.deepEqual([declared.direction, declared.side, declared.lines], ['receivable', 'debit', undefined]);
    // Nothing in the change voids, reverses or edits the credit.
    for (const p of drafted.patches)
        strict_1.default.notEqual(p.entity, receipt, 'refund changed the credit');
    const next = unpostedRefund();
    const voidOf = (definition) => definition.openItems.find((i) => i.entityId === receipt)?.void;
    strict_1.default.deepEqual(voidOf(next), voidOf(base));
    // With target issue the binder itself refuses a refund that cannot post;
    // the earlier form reaches the refund check's own refusal.
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(next, refund), {
        status: 'refused',
        reason: 'The definition does not bind its open items.',
    }, 'refund check accepted a target-issued refund that posts nothing');
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(unpostedRefund(false), refund), {
        status: 'refused',
        reason: 'A refund must post: its issue pays cash out.',
    }, 'refund check accepted a refund that posts nothing');
    const ready = withRefundPosting(next, [CASH]);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(ready, refund), {
        status: 'ready',
        refund,
        credits: [receipt],
        customer: party,
        targetIssue: true,
        targetIssueCredit: receipt,
    });
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(ready));
    strict_1.default.ok(result.status === 'bound');
    const ops = [...result.binding.operations.values()];
    const move = ops.find((op) => op.bindingVersion === 'openItem.apply/v1' &&
        op.target.entityId === refund);
    strict_1.default.ok(move?.bindingVersion === 'openItem.apply/v1');
    strict_1.default.deepEqual([move.source.entityId, move.source.side, move.source.direction], [receipt, 'credit', 'receivable']);
    strict_1.default.deepEqual([move.target.side, move.target.direction, move.target.lines], ['debit', 'receivable', undefined]);
    strict_1.default.notEqual(move.target.currencyFieldId, move.source.currencyFieldId);
    strict_1.default.deepEqual(move.target.posting?.counterRole.allowedRoleIds, [CASH]);
    const relation = (id) => ready.relations.find((r) => r.relationId === id)
        ?.targetEntity;
    strict_1.default.equal(relation(move.source.counterpartyRelationId)?.targetId, party);
    strict_1.default.equal(relation(move.target.counterpartyRelationId)?.targetId, party);
});
(0, node_test_1.default)('customer credit refund check refuses every counter but cash', () => {
    const next = unpostedRefund();
    strict_1.default.equal((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(withRefundPosting(next, ['northstar.ledger:role.revenue']), refund).status, 'refused', 'refund check accepted a revenue counter');
    strict_1.default.equal((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(withRefundPosting(next, [CASH, 'northstar.ledger:role.revenue']), refund).status, 'refused', 'refund check accepted a second counter');
    const unpostedCredit = withRefundPosting(next, [CASH]);
    unpostedCredit.openItemPostings = unpostedCredit.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    strict_1.default.equal((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(unpostedCredit, refund).status, 'refused', 'refund check accepted a credit that never posted');
    // Target issue makes the binder refuse that credit first. A refund saved
    // before target issue still binds, so only this check refuses it.
    const legacyCredit = withRefundPosting(unpostedRefund(false), [
        CASH,
    ]);
    legacyCredit.openItemPostings = legacyCredit.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(legacyCredit, refund), {
        status: 'refused',
        reason: 'The credit never posted, so there is nothing to refund.',
    }, 'refund check accepted a credit that never posted');
    strict_1.default.equal((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(withRefundPosting(next, [CASH]), invoice).status, 'refused', 'refund check accepted an invoice as a refund');
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(withRefundPosting(next, [CASH]), receipt), {
        status: 'refused',
        reason: 'A refund is a receivable debit: it pays the customer.',
    }, 'refund check accepted a customer credit as a refund');
});
// The refund patches with the posting moved or the structure changed.
function refundPatches(definition = base) {
    const drafted = (0, customer_credit_refund_js_1.customerCreditRefundPatches)(definition, 'Customer refund', choice);
    strict_1.default.ok(drafted);
    return drafted.patches;
}
function refusal(definition, patches) {
    const result = (0, index_js_2.applyCustomizationPatches)(definition, [patch({ kind: 'changeSet', patches })], undefined, true);
    return result.status === 'applied'
        ? 'applied'
        : result.code;
}
const isPosting = (p) => p.kind === 'declareOpenItemPosting';
(0, node_test_1.default)('customer credit refund cash counter needs the application to a posted credit of the same customer', () => {
    const patches = refundPatches();
    const posting = patches.find(isPosting);
    const document = patches.slice(0, 4);
    strict_1.default.equal(refusal(base, [...document, posting]), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted without an application to a credit');
    strict_1.default.equal(refusal(base, [
        ...document,
        posting,
        ...patches.slice(4).filter((p) => !isPosting(p)),
    ]), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted before its application was declared');
    strict_1.default.equal(refusal(base, patches.map((p) => isPosting(p)
        ? { ...p, allowedRoleIds: [CASH, 'northstar.ledger:role.revenue'] }
        : p)), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted beside an income role');
    const unposted = structuredClone(base);
    unposted.openItemPostings = unposted.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    strict_1.default.equal(refusal(unposted, patches), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted against a credit that never posted');
    strict_1.default.equal(refusal(base, patches.map((p) => p.kind === 'addLink' && p.entity === refund
        ? { ...p, target: 'northstar.app:entity.item' }
        : p)), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted for a refund naming another customer type');
    // An ordinary line-less receivable charge keeps its income roles.
    strict_1.default.equal(refusal(base, patches.map((p) => isPosting(p)
        ? {
            ...p,
            defaultRoleId: 'northstar.ledger:role.revenue',
            allowedRoleIds: ['northstar.ledger:role.revenue'],
        }
        : p)), 'applied');
});
(0, node_test_1.default)('customer credit refund cash counter stays closed to a payable debit', () => {
    const supplier = apply(base, (0, index_js_2.draftSupplierSettlement)(base, 'Supplier bill', {
        target: party,
        prefix: 'SB',
        paymentLabel: 'Supplier payment',
        paymentPrefix: 'SP',
        applicationLabel: 'Supplier allocation',
    }));
    const payment = 'northstar.app:entity.custom_supplier_payment';
    const patches = refundPatches(supplier).map((p) => p.kind === 'declareOpenItem'
        ? { ...p, direction: 'payable' }
        : p.kind === 'addLink' && p.target === receipt
            ? { ...p, target: payment }
            : p);
    strict_1.default.equal(refusal(supplier, patches.filter((p) => !isPosting(p))), 'applied');
    strict_1.default.equal(refusal(supplier, patches), 'CUSTOMIZE_POSTING_CONFLICT', 'cash counter admitted on a payable debit');
});
(0, node_test_1.default)('customer credit refund refuses a later application from an unposted credit, in one change, a later change and replay', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    // A second receivable credit of the same customer type and scale; posted
    // or not, it settles the invoice as before.
    const second = (posted) => (0, index_js_2.draftCustomerReceipt)(base, 'Customer credit note', {
        target: invoice,
        prefix: 'CN',
        applicationLabel: 'Credit allocation',
    }).patches.filter((p) => posted || p.kind !== 'declareOpenItemPosting');
    const note = 'northstar.app:entity.custom_customer_credit_note';
    const extra = (0, linked_document_draft_js_1.applicationDocument)('northstar.app:entity.custom_second_refund_allocation', 'Second refund allocation', note, refund, 'Credit', 'Refund');
    const unposted = { kind: 'changeSet', patches: second(false) };
    // An unposted credit still settles the invoice as before.
    const noteBase = apply(base, unposted);
    strict_1.default.equal(refusal(noteBase, [...drafted.change.patches, ...extra]), 'CUSTOMIZE_OPEN_ITEM_CONFLICT', 'refund accepted an unposted credit in the same change');
    const refunded = apply(base, drafted.change);
    const withNote = apply(refunded, unposted);
    strict_1.default.equal(refusal(withNote, extra), 'CUSTOMIZE_OPEN_ITEM_CONFLICT', 'refund accepted an unposted credit in a later change');
    const chain = [
        patch(drafted.change),
        patch(unposted),
        patch({ kind: 'changeSet', patches: extra }),
    ];
    strict_1.default.notEqual((0, upgrade_replay_js_1.replayCustomizationPatches)(base, chain).status, 'applied', 'replay accepted an unposted credit into a refund');
    strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(base, chain.slice(0, 2)).status, 'applied');
    // A posted second credit still refunds through its own application.
    const valid = apply(apply(refunded, { kind: 'changeSet', patches: second(true) }), { kind: 'changeSet', patches: extra });
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(valid, refund), {
        status: 'ready',
        refund,
        credits: [note, receipt].sort(),
        customer: party,
        // A later application moves another credit in; the refund's own issue
        // still applies only the credit it was drafted for.
        targetIssue: true,
        targetIssueCredit: receipt,
    });
});
(0, node_test_1.default)('customer credit refund is never offered as an invoice for a new receipt', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    const refunded = apply(base, drafted.change);
    strict_1.default.deepEqual((0, index_js_2.staffReceiptTargets)(refunded, (0, index_js_2.staffLineReferenceTargets)(refunded)).map((t) => t.target), [invoice], 'a refund was offered as an invoice to settle');
    // A refund saved before target issue keeps the bare issue an invoice has;
    // only its cash counter tells the two apart.
    const legacy = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', {
        ...choice,
        targetIssue: false,
    });
    strict_1.default.ok(legacy.status === 'drafted');
    const legacyRefunded = apply(base, legacy.change);
    strict_1.default.deepEqual((0, index_js_2.staffReceiptTargets)(legacyRefunded, (0, index_js_2.staffLineReferenceTargets)(legacyRefunded)).map((t) => t.target), [invoice], 'a refund was offered as an invoice to settle');
    strict_1.default.equal((0, index_js_2.draftCustomerReceipt)(refunded, 'Refund receipt', {
        target: refund,
        prefix: 'RR',
        applicationLabel: 'Refund receipt allocation',
    }), null, 'a receipt was drafted against a refund');
    // An ordinary posted invoice still takes a second receipt.
    const receipt2 = (0, index_js_2.draftCustomerReceipt)(refunded, 'Second receipt', {
        target: invoice,
        prefix: 'SR',
        applicationLabel: 'Second receipt allocation',
    });
    strict_1.default.ok(receipt2, 'the invoice lost its receipt');
    apply(refunded, receipt2);
});
// BUILDER-REFUND-REPLAY-1: what save records, and what staff review accepts.
function savedRefund(definition = base, chosen = choice, label = 'Customer refund') {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(definition, label, chosen);
    strict_1.default.ok(drafted.status === 'drafted');
    const recorded = (0, index_js_2.preparePatchForRecording)((0, index_js_2.parseCustomizationPatch)(drafted.change)
        .patch);
    const saved = (0, index_js_2.pinCompiledPostings)(recorded, (0, index_js_1.normalizeApplicationPackage)(apply(definition, drafted.change)));
    strict_1.default.ok(saved?.kind === 'changeSet');
    return { recorded, saved };
}
const edit = (saved, change) => ({ ...saved, patches: change(structuredClone(saved.patches)) });
const at = (members, index, value) => members.map((m, i) => (i === index ? { ...m, ...value } : m));
(0, node_test_1.default)('staff review replays a saved refund only from the active parent, posting pins included', () => {
    const { recorded, saved } = savedRefund();
    strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, saved), 'staff review refused a saved refund');
    strict_1.default.equal((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, recorded), false, 'staff review accepted a refund without its posting pin');
    const posting = saved.patches.length - 1;
    const credit = 5;
    for (const [what, tampered] of [
        [
            'a revenue counter',
            edit(saved, (m) => at(m, posting, {
                defaultRoleId: 'northstar.ledger:role.revenue',
                allowedRoleIds: ['northstar.ledger:role.revenue'],
            })),
        ],
        [
            'a second counter',
            edit(saved, (m) => at(m, posting, {
                allowedRoleIds: [CASH, 'northstar.ledger:role.revenue'],
            })),
        ],
        [
            'an edited posting pin',
            edit(saved, (m) => at(m, posting, {
                shape: { ...m[posting].shape, side: 'credit' },
            })),
        ],
        [
            'a payable direction',
            edit(saved, (m) => at(m, 3, { direction: 'payable' })),
        ],
        ['a credit side', edit(saved, (m) => at(m, 3, { side: 'credit' }))],
        [
            'another customer type',
            edit(saved, (m) => at(m, 2, { target: 'northstar.app:entity.item' })),
        ],
        [
            'the invoice as the credit',
            edit(saved, (m) => at(m, credit, { target: invoice })),
        ],
        [
            'the credit linked twice',
            edit(saved, (m) => at(m, 6, { target: receipt })),
        ],
        [
            'an edited field',
            edit(saved, (m) => at(m, 0, { fields: [...m[0].fields.slice(0, -1)] })),
        ],
        ['an optional customer', edit(saved, (m) => at(m, 2, { required: false }))],
        [
            'a hidden extra edit',
            edit(saved, (m) => [
                ...m,
                {
                    kind: 'addField',
                    entity: receipt,
                    field: { type: 'text', label: 'Note' },
                },
            ]),
        ],
        [
            'a reordered change',
            edit(saved, (m) => [
                m[0],
                m[1],
                m[2],
                m[3],
                m[8],
                m[4],
                m[5],
                m[6],
                m[7],
            ]),
        ],
        ['a single patch', saved.patches[0]],
    ])
        strict_1.default.equal((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, tampered), false, 'staff review accepted ' + what);
    // A stale or invalid parent rebuilds nothing.
    const refunded = apply(base, saved);
    const unposted = structuredClone(base);
    unposted.openItemPostings = unposted.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    for (const [what, parent] of [
        ['a parent that already holds the refund', refunded],
        ['a parent whose credit never posted', unposted],
        ['an empty parent', {}],
    ])
        strict_1.default.equal((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(parent, saved), false, 'staff review accepted ' + what);
});
(0, node_test_1.default)('staff review keeps other saved proposals apart from refunds', () => {
    const { saved } = savedRefund();
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, saved), false, 'the linked-document matcher accepted a refund');
    const receiptDraft = (0, index_js_2.draftCustomerReceipt)(base, 'Second receipt', {
        target: invoice,
        prefix: 'SR',
        applicationLabel: 'Second receipt allocation',
    });
    const change = (0, index_js_2.preparePatchForRecording)((0, index_js_2.parseCustomizationPatch)(receiptDraft)
        .patch);
    const receiptSaved = (0, index_js_2.pinCompiledPostings)(change, (0, index_js_1.normalizeApplicationPackage)(apply(base, receiptDraft)));
    strict_1.default.ok((0, index_js_2.matchesLinkedDocument)(base, receiptSaved), 'a receipt lost its review');
    strict_1.default.equal((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, receiptSaved), false, 'the refund matcher accepted a receipt');
});
// BUILDER-REFUND-STAFF-1: the signed-in preview, under the actor's live reads.
function gateway(hidden = new Set()) {
    return {
        async previewEligibility(_view, queryId) {
            return hidden.has(queryId)
                ? 'ineligible'
                : 'eligible';
        },
    };
}
const issued = {};
const released = (definition = base) => (0, index_js_1.normalizeApplicationPackage)(definition);
const queriesOf = (entityId) => (0, index_js_2.staffLineReferenceTargets)(base).find((t) => t.target === entityId).queries;
const request = {
    label: 'Customer refund',
    credit: receipt,
    applicationLabel: 'Refund allocation',
    prefix: 'RF',
};
(0, node_test_1.default)('staff refund preview offers a readable posted credit and shows cash leaving against it', async () => {
    const ready = await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released());
    strict_1.default.ok(ready.status === 'ready');
    strict_1.default.deepEqual(ready.choices.map((c) => [c.credit, c.customer]), [[receipt, party]]);
    const preview = await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released(), request);
    strict_1.default.ok(preview.status === 'preview', 'staff refund preview refused a readable credit: ' +
        JSON.stringify(preview));
    strict_1.default.deepEqual([
        preview.refund.entityId,
        preview.refund.credit,
        preview.refund.customer,
        preview.refund.issue,
    ], [
        refund,
        receipt,
        party,
        {
            debitRoleId: 'northstar.ledger:role.receivable',
            creditRoleId: CASH,
        },
    ]);
    // The previewed change is the one save records and review replays.
    const next = apply(base, preview.change);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(next, refund).status, 'ready');
    const saved = (0, index_js_2.pinCompiledPostings)(patch(preview.change), (0, index_js_1.normalizeApplicationPackage)(next));
    strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, saved));
});
(0, node_test_1.default)('staff refund preview refuses hidden, altered and stale choices', async () => {
    for (const [what, hidden] of [
        ['an unreadable credit', queriesOf(receipt)],
        ['an unreadable customer', queriesOf(party)],
        ['a credit with one unreadable query', queriesOf(receipt).slice(-1)],
    ]) {
        const result = await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(new Set(hidden)), issued, released(), request);
        strict_1.default.equal(result.status, 'invalid', 'staff refund preview accepted ' + what);
        strict_1.default.deepEqual(result.choices, [], 'staff refund preview listed ' + what);
    }
    for (const [what, altered] of [
        ['an extra term', { ...request, customer: 'northstar.app:entity.item' }],
        ['a missing term', { label: request.label, credit: receipt, prefix: 'RF' }],
        ['a non-text prefix', { ...request, prefix: 7 }],
        ['the invoice as the credit', { ...request, credit: invoice }],
        [
            'an unknown credit',
            { ...request, credit: 'northstar.app:entity.custom_nothing' },
        ],
        ['a taken name', { ...request, label: 'Customer receipt' }],
        ['an invalid prefix', { ...request, prefix: 'rf' }],
        ['a list', [request]],
        ['nothing', null],
    ])
        strict_1.default.equal((await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released(), altered)).status, 'invalid', 'staff refund preview accepted ' + what);
    const unposted = structuredClone(base);
    unposted.openItemPostings = unposted.openItemPostings.filter((rule) => rule.openItemEntityId !== receipt);
    const refunded = apply(base, savedRefund().saved);
    for (const [what, definition] of [
        ['a credit that no longer posts', unposted],
        ['a refund already released', refunded],
    ])
        strict_1.default.equal((await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released(definition), request)).status, 'invalid', 'staff refund preview accepted ' + what);
});
// BUILDER-REFUND-ACTIVE-1: staff see display fields, never the change.
(0, node_test_1.default)('staff refund display shows the cash refund of the chosen credit without the change', async () => {
    const preview = await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released(), request);
    const shown = (0, staff_field_preview_js_1.staffRefundDisplay)(preview, 'Location');
    strict_1.default.equal('change' in shown, false, 'staff refund display exposed the change');
    strict_1.default.deepEqual(shown, {
        status: 'preview',
        entityLabel: 'Location',
        choices: [
            {
                credit: receipt,
                label: 'Customer receipt',
                customerLabel: preview.choices[0].customerLabel,
            },
        ],
        refund: {
            label: 'Customer refund',
            applicationLabel: 'Refund allocation',
            prefix: 'RF',
            credit: receipt,
            creditLabel: 'Customer receipt',
            customerLabel: preview.choices[0].customerLabel,
            debitRoleId: 'northstar.ledger:role.receivable',
            creditRoleId: CASH,
        },
    });
    const refused = (0, staff_field_preview_js_1.staffRefundDisplay)(await (0, staff_field_preview_js_1.staffRefundPreview)(gateway(), issued, released(), {
        ...request,
        credit: invoice,
    }), 'Location');
    strict_1.default.deepEqual(Object.keys(refused).sort(), [
        'choices',
        'entityLabel',
        'status',
    ]);
    strict_1.default.equal(refused.status, 'invalid');
});
(0, node_test_1.default)('the two Builder panels share one saved-design read only for the same snapshot, author and release', async () => {
    const page = () => {
        const memo = new Map();
        return {
            policyVersion: '1',
            openingRead: () => undefined,
            memo(key, load) {
                if (!memo.has(key))
                    memo.set(key, load());
                return memo.get(key);
            },
            memoAtEpoch(key, load) {
                return this.memo(`epoch:${key}`, load);
            },
        };
    };
    const actor = {
        tenantId: 'tenant',
        environmentId: 'environment',
        principalId: 'author',
    };
    const row = (text) => ({
        payload: Buffer.from(text),
        payload_digest: (0, node_crypto_1.createHash)('sha256').update(text).digest('hex'),
    });
    const calls = [];
    const client = {
        async query(_sql, scope) {
            calls.push(scope);
            return {
                rows: [
                    { ...row('{"invalid":true}'), payload_digest: 'stale' },
                    row('invalid'),
                    row(JSON.stringify({ scope })),
                ],
            };
        },
    };
    const snapshot = page();
    const read = (who = actor, release = 'release', current = snapshot) => (0, staff_field_preview_js_1.savedStaffChanges)(client, current, who, release);
    const expected = ['tenant', 'environment', 'release', 'author'];
    for (const result of await Promise.all([read(), read()]))
        strict_1.default.deepEqual(result, [{ scope: expected }], 'saved changes included a damaged payload');
    strict_1.default.deepEqual(calls, [expected], 'the same page read saved designs twice');
    for (const [field, index] of [
        ['principalId', 3],
        ['tenantId', 0],
        ['environmentId', 1],
    ]) {
        const scope = expected.with(index, 'different');
        strict_1.default.deepEqual(await read({ ...actor, [field]: 'different' }), [{ scope }], 'saved designs reused across owners or environments');
    }
    strict_1.default.deepEqual(await read(actor, 'next'), [
        { scope: expected.with(2, 'next') },
    ]);
    await read(actor, 'release', page());
    strict_1.default.equal(calls.length, 6, 'saved designs leaked across scopes or snapshots');
});
(0, node_test_1.default)('refund preview checks only the picker queries needed for a posted credit and its customer', async () => {
    const checked = [];
    const queries = {
        async previewEligibility(view, queryId, scope) {
            strict_1.default.equal(view, issued);
            strict_1.default.equal(scope, null);
            checked.push(queryId);
            return 'eligible';
        },
    };
    const preview = await (0, staff_field_preview_js_1.staffRefundPreview)(queries, issued, released());
    const required = [...queriesOf(receipt), ...queriesOf(party)];
    strict_1.default.ok(required.length > 0);
    strict_1.default.deepEqual(preview.choices.map((c) => c.credit), [receipt]);
    strict_1.default.equal(checked.length, required.length, 'refund preview checked unrelated pickers');
    strict_1.default.deepEqual(checked.sort(), required.sort());
    checked.length = 0;
    const empty = await (0, staff_field_preview_js_1.staffRefundPreview)(queries, issued, released(authored));
    strict_1.default.deepEqual(empty.choices, []);
    strict_1.default.deepEqual(checked, [], 'a company without posted credits needs no picker checks');
});
// OPEN-ITEM-TARGET-AUTHOR-1: a new refund issues only with its credit
// applied (`targetIssue`), persisted in the change; a refund saved before
// the choice existed replays exactly as it was saved.
const issueOf = (definition, entity) => definition.openItems.find((i) => i.entityId === entity)
    ?.issue?.operationId;
const applicationOf = (definition, entity) => definition.openItemApplications.find((a) => a.entityId === entity);
function boundOps(definition) {
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(definition));
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result).slice(0, 600));
    return [...result.binding.operations.values()];
}
const allocation = 'northstar.app:entity.custom_refund_allocation';
(0, node_test_1.default)('target issue: a new refund persists the choice and its issue applies the credit, never posting alone', () => {
    for (const [label, chosen] of [
        ['Customer refund', choice],
        [
            'Cash payback',
            { credit: receipt, applicationLabel: 'Payback allocation', prefix: 'PB' },
        ],
    ]) {
        const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, label, chosen);
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        const declared = drafted.change.patches[7];
        strict_1.default.equal(declared.kind, 'declareOpenItemApplication');
        strict_1.default.equal(declared.targetIssue, true, 'the choice was not persisted');
        const next = apply(base, drafted.change);
        const application = applicationOf(next, drafted.application);
        strict_1.default.deepEqual(application.targetIssue, {
            operationId: issueOf(next, drafted.refund),
        });
        const ops = boundOps(next);
        const combined = ops.filter((op) => op.bindingVersion === 'openItem.issueApply/v2');
        strict_1.default.equal(combined.length, 1);
        const [op] = combined;
        strict_1.default.ok(op?.bindingVersion === 'openItem.issueApply/v2');
        strict_1.default.deepEqual([
            op.applyOperationId,
            op.apply.source.entityId,
            op.apply.target.entityId,
            op.issue.item.entityId,
            op.issue.item.posting?.counterRole.allowedRoleIds,
        ], [
            application.applyOperationId,
            receipt,
            drafted.refund,
            drafted.refund,
            [CASH],
        ]);
        // No bare issue of the refund remains: the payout is only the combined one.
        strict_1.default.equal(ops.some((o) => (o.bindingVersion === 'openItem.issue/v1' ||
            o.bindingVersion === 'openItem.issue/v2') &&
            o.item.entityId === drafted.refund), false, 'the refund kept a bare issue');
        // The credit's own issue is untouched.
        strict_1.default.ok(ops.some((o) => o.bindingVersion === 'openItem.issue/v2' &&
            o.item.entityId === receipt));
    }
    // The earlier form, drafted only on request, keeps the bare issue.
    const legacy = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', {
        ...choice,
        targetIssue: false,
    });
    strict_1.default.ok(legacy.status === 'drafted');
    strict_1.default.equal('targetIssue' in legacy.change.patches[7], false);
    const legacyNext = apply(base, legacy.change);
    strict_1.default.equal('targetIssue' in applicationOf(legacyNext, allocation), false);
    const legacyOps = boundOps(legacyNext);
    strict_1.default.equal(legacyOps.some((o) => o.bindingVersion === 'openItem.issueApply/v2'), false);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(legacyNext, refund), {
        status: 'ready',
        refund,
        credits: [receipt],
        customer: party,
        targetIssue: false,
    });
    for (const bad of ['yes', 1, null])
        strict_1.default.equal((0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Customer refund', {
            ...choice,
            targetIssue: bad,
        }).status, 'invalidChoice', 'refund draft accepted a non-boolean target issue choice');
});
(0, node_test_1.default)('target issue: the shared application member is opt-in, written only as true, and checked at apply', () => {
    const member = patch_js_1.CUSTOMIZATION_MEMBER_SCHEMAS.declareOpenItemApplication;
    const drafted = refundPatches();
    const declared = drafted[7];
    strict_1.default.equal(member.safeParse(declared).success, true);
    const { targetIssue: _flag, ...plain } = declared;
    void _flag;
    strict_1.default.equal(member.safeParse(plain).success, true);
    for (const bad of [false, 'true', { operationId: issueOf(base, invoice) }])
        strict_1.default.equal(member.safeParse({ ...plain, targetIssue: bad }).success, false, 'the application member accepted target issue as ' + JSON.stringify(bad));
    // A target without its void cannot be corrected: refused at apply.
    const noVoid = drafted.map((p) => p.kind === 'declareOpenItem' ? { ...p, void: undefined } : p);
    strict_1.default.equal(refusal(base, noVoid), 'CUSTOMIZE_OPEN_ITEM_CONFLICT', 'target issue accepted a target with no void');
    // The plain member still applies there as before.
    strict_1.default.equal(refusal(base, noVoid.map((p) => (p.kind === 'declareOpenItemApplication' ? plain : p))), 'applied');
    // One application issues each target type.
    const second = (0, linked_document_draft_js_1.applicationDocument)('northstar.app:entity.custom_second_refund_allocation', 'Second refund allocation', receipt, refund, 'Credit', 'Refund').map((p) => p.kind === 'declareOpenItemApplication'
        ? { ...p, targetIssue: true }
        : p);
    const refunded = apply(base, { kind: 'changeSet', patches: drafted });
    strict_1.default.equal(refusal(refunded, second), 'CUSTOMIZE_OPEN_ITEM_CONFLICT', 'a second application issued the same target');
    strict_1.default.equal(refusal(refunded, second.map((p) => p.kind === 'declareOpenItemApplication'
        ? { ...p, targetIssue: undefined }
        : p)), 'applied', 'a plain second application of a posted credit was refused');
});
(0, node_test_1.default)('target issue: staff review replays legacy refunds as saved and new ones only with their choice', () => {
    const { saved } = savedRefund();
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, saved), {
        label: 'Customer refund',
        credit: receipt,
        applicationLabel: 'Refund allocation',
        prefix: choice.prefix,
        targetIssue: true,
    });
    const legacy = savedRefund(base, { ...choice, targetIssue: false }).saved;
    strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, legacy), 'legacy refund refused');
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, legacy), {
        label: 'Customer refund',
        credit: receipt,
        applicationLabel: 'Refund allocation',
        prefix: choice.prefix,
    });
    // Replaying the legacy refund changes nothing about it: its issue stays bare.
    strict_1.default.equal(boundOps(apply(base, legacy)).some((o) => o.bindingVersion === 'openItem.issueApply/v2'), false, 'a legacy refund gained target issue on replay');
    // The choice is the only difference between the two saved forms.
    strict_1.default.deepEqual(edit(legacy, (m) => at(m, 7, { targetIssue: true })), saved);
    // Renamed variants replay with their own names and keep the choice.
    const renamed = savedRefund(base, { credit: receipt, applicationLabel: 'Payback allocation', prefix: 'PB' }, 'Cash payback').saved;
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, renamed), {
        label: 'Cash payback',
        credit: receipt,
        applicationLabel: 'Payback allocation',
        prefix: 'PB',
        targetIssue: true,
    });
    for (const [what, tampered] of [
        [
            'target issue written as false',
            edit(saved, (m) => at(m, 7, { targetIssue: false })),
        ],
        [
            'target issue as an operation',
            edit(saved, (m) => at(m, 7, { targetIssue: { operationId: issueOf(base, invoice) } })),
        ],
        [
            'swapped ends',
            edit(saved, (m) => at(m, 7, { source: m[7].target, target: m[7].source })),
        ],
        [
            'another amount field',
            edit(saved, (m) => at(m, 7, { amountField: m[3].totalField })),
        ],
        [
            'a renamed application under the old ids',
            edit(renamed, (m) => at(m, 4, { label: 'Refund allocation' })),
        ],
        [
            'a refund without its void',
            edit(saved, (m) => at(m, 3, { void: undefined })),
        ],
    ])
        strict_1.default.equal((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, tampered), false, 'staff review accepted ' + what);
});
(0, node_test_1.default)('target issue: the preview both routes share drafts the choice and refuses a bare payout request', () => {
    const readable = (0, index_js_2.staffLineReferenceTargets)(base);
    const request = {
        label: 'Customer refund',
        credit: receipt,
        applicationLabel: 'Refund allocation',
        prefix: 'RF',
    };
    const preview = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, request);
    strict_1.default.ok(preview.status === 'preview', JSON.stringify(preview));
    strict_1.default.equal(preview.refund.targetIssue, true);
    strict_1.default.equal(preview.change.patches[7].targetIssue, true);
    const explicit = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, {
        ...request,
        targetIssue: true,
    });
    strict_1.default.ok(explicit.status === 'preview');
    strict_1.default.deepEqual(explicit.change, preview.change);
    for (const bad of [false, 'true', null])
        strict_1.default.equal((0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, {
            ...request,
            targetIssue: bad,
        }).status, 'invalid', 'refund preview accepted target issue as ' + JSON.stringify(bad));
    // An unreadable credit is still refused with the choice.
    strict_1.default.equal((0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable.filter((r) => r.target !== receipt), { ...request, targetIssue: true }).status, 'invalid');
});
