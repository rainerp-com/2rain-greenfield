"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const receipt = ns + 'entity.custom_customer_receipt';
const order = ns + 'entity.custom_dispatch_orders';
const hold = ns + 'entity.custom_held_money';
const RECEIVABLE = 'northstar.ledger:role.receivable';
function recorded(input) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 400));
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
}
const applied = (base, input) => (0, index_js_2.applyCustomizationPatches)(base, [recorded(input)], undefined, true);
function apply(base, input) {
    const result = applied(base, input);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
}
const shipped = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const invoicing = (0, index_js_2.draftLinkedDocument)(shipped, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    reference: { label: 'Goods', target: ns + 'entity.item' },
    headerReference: { label: 'Buyer', target: party },
    columns: [{ label: 'Gross', format: 'money' }],
    invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
});
const invoiced = apply(shipped, invoicing);
const receiving = (0, index_js_2.draftCustomerReceipt)(invoiced, 'Customer receipt', {
    target: ns + 'entity.custom_customer_bill',
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
});
const base = apply(invoiced, receiving);
const readable = (0, index_js_2.staffLineReferenceTargets)(base);
const intent = {
    label: 'Held money',
    credit: receipt,
    applicationLabel: 'Hold allocation',
    prefix: 'HM',
    heldFor: order,
};
const { label: _label, ...choice } = intent;
void _label;
(0, node_test_1.default)('held money posts Dr receivable / Cr the liability, for one required record, funded by its own issue', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Held money', choice);
    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    const next = apply(base, drafted.change);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.checkCustomerCreditRefund)(next, hold), {
        status: 'ready',
        refund: hold,
        credits: [receipt],
        customer: party,
        targetIssue: true,
        targetIssueCredit: receipt,
        heldFor: order,
    });
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(next));
    strict_1.default.ok(bound.status === 'bound');
    const issue = [...bound.binding.operations.values()].find((op) => op.bindingVersion === 'openItem.issueApply/v2' &&
        op.issue.item.entityId === hold);
    strict_1.default.ok(issue?.bindingVersion === 'openItem.issueApply/v2');
    const liability = 'northstar.ledger:role.other_current_liability';
    strict_1.default.deepEqual(issue.issue.item.posting?.counterRole, { defaultRoleId: liability, allowedRoleIds: [liability] }, 'held money was not booked as owed back');
    const link = next.relations.find((r) => r.sourceEntity.targetId === hold &&
        r.targetEntity.targetId === order);
    strict_1.default.equal(link?.required, true, 'a hold names no record');
    // It is no invoice: a new receipt is never offered against it.
    strict_1.default.ok(!(0, index_js_2.staffReceiptTargets)(next, (0, index_js_2.staffLineReferenceTargets)(next)).some((t) => t.target === hold), 'a hold was offered as an invoice');
});
(0, node_test_1.default)('the liability counter needs the funding step and admits nothing beside it', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Held money', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    const patches = drafted.change.patches;
    const changed = (edit) => ({
        kind: 'changeSet',
        patches: patches.map((member) => edit(structuredClone(member))),
    });
    // Without target issue money would show as held with nothing received.
    const unfunded = applied(base, changed((member) => {
        if (member.kind === 'declareOpenItemApplication')
            delete member.targetIssue;
        return member;
    }));
    strict_1.default.equal(unfunded.status, 'refused', 'an unfunded hold was admitted');
    for (const role of ['revenue', 'other_income'])
        strict_1.default.equal(applied(base, changed((member) => member.kind === 'declareOpenItemPosting'
            ? {
                ...member,
                allowedRoleIds: [
                    index_js_1.HELD_MONEY_ROLE,
                    'northstar.ledger:role.' + role,
                ],
            }
            : member)).status, 'refused', 'held money could count as ' + role);
});
(0, node_test_1.default)('a hold never draws on a credit the books did not record, whenever it is added', () => {
    // The same receipt type without its posting, beside the posted one.
    const receipts = (0, index_js_2.draftCustomerReceipt)(base, 'Unposted receipt', {
        target: ns + 'entity.custom_customer_bill',
        prefix: 'UR',
        applicationLabel: 'Unposted allocation',
    });
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Held money', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    const held = apply(apply(base, {
        kind: 'changeSet',
        patches: receipts.patches.filter((member) => member.kind !== 'declareOpenItemPosting'),
    }), drafted.change);
    const later = applied(held, {
        kind: 'changeSet',
        patches: (0, linked_document_draft_js_1.applicationDocument)(ns + 'entity.custom_other_allocation', 'Other allocation', ns + 'entity.custom_unposted_receipt', hold, 'Credit', 'Hold'),
    });
    strict_1.default.equal(later.status, 'refused', 'a hold accepted an unposted credit');
    strict_1.default.match(JSON.stringify(later), /customer credit that has posted/u);
});
(0, node_test_1.default)('the preview offers company records a person creates, and refuses every other target', () => {
    const offered = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable);
    strict_1.default.deepEqual(offered.heldTargets, [
        { target: order, label: 'Dispatch orders' },
    ]);
    const preview = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, intent);
    strict_1.default.ok(preview.status === 'preview', JSON.stringify(preview));
    strict_1.default.deepEqual(preview.refund.issue, {
        debitRoleId: RECEIVABLE,
        creditRoleId: index_js_1.HELD_MONEY_ROLE,
    });
    strict_1.default.equal(preview.refund.heldForLabel, 'Dispatch orders');
    for (const heldFor of [party, receipt, hold, '', undefined, 7])
        strict_1.default.equal((0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, { ...intent, heldFor })
            .status, 'invalid', 'held for ' + String(heldFor));
    // A record type this author cannot read is not offered or accepted.
    const hidden = readable.filter((t) => t.target !== order);
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.heldRecordTargets)(base, hidden), []);
    strict_1.default.equal((0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, hidden, intent).status, 'invalid');
});
(0, node_test_1.default)('staff review replays a saved hold exactly and tells it from a refund', () => {
    const pinned = (request) => {
        const preview = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, request);
        strict_1.default.ok(preview.status === 'preview', JSON.stringify(preview));
        const patch = recorded(preview.change);
        const saved = (0, index_js_2.pinCompiledPostings)(patch, (0, index_js_1.normalizeApplicationPackage)(apply(base, preview.change)));
        strict_1.default.ok(saved);
        return saved;
    };
    const saved = pinned(intent);
    strict_1.default.ok((0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, saved));
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, saved), {
        ...intent,
        targetIssue: true,
    });
    const { heldFor: _held, ...refund } = intent;
    void _held;
    strict_1.default.deepEqual((0, customer_credit_refund_js_1.savedCustomerCreditRefund)(base, pinned(refund)), {
        ...refund,
        targetIssue: true,
    });
    // The record dropped, or made optional, is not the reviewed change.
    const tampered = structuredClone(saved);
    tampered.patches[3].required = false;
    strict_1.default.ok(!(0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, tampered));
    tampered.patches.splice(3, 1);
    strict_1.default.ok(!(0, customer_credit_refund_js_1.matchesCustomerCreditRefund)(base, tampered));
});
(0, node_test_1.default)('the AI drafter drafts the same hold from the same lists, and nothing outside them', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(base);
    const draft = async (selection, lists = readable) => {
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: { kind: 'customerCreditHold', ...selection },
                },
            },
        ];
        const seen = [];
        const model = {
            modelId: 'hold-choice',
            next(request) {
                seen.push(request.system + request.tools[0].description);
                const answer = answers[seen.length - 1];
                return Promise.resolve({
                    text: '',
                    toolCalls: [{ id: 'c' + String(seen.length), ...answer }],
                });
            },
        };
        const result = await (0, index_js_2.draftPatchFromRequest)(model, 'Hold a customer deposit for a dispatch order', (0, index_js_2.customizationTargets)(definition), {
            definition,
            maximumRepairs: 0,
            refundReadable: readable.filter((t) => [receipt, party].includes(t.target)),
            receiptReadable: lists,
        });
        return { result, seen };
    };
    const { result, seen } = await draft(intent);
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    const manual = (0, customer_credit_refund_js_1.customerCreditRefundPreview)(base, readable, intent);
    strict_1.default.ok(manual.status === 'preview');
    strict_1.default.deepEqual(result.patch, recorded(manual.change));
    strict_1.default.match(seen[1], /changeSet selection customerCreditHold: /u);
    for (const bad of [
        { ...intent, heldFor: party },
        { ...intent, credit: order },
        { ...intent, extra: 'x' },
    ]) {
        const refused = (await draft(bad)).result;
        strict_1.default.ok('status' in refused && refused.status === 'invalid');
    }
    // Without a readable record type the hold is not offered at all.
    const none = await draft(intent, readable.filter((t) => t.target !== order));
    strict_1.default.doesNotMatch(none.seen[1], /changeSet selection customerCreditHold/u);
    strict_1.default.ok('status' in none.result && none.result.status === 'invalid');
});
(0, node_test_1.default)('the record shows issued holds only, and nothing when a figure is missing', () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Held money', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(apply(base, drafted.change)));
    strict_1.default.ok(bound.status === 'bound');
    const issue = [...bound.binding.operations.values()].find((op) => op.bindingVersion === 'openItem.issueApply/v2');
    strict_1.default.ok(issue?.bindingVersion === 'openItem.issueApply/v2');
    const { item } = issue.issue;
    const row = (state, balance, total = '300.05') => ({
        entityId: hold,
        archived: false,
        values: {
            [item.stateFieldId]: state,
            [item.totalFieldId]: total,
            [item.balanceFieldId]: balance,
            [item.numberFieldId]: 'HM-1',
            [item.currencyFieldId]: 'CAD',
        },
    });
    const { draft, open, settled } = item.states;
    strict_1.default.deepEqual((0, surface_runtime_js_1.heldMoneyRows)(item, [
        row(draft, null),
        row(settled, '0'),
        row(open, '300.05'),
        row(item.states.void, '0'),
    ])?.map(({ units, held, funded }) => [units, held, funded]), [
        [30005n, true, true],
        // Released, not voided: its own line, not money still held.
        [30005n, false, false],
        [30005n, false, true],
    ], 'a released hold still counts, or a draft does');
    // Released in part: each part is counted once, as what it is.
    strict_1.default.deepEqual((0, surface_runtime_js_1.heldMoneyRows)(item, [row(item.states.partiallySettled, '100.05')])?.map(({ units, held, funded }) => [units, held, funded]), [
        [20000n, true, true],
        [10005n, false, false],
    ]);
    // OWNER-DEPOSIT-1: the same rows warn on a move's confirmation page.
    strict_1.default.match((0, surface_runtime_js_1.heldMoneyWarning)((0, surface_runtime_js_1.heldMoneyRows)(item, [row(settled, '0')])) ?? '', /^Still booked as held for this record and owed back: CAD 300\.05\./u, 'a record closes without a word about the money it holds');
    strict_1.default.match((0, surface_runtime_js_1.heldMoneyWarning)(null) ?? '', /could not be shown/u, 'unreadable holds are passed over in silence');
    strict_1.default.match((0, surface_runtime_js_1.heldMoneyWarning)((0, surface_runtime_js_1.heldMoneyRows)(item, [row(open, '300.05')])) ?? '', /^Still booked as held for this record and owed back: CAD 300\.05\. .* first void the hold/u, 'released money still booked as held is passed over in silence');
    strict_1.default.equal((0, surface_runtime_js_1.heldMoneyWarning)((0, surface_runtime_js_1.heldMoneyRows)(item, [row(item.states.void, '0')])), undefined);
    strict_1.default.equal((0, surface_runtime_js_1.heldMoneyRows)(item, [row(settled, null)]), null);
    strict_1.default.equal((0, surface_runtime_js_1.heldMoneyRows)(item, [row('other', '0')]), null);
});
/** A view over the release the owner's changes compile to (no database). */
async function releasedView(chain) {
    const path = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const result = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(path, 'northstar.app:package.application'),
        base: shipped,
        chain,
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 600));
    const { bundle } = (0, index_js_2.parseSerializedRelease)(result.steps.at(-1).release).compiled;
    const parsed = (hash) => JSON.parse(Buffer.from(bundle.artifacts.find((a) => a.contentHash === hash).canonicalBytes).toString('utf8'));
    const projection = (familyId) => {
        const reference = bundle.releaseManifest.projections.find((p) => p.familyId === familyId);
        const chunk = parsed(reference.artifactRoot).chunks[0].contentHash;
        return { ...reference, payload: parsed(chunk) };
    };
    const identity = Object.freeze({
        environmentId: 'c2000000-0000-4000-8000-000000000002',
        principalId: 'c3000000-0000-4000-8000-000000000003',
        tenantId: 'c1000000-0000-4000-8000-000000000001',
    });
    const definition = {
        environmentId: identity.environmentId,
        pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
        projections: Object.fromEntries(['agent', 'catalog', 'operation', 'query', 'surface'].map((key) => [key, projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES[key])])),
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'c8000000-0000-4000-8000-000000000008',
        },
        tenantId: identity.tenantId,
    };
    let issued;
    await new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), { load: async () => definition }, {
        authorize: async () => ({
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'v',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'v' }),
    }).run({}, (view) => {
        issued = view;
    });
    return issued;
}
(0, node_test_1.default)('a second link on the hold type never counts the same hold again', async () => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(base, 'Held money', choice);
    strict_1.default.ok(drafted.status === 'drafted');
    const related = {
        kind: 'addLink',
        entity: hold,
        label: 'Related order',
        target: order,
        required: false,
    };
    const linked = apply(apply(base, drafted.change), related);
    const links = linked.relations.filter((r) => r.sourceEntity.targetId === hold &&
        r.targetEntity.targetId === order);
    strict_1.default.equal(links.length, 2);
    const view = await releasedView([invoicing, receiving, drafted.change, related].map(recorded));
    const page = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === ns + 'surface.custom_dispatch_orders_detail');
    strict_1.default.ok(page);
    strict_1.default.deepEqual((0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, page).heldMoney?.map(({ item, relationId }) => [item.entityId, relationId]), [[hold, ns + 'relation.custom_held_money_held_for']], 'one hold is counted once per link');
});
