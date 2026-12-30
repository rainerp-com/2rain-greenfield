"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const documents_js_1 = require("../../packages/canonical-model/src/documents.js");
const documents_js_2 = require("../../packages/compiler/src/documents.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const contact_identity_js_1 = require("../../apps/api/src/contact-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
(0, node_test_1.default)('the contact origin and passkey RP are distinct from both staff entry points', () => {
    const staff = {
        tenantId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
        erpOrigin: 'https://erp.shop.test',
        identityOrigin: 'https://login.staff.test',
        rpId: 'staff.test',
    };
    const contact = {
        origin: 'https://contacts.customers.test',
        rpId: 'customers.test',
        generation: (0, node_crypto_1.randomUUID)(),
    };
    strict_1.default.doesNotThrow(() => (0, contact_identity_js_1.validateContactRealm)(staff, contact));
    for (const invalid of [
        { ...contact, origin: staff.identityOrigin, rpId: staff.rpId },
        { ...contact, origin: 'https://contact.staff.test', rpId: staff.rpId },
        { ...contact, origin: staff.erpOrigin, rpId: 'shop.test' },
        { ...contact, origin: 'http://contacts.customers.test' },
        { ...contact, generation: (0, staff_protocol_js_1.secret)() },
    ])
        strict_1.default.throws(() => (0, contact_identity_js_1.validateContactRealm)(staff, invalid));
});
(0, node_test_1.default)('only the permitted identity key and exact audience verify a View invitation', () => {
    const signer = new contact_identity_js_1.ContactInvitations((0, node_crypto_1.generateKeyPairSync)('ed25519').privateKey);
    const claims = {
        grant: (0, node_crypto_1.randomUUID)(),
        issuer: (0, node_crypto_1.randomUUID)(),
        aud: 'https://contact.customer.test',
        exp: 1_900_000_000,
        kid: signer.keyId,
    };
    const envelope = signer.issue(claims);
    strict_1.default.deepEqual(signer.read(envelope, claims.aud), claims);
    strict_1.default.throws(() => signer.read(envelope, 'https://identity.staff.test'));
    strict_1.default.throws(() => signer.read((0, staff_protocol_js_1.secret)(), claims.aud));
    strict_1.default.throws(() => new contact_identity_js_1.ContactInvitations((0, node_crypto_1.generateKeyPairSync)('ed25519').privateKey).read(envelope, claims.aud));
    const [version, , signature] = envelope.split('.');
    for (const edit of [
        { grant: (0, node_crypto_1.randomUUID)() },
        { issuer: (0, node_crypto_1.randomUUID)() },
        { exp: claims.exp + 1 },
        { kid: 'different' },
    ]) {
        const payload = Buffer.from(JSON.stringify({ ...claims, ...edit })).toString('base64url');
        strict_1.default.throws(() => signer.read([version, payload, signature].join('.'), claims.aud), 'edited invitation terms verified');
    }
});
// X14 slice 2 · Submit files. The compiler admits a file request only for
// customer categories of one files field on the requested record type; the
// Task offers an upload, and the release needs the upload reader rung.
(0, node_test_1.default)('a file request names customer categories of one field on its record', () => {
    const id = (suffix) => 'northstar.app:' + suffix;
    const stop = id('entity.custom_drop_stop');
    const field = id('field.custom_drop_stop_delivery_proof');
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (change) => {
        const result = (0, index_js_2.applyCustomizationPatches)(authored, [
            index_js_2.CustomizationPatchSchema.parse(change),
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        if (result.status === 'applied')
            authored = result.authored;
    };
    const category = (local, visibility) => ({
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        entityId: stop,
        fieldId: field,
        categoryId: id('category.custom_drop_stop_' + local),
        label: local,
        contentTypes: ['image/png'],
        maxBytes: 1024,
        maxCount: 2,
        required: false,
        retentionClass: 'northstar.documents:retention.manual',
        visibility,
        documentExpiryDate: null,
    });
    apply({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Drop Stop',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: stop,
                target: id('entity.party'),
                recipientScope: 'tenantShared',
                label: 'Receiver',
                required: false,
            },
            {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'files',
                entityId: stop,
                fieldId: field,
                label: 'Delivery proof',
                maxCount: 4,
                required: false,
                allowedCategoryIds: [
                    id('category.custom_drop_stop_photo'),
                    id('category.custom_drop_stop_driver'),
                ],
            },
            category('photo', 'customer'),
            category('driver', 'internal'),
        ],
    });
    const compiled = (categoryIds, fieldId = field) => {
        const draft = structuredClone(authored);
        const outcome = (0, index_js_2.applyCustomizationPatches)(draft, [
            index_js_2.CustomizationPatchSchema.parse({
                kind: 'declareCustomerLink',
                schemaVersion: 'northstar.customer-link/v1',
                definitionId: id('link.custom_drop_stop_photos'),
                label: 'Send delivery photos',
                entityId: stop,
                contactRelationId: id('relation.custom_drop_stop_receiver'),
                maximumLifetimeHours: 4,
                purpose: { kind: 'submitFiles', fieldId, categoryIds },
            }),
        ]);
        strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
        if (outcome.status !== 'applied')
            throw new Error('unreachable');
        return (0, documents_js_2.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(outcome.authored));
    };
    // Visual Customize offers the field's customer categories only, and its
    // form drafts the same declaration the compiler admits.
    const offers = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored)).customerUploadTargets;
    strict_1.default.deepEqual(offers?.map((t) => [t.fieldId, t.categories.map((c) => c.id)]), [[field, [id('category.custom_drop_stop_photo')]]]);
    const form = (0, customize_screen_js_1.customerUploadForm)(offers[0]);
    strict_1.default.match(form, /name="slot0" value="northstar.app:category.custom_drop_stop_photo"/u);
    strict_1.default.doesNotMatch(form, /custom_drop_stop_driver/u);
    strict_1.default.deepEqual((0, customize_screen_js_1.customerUploadSubmission)(offers, {
        kind: 'declareCustomerLink',
        fieldId: field,
        slot0: id('category.custom_drop_stop_photo'),
        label: 'Send delivery photos',
        contactRelationId: id('relation.custom_drop_stop_receiver'),
        maximumLifetimeHours: '4',
    }).purpose, {
        kind: 'submitFiles',
        fieldId: field,
        categoryIds: [id('category.custom_drop_stop_photo')],
    });
    strict_1.default.throws(() => (0, customize_screen_js_1.customerUploadSubmission)(offers, {
        fieldId: field,
        slot0: id('category.custom_drop_stop_driver'),
        label: 'Send driver photos',
        contactRelationId: id('relation.custom_drop_stop_receiver'),
        maximumLifetimeHours: '4',
    }));
    const admitted = compiled([id('category.custom_drop_stop_photo')]);
    strict_1.default.ok(admitted && 'payload' in admitted, JSON.stringify(admitted));
    strict_1.default.deepEqual(admitted.payload.contactTasks?.map((task) => task.primaryAction.operation), ['submitRequestedFiles']);
    strict_1.default.equal((0, documents_js_1.customerUploads)(admitted.payload), true);
    const refusal = (outcome) => String(outcome && 'message' in outcome ? outcome.message : '');
    // An internal category of the same field is never requestable.
    strict_1.default.match(refusal(compiled([id('category.custom_drop_stop_driver')])), /customer categories of one file field/u, 'an internal category was requested');
    strict_1.default.match(refusal(compiled([id('category.custom_drop_stop_photo')], id('field.custom_bench_proof'))), /customer categories of one file field/u, 'another field was requested');
});
