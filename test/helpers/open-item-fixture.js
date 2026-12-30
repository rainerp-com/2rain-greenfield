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
exports.declareItem = exports.patches = exports.CARRY_IN_RECEIPT = exports.NOTE_ORIGINAL_GROSS = exports.CARRY_IN_NOTE = exports.NOTE_QUANTITY = exports.NOTE_DELIVERY = exports.NOTE_PART = exports.DELIVERY = exports.PART = exports.CREDIT_CREDITS_INVOICE = exports.NOTE_RECOGNITION_PERIODS = exports.NOTE_RECOGNIZE_UNTIL = exports.NOTE_RECOGNIZE_FROM = exports.NOTE_STOCK = exports.ISSUE_APPLY_RECEIPT = exports.UNAPPLY_CREDIT = exports.APPLY_CREDIT = exports.UNAPPLY = exports.APPLY = exports.ISSUE_RECEIPT = exports.ISSUE_NOTE = exports.CREDIT_TARGET = exports.CREDIT_SOURCE = exports.CREDIT_LINES_PARENT = exports.CREDIT_ACCOUNT = exports.APPLICATION_TARGET = exports.APPLICATION_SOURCE = exports.RECEIPT_ACCOUNT = exports.NOTE_LINES_PARENT = exports.NOTE_ACCOUNT = exports.credited = exports.creditLine = exports.credit = exports.applied = exports.receipt = exports.line = exports.note = exports.CREDIT_APPLICATION = exports.CREDIT_LINES = exports.CREDIT = exports.APPLICATION = exports.RECEIPT = exports.NOTE_LINES = exports.NOTE = exports.SUPPLIER = exports.ACCOUNT = exports.query = exports.operation = exports.NS = void 0;
exports.noteValidation = exports.REFUSED_NOTE_NAME = exports.rolePatches = exports.declareApplication = void 0;
exports.openItemCustomized = openItemCustomized;
exports.openItemAuthored = openItemAuthored;
exports.compileOpenItems = compileOpenItems;
exports.openItemApplication = openItemApplication;
exports.installableOpenItems = installableOpenItems;
exports.applicationFromFixture = applicationFromFixture;
exports.hostedCardLineage = hostedCardLineage;
/**
 * OPEN-ITEM-1 slices 1 and 2: tenant-declared receivables, built by Customize
 * patches and then given the open-item role as data. A "fee note" is a
 * debit-side item with lines; a "receipt" is a line-less credit-side item
 * with an entered amount; a "credit note" is a separate credit-side document
 * with lines, in its own number series. A "receipt application" moves an
 * amount from one receipt to fee notes, a "credit application" from one
 * credit note to fee notes. No Customize member declares the role yet, so
 * the test edits the authored package the patches produced: the generated
 * issue and void transitions become the core's issue and void operations,
 * an application type's create becomes the core's apply and its archive the
 * core's unapply, and its other generic operations go (the type is
 * capability owned).
 *
 * Fee notes and receipts are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const acknowledgement_for_js_1 = require("./acknowledgement-for.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
const entity = (local) => `${exports.NS}:entity.custom_${local}`;
const field = (local) => `${exports.NS}:field.custom_${local}`;
const relation = (local) => `${exports.NS}:relation.custom_${local}`;
const state = (local) => `${exports.NS}:state.custom_${local}`;
const operation = (local) => `${exports.NS}:operation.custom_${local}`;
exports.operation = operation;
const query = (local) => `${exports.NS}:query.custom_${local}`;
exports.query = query;
exports.ACCOUNT = entity('account');
/** OO-1: the company-owned counterparty type `companyOwnedAccount` builds instead. */
exports.SUPPLIER = entity('supplier');
exports.NOTE = entity('fee_note');
exports.NOTE_LINES = entity('fee_note_lines');
exports.RECEIPT = entity('receipt');
exports.APPLICATION = entity('receipt_application');
exports.CREDIT = entity('credit_note');
exports.CREDIT_LINES = entity('credit_note_lines');
exports.CREDIT_APPLICATION = entity('credit_application');
const note = (local) => field(`fee_note_${local}`);
exports.note = note;
const line = (local) => field(`fee_note_lines_${local}`);
exports.line = line;
const receipt = (local) => field(`receipt_${local}`);
exports.receipt = receipt;
const applied = (local) => field(`receipt_application_${local}`);
exports.applied = applied;
const credit = (local) => field(`credit_note_${local}`);
exports.credit = credit;
const creditLine = (local) => field(`credit_note_lines_${local}`);
exports.creditLine = creditLine;
const credited = (local) => field(`credit_application_${local}`);
exports.credited = credited;
exports.NOTE_ACCOUNT = relation('fee_note_account');
exports.NOTE_LINES_PARENT = relation('fee_note_lines_parent');
exports.RECEIPT_ACCOUNT = relation('receipt_account');
exports.APPLICATION_SOURCE = relation('receipt_application_receipt');
exports.APPLICATION_TARGET = relation('receipt_application_fee_note');
exports.CREDIT_ACCOUNT = relation('credit_note_account');
exports.CREDIT_LINES_PARENT = relation('credit_note_lines_parent');
exports.CREDIT_SOURCE = relation('credit_application_credit_note');
exports.CREDIT_TARGET = relation('credit_application_fee_note');
exports.ISSUE_NOTE = (0, exports.operation)('fee_note_action_issue');
exports.ISSUE_RECEIPT = (0, exports.operation)('receipt_action_issue');
exports.APPLY = (0, exports.operation)('receipt_application_create');
/** The core's operations on one application type: its create and archive. */
exports.UNAPPLY = (0, exports.operation)('receipt_application_archive');
exports.APPLY_CREDIT = (0, exports.operation)('credit_application_create');
exports.UNAPPLY_CREDIT = (0, exports.operation)('credit_application_archive');
/** ACCT-DOC-CORE: issue the receipt and apply its total in one confirmation. */
exports.ISSUE_APPLY_RECEIPT = (0, exports.operation)('receipt_action_issue_apply');
exports.NOTE_STOCK = (0, exports.line)('stock');
/** DEFERRED-REVENUE-1: the fee note lines' recognition dates. */
exports.NOTE_RECOGNIZE_FROM = (0, exports.line)('recognize_from');
exports.NOTE_RECOGNIZE_UNTIL = (0, exports.line)('recognize_until');
exports.NOTE_RECOGNITION_PERIODS = (0, exports.line)('recognition_periods');
/** DEFERRED-REVENUE-1: the credit note's link to the invoice it credits. */
exports.CREDIT_CREDITS_INVOICE = relation('credit_note_credits_invoice');
/** ACCT-DOC-CORE (BILL-CLAIM amendment 1): the fee note lines' stock links. */
exports.PART = entity('part');
exports.DELIVERY = entity('delivery');
exports.NOTE_PART = relation('fee_note_lines_part');
exports.NOTE_DELIVERY = relation('fee_note_lines_delivery');
exports.NOTE_QUANTITY = (0, exports.line)('quantity');
/** OO-2a: the fee note's carry-in and its original-gross evidence field. */
exports.CARRY_IN_NOTE = (0, exports.operation)('fee_note_action_carry_in');
exports.NOTE_ORIGINAL_GROSS = (0, exports.note)('original_gross');
/** OO-1: the receipt's carry-in (a credit-side item carried at cut-over). */
exports.CARRY_IN_RECEIPT = (0, exports.operation)('receipt_action_carry_in');
/** The item types and application types of the fixture. */
const ITEMS = ['fee_note', 'receipt', 'credit_note'];
const APPLICATIONS = ['receipt_application', 'credit_application'];
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const figures = ['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
    label,
    ...money,
}));
const lifecycle = (local) => ({
    kind: 'declareLifecycle',
    entity: entity(local),
    initial: 'Draft',
    states: [
        { label: 'Draft' },
        { label: 'Open' },
        { label: 'Partially settled' },
        { label: 'Settled' },
        { label: 'Void' },
    ],
    transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
    ],
});
exports.patches = [
    {
        kind: 'addRecordType',
        label: 'Account',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Fee note',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            ...figures,
        ],
    },
    lifecycle('fee_note'),
    {
        kind: 'addLineTable',
        entity: exports.NOTE,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Amount', ...money },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.NOTE,
        label: 'Account',
        target: exports.ACCOUNT,
        required: true,
    },
    {
        kind: 'addRecordType',
        label: 'Receipt',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            { label: 'Amount', ...money },
            ...figures,
        ],
    },
    lifecycle('receipt'),
    {
        kind: 'addLink',
        entity: exports.RECEIPT,
        label: 'Account',
        target: exports.ACCOUNT,
        required: true,
    },
    {
        kind: 'addRecordType',
        label: 'Receipt application',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Amount', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.APPLICATION,
        label: 'Receipt',
        target: exports.RECEIPT,
        required: true,
    },
    {
        kind: 'addLink',
        entity: exports.APPLICATION,
        label: 'Fee note',
        target: exports.NOTE,
        required: true,
    },
    {
        kind: 'addRecordType',
        label: 'Credit note',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            ...figures,
        ],
    },
    lifecycle('credit_note'),
    {
        kind: 'addLineTable',
        entity: exports.CREDIT,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Amount', ...money },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.CREDIT,
        label: 'Account',
        target: exports.ACCOUNT,
        required: true,
    },
    {
        kind: 'addRecordType',
        label: 'Credit application',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Amount', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.CREDIT_APPLICATION,
        label: 'Credit note',
        target: exports.CREDIT,
        required: true,
    },
    {
        kind: 'addLink',
        entity: exports.CREDIT_APPLICATION,
        label: 'Fee note',
        target: exports.NOTE,
        required: true,
    },
];
/**
 * OPEN-ITEM-1 slice 3: the same role declared from inside the app, by the
 * Customize members `declareOpenItem` and `declareOpenItemApplication`
 * (no edit of the authored package). It compiles to exactly what the
 * hand-declared role below compiles to (test/unit/open-item-customize.test.ts).
 */
const prefixes = {
    fee_note: 'FN',
    receipt: 'RC',
    credit_note: 'CN',
};
const declareItem = (local, side, amount, direction = 'receivable') => ({
    kind: 'declareOpenItem',
    entity: entity(local),
    direction,
    side,
    counterparty: relation(`${local}_account`),
    currencyField: field(`${local}_currency`),
    numberField: field(`${local}_number`),
    subtotalField: field(`${local}_subtotal`),
    totalField: field(`${local}_total`),
    appliedField: field(`${local}_applied`),
    balanceField: field(`${local}_balance`),
    ...amount,
    states: {
        draft: state(`${local}_draft`),
        open: state(`${local}_open`),
        partiallySettled: state(`${local}_partially_settled`),
        settled: state(`${local}_settled`),
        void: state(`${local}_void`),
    },
    issue: `${exports.NS}:transition.custom_${local}_issue`,
    void: `${exports.NS}:transition.custom_${local}_void`,
    numbering: { prefix: prefixes[local] ?? 'DOC' },
});
exports.declareItem = declareItem;
const declareApplication = (local, source) => ({
    kind: 'declareOpenItemApplication',
    entity: entity(local),
    source: relation(`${local}_${source}`),
    target: relation(`${local}_fee_note`),
    amountField: field(`${local}_amount`),
});
exports.declareApplication = declareApplication;
exports.rolePatches = [
    (0, exports.declareItem)('fee_note', 'debit', {
        lines: { relation: exports.NOTE_LINES_PARENT, amountField: (0, exports.line)('amount') },
    }),
    (0, exports.declareItem)('receipt', 'credit', { amountField: (0, exports.receipt)('amount') }),
    (0, exports.declareItem)('credit_note', 'credit', {
        lines: {
            relation: exports.CREDIT_LINES_PARENT,
            amountField: (0, exports.creditLine)('amount'),
        },
    }),
    (0, exports.declareApplication)('receipt_application', 'receipt'),
    (0, exports.declareApplication)('credit_application', 'credit_note'),
];
/**
 * A validation rule on the fee note (Customize's addValidation): a release
 * declaring open items AND formula rules, which the request runtime view
 * refused before slice 3 (its rule-consumption flag excluded open items).
 */
exports.REFUSED_NOTE_NAME = 'Refused visit';
const v = 'v6';
exports.noteValidation = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: `${exports.NS}:rule.custom_fee_note_name_allowed`,
        targetId: exports.NOTE,
        boundOperationIds: [
            (0, exports.operation)('fee_note_create'),
            (0, exports.operation)('fee_note_update'),
        ],
        trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion: v, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'This name is not allowed on a fee note.',
        fieldAnchors: [(0, exports.note)('name')],
        predicate: {
            schemaVersion: v,
            kind: 'not',
            term: {
                schemaVersion: v,
                kind: 'comparison',
                operator: 'equal',
                left: {
                    schemaVersion: v,
                    kind: 'field',
                    fieldId: (0, exports.note)('name'),
                    select: 'value',
                },
                right: {
                    schemaVersion: v,
                    kind: 'literal',
                    scalar: { kind: 'text', value: exports.REFUSED_NOTE_NAME },
                },
            },
        },
    },
};
/** The patched package with the role declared by the Customize members. */
function openItemCustomized(extra = []) {
    const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    const result = customization.applyCustomizationPatches(base, [...exports.patches, ...exports.rolePatches, ...extra].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return {
        authored: result.authored,
        bindings: result.permissionBindings,
    };
}
let cached = null;
function patched(extra = [], counterparty = exports.ACCOUNT, authoredBase, accountOwnership) {
    const customized = extra.length > 0 ||
        counterparty !== exports.ACCOUNT ||
        authoredBase !== undefined ||
        accountOwnership !== undefined;
    if (!cached || customized) {
        const base = authoredBase ??
            JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
        const result = customization.applyCustomizationPatches(base, [
            ...exports.patches.map((patch) => patch.kind === 'addLink' &&
                'target' in patch &&
                patch.target === exports.ACCOUNT
                ? { ...patch, target: counterparty }
                : patch.kind === 'addRecordType' &&
                    'label' in patch &&
                    patch.label === 'Account' &&
                    accountOwnership
                    ? {
                        ...patch,
                        label: 'Supplier',
                        companyOwnership: accountOwnership,
                    }
                    : patch),
            ...extra,
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        const applied = {
            authored: result.authored,
            bindings: result.permissionBindings,
        };
        if (customized)
            return applied;
        cached = applied;
    }
    return structuredClone(cached);
}
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
});
const draftOnly = (local) => ({
    field: ref('fieldReference', `${exports.NS}:derived_state_field.machine.custom_${local}`),
    kind: 'fieldComparisonPredicate',
    operator: 'equals',
    schemaVersion: 'v6',
    value: {
        kind: 'textValue',
        schemaVersion: 'v6',
        value: state(`${local}_draft`),
    },
});
const capabilityRequirement = (capabilityId) => ({
    capabilityId,
    capabilityVersion: 1,
    declaredEffects: ['recordMutation'],
    kind: 'capabilityRequirement',
    requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
    ],
    schemaVersion: 'v6',
    supportStatus: 'supported',
});
const openItem = (local, side, amount) => ({
    schemaVersion: 'v6',
    entityId: entity(local),
    direction: 'receivable',
    side,
    counterpartyRelationId: relation(`${local}_account`),
    currencyFieldId: field(`${local}_currency`),
    numberFieldId: field(`${local}_number`),
    subtotalFieldId: field(`${local}_subtotal`),
    totalFieldId: field(`${local}_total`),
    appliedFieldId: field(`${local}_applied`),
    balanceFieldId: field(`${local}_balance`),
    ...amount,
    states: {
        machineId: `${exports.NS}:machine.custom_${local}`,
        draft: state(`${local}_draft`),
        open: state(`${local}_open`),
        partiallySettled: state(`${local}_partially_settled`),
        settled: state(`${local}_settled`),
        void: state(`${local}_void`),
    },
    issue: {
        operationId: (0, exports.operation)(`${local}_action_issue`),
        transitionId: `${exports.NS}:transition.custom_${local}_issue`,
    },
    void: {
        operationId: (0, exports.operation)(`${local}_action_void`),
        transitionId: `${exports.NS}:transition.custom_${local}_void`,
    },
});
/** The patched package with the open-item role given as data. */
function openItemAuthored(options = {}, authoredBase) {
    const { authored: patchedAuthored, bindings: patchedBindings } = patched([
        ...(options.requiredApplicationLink
            ? [
                {
                    kind: 'addLink',
                    entity: exports.APPLICATION,
                    label: 'Account',
                    target: exports.ACCOUNT,
                    required: true,
                },
            ]
            : []),
        ...(options.stockLines
            ? [
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'yesNo', label: 'Stock' },
                },
            ]
            : []),
        ...(options.spreadCosts
            ? [
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'date', label: 'Recognize from' },
                },
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'number', label: 'Recognition periods' },
                },
            ]
            : []),
        ...(options.recognition
            ? [
                {
                    kind: 'addLink',
                    entity: exports.CREDIT,
                    label: 'Credits invoice',
                    target: exports.NOTE,
                    required: false,
                },
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'date', label: 'Recognize from' },
                },
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'date', label: 'Recognize until' },
                },
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'number', label: 'Recognition periods' },
                },
            ]
            : []),
        ...(options.stockLineMember
            ? [
                {
                    kind: 'addRecordType',
                    label: 'Part',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addRecordType',
                    label: 'Delivery',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: exports.NOTE_LINES,
                    label: 'Part',
                    target: exports.PART,
                },
                {
                    kind: 'addLink',
                    entity: exports.NOTE_LINES,
                    label: 'Delivery',
                    target: exports.DELIVERY,
                },
                {
                    kind: 'addField',
                    entity: exports.NOTE_LINES,
                    field: { type: 'decimal', scale: 4, label: 'Quantity' },
                },
            ]
            : []),
        ...(options.carryIn === 'originalGross'
            ? [
                {
                    kind: 'addField',
                    entity: exports.NOTE,
                    field: { label: 'Original gross', ...money },
                },
            ]
            : []),
        ...(options.extraPatches ?? []),
    ], options.companyOwnedAccount ? exports.SUPPLIER : options.counterparty, authoredBase, options.companyOwnedAccount ? 'entityOwned' : undefined);
    let authored = patchedAuthored;
    let bindings = patchedBindings;
    const prefix = {
        fee_note: 'FN',
        receipt: 'RC',
        credit_note: 'CN',
    };
    // A person-confirmed core operation in place of a generated one.
    const toCore = (operationId, capabilityId) => {
        const entry = authored.operations.find((candidate) => candidate.operationId === operationId);
        entry.effect = {
            capability: ref('capabilityReference', capabilityId),
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
        };
        entry.tier = 'o1';
        entry.confirmation = 'humanRequired';
        delete entry.precondition;
    };
    for (const local of ITEMS) {
        const number = authored.fields.find((entry) => entry.fieldId === field(`${local}_number`));
        number.numbering = {
            kind: 'documentSequence',
            sequenceId: `${exports.NS}:sequence.custom_${local}_number`,
            prefix: prefix[local],
            minimumDigits: 6,
            start: options.numberStart ?? 1,
            assignOn: { transitionId: `${exports.NS}:transition.custom_${local}_issue` },
            scope: 'legalEntity',
        };
        for (const verb of ['update', 'archive', 'restore'])
            if (!options.looseArchive)
                authored.operations.find((entry) => entry.operationId === (0, exports.operation)(`${local}_${verb}`)).precondition = draftOnly(local);
        // The generated transitions become the core's issue and void.
        if (!options.genericIssue)
            toCore((0, exports.operation)(`${local}_action_issue`), index_js_1.OPEN_ITEM_ISSUE_CAPABILITY);
        toCore((0, exports.operation)(`${local}_action_void`), index_js_1.OPEN_ITEM_VOID_CAPABILITY);
    }
    // A core-written figure is nobody's input, so no editor offers it.
    const written = new Set(ITEMS.flatMap((local) => ['number', 'subtotal', 'total', 'applied', 'balance'].map((role) => field(`${local}_${role}`))));
    for (const surface of authored.surfaces) {
        const editor = surface.documentEditor;
        if (!editor)
            continue;
        for (const key of ['headerFields', 'lineFields', 'createValues'])
            if (Array.isArray(editor[key]))
                editor[key] = editor[key].filter((entry) => !written.has(entry.fieldId));
    }
    for (const local of APPLICATIONS) {
        // Only the core writes an application, so its name is optional.
        if (!(options.requiredApplicationName && local === 'receipt_application'))
            authored.fields.find((entry) => entry.fieldId === field(`${local}_name`)).presence = 'optional';
        // The type is capability owned: its create becomes the apply, its
        // archive the unapply, and its other generic writes go.
        const generic = ['update', 'restore'].map((verb) => (0, exports.operation)(`${local}_${verb}`));
        authored.operations = authored.operations.filter((entry) => !generic.includes(entry.operationId));
        toCore((0, exports.operation)(`${local}_create`), index_js_1.OPEN_ITEM_APPLY_CAPABILITY);
        toCore((0, exports.operation)(`${local}_archive`), index_js_1.OPEN_ITEM_UNAPPLY_CAPABILITY);
    }
    authored.capabilityRequirements = [
        ...authored.capabilityRequirements,
        capabilityRequirement(index_js_1.OPEN_ITEM_ISSUE_CAPABILITY),
        capabilityRequirement(index_js_1.OPEN_ITEM_APPLY_CAPABILITY),
        capabilityRequirement(index_js_1.OPEN_ITEM_VOID_CAPABILITY),
        capabilityRequirement(index_js_1.OPEN_ITEM_UNAPPLY_CAPABILITY),
    ];
    authored.createOnlyFields = ITEMS.map((local) => ({
        schemaVersion: 'v6',
        fieldId: field(`${local}_currency`),
        entityId: entity(local),
    }));
    authored.openItems = [
        openItem('fee_note', 'debit', {
            lines: { relationId: exports.NOTE_LINES_PARENT, amountFieldId: (0, exports.line)('amount') },
        }),
        {
            ...openItem('receipt', 'credit', { amountFieldId: (0, exports.receipt)('amount') }),
            ...(options.payableReceipt ? { direction: 'payable' } : {}),
        },
        openItem('credit_note', 'credit', {
            lines: {
                relationId: exports.CREDIT_LINES_PARENT,
                amountFieldId: (0, exports.creditLine)('amount'),
            },
        }),
    ];
    if (options.payable)
        for (const item of authored.openItems)
            item.direction = 'payable';
    if (options.tax) {
        for (const item of authored.openItems) {
            if (item.entityId === exports.NOTE)
                item.documentDateFieldId = (0, exports.note)('document_date');
            if (item.entityId === exports.CREDIT)
                item.documentDateFieldId = (0, exports.credit)('document_date');
            if (options.tax === 'payable')
                item.direction = 'payable';
        }
    }
    authored.openItemApplications = [
        {
            schemaVersion: 'v6',
            entityId: exports.APPLICATION,
            sourceRelationId: exports.APPLICATION_SOURCE,
            targetRelationId: exports.APPLICATION_TARGET,
            amountFieldId: (0, exports.applied)('amount'),
            applyOperationId: exports.APPLY,
            unapplyOperationId: exports.UNAPPLY,
        },
        {
            schemaVersion: 'v6',
            entityId: exports.CREDIT_APPLICATION,
            sourceRelationId: exports.CREDIT_SOURCE,
            targetRelationId: exports.CREDIT_TARGET,
            amountFieldId: (0, exports.credited)('amount'),
            applyOperationId: exports.APPLY_CREDIT,
            unapplyOperationId: exports.UNAPPLY_CREDIT,
        },
    ];
    if (options.tax) {
        const taxed = customization.applyCustomizationPatches(authored, [
            {
                kind: 'declareDocumentTax',
                schemaVersion: 'v6',
                entity: exports.NOTE,
                lineExemptions: true,
                ...(options.printedTax !== undefined && {
                    printedTax: { limitCents: options.printedTax },
                }),
                ...(options.taxRules && { rules: { places: [] } }),
            },
            {
                kind: 'declareDocumentTax',
                schemaVersion: 'v6',
                entity: exports.CREDIT,
                taxPoint: true,
                ...(options.printedTax !== undefined && {
                    printedTax: { limitCents: options.printedTax },
                }),
            },
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(taxed.status === 'applied', JSON.stringify(taxed));
        authored = taxed.authored;
        bindings = [
            ...bindings,
            ...taxed.permissionBindings.filter((entry) => !bindings.some((known) => JSON.stringify(known) === JSON.stringify(entry))),
        ];
    }
    if (options.posting) {
        for (const [i, local] of ITEMS.entries()) {
            authored.openItems[i].documentDateFieldId = field(`${local}_document_date`);
        }
        const role = (name) => `northstar.ledger:role.${name}`;
        const postingItems = options.posting === true ? ITEMS : options.posting;
        if (postingItems.length)
            authored.openItemPostings = postingItems.map((local) => ({
                id: `${exports.NS}:posting.custom_${local}`,
                version: 1,
                openItemEntityId: entity(local),
                counterRole: (options.tax === 'payable' || options.payable) && local !== 'receipt'
                    ? {
                        lineRoleFieldId: local === 'fee_note' ? (0, exports.line)('item') : (0, exports.creditLine)('item'),
                        defaultRoleId: role('expense'),
                        allowedRoleIds: [
                            role('expense'),
                            ...(options.machines ? [role('fixed_asset')] : []),
                            role('other_expense'),
                        ],
                    }
                    : local === 'fee_note'
                        ? {
                            lineRoleFieldId: (0, exports.line)('item'),
                            defaultRoleId: role('revenue'),
                            allowedRoleIds: [role('other_income'), role('revenue')],
                        }
                        : {
                            defaultRoleId: role(local === 'receipt' ? 'undeposited_funds' : 'revenue'),
                            allowedRoleIds: [
                                role(local === 'receipt' ? 'undeposited_funds' : 'revenue'),
                            ],
                        },
            }));
    }
    if (options.stockLines)
        for (const rule of authored.openItemPostings ?? [])
            if (rule.openItemEntityId === exports.NOTE)
                rule.counterRole = {
                    ...rule.counterRole,
                    stockLineFieldId: exports.NOTE_STOCK,
                    // A receivable line may take an expense counter too, so the guard
                    // is proven in both directions.
                    ...(!options.payable && {
                        allowedRoleIds: [
                            ...rule.counterRole.allowedRoleIds,
                            'northstar.ledger:role.other_expense',
                        ],
                    }),
                };
    if (options.recognition)
        for (const rule of authored.openItemPostings ?? [])
            if (rule.openItemEntityId === exports.CREDIT)
                rule.counterRole = {
                    ...rule.counterRole,
                    recognition: { creditsRelationId: exports.CREDIT_CREDITS_INVOICE },
                };
            else if (rule.openItemEntityId === exports.NOTE)
                rule.counterRole = {
                    ...rule.counterRole,
                    recognition: {
                        startFieldId: exports.NOTE_RECOGNIZE_FROM,
                        ...(options.recognition === 'endDate'
                            ? { endFieldId: exports.NOTE_RECOGNIZE_UNTIL }
                            : { periodsFieldId: exports.NOTE_RECOGNITION_PERIODS }),
                    },
                };
    if (options.spreadCosts)
        for (const rule of authored.openItemPostings ?? [])
            if (rule.openItemEntityId === exports.NOTE)
                rule.counterRole = {
                    ...rule.counterRole,
                    recognition: {
                        startFieldId: exports.NOTE_RECOGNIZE_FROM,
                        periodsFieldId: exports.NOTE_RECOGNITION_PERIODS,
                        holdingRoleId: `northstar.ledger:role.${options.spreadCosts}`,
                    },
                };
    if (options.lineAccounts) {
        // BILL-ACCOUNT-1: as Customize adds it to a type that posts already.
        const said = customization.applyCustomizationPatches(authored, (options.payable ? [exports.NOTE] : [exports.NOTE, exports.CREDIT]).map((type) => {
            const { counterRole } = authored.openItemPostings.find((rule) => rule.openItemEntityId === type);
            return customization.CustomizationPatchSchema.parse({
                kind: 'declareOpenItemPosting',
                entity: type,
                defaultRoleId: counterRole.defaultRoleId,
                allowedRoleIds: counterRole.allowedRoleIds,
                lineChoosesAccount: counterRole.lineRoleFieldId !== undefined,
                lineAccounts: true,
            });
        }));
        strict_1.default.ok(said.status === 'applied', JSON.stringify(said));
        authored = said.authored;
    }
    if (options.stockLineMember)
        for (const rule of authored.openItemPostings ?? [])
            if (rule.openItemEntityId === exports.NOTE)
                rule.counterRole = {
                    ...rule.counterRole,
                    stockLines: {
                        itemFieldId: exports.NOTE_PART,
                        quantityFieldId: exports.NOTE_QUANTITY,
                        receiptLink: exports.NOTE_DELIVERY,
                    },
                };
    if (options.issueWithApplication) {
        // The same person-confirmed issue, under its own operation ID.
        const issue = authored.operations.find((entry) => entry.operationId === exports.ISSUE_RECEIPT);
        authored.operations = [
            ...authored.operations,
            { ...structuredClone(issue), operationId: exports.ISSUE_APPLY_RECEIPT },
        ];
        authored.openItemApplications[0].issueWithApplication = {
            operationId: exports.ISSUE_APPLY_RECEIPT,
        };
    }
    if (options.targetIssue)
        // The fee note's own issue becomes the combined operation it replaces.
        authored.openItemApplications[0].targetIssue = { operationId: exports.ISSUE_NOTE };
    if (options.carryIn) {
        // The fee note's issue, under its own operation on the carry-in capability.
        const issue = authored.operations.find((entry) => entry.operationId === exports.ISSUE_NOTE);
        const carry = {
            ...structuredClone(issue),
            operationId: exports.CARRY_IN_NOTE,
            label: 'Carry in',
        };
        authored.operations = [...authored.operations, carry];
        toCore(exports.CARRY_IN_NOTE, index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY);
        authored.capabilityRequirements = [
            ...authored.capabilityRequirements,
            capabilityRequirement(index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY),
        ];
        authored.openItems.find((item) => item.entityId === exports.NOTE).carryIn = {
            operationId: exports.CARRY_IN_NOTE,
            ...(options.carryIn === 'originalGross'
                ? { legacyGrossFieldId: exports.NOTE_ORIGINAL_GROSS }
                : {}),
        };
    }
    if (options.carryIn && options.carryInReceipt) {
        const issue = authored.operations.find((entry) => entry.operationId === exports.ISSUE_RECEIPT);
        authored.operations = [
            ...authored.operations,
            {
                ...structuredClone(issue),
                operationId: exports.CARRY_IN_RECEIPT,
                label: 'Carry in',
            },
        ];
        toCore(exports.CARRY_IN_RECEIPT, index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY);
        authored.openItems.find((item) => item.entityId === exports.RECEIPT).carryIn = { operationId: exports.CARRY_IN_RECEIPT };
    }
    if (options.hostedCollection) {
        authored.fields.find((f) => f.fieldId === (0, exports.receipt)('name')).presence = 'optional';
        authored.cardCollections = [
            {
                schemaVersion: 'v6',
                receiptEntityId: exports.RECEIPT,
                applicationEntityId: exports.APPLICATION,
                channels: ['payLink'],
            },
        ];
    }
    return { authored, bindings };
}
/**
 * Compile a fixture package directly after the retained bootstrap, with the
 * patches' own permission bindings and first-party provenance (no Customize
 * member declares the role in slice 1, as the line-totals fixture does).
 */
function compileOpenItems(authored, bindings, predecessor) {
    const parent = predecessor ??
        (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).bootstrap.compiled;
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    // Narrowed to this package's own census, as the release build narrows a
    // recorded revision: an archived base cannot acknowledge permissions
    // declared after it (CLOSE-1's books close and reopen).
    const acknowledgement = (0, acknowledgement_for_js_1.acknowledgementFor)(normalized.permissions.map((p) => p.permissionId), normalized.package.packageId);
    return (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(parent),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...bindings,
        ],
    });
}
/** The installable compiled application for the fixture package. */
function openItemApplication(options = {}, 
/** BUTTON-ACTS-2: what the company places on its pages. */
place) {
    const made = options.customize
        ? openItemCustomized(options.customize)
        : openItemAuthored(options);
    place?.(made.authored);
    return applicationFromFixture(made);
}
function installableOpenItems(authored, bindings) {
    return applicationFromFixture({ authored, bindings });
}
function applicationFromFixture({ authored, bindings, }) {
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const compiled = compileOpenItems(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v1',
        application: customization.serializeRelease({
            compiled,
            normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
                ...authored,
                package: { ...authored.package, provenance: 'firstParty' },
            }))),
        }),
        bootstrap: customization.serializeRelease(bootstrap),
    };
}
/** A roles-only parent and a distinct hosted-collection child. */
function hostedCardLineage(authoredBase) {
    const { authored, bindings } = openItemAuthored({
        posting: true,
        hostedCollection: true,
    }, authoredBase);
    const { cardCollections, ...parentDefinition } = authored;
    strict_1.default.ok(cardCollections);
    const parent = compileOpenItems(parentDefinition, bindings);
    strict_1.default.ok(parent.status === 'compiled', JSON.stringify(parent.status === 'compiled' ? [] : parent.diagnostics));
    const child = compileOpenItems(authored, bindings, parent);
    strict_1.default.ok(child.status === 'compiled', JSON.stringify(child.status === 'compiled' ? [] : child.diagnostics));
    const serialize = (definition, compiled) => customization.serializeRelease({
        compiled,
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
            ...definition,
            package: { ...definition.package, provenance: 'firstParty' },
        }))),
    });
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    return {
        parentRoot: parent.releaseRoot,
        envelope: {
            schemaVersion: 'northstar.web:compiled-application-release/v2',
            bootstrap: customization.serializeRelease(bootstrap),
            applications: [
                serialize(parentDefinition, parent),
                serialize(authored, child),
            ],
        },
    };
}
