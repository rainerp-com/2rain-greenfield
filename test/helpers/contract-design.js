"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishContractDesign = exports.CONTRACT_PERMISSIONS = exports.CONTRACT = void 0;
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const id = (suffix) => 'northstar.app:' + suffix;
/**
 * SIGN-HOSTED-PROOF-1. A record type with a customer, a printed document, a
 * signature slot on that document and the link that asks for the signature,
 * all ordinary Customize changes. The names are the test's own.
 */
exports.CONTRACT = Object.freeze({
    type: 'Service Agreement',
    local: 'custom_service_agreement',
    recipient: 'Customer',
    template: 'Agreement sheet',
    slot: 'Customer signature',
    link: 'Sign service agreement',
    consent: {
        title: 'Agreement to these terms',
        text: 'By typing my name and pressing Sign I agree to the attached service agreement.',
    },
});
const field = (name) => id(`field.${exports.CONTRACT.local}_${name}`);
/** What the owner's seat holds once this design is live (DOC-GRANTS-1). */
exports.CONTRACT_PERMISSIONS = [
    ...['view', 'download', 'upload'].map((action) => [
        'northstar.documents:permission.' + action,
        'northstar.documents:resource.attachments',
    ]),
    [
        id('permission.document_attach_' + exports.CONTRACT.local),
        id('entity.' + exports.CONTRACT.local),
    ],
    ...['issue', 'enroll'].map((action) => [
        'northstar.contacts:permission.' + action,
        'northstar.contacts:resource.links',
    ]),
    ...[field('name'), field('terms'), id('field.legal_entity_name')].map((disclosed) => [
        disclosed.replace(':field.', ':permission.customer_disclose_'),
        disclosed,
    ]),
];
/** Publish the design through the installer's Customize service. */
const publishContractDesign = (debts, installed) => (0, from_blank_debts_js_1.servicePublishesSigningDesign)(debts, async () => {
    // As the staff fixture's installer-owned writer opens it: no demo identity,
    // so the staff realm can still be bootstrapped afterwards.
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
    const customize = await (0, customization_service_js_1.openCustomizationService)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, authored.package.packageId),
        firstPartyAuthored: authored,
        compiledApplication: installed.compiled,
        databaseUrl: installed.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    try {
        const live = async (change) => {
            const draft = await customize.service.draft(change, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            await customize.service.approve(draft.patchId);
            await customize.service.activate(draft.patchId);
        };
        const entity = id('entity.' + exports.CONTRACT.local);
        const relation = id(`relation.${exports.CONTRACT.local}_customer`);
        const templateId = id(`template.${exports.CONTRACT.local}_sheet`);
        const revisionId = id(`revision.${exports.CONTRACT.local}_sheet_1`);
        const slotId = field('customer_signature');
        await live({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: exports.CONTRACT.type,
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text', required: true },
                        { label: 'Terms', type: 'text', required: true },
                    ],
                },
                {
                    kind: 'addLink',
                    entity,
                    target: id('entity.party'),
                    label: exports.CONTRACT.recipient,
                    recipientScope: 'tenantShared',
                    required: false,
                },
                {
                    kind: 'addDocumentTemplateRevision',
                    schemaVersion: 'northstar.document-template-revision/v1',
                    templateId,
                    revisionId,
                    previousRevisionId: null,
                    entityId: entity,
                    label: exports.CONTRACT.template,
                    documentKind: 'contract',
                    headerQueryId: id(`query.${exports.CONTRACT.local}_get`),
                    identityFieldId: field('name'),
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
                        { kind: 'heading', text: exports.CONTRACT.type },
                        { kind: 'field', label: 'Agreement', fieldId: field('name') },
                        { kind: 'field', label: 'Terms', fieldId: field('terms') },
                    ],
                    pageNumbers: true,
                },
                {
                    kind: 'addDocumentField',
                    schemaVersion: 'northstar.document-field/v1',
                    type: 'signature',
                    entityId: entity,
                    fieldId: slotId,
                    label: exports.CONTRACT.slot,
                    source: { kind: 'template', templateId },
                    consent: {
                        consentId: id('consent.' + exports.CONTRACT.local),
                        revision: 1,
                        locale: 'en-CA',
                        ...exports.CONTRACT.consent,
                    },
                    order: 'sequential',
                    signers: [
                        {
                            position: 1,
                            roleId: id('signer.customer'),
                            label: exports.CONTRACT.recipient,
                            party: { kind: 'contact', relationId: relation },
                            capacityLabel: 'Authorized representative',
                        },
                    ],
                    completion: { kind: 'none' },
                },
            ],
        });
        await live((0, customer_link_js_1.draftCustomerLink)((await customize.service.targets()).customerLinkTargets ?? [], {
            kind: 'declareCustomerLink',
            revisionId,
            label: exports.CONTRACT.link,
            contactRelationId: relation,
            maximumLifetimeHours: 2,
            signatureFieldId: slotId,
        }));
    }
    finally {
        await customize.close();
    }
});
exports.publishContractDesign = publishContractDesign;
