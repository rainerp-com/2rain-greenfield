/**
 * X14 slice 4a-1: the signature slot (inline consent, one contact signer, a
 * generated template as the exact bytes) and the Sign link purpose. Built
 * through Customize patches for several businesses; the compiler admits only
 * the 4a-1 subset and says "not yet" for wider shapes.
 */
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { renderDocumentSection } from '../../apps/web/src/component-registry.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  DOCUMENT_PERMISSIONS,
  SIGNATURE_SURFACE_READER,
} from '../../packages/canonical-model/src/documents.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  CustomizationPatchSchema,
  applyCustomizationPatches,
  signatureLineageRefusal,
  customPermissionBindings,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
const id = (suffix: string) => 'northstar.app:' + suffix;
const consentText =
  'By typing my name and pressing Sign I agree to the attached document.';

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
] as const;

type Business = (typeof businesses)[number];

function slotPatch(c: Business, overrides: Json = {}): Json {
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
          relationId: id(
            'relation.' + c.type + '_' + c.recipient.toLowerCase(),
          ),
        },
        capacityLabel: 'Authorized representative',
      },
    ],
    completion: { kind: 'none' },
    ...overrides,
  };
}

function templatePatch(c: Business, suffix = '') {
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
function recordWithTemplate(c: Business) {
  let authored: Json = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const apply = (change: unknown) => {
    const result = applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(change),
    ]);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result.status === 'applied' ? null : result),
    );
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

type Normalized = ReturnType<typeof normalizeApplicationPackage>;
const documentsOf = (normalized: Normalized) => {
  const result = compileDocuments(normalized);
  assert.ok(result && 'payload' in result, JSON.stringify(result));
  return result.payload;
};
const refusalOf = (normalized: unknown) => {
  const result = compileDocuments(normalized as Normalized);
  return result && 'message' in result ? String(result.message) : null;
};

for (const c of businesses) {
  test(`${c.business}: Customize declares a signature slot and a sign link`, () => {
    const record = recordWithTemplate(c);
    const slot = slotPatch(c);
    assert.equal(parseCustomizationPatch(slot).status, 'parsed');
    record.apply(slot);
    const stored = (record.authored.documentFields as Json[]).find(
      (f) => f.fieldId === slot.fieldId,
    )!;
    assert.equal(stored.schemaVersion, 'v6');
    assert.equal(stored.type, 'signature');

    const normalized = normalizeApplicationPackage(record.authored);
    const payload = documentsOf(normalized);
    assert.ok(payload.fields.some((f) => f.fieldId === slot.fieldId));
    assert.equal(payload.customerLinks, undefined);

    const offers = customizationTargets(
      normalized as unknown as Parameters<typeof customizationTargets>[0],
    );
    const target = offers.customerLinkTargets?.find(
      (t) => t.revisionId === id('revision.' + c.type + '_1'),
    );
    assert.deepEqual(target?.signatureSlots, [
      { fieldId: slot.fieldId, label: c.slot },
    ]);
    // File consumers never see the slot.
    assert.ok(
      !(offers.documentFields ?? []).some((f) => f.fieldId === slot.fieldId),
    );

    const choice = {
      kind: 'declareCustomerLink',
      label: c.label + ' signature',
      revisionId: id('revision.' + c.type + '_1'),
      contactRelationId: id(
        'relation.' + c.type + '_' + c.recipient.toLowerCase(),
      ),
      maximumLifetimeHours: 8,
      signatureFieldId: slot.fieldId,
    };
    const link = draftCustomerLink(offers.customerLinkTargets ?? [], choice);
    assert.deepEqual(link.purpose, {
      kind: 'sign',
      templateId: id('template.' + c.type),
      revisionId: id('revision.' + c.type + '_1'),
      disclosedFieldIds: target!.fields.map((f) => f.id),
      includeCompanyName: true,
      fieldId: slot.fieldId,
      position: 1,
    });
    assert.throws(
      () =>
        draftCustomerLink(offers.customerLinkTargets ?? [], {
          ...choice,
          signatureFieldId: id('field.unlisted'),
        }),
      /signature slot listed/,
    );
    assert.throws(() =>
      draftCustomerLink(offers.customerLinkTargets ?? [], {
        ...choice,
        approveOperationId: id('operation.a'),
        declineOperationId: id('operation.b'),
      }),
    );
    assert.equal(parseCustomizationPatch(link).status, 'parsed');
    record.apply(link);
    const signed = documentsOf(normalizeApplicationPackage(record.authored));
    assert.deepEqual(
      signed.contactTasks?.find((t) => t.definitionId === link.definitionId)
        ?.primaryAction,
      { slot: 'primaryAction', operation: 'signIssuedVersion' },
    );
  });
}

/** Rental agreement with the slot and its sign link, normalized. */
function signedRental() {
  const c = businesses[0];
  const record = recordWithTemplate(c);
  record.apply(slotPatch(c));
  const offers = customizationTargets(
    normalizeApplicationPackage(record.authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  const link = draftCustomerLink(offers.customerLinkTargets ?? [], {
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

const mutate = (normalized: Normalized, change: (d: Json) => void) => {
  const copy = structuredClone(normalized) as unknown as Json;
  change(copy);
  return refusalOf(copy);
};
const slotOf = (d: Json) =>
  (d.documentFields as Json[]).find((f) => f.type === 'signature')! as {
    signers: Json[];
    consent: Json;
    source: Json;
    fieldId: string;
  };
const linkOf = (d: Json) =>
  (d.customerLinks as Json[])[0]! as Json & { purpose: Json };

test('sign link and slot refusals at admission', () => {
  const { c, record } = signedRental();
  const normalized = normalizeApplicationPackage(record.authored);
  assert.equal(refusalOf(normalized), null);

  // Slot templateId differs from the link's publication template.
  record.apply(templatePatch(c, '_copy'));
  const twoTemplates = normalizeApplicationPackage(record.authored);
  assert.equal(refusalOf(twoTemplates), null);
  assert.match(
    mutate(twoTemplates, (d) => {
      slotOf(d).source = {
        kind: 'template',
        templateId: id('template.' + c.type + '_copy'),
      };
    }) ?? '',
    /same document template/,
  );
  assert.match(
    mutate(normalized, (d) => {
      linkOf(d).contactRelationId = id(
        'relation.' + c.type + '_billing_contact',
      );
    }) ?? '',
    /contact the signature slot names/,
    'wrong contact relation',
  );
  assert.match(
    mutate(normalized, (d) => {
      linkOf(d).purpose.position = 2;
    }) ?? '',
    /no signer at position 2/,
  );
  assert.match(
    mutate(normalized, (d) => {
      linkOf(d).purpose.fieldId = id('field.' + c.type + '_name');
    }) ?? '',
    /names a signature slot/,
  );
  const second = (position: number) => (d: Json) => {
    const signers = slotOf(d).signers;
    signers.push({ ...signers[0], position });
  };
  assert.match(mutate(normalized, second(2)) ?? '', /not yet/);
  assert.match(mutate(normalized, second(1)) ?? '', /own position/);
  assert.match(
    mutate(normalized, (d) => {
      (slotOf(d).signers[0] as Json).position = 2;
      (d.customerLinks as unknown) = undefined;
    }) ?? '',
    /not yet/,
  );
  assert.match(
    mutate(normalized, (d) => {
      (d.relations as Json[]).push({
        ownership: 'parentScopedChild',
        relationId: id('relation.' + c.type + '_as_child'),
        sourceEntity: { targetId: id('entity.' + c.type) },
        targetEntity: { targetId: id('entity.party') },
      });
    }) ?? '',
    /line table/,
    'parent-scoped child record type',
  );
  assert.match(
    mutate(normalized, (d) => {
      const relation = (d.relations as Json[]).find(
        (r) => r.relationId === id('relation.' + c.type + '_renter'),
      )!;
      delete relation.recipientScope;
    }) ?? '',
    /designated for a contact/,
  );
  assert.match(
    mutate(normalized, (d) => {
      slotOf(d).source = {
        kind: 'template',
        templateId: id('template.unknown'),
      };
      (d.customerLinks as unknown) = undefined;
    }) ?? '',
    /active document template of its own record type/,
  );
  assert.match(
    mutate(normalized, (d) => {
      d.formulaRules = [{ predicate: { field: slotOf(d).fieldId } }];
    }) ?? '',
    /cannot be used by a formula/,
  );
  assert.match(
    mutate(normalized, (d) => {
      (d.fields as Json[]).push({
        ...(d.fields as Json[]).find(
          (f) => f.fieldId === id('field.' + c.type + '_name'),
        )!,
        fieldId: slotOf(d).fieldId,
        label: 'Other',
      });
    }) ?? '',
    /unique on the record/,
  );
});

test('consent text is plain NFC text of 20 to 4000 characters', () => {
  const c = businesses[0];
  const consent = slotPatch(c).consent as Json;
  for (const [text, reason] of [
    ['Too short to read.', 'short'],
    ['x'.repeat(4001), 'long'],
    ['I agree to the attached café agreement terms.', 'not NFC'],
    ['I agree to the <b>attached</b> agreement terms.', 'markup'],
    // Note 12b: 20 UTF-16 units but 10 code points, as PostgreSQL counts.
    ['\u{1F600}'.repeat(10), 'short in code points'],
  ] as const)
    assert.equal(
      parseCustomizationPatch(slotPatch(c, { consent: { ...consent, text } }))
        .status,
      'invalid',
      reason,
    );
  assert.equal(
    parseCustomizationPatch(
      slotPatch(c, {
        consent: {
          ...consent,
          text: 'I agree to the attached café agreement terms.',
        },
      }),
    ).status,
    'parsed',
  );
  // 4000 code points that are 8000 UTF-16 units are admitted, as stored.
  assert.equal(
    parseCustomizationPatch(
      slotPatch(c, { consent: { ...consent, text: '\u{1F600}'.repeat(4000) } }),
    ).status,
    'parsed',
    'consent length was counted in UTF-16 units',
  );
  // 4a-1 subset in the schema: staff signers, uploads and completion moves wait.
  for (const overrides of [
    { source: { kind: 'category', categoryId: id('category.x') } },
    { completion: { kind: 'guard' } },
    {
      signers: [
        {
          ...(slotPatch(c).signers as Json[])[0],
          party: { kind: 'staff', permissionId: id('permission.x') },
        },
      ],
    },
  ])
    assert.notEqual(
      parseCustomizationPatch(slotPatch(c, overrides)).status,
      'parsed',
    );
});

test('a consent revision is immutable in a package and across the lineage', () => {
  const { c, record } = signedRental();
  const before = normalizeApplicationPackage(record.authored);
  const another = slotPatch(c, {
    fieldId: id('field.' + c.type + '_second_signature'),
    label: 'Second signature',
  });
  const sameWords = structuredClone(record.authored);
  const withSame = applyCustomizationPatches(sameWords, [
    CustomizationPatchSchema.parse(another),
  ]);
  assert.equal(withSame.status, 'applied');
  // SIGN-SLOT-CUSTOMIZE S1, L5: one consent belongs to one slot, even with
  // the same words (C5).
  assert.equal(
    refusalOf(
      normalizeApplicationPackage((withSame as { authored: Json }).authored),
    ),
    // Normalized order puts the second slot's ID first, so it holds the consent.
    'Each signature slot has its own consent; “Rental agreement consent” is already used by the signature slot “Second signature”.',
  );
  const changed = applyCustomizationPatches(structuredClone(record.authored), [
    CustomizationPatchSchema.parse({
      ...another,
      consent: {
        ...(another.consent as Json),
        text: consentText + ' Changed.',
      },
    }),
  ]);
  assert.equal(changed.status, 'applied');
  assert.match(
    refusalOf(
      normalizeApplicationPackage((changed as { authored: Json }).authored),
    ) ?? '',
    /revision 1 is already used with different wording; save the change as revision 2/,
  );

  // Across the lineage: the previous package published revision 1.
  const edited = structuredClone(before) as unknown as Json;
  (slotOf(edited).consent as Json).title = 'Edited title';
  assert.equal(
    signatureLineageRefusal(before, edited)?.publish,
    'Consent revision 1 of “Rental agreement consent” is already published; change the wording with Change consent wording, which saves it as revision 2.',
  );
  (slotOf(edited).consent as Json).revision = 2;
  assert.equal(signatureLineageRefusal(before, edited), null);
  assert.equal(signatureLineageRefusal(before, before), null);
  assert.equal(signatureLineageRefusal(null, before), null);
});

test('the surface reader rises to the signature rung only with a slot or sign link', () => {
  assert.equal(SURFACE_READER_RUNGS.SIGNATURE_SURFACE_READER, 102);
  assert.equal(
    DOCUMENT_PERMISSIONS.voidSignature,
    'northstar.documents:permission.void-signature',
  );
  const release = (authored: Json) => {
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    const result = compileRental(
      withoutNumberInputs(authored) as Parameters<typeof compileRental>[0],
      customPermissionBindings(authored),
    );
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
    );
    const projection = (familyId: string) =>
      result.bundle.releaseManifest.projections.find(
        (entry) => entry.familyId === familyId,
      )!;
    const root = projection(PROJECTION_FAMILY_IDS.documents).artifactRoot;
    const decode = (hash: string) =>
      new TextDecoder().decode(
        result.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      );
    return {
      minimum: projection(PROJECTION_FAMILY_IDS.surfaceManifest)
        .requiredRuntimeCapability.minimumVersion,
      documents: (
        JSON.parse(decode(root)) as { chunks: { contentHash: string }[] }
      ).chunks
        .map(({ contentHash }) => decode(contentHash))
        .join(''),
    };
  };
  const c = businesses[0];
  const record = recordWithTemplate(c);
  const plain = release(record.authored);
  assert.ok(plain.minimum < SIGNATURE_SURFACE_READER);
  const slotted = applyCustomizationPatches(structuredClone(record.authored), [
    CustomizationPatchSchema.parse(slotPatch(c)),
  ]);
  assert.equal(slotted.status, 'applied');
  const slot = release((slotted as { authored: Json }).authored);
  assert.equal(slot.minimum, SIGNATURE_SURFACE_READER);
  const { record: signed } = signedRental();
  assert.equal(release(signed.authored).minimum, SIGNATURE_SURFACE_READER);
  // Absence parity: without a slot or sign link the reader floor and the
  // documents bytes carry nothing new (the committed first-party release is
  // checked byte for byte by the compiler suite).
  assert.ok(!plain.documents.includes('signature'));
  assert.ok(!plain.documents.includes('"sign"'));
  assert.ok(slot.documents.includes('"type":"signature"'));
});

test('a signature slot never behaves as a files field', () => {
  const { c, record } = signedRental();
  const normalized = normalizeApplicationPackage(record.authored);
  const payload = documentsOf(normalized);
  const slotId = id('field.' + c.type + '_signature');
  const html = renderDocumentSection(
    {
      projections: { documents: { payload } },
    } as unknown as Parameters<typeof renderDocumentSection>[0],
    {
      surfaceId: id('surface.' + c.type + '_record'),
      recordId: 'r1',
      companyId: null,
      entityId: id('entity.' + c.type),
    },
    null,
  );
  assert.ok(!html.includes(`data-document-field="${slotId}"`));
  // An upload category cannot belong to a signature slot.
  const category = applyCustomizationPatches(structuredClone(record.authored), [
    CustomizationPatchSchema.parse({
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
  assert.ok(
    category.status !== 'applied' ||
      refusalOf(normalizeApplicationPackage(category.authored)) !== null,
  );
});

test('release bindings disclose every field of a sign-only and a decide link', () => {
  const { c, record } = signedRental();
  const normalized = normalizeApplicationPackage({
    ...record.authored,
    package: {
      ...(record.authored.package as Json),
      provenance: 'firstParty',
    },
  });
  const disclosedOf = (d: Json) =>
    (linkOf(d).purpose as { disclosedFieldIds: string[] }).disclosedFieldIds;
  const discloseBindings = (definition: unknown) =>
    releasePolicyBindings(
      new TextEncoder().encode(canonicalize(definition)),
      true,
    ).filter((b) => b.action === 'disclose');
  const expectCovered = (definition: Json, fieldIds: string[]) => {
    const bindings = discloseBindings(definition);
    assert.ok(fieldIds.length > 0);
    for (const fieldId of fieldIds)
      assert.ok(
        bindings.some(
          (b) =>
            b.resourceId === fieldId &&
            b.permissionId ===
              fieldId.replace(':field.', ':permission.customer_disclose_'),
        ),
        'no disclose binding for ' + fieldId,
      );
  };

  // Sign-only: the definition's only link is the sign link (no view link).
  const sign = structuredClone(normalized) as unknown as Json;
  assert.equal((linkOf(sign).purpose as Json).kind, 'sign');
  assert.equal((sign.customerLinks as Json[]).length, 1);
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
