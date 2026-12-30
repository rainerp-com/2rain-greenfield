"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWNER-PURCHASE-2: a credit note against an open bill or invoice, through
 * the Customize form's builder (draftSettlement with an account) and through
 * the AI drafter's real entry point (scripted model: no key, no spend), over
 * the same release and readable list. The credit posts against the account
 * the author named, never cash; approval rebuilds the whole change; an
 * account of the other direction is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const bill = ns + 'entity.custom_supplier_bill';
const invoice = ns + 'entity.custom_customer_bill';
const role = (name) => 'northstar.ledger:role.' + name;
function recorded(input) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
}
function apply(authored, patch) {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [patch], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
}
const release = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const withBill = apply(release, recorded((0, index_js_2.draftSupplierSettlement)(release, 'Supplier bill', {
    target: party,
    prefix: 'SB',
    paymentLabel: 'Outgoing funds',
    paymentPrefix: 'OUT',
    applicationLabel: 'Allocate funds',
})));
const base = apply(withBill, recorded((0, index_js_2.draftLinkedDocument)(withBill, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    reference: { label: 'Goods', target: ns + 'entity.item' },
    headerReference: { label: 'Buyer', target: party },
    columns: [{ label: 'Gross', format: 'money' }],
    invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
})));
const supplierCredit = {
    target: bill,
    label: 'Supplier credit',
    prefix: 'SC',
    applicationLabel: 'Use supplier credit',
    creditRole: role('expense'),
};
const customerCredit = {
    target: invoice,
    label: 'Customer credit',
    prefix: 'CC',
    applicationLabel: 'Use customer credit',
    creditRole: role('discounts_given'),
};
function drafted(intent) {
    return recorded((0, index_js_2.draftSettlement)(base, intent.label, intent));
}
const members = (patch) => patch.patches;
for (const [direction, intent] of [
    ['payable', supplierCredit],
    ['receivable', customerCredit],
])
    (0, node_test_1.default)(`a ${direction} credit note posts against the named account and approval rebuilds it`, () => {
        const change = drafted(intent);
        const note = members(change).find((p) => p.kind === 'declareOpenItem');
        strict_1.default.deepEqual([note.direction, note.side], [direction, 'credit']);
        const posting = members(change).find((p) => p.kind === 'declareOpenItemPosting');
        strict_1.default.deepEqual([posting.defaultRoleId, posting.allowedRoleIds], [intent.creditRole, [intent.creditRole]], 'the credit does not go against the account the author named');
        const reviewed = (0, index_js_2.pinCompiledPostings)(change, (0, index_js_1.normalizeApplicationPackage)(apply(base, change)));
        strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, reviewed), true, 'staged-change approval does not rebuild the credit note');
        // The same change with another account recorded is not the reviewed one.
        const swapped = structuredClone(reviewed);
        swapped.patches.find((p) => p.kind === 'declareOpenItemPosting').defaultRoleId = role('fixed_asset');
        strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, swapped), false);
    });
(0, node_test_1.default)('a credit note never takes cash, stock or the other direction’s account', () => {
    for (const [intent, account] of [
        [supplierCredit, 'cash'],
        [supplierCredit, 'inventory_asset'],
        [supplierCredit, 'cost_of_sales'],
        [supplierCredit, 'revenue'],
        [customerCredit, 'expense'],
        [customerCredit, 'undeposited_funds'],
    ])
        strict_1.default.equal((0, index_js_2.draftSettlement)(base, intent.label, {
            ...intent,
            creditRole: role(account),
        }), null, `a credit note was drafted against ${account}, which nobody may choose here`);
    // BATCH-255: a credit moves no money, so nothing of it goes to the bank.
    strict_1.default.equal((0, index_js_2.draftSettlement)(base, customerCredit.label, {
        ...customerCredit,
        goesTo: 'bank',
    }), null, 'a credit note was drafted straight to the bank account');
    // Without an account it stays the payment it always was.
    const { creditRole: _none, ...payment } = supplierCredit;
    void _none;
    const posting = members(recorded((0, index_js_2.draftSettlement)(base, payment.label, payment))).find((p) => p.kind === 'declareOpenItemPosting');
    strict_1.default.equal(posting.defaultRoleId, role('cash'));
});
// The same customer bill once its lines' revenue is recognized over months.
const deferring = apply({
    ...base,
    openItemPostings: base.openItemPostings.filter((rule) => rule.openItemEntityId !== invoice),
}, recorded({
    kind: 'declareOpenItemPosting',
    entity: invoice,
    defaultRoleId: role('revenue'),
    allowedRoleIds: [role('revenue')],
    lineChoosesAccount: false,
    recognizeOverTime: 'periods',
}));
(0, node_test_1.default)('no credit note is drafted for an invoice recognized over months', async () => {
    const offered = (0, index_js_2.staffSettlementTargets)(deferring, (0, index_js_2.staffLineReferenceTargets)(deferring));
    strict_1.default.deepEqual(offered.map(({ target, recognized }) => [target, recognized]).sort(), [
        [invoice, true],
        [bill, false],
    ].sort());
    strict_1.default.equal((0, index_js_2.draftSettlement)(deferring, customerCredit.label, customerCredit), null, 'a credit lowers the revenue at once and leaves the remaining months');
    const asked = await aiDraft({ kind: 'creditNote', ...customerCredit }, deferring);
    strict_1.default.ok('status' in asked && asked.status === 'invalid', 'the assistant drafts a credit the form does not offer');
    // A payment of that invoice, and a credit on a supplier bill, still work.
    const { creditRole: _none, ...payment } = customerCredit;
    void _none;
    strict_1.default.ok((0, index_js_2.draftSettlement)(deferring, payment.label, payment));
    strict_1.default.ok((0, index_js_2.draftSettlement)(deferring, supplierCredit.label, supplierCredit));
});
async function aiDraft(selection, on = base) {
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        {
            name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: { kind: 'changeSet', selection },
        },
    ];
    let turn = 0;
    const model = {
        modelId: 'credit-note-choice',
        next() {
            const answer = answers[turn++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: 'c' + String(turn), ...answer }] : [],
            });
        },
    };
    return (0, index_js_2.draftPatchFromRequest)(model, 'Record what a supplier takes off a bill, against expense', (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(on)), {
        definition: (0, index_js_1.normalizeApplicationPackage)(on),
        maximumRepairs: 0,
        receiptReadable: (0, index_js_2.staffLineReferenceTargets)(on),
    });
}
(0, node_test_1.default)('the AI drafter drafts exactly the Customize credit note, and refuses a wrong account', async () => {
    for (const intent of [supplierCredit, customerCredit]) {
        const result = await aiDraft({ kind: 'creditNote', ...intent });
        strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
        strict_1.default.deepEqual((0, index_js_2.preparePatchForRecording)(result.patch), drafted(intent));
    }
    const crossed = await aiDraft({
        kind: 'creditNote',
        ...supplierCredit,
        creditRole: role('revenue'),
    });
    strict_1.default.ok('status' in crossed && crossed.status === 'invalid');
    const stranger = await aiDraft({
        kind: 'creditNote',
        ...supplierCredit,
        target: party,
    });
    strict_1.default.ok('status' in stranger && stranger.status === 'invalid');
});
