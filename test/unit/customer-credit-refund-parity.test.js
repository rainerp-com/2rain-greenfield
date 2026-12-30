"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-REFUND-PARITY-1 / BUILDER-REFUND-CHOICE-1: one cash-refund intent
 * through the Customize staff preview and through the AI drafter's real
 * entry point (draftPatchFromRequest, scripted model: no key, no spend),
 * against the same release and the same author's readable list.
 *
 * The drafter offers the customer credit refund as a typed changeSet
 * selection only when the trusted caller passes `refundReadable` and a
 * credit is eligible for that author. The scripted model answers with a
 * listed credit, two labels and a prefix; the drafter rebuilds the members
 * with customerCreditRefundPreview, so the staff change appears here only
 * as the expected result, never as model output.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const bill = ns + 'entity.custom_customer_bill';
const receipt = ns + 'entity.custom_customer_receipt';
const deposit = ns + 'entity.custom_customer_deposit';
function recorded(input) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`patch did not parse: ${JSON.stringify(parsed)}`);
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
}
function applied(base, patch) {
    return (0, index_js_2.applyCustomizationPatches)(base, [patch], undefined, true);
}
function apply(base, input) {
    const result = applied(base, recorded(input));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
}
// A posted customer bill and two posted credit sources of the same customer
// type, each published from the existing receipt blocks under its own name.
const base = (() => {
    const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    let next = apply(authored, (0, index_js_2.draftLinkedDocument)(authored, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: ns + 'entity.item' },
        headerReference: { label: 'Buyer', target: party },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    }));
    for (const [label, prefix, application] of [
        ['Customer receipt', 'RC', 'Payment allocation'],
        ['Customer deposit', 'DP', 'Deposit allocation'],
    ])
        next = apply(next, (0, index_js_2.draftCustomerReceipt)(next, label, {
            target: bill,
            prefix,
            applicationLabel: application,
        }));
    return next;
})();
const readable = (0, index_js_2.staffLineReferenceTargets)(base);
const withoutReceipt = readable.filter((t) => t.target !== receipt);
// The release context both paths read: the same definition.
const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(base));
const intent = (credit) => ({
    label: 'Customer refund',
    credit,
    applicationLabel: 'Refund allocation',
    prefix: 'RF',
});
const selection = (credit, extra = {}) => ({
    kind: 'changeSet',
    selection: { kind: 'customerCreditRefund', ...intent(credit), ...extra },
});
/**
 * The AI entry point, scripted to choose the open-item kinds the prompt
 * names for a refund and then send `draft`. Records each request.
 */
async function aiDraft(draft, refundReadable, given = targets) {
    const seen = [];
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: draft },
    ];
    const model = {
        modelId: 'refund-choice',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Refund a customer their available credit in cash', given, {
        definition: (0, index_js_1.normalizeApplicationPackage)(base),
        maximumRepairs: 0,
        ...(refundReadable && { refundReadable }),
    });
    return { result, seen };
}
function parsedPatch(result) {
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    return result.patch;
}
function issues(result) {
    strict_1.default.ok('status' in result && result.status === 'invalid', 'parity: the drafter accepted ' + JSON.stringify(result).slice(0, 200));
    return result.issues.join(' ');
}
const offeredCredits = (request) => {
    const selection = request.tools[0].inputSchema.properties.selection;
    return selection?.properties.credit.enum.toSorted();
};
function staffChange(credit) {
    const preview = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, intent(credit));
    strict_1.default.ok(preview.status === 'preview', 'no staff preview of ' + credit);
    return preview.change;
}
// The reviewed form: recorded, then posting pins compiled from the result.
function reviewed(patch) {
    const result = applied(base, patch);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return (0, index_js_2.pinCompiledPostings)(patch, (0, index_js_1.normalizeApplicationPackage)(result.authored));
}
(0, node_test_1.default)('the drafter offers the refund selection over exactly the credits the author may refund', async () => {
    const { seen } = await aiDraft(selection(receipt), readable);
    const [choose, draft] = seen;
    strict_1.default.match(choose.system, /guided change set/u);
    const schema = draft.tools[0].inputSchema;
    const offered = schema.properties.selection;
    strict_1.default.deepEqual(Object.keys(offered.properties).toSorted(), ['applicationLabel', 'credit', 'kind', 'label', 'prefix'], 'parity: the refund selection takes other terms');
    strict_1.default.deepEqual(offered.required.toSorted(), [
        'applicationLabel',
        'credit',
        'kind',
        'label',
        'prefix',
    ]);
    strict_1.default.deepEqual(offeredCredits(draft), [deposit, receipt]);
    strict_1.default.match(draft.tools[0].description, /- changeSet selection customerCreditRefund: /u);
    for (const credit of [receipt, deposit])
        strict_1.default.ok(draft.system.includes(JSON.stringify(credit)), credit);
    // Raw members stay offered beside it.
    strict_1.default.ok('patches' in schema.properties);
    // An author who cannot read the receipt is offered only the deposit.
    const narrowed = (await aiDraft(selection(deposit), withoutReceipt)).seen;
    strict_1.default.deepEqual(offeredCredits(narrowed[1]), [deposit], 'parity: an author who cannot read the receipt was offered it');
    // Without the provider's readable list nothing is offered, even when the
    // caller's targets already carry a refund choice.
    const planted = {
        ...targets,
        customerCreditRefunds: (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable).choices,
    };
    const absent = (await aiDraft(selection(receipt), undefined, planted)).seen;
    strict_1.default.equal(offeredCredits(absent[1]), undefined, 'parity: caller-planted refund choices were offered');
    strict_1.default.doesNotMatch(absent[1].tools[0].description, /changeSet selection/u);
    strict_1.default.doesNotMatch(absent[0].system, /guided change set/u);
    strict_1.default.match(issues((await aiDraft(selection(receipt), undefined, planted)).result), /no customer credit can be refunded here/u);
});
(0, node_test_1.default)('a refund selection of each credit source drafts exactly the staff change', async () => {
    const pinned = new Map();
    for (const credit of [receipt, deposit]) {
        const { result } = await aiDraft(selection(credit), readable);
        const ai = (0, index_js_2.preparePatchForRecording)(parsedPatch(result));
        strict_1.default.deepEqual(ai, recorded(staffChange(credit)), 'parity: the drafter rebuilt another change for ' + credit);
        const pins = reviewed(ai);
        strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, pins), 'staff review refuses the drafted refund of ' + credit);
        pinned.set(credit, pins);
    }
    // Two distinct source mappings: only the credit drawn on differs.
    strict_1.default.notDeepEqual(pinned.get(receipt), pinned.get(deposit));
    strict_1.default.deepEqual(JSON.parse(JSON.stringify(pinned.get(receipt)).replaceAll(receipt, deposit)), pinned.get(deposit));
});
(0, node_test_1.default)('the drafter refuses a refund selection outside the choices or with altered terms', async () => {
    const refused = async (draft, shown = readable) => issues((await aiDraft(draft, shown)).result);
    // Unavailable sources: a bill, an unknown type, an unreadable credit, and
    // any credit when the provider passed no readable list.
    strict_1.default.match(await refused(selection(bill)), /not one you can refund/u);
    strict_1.default.match(await refused(selection(ns + 'entity.custom_unlisted_credit')), /not one you can refund/u);
    strict_1.default.match(await refused(selection(receipt), withoutReceipt), /not one you can refund/u, 'parity: the drafter refunded a credit the author cannot read');
    strict_1.default.match(issues((await aiDraft(selection(receipt))).result), /no customer credit can be refunded here/u);
    // Altered terms.
    strict_1.default.match(await refused(selection(receipt, { refund: ns + 'entity.custom_x' })), /Choose the credit, the two names and the number prefix/u);
    strict_1.default.match(await refused(selection(receipt, { prefix: 'rf' })), /number prefix/u);
    strict_1.default.match(await refused(selection(receipt, { label: 'Customer receipt' })), /new refund type/u);
    strict_1.default.match(await refused({
        ...selection(receipt),
        patches: [{ kind: 'declareOpenItem' }],
    }), /only kind and selection/u);
    strict_1.default.match(await refused({ kind: 'changeSet', selection: { kind: 'voidPayment' } }), /selection\.kind/u);
});
(0, node_test_1.default)('a raw change set drafts as before beside the refund selection', async () => {
    const raw = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Equipment',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addRecordType',
                label: 'Depot',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
        ],
    };
    const draft = async (refundReadable) => {
        const seen = [];
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['addRecordType'] },
            },
            { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: raw },
        ];
        const model = {
            modelId: 'raw-change-set',
            next(request) {
                seen.push(request);
                const answer = answers[seen.length - 1];
                return Promise.resolve({
                    text: '',
                    toolCalls: answer
                        ? [{ id: `r${String(seen.length)}`, ...answer }]
                        : [],
                });
            },
        };
        return (0, index_js_2.draftPatchFromRequest)(model, 'Add equipment and depots', targets, {
            definition: base,
            maximumRepairs: 0,
            ...(refundReadable && { refundReadable }),
        });
    };
    const plain = await draft();
    strict_1.default.ok('status' in plain && plain.status === 'parsed');
    strict_1.default.deepEqual(await draft(readable), plain);
});
/**
 * BUILDER-SUPPLIER-SELECTION-1: the supplier bill, payment and application,
 * through the manual builder (draftSupplierSettlement) and the drafter's
 * typed selection, over the same release and the same readable list.
 */
const location = ns + 'entity.location';
const supplierIntent = (target) => ({
    target,
    label: 'Supplier bill',
    prefix: 'SB',
    paymentLabel: 'Supplier payment',
    paymentPrefix: 'SP',
    applicationLabel: 'Bill allocation',
});
const supplier = (target, extra = {}) => ({
    kind: 'changeSet',
    selection: {
        kind: 'supplierSettlement',
        ...supplierIntent(target),
        ...extra,
    },
});
async function supplierDraft(draft, options = {}) {
    const seen = [];
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: draft },
    ];
    const model = {
        modelId: 'supplier-choice',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `s${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Set up supplier bills and payments', options.given ?? targets, {
        definition: (0, index_js_1.normalizeApplicationPackage)(options.authored ?? base),
        maximumRepairs: 0,
        ...(options.supplierReadable && {
            supplierReadable: options.supplierReadable,
        }),
        ...(options.refundReadable && { refundReadable: options.refundReadable }),
    });
    return { result, seen };
}
/** Each offered selection kind with its listed IDs and keys. */
function offeredSelections(request) {
    const selection = request.tools[0].inputSchema.properties.selection;
    if (!selection)
        return {};
    const variants = (selection.oneOf ?? selection.anyOf ?? [selection]);
    return Object.fromEntries(variants.map((v) => {
        const kind = String(v.properties.kind.const);
        const listed = (v.properties.target ?? v.properties.credit)
            .enum;
        return [
            kind,
            {
                ids: listed.toSorted(),
                keys: Object.keys(v.properties).toSorted(),
                required: v.required.toSorted(),
            },
        ];
    }));
}
const manualSupplier = (target) => {
    const change = (0, index_js_2.draftSupplierSettlement)(base, 'Supplier bill', supplierIntent(target));
    strict_1.default.ok(change, 'no manual supplier settlement for ' + target);
    return recorded(change);
};
const supplierKeys = [
    'applicationLabel',
    'kind',
    'label',
    'paymentLabel',
    'paymentPrefix',
    'prefix',
    'target',
];
(0, node_test_1.default)('the drafter offers the supplier selection over the readable active supplier types only', async () => {
    const stale = {
        target: ns + 'entity.custom_retired_supplier',
        label: 'Retired',
    };
    const { seen } = await supplierDraft(supplier(party), {
        supplierReadable: [
            ...withoutReceipt.filter((t) => t.target !== location),
            stale,
        ],
    });
    const offered = offeredSelections(seen[1]);
    strict_1.default.deepEqual(Object.keys(offered), ['supplierSettlement']);
    strict_1.default.deepEqual(offered.supplierSettlement.keys, supplierKeys);
    strict_1.default.deepEqual(offered.supplierSettlement.required, supplierKeys);
    const ids = offered.supplierSettlement.ids;
    strict_1.default.ok(ids.includes(party) && !ids.includes(location), 'parity: supplier choices ignored readability');
    strict_1.default.ok(!ids.includes(stale.target), 'parity: a stale type was offered');
    strict_1.default.ok(!ids.includes(receipt), 'parity: an unreadable type was offered');
    const active = new Set((0, index_js_2.staffLineReferenceTargets)(base).map((t) => t.target));
    strict_1.default.ok(ids.every((id) => active.has(id)));
    strict_1.default.match(seen[0].system, /Supplier bills, payments and their application/u);
    strict_1.default.ok(seen[1].system.includes(JSON.stringify({ target: party, label: 'Party' })));
    // Names come from the definition, never the provider's list.
    const renamed = (await supplierDraft(supplier(party), {
        supplierReadable: [{ target: party, label: 'Evil\u202e name' }],
    })).seen;
    strict_1.default.ok(renamed[1].system.includes(JSON.stringify({ target: party, label: 'Party' })));
    strict_1.default.ok(!renamed[1].system.includes('Evil'));
    // Without the provider's list nothing is offered, even if planted.
    const planted = {
        ...targets,
        supplierSettlements: [{ target: party, label: 'Party' }],
    };
    const absent = await supplierDraft(supplier(party), { given: planted });
    strict_1.default.deepEqual(offeredSelections(absent.seen[1]), {});
    strict_1.default.doesNotMatch(absent.seen[1].tools[0].description, /supplierSettlement/u);
    strict_1.default.match(issues(absent.result), /no supplier settlement can be set up here/u);
});
(0, node_test_1.default)('a supplier selection drafts exactly the manual change, for party and another supplier type', async () => {
    const drafted = new Map();
    for (const target of [party, location]) {
        const { result } = await supplierDraft(supplier(target), {
            supplierReadable: readable,
        });
        const ai = (0, index_js_2.preparePatchForRecording)(parsedPatch(result));
        strict_1.default.deepEqual(ai, manualSupplier(target), 'parity: another change for ' + target);
        strict_1.default.ok(applied(base, ai).status === 'applied', 'the drafted change does not apply');
        drafted.set(target, ai);
    }
    strict_1.default.deepEqual(JSON.parse(JSON.stringify(drafted.get(party)).replaceAll(party, location)), drafted.get(location), 'parity: only the supplier type should differ');
});
(0, node_test_1.default)('the drafter neither offers nor accepts supplier names that collide after control removal', async () => {
    const authored = structuredClone(base);
    const entity = authored.entities.find((e) => e.entityId === location);
    entity.label = 'Pa\u0001rty';
    const { result, seen } = await supplierDraft(supplier(party), {
        supplierReadable: readable,
        authored,
    });
    const ids = offeredSelections(seen[1]).supplierSettlement?.ids ?? [];
    strict_1.default.ok(!ids.includes(party) && !ids.includes(location), 'parity: ambiguous labels were offered');
    strict_1.default.match(issues(result), /not a supplier type you can use/u);
});
(0, node_test_1.default)('the drafter refuses missing, stale, altered or mixed supplier selections', async () => {
    const refused = async (draft, supplierReadable = readable) => issues((await supplierDraft(draft, supplierReadable ? { supplierReadable } : {}))
        .result);
    strict_1.default.match(await refused(supplier(ns + 'entity.custom_retired_supplier')), /not a supplier type you can use/u);
    strict_1.default.match(await refused(supplier(location), withoutReceipt.filter((t) => t.target !== location)), /not a supplier type you can use/u);
    strict_1.default.match(issues((await supplierDraft(supplier(party))).result), /no supplier settlement can be set up here/u);
    strict_1.default.match(await refused(supplier(party, { paymentPrefix: 'SB' })), /two different number prefixes/u);
    strict_1.default.match(await refused(supplier(party, { prefix: 'sb' })), /number prefixes in capitals/u);
    strict_1.default.match(await refused(supplier(party, { label: ' '.repeat(80) + 'A' })), /exactly kind, target/u);
    strict_1.default.match(await refused(supplier(party, { stock: 'receive' })), /exactly kind, target/u);
    const { applicationLabel: _dropped, ...short } = supplier(party).selection;
    void _dropped;
    strict_1.default.match(await refused({ kind: 'changeSet', selection: short }), /exactly kind, target/u);
    strict_1.default.match(await refused({
        ...supplier(party),
        patches: [{ kind: 'declareOpenItem' }],
    }), /only kind and selection/u);
});
(0, node_test_1.default)('refund and supplier selections are offered together and each drafts its own change', async () => {
    const both = { supplierReadable: readable, refundReadable: readable };
    const { seen } = await supplierDraft(supplier(party), both);
    strict_1.default.deepEqual(Object.keys(offeredSelections(seen[1])).toSorted(), [
        'customerCreditRefund',
        'supplierSettlement',
    ]);
    const ai = (0, index_js_2.preparePatchForRecording)(parsedPatch((await supplierDraft(supplier(party), both)).result));
    strict_1.default.deepEqual(ai, manualSupplier(party));
    const refund = (0, index_js_2.preparePatchForRecording)(parsedPatch((await supplierDraft(selection(receipt), both)).result));
    strict_1.default.deepEqual(refund, recorded(staffChange(receipt)));
    // One selection carries one kind: a supplier term on a refund is refused.
    strict_1.default.match(issues((await supplierDraft(selection(receipt, { paymentPrefix: 'SP' }), both))
        .result), /Choose the credit, the two names and the number prefix/u);
});
