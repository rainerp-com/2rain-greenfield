"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X5-DOCGEN slice 2 (Bill) through Customize, without PostgreSQL
 * (`docs/design-notes/X5-DOCGEN.md` §2.1, §2.3, §6, §7; acceptance D3, D7,
 * D11, D16 key and digest, N4): what the member writes (a dedicated grant
 * copied from the invoice's create grant, a person-confirmed action reading
 * back the source, the invoice's name and line number relaxed by the same
 * function Billing uses), each refusal in its plain sentence, the preview,
 * and apply-accepted implies compiled. Work orders and invoices are a test
 * case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const docgen_bill_js_1 = require("../../packages/postgres-provider/src/docgen-bill.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const b = docgen_fixture_js_1.DOCGEN_BILL;
const f = b.field;
const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
function apply(member, on) {
    return customization.applyCustomizationPatches(on, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member)),
    ]);
}
let types = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
for (const member of [
    {
        kind: 'changeSet',
        patches: [...(0, docgen_fixture_js_1.docgenBillTypes)().patches, ...(0, docgen_fixture_js_1.docgenBillPosting)()],
    },
]) {
    const outcome = apply(member, types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    types = outcome.authored;
}
const refusal = (member, on = types) => {
    const outcome = apply(member, on);
    return outcome.status === 'refused'
        ? `${outcome.code}: ${outcome.message}`
        : outcome.status;
};
const rows = (authored, key) => authored[key];
const bill = (target, rest = {}) => (0, docgen_fixture_js_1.billWorkOrder)({
    target: { ...(0, docgen_fixture_js_1.billWorkOrder)().target, ...target },
    ...rest,
});
const lines = (patch) => bill({
    lines: {
        ...(0, docgen_fixture_js_1.billWorkOrder)().target.lines,
        ...patch,
    },
});
(0, node_test_1.default)('D3, D7: Bill writes a dedicated grant copied from the invoice create grant, and a person-confirmed action reading back the work order', () => {
    const outcome = apply((0, docgen_fixture_js_1.billWorkOrder)(), types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const authored = outcome.authored;
    const grant = rows(authored, 'permissions').find((p) => p.permissionId === b.permission);
    const create = rows(authored, 'permissions').find((p) => p.permissionId === 'northstar.app:permission.custom_invoice_create');
    strict_1.default.ok(grant && create);
    strict_1.default.deepEqual({ ...grant, permissionId: create.permissionId }, create, "the generation grant is a copy of the invoice's create grant (D3)");
    const action = rows(authored, 'operations').find((o) => o.operationId === b.operation);
    strict_1.default.equal(action.permission.targetId, b.permission);
    strict_1.default.equal(action.readBack.targetId, 'northstar.app:query.custom_work_order_get', "the gateway checks the work order's read grant through the read-back (D3)");
    strict_1.default.equal(action.effect.capability.targetId, document_generation_js_1.DOCGEN_CAPABILITY);
    strict_1.default.equal(action.confirmation, 'humanRequired', 'bill is humanRequired: the assistant’s press waits for a person (D7)');
    // W4, door D2: the invoice's name and line number, relaxed as Billing does.
    const presence = (fieldId) => rows(authored, 'fields').find((x) => x.fieldId === fieldId)?.presence;
    strict_1.default.equal(presence(f('invoice_name')), 'optional');
    strict_1.default.equal(presence(f('invoice_lines_line_number')), 'optional');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
});
(0, node_test_1.default)('D11: every accepted bill compiles, at the bill reader rung', () => {
    for (const member of [
        (0, docgen_fixture_js_1.billWorkOrder)(),
        bill({ earned: { kind: 'pressDay' }, fence: undefined }),
        bill({ holdStates: undefined }),
        bill({}, { gate: undefined }),
        lines({ copy: undefined }),
    ]) {
        const outcome = apply(member, types);
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    }
    strict_1.default.ok(document_generation_js_1.DOCGEN_BILL_SURFACE_READER > 101);
});
(0, node_test_1.default)('D11: each bill refusal in its plain sentence', () => {
    const cases = [
        [
            'a document that is not an invoice',
            bill({ document: b.client }),
            `${code}: Choose an invoice type: a receivable with lines.`,
        ],
        [
            'a customer link to another type',
            bill({ counterparty: b.orderLinesParent }),
            `${code}: Choose a link of Work order to the Invoice's customer.`,
        ],
        [
            'an amount that is not a stored amount',
            lines({ amount: f('work_order_lines_part') }),
            `${code}: Choose an amount of Lines to bill: a stored amount in a currency.`,
        ],
        [
            'a role field that is not a choice',
            lines({
                role: {
                    fieldId: f('work_order_lines_part'),
                    map: [{ value: 'Parts', roleId: 'northstar.ledger:role.revenue' }],
                },
            }),
            `${code}: Choose a choice field of Lines for the posting role.`,
        ],
        [
            'a choice left unmapped',
            lines({
                role: {
                    fieldId: f('work_order_lines_kind'),
                    map: [{ value: 'Parts', roleId: 'northstar.ledger:role.revenue' }],
                },
            }),
            `${code}: Map Labour of Kind to a posting role.`,
        ],
        [
            'a role the invoice does not allow',
            lines({ role: { roleId: 'northstar.ledger:role.discounts_given' } }),
            `${code}: Choose a posting role Invoice allows.`,
        ],
        [
            'no role on an invoice whose lines choose their account',
            lines({ role: undefined }),
            `${code}: Invoice lines choose their account; choose a posting role for each billed line.`,
        ],
        [
            'an earned day that is not a date',
            bill({ earned: { kind: 'field', fieldId: f('work_order_po_number') } }),
            `${code}: Choose a date of Work order or its lines for the day a line is earned.`,
        ],
        [
            'a fenced field of the line',
            bill({ fence: [f('work_order_lines_part')] }),
            `${code}: Choose fields of Work order itself to hold a billed line.`,
        ],
        [
            'a hold state the work order does not have',
            bill({ holdStates: [b.state('invoice_open')] }),
            `${code}: Choose states of Work order a billed line stays on its invoice in.`,
        ],
        [
            'a copied cell that is the invoice line amount',
            lines({
                copy: [
                    {
                        from: f('work_order_lines_part'),
                        to: f('invoice_lines_amount'),
                    },
                ],
            }),
            `${code}: Amount is calculated on the invoice; it cannot be copied.`,
        ],
        [
            'a fixed currency other than the amount’s',
            bill({ currency: { code: 'USD' } }),
            `${code}: Amount keeps its currency in another field; bill it in that currency.`,
        ],
        [
            'gathering (slice 3)',
            bill({ gatherFrom: 'self' }),
            `${code}: Gathering onto one invoice is not available yet; a later version adds it.`,
        ],
    ];
    for (const [name, member, expected] of cases)
        strict_1.default.equal(refusal(member), expected, name);
    // SALES-TAX-T3A: no tax code is no refusal; Issue asks for it, by the line.
    strict_1.default.equal(apply(lines({ taxCode: undefined }), types).status, 'applied');
    // A2: one bill generation per (line table, invoice type).
    const once = apply((0, docgen_fixture_js_1.billWorkOrder)(), types);
    strict_1.default.ok(once.status === 'applied');
    strict_1.default.match(refusal((0, docgen_fixture_js_1.billWorkOrder)({ label: 'Bill again' }), once.authored), /^CUSTOMIZE_DUPLICATE_LABEL: /u);
});
(0, node_test_1.default)('§7: the preview names the roles, the tax, the earned day, the fence and the hold states', () => {
    const outcome = apply((0, docgen_fixture_js_1.billWorkOrder)(), types);
    strict_1.default.ok(outcome.status === 'applied');
    const preview = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(types),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    for (const words of [
        '“Bill work order” on “Work order” (when it is “Open” and “Done”)',
        'Parts → Revenue, Labour → Other income',
        'tax TEST-GST',
        'earned on its “Done on” date',
        '“PO number”',
        'or it leaves “Open”, “Done” and “Closed”',
        'A person confirms each press',
        'A “Lines” line on an issued invoice cannot be changed or archived.',
        'becomes a line on an “Invoice”',
        '“Client”, “Currency”, company and “PO number”',
    ])
        strict_1.default.ok(preview.includes(words), `${words} in: ${preview}`);
    // A header earned day and a header tax code are named among the fence.
    const dated = apply({
        kind: 'addField',
        entity: b.order,
        field: { label: 'Finished on', type: 'date' },
    }, types);
    strict_1.default.ok(dated.status === 'applied', JSON.stringify(dated));
    const taxed = apply(bill({
        earned: { kind: 'field', fieldId: f('work_order_finished_on') },
        lines: {
            ...(0, docgen_fixture_js_1.billWorkOrder)().target.lines,
            taxCode: { fieldId: f('work_order_tax_code') },
        },
    }), dated.authored);
    strict_1.default.ok(taxed.status === 'applied', JSON.stringify(taxed));
    const taxedPreview = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(dated.authored),
        to: (0, index_js_1.normalizeApplicationPackage)(taxed.authored),
        storage: [],
    }).text;
    strict_1.default.ok(taxedPreview.includes('company, “Finished on”, “Tax code” and “PO number”'), taxedPreview);
});
(0, node_test_1.default)('A13, N3, N4: the key names no button; the digest moves with tax or roles; a header earned day is fenced', () => {
    const declared = apply((0, docgen_fixture_js_1.billWorkOrder)(), types);
    strict_1.default.ok(declared.status === 'applied');
    const generation = declared.authored.documentGenerations.at(-1);
    const prefix = (0, docgen_bill_js_1.billKeyPrefix)(generation, generation.target, '00000000-0000-4000-8000-000000000001');
    strict_1.default.ok(!prefix.includes(generation.operationId) && !prefix.includes('generate'), 'a re-declared button keeps the key of every billed line (A13, door D1)');
    const taxed = (0, document_generation_js_1.billDeclarationDigest)(generation.target);
    strict_1.default.notEqual((0, document_generation_js_1.billDeclarationDigest)({
        ...generation.target,
        lines: { ...generation.target.lines, taxCode: { code: 'TEST-HST' } },
    }), taxed, 'another tax code is another declaration (N3)');
    strict_1.default.equal((0, document_generation_js_1.billDeclarationDigest)(generation.target), taxed);
    const headerDay = {
        ...generation.target,
        earned: { kind: 'field', fieldId: f('work_order_done_on') },
    };
    strict_1.default.ok((0, document_generation_js_1.billFenceKeys)(headerDay, true, false).includes(f('work_order_done_on')), 'a header earned day is always fenced (N4)');
    strict_1.default.ok(!(0, document_generation_js_1.billFenceKeys)(generation.target, false, false).includes(f('work_order_lines_done_on')));
    strict_1.default.ok((0, document_generation_js_1.billFenceKeys)(generation.target, false, false).length <= 12);
    // Fix round 1 (MONEY tax): a header tax code is fenced; a line one is not
    // (the line revision holds it).
    const headerTax = {
        ...generation.target,
        lines: {
            ...generation.target.lines,
            taxCode: { fieldId: f('work_order_tax_code') },
        },
    };
    strict_1.default.ok((0, document_generation_js_1.billFenceKeys)(headerTax, false, true).includes(f('work_order_tax_code')), 'a header tax code is fenced');
    strict_1.default.ok(!(0, document_generation_js_1.billFenceKeys)(headerTax, false, false).includes(f('work_order_tax_code')));
    strict_1.default.ok((0, document_generation_js_1.billFenceKeys)(headerTax, true, true).length <= 12);
});
(0, node_test_1.default)('fix round 1 (MONEY currency): a fixed-currency amount bills only in its own code', () => {
    const withFee = apply({
        kind: 'addField',
        entity: b.orderLines,
        field: {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
    }, types);
    strict_1.default.ok(withFee.status === 'applied', JSON.stringify(withFee));
    const on = withFee.authored;
    const fee = (currency) => bill({
        currency,
        lines: {
            ...(0, docgen_fixture_js_1.billWorkOrder)().target.lines,
            amount: f('work_order_lines_fee'),
        },
    });
    strict_1.default.equal(refusal(fee({ fieldId: f('work_order_currency') }), on), `${code}: Fee is in CAD; bill it in CAD.`, 'a stored currency field cannot relabel a fixed CAD amount');
    strict_1.default.equal(refusal(fee({ code: 'USD' }), on), `${code}: Fee is in CAD; bill it in CAD.`);
    strict_1.default.equal(refusal(fee({ code: 'CAD' }), on), 'applied');
});
(0, node_test_1.default)('fix round 1 (D7): a compiled package cannot declare a bill a person does not confirm', () => {
    const outcome = apply((0, docgen_fixture_js_1.billWorkOrder)(), types);
    strict_1.default.ok(outcome.status === 'applied');
    const authored = structuredClone(outcome.authored);
    const action = rows(authored, 'operations').find((o) => o.operationId === b.operation);
    action.confirmation = 'none';
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, outcome.permissionBindings);
    strict_1.default.notEqual(compiled.status, 'compiled', 'the shared binder refuses a bill with confirmation none (D7)');
    strict_1.default.match(JSON.stringify(compiled), /Bill work order bills money; a person must confirm each press\./u, 'the shared binder refuses a bill with confirmation none (D7)');
});
(0, node_test_1.default)('a new document and its posting in one change record the compiled target for replay', () => {
    const source = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const [posting] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const input = customization.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [...(0, docgen_fixture_js_1.docgenBillTypes)().patches, posting],
    });
    const provisional = customization.preparePatchForRecording(input, (0, index_js_1.normalizeApplicationPackage)(source));
    const applied = customization.applyCustomizationPatches(source, [
        provisional,
    ]);
    strict_1.default.equal(applied.status, 'applied');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.doesNotThrow(() => (0, index_js_1.canonicalize)(provisional), 'A provisional posting contains a non-JSON value');
    const pinned = customization.pinCompiledPostings(provisional, normalized);
    strict_1.default.ok(pinned);
    const recorded = customization.CustomizationPatchSchema.parse(JSON.parse((0, index_js_1.canonicalize)(pinned)));
    strict_1.default.equal(recorded.kind, 'changeSet');
    const rule = recorded.patches.find((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.ok(rule?.shape, 'The stored posting lost its target');
    strict_1.default.equal(rule.shape.lineEntityId, b.invoiceLines);
    strict_1.default.equal(rule.shape.direction, 'receivable');
    strict_1.default.equal(rule.shape.side, 'debit');
    strict_1.default.ok(rule.shape.lineRoleFieldId);
    strict_1.default.equal(customization.pinCompiledPostings(provisional, {}), null, 'Recording accepted a missing target');
    const changed = {
        ...normalized,
        openItems: (normalized.openItems ?? []).map((item) => item.entityId === b.invoice ? { ...item, side: 'credit' } : item),
    };
    strict_1.default.equal(customization.pinCompiledPostings(recorded, changed), null, 'Recording silently rebound an existing posting');
    const replay = customization.applyCustomizationPatches(source, [recorded]);
    strict_1.default.equal(replay.status, 'applied');
    strict_1.default.deepEqual(replay.authored, applied.authored);
});
