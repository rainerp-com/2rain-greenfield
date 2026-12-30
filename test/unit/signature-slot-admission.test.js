"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X14 slice 4a-1: the signature slot (inline consent, one contact signer, a
 * generated template as the exact bytes) and the Sign link purpose. Built
 * through Customize patches for several businesses; the compiler admits only
 * the 4a-1 subset and says "not yet" for wider shapes.
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const documents_js_1 = require("../../packages/canonical-model/src/documents.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const documents_js_2 = require("../../packages/compiler/src/documents.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const id = (suffix) => 'northstar.app:' + suffix;
const consentText = 'By typing my name and pressing Sign I agree to the attached document.';
const businesses = [
    {
        business: 'rental and repair',
        type: 'custom_rental_agreement',
        label: 'Rental agreement',
        recipient: 'Renter',
        slot: 'Customer signature',
    },
    {
        business: 'fabrication',
        type: 'custom_drawing_package',
        label: 'Drawing package',
        recipient: 'Approver',
        slot: 'Approver signature',
    },
    {
        business: 'handyman',
        type: 'custom_change_order',
        label: 'Change order',
        recipient: 'Homeowner',
        slot: 'Homeowner signature',
    },
];
function slotPatch(c, overrides = {}) {
    return {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'signature',
        entityId: id('entity.' + c.type),
        fieldId: id('field.' + c.type + '_signature'),
        label: c.slot,
        source: { kind: 'template', templateId: id('template.' + c.type) },
        consent: {
            consentId: id('consent.' + c.type),
            revision: 1,
            locale: 'en-CA',
            title: c.label + ' consent',
            text: consentText,
        },
        order: 'sequential',
        signers: [
            {
                position: 1,
                roleId: id('signer.' + c.type + '_customer'),
                label: c.recipient,
                party: {
                    kind: 'contact',
                    relationId: id('relation.' + c.type + '_' + c.recipient.toLowerCase()),
                },
                capacityLabel: 'Authorized representative',
            },
        ],
        completion: { kind: 'none' },
        ...overrides,
    };
}
function templatePatch(c, suffix = '') {
    return {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.' + c.type + suffix),
        revisionId: id('revision.' + c.type + suffix + '_1'),
        previousRevisionId: null,
        entityId: id('entity.' + c.type),
        label: c.label + suffix,
        documentKind: 'workOrder',
        headerQueryId: id('query.' + c.type + '_get'),
        identityFieldId: id('field.' + c.type + '_name'),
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
            { kind: 'heading', text: c.label },
            {
                kind: 'field',
                label: 'Reference',
                fieldId: id('field.' + c.type + '_name'),
            },
        ],
        pageNumbers: true,
    };
}
/** The record type, two contact links and a template, through Customize. */
function recordWithTemplate(c) {
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (change) => {
        const result = (0, index_js_2.applyCustomizationPatches)(authored, [
            index_js_2.CustomizationPatchSchema.parse(change),
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
        authored = result.authored;
    };
    apply({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: c.label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: id('entity.' + c.type),
                target: id('entity.party'),
                recipientScope: 'tenantShared',
                label: c.recipient,
                required: false,
            },
            {
                kind: 'addLink',
                entity: id('entity.' + c.type),
                target: id('entity.party'),
                recipientScope: 'tenantShared',
                label: 'Billing contact',
                required: false,
            },
        ],
    });
    apply(templatePatch(c));
    return {
        get authored() {
            return authored;
        },
        apply,
    };
}
const documentsOf = (normalized) => {
    const result = (0, documents_js_2.compileDocuments)(normalized);
    strict_1.default.ok(result && 'payload' in result, JSON.stringify(result));
    return result.payload;
};
const refusalOf = (normalized) => {
    const result = (0, documents_js_2.compileDocuments)(normalized);
    return result && 'message' in result ? String(result.message) : null;
};
for (const c of businesses) {
    (0, node_test_1.default)(`${c.business}: Customize declares a signature slot and a sign link`, () => {
        const record = recordWithTemplate(c);
        const slot = slotPatch(c);
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(slot).status, 'parsed');
        record.apply(slot);
        const stored = record.authored.documentFields.find((f) => f.fieldId === slot.fieldId);
        strict_1.default.equal(stored.schemaVersion, 'v6');
        strict_1.default.equal(stored.type, 'signature');
        const normalized = (0, index_js_1.normalizeApplicationPackage)(record.authored);
        const payload = documentsOf(normalized);
        strict_1.default.ok(payload.fields.some((f) => f.fieldId === slot.fieldId));
        strict_1.default.equal(payload.customerLinks, undefined);
        const offers = (0, index_js_2.customizationTargets)(normalized);
        const target = offers.customerLinkTargets?.find((t) => t.revisionId === id('revision.' + c.type + '_1'));
        strict_1.default.deepEqual(target?.signatureSlots, [
            { fieldId: slot.fieldId, label: c.slot },
        ]);
        // File consumers never see the slot.
        strict_1.default.ok(!(offers.documentFields ?? []).some((f) => f.fieldId === slot.fieldId));
        const choice = {
            kind: 'declareCustomerLink',
            label: c.label + ' signature',
            revisionId: id('revision.' + c.type + '_1'),
            contactRelationId: id('relation.' + c.type + '_' + c.recipient.toLowerCase()),
            maximumLifetimeHours: 8,
            signatureFieldId: slot.fieldId,
        };
        const link = (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], choice);
        strict_1.default.deepEqual(link.purpose, {
            kind: 'sign',
            templateId: id('template.' + c.type),
            revisionId: id('revision.' + c.type + '_1'),
            disclosedFieldIds: target.fields.map((f) => f.id),
            includeCompanyName: true,
            fieldId: slot.fieldId,
            position: 1,
        });
        strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
            ...choice,
            signatureFieldId: id('field.unlisted'),
        }), /signature slot listed/);
        strict_1.default.throws(() => (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
            ...choice,
            approveOperationId: id('operation.a'),
            declineOperationId: id('operation.b'),
        }));
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(link).status, 'parsed');
        record.apply(link);
        const signed = documentsOf((0, index_js_1.normalizeApplicationPackage)(record.authored));
        strict_1.default.deepEqual(signed.contactTasks?.find((t) => t.definitionId === link.definitionId)
            ?.primaryAction, { slot: 'primaryAction', operation: 'signIssuedVersion' });
    });
}
/** Rental agreement with the slot and its sign link, normalized. */
function signedRental() {
    const c = businesses[0];
    const record = recordWithTemplate(c);
    record.apply(slotPatch(c));
    const offers = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(record.authored));
    const link = (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        label: 'Sign the agreement',
        revisionId: id('revision.' + c.type + '_1'),
        contactRelationId: id('relation.' + c.type + '_renter'),
        maximumLifetimeHours: 8,
        signatureFieldId: id('field.' + c.type + '_signature'),
    });
    record.apply(link);
    return { c, record, link };
}
const mutate = (normalized, change) => {
    const copy = structuredClone(normalized);
    change(copy);
    return refusalOf(copy);
};
const slotOf = (d) => d.documentFields.find((f) => f.type === 'signature');
const linkOf = (d) => d.customerLinks[0];
(0, node_test_1.default)('sign link and slot refusals at admission', () => {
    const { c, record } = signedRental();
    const normalized = (0, index_js_1.normalizeApplicationPackage)(record.authored);
    strict_1.default.equal(refusalOf(normalized), null);
    // Slot templateId differs from the link's publication template.
    record.apply(templatePatch(c, '_copy'));
    const twoTemplates = (0, index_js_1.normalizeApplicationPackage)(record.authored);
    strict_1.default.equal(refusalOf(twoTemplates), null);
    strict_1.default.match(mutate(twoTemplates, (d) => {
        slotOf(d).source = {
            kind: 'template',
            templateId: id('template.' + c.type + '_copy'),
        };
    }) ?? '', /same document template/);
    strict_1.default.match(mutate(normalized, (d) => {
        linkOf(d).contactRelationId = id('relation.' + c.type + '_billing_contact');
    }) ?? '', /contact the signature slot names/, 'wrong contact relation');
    strict_1.default.match(mutate(normalized, (d) => {
        linkOf(d).purpose.position = 2;
    }) ?? '', /no signer at position 2/);
    strict_1.default.match(mutate(normalized, (d) => {
        linkOf(d).purpose.fieldId = id('field.' + c.type + '_name');
    }) ?? '', /names a signature slot/);
    const second = (position) => (d) => {
        const signers = slotOf(d).signers;
        signers.push({ ...signers[0], position });
    };
    strict_1.default.match(mutate(normalized, second(2)) ?? '', /not yet/);
    strict_1.default.match(mutate(normalized, second(1)) ?? '', /own position/);
    strict_1.default.match(mutate(normalized, (d) => {
        slotOf(d).signers[0].position = 2;
        d.customerLinks = undefined;
    }) ?? '', /not yet/);
    strict_1.default.match(mutate(normalized, (d) => {
        d.relations.push({
            ownership: 'parentScopedChild',
            relationId: id('relation.' + c.type + '_as_child'),
            sourceEntity: { targetId: id('entity.' + c.type) },
            targetEntity: { targetId: id('entity.party') },
        });
    }) ?? '', /line table/, 'parent-scoped child record type');
    strict_1.default.match(mutate(normalized, (d) => {
        const relation = d.relations.find((r) => r.relationId === id('relation.' + c.type + '_renter'));
        delete relation.recipientScope;
    }) ?? '', /designated for a contact/);
    strict_1.default.match(mutate(normalized, (d) => {
        slotOf(d).source = {
            kind: 'template',
            templateId: id('template.unknown'),
        };
        d.customerLinks = undefined;
    }) ?? '', /active document template of its own record type/);
    strict_1.default.match(mutate(normalized, (d) => {
        d.formulaRules = [{ predicate: { field: slotOf(d).fieldId } }];
    }) ?? '', /cannot be used by a formula/);
    strict_1.default.match(mutate(normalized, (d) => {
        d.fields.push({
            ...d.fields.find((f) => f.fieldId === id('field.' + c.type + '_name')),
            fieldId: slotOf(d).fieldId,
            label: 'Other',
        });
    }) ?? '', /unique on the record/);
});
(0, node_test_1.default)('consent text is plain NFC text of 20 to 4000 characters', () => {
    const c = businesses[0];
    const consent = slotPatch(c).consent;
    for (const [text, reason] of [
        ['Too short to read.', 'short'],
        ['x'.repeat(4001), 'long'],
        ['I agree to the attached café agreement terms.', 'not NFC'],
        ['I agree to the <b>attached</b> agreement terms.', 'markup'],
        // Note 12b: 20 UTF-16 units but 10 code points, as PostgreSQL counts.
        ['\u{1F600}'.repeat(10), 'short in code points'],
    ])
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(slotPatch(c, { consent: { ...consent, text } }))
            .status, 'invalid', reason);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(slotPatch(c, {
        consent: {
            ...consent,
            text: 'I agree to the attached café agreement terms.',
        },
    })).status, 'parsed');
    // 4000 code points that are 8000 UTF-16 units are admitted, as stored.
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(slotPatch(c, { consent: { ...consent, text: '\u{1F600}'.repeat(4000) } })).status, 'parsed', 'consent length was counted in UTF-16 units');
    // 4a-1 subset in the schema: staff signers, uploads and completion moves wait.
    for (const overrides of [
        { source: { kind: 'category', categoryId: id('category.x') } },
        { completion: { kind: 'guard' } },
        {
            signers: [
                {
                    ...slotPatch(c).signers[0],
                    party: { kind: 'staff', permissionId: id('permission.x') },
                },
            ],
        },
    ])
        strict_1.default.notEqual((0, index_js_2.parseCustomizationPatch)(slotPatch(c, overrides)).status, 'parsed');
});
(0, node_test_1.default)('a consent revision is immutable in a package and across the lineage', () => {
    const { c, record } = signedRental();
    const before = (0, index_js_1.normalizeApplicationPackage)(record.authored);
    const another = slotPatch(c, {
        fieldId: id('field.' + c.type + '_second_signature'),
        label: 'Second signature',
    });
    const sameWords = structuredClone(record.authored);
    const withSame = (0, index_js_2.applyCustomizationPatches)(sameWords, [
        index_js_2.CustomizationPatchSchema.parse(another),
    ]);
    strict_1.default.equal(withSame.status, 'applied');
    // SIGN-SLOT-CUSTOMIZE S1, L5: one consent belongs to one slot, even with
    // the same words (C5).
    strict_1.default.equal(refusalOf((0, index_js_1.normalizeApplicationPackage)(withSame.authored)), 
    // Normalized order puts the second slot's ID first, so it holds the consent.
    'Each signature slot has its own consent; “Rental agreement consent” is already used by the signature slot “Second signature”.');
    const changed = (0, index_js_2.applyCustomizationPatches)(structuredClone(record.authored), [
        index_js_2.CustomizationPatchSchema.parse({
            ...another,
            consent: {
                ...another.consent,
                text: consentText + ' Changed.',
            },
        }),
    ]);
    strict_1.default.equal(changed.status, 'applied');
    strict_1.default.match(refusalOf((0, index_js_1.normalizeApplicationPackage)(changed.authored)) ?? '', /revision 1 is already used with different wording; save the change as revision 2/);
    // Across the lineage: the previous package published revision 1.
    const edited = structuredClone(before);
    slotOf(edited).consent.title = 'Edited title';
    strict_1.default.equal((0, index_js_2.signatureLineageRefusal)(before, edited)?.publish, 'Consent revision 1 of “Rental agreement consent” is already published; change the wording with Change consent wording, which saves it as revision 2.');
    slotOf(edited).consent.revision = 2;
    strict_1.default.equal((0, index_js_2.signatureLineageRefusal)(before, edited), null);
    strict_1.default.equal((0, index_js_2.signatureLineageRefusal)(before, before), null);
    strict_1.default.equal((0, index_js_2.signatureLineageRefusal)(null, before), null);
});
(0, node_test_1.default)('the surface reader rises to the signature rung only with a slot or sign link', () => {
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.SIGNATURE_SURFACE_READER, 102);
    strict_1.default.equal(documents_js_1.DOCUMENT_PERMISSIONS.voidSignature, 'northstar.documents:permission.void-signature');
    const release = (authored) => {
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        const result = (0, line_totals_fixture_js_1.compileRental)((0, without_line_numbers_js_1.withoutNumberInputs)(authored), (0, index_js_2.customPermissionBindings)(authored));
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
        const projection = (familyId) => result.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
        const root = projection(protocol_js_1.PROJECTION_FAMILY_IDS.documents).artifactRoot;
        const decode = (hash) => new TextDecoder().decode(result.bundle.artifacts.find((a) => a.contentHash === hash)
            .canonicalBytes);
        return {
            minimum: projection(protocol_js_1.PROJECTION_FAMILY_IDS.surfaceManifest)
                .requiredRuntimeCapability.minimumVersion,
            documents: JSON.parse(decode(root)).chunks
                .map(({ contentHash }) => decode(contentHash))
                .join(''),
        };
    };
    const c = businesses[0];
    const record = recordWithTemplate(c);
    const plain = release(record.authored);
    strict_1.default.ok(plain.minimum < documents_js_1.SIGNATURE_SURFACE_READER);
    const slotted = (0, index_js_2.applyCustomizationPatches)(structuredClone(record.authored), [
        index_js_2.CustomizationPatchSchema.parse(slotPatch(c)),
    ]);
    strict_1.default.equal(slotted.status, 'applied');
    const slot = release(slotted.authored);
    strict_1.default.equal(slot.minimum, documents_js_1.SIGNATURE_SURFACE_READER);
    const { record: signed } = signedRental();
    strict_1.default.equal(release(signed.authored).minimum, documents_js_1.SIGNATURE_SURFACE_READER);
    // Absence parity: without a slot or sign link the reader floor and the
    // documents bytes carry nothing new (the committed first-party release is
    // checked byte for byte by the compiler suite).
    strict_1.default.ok(!plain.documents.includes('signature'));
    strict_1.default.ok(!plain.documents.includes('"sign"'));
    strict_1.default.ok(slot.documents.includes('"type":"signature"'));
});
(0, node_test_1.default)('a signature slot never behaves as a files field', () => {
    const { c, record } = signedRental();
    const normalized = (0, index_js_1.normalizeApplicationPackage)(record.authored);
    const payload = documentsOf(normalized);
    const slotId = id('field.' + c.type + '_signature');
    const html = (0, component_registry_js_1.renderDocumentSection)({
        projections: { documents: { payload } },
    }, {
        surfaceId: id('surface.' + c.type + '_record'),
        recordId: 'r1',
        companyId: null,
        entityId: id('entity.' + c.type),
    }, null);
    strict_1.default.ok(!html.includes(`data-document-field="${slotId}"`));
    // An upload category cannot belong to a signature slot.
    const category = (0, index_js_2.applyCustomizationPatches)(structuredClone(record.authored), [
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'addUploadCategory',
            schemaVersion: 'northstar.document-category/v1',
            entityId: id('entity.' + c.type),
            fieldId: slotId,
            categoryId: id('category.custom_signed_scan'),
            label: 'Signed scan',
            contentTypes: ['application/pdf'],
            maxBytes: 1024,
            maxCount: 1,
            required: false,
            retentionClass: 'northstar.documents:retention.manual',
            visibility: 'internal',
            documentExpiryDate: null,
        }),
    ]);
    strict_1.default.ok(category.status !== 'applied' ||
        refusalOf((0, index_js_1.normalizeApplicationPackage)(category.authored)) !== null);
});
(0, node_test_1.default)('release bindings disclose every field of a sign-only and a decide link', () => {
    const { c, record } = signedRental();
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...record.authored,
        package: {
            ...record.authored.package,
            provenance: 'firstParty',
        },
    });
    const disclosedOf = (d) => linkOf(d).purpose.disclosedFieldIds;
    const discloseBindings = (definition) => (0, serving_gateways_js_1.releasePolicyBindings)(new TextEncoder().encode((0, index_js_1.canonicalize)(definition)), true).filter((b) => b.action === 'disclose');
    const expectCovered = (definition, fieldIds) => {
        const bindings = discloseBindings(definition);
        strict_1.default.ok(fieldIds.length > 0);
        for (const fieldId of fieldIds)
            strict_1.default.ok(bindings.some((b) => b.resourceId === fieldId &&
                b.permissionId ===
                    fieldId.replace(':field.', ':permission.customer_disclose_')), 'no disclose binding for ' + fieldId);
    };
    // Sign-only: the definition's only link is the sign link (no view link).
    const sign = structuredClone(normalized);
    strict_1.default.equal(linkOf(sign).purpose.kind, 'sign');
    strict_1.default.equal(sign.customerLinks.length, 1);
    expectCovered(sign, disclosedOf(sign));
    // Decide: the same publication terms under the decide purpose.
    const decide = structuredClone(sign);
    const purpose = linkOf(decide).purpose;
    delete purpose.fieldId;
    delete purpose.position;
    Object.assign(purpose, {
        kind: 'decide',
        approveOperationId: id('operation.' + c.type + '_approve'),
        declineOperationId: id('operation.' + c.type + '_decline'),
    });
    expectCovered(decide, disclosedOf(decide));
});
