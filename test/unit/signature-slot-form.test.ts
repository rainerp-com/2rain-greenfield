/**
 * SIGN-SLOT-CUSTOMIZE slice S3 (design note sections 3.1, 5.1, 5.2 and 5.5):
 * the owner adds a signature slot from the Customize screen, and the
 * assistant drafts the same change, without ever naming an ID or a consent
 * revision. Built through Customize patches for several businesses; no code
 * names one.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CONSENT_REVISION_UNREAD,
  CustomizationPatchSchema,
  DRAFTER_EXCEPTIONS,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftConsentChange,
  draftPatchFromRequest,
  draftSignatureSlot,
  draftSlotRetire,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  consentChangeForms,
  consentChangeSubmission,
  invitationWarningText,
  signatureSlotForms,
  signatureSlotSubmission,
} from '../../apps/web/src/customize-screen.js';
import { renderSignaturesSection } from '../../apps/web/src/surface-runtime.js';

type Json = Record<string, unknown>;
const id = (suffix: string) => 'northstar.app:' + suffix;
const words =
  'By typing my name and pressing Sign I agree to the attached document.';

const businesses = [
  { type: 'custom_hire_docket', label: 'Hire docket', signer: 'Guarantor' },
  { type: 'custom_change_order', label: 'Change order', signer: 'Homeowner' },
  { type: 'custom_bill_of_lading', label: 'Bill of lading', signer: 'Driver' },
] as const;
type Business = (typeof businesses)[number];

/** A record type, a contact link and a template, applied through Customize. */
function built(c: Business, extra: readonly unknown[] = []) {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const entity = id('entity.' + c.type);
  const result = applyCustomizationPatches(
    authored,
    [
      {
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
            entity,
            target: id('entity.party'),
            recipientScope: 'tenantShared',
            label: c.signer,
            required: false,
          },
        ],
      },
      {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.' + c.type),
        revisionId: id('revision.' + c.type + '_1'),
        previousRevisionId: null,
        entityId: entity,
        label: c.label,
        documentKind: 'workOrder',
        headerQueryId: id('query.' + c.type + '_get'),
        identityFieldId: id('field.' + c.type + '_name'),
        currencyFieldId: null,
        format: {
          locale: 'fr-CA',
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
            label: 'Name',
            fieldId: id('field.' + c.type + '_name'),
          },
        ],
        pageNumbers: true,
      },
      ...extra,
    ].map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.equal(result.status, 'applied', JSON.stringify(result));
  const next = (result as { authored: Json }).authored;
  const definition = normalizeApplicationPackage(next) as unknown as Json;
  const targets = customizationTargets(
    definition as unknown as Parameters<typeof customizationTargets>[0],
  );
  return { authored: next, definition, targets, entity };
}

const apply = (authored: Json, change: unknown) =>
  applyCustomizationPatches(authored, [CustomizationPatchSchema.parse(change)]);

for (const c of businesses)
  test(`sign-slot-form: ${c.label} gets a signature slot and its sign link in one change`, () => {
    const { authored, definition, targets, entity } = built(c);
    const target = targets.signatureTargets?.find((t) => t.entityId === entity);
    assert.ok(target, 'the record type is offered as a signature target');
    assert.deepEqual(target.templates, [
      {
        templateId: id('template.' + c.type),
        revisionId: id('revision.' + c.type + '_1'),
        label: c.label,
        locale: 'fr-CA',
      },
    ]);
    assert.deepEqual(
      target.signers.map((s) => s.relationId),
      [id('relation.' + c.type + '_' + c.signer.toLowerCase())],
    );
    // Only the text is required: one template, one signer, every default.
    const change = draftSignatureSlot(
      definition as never,
      targets.signatureTargets ?? [],
      targets.customerLinkTargets ?? [],
      { kind: 'addSignatureSlot', entityId: entity, consentText: words },
      7,
    ) as unknown as { kind: string; patches: Json[] };
    assert.equal(change.kind, 'changeSet');
    const [slot, link] = change.patches as [Json, Json];
    assert.equal(slot.fieldId, id('field.custom_' + c.type + '_signature'));
    assert.deepEqual(slot.consent, {
      consentId: id('consent.custom_' + c.type + '_signature'),
      revision: 7,
      locale: 'fr-CA',
      title: `${c.label} consent`,
      text: words,
    });
    assert.equal(link.kind, 'declareCustomerLink');
    assert.equal(link.label, 'Send for signature');
    assert.deepEqual(link.purpose, {
      kind: 'sign',
      templateId: id('template.' + c.type),
      revisionId: id('revision.' + c.type + '_1'),
      disclosedFieldIds: [id('field.' + c.type + '_name')],
      includeCompanyName: true,
      fieldId: slot.fieldId,
      position: 1,
    });
    const applied = apply(authored, change);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
  });

test('sign-slot-form: the owner’s words are stored as NFC; a retired name gets a new ID stem', () => {
  const c = businesses[0];
  const { authored, definition, targets, entity } = built(c);
  const decomposed =
    'Je soussigné accepte le document ci-joint et ses conditions.';
  const first = draftSignatureSlot(
    definition as never,
    targets.signatureTargets ?? [],
    targets.customerLinkTargets ?? [],
    {
      kind: 'addSignatureSlot',
      entityId: entity,
      label: 'Customer signature',
      consentTitle: 'Conditions de location',
      consentText: decomposed,
      locale: 'fr-CA',
    },
    1,
  ) as unknown as { patches: Json[] };
  const slot = first.patches[0]!;
  assert.equal(
    (slot.consent as Json).text,
    decomposed.normalize('NFC'),
    'the consent was stored in a form the schema refuses',
  );
  const added = apply(authored, first);
  assert.equal(added.status, 'applied', JSON.stringify(added));
  const retired = apply((added as { authored: Json }).authored, {
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: slot.fieldId,
    retireCustomerLinks: [(first.patches[1] as Json).definitionId],
  });
  assert.equal(retired.status, 'applied', JSON.stringify(retired));
  const after = normalizeApplicationPackage(
    (retired as { authored: Json }).authored,
  ) as unknown as Json;
  const again = draftSignatureSlot(
    after as never,
    customizationTargets(after as never).signatureTargets ?? [],
    customizationTargets(after as never).customerLinkTargets ?? [],
    {
      kind: 'addSignatureSlot',
      entityId: entity,
      label: 'Customer signature',
      consentText: words,
      linkLabel: 'Send for signature again',
    },
    2,
  ) as unknown as { patches: Json[] };
  assert.equal(
    again.patches[0]!.fieldId,
    id('field.custom_' + c.type + '_customer_signature_2'),
  );
  assert.equal(
    (again.patches[0]!.consent as Json).consentId,
    id('consent.custom_' + c.type + '_customer_signature_2'),
    'a new slot shared a retired slot’s consent ID',
  );
  const readded = apply((retired as { authored: Json }).authored, again);
  assert.equal(readded.status, 'applied', JSON.stringify(readded));
});

test('sign-slot-form: the Customize form lists the targets and posts the choices', () => {
  const { targets, entity } = built(businesses[1]);
  const html = signatureSlotForms(targets as never);
  assert.match(html, /Ask a contact to sign · Change order/u);
  assert.match(html, /name="kind" value="addSignatureSlot"/u);
  assert.ok(html.includes(`value="${entity}"`));
  assert.match(html, /<option value="fr-CA" selected>/u);
  assert.match(html, /Draft signature slot/u);
  assert.ok(
    !/revision"\s+type="number"/u.test(html),
    'the form asks for a number',
  );
  assert.deepEqual(
    signatureSlotSubmission({
      kind: 'addSignatureSlot',
      action: 'draft',
      entityId: entity,
      revisionId: id('revision.custom_change_order_1'),
      contactRelationId: id('relation.custom_change_order_homeowner'),
      label: 'Homeowner signature',
      signerLabel: '',
      capacityLabel: 'Homeowner',
      consentTitle: '',
      consentText: ' Line one\r\nLine two of the agreement. ',
      locale: 'en-CA',
      linkLabel: 'Sign the change order',
    }),
    {
      kind: 'addSignatureSlot',
      entityId: entity,
      revisionId: id('revision.custom_change_order_1'),
      contactRelationId: id('relation.custom_change_order_homeowner'),
      label: 'Homeowner signature',
      capacityLabel: 'Homeowner',
      consentText: 'Line one\nLine two of the agreement.',
      locale: 'en-CA',
      linkLabel: 'Sign the change order',
    },
  );
  // No target: the panel says what is missing.
  assert.match(
    signatureSlotForms({
      documentTargets: [{ entityId: entity, label: 'X' }],
    } as never),
    /Signing needs a record type with a document template and a link to a contact/u,
  );
});

function scripted(answers: readonly { tool: string; input: unknown }[]) {
  let index = 0;
  const model: DraftingModel = {
    modelId: 'sign-slot-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: 'c' + String(index),
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
  return model;
}

async function drafted(
  targets: CustomizationTargets,
  definition: Json,
  kind: string,
  input: unknown,
  floor: (consentId: string) => Promise<number | null>,
) {
  return draftPatchFromRequest(
    scripted([
      { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
      { tool: DRAFT_CUSTOMIZATION_TOOL, input },
      { tool: DRAFT_CUSTOMIZATION_TOOL, input },
      { tool: DRAFT_CUSTOMIZATION_TOOL, input },
    ]),
    'customers should sign the hire docket',
    targets,
    { definition, consentRevisionFloor: floor, maximumRepairs: 0 },
  );
}

test('sign-slot-drafter: the assistant drafts the slot and its link; the revision is the server’s', async () => {
  const c = businesses[0];
  const { targets, definition, entity } = built(c);
  const asked: string[] = [];
  const selection = {
    kind: 'addDocumentField',
    type: 'signature',
    entity,
    label: 'Guarantor signature',
    consentText: words,
  };
  const proposal = await drafted(
    targets,
    definition,
    'addDocumentField',
    selection,
    (consentId) => {
      asked.push(consentId);
      return Promise.resolve(4);
    },
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  const patch = (proposal as { patch: { patches: Json[] } }).patch;
  assert.deepEqual(asked, [
    id('consent.custom_' + c.type + '_guarantor_signature'),
  ]);
  assert.equal(
    (patch.patches[0]!.consent as Json).revision,
    5,
    'the drafter proposed a stored revision',
  );
  assert.equal(patch.patches[1]!.kind, 'declareCustomerLink');
  // C10: no stored maximum, nothing drafted.
  const unread = await drafted(
    targets,
    definition,
    'addDocumentField',
    selection,
    () => Promise.resolve(null),
  );
  assert.equal(unread.status, 'invalid');
  assert.deepEqual((unread as { issues: readonly string[] }).issues, [
    CONSENT_REVISION_UNREAD,
  ]);
});

test('sign-slot-drafter: a consent change steps up past a stored revision', async () => {
  const c = businesses[2];
  const first = built(c);
  const change = draftSignatureSlot(
    first.definition as never,
    first.targets.signatureTargets ?? [],
    first.targets.customerLinkTargets ?? [],
    { kind: 'addSignatureSlot', entityId: first.entity, consentText: words },
    1,
  );
  const { definition, targets } = built(c, [change]);
  const slot = targets.signatureSlots?.find((s) => s.entityId === first.entity);
  assert.ok(slot, 'the slot is listed for Change consent wording');
  const proposal = await drafted(
    targets,
    definition,
    'amendSignatureConsent',
    {
      kind: 'amendSignatureConsent',
      slot: slot.label,
      consentText: words + ' Including the fuel charge.',
    },
    () => Promise.resolve(1500),
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  const steps = (proposal as { patch: { patches: Json[] } }).patch.patches;
  assert.deepEqual(
    steps.map((m) => [m.fromRevision, m.revision]),
    [
      [1, 1001],
      [1001, 1501],
    ],
  );
  assert.ok(!('amendSignatureConsent' in DRAFTER_EXCEPTIONS));
});

test('sign-slot-publish-warning: publish and Roll back say waiting invitations end (§5.4)', () => {
  assert.equal(invitationWarningText(0, 'publishing'), '');
  assert.equal(
    invitationWarningText(3, 'publishing'),
    '3 signature invitations are waiting for a contact; publishing ends them, and staff will need to request those signatures again.',
  );
  assert.equal(
    invitationWarningText(1, 'rolling back'),
    '1 signature invitation is waiting for a contact; rolling back ends it, and staff will need to request that signature again.',
  );
  // Unreadable: the warning without a number (K10).
  assert.match(
    invitationWarningText(null, 'publishing'),
    /^Signature invitations waiting for a contact, if any, end when this is published/u,
  );
});

test('sign-slot-open-line: an open line says the consent revision, or that its invitation ended (§6)', () => {
  const line = (invitationLive: boolean) =>
    renderSignaturesSection(
      {
        roots: [],
        lines: [
          {
            fieldId: 'northstar.app:field.signature',
            label: 'Customer signature',
            definitionId: 'northstar.app:link.sign',
            status: 'open',
            pointerRevision: 2,
            versionId: '00000000-0000-4000-8000-000000000001',
            fileName: 'Agreement.pdf',
            changedSince: false,
            canVoid: false,
            consentRevision: 3,
            invitationLive,
            outcomes: [],
          },
        ],
      },
      { surfaceId: 's', recordId: 'r', companyId: 'c' },
      undefined,
    );
  assert.match(
    line(true),
    /Awaiting signature — v2, under consent revision 3\./u,
  );
  const ended = line(false);
  assert.ok(
    !ended.includes('Awaiting signature'),
    'a dead invitation read Awaiting signature',
  );
  assert.match(
    ended,
    /The invitation has ended\. Request the signature again\./u,
  );
});

test('sign-slot-form: a second slot on the same record type gets a link name of its own', () => {
  const c = businesses[0];
  const first = built(c);
  const firstChange = draftSignatureSlot(
    first.definition as never,
    first.targets.signatureTargets ?? [],
    first.targets.customerLinkTargets ?? [],
    { kind: 'addSignatureSlot', entityId: first.entity, consentText: words },
    1,
  );
  const second = built(c, [firstChange]);
  const change = draftSignatureSlot(
    second.definition as never,
    second.targets.signatureTargets ?? [],
    second.targets.customerLinkTargets ?? [],
    {
      kind: 'addSignatureSlot',
      entityId: first.entity,
      label: 'Owner signature',
      consentText: words,
    },
    1,
  ) as unknown as { patches: Json[] };
  assert.equal(
    change.patches[1]!.label,
    'Send for signature (Owner signature)',
    'the default link name collided with an existing link',
  );
  const applied = apply(second.authored, change);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
});

test('sign-slot-consent-form: Change consent wording drafts the next revision from the form it was opened at (5.2)', () => {
  const c = businesses[1];
  const first = built(c);
  const add = draftSignatureSlot(
    first.definition as never,
    first.targets.signatureTargets ?? [],
    first.targets.customerLinkTargets ?? [],
    { kind: 'addSignatureSlot', entityId: first.entity, consentText: words },
    1,
  );
  const live = built(c, [add]);
  const slots = live.targets.signatureSlots ?? [];
  const html = consentChangeForms(live.targets as never);
  assert.match(html, /Change consent wording · Signature/u);
  assert.match(html, /name="fromRevision" value="1"/u);
  const value = consentChangeSubmission({
    kind: 'amendSignatureConsent',
    action: 'draft',
    fieldId: slots[0]!.fieldId,
    fromRevision: '1',
    consentTitle: '',
    consentText: words + ' Including the fuel charge.',
    locale: 'en-US',
  });
  const amended = draftConsentChange(slots, value, { next: 4, steps: [4] });
  const applied = apply(live.authored, amended);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  assert.deepEqual(
    {
      ...(amended as unknown as Json),
      text: undefined,
    },
    {
      kind: 'amendSignatureConsent',
      schemaVersion: 'northstar.signature-consent-amend/v1',
      fieldId: slots[0]!.fieldId,
      fromRevision: 1,
      revision: 4,
      locale: 'en-US',
      title: `${c.label} consent`,
      text: undefined,
    },
  );
  // A form opened at revision 1 after revision 4 was published: C6.
  const stale = apply(
    (applied as { authored: Json }).authored,
    draftConsentChange(slots, value, { next: 5, steps: [5] }),
  );
  assert.equal(stale.status, 'refused');
});

test('sign-slot-retire-form: Retire drafts the slot retire with its sign links (5.3)', () => {
  const c = businesses[2];
  const first = built(c);
  const add = draftSignatureSlot(
    first.definition as never,
    first.targets.signatureTargets ?? [],
    first.targets.customerLinkTargets ?? [],
    { kind: 'addSignatureSlot', entityId: first.entity, consentText: words },
    1,
  ) as unknown as { patches: Json[] };
  const live = built(c, [add]);
  const slot = live.targets.signatureSlots![0]!;
  assert.match(
    consentChangeForms(live.targets as never),
    /Retire · Signature/u,
  );
  const retire = draftSlotRetire(
    live.definition as never,
    live.targets.signatureSlots ?? [],
    slot.fieldId,
  );
  assert.deepEqual(retire, {
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: slot.fieldId,
    retireCustomerLinks: [add.patches[1]!.definitionId],
  });
  const applied = apply(live.authored, retire);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
});
