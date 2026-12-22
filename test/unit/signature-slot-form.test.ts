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
  renderReleaseDiff,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { consentRevisionPlan } from '../../packages/customization/src/signature-consent.js';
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
  // P4: the language follows the chosen document unless the owner picks one.
  assert.match(
    html,
    /<option value="" selected>The document’s language \(fr-CA\)<\/option>/u,
  );
  assert.ok(
    !/value="fr-CA" selected/u.test(html),
    'a language was preselected',
  );
  // P3: the link name is the server's free default unless the owner types one.
  assert.match(
    html,
    /name="linkLabel" maxlength="80" placeholder="Send for signature">/u,
  );
  // P9: no browser length check that counts UTF-16 units.
  assert.ok(
    !/minlength|maxlength="4000"/u.test(html),
    'the browser counts the consent differently from the server',
  );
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
  // BATCH-255: words nobody chose are said to the person who asked.
  const said = (proposal as { assumed?: readonly string[] }).assumed ?? [];
  assert.equal(said.length, 1, 'the assumed words are not said');
  assert.match(
    said[0]!,
    /did not say what the signer signs as, so the draft says “Authorized representative”/u,
  );
  assert.ok(JSON.stringify(patch).includes('Authorized representative'));
  const chosen = await drafted(
    targets,
    definition,
    'addDocumentField',
    { ...selection, capacityLabel: 'Customer' },
    () => Promise.resolve(4),
  );
  assert.equal(chosen.status, 'parsed');
  assert.equal('assumed' in chosen, false);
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

// ------------------------------------------------------------ fix round 1

const party = id('entity.party');
/** Hire docket with two links to a contact: Guarantor, then Customer. */
function twoContactLinks() {
  const c = businesses[0];
  return built(c, [
    {
      kind: 'addLink',
      entity: id('entity.' + c.type),
      target: party,
      recipientScope: 'tenantShared',
      label: 'Customer',
      required: false,
    },
  ]);
}

test('sign-slot-two-contacts: each contact link is named by its own label; the chosen one is bound and an empty choice is refused (F1)', () => {
  const { authored, definition, targets, entity } = twoContactLinks();
  const guarantor = id('relation.custom_hire_docket_guarantor');
  const customer = id('relation.custom_hire_docket_customer');
  const target = targets.signatureTargets?.find((t) => t.entityId === entity);
  assert.ok(target);
  assert.deepEqual(
    target.signers.map((s) => [s.relationId, s.label]),
    [
      [guarantor, 'Guarantor'],
      [customer, 'Customer'],
    ],
    'two contact links were labelled by the record type they point at',
  );
  const html = signatureSlotForms(targets as never);
  const who = /<select name="contactRelationId" required>(.*?)<\/select>/u.exec(
    html,
  )?.[1];
  assert.ok(who, 'Who signs is not a required choice with two links');
  const options = [
    ...who.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)</gu),
  ].map((m) => [m[1] ?? '', m[2] === ' selected', m[3] ?? ''] as const);
  assert.deepEqual(
    options.map((o) => o[0]),
    ['', guarantor, customer],
    'a contact link was preselected and would be posted unchosen',
  );
  assert.deepEqual(
    options.filter((o) => o[1]).map((o) => o[0]),
    [''],
    'a contact link was preselected and would be posted unchosen',
  );
  assert.ok(
    options[1]![2]!.includes('Guarantor') &&
      options[2]![2]!.includes('Customer'),
    `the two links read alike: ${JSON.stringify(options)}`,
  );
  // The owner chooses Customer: Customer is bound on the slot and the link.
  const form = (relation: string) =>
    signatureSlotSubmission({
      kind: 'addSignatureSlot',
      action: 'draft',
      entityId: entity,
      revisionId: '',
      contactRelationId: relation,
      label: 'Signature',
      signerLabel: '',
      capacityLabel: 'Authorized representative',
      consentTitle: '',
      consentText: words,
      locale: '',
      linkLabel: '',
    });
  const change = draftSignatureSlot(
    definition as never,
    targets.signatureTargets ?? [],
    targets.customerLinkTargets ?? [],
    form(customer),
    1,
  ) as unknown as { patches: Json[] };
  const [slot, link] = change.patches as [Json, Json];
  const signer = (slot.signers as Json[])[0]!;
  assert.deepEqual(
    signer.party,
    { kind: 'contact', relationId: customer },
    'the slot bound a contact link the owner did not choose',
  );
  assert.equal(signer.label, 'Customer');
  assert.equal(
    link.contactRelationId,
    customer,
    'the sign link names another contact link than the slot',
  );
  const applied = apply(authored, change);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  // The approver reads which link names the signer.
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: definition as never,
    storage: [],
    to: normalizeApplicationPackage(
      (applied as { authored: Json }).authored,
    ) as never,
  }).text;
  assert.ok(
    text.includes(
      'The contact in the link “Customer” signs, shown as “Customer”, and signs as “Authorized representative”.',
    ),
    text,
  );
  // The empty first choice is refused, never guessed.
  assert.throws(
    () =>
      draftSignatureSlot(
        definition as never,
        targets.signatureTargets ?? [],
        targets.customerLinkTargets ?? [],
        form(''),
        1,
      ),
    /Hire docket has more than one contact link; choose one\./u,
    'an empty Who signs was drafted with a guessed contact',
  );
});

test('sign-slot-slot-by-type: the assistant finds a consent change’s slot within its record type, never the first of that name (P1)', async () => {
  const docket = businesses[0];
  const order = businesses[1];
  const first = built(docket, [
    {
      kind: 'addRecordType',
      label: order.label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: id('entity.' + order.type),
      target: party,
      recipientScope: 'tenantShared',
      label: order.signer,
      required: false,
    },
    {
      kind: 'addDocumentTemplateRevision',
      schemaVersion: 'northstar.document-template-revision/v1',
      templateId: id('template.' + order.type),
      revisionId: id('revision.' + order.type + '_1'),
      previousRevisionId: null,
      entityId: id('entity.' + order.type),
      label: order.label,
      documentKind: 'workOrder',
      headerQueryId: id('query.' + order.type + '_get'),
      identityFieldId: id('field.' + order.type + '_name'),
      currencyFieldId: null,
      format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      },
      layout: [{ kind: 'heading', text: order.label }],
      pageNumbers: true,
    },
  ]);
  const slotOn = (entityId: string) =>
    draftSignatureSlot(
      first.definition as never,
      first.targets.signatureTargets ?? [],
      first.targets.customerLinkTargets ?? [],
      { kind: 'addSignatureSlot', entityId, consentText: words },
      1,
    );
  const orderEntity = id('entity.' + order.type);
  // Both record types get a slot named "Signature".
  const both = applyCustomizationPatches(first.authored, [
    CustomizationPatchSchema.parse(slotOn(first.entity)),
    CustomizationPatchSchema.parse(slotOn(orderEntity)),
  ]);
  assert.equal(both.status, 'applied', JSON.stringify(both));
  const definition = normalizeApplicationPackage(
    (both as { authored: Json }).authored,
  ) as unknown as Json;
  const targets = customizationTargets(definition as never);
  assert.equal(targets.signatureSlots?.length, 2);
  // The legends name the record type (P2).
  const html = consentChangeForms(targets as never);
  assert.match(html, /Retire · Signature on Hire docket/u);
  assert.match(html, /Retire · Signature on Change order/u);
  assert.match(html, /Change consent wording · Signature on Change order/u);
  const ask = (extra: Json) =>
    drafted(
      targets,
      definition,
      'amendSignatureConsent',
      {
        kind: 'amendSignatureConsent',
        slot: 'Signature',
        consentText: words + ' Including the fuel charge.',
        ...extra,
      },
      () => Promise.resolve(1),
    );
  const named = await ask({ entity: orderEntity });
  assert.equal(named.status, 'parsed', JSON.stringify(named));
  assert.equal(
    (named as { patch: Json }).patch.fieldId,
    id('field.custom_' + order.type + '_signature'),
    'the consent change landed on another record type’s slot of that name',
  );
  const unnamed = await ask({});
  assert.notEqual(
    unnamed.status,
    'parsed',
    'a slot name two record types share was resolved to the first',
  );
  assert.match(
    JSON.stringify(unnamed),
    /More than one record type has a signature slot named “Signature”/u,
  );
});

test('sign-slot-consent-prefill: Change consent wording starts from the current words (P8)', () => {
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
  const html = consentChangeForms(live.targets as never);
  assert.ok(
    html.includes(
      `<textarea name="consentText" rows="5" required>${words}</textarea>`,
    ),
    'the consent textarea did not start from the current words',
  );
});

test('sign-slot-change-set-links: two slots in one change set get link names of their own (P7)', async () => {
  const c = businesses[0];
  const { targets, definition, entity, authored } = built(c);
  const member = (label: string) => ({
    kind: 'addDocumentField',
    type: 'signature',
    entity,
    label,
    consentText: words,
  });
  const proposal = await drafted(
    targets,
    definition,
    'addDocumentField',
    {
      kind: 'changeSet',
      patches: [member('Guarantor signature'), member('Witness signature')],
    },
    () => Promise.resolve(0),
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  const patches = (proposal as { patch: { patches: Json[] } }).patch.patches;
  const links = patches.filter((p) => p.kind === 'declareCustomerLink');
  assert.deepEqual(
    links.map((l) => l.label),
    ['Send for signature', 'Send for signature (Witness signature)'],
    'two sign links in one change set share a name',
  );
  const applied = apply(authored, (proposal as { patch: unknown }).patch);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
});

test('sign-slot-counted-as-stored: the consent is counted in code points, as the server counts it (P9)', async () => {
  const c = businesses[0];
  const { targets, definition, entity } = built(c);
  const add = (text: string) => ({
    kind: 'addSignatureSlot',
    entityId: entity,
    consentText: text,
  });
  // 15 astral characters are 30 UTF-16 units but 15 characters: refused.
  assert.throws(
    () =>
      draftSignatureSlot(
        definition as never,
        targets.signatureTargets ?? [],
        targets.customerLinkTargets ?? [],
        add('😀'.repeat(15)),
        1,
      ),
    /The consent text must be 20 to 4000 characters; it has 15\./u,
  );
  // 2,500 astral characters are 5,000 UTF-16 units: the assistant may draft them.
  const long = '😀'.repeat(2500);
  const proposal = await drafted(
    targets,
    definition,
    'addDocumentField',
    {
      kind: 'addDocumentField',
      type: 'signature',
      entity,
      consentText: long,
    },
    () => Promise.resolve(0),
  );
  assert.equal(
    proposal.status,
    'parsed',
    JSON.stringify(proposal).slice(0, 400),
  );
});

test('sign-slot-ceiling: a next revision past the schema’s maximum is C10, not a schema error (P10)', () => {
  assert.equal(consentRevisionPlan(0, 1_000_000), null);
  assert.equal(consentRevisionPlan(1_000_000, 0), null);
  assert.deepEqual(consentRevisionPlan(0, 999_999), {
    next: 1_000_000,
    steps: [1_000_000],
  });
});
