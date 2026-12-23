/**
 * SIGN-SLOT-CUSTOMIZE slice S1: the rules, members and approver sentences that
 * let an owner change a signature slot's consent and retire a slot through
 * Customize without ever letting a consent number come back with new words
 * (design note docs/design-notes/SIGN-SLOT-CUSTOMIZE.md, sections 3, 4 and 5.4).
 * Built through Customize patches for several businesses; no code names one.
 * test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json names the controls.
 */
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  RETIRED_SIGNATURE_SURFACE_READER,
  SIGNATURE_SURFACE_READER,
} from '../../packages/canonical-model/src/documents.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  CustomizationPatchSchema,
  DRAFTER_EXCEPTIONS,
  UPGRADE_PATCH_KINDS,
  applyCustomizationPatches,
  compileCustomizationCandidate,
  customPermissionBindings,
  customizationTargets,
  isDrafterKind,
  parseCustomizationPatch,
  renderReleaseDiff,
  signatureLineageRefusal,
} from '../../packages/customization/src/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';

type Json = Record<string, unknown>;
const id = (suffix: string) => 'northstar.app:' + suffix;
const words =
  'By typing my name and pressing Sign I agree to the attached document.';
const waiver =
  'By typing my name and pressing Sign I agree to the attached document, including the damage waiver.';

const businesses = [
  {
    business: 'rental',
    type: 'custom_hire_docket',
    label: 'Hire docket',
    signer: 'Guarantor',
    slot: 'Guarantor signature',
  },
  {
    business: 'fabrication',
    type: 'custom_job_sign_off',
    label: 'Job sign-off',
    signer: 'Subcontractor',
    slot: 'Subcontractor signature',
  },
  {
    business: 'logistics',
    type: 'custom_bill_of_lading',
    label: 'Bill of lading',
    signer: 'Shipper',
    slot: 'Shipper signature',
  },
] as const;
type Business = (typeof businesses)[number];

const slotId = (c: Business, suffix = '') =>
  id('field.' + c.type + '_signature' + suffix);
function slotPatch(c: Business, overrides: Json = {}): Json {
  return {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: id('entity.' + c.type),
    fieldId: slotId(c),
    label: c.slot,
    source: { kind: 'template', templateId: id('template.' + c.type) },
    consent: {
      consentId: id('consent.' + c.type),
      revision: 1,
      locale: 'en-CA',
      title: c.label + ' consent',
      text: words,
    },
    order: 'sequential',
    signers: [
      {
        position: 1,
        roleId: id('signer.' + c.type),
        label: c.signer,
        party: {
          kind: 'contact',
          relationId: id('relation.' + c.type + '_' + c.signer.toLowerCase()),
        },
        capacityLabel: 'Authorized representative',
      },
    ],
    completion: { kind: 'none' },
    ...overrides,
  };
}
const amend = (c: Business, overrides: Json = {}): Json => ({
  kind: 'amendSignatureConsent',
  schemaVersion: 'northstar.signature-consent-amend/v1',
  fieldId: slotId(c),
  fromRevision: 1,
  revision: 2,
  locale: 'en-CA',
  title: c.label + ' consent',
  text: waiver,
  ...overrides,
});
const retire = (c: Business, links?: string[]): Json => ({
  kind: 'retireSignatureSlot',
  schemaVersion: 'northstar.signature-slot-retire/v1',
  fieldId: slotId(c),
  ...(links && { retireCustomerLinks: links }),
});

/** The record type, a contact link, a template, the slot and its sign link. */
function signedRecord(c: Business) {
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const attempt = (change: unknown) =>
    applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(change),
    ]);
  const apply = (change: unknown) => {
    const result = attempt(change);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result.status === 'applied' ? null : result),
    );
    authored = (result as { authored: Json }).authored;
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
        label: c.signer,
        required: false,
      },
    ],
  });
  apply({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: id('template.' + c.type),
    revisionId: id('revision.' + c.type + '_1'),
    previousRevisionId: null,
    entityId: id('entity.' + c.type),
    label: c.label,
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
  });
  apply(slotPatch(c));
  const offers = customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  const link = draftCustomerLink(offers.customerLinkTargets ?? [], {
    kind: 'declareCustomerLink',
    label: 'Send for signature',
    revisionId: id('revision.' + c.type + '_1'),
    contactRelationId: id('relation.' + c.type + '_' + c.signer.toLowerCase()),
    maximumLifetimeHours: 8,
    signatureFieldId: slotId(c),
  });
  apply(link);
  return {
    link,
    attempt,
    apply,
    get authored() {
      return authored;
    },
  };
}

type Normalized = ReturnType<typeof normalizeApplicationPackage>;
const normalized = (authored: Json) => normalizeApplicationPackage(authored);
const refusalOf = (definition: unknown) => {
  const result = compileDocuments(definition as Normalized);
  return result && 'message' in result ? String(result.message) : null;
};
const slotOf = (definition: unknown, fieldId: string) =>
  ((definition as { documentFields: Json[] }).documentFields.find(
    (f) => f.fieldId === fieldId,
  ) ?? null) as (Json & { consent: Json }) | null;
const refusedWith = (outcome: unknown) => {
  const result = outcome as { status: string; message?: string };
  assert.equal(result.status, 'refused', JSON.stringify(outcome));
  return result.message;
};

for (const c of businesses) {
  test(`${c.business}: Change consent wording saves new words under a higher revision`, () => {
    const record = signedRecord(c);
    assert.equal(parseCustomizationPatch(amend(c)).status, 'parsed');
    record.apply(amend(c));
    const slot = slotOf(record.authored, slotId(c))!;
    assert.deepEqual(slot.consent, {
      consentId: id('consent.' + c.type),
      revision: 2,
      locale: 'en-CA',
      title: c.label + ' consent',
      text: waiver,
    });
    assert.equal(refusalOf(normalized(record.authored)), null);
  });
}

test('sign-slot-amend-stale: an amend never overwrites a newer consent', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  record.apply(amend(c, { revision: 3 }));
  // A form opened at revision 1 (or 2) is stale once revision 3 is current.
  for (const fromRevision of [1, 2]) {
    const outcome = record.attempt(
      amend(c, { fromRevision, revision: 4, text: words }),
    );
    assert.equal(
      outcome.status,
      'refused',
      'an amend overwrote a newer consent',
    );
    assert.equal(
      refusedWith(outcome),
      `The consent of “${c.slot}” changed while this form was open (it is now revision 3); open Change consent wording again.`,
    );
  }
});

test('the amend refuses in the note order, each with its sentence', () => {
  const c = businesses[1];
  const record = signedRecord(c);
  // C18: missing, or not a signature slot.
  assert.equal(
    refusedWith(record.attempt(amend(c, { fieldId: id('field.unknown') }))),
    'There is no such signature slot to change.',
  );
  // C19: not above fromRevision.
  assert.equal(
    refusedWith(record.attempt(amend(c, { revision: 1 }))),
    'The new consent revision must be higher than revision 1; save it as revision 2.',
  );
  // C17: a hand-written jump that would freeze the slot near the maximum.
  assert.equal(
    refusedWith(record.attempt(amend(c, { revision: 1002 }))),
    'A consent revision can rise by at most 1,000 at a time; save it as revision 2.',
  );
  record.apply(amend(c, { revision: 1001 }));
  // C7: nothing to save.
  assert.equal(
    refusedWith(
      record.attempt(amend(c, { fromRevision: 1001, revision: 1002 })),
    ),
    'The consent wording is unchanged, so there is nothing to save.',
  );
  // A locale fix alone is a change, under a new revision.
  record.apply(
    amend(c, { fromRevision: 1001, revision: 1002, locale: 'en-US' }),
  );
  // K11: a chain of amends in one change set, each step at most 1,000.
  record.apply({
    kind: 'changeSet',
    patches: [
      amend(c, { fromRevision: 1002, revision: 2002, text: words }),
      amend(c, { fromRevision: 2002, revision: 2402, text: words }),
    ],
  });
  assert.equal(
    (slotOf(record.authored, slotId(c))!.consent as { revision: number })
      .revision,
    2402,
  );
  // C8: retired.
  record.apply(retire(c, [record.link.definitionId]));
  assert.equal(
    refusedWith(
      record.attempt(amend(c, { fromRevision: 2402, revision: 2403 })),
    ),
    `The signature slot “${c.slot}” is retired, so its consent cannot change.`,
  );
});

test('sign-slot-nothing-to-save: an unchanged amend in a later release is refused (C7)', () => {
  // Production replays the whole chain from the first-party base, so the
  // amend just published is the last patch before the next one. Only a
  // member of the same change set may continue it (K11); a later release
  // that saves the same words again is C7.
  const c = businesses[2];
  const base = signedRecord(c).authored;
  const chain = [
    amend(c, { fromRevision: 1, revision: 2, text: waiver }),
    amend(c, { fromRevision: 2, revision: 3, text: waiver }),
  ].map((change) => CustomizationPatchSchema.parse(change));
  const replayed = applyCustomizationPatches(base, chain);
  assert.equal(
    replayed.status,
    'refused',
    'an unchanged consent was saved under a new revision in a later release',
  );
  assert.equal(
    refusedWith(replayed),
    'The consent wording is unchanged, so there is nothing to save.',
  );
  assert.equal((replayed as { patchIndex?: number }).patchIndex, 1);
  // Control: the same two members inside one change set are a step-up.
  const stepped = applyCustomizationPatches(base, [
    CustomizationPatchSchema.parse({ kind: 'changeSet', patches: chain }),
  ]);
  assert.equal(stepped.status, 'applied', JSON.stringify(stepped));
  assert.equal(
    (
      slotOf((stepped as { authored: Json }).authored, slotId(c))!.consent as {
        revision: number;
      }
    ).revision,
    3,
  );
});

test('the consent title refusal is a plain sentence', () => {
  const parsed = parseCustomizationPatch(
    amend(businesses[0], { title: 'Agreement <b>consent</b>' }),
  );
  assert.equal(parsed.status, 'invalid');
  assert.ok(
    (parsed as unknown as { issues: readonly string[] }).issues.some((issue) =>
      issue.includes('The consent title is plain text without < or >.'),
    ),
    JSON.stringify(parsed),
  );
});

test('C11: only an active slot holds a name, compared as the ID would mint it', () => {
  const c = businesses[2];
  const record = signedRecord(c);
  const second = (label: string, suffix: string) =>
    slotPatch(c, {
      fieldId: slotId(c, suffix),
      label,
      consent: {
        consentId: id('consent.' + c.type + suffix),
        revision: 1,
        locale: 'fr-CA',
        title: 'Connaissement',
        text: 'En tapant mon nom et en appuyant sur Signer, j’accepte le document.',
      },
    });
  for (const label of [c.slot, c.slot.replace(' ', '-'), c.slot.toUpperCase()])
    assert.equal(
      refusedWith(record.attempt(second(label, '_2'))),
      `An active signature slot named “${c.slot}” already exists on ${c.label}; choose another name or retire that slot first.`,
    );
  record.apply(retire(c, [record.link.definitionId]));
  // Retired, the name is free again; the new slot has its own ID and consent.
  record.apply(second(c.slot, '_2'));
  assert.equal(refusalOf(normalized(record.authored)), null);
});

test('sign-slot-retired-no-link: a retired slot can never be asked for', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  // The retire form names the slot's sign links; a link of another slot is refused.
  assert.equal(
    refusedWith(record.attempt(retire(c, [id('link.custom_unrelated')]))),
    'Choose only contact links that ask for this signature slot.',
  );
  // A hand-written retire that leaves the sign link meets C9 at compile.
  record.apply(retire(c));
  assert.equal(
    refusalOf(normalized(record.authored)),
    `The contact link “Send for signature” asks for the retired signature slot “${c.slot}”; retire the link in the same change.`,
    'a request was possible on a retired signature slot',
  );
  const offers = customizationTargets(
    normalized(record.authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  assert.ok(
    !offers.customerLinkTargets?.some((t) =>
      t.signatureSlots?.some((s) => s.fieldId === slotId(c)),
    ),
    'a retired slot was offered to the contact link form',
  );
  assert.equal(
    refusedWith(record.attempt(retire(c))),
    `The signature slot “${c.slot}” is already retired.`,
  );
});

test('sign-slot-retired-exempt: a retired slot never blocks retiring what it stood on', () => {
  const c = businesses[1];
  const record = signedRecord(c);
  const relation = id('relation.' + c.type + '_' + c.signer.toLowerCase());
  const retireAround = (definition: Normalized) => {
    const copy = structuredClone(definition) as unknown as Json;
    delete copy.customerLinks;
    for (const r of copy.relations as Json[])
      if (r.relationId === relation) r.lifecycle = 'retired';
    return copy;
  };
  // Active slot: retiring its signer link asks for the slot (C16).
  assert.equal(
    refusalOf(retireAround(normalized(record.authored))),
    `The signature slot “${c.slot}” is signed by the contact named in this link; retire the slot in the same change.`,
  );
  record.apply(retire(c, [record.link.definitionId]));
  assert.equal(
    refusalOf(retireAround(normalized(record.authored))),
    null,
    'a retired slot blocked a retire',
  );
  // The template (C14) and the record type (C15), with the slot active.
  const active = normalized(signedRecord(c).authored);
  const withTemplateRetired = structuredClone(active) as unknown as Json;
  delete withTemplateRetired.customerLinks;
  for (const p of withTemplateRetired.documentTemplatePointers as Json[])
    if (p.templateId === id('template.' + c.type)) p.activeRevisionId = null;
  assert.equal(
    refusalOf(withTemplateRetired),
    `The signature slot “${c.slot}” signs this template; retire the slot in the same change.`,
  );
  const withTypeRetired = structuredClone(active) as unknown as Json;
  delete withTypeRetired.customerLinks;
  for (const e of withTypeRetired.entities as Json[])
    if (e.entityId === id('entity.' + c.type)) e.lifecycle = 'retired';
  assert.equal(
    refusalOf(withTypeRetired),
    `The signature slot “${c.slot}” is on this record type; retire the slot in the same change.`,
  );
  // Through Customize: retiring the template in the same change as the slot.
  const both = signedRecord(c);
  both.apply({
    kind: 'changeSet',
    patches: [
      retire(c, [both.link.definitionId]),
      {
        kind: 'retireDocumentTemplate',
        schemaVersion: 'northstar.document-template-retire/v1',
        templateId: id('template.' + c.type),
        previousRevisionId: id('revision.' + c.type + '_1'),
      },
    ],
  });
  assert.equal(refusalOf(normalized(both.authored)), null);
});

test('sign-slot-consent-owner: a consent belongs to one slot only', () => {
  const c = businesses[2];
  const record = signedRecord(c);
  // A second slot borrowing the first slot's consent ID under a new revision
  // would let one slot's revisions reuse the other's numbers.
  record.apply(
    slotPatch(c, {
      fieldId: slotId(c, '_second'),
      label: 'Second signature',
      consent: {
        consentId: id('consent.' + c.type),
        revision: 2,
        locale: 'en-CA',
        title: 'Other consent',
        text: waiver,
      },
    }),
  );
  assert.match(
    refusalOf(normalized(record.authored)) ?? '',
    /^Each signature slot has its own consent; “.+” is already used by the signature slot “.+”\.$/u,
    'two slots shared a consent',
  );
});

/** The normalized package with the slot changed by `edit`. */
const edited = (
  definition: Normalized,
  fieldId: string,
  edit: (s: Json & { consent: Json }) => void,
) => {
  const copy = structuredClone(definition);
  edit(slotOf(copy, fieldId)!);
  return copy;
};

test('sign-slot-consent-rises: a left-behind revision never returns', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  record.apply(amend(c, { revision: 3 }));
  const from = normalized(record.authored);
  const to = edited(from, slotId(c), (s) => {
    s.consent = { ...s.consent, revision: 2, text: words + ' Changed.' };
  });
  const refusal = signatureLineageRefusal(from, to);
  assert.equal(
    refusal?.publish,
    `Consent revision 2 is lower than the published revision 3 of “${c.label} consent”; save the change as revision 4.`,
    'a lower consent revision was published',
  );
  assert.equal(
    refusal?.rollback,
    `Rolling back would return “${c.label} consent” to revision 2 after revision 3 was published; use Change consent wording to save the words you want as a new revision.`,
  );
  // Rising is fine, retiring is fine, and so is the Roll back of a retire.
  assert.equal(
    signatureLineageRefusal(
      from,
      edited(from, slotId(c), (s) => {
        s.consent = { ...s.consent, revision: 4, text: words };
        s.lifecycle = 'retired';
      }),
    ),
    null,
  );
  assert.equal(
    signatureLineageRefusal(
      edited(from, slotId(c), (s) => {
        s.lifecycle = 'retired';
      }),
      from,
    ),
    null,
  );
});

test('sign-slot-never-deleted: a slot is never deleted from the release', () => {
  const c = businesses[1];
  const from = normalized(signedRecord(c).authored);
  const to = structuredClone(from) as unknown as Json;
  to.documentFields = (to.documentFields as Json[]).filter(
    (f) => f.fieldId !== slotId(c),
  );
  const refusal = signatureLineageRefusal(from, to);
  assert.equal(
    refusal?.publish,
    `The signature slot “${c.slot}” cannot be deleted because signatures may refer to it; retire it instead.`,
    'a signature slot was deleted from the release',
  );
  assert.equal(
    refusal?.rollback,
    `Rolling back would delete the signature slot “${c.slot}”, which signatures may refer to; retire the slot instead.`,
  );
});

test('sign-slot-consent-id-fixed: a slot keeps its consent ID', () => {
  const c = businesses[2];
  const from = normalized(signedRecord(c).authored);
  const to = edited(from, slotId(c), (s) => {
    s.consent = { ...s.consent, consentId: id('consent.other') };
  });
  assert.equal(
    signatureLineageRefusal(from, to)?.publish,
    `The signature slot “${c.slot}” keeps its consent; add a new signature slot for a different consent.`,
    "a slot's consent ID changed",
  );
});

test('sign-slot-words-kept: a published revision keeps its words', () => {
  // L1/C1: the same (consentId, revision) keeps its locale, title and text.
  const c = businesses[1];
  const from = normalized(signedRecord(c).authored);
  const sentence = `Consent revision 1 of “${c.label} consent” is already published; change the wording with Change consent wording, which saves it as revision 2.`;
  for (const change of [
    { text: waiver },
    { title: c.label + ' agreement' },
    { locale: 'en-US' },
  ]) {
    const to = edited(from, slotId(c), (s) => {
      s.consent = { ...s.consent, ...change };
    });
    const refusal = signatureLineageRefusal(from, to);
    assert.equal(
      refusal?.publish,
      sentence,
      'a published consent revision was reworded',
    );
    assert.equal(refusal?.rollback, sentence);
  }
  assert.equal(signatureLineageRefusal(from, from), null);
});

test('sign-slot-publish-edge: the candidate compile runs the lineage rules', () => {
  // A draft chained from a release that is no longer its parent (a Roll back
  // or re-baseline moved the pointer): the candidate compile compares with
  // the parent it is published over and refuses before compiling.
  const c = businesses[0];
  const record = signedRecord(c);
  const base = structuredClone(record.authored);
  record.apply(amend(c, { revision: 3 }));
  const compiled = compileRental(
    record.authored as Parameters<typeof compileRental>[0],
    customPermissionBindings(record.authored),
  );
  assert.equal(compiled.status, 'compiled');
  const parent = {
    compiled: compiled as never,
    normalizedDefinitionBytes: new TextEncoder().encode(
      canonicalize(normalized(record.authored)),
    ),
  };
  const result = compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      'apps/web/release/app.authored.json',
      'northstar.app:package.application',
    ),
    base,
    chain: [CustomizationPatchSchema.parse(amend(c, { text: waiver + ' ' }))],
    parent,
  });
  assert.equal(
    (result as { message?: string }).message,
    `Consent revision 2 is lower than the published revision 3 of “${c.label} consent”; save the change as revision 4.`,
    'a lower consent revision was published through the candidate',
  );
});

const diffText = (from: Json, to: Json) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(from) as never,
    storage: [],
    to: normalized(to) as never,
  }).text;

test('sign-slot-add-summary: the approver reads the new consent in full', () => {
  const c = businesses[1];
  const record = signedRecord(c);
  const before = structuredClone(record.authored);
  delete before.documentFields;
  delete before.customerLinks;
  const text = diffText(before, record.authored);
  assert.ok(
    text.includes(
      `Adds the signature slot “${c.slot}” to ${c.label} with consent “${c.label} consent” revision 1.`,
    ),
    text,
  );
  assert.ok(
    text.includes(`The signer accepts: “${words}”`),
    'a new consent published without its words',
  );
});

// DOC-GRANTS-1: go-live gives the owner seat the rights a customer link needs,
// so the approver reads that access change once for each link.
test('customer-link-access-summary: the approver reads who may send each customer link', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  const sends = (label: string, shown: string) =>
    `Access change: when this goes live, the person in the owner seat gets the right to enroll the customer and to send “${label}”, showing ${shown}. No other role gets this right from this change. The owner keeps it after the link is retired.`;
  const accessLines = (from: Json, to: Json) =>
    diffText(from, to)
      .split('\n')
      .filter((line) => line.startsWith('Access change:'));

  const bare = structuredClone(record.authored);
  delete bare.customerLinks;
  const signing = structuredClone(record.authored);
  const relation = id('relation.' + c.type + '_' + c.signer.toLowerCase());
  const offers = customizationTargets(
    normalized(signing) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  record.apply(
    draftCustomerLink(offers.customerLinkTargets ?? [], {
      kind: 'declareCustomerLink',
      label: 'Share the docket',
      revisionId: id('revision.' + c.type + '_1'),
      contactRelationId: relation,
      maximumLifetimeHours: 8,
    }),
  );
  const files = id('field.' + c.type + '_photos');
  const category = id('category.' + c.type + '_photo');
  record.apply({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: id('entity.' + c.type),
        fieldId: files,
        label: 'Photos',
        maxCount: 10,
        required: false,
        allowedCategoryIds: [category],
      },
      {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: category,
        entityId: id('entity.' + c.type),
        fieldId: files,
        label: 'Customer photo',
        contentTypes: ['image/jpeg'],
        maxBytes: 5_000_000,
        maxCount: 5,
        required: false,
        retentionClass: id('retention.standard'),
        visibility: 'customer',
        documentExpiryDate: null,
      },
    ],
  });
  record.apply({
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    label: 'Ask for photos',
    definitionId: id('link.' + c.type + '_photos'),
    entityId: id('entity.' + c.type),
    contactRelationId: relation,
    maximumLifetimeHours: 8,
    purpose: { kind: 'submitFiles', fieldId: files, categoryIds: [category] },
  });

  const printed = 'the company name and exactly these fields: Name';
  assert.deepEqual(
    accessLines(bare, record.authored).sort(),
    [
      sends('Ask for photos', 'the company name'),
      sends('Send for signature', printed),
      sends('Share the docket', printed),
    ],
    'a customer link was approved without its access change',
  );
  // Nobody but a holder of the right can send one.
  assert.doesNotMatch(diffText(bare, record.authored), /Staff can/u);
  // A link already live, and a design without a link, change no access.
  assert.deepEqual(accessLines(signing, signing), []);
  assert.deepEqual(accessLines(bare, bare), []);
});

// BATCH-254: "exactly these fields: Name, Name" does not say which.
test('two printed fields with one name are told apart by their record type', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  const bare = structuredClone(record.authored);
  delete bare.customerLinks;
  const both = structuredClone(record.authored);
  const [link] = both.customerLinks as {
    purpose: { disclosedFieldIds: string[] };
  }[];
  link!.purpose.disclosedFieldIds = [
    ...link!.purpose.disclosedFieldIds,
    id('field.party_name'),
  ];
  for (const design of [bare, both])
    (design.fields as Json[]).find(
      (f) => f.fieldId === id('field.party_name'),
    )!.label = 'Name';
  const text = diffText(bare, both);
  assert.match(
    text,
    new RegExp(
      `exactly these fields: Name \\(${c.label}\\), Name \\([^)]+\\)\\.`,
      'u',
    ),
  );
  assert.doesNotMatch(text, /Name, Name/u);
  // Two on one record type still read apart.
  for (const design of [bare, both])
    (design.fields as Json[]).find(
      (f) => f.fieldId === id('field.party_number'),
    )!.label = 'Name';
  link!.purpose.disclosedFieldIds = [
    id('field.party_name'),
    id('field.party_number'),
  ];
  assert.match(
    diffText(bare, both),
    /exactly these fields: Name \([^)]+\) \(party_name\), Name \([^)]+\) \(party_number\)\./u,
  );
});

test('sign-slot-amend-summary: the approver reads both wordings', () => {
  const c = businesses[0];
  const record = signedRecord(c);
  const before = structuredClone(record.authored);
  record.apply(amend(c, { revision: 3 }));
  const text = diffText(before, record.authored);
  assert.ok(
    text.includes(
      `Changes the consent of the signature slot “${c.slot}” on ${c.label} from revision 1 to revision 3. Signatures already given keep revision 1.`,
    ),
    'a consent change published without a sentence',
  );
  assert.ok(text.includes(`Revision 1 reads: “${words}”`), text);
  assert.ok(text.includes(`Revision 3 reads: “${waiver}”`), text);
});

test('sign-slot-amend-title-locale: the amend summary shows a changed title or language', () => {
  // The title is shown to the signer and written into the receipt, and L1
  // counts title and locale as wording, so the approver sees them change.
  const c = businesses[1];
  const record = signedRecord(c);
  const before = structuredClone(record.authored);
  record.apply(
    amend(c, { text: words, title: c.label + ' agreement', locale: 'en-US' }),
  );
  const text = diffText(before, record.authored);
  assert.ok(
    text.includes(
      `Revision 1 is titled “${c.label} consent”; revision 2 is titled “${c.label} agreement”.`,
    ),
    'a consent title change was approved without being shown',
  );
  assert.ok(
    text.includes('Revision 1 is in en-CA; revision 2 is in en-US.'),
    'a consent language change was approved without being shown',
  );
  // An amend of the words alone adds neither sentence.
  const wordsOnly = signedRecord(c);
  const unchanged = structuredClone(wordsOnly.authored);
  wordsOnly.apply(amend(c));
  const plain = diffText(unchanged, wordsOnly.authored);
  assert.ok(!plain.includes(' is titled '), plain);
  assert.ok(!plain.includes(' is in en-'), plain);
});

test('the retire summary names the slot and its contact link', () => {
  const c = businesses[2];
  const record = signedRecord(c);
  const before = structuredClone(record.authored);
  record.apply(retire(c, [record.link.definitionId]));
  const text = diffText(before, record.authored);
  assert.ok(
    text.includes(
      `Retires the signature slot “${c.slot}” on ${c.label} and the contact link “Send for signature”. Signatures already given stay on each record.`,
    ),
    text,
  );
  assert.ok(!text.includes('Removes the signature slot'), text);
});

test('a retired slot needs the retired-slot reader; an active one keeps its rung', () => {
  assert.equal(
    SURFACE_READER_RUNGS.RETIRED_SIGNATURE_SURFACE_READER,
    RETIRED_SIGNATURE_SURFACE_READER,
  );
  assert.ok(RETIRED_SIGNATURE_SURFACE_READER > SIGNATURE_SURFACE_READER);
  const c = businesses[0];
  const minimum = (authored: Json) => {
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    const result = compileRental(
      withoutNumberInputs(authored) as Parameters<typeof compileRental>[0],
      customPermissionBindings(authored),
    );
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
    );
    return result.bundle.releaseManifest.projections.find(
      (entry) => entry.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  };
  const record = signedRecord(c);
  assert.ok(minimum(record.authored) < RETIRED_SIGNATURE_SURFACE_READER);
  record.apply(retire(c, [record.link.definitionId]));
  assert.equal(minimum(record.authored), RETIRED_SIGNATURE_SURFACE_READER);
});

test('both new kinds replay through upgrades; the drafter drafts the consent change (S3), not the retire', () => {
  for (const kind of ['amendSignatureConsent', 'retireSignatureSlot'])
    assert.ok(UPGRADE_PATCH_KINDS.has(kind), kind);
  // SIGN-SLOT-CUSTOMIZE S3 drafts amendSignatureConsent (its dated
  // exception is deleted); retiring stays a form action a person confirms.
  assert.ok(!('amendSignatureConsent' in DRAFTER_EXCEPTIONS));
  assert.ok(isDrafterKind('amendSignatureConsent'));
  const exception = DRAFTER_EXCEPTIONS.retireSignatureSlot;
  assert.equal(exception?.since, '2026-12-06');
  assert.equal(exception?.owner, 'SIGN-SLOT-CUSTOMIZE slice 4');
  // An add never carries a lifecycle: only retireSignatureSlot retires.
  assert.equal(
    parseCustomizationPatch(slotPatch(businesses[0], { lifecycle: 'retired' }))
      .status,
    'invalid',
  );
});

test('an amend on a slot the base moved is refused by the stale guard', () => {
  // A first-party base that ships the slot at a later revision than the
  // tenant's edit was made against: replay applies the base, then the amend.
  const c = businesses[1];
  const record = signedRecord(c);
  const moved = structuredClone(record.authored);
  (slotOf(moved, slotId(c))!.consent as Json).revision = 2;
  const replayed = applyCustomizationPatches(moved, [
    CustomizationPatchSchema.parse(amend(c, { revision: 3 })),
  ]);
  assert.equal(
    refusedWith(replayed),
    `The consent of “${c.slot}” changed while this form was open (it is now revision 2); open Change consent wording again.`,
  );
  // On the tenant's own slot the amend replays unchanged.
  const own = applyCustomizationPatches(structuredClone(record.authored), [
    CustomizationPatchSchema.parse(amend(c, { revision: 3 })),
  ]);
  assert.equal(own.status, 'applied');
});
