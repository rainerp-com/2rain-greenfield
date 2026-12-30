"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWNER-REPAIR-1: the three boxes of the signed-in Builder's "New record with
 * lines": opening needs an approval, the cost of taken stock is recorded on
 * the record, people clock in and out on it. Each reuses an existing change
 * member; the reviewer's replay rebuilds the whole change from the boxes and
 * refuses anything else. A job is an example only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const ns = 'northstar.app:';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
/** With the company's own deliveries: stock is taken at cost here. */
const base = (0, line_stock_fixture_js_1.baseWithArrivals)();
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const choice = (over = {}) => ({
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { target: ns + 'entity.party', label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
    ...over,
});
const ALL = {
    openApproval: true,
    recordCost: true,
    timeEntries: true,
};
const draft = (over, on = base, name = 'Jobs') => (0, index_js_1.draftLinkedDocument)(on, ns + 'entity.location', name, 'exactDecimal', choice(over));
const parsed = (change) => {
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const compiled = (chain) => (0, index_js_1.compileCustomizationCandidate)({
    acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
    base,
    chain: chain.map(parsed),
    parent: tip,
    sandbox: {
        kind: 'processIsolatedCompile',
        heapLimitBytes: 2 * 1024 * 1024 * 1024,
        wallClockLimitMilliseconds: 120_000,
    },
});
const PAID = {
    label: 'Customer bill',
    amountLabel: 'Charge',
    prefix: 'CB',
    receipt: {
        label: 'Customer receipt',
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    },
};
/** Not drafted at all, or drafted and refused when applied. */
const isRefused = (change) => {
    if (!change)
        return true;
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    return (result.status !== 'parsed' ||
        (0, index_js_1.applyCustomizationPatches)(base, [result.patch], undefined, true).status !==
            'applied');
};
const kindsOf = (change) => change?.patches.map((member) => member.kind);
/** What the drafting service stores: recorded, then pinned to the release. */
const stored = (change) => {
    const result = compiled([change]);
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result));
    return (0, index_js_1.pinCompiledPostings)((0, index_js_1.preparePatchForRecording)(parsed(change)), (0, index_js_2.parseNormalizedApplicationPackageJson)(result
        .normalizedDefinitionBytes));
};
const parentOf = () => (0, index_js_2.canonicalAuthoredProjection)((0, index_js_2.normalizeApplicationPackage)(base));
(0, node_test_1.default)('no box changes nothing; each box adds only its own members', () => {
    const plain = draft({});
    const added = (over) => {
        const left = [...kindsOf(plain)];
        return kindsOf(draft(over)).filter((kind) => {
            const at = left.indexOf(kind);
            if (at < 0)
                return true;
            left.splice(at, 1);
            return false;
        });
    };
    strict_1.default.deepEqual(added({ openApproval: true }), ['requireApproval']);
    strict_1.default.deepEqual(added({ recordCost: true }), ['declareJournalCostObject']);
    strict_1.default.deepEqual(added({ timeEntries: true }), [
        'addTimeEntries',
        'setTimeClockRules',
    ]);
    const take = (over) => draft(over).patches.find((m) => m.kind === 'declareLineStock');
    strict_1.default.deepEqual(take({}).take, { when: 'button' });
    // Nothing leaves stock before the approval: Take works only while Open.
    strict_1.default.deepEqual(take({ openApproval: true }).take, {
        when: 'button',
        inStates: [ns + 'state.custom_jobs_open'],
    });
    strict_1.default.equal(take({}).costObjectLink, undefined);
    strict_1.default.equal(take({ recordCost: true }).costObjectLink, 'record');
});
(0, node_test_1.default)('every box alone and all together compile and are rebuilt by the reviewer’s replay', () => {
    const parent = parentOf();
    for (const boxes of [
        { openApproval: true },
        { recordCost: true },
        { timeEntries: true },
        ALL,
        { ...ALL, stockLimitLabel: 'Batch size' },
        { ...ALL, invoice: undefined },
        { invoice: PAID },
        { ...ALL, invoice: PAID },
    ]) {
        const change = draft(boxes);
        strict_1.default.ok(change, JSON.stringify(boxes));
        const saved = stored(change);
        strict_1.default.ok((0, index_js_1.matchesLinkedDocument)(parent, saved), 'the replay did not rebuild ' + JSON.stringify(boxes));
    }
});
(0, node_test_1.default)('the replay refuses a stored change that says less or other than its boxes', () => {
    const parent = parentOf();
    const saved = stored(draft(ALL));
    const altered = (edit) => ({
        ...saved,
        patches: edit(structuredClone(saved.patches)),
    });
    const change = (kind, over) => altered((all) => all.map((m) => (m.kind === kind ? { ...m, ...over } : m)));
    strict_1.default.ok((0, index_js_1.matchesLinkedDocument)(parent, saved));
    for (const [what, tampered] of Object.entries({
        // The approval taken out while Take keeps its step, and the reverse.
        'no approval': altered((all) => all.filter((m) => m.kind !== 'requireApproval')),
        'take before the approval': change('declareLineStock', {
            take: { when: 'button' },
        }),
        'the asker may approve': change('requireApproval', {
            requesterMayDecide: true,
        }),
        'another action approved': change('requireApproval', { action: 'Close' }),
        'cost on no record': change('declareLineStock', {
            costObjectLink: undefined,
        }),
        'cost for another type': change('declareJournalCostObject', {
            entityId: ns + 'entity.location',
        }),
        'time rules left out': altered((all) => all.filter((m) => m.kind !== 'setTimeClockRules')),
    }))
        strict_1.default.equal((0, index_js_1.matchesLinkedDocument)(parent, JSON.parse(JSON.stringify(tampered))), false, what + ' was rebuilt as reviewed');
});
(0, node_test_1.default)('the payment comes with the invoice exactly as a later payment design adds it', () => {
    const plain = draft({ invoice: { ...PAID, receipt: undefined } });
    const together = draft({ invoice: PAID });
    strict_1.default.ok(plain && together);
    const withInvoice = (0, index_js_1.applyCustomizationPatches)(base, [(0, index_js_1.preparePatchForRecording)(parsed(plain))], undefined, true);
    strict_1.default.equal(withInvoice.status, 'applied');
    const later = (0, index_js_1.draftSettlement)(withInvoice.authored, PAID.receipt.label, {
        target: ns + 'entity.custom_customer_bill',
        applicationLabel: PAID.receipt.applicationLabel,
        prefix: PAID.receipt.prefix,
    });
    strict_1.default.deepEqual(together.patches, [...plain.patches, ...later.patches]);
    for (const receipt of [
        // The invoice's own prefix, its own name, one name for both records.
        { ...PAID.receipt, prefix: 'CB' },
        { ...PAID.receipt, label: 'Customer bill' },
        { ...PAID.receipt, applicationLabel: 'Customer receipt' },
        { ...PAID.receipt, label: '' },
        { ...PAID.receipt, extra: true },
    ])
        strict_1.default.ok(isRefused(draft({ invoice: { ...PAID, receipt } })), JSON.stringify(receipt) + ' was accepted');
});
(0, node_test_1.default)('the stock choices stay offered whichever box is ticked first', () => {
    const plain = { stock: undefined, invoice: undefined };
    for (const boxes of [plain, { ...plain, timeEntries: true }]) {
        const change = parsed(draft(boxes));
        const applied = (0, index_js_1.applyCustomizationPatches)(base, [change], undefined, true);
        strict_1.default.equal(applied.status, 'applied');
        strict_1.default.ok((0, index_js_1.linkedDocumentStock)(applied.authored, change), 'no stock action is offered for ' + JSON.stringify(boxes));
    }
});
(0, node_test_1.default)('a box that does not fit is refused, never dropped', () => {
    // Nothing opens, so nothing can wait for an approval to open.
    strict_1.default.equal(draft({ openApproval: true, stock: true, invoice: undefined }), null);
    strict_1.default.equal(draft({ recordCost: true, stock: 'demandAndTake' }), null, 'a take without cost has no cost to record');
    for (const box of ['openApproval', 'recordCost', 'timeEntries'])
        strict_1.default.equal(draft({ [box]: false }), null, box + ': false');
    // A plan without a take can still need an approval, and any record time.
    strict_1.default.ok(kindsOf(draft({ openApproval: true, stock: 'demand', invoice: undefined })));
    strict_1.default.ok(kindsOf(draft({ timeEntries: true, stock: undefined, invoice: undefined }))?.includes('addTimeEntries'));
});
(0, node_test_1.default)('a second record type clocks time under the same rules and collects its own costs', () => {
    const first = (0, index_js_1.applyCustomizationPatches)(base, [parsed(draft(ALL))], undefined, true);
    strict_1.default.equal(first.status, 'applied');
    const next = first.authored;
    strict_1.default.ok((0, index_js_1.recordCostJournal)(base));
    strict_1.default.equal((0, index_js_1.recordCostJournal)(next), undefined);
    const invoice = { label: 'Visit bill', amountLabel: 'Charge', prefix: 'VB' };
    const costed = draft({ recordCost: true, invoice }, next, 'Visits');
    strict_1.default.deepEqual(costed.patches.find((m) => m.kind === 'declareJournalCostObject'), {
        kind: 'declareJournalCostObject',
        entityId: ns + 'entity.custom_visits',
    }, 'the second type took the journal of the first');
    strict_1.default.equal(costed.patches.find((m) => m.kind === 'declareLineStock').costObjectLink, 'record');
    strict_1.default.equal(compiled([draft(ALL), costed]).status, 'compiled');
    const second = draft({ openApproval: true, timeEntries: true, invoice }, next, 'Visits');
    strict_1.default.deepEqual(kindsOf(second)?.filter((kind) => /Time/u.test(String(kind))), ['addTimeEntries'], 'the second type set the company’s time rules again');
    strict_1.default.equal(compiled([draft(ALL), second]).status, 'compiled');
});
(0, node_test_1.default)('the role screen names the record of a permission two records share', () => {
    const applied = compiled([draft(ALL)]);
    strict_1.default.equal(applied.status, 'compiled');
    const definition = (0, index_js_2.parseNormalizedApplicationPackageJson)(applied
        .normalizedDefinitionBytes);
    const held = new Set(definition.permissions.map((permission) => permission.permissionId));
    const choices = (0, index_js_1.staffRoleChoices)(definition, held);
    const words = new Map(choices.map((c) => [c.permissionId, c.label]));
    const own = [...words].filter(([id]) => id.includes('.custom_'));
    strict_1.default.equal(new Set(own.map(([, label]) => label)).size, own.length, 'two permissions of owner-built records read the same: ' +
        JSON.stringify(own.map(([, label]) => label)));
    strict_1.default.equal(words.get(ns + 'permission.custom_jobs_clock'), 'Clock in on Jobs');
    // The terms a reviewer reads use the same words as the boxes.
    const id = own[0][0];
    const role = (0, index_js_1.composeStaffRole)(definition, held, {
        label: 'Bench hand',
        permissionIds: [id],
    });
    strict_1.default.equal(role.status, 'proposed');
    strict_1.default.deepEqual(role.terms.permissions, [{ permissionId: id, label: words.get(id) }]);
});
