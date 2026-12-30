"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MATRIX = void 0;
/**
 * AI-BUILDER-PARITY-1: the parity matrix between the visual builder and the
 * AI drafter. Owner rule: AI and Customize propose the same editable change
 * through the same permissions, preview, review and release.
 *
 * The rows are ENUMERATED FROM THE BUILDER'S OWN OPTION SETS, never typed
 * from memory: every form the Customize screen drafts (its `submission.kind`
 * branches and `patchFromForm` cases), every mode of the contextual staff
 * builder (`staff-field-preview.ts`: plain field types, linked documents and
 * their stock plans, charge, chain, receipt, payable, refund) and every
 * report-page form. A matrix that drops a variation fails (the expected-red
 * control in test/evidence/AI-BUILDER-PARITY-1.expected-red.json).
 *
 * Each row is one of:
 *  - measured: the builder's own draft function and the drafter's real entry
 *    point (draftPatchFromRequest, scripted model: no key, no spend) produce
 *    the same canonical bytes here;
 *  - via: the drafter path calls the builder's own function (checked in the
 *    drafter source), bytes compared in that kind's own test, not here;
 *  - member: the drafter's input IS the patch member schema the form emits;
 *  - unmeasured: the drafter has its own conversion; not compared yet;
 *  - gap: the drafter cannot produce this variation today (named, counted);
 *  - exception: one of the six frozen DRAFTER_EXCEPTIONS.
 * Closing a gap is one line: change its status to `measured` with a fixture.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const logic_block_draft_js_1 = require("../../packages/customization/src/logic-block-draft.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const new_record_proposal_js_1 = require("../helpers/new-record-proposal.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const rated_fixture_js_1 = require("../helpers/rated-fixture.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const customize_time_billing_form_js_1 = require("../../apps/web/src/customize-time-billing-form.js");
const time_billing_draft_js_1 = require("../../packages/customization/src/time-billing-draft.js");
const collect_draft_js_1 = require("../../packages/customization/src/collect-draft.js");
const ns = 'northstar.app:';
const read = (path) => (0, node_fs_1.readFileSync)(path, 'utf8');
const SCREEN = read('apps/web/src/customize-screen.ts');
const STAFF = read('packages/postgres-provider/src/staff-field-preview.ts');
const LOOKS = read('apps/web/src/customize-page-look.ts');
const REPORT = read('apps/web/src/customize-report.ts');
const APPROVAL = read('packages/postgres-provider/src/staff-approval-draft.ts');
const DRAFTER = read('packages/customization/src/ai-draft.ts');
const CHANGE_KINDS_DIR = 'packages/customization/src/change-kinds';
/** With the company's own deliveries: stock is also taken at cost here. */
const appBase = (0, line_stock_fixture_js_1.baseWithArrivals)();
const bytes = (value) => JSON.stringify(value);
// ------------------------------------------------ the builder's option sets
/** Every form the Customize screen drafts, by its own submission kinds. */
function screenForms() {
    const start = SCREEN.indexOf('export function patchFromForm(');
    const body = SCREEN.slice(start, SCREEN.indexOf('\n}\n', start));
    return [
        ...new Set([
            ...[...SCREEN.matchAll(/submission\.kind === '(\w+)'/gu)].map((m) => m[1]),
            ...[...body.matchAll(/case '(\w+)':/gu)].map((m) => m[1]),
        ]),
    ].sort();
}
/**
 * Forms whose one submission kind drafts several variations, each keyed by
 * the field the screen branches on (asserted present in the screen source).
 */
const SCREEN_SPLITS = {
    declareDocumentGeneration: {
        create: 'documentGenerationSubmission(',
        bill: 'submission.billMapping',
        collect: 'submission.collectInvoice',
        time: 'submission.timeMapping',
    },
    addBookingSlotTasks: {
        tasks: 'draftBookingSlotTasksChoice(',
        stock: 'submission.stockAction',
        exchange: 'submission.exchangeAction',
    },
    declareCustomerLink: {
        view: "submission.kind === 'declareCustomerLink'",
        decide: 'submission.approveOperationId',
        sign: 'submission.signatureFieldId',
        submitFiles: "submission.kind === 'declareCustomerLink' && submission.fieldId",
    },
};
/** The contextual staff builder's modes, by the target keys it branches on. */
function staffModes() {
    const modes = new Set([
        ...STAFF.matchAll(/target\.(booking|charge|chain|payable|receipt|document|additions)\b/gu),
    ].map((m) => m[1]));
    strict_1.default.ok(STAFF.includes('customerCreditRefundPreview('));
    modes.add('refund');
    strict_1.default.ok(STAFF.includes('draftReceiptPayable('));
    modes.add('chargeWithReceipt');
    // APPROVAL-FORM-1: the approval of a move has its own staff provider.
    strict_1.default.ok(APPROVAL.includes('composeMoveApproval('));
    modes.add('approval');
    modes.add('field');
    return [...modes].sort();
}
/** A linked document's own option set: lines alone, each stock plan, and its add-ons. */
const DOCUMENT_ADDONS = [
    'invoice',
    'stockLimitLabel',
    'progressLabel',
    // OWNER-REPAIR-1: the three boxes of a new record with lines.
    'openApproval',
    'recordCost',
    'timeEntries',
];
/** The approval form's settings: put on, by whom, asker too, changed, off. */
const APPROVAL_SETTINGS = [
    'anyone',
    'role',
    'asker too',
    'another role',
    'taken off',
];
function expectedKeys() {
    const keys = [];
    for (const form of screenForms()) {
        const split = SCREEN_SPLITS[form];
        if (!split)
            keys.push(`screen ${form}`);
        else
            for (const [variation, marker] of Object.entries(split)) {
                strict_1.default.ok(SCREEN.includes(marker), `${form}: ${marker}`);
                keys.push(`screen ${form} · ${variation}`);
            }
    }
    for (const mode of staffModes()) {
        if (mode === 'field')
            for (const type of record_members_js_1.STAFF_FIELD_TYPES)
                keys.push(`staff field · ${type}`);
        else if (mode === 'document') {
            keys.push('staff document · lines');
            for (const plan of record_members_js_1.STAFF_STOCK_PLANS)
                keys.push(`staff document · stock ${plan}`);
            for (const addon of DOCUMENT_ADDONS) {
                strict_1.default.ok(STAFF.includes(`target.document.${addon}`), addon);
                keys.push(`staff document · ${addon}`);
            }
        }
        else if (mode === 'approval')
            for (const setting of APPROVAL_SETTINGS)
                keys.push(`staff approval · ${setting}`);
        else
            keys.push(`staff ${mode}`);
    }
    // CONTRACT-DRAFT-1: each part of a drafted contract.
    for (const part of index_js_2.CONTRACT_PARTS)
        keys.push(`contract ${part}`);
    for (const call of ['draftReport', 'draftMeasure']) {
        strict_1.default.ok(REPORT.includes(call + '('));
        keys.push(`report ${call}`);
    }
    return keys.sort();
}
// ------------------------------------------------------------- fixtures
function scripted(kind, input) {
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            // The kinds the answer uses (a change set's members), as a model would.
            input: {
                kinds: [
                    ...new Set([kind, ...(0, index_js_2.drafterKindsOf)(input)].filter((k) => k !== 'changeSet')),
                ],
            },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'ai-builder-parity-scripted',
        next() {
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(index)}`, ...answer }] : [],
            });
        },
    };
}
/** The drafter's real entry point; returns the parsed patch or fails. */
async function aiPatch(targets, kind, input, definition, consentRevisionFloor) {
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted(kind, input), 'Make the change the owner asked for', targets, ...(definition
        ? [
            {
                definition,
                ...(consentRevisionFloor && { consentRevisionFloor }),
            },
        ]
        : []));
    strict_1.default.ok('status' in result && result.status === 'parsed', `the drafter did not produce ${kind}: ${JSON.stringify(result).slice(0, 600)}`);
    return result.patch;
}
function parsed(member) {
    const result = (0, index_js_2.parseCustomizationPatch)(member);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 600));
    return result.patch;
}
function appliedOver(on, ...members) {
    const result = (0, index_js_2.applyCustomizationPatches)(on, members.map((m) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(m))), undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
}
const targetsOf = (authored) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored));
/** A record type with a contact, a lifecycle, a published template and a files field. */
const linkFixture = (() => {
    const entity = ns + 'entity.custom_repair_estimate';
    const contact = ns + 'relation.custom_repair_estimate_approver';
    const revisionId = ns + 'revision.custom_repair_estimate_1';
    const filesField = ns + 'field.custom_repair_estimate_photos';
    const category = ns + 'category.custom_repair_estimate_customer_photo';
    const authored = appliedOver(appliedOver(appBase, {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Repair estimate',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity,
                target: ns + 'entity.party',
                recipientScope: 'tenantShared',
                label: 'Approver',
                required: false,
            },
            {
                kind: 'addLineTable',
                entity,
                label: 'Lines',
                fields: [{ label: 'Description', type: 'text', required: true }],
            },
        ],
    }, {
        kind: 'declareLifecycle',
        entity,
        initial: 'Awaiting customer',
        states: [
            { label: 'Awaiting customer' },
            { label: 'Accepted' },
            { label: 'Turned down' },
        ],
        transitions: [
            { label: 'Accept', from: 'Awaiting customer', to: 'Accepted' },
            { label: 'Turn down', from: 'Awaiting customer', to: 'Turned down' },
            { label: 'Reopen', from: 'Accepted', to: 'Awaiting customer' },
        ],
    }), {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: ns + 'template.custom_repair_estimate',
        revisionId,
        previousRevisionId: null,
        entityId: entity,
        label: 'Repair estimate for decision',
        documentKind: 'workOrder',
        headerQueryId: ns + 'query.custom_repair_estimate_get',
        identityFieldId: ns + 'field.custom_repair_estimate_name',
        currencyFieldId: null,
        format: {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [
            { kind: 'heading', text: 'Repair estimate' },
            {
                kind: 'field',
                label: 'Reference',
                fieldId: ns + 'field.custom_repair_estimate_name',
            },
        ],
        pageNumbers: true,
    }, {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'files',
                entityId: entity,
                fieldId: filesField,
                label: 'Photos',
                maxCount: 10,
                required: false,
                allowedCategoryIds: [category],
            },
            {
                kind: 'addUploadCategory',
                schemaVersion: 'northstar.document-category/v1',
                categoryId: category,
                entityId: entity,
                fieldId: filesField,
                label: 'Customer photo',
                contentTypes: ['image/jpeg'],
                maxBytes: 5_000_000,
                maxCount: 5,
                required: false,
                retentionClass: ns + 'retention.standard',
                visibility: 'customer',
                documentExpiryDate: null,
            },
        ],
    });
    const targets = targetsOf(authored);
    const publication = targets.customerLinkTargets?.find((t) => t.revisionId === revisionId);
    strict_1.default.ok(publication?.moves, 'the estimate offers its moves');
    const move = (label) => publication.moves.find((m) => m.label === label).operationId;
    const base = {
        kind: 'declareCustomerLink',
        label: 'Estimate for the approver',
        revisionId,
        contactRelationId: contact,
        maximumLifetimeHours: 8,
    };
    return {
        authored,
        entity,
        contact,
        targets,
        view: base,
        decide: {
            ...base,
            label: 'Estimate decision',
            approveOperationId: move('Accept'),
            declineOperationId: move('Turn down'),
        },
        upload: {
            kind: 'declareCustomerLink',
            label: 'Send us photos',
            fieldId: filesField,
            categoryIds: [category],
            contactRelationId: contact,
            maximumLifetimeHours: 12,
        },
    };
})();
/**
 * APPROVAL-FORM-1: one setting of the approval form on a move, composed as
 * the form's provider composes it, and the same request to the drafter.
 */
async function approvalPair(setting) {
    const entity = ns + 'entity.custom_offer';
    const right = ns + 'permission.custom_offer_approve_send';
    const on = { kind: 'requireApproval', entity, action: 'Send' };
    const role = (roleKey, label) => ({
        kind: 'saveStaffRole',
        role: {
            roleKey,
            label,
            applicationPermissions: [right, ns + 'permission.custom_offer_read'],
        },
    });
    const named = (roleKey) => ({
        ...on,
        approver: { kind: 'role', roleKey },
    });
    const made = appliedOver(appBase, {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Offer',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Sent' }],
                transitions: [{ label: 'Send', from: 'Draft', to: 'Sent' }],
            },
        ],
    }, ...(setting === 'anyone' || setting === 'asker too'
        ? []
        : [on, role('desk', 'Desk'), role('lead', 'Lead')]), ...(setting === 'another role' ? [named('desk')] : []));
    const [choice, ai] = {
        anyone: [{ required: true }, on],
        role: [{ required: true, roleKey: 'desk' }, named('desk')],
        'asker too': [
            { required: true, requesterMayDecide: true },
            { ...on, requesterMayDecide: true },
        ],
        'another role': [{ required: true, roleKey: 'lead' }, named('lead')],
        'taken off': [{ required: false }, { ...on, required: false }],
    }[setting];
    const composed = (0, index_js_2.composeMoveApproval)((0, index_js_1.normalizeApplicationPackage)(made), made, {
        entity,
        action: 'Send',
        requesterMayDecide: false,
        ...choice,
    });
    strict_1.default.ok(composed.status === 'proposed', JSON.stringify(composed));
    return {
        builder: composed.change,
        ai: await aiPatch(targetsOf(made), 'requireApproval', ai),
    };
}
/**
 * CONTRACT-DRAFT-1: a contract drafted by the form's function, and the same
 * choices made by the drafter one part at a time, each over the design with
 * the parts before it.
 */
const contractFixture = (() => {
    const { authored, entity, contact } = linkFixture;
    const consentText = 'I agree to the terms of this repair agreement.';
    const members = (0, index_js_2.contractMembers)(authored, entity, {
        title: 'Repair agreement',
        text: 'We repair what is named here.',
        fields: ['Name'],
        number: 'Name',
        // The drafter leaves what the customer signs as to its own default.
        signsAs: 'Authorized representative',
        consentTitle: 'Repair agreement consent',
        consentText,
        slotName: 'Customer signature',
        action: 'Accept',
    }, 1);
    const [template, slot, link, guard] = members;
    const name = ns + 'field.custom_repair_estimate_name';
    const printed = appliedOver(authored, template);
    const signature = async () => (await aiPatch(targetsOf(printed), 'addDocumentField', {
        kind: 'addDocumentField',
        type: 'signature',
        entity,
        template: template.revisionId,
        signer: contact,
        label: 'Customer signature',
        consentTitle: 'Repair agreement consent',
        consentText,
    }, printed, () => Promise.resolve(0))).patches;
    return {
        addDocumentTemplateRevision: async () => {
            const ai = (await aiPatch(linkFixture.targets, 'addDocumentTemplateRevision', {
                kind: 'addDocumentTemplateRevision',
                entity,
                templateEdit: {
                    label: 'Repair agreement',
                    documentKind: 'contract',
                    identityField: name,
                    heading: 'Repair agreement',
                    text: 'We repair what is named here.',
                    fields: [name],
                },
            }));
            // The drafter names a new document at random; the form by its record
            // type and title, so that a saved design can be rebuilt. Only the names.
            const { templateId, revisionId } = template;
            strict_1.default.notEqual(ai.revisionId, revisionId);
            return { builder: template, ai: { ...ai, templateId, revisionId } };
        },
        addDocumentField: async () => ({
            builder: slot,
            ai: (await signature())[0],
        }),
        declareCustomerLink: async () => ({
            builder: link,
            ai: (await signature())[1],
        }),
        guardMove: async () => ({
            builder: guard,
            ai: await aiPatch(targetsOf(appliedOver(authored, template, {
                kind: 'changeSet',
                patches: [slot, link],
            })), 'guardMove', {
                kind: 'guardMove',
                entity,
                action: linkFixture.decide.approveOperationId,
                signature: slot.fieldId,
            }),
        }),
    };
})();
/** A linked request with priced lines and an invoice type the billing button can draft. */
function billingFixture() {
    const request = (0, index_js_2.draftLinkedDocument)(appBase, ns + 'entity.location', 'Outgoing requests', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Charge', format: 'money' },
        ],
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTake',
    });
    const invoice = {
        kind: 'changeSet',
        patches: [
            ...(0, docgen_fixture_js_1.docgenBillTypes)()
                .patches.slice(1, 6)
                .map((member) => member.kind === 'addLink'
                ? { ...member, target: ns + 'entity.party' }
                : member),
            {
                kind: 'declareOpenItemPosting',
                entity: docgen_fixture_js_1.DOCGEN_BILL.invoice,
                defaultRoleId: 'northstar.ledger:role.revenue',
                allowedRoleIds: ['northstar.ledger:role.revenue'],
            },
        ],
    };
    const targets = targetsOf(appliedOver(appBase, request, invoice));
    const offered = targets.lineBilling ?? [];
    strict_1.default.ok(offered.length > 0, 'the billing button is offered');
    return { targets, key: (0, index_js_2.lineBillingKey)(offered[0]) };
}
const measured = (run) => ({ measured: run });
function lazy(make) {
    let made;
    return () => (made ??= { value: make() }).value;
}
// ---------------------------------------------------------------- matrix
/**
 * AI-NEW-RECORD-1: "New record with lines". The builder side is the form's own
 * draftLinkedDocument over the typed choices; the AI side is the signed-in
 * Builder's assistant (proposeLinkedDocument, scripted model), whose answer
 * fills in the same form.
 */
const PARTY = { target: ns + 'entity.party', label: 'Customer' };
const ITEM = { target: ns + 'entity.item', label: 'Product' };
const LOCATION = { target: ns + 'entity.location', label: 'Location' };
const typedDocument = (document = {}) => ({
    label: 'Jobs',
    fieldType: 'exactDecimal',
    document: {
        linesLabel: 'Work lines',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: PARTY,
        reference: ITEM,
        ...document,
    },
});
/** A published supply plan with a Unit on each line, to receive against. */
const supplied = lazy(() => appliedOver(appBase, (0, index_js_2.draftLinkedDocument)(appBase, LOCATION.target, 'Supply plans', 'exactDecimal', typedDocument({
    columns: [{ label: 'Unit', format: 'shortCode' }],
    stock: 'supply',
}).document)));
const PURCHASE = {
    target: ns + 'entity.custom_supply_plans',
    label: 'Purchase',
};
const newRecord = (document = {}, on = () => appBase, readable = [PARTY, ITEM, LOCATION]) => measured(async () => {
    const typed = typedDocument(document);
    const authored = on();
    const answer = await (0, index_js_2.proposeLinkedDocument)((0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(typed)]), 'Make the record the owner asked for', {
        definition: (0, index_js_1.normalizeApplicationPackage)(authored),
        parent: LOCATION,
        readable,
    });
    strict_1.default.ok(answer.status === 'proposed', JSON.stringify(answer));
    const change = (choice) => (0, index_js_2.draftLinkedDocument)(authored, LOCATION.target, choice.label, choice.fieldType, choice.document);
    return { builder: change(typed), ai: parsed(change(answer)) };
});
const receiving = {
    columns: [],
    headerReference: PURCHASE,
};
/** One full set of choices for each stock action of the form. */
const NEW_RECORD_STOCK = {
    supply: newRecord({ stock: 'supply' }),
    demand: newRecord({ stock: 'demand' }),
    demandAndTake: newRecord({ stock: 'demandAndTake' }),
    demandAndTakeWithCost: newRecord({ stock: 'demandAndTakeWithCost' }),
    receive: newRecord({ ...receiving, stock: 'receive' }, supplied, [
        ITEM,
        PURCHASE,
    ]),
    receiveAgainstLines: newRecord({ ...receiving, stock: 'receiveAgainstLines' }, supplied, [ITEM, PURCHASE]),
    receiveAgainstSupply: newRecord({ ...receiving, stock: 'receiveAgainstSupply', enteredUnits: true }, supplied, [ITEM, PURCHASE]),
    receiveAgainstSupplyWithCost: newRecord({ ...receiving, stock: 'receiveAgainstSupplyWithCost' }, supplied, [ITEM, PURCHASE]),
    receiveWithCost: newRecord({ ...receiving, stock: 'receiveWithCost' }, supplied, [ITEM, PURCHASE]),
};
const BILLED = {
    label: 'Customer bill',
    amountLabel: 'Charge',
    prefix: 'CB',
    receipt: {
        label: 'Customer receipt',
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    },
};
const GAP_STAFF_SETTLEMENT = (fn) => `The contextual staff builder drafts this with ${fn} over its readable picker lists; the drafter has no changeSet selection for it. Follow-up: a guided selection rebuilt with ${fn}, like supplierSettlement.`;
const inOrder = (value) => JSON.parse((0, canonicalize_js_1.canonicalize)(value));
exports.MATRIX = {
    // ---------------------------------------------- Customize screen forms
    'screen addAddressField': {
        kind: 'addAddressField',
        status: {
            unmeasured: 'The screen writes the member inline; the drafter builds it with addressFieldMember.',
        },
    },
    // CODE-SCREEN-1: the form takes a drawing off; the assistant not yet.
    'screen removeCompanyRule': {
        kind: 'removeCompanyRule',
        status: { exception: true },
    },
    'screen addBoardViewRevision': {
        kind: 'addBoardViewRevision',
        status: { via: 'draftBoardRevision' },
    },
    'screen addBookingSlotTasks · exchange': {
        kind: 'addBookingSlotTasks',
        status: { via: 'draftSlotExchange' },
    },
    'screen addBookingSlotTasks · stock': {
        kind: 'addBookingSlotTasks',
        status: { via: 'draftSlotStock' },
    },
    'screen addBookingSlotTasks · tasks': {
        kind: 'addBookingSlotTasks',
        status: { via: 'draftBookingSlotTasksChoice' },
    },
    'screen declareBookingSlot': {
        kind: 'declareBookingSlot',
        status: { via: 'draftBookingSlot' },
    },
    'screen addCalculatedDisplayField': {
        kind: 'addCalculatedDisplayField',
        status: { via: 'calculatedDisplayDraft' },
    },
    'screen addCalendarViewRevision': {
        kind: 'addCalendarViewRevision',
        status: { via: 'draftCalendarRevision' },
    },
    'screen addChoice': { kind: 'addChoice', status: { member: true } },
    'screen addDateTimeField': {
        kind: 'addDateTimeField',
        status: { member: true },
    },
    'screen addDocumentField': {
        kind: 'addDocumentField',
        status: {
            unmeasured: 'The screen writes the files field inline; the drafter builds it with documentFieldMembers.',
        },
    },
    'screen addDocumentTemplateRevision': {
        kind: 'addDocumentTemplateRevision',
        status: {
            unmeasured: 'The screen builds the revision from its form (document-template-form.ts); the drafter with draftDocumentTemplate.',
        },
    },
    'screen addField': {
        kind: 'addField',
        status: measured(async () => {
            const form = {
                kind: 'addField',
                entity: ns + 'entity.location',
                field_1_label: 'Dock notes',
                field_1_type: 'text',
                field_2_label: 'Bay',
                field_2_type: 'choice',
                field_2_options: 'North, South',
            };
            const builder = (0, customize_screen_js_1.patchFromForm)(form);
            return {
                builder: parsed(builder),
                ai: await aiPatch(targetsOf(appBase), 'addField', builder),
            };
        }),
    },
    'screen addLayoutRevision': {
        kind: 'addLayoutRevision',
        status: { via: 'layoutCommand' },
    },
    // SCREENS-UPGRADE-1: “Looks and rules”; page-look.test.ts holds the parity.
    'screen addPresentationRevision': {
        kind: 'addPresentationRevision',
        status: { via: 'presentationMember' },
    },
    'screen addLink': {
        kind: 'addLink',
        status: measured(async () => {
            // A link added later to a record type you built (optional only).
            const builder = (0, customize_screen_js_1.patchFromForm)({
                kind: 'addLink',
                entity: ns + 'entity.custom_repair_estimate',
                label: 'Site contact',
                target: ns + 'entity.party',
            });
            return {
                builder: parsed(builder),
                ai: await aiPatch(linkFixture.targets, 'addLink', builder),
            };
        }),
    },
    // POSTING-RULES-3: "When <record> posts to the books" and its end draft
    // the member itself, the drafter's own input (batch-246 review L5 closed).
    'screen addPostingRule': {
        kind: 'addPostingRule',
        status: { member: true },
    },
    'screen endPostingRule': {
        kind: 'endPostingRule',
        status: { member: true },
    },
    'screen addLinkedStep': {
        kind: 'addLinkedStep',
        status: { via: 'draftLinkedStep' },
    },
    'screen addMapPlacement': {
        kind: 'addMapPlacement',
        status: {
            unmeasured: 'The screen writes the placement inline; the drafter builds it with mapPlacementMember.',
        },
    },
    'screen addMapViewRevision': {
        kind: 'addMapViewRevision',
        status: { via: 'draftMapRevision' },
    },
    'screen addMeasureRevision': {
        kind: 'addMeasureRevision',
        status: { via: 'draftMeasure' },
    },
    'screen addMetricCard': { kind: 'addMetricCard', status: { member: true } },
    'screen addPopupActionRevision': {
        kind: 'addPopupActionRevision',
        status: { via: 'popupCommand' },
    },
    'screen addRatio': {
        kind: 'addCalculatedDisplayField',
        status: {
            unmeasured: 'The screen drafts a ratio with ratioDraft; the drafter drafts calculated displays with calculatedDisplayDraft and has no ratio choice.',
        },
    },
    'screen addRecordTemplateBindingRevision': {
        kind: 'addRecordTemplateBindingRevision',
        status: { via: 'draftTemplateBinding' },
    },
    'screen addRecordType': {
        kind: 'addRecordType',
        status: measured(async () => {
            const builder = (0, customize_screen_js_1.patchFromForm)({
                kind: 'addRecordType',
                label: 'Service visit',
                companyOwnership: 'entityOwned',
                field_1_label: 'Summary',
                field_1_type: 'text',
                field_1_required: 'on',
                link_1_label: 'Customer',
                link_1_target: ns + 'entity.party',
                lines_label: 'Parts',
                line_1_label: 'Part',
                line_1_type: 'text',
                initial: 'Booked',
                state_1_label: 'Booked',
                state_2_label: 'Done',
                transition_1_label: 'Finish',
                transition_1_from: 'Booked',
                transition_1_to: 'Done',
            });
            return {
                builder: parsed(builder),
                ai: await aiPatch(targetsOf(appBase), 'addRecordType', builder),
            };
        }),
    },
    'screen addReportRevision': {
        kind: 'addReportRevision',
        status: { via: 'draftReport' },
    },
    'screen addSignatureSlot': {
        kind: 'addDocumentField',
        status: { via: 'draftSignatureSlot' },
    },
    'screen addStageTotal': {
        kind: 'addDerivedValue',
        status: { member: true },
    },
    'screen addTimeEntries': {
        kind: 'addTimeEntries',
        status: { exception: true },
    },
    // TOTALS-SHOWN-1: the same member, with where the total is shown.
    'screen addLineTotal': { kind: 'addDerivedValue', status: { member: true } },
    // LINE-HOST-1: the same member twice at most: the lines' hours, their sum.
    'screen addLineHours': { kind: 'addDerivedValue', status: { member: true } },
    'screen extendLifecycle': {
        kind: 'extendLifecycle',
        status: { member: true },
    },
    'screen showTotal': { kind: 'addDerivedValue', status: { member: true } },
    'screen addTimeTotal': { kind: 'addDerivedValue', status: { member: true } },
    'screen addMadeTotal': { kind: 'addDerivedValue', status: { member: true } },
    'screen addBookedTime': { kind: 'addDerivedValue', status: { member: true } },
    // UNIVERSAL-CALCULATIONS-1: the formula editor drafts addDerivedValue,
    // which the drafter emits directly (listed at the RATED-SOURCES-1 merge).
    'screen addFormula': { kind: 'addDerivedValue', status: { member: true } },
    'screen addTimelineViewRevision': {
        kind: 'addTimelineViewRevision',
        status: { via: 'draftTimelineViewFromInput' },
    },
    'screen addWorkPlan': {
        kind: 'addWorkPlan',
        status: { via: 'draftWorkPlan' },
    },
    'screen addValidation': {
        kind: 'addValidation',
        status: { via: 'literalValidationDraft' },
    },
    'screen addWorkLog': { kind: 'addWorkLog', status: { exception: true } },
    'screen amendSignatureConsent': {
        kind: 'amendSignatureConsent',
        status: { via: 'consentAmendMembers' },
    },
    'screen arrangeLayout': { kind: 'arrangeLayout', status: { member: true } },
    'screen bindRatePlan': {
        kind: 'bindRatePlan',
        status: { via: 'draftRatePlanBinding' },
    },
    'screen declareCustomerLink · view': {
        kind: 'declareCustomerLink',
        status: measured(async () => ({
            builder: (0, customer_link_js_1.draftCustomerLink)(linkFixture.targets.customerLinkTargets ?? [], linkFixture.view),
            ai: await aiPatch(linkFixture.targets, 'declareCustomerLink', linkFixture.view),
        })),
    },
    'screen declareCustomerLink · decide': {
        kind: 'declareCustomerLink',
        status: measured(async () => ({
            builder: (0, customer_link_js_1.draftCustomerLink)(linkFixture.targets.customerLinkTargets ?? [], linkFixture.decide),
            ai: await aiPatch(linkFixture.targets, 'declareCustomerLink', linkFixture.decide),
        })),
    },
    'screen declareCustomerLink · sign': {
        kind: 'declareCustomerLink',
        status: { via: 'draftCustomerLinkFromInput' },
    },
    'screen declareCustomerLink · submitFiles': {
        kind: 'declareCustomerLink',
        status: measured(async () => ({
            builder: (0, customer_link_js_1.draftCustomerUploadLink)(linkFixture.targets.customerUploadTargets ?? [], linkFixture.upload),
            ai: await aiPatch(linkFixture.targets, 'declareCustomerLink', linkFixture.upload),
        })),
    },
    // RESOURCE-ALLOCATION-1 (review fix): the screen's resource-plan form drafts
    // through draftResourcePlanChange, which builds on draftResourceBlock, the
    // function the drafter calls; the plan bytes are compared in
    // test/unit/resource-allocation.test.ts, not here (batch 245).
    'screen declareResourceBlock': {
        kind: 'declareResourceBlock',
        status: {
            unmeasured: 'the screen wraps draftResourceBlock in draftResourcePlanChange; the drafter calls draftResourceBlock directly',
        },
    },
    'screen declareDocumentGeneration · create': {
        kind: 'declareDocumentGeneration',
        status: measured(async () => {
            const member = (0, docgen_fixture_js_1.raiseRepairOrder)();
            const target = member.target;
            const lines = target.lines;
            const choice = {
                kind: 'declareDocumentGeneration',
                label: member.label,
                raiseFrom: member.source,
                creates: target.entity,
                backLink: target.backLink,
                copy: target.header,
                ...(lines && {
                    copyLines: { from: lines.from, to: lines.to, copy: lines.map },
                }),
                repeat: target.repeat,
            };
            const targets = targetsOf(appliedOver(appBase, (0, docgen_fixture_js_1.docgenTypes)()));
            return {
                builder: (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations ?? [], choice),
                ai: await aiPatch(targets, 'declareDocumentGeneration', choice),
            };
        }),
    },
    'screen declareDocumentGeneration · bill': {
        kind: 'declareDocumentGeneration',
        status: measured(async () => {
            const { targets, key } = billingFixture();
            return {
                builder: (0, index_js_2.draftLineBilling)(targets.lineBilling ?? [], key, 'Bill lines')
                    .member,
                ai: await aiPatch(targets, 'declareDocumentGeneration', {
                    kind: 'declareDocumentGeneration',
                    label: 'Bill lines',
                    billMapping: key,
                }),
            };
        }),
    },
    // RATED-SOURCES-1: the collect form and the drafter's collect choice.
    'screen declareDocumentGeneration · collect': {
        kind: 'declareDocumentGeneration',
        status: measured(async () => {
            const targets = targetsOf(appliedOver(appBase, ...(0, billable_fixture_js_1.billableTypes)(), (0, rated_fixture_js_1.ratedTypes)(), (0, rated_fixture_js_1.ratedLinkedTypes)(), (0, rated_fixture_js_1.ratedFormulas)()));
            const collect = {
                invoice: rated_fixture_js_1.RATED.invoice,
                period: {
                    from: rated_fixture_js_1.RATED.field('invoice_period_from'),
                    to: rated_fixture_js_1.RATED.field('invoice_period_to'),
                },
                sources: (0, rated_fixture_js_1.ratedSources)(),
            };
            return {
                builder: (0, collect_draft_js_1.draftCollect)(targets.collect ?? [], 'Collect billable', collect),
                ai: await aiPatch(targets, 'declareDocumentGeneration', {
                    kind: 'declareDocumentGeneration',
                    label: 'Collect billable',
                    collect,
                }),
            };
        }),
    },
    // HOURS-TO-BILL-1: the clocked-time form and the drafter's time choice.
    'screen declareDocumentGeneration · time': {
        kind: 'declareDocumentGeneration',
        status: measured(async () => {
            const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS);
            const targets = targetsOf(authored);
            const target = targets.timeBilling?.find((t) => t.states.length > 3);
            strict_1.default.ok(target);
            const form = {
                timeMapping: target.mapping,
                timeRate: target.rates[0].id,
                timeRounding: 'quarterHourUp',
                timeDetail: 'person',
                timeDescribe: target.describe[0].id,
                timeApproved3: target.states[3].id,
            };
            return {
                builder: (0, time_billing_draft_js_1.draftTimeBilling)(targets.timeBilling ?? [], 'Bill time', (0, customize_time_billing_form_js_1.timeBillingSubmission)(form)),
                ai: await aiPatch(targets, 'declareDocumentGeneration', {
                    kind: 'declareDocumentGeneration',
                    label: 'Bill time',
                    time: {
                        mapping: target.mapping,
                        rate: target.rates[0].id,
                        rounding: 'quarterHourUp',
                        detail: 'person',
                        describe: target.describe[0].id,
                        approvedStates: [target.states[3].id],
                    },
                }),
            };
        }),
    },
    'screen declareJournalCostObject': {
        kind: 'declareJournalCostObject',
        status: { member: true },
    },
    'screen declareLineFill': {
        kind: 'declareLineFill',
        status: {
            unmeasured: 'The screen drafts a fill with lineFillSubmission over one listed offer; the drafter with lineFillMember over the same offers.',
        },
    },
    'screen declareLineStock': {
        kind: 'declareLineStock',
        status: { via: 'draftLineStock' },
    },
    // MOVE-KIND-1: "What a move means" drafts an extendLifecycle meaning;
    // the drafter proposes the same member with the same labels.
    // SALES-TAX-T3A: the form makes one member for the invoice and one for each
    // credit; the drafter emits the same members in one change set.
    'screen declareDocumentTax': {
        kind: 'declareDocumentTax',
        status: { member: true },
    },
    'screen declareMoveKinds': {
        kind: 'extendLifecycle',
        status: measured(async () => {
            const targets = linkFixture.targets;
            const builder = (0, index_js_2.draftMoveKinds)(targets.moveKinds ?? [], ns + 'entity.custom_repair_estimate', ['Turn down']);
            return {
                builder: parsed(builder),
                ai: await aiPatch(targets, 'extendLifecycle', builder),
            };
        }),
    },
    // GREEN-TAG-1: "Where <record> can be edited" drafts an extendLifecycle
    // with editableIn; the drafter proposes the same member.
    'screen openEditStages': {
        kind: 'extendLifecycle',
        status: measured(async () => {
            const targets = targetsOf(appliedOver(appBase, (0, line_stock_fixture_js_1.hostChange)()));
            const [target] = targets.editStages ?? [];
            const builder = (0, index_js_2.draftEditStages)(targets.editStages ?? [], target.entity, target.stages.slice(0, 1));
            return {
                builder: parsed(builder),
                ai: await aiPatch(targets, 'extendLifecycle', builder),
            };
        }),
    },
    // HOLD-EDIT-1: "How <record> holds stock" drafts an extendLifecycle with
    // stock; the drafter proposes the same member with the same labels.
    'screen editLineStock': {
        kind: 'extendLifecycle',
        status: measured(async () => {
            const authored = appliedOver(appBase, (0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
                take: {
                    when: 'button',
                    inStates: [ns + 'state.custom_repair_order_parts_used'],
                },
                hold: {
                    on: [ns + 'operation.custom_repair_order_action_parts_used'],
                    releaseOn: [
                        ns + 'operation.custom_repair_order_action_cancel',
                        ns + 'operation.custom_repair_order_action_invoice',
                    ],
                },
            }));
            const targets = targetsOf(authored);
            const [target] = targets.lineStockEdits ?? [];
            const shown = Object.fromEntries(target.moves.map((m) => [m.label, m.does]));
            const builder = (0, index_js_2.draftLineStockEdit)(targets.lineStockEdits ?? [], {
                lines: target.lines,
                moves: { ...shown, Reopen: 'releases' },
                shown,
            });
            return {
                builder: parsed(builder),
                ai: await aiPatch(targets, 'extendLifecycle', builder),
            };
        }),
    },
    'screen declareOpenItemPosting': {
        kind: 'declareOpenItemPosting',
        status: {
            unmeasured: 'The screen writes the member inline; the drafter converts its own OpenItemPostingChoiceSchema.',
        },
    },
    'screen declareStructure': {
        kind: 'declareStructure',
        status: { member: true },
    },
    'screen extendRecordType': { kind: 'addLineTable', status: { member: true } },
    'screen guardMove': {
        kind: 'guardMove',
        status: {
            unmeasured: 'The screen builds the guard inline from the listed move and stages; the drafter with guardMoveMember.',
        },
    },
    'screen limitBookingStates': {
        kind: 'limitBookingStates',
        status: { via: 'draftBookingStates' },
    },
    'screen narrowPermission': {
        kind: 'narrowPermission',
        status: { member: true },
    },
    'screen retireDocumentTemplate': {
        kind: 'retireDocumentTemplate',
        status: {
            unmeasured: 'The screen writes the retirement inline; the drafter with draftDocumentTemplateRetirement.',
        },
    },
    'screen retireSignatureSlot': {
        kind: 'retireSignatureSlot',
        status: { exception: true },
    },
    'screen saveListView': { kind: 'saveListView', status: { member: true } },
    // SANDBOXED-LOGIC-1: the calculation form and the drafter emit the same
    // bytes. COMPANY-RULES-1: both through the calculation's schema, which knows
    // no company rule, so the drafter's input is not the member's own schema.
    'screen saveLogicBlock': {
        kind: 'saveLogicBlock',
        status: {
            measured: async () => ({
                // Canonical key order, as the change is recorded.
                builder: inOrder((0, logic_block_draft_js_1.logicBlockFromForm)((0, logic_block_draft_js_1.logicBlockForm)(logic_block_fixture_js_1.RENTAL_CHARGE))),
                ai: parsed(inOrder(await aiPatch(linkFixture.targets, 'saveLogicBlock', {
                    kind: 'saveLogicBlock',
                    block: logic_block_fixture_js_1.RENTAL_CHARGE,
                }))),
            }),
        },
    },
    // CODE-FLOW-1: the screen takes one off; only the assistant writes a body.
    'screen saveWorkflow': {
        kind: 'saveWorkflow',
        status: {
            measured: async () => ({
                builder: (0, customize_screen_js_1.patchFromForm)({
                    kind: 'saveWorkflow',
                    action: 'draft',
                    takeOff: 'asks-first',
                }),
                ai: await aiPatch({
                    ...targetsOf(appBase),
                    workflowSdk: '/** none */',
                    workflowIds: ['asks-first'],
                }, 'saveWorkflow', {
                    kind: 'saveWorkflow',
                    workflow: { workflowId: 'asks-first', takenOff: true },
                }),
            }),
        },
    },
    'screen setTimeClockRules': {
        kind: 'setTimeClockRules',
        status: { exception: true },
    },
    'screen unNarrowPermission': {
        kind: 'unNarrowPermission',
        status: { member: true },
    },
    // ------------------------------------------- the contextual staff builder
    ...Object.fromEntries(record_members_js_1.STAFF_FIELD_TYPES.map((type) => [
        `staff field · ${type}`,
        {
            kind: 'addField',
            status: measured(async () => {
                // The staff preview's own plain-field member (staff-field-preview.ts).
                const builder = {
                    kind: 'addField',
                    entity: ns + 'entity.location',
                    field: { type, label: 'Gate code' },
                    screens: 'record',
                };
                strict_1.default.ok(STAFF.includes("screens: 'record'"));
                return {
                    builder: parsed(builder),
                    ai: await aiPatch(targetsOf(appBase), 'addField', builder),
                };
            }),
        },
    ])),
    'staff document · lines': {
        kind: 'changeSet',
        status: newRecord(),
    },
    ...Object.fromEntries(record_members_js_1.STAFF_STOCK_PLANS.map((plan) => [
        `staff document · stock ${plan}`,
        { kind: 'changeSet', status: NEW_RECORD_STOCK[plan] },
    ])),
    'staff document · invoice': {
        kind: 'changeSet',
        status: newRecord({ stock: 'demandAndTakeWithCost', invoice: BILLED }),
    },
    'staff document · stockLimitLabel': {
        kind: 'changeSet',
        status: newRecord({ stock: 'demandAndTake', stockLimitLabel: 'Per slip' }),
    },
    'staff document · progressLabel': {
        kind: 'changeSet',
        status: newRecord({
            stock: 'supply',
            progressLabel: 'Confirmations',
            progressBaseUnit: true,
            progressRateLabel: 'Quoted rate',
        }),
    },
    // UNIT-STOCK-2: the assistant drafts the same members, each read over the
    // ones before it, so one request makes the whole design.
    'staff booking': {
        kind: 'changeSet',
        status: measured(async () => {
            const design = (0, index_js_2.draftStockedBooking)(appBase, 'Visit', {
                record: 'Tool',
                itemLink: 'Stock item',
                homeLink: 'Kept at',
                outLink: 'Out at',
                lateDays: 3,
            });
            strict_1.default.ok(design?.kind === 'changeSet');
            const [tool, item, home, out, visit] = design.patches;
            const slotId = `${ns}slot.custom_visit_tool`;
            const link = (name) => `${ns}relation.custom_tool_${name}`;
            return {
                builder: parsed(design),
                ai: await aiPatch(targetsOf(appBase), 'changeSet', {
                    kind: 'changeSet',
                    patches: [
                        tool,
                        item,
                        home,
                        out,
                        visit,
                        {
                            kind: 'declareBookableResource',
                            bookableResource: {
                                action: 'declare',
                                entityId: `${ns}entity.custom_tool`,
                            },
                        },
                        {
                            kind: 'declareBookingSlot',
                            bookingSlot: {
                                action: 'declare',
                                ownerEntityId: `${ns}entity.custom_visit`,
                                resourceEntityId: `${ns}entity.custom_tool`,
                                role: 'tool',
                                roleLabel: 'Tool',
                                fulfilment: 'tracked',
                                maxBackdateDays: 3,
                            },
                        },
                        {
                            kind: 'addBookingSlotTasks',
                            bookingSlotTasks: {
                                action: 'linkStock',
                                slotId,
                                item: link('stock_item'),
                                location: link('kept_at'),
                                outLocation: link('out_at'),
                            },
                        },
                    ],
                }, (0, index_js_1.normalizeApplicationPackage)(appBase)),
            };
        }),
    },
    'staff document · openApproval': {
        kind: 'requireApproval',
        status: newRecord({ stock: 'demandAndTake', openApproval: true }),
    },
    'staff document · recordCost': {
        kind: 'declareJournalCostObject',
        status: newRecord({ stock: 'demandAndTakeWithCost', recordCost: true }),
    },
    // Every box, the invoice and its payment together. Time entries stay one of
    // the frozen exceptions for a record type that already exists.
    'staff document · timeEntries': {
        kind: 'addTimeEntries',
        status: newRecord({
            stock: 'demandAndTakeWithCost',
            openApproval: true,
            recordCost: true,
            timeEntries: true,
            invoice: BILLED,
        }),
    },
    'staff charge': {
        kind: 'declareDocumentMatch',
        status: { gap: GAP_STAFF_SETTLEMENT('draftChargeRecord') },
    },
    'staff chargeWithReceipt': {
        kind: 'declareOpenItemApplication',
        status: { gap: GAP_STAFF_SETTLEMENT('draftReceiptPayable') },
    },
    'staff chain': {
        kind: 'changeSet',
        status: { gap: GAP_STAFF_SETTLEMENT('draftProgressChain') },
    },
    'staff receipt': {
        kind: 'declareOpenItemApplication',
        status: { gap: GAP_STAFF_SETTLEMENT('draftSettlement') },
    },
    'staff payable': {
        kind: 'changeSet',
        status: { via: 'draftSupplierSettlement' },
    },
    // BUILDER-EXISTING-1: "Add to <record type>"; bytes compared in
    // record-additions.test.ts.
    'staff additions': {
        kind: 'changeSet',
        status: { via: 'draftRecordAdditions' },
    },
    'staff refund': {
        kind: 'changeSet',
        status: { via: 'customerCreditRefundPreview' },
    },
    ...Object.fromEntries(APPROVAL_SETTINGS.map((setting) => [
        `staff approval · ${setting}`,
        {
            kind: 'requireApproval',
            status: measured(async () => approvalPair(setting)),
        },
    ])),
    // ------------------------------------------------------- report page
    'report draftReport': {
        kind: 'addReportRevision',
        status: { via: 'draftReport' },
    },
    'contract addDocumentTemplateRevision': {
        kind: 'addDocumentTemplateRevision',
        status: measured(contractFixture.addDocumentTemplateRevision),
    },
    'contract addDocumentField': {
        kind: 'addDocumentField',
        status: measured(contractFixture.addDocumentField),
    },
    'contract declareCustomerLink': {
        kind: 'declareCustomerLink',
        status: measured(contractFixture.declareCustomerLink),
    },
    'contract guardMove': {
        kind: 'guardMove',
        status: measured(contractFixture.guardMove),
    },
    'report draftMeasure': {
        kind: 'addMeasureRevision',
        status: { via: 'draftMeasure' },
    },
};
/**
 * Patch kinds no builder form drafts (AI drafting or the typed change only),
 * so the matrix has no builder variation for them.
 */
const NO_BUILDER_FORM = [
    'declareResourceEligibility',
    'declareBookingClass',
    'addRatePlanVersion',
    'declareItemFlow',
    'addUploadCategory',
    'addCalendarResourceRowsRevision',
    'declareBookingSet',
    // MOVE-IN-1: the declarative descriptor form; parity is asserted in
    // opening-bills-customize.test.ts.
    'declareOpenItemCarryIn',
    // CUSTOMER-TERMS-1: the same form; parity in declare-due-terms-customize.
    'declareDueTerms',
    // ROLE-PUBLISH-SIGNED-1: the staff role composer (staff-role-draft.ts) is
    // outside the enumerated builder option sets (batch 245).
    'saveStaffRole',
    // LABOUR-COST-1: its form is the declarative descriptor form
    // (renderChangeKindForm), which proposes through changeKindMembers, the
    // drafter's own conversion; form-drafter parity is asserted in
    // declare-permission-by-name-customize.test.ts.
    'declarePermissionByName',
    // FREIGHT-COST-1: the same declarative descriptor form; form-drafter parity
    // is asserted in declare-stock-costs-customize.test.ts.
    'declareStockCosts',
    // REPEAT-BILL-1: the same declarative descriptor form; form-drafter parity
    // is asserted in declare-prepared-bills-customize.test.ts.
    'declarePreparedBills',
    // BUY-FROM-LIST-1: the same form; parity is asserted in
    // declare-buying-orders-customize.test.ts and case BL01.
    'declareBuyingOrders',
    // SALES-TAX-T7A: the same form; parity is asserted in
    // declare-journal-tax-customize.test.ts.
    'declareJournalTax',
    // SHOP-RESULT-1A: the same form; parity is asserted in
    // declare-result-mark-customize.test.ts.
    'declareResultMark',
    // BOOKS-MONTH-1: the same form; parity is asserted in
    // declare-monthly-books-customize.test.ts.
    'declareMonthlyBooks',
    // INTERCO-BILL-1: the same form; parity is asserted in
    // declare-own-company-bills-customize.test.ts.
    'declareOwnCompanyBills',
    // SMALL-GAPS-271: the same form; parity is asserted in
    // declare-ordered-cost-customize.test.ts and case OC01.
    'declareOrderedCost',
    // MADE-PLAN-1: the same form; parity is asserted in
    // declare-made-plan-customize.test.ts and case MP01.
    'declareMadePlan',
    // declare-cost-plan-customize.test.ts and case CP01.
    'declareCostPlan',
    // LABOUR-COST-2: the same declarative descriptor form; form-drafter parity
    // is asserted in declare-labour-cost-customize.test.ts.
    'declareLabourCost',
    // MADE-COST-1: the same declarative descriptor form; form-drafter parity
    // is asserted in gathered-cost.test.ts.
    'declareCostLines',
    // SERVICE-DUE-1: the same declarative descriptor form, linked from the
    // Customize page; parity is asserted in due-again-customize.test.ts.
    'addMeterReading',
    'declareDue',
    'declareFollower',
    // LOOKUP-KEEP-1: the same form, linked from the Customize page; parity is
    // asserted in starting-values.test.ts.
    'declareStartingValue',
    // JOB-RIGHT-1: the same form, linked from the Customize page; parity is
    // asserted in kept-records.test.ts.
    'declareKeptWhile',
    'declareKeptLinks',
    // LINK-SET-LATER S3: the same form, linked from the Customize page; parity is
    // asserted in link-later.test.ts.
    'declareLinkLater',
    // HISTORY-1: the same form, linked from the Customize page; parity is
    // asserted in declare-change-history-customize.test.ts.
    'declareChangeHistory',
    // GOING-OUT-1: the same; parity is asserted in
    // declare-far-dates-customize.test.ts.
    'declareFarDates',
    // IMPORT-FILE-1: the same form, linked from the Customize page; parity is
    // asserted in declare-file-import-customize.test.ts.
    'declareFileImport',
    // SCAN-1: the same form; parity is asserted in
    // declare-record-codes-customize.test.ts.
    'declareRecordCodes',
    // BUDGET-CHARTS-1: the same form, linked from the Customize page; parity is
    // asserted in declare-budget-customize.test.ts.
    'declareBudget',
    // NUMBER-OWN-1: the same form, linked from the Customize page; parity is
    // asserted in declare-numbering-customize.test.ts and case NB01.
    'declareNumbering',
    // READ-SCOPE-1: the same form, linked from the Customize page; parity is
    // asserted in role-reads.test.ts.
    'declareRoleReads',
    // FIRST-PAGE-1: the same form, linked from the Customize page; parity is
    // asserted in first-page-customize.test.ts.
    'declareFirstPage',
    // SCREENS-UPGRADE-1: and in declare-company-look-customize.test.ts.
    'declareCompanyLook',
    'declareStepDeadline',
    // CLOCK-FIX-1: the same form, linked from the Customize page; parity is
    // asserted in declare-clock-stages-customize.test.ts.
    'declareClockStages',
    'declareClockStart',
    // TIME-RULES-1: and in clock-asks.test.ts.
    'declareClockAsks',
    // And in time-corrections.test.ts.
    'declareTimeCorrections',
    // And in day-clock.test.ts.
    'declareDayClock',
    // MONEY-ASKS-1: and in declare-held-money-customize.test.ts.
    'declareHeldMoney',
    // SEND-MAIL-1: the same declarative descriptor form; form-drafter parity is
    // asserted in declare-document-email-customize.test.ts and case EM01.
    'declareDocumentEmail',
];
/** Kinds the screen drafts only as members of another form's change set. */
const INSIDE_FORMS = [
    'declareLifecycle', // addRecordType / extendRecordType
    'declareBookableResource', // declareBookingSlot, for a type no role books yet
    'declareOpenItem', // the contextual staff builder's invoice
];
// ----------------------------------------------------------------- tests
const statusOf = (v) => Object.keys(v.status)[0];
const named = (status) => Object.entries(exports.MATRIX).filter(([, v]) => statusOf(v) === status);
(0, node_test_1.default)('the matrix lists exactly the variations the builder can produce (none dropped, none invented)', () => {
    const expected = expectedKeys();
    const listed = Object.keys(exports.MATRIX).sort();
    const dropped = expected.filter((key) => !listed.includes(key));
    const invented = listed.filter((key) => !expected.includes(key));
    strict_1.default.deepEqual(dropped, [], 'variation dropped from the matrix');
    strict_1.default.deepEqual(invented, [], 'variation the builder does not produce');
});
(0, node_test_1.default)('every change kind is in the matrix, a no-builder kind, or a frozen exception', () => {
    const covered = new Set([
        ...Object.values(exports.MATRIX).map((v) => v.kind),
        ...NO_BUILDER_FORM,
        ...INSIDE_FORMS,
        ...Object.keys(index_js_2.DRAFTER_EXCEPTIONS),
        'changeSet',
    ]);
    const missing = index_js_2.CUSTOMIZATION_PATCH_KINDS.filter((k) => !covered.has(k));
    strict_1.default.deepEqual(missing, []);
});
(0, node_test_1.default)('the six drafter exceptions are frozen, and the matrix exceptions are among them', () => {
    strict_1.default.deepEqual(Object.keys(index_js_2.DRAFTER_EXCEPTIONS).sort(), [
        'addTimeEntries',
        'addWorkLog',
        'declareItemFlow',
        // COMPANY-RULES-1: until slice 4 the platform team takes a rule off.
        'removeCompanyRule',
        'retireSignatureSlot',
        'setTimeClockRules',
    ]);
    for (const [key, v] of named('exception'))
        strict_1.default.ok(v.kind in index_js_2.DRAFTER_EXCEPTIONS, key);
});
(0, node_test_1.default)('a "via" row: the drafter path calls the builder\'s own function', () => {
    // CHANGE-KIND-SCAFFOLD-1: the drafter converts a descriptor kind (board,
    // calendar, resource rows, timeline, booking set) through that kind's own
    // descriptor, so the descriptors are part of the drafter path.
    strict_1.default.match(DRAFTER, /\bchangeKindDescriptor\(kindOf\(input\)\)\?\.drafter\.toMembers\b/u);
    const descriptors = (0, node_fs_1.readdirSync)(CHANGE_KINDS_DIR)
        .filter((name) => name.endsWith('.ts'))
        .sort()
        .map((name) => read(`${CHANGE_KINDS_DIR}/${name}`))
        .join('\n');
    const sources = DRAFTER +
        descriptors +
        read('packages/customization/src/customer-link.ts') +
        read('packages/customization/src/timeline-view-revision.ts');
    for (const [key, v] of named('via')) {
        const fn = v.status.via;
        const call = new RegExp(`(?<!function )\\b${fn}\\(`, 'u');
        strict_1.default.ok(call.test(sources), `${key}: the drafter never calls ${fn}`);
        strict_1.default.ok(call.test(SCREEN + STAFF + REPORT + LOOKS) ||
            // The drafter's own entry for the screen's two link builders.
            fn === 'draftCustomerLinkFromInput' ||
            // The timeline drafter fills defaults, then calls the screen's builder.
            fn === 'draftTimelineViewFromInput' ||
            // Both consent paths build the amendment with the same core.
            fn === 'consentAmendMembers', `${key}: the builder never calls ${fn}`);
    }
});
(0, node_test_1.default)('a "member" row: the drafter input is the patch member schema itself', () => {
    for (const [key, v] of named('member')) {
        const spec = index_js_2.DRAFTER_KINDS[v.kind];
        strict_1.default.ok(spec, `${key}: ${v.kind} is not drafted`);
        strict_1.default.equal(spec.input, index_js_2.CUSTOMIZATION_MEMBER_SCHEMAS[v.kind], `${key}: ${v.kind} is drafted through its own conversion`);
    }
});
for (const [key, v] of named('measured'))
    (0, node_test_1.default)(`measured: ${key} — the builder and the drafter produce the same bytes`, async () => {
        const { builder, ai } = await v.status.measured();
        strict_1.default.equal(bytes(ai), bytes(parsed(builder)));
    });
(0, node_test_1.default)('the drafter prompt lists the billing and Request files choices it now drafts', () => {
    const prompt = (0, index_js_2.draftingSystemPrompt)(linkFixture.targets);
    strict_1.default.match(prompt, /Files a contact can be asked to upload/u);
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)(billingFixture().targets), /Billing buttons that draft a separate invoice/u);
});
(0, node_test_1.default)('the counted gaps and unmeasured rows (closing one is a one-line status change)', () => {
    const gaps = named('gap').map(([key]) => key);
    const unmeasured = named('unmeasured').map(([key]) => key);
    console.log(`parity matrix: ${String(Object.keys(exports.MATRIX).length)} variations; ` +
        ['measured', 'via', 'member', 'unmeasured', 'gap', 'exception']
            .map((s) => `${s} ${String(named(s).length)}`)
            .join(', '));
    // AI-NEW-RECORD-1 closed the twelve of "New record with lines".
    strict_1.default.deepEqual(gaps, [
        'staff charge',
        'staff chargeWithReceipt',
        'staff chain',
        'staff receipt',
    ]);
    strict_1.default.equal(gaps.length, 4);
    // Batch 245: + 'screen declareResourceBlock' (RESOURCE-ALLOCATION-1).
    strict_1.default.equal(unmeasured.length, 10);
});
