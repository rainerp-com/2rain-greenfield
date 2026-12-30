"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BANK-RECONCILIATION-1: the customer receipt whose money waits in
 * undeposited funds for a bank deposit, through the Customize receipt form's
 * builder (draftCustomerReceipt, the same call the staff preview makes for a
 * receivable target) and through the AI drafter's real entry point
 * (draftPatchFromRequest, scripted model: no key, no spend), over the same
 * release and readable list. The drafted change is accepted by staged-change
 * approval (matchesLinkedDocument rebuilds it), and the receipt type posts to
 * undeposited funds, which is what a bank deposit takes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const invoice = ns + 'entity.custom_customer_bill';
function recorded(input) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
}
const base = (() => {
    const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [
        recorded((0, index_js_2.draftLinkedDocument)(authored, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Requested',
            stock: 'demandAndTake',
            reference: { label: 'Goods', target: ns + 'entity.item' },
            headerReference: { label: 'Buyer', target: party },
            columns: [{ label: 'Gross', format: 'money' }],
            invoice: {
                label: 'Customer bill',
                prefix: 'CB',
                amountLabel: 'Gross',
            },
        })),
    ], undefined, true);
    strict_1.default.ok(result.status === 'applied');
    return result.authored;
})();
const readable = (0, index_js_2.staffLineReferenceTargets)(base);
const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(base));
const intent = {
    target: invoice,
    label: 'Customer receipt',
    prefix: 'RC',
    applicationLabel: 'Receipt allocation',
};
const selection = (extra = {}) => ({
    kind: 'changeSet',
    selection: { kind: 'customerReceipt', ...intent, ...extra },
});
async function aiDraft(draft, receiptReadable) {
    const seen = [];
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: draft },
    ];
    const model = {
        modelId: 'receipt-choice',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `r${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Record customer payments that we deposit to the bank later', targets, {
        definition: (0, index_js_1.normalizeApplicationPackage)(base),
        maximumRepairs: 0,
        ...(receiptReadable && { receiptReadable }),
    });
    return { result, seen };
}
const offeredTargets = (request) => {
    const schema = request.tools[0].inputSchema.properties.selection;
    // OWNER-PURCHASE-2: a credit note is offered beside the receipt.
    const variants = schema?.anyOf ?? schema?.oneOf ?? (schema ? [schema] : []);
    return variants
        .find((v) => v.properties.kind.const === 'customerReceipt')
        ?.properties.target.enum.toSorted();
};
(0, node_test_1.default)('the drafter offers the customer receipt selection over the readable invoice types only', async () => {
    const { seen } = await aiDraft(selection(), readable);
    const offered = offeredTargets(seen[1]);
    strict_1.default.deepEqual(offered, (0, index_js_2.staffReceiptTargets)(base, readable)
        .map((t) => t.target)
        .toSorted());
    strict_1.default.ok(offered?.includes(invoice));
    strict_1.default.match(seen[1].system, /undeposited funds/u);
    strict_1.default.match(seen[0].system, /Customer receipts deposited to the bank/u);
    const none = await aiDraft(selection());
    strict_1.default.equal(offeredTargets(none.seen[1]), undefined);
    strict_1.default.ok('status' in none.result && none.result.status === 'invalid', 'a receipt selection was accepted without the provider list');
});
(0, node_test_1.default)('a customer receipt selection drafts exactly the Customize form change, which approval replays and which posts to undeposited funds', async () => {
    const { result } = await aiDraft(selection(), readable);
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    const ai = (0, index_js_2.preparePatchForRecording)(result.patch);
    const manual = recorded((0, index_js_2.draftCustomerReceipt)(base, intent.label, intent));
    strict_1.default.deepEqual(ai, manual, 'parity: the drafter built another receipt change than the form');
    const applied = (0, index_js_2.applyCustomizationPatches)(base, [ai], undefined, true);
    strict_1.default.ok(applied.status === 'applied');
    // The reviewed form approval reads: recorded, posting pins compiled.
    const reviewed = (0, index_js_2.pinCompiledPostings)(ai, (0, index_js_1.normalizeApplicationPackage)(applied.authored));
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, reviewed), true, 'staged-change approval does not rebuild the drafted receipt');
    // The receipt's posting debits undeposited funds: what a deposit takes.
    const posting = ai.patches.find((p) => p.kind === 'declareOpenItemPosting');
    strict_1.default.equal(posting?.defaultRoleId, 'northstar.ledger:role.undeposited_funds');
});
(0, node_test_1.default)('the drafter refuses an unlisted target or altered terms', async () => {
    const stranger = await aiDraft(selection({ target: party }), readable);
    strict_1.default.ok('status' in stranger.result && stranger.result.status === 'invalid', 'parity: an unlisted target was drafted');
    const lower = await aiDraft(selection({ prefix: 'rc' }), readable);
    strict_1.default.ok('status' in lower.result && lower.result.status === 'invalid');
    const extra = await aiDraft(selection({ account: 'B1000' }), readable);
    strict_1.default.ok('status' in extra.result && extra.result.status === 'invalid');
});
(0, node_test_1.default)('MONEY-TO-BANK-1: a payment type may go straight to the bank; nothing else changes, and the drafter saves the same', async () => {
    const patchesOf = (change) => change.patches;
    const plain = (0, index_js_2.draftCustomerReceipt)(base, intent.label, intent);
    const direct = (0, index_js_2.draftCustomerReceipt)(base, intent.label, {
        ...intent,
        goesTo: 'bank',
    });
    const role = (change) => patchesOf(change).find((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.deepEqual(role(plain).allowedRoleIds, [
        'northstar.ledger:role.undeposited_funds',
    ]);
    strict_1.default.deepEqual(role(direct).allowedRoleIds, [
        'northstar.ledger:role.cash',
    ]);
    const rest = (change) => patchesOf(change).filter((m) => m.kind !== 'declareOpenItemPosting');
    strict_1.default.deepEqual(rest(direct), rest(plain));
    // The drafter saves the form's own change.
    const { result } = await aiDraft(selection({ goesTo: 'bank' }), readable);
    strict_1.default.ok('status' in result && result.status === 'parsed');
    strict_1.default.ok(JSON.stringify(result).includes('northstar.ledger:role.cash'), 'the drafted receipt does not go to the bank');
    const refused = await aiDraft(selection({ goesTo: 'till' }), readable);
    strict_1.default.ok('status' in refused.result && refused.result.status === 'invalid');
});
(0, node_test_1.default)('MONEY-TO-BANK-1: approval rebuilds a payment type that goes straight to the bank, and compares the whole change', async () => {
    // The change as approval reads it: recorded, posting pins compiled.
    const reviewed = (change) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(base, [change], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return (0, index_js_2.pinCompiledPostings)(change, (0, index_js_1.normalizeApplicationPackage)(applied.authored));
    };
    const form = recorded((0, index_js_2.draftCustomerReceipt)(base, intent.label, { ...intent, goesTo: 'bank' }));
    const { result } = await aiDraft(selection({ goesTo: 'bank' }), readable);
    strict_1.default.ok('status' in result && result.status === 'parsed');
    for (const [who, change] of [
        ['the form', form],
        ['the drafter', (0, index_js_2.preparePatchForRecording)(result.patch)],
    ])
        strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, reviewed(change)), true, `a payment type straight to the bank, made by ${who}, cannot be approved`);
    // The saved change with other accounts in its posting is never approved.
    const cash = 'northstar.ledger:role.cash';
    const waits = 'northstar.ledger:role.undeposited_funds';
    const edited = (from, roles, usual) => {
        const copy = structuredClone(from);
        const posting = copy.patches.find((member) => member.kind === 'declareOpenItemPosting');
        posting.defaultRoleId = usual;
        posting.allowedRoleIds = roles;
        return copy;
    };
    const bank = reviewed(form);
    const waiting = reviewed(recorded((0, index_js_2.draftCustomerReceipt)(base, intent.label, intent)));
    // The helper itself changes nothing else.
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, edited(bank, [cash], cash)), true);
    const revenue = 'northstar.ledger:role.revenue';
    for (const [roles, usual] of [
        [[revenue], revenue],
        [[cash, waits], cash],
        [[waits, cash], cash],
        [[cash, waits], waits],
        [[cash], waits],
        [[waits], cash],
    ])
        for (const from of [bank, waiting])
            strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, edited(from, [...roles], usual)), false, `approval accepts ${roles.join(' and ')} with ${usual} first`);
});
(0, node_test_1.default)('MONEY-TO-BANK-1: a supplier payment posts to cash without the choice, is approved as before, and never takes it', () => {
    const pinned = (authored, change) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(authored, [change], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        const after = applied.authored;
        return {
            after,
            saved: (0, index_js_2.pinCompiledPostings)(change, (0, index_js_1.normalizeApplicationPackage)(after)),
        };
    };
    const { after: billed } = pinned(base, recorded((0, index_js_2.draftSupplierSettlement)(base, 'Expense bill', {
        target: party,
        prefix: 'EB',
        paymentLabel: 'Expense payment',
        paymentPrefix: 'EP',
        applicationLabel: 'Expense allocation',
    })));
    const choice = {
        target: ns + 'entity.custom_expense_bill',
        prefix: 'SP',
        applicationLabel: 'Second allocation',
    };
    const { saved } = pinned(billed, recorded((0, index_js_2.draftSettlement)(billed, 'Second payment', choice)));
    strict_1.default.ok(JSON.stringify(saved).includes('northstar.ledger:role.cash'));
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(billed, saved), true, 'a supplier payment can no longer be approved');
    strict_1.default.equal((0, index_js_2.draftSettlement)(billed, 'Second payment', { ...choice, goesTo: 'bank' }), null, 'money paid out was offered the received-money choice');
});
