import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customerUploads } from '../../packages/canonical-model/src/documents.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  customerUploadForm,
  customerUploadSubmission,
} from '../../apps/web/src/customize-screen.js';
import {
  ContactInvitations,
  validateContactRealm,
} from '../../apps/api/src/contact-identity.js';
import { secret } from '../../apps/api/src/staff-protocol.js';

test('the contact origin and passkey RP are distinct from both staff entry points', () => {
  const staff = {
    tenantId: randomUUID(),
    environmentId: randomUUID(),
    erpOrigin: 'https://erp.shop.test',
    identityOrigin: 'https://login.staff.test',
    rpId: 'staff.test',
  };
  const contact = {
    origin: 'https://contacts.customers.test',
    rpId: 'customers.test',
    generation: randomUUID(),
  };
  assert.doesNotThrow(() => validateContactRealm(staff, contact));
  for (const invalid of [
    { ...contact, origin: staff.identityOrigin, rpId: staff.rpId },
    { ...contact, origin: 'https://contact.staff.test', rpId: staff.rpId },
    { ...contact, origin: staff.erpOrigin, rpId: 'shop.test' },
    { ...contact, origin: 'http://contacts.customers.test' },
    { ...contact, generation: secret() },
  ])
    assert.throws(() => validateContactRealm(staff, invalid));
});

test('only the permitted identity key and exact audience verify a View invitation', () => {
  const signer = new ContactInvitations(
    generateKeyPairSync('ed25519').privateKey,
  );
  const claims = {
    grant: randomUUID(),
    issuer: randomUUID(),
    aud: 'https://contact.customer.test',
    exp: 1_900_000_000,
    kid: signer.keyId,
  };
  const envelope = signer.issue(claims);
  assert.deepEqual(signer.read(envelope, claims.aud), claims);
  assert.throws(() => signer.read(envelope, 'https://identity.staff.test'));
  assert.throws(() => signer.read(secret(), claims.aud));
  assert.throws(() =>
    new ContactInvitations(generateKeyPairSync('ed25519').privateKey).read(
      envelope,
      claims.aud,
    ),
  );
  const [version, , signature] = envelope.split('.');
  for (const edit of [
    { grant: randomUUID() },
    { issuer: randomUUID() },
    { exp: claims.exp + 1 },
    { kid: 'different' },
  ]) {
    const payload = Buffer.from(
      JSON.stringify({ ...claims, ...edit }),
    ).toString('base64url');
    assert.throws(
      () => signer.read([version, payload, signature].join('.'), claims.aud),
      'edited invitation terms verified',
    );
  }
});

// X14 slice 2 · Submit files. The compiler admits a file request only for
// customer categories of one files field on the requested record type; the
// Task offers an upload, and the release needs the upload reader rung.
test('a file request names customer categories of one field on its record', () => {
  const id = (suffix: string) => 'northstar.app:' + suffix;
  const stop = id('entity.custom_drop_stop');
  const field = id('field.custom_drop_stop_delivery_proof');
  let authored: Record<string, unknown> = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  );
  const apply = (change: unknown) => {
    const result = applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(change),
    ]);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    if (result.status === 'applied') authored = result.authored;
  };
  const category = (local: string, visibility: 'customer' | 'internal') => ({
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
  const compiled = (categoryIds: string[], fieldId = field) => {
    const draft = structuredClone(authored);
    const outcome = applyCustomizationPatches(draft, [
      CustomizationPatchSchema.parse({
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
    assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
    if (outcome.status !== 'applied') throw new Error('unreachable');
    return compileDocuments(
      normalizeApplicationPackage(outcome.authored) as Parameters<
        typeof compileDocuments
      >[0],
    );
  };
  // Visual Customize offers the field's customer categories only, and its
  // form drafts the same declaration the compiler admits.
  const offers = customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  ).customerUploadTargets;
  assert.deepEqual(
    offers?.map((t) => [t.fieldId, t.categories.map((c) => c.id)]),
    [[field, [id('category.custom_drop_stop_photo')]]],
  );
  const form = customerUploadForm(offers![0]!);
  assert.match(
    form,
    /name="slot0" value="northstar.app:category.custom_drop_stop_photo"/u,
  );
  assert.doesNotMatch(form, /custom_drop_stop_driver/u);
  assert.deepEqual(
    customerUploadSubmission(offers!, {
      kind: 'declareCustomerLink',
      fieldId: field,
      slot0: id('category.custom_drop_stop_photo'),
      label: 'Send delivery photos',
      contactRelationId: id('relation.custom_drop_stop_receiver'),
      maximumLifetimeHours: '4',
    }).purpose,
    {
      kind: 'submitFiles',
      fieldId: field,
      categoryIds: [id('category.custom_drop_stop_photo')],
    },
  );
  assert.throws(() =>
    customerUploadSubmission(offers!, {
      fieldId: field,
      slot0: id('category.custom_drop_stop_driver'),
      label: 'Send driver photos',
      contactRelationId: id('relation.custom_drop_stop_receiver'),
      maximumLifetimeHours: '4',
    }),
  );
  const admitted = compiled([id('category.custom_drop_stop_photo')]);
  assert.ok(admitted && 'payload' in admitted, JSON.stringify(admitted));
  assert.deepEqual(
    admitted.payload.contactTasks?.map((task) => task.primaryAction.operation),
    ['submitRequestedFiles'],
  );
  assert.equal(customerUploads(admitted.payload), true);
  const refusal = (outcome: ReturnType<typeof compiled>) =>
    String(outcome && 'message' in outcome ? outcome.message : '');
  // An internal category of the same field is never requestable.
  assert.match(
    refusal(compiled([id('category.custom_drop_stop_driver')])),
    /customer categories of one file field/u,
    'an internal category was requested',
  );
  assert.match(
    refusal(
      compiled(
        [id('category.custom_drop_stop_photo')],
        id('field.custom_bench_proof'),
      ),
    ),
    /customer categories of one file field/u,
    'another field was requested',
  );
});
