"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SIGN-SLOT-CUSTOMIZE slice S3 (design note sections 3.1, 5.1, 5.2 and 5.5):
 * the owner adds a signature slot from the Customize screen, and the
 * assistant drafts the same change, without ever naming an ID or a consent
 * revision. Built through Customize patches for several businesses; no code
 * names one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const signature_consent_js_1 = require("../../packages/customization/src/signature-consent.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const id = (suffix) => 'northstar.app:' + suffix;
const words = 'By typing my name and pressing Sign I agree to the attached document.';
const businesses = [
    { type: 'custom_hire_docket', label: 'Hire docket', signer: 'Guarantor' },
    { type: 'custom_change_order', label: 'Change order', signer: 'Homeowner' },
    { type: 'custom_bill_of_lading', label: 'Bill of lading', signer: 'Driver' },
];
/** A record type, a contact link and a template, applied through Customize. */
function built(c, extra = []) {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const entity = id('entity.' + c.type);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [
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
    ].map((p) => index_js_2.CustomizationPatchSchema.parse(p)));
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    const next = result.authored;
    const definition = (0, index_js_1.normalizeApplicationPackage)(next);
    const targets = (0, index_js_2.customizationTargets)(definition);
    return { authored: next, definition, targets, entity };
}
const apply = (authored, change) => (0, index_js_2.applyCustomizationPatches)(authored, [index_js_2.CustomizationPatchSchema.parse(change)]);
for (const c of businesses)
    (0, node_test_1.default)(`sign-slot-form: ${c.label} gets a signature slot and its sign link in one change`, () => {
        const { authored, definition, targets, entity } = built(c);
        const target = targets.signatureTargets?.find((t) => t.entityId === entity);
        strict_1.default.ok(target, 'the record type is offered as a signature target');
        strict_1.default.deepEqual(target.templates, [
            {
                templateId: id('template.' + c.type),
                revisionId: id('revision.' + c.type + '_1'),
                label: c.label,
                locale: 'fr-CA',
            },
        ]);
        strict_1.default.deepEqual(target.signers.map((s) => s.relationId), [id('relation.' + c.type + '_' + c.signer.toLowerCase())]);
        // Only the text is required: one template, one signer, every default.
        const change = (0, index_js_2.draftSignatureSlot)(definition, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: entity, consentText: words }, 7);
        strict_1.default.equal(change.kind, 'changeSet');
        const [slot, link] = change.patches;
        strict_1.default.equal(slot.fieldId, id('field.custom_' + c.type + '_signature'));
        strict_1.default.deepEqual(slot.consent, {
            consentId: id('consent.custom_' + c.type + '_signature'),
            revision: 7,
            locale: 'fr-CA',
            title: `${c.label} consent`,
            text: words,
        });
        strict_1.default.equal(link.kind, 'declareCustomerLink');
        strict_1.default.equal(link.label, 'Send for signature');
        strict_1.default.deepEqual(link.purpose, {
            kind: 'sign',
            templateId: id('template.' + c.type),
            revisionId: id('revision.' + c.type + '_1'),
            disclosedFieldIds: [id('field.' + c.type + '_name')],
            includeCompanyName: true,
            fieldId: slot.fieldId,
            position: 1,
        });
        const applied = apply(authored, change);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    });
(0, node_test_1.default)('sign-slot-form: the owner’s words are stored as NFC; a retired name gets a new ID stem', () => {
    const c = businesses[0];
    const { authored, definition, targets, entity } = built(c);
    const decomposed = 'Je soussigné accepte le document ci-joint et ses conditions.';
    const first = (0, index_js_2.draftSignatureSlot)(definition, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], {
        kind: 'addSignatureSlot',
        entityId: entity,
        label: 'Customer signature',
        consentTitle: 'Conditions de location',
        consentText: decomposed,
        locale: 'fr-CA',
    }, 1);
    const slot = first.patches[0];
    strict_1.default.equal(slot.consent.text, decomposed.normalize('NFC'), 'the consent was stored in a form the schema refuses');
    const added = apply(authored, first);
    strict_1.default.equal(added.status, 'applied', JSON.stringify(added));
    const retired = apply(added.authored, {
        kind: 'retireSignatureSlot',
        schemaVersion: 'northstar.signature-slot-retire/v1',
        fieldId: slot.fieldId,
        retireCustomerLinks: [first.patches[1].definitionId],
    });
    strict_1.default.equal(retired.status, 'applied', JSON.stringify(retired));
    const after = (0, index_js_1.normalizeApplicationPackage)(retired.authored);
    const again = (0, index_js_2.draftSignatureSlot)(after, (0, index_js_2.customizationTargets)(after).signatureTargets ?? [], (0, index_js_2.customizationTargets)(after).customerLinkTargets ?? [], {
        kind: 'addSignatureSlot',
        entityId: entity,
        label: 'Customer signature',
        consentText: words,
        linkLabel: 'Send for signature again',
    }, 2);
    strict_1.default.equal(again.patches[0].fieldId, id('field.custom_' + c.type + '_customer_signature_2'));
    strict_1.default.equal(again.patches[0].consent.consentId, id('consent.custom_' + c.type + '_customer_signature_2'), 'a new slot shared a retired slot’s consent ID');
    const readded = apply(retired.authored, again);
    strict_1.default.equal(readded.status, 'applied', JSON.stringify(readded));
});
(0, node_test_1.default)('sign-slot-form: the Customize form lists the targets and posts the choices', () => {
    const { targets, entity } = built(businesses[1]);
    const html = (0, customize_screen_js_1.signatureSlotForms)(targets);
    strict_1.default.match(html, /Ask a contact to sign · Change order/u);
    strict_1.default.match(html, /name="kind" value="addSignatureSlot"/u);
    strict_1.default.ok(html.includes(`value="${entity}"`));
    // P4: the language follows the chosen document unless the owner picks one.
    strict_1.default.match(html, /<option value="" selected>The document’s language \(fr-CA\)<\/option>/u);
    strict_1.default.ok(!/value="fr-CA" selected/u.test(html), 'a language was preselected');
    // P3: the link name is the server's free default unless the owner types one.
    strict_1.default.match(html, /name="linkLabel" maxlength="80" placeholder="Send for signature">/u);
    // P9: no browser length check that counts UTF-16 units.
    strict_1.default.ok(!/minlength|maxlength="4000"/u.test(html), 'the browser counts the consent differently from the server');
    strict_1.default.match(html, /Draft signature slot/u);
    strict_1.default.ok(!/revision"\s+type="number"/u.test(html), 'the form asks for a number');
    strict_1.default.deepEqual((0, customize_screen_js_1.signatureSlotSubmission)({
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
    }), {
        kind: 'addSignatureSlot',
        entityId: entity,
        revisionId: id('revision.custom_change_order_1'),
        contactRelationId: id('relation.custom_change_order_homeowner'),
        label: 'Homeowner signature',
        capacityLabel: 'Homeowner',
        consentText: 'Line one\nLine two of the agreement.',
        locale: 'en-CA',
        linkLabel: 'Sign the change order',
    });
    // No target: the panel says what is missing.
    strict_1.default.match((0, customize_screen_js_1.signatureSlotForms)({
        documentTargets: [{ entityId: entity, label: 'X' }],
    }), /Signing needs a record type with a document template and a link to a contact/u);
});
function scripted(answers) {
    let index = 0;
    const model = {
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
async function drafted(targets, definition, kind, input, floor) {
    return (0, index_js_2.draftPatchFromRequest)(scripted([
        { tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ]), 'customers should sign the hire docket', targets, { definition, consentRevisionFloor: floor, maximumRepairs: 0 });
}
(0, node_test_1.default)('sign-slot-drafter: the assistant drafts the slot and its link; the revision is the server’s', async () => {
    const c = businesses[0];
    const { targets, definition, entity } = built(c);
    const asked = [];
    const selection = {
        kind: 'addDocumentField',
        type: 'signature',
        entity,
        label: 'Guarantor signature',
        consentText: words,
    };
    const proposal = await drafted(targets, definition, 'addDocumentField', selection, (consentId) => {
        asked.push(consentId);
        return Promise.resolve(4);
    });
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const patch = proposal.patch;
    strict_1.default.deepEqual(asked, [
        id('consent.custom_' + c.type + '_guarantor_signature'),
    ]);
    strict_1.default.equal(patch.patches[0].consent.revision, 5, 'the drafter proposed a stored revision');
    strict_1.default.equal(patch.patches[1].kind, 'declareCustomerLink');
    // BATCH-255: words nobody chose are said to the person who asked.
    const said = proposal.assumed ?? [];
    strict_1.default.equal(said.length, 1, 'the assumed words are not said');
    strict_1.default.match(said[0], /did not say what the signer signs as, so the draft says “Authorized representative”/u);
    strict_1.default.ok(JSON.stringify(patch).includes('Authorized representative'));
    const chosen = await drafted(targets, definition, 'addDocumentField', { ...selection, capacityLabel: 'Customer' }, () => Promise.resolve(4));
    strict_1.default.equal(chosen.status, 'parsed');
    strict_1.default.equal('assumed' in chosen, false);
    // C10: no stored maximum, nothing drafted.
    const unread = await drafted(targets, definition, 'addDocumentField', selection, () => Promise.resolve(null));
    strict_1.default.equal(unread.status, 'invalid');
    strict_1.default.deepEqual(unread.issues, [
        index_js_2.CONSENT_REVISION_UNREAD,
    ]);
});
(0, node_test_1.default)('sign-slot-drafter: a consent change steps up past a stored revision', async () => {
    const c = businesses[2];
    const first = built(c);
    const change = (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: first.entity, consentText: words }, 1);
    const { definition, targets } = built(c, [change]);
    const slot = targets.signatureSlots?.find((s) => s.entityId === first.entity);
    strict_1.default.ok(slot, 'the slot is listed for Change consent wording');
    const proposal = await drafted(targets, definition, 'amendSignatureConsent', {
        kind: 'amendSignatureConsent',
        slot: slot.label,
        consentText: words + ' Including the fuel charge.',
    }, () => Promise.resolve(1500));
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const steps = proposal.patch.patches;
    strict_1.default.deepEqual(steps.map((m) => [m.fromRevision, m.revision]), [
        [1, 1001],
        [1001, 1501],
    ]);
    strict_1.default.ok(!('amendSignatureConsent' in index_js_2.DRAFTER_EXCEPTIONS));
});
(0, node_test_1.default)('sign-slot-publish-warning: publish and Roll back say waiting invitations end (§5.4)', () => {
    strict_1.default.equal((0, customize_screen_js_1.invitationWarningText)(0, 'publishing'), '');
    strict_1.default.equal((0, customize_screen_js_1.invitationWarningText)(3, 'publishing'), '3 signature invitations are waiting for a contact; publishing ends them, and staff will need to request those signatures again.');
    strict_1.default.equal((0, customize_screen_js_1.invitationWarningText)(1, 'rolling back'), '1 signature invitation is waiting for a contact; rolling back ends it, and staff will need to request that signature again.');
    // Unreadable: the warning without a number (K10).
    strict_1.default.match((0, customize_screen_js_1.invitationWarningText)(null, 'publishing'), /^Signature invitations waiting for a contact, if any, end when this is published/u);
});
(0, node_test_1.default)('sign-slot-open-line: an open line says the consent revision, or that its invitation ended (§6)', () => {
    const line = (invitationLive) => (0, surface_runtime_js_1.renderSignaturesSection)({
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
    }, { surfaceId: 's', recordId: 'r', companyId: 'c' }, undefined);
    strict_1.default.match(line(true), /Awaiting signature — v2, under consent revision 3\./u);
    const ended = line(false);
    strict_1.default.ok(!ended.includes('Awaiting signature'), 'a dead invitation read Awaiting signature');
    strict_1.default.match(ended, /The invitation has ended\. Request the signature again\./u);
});
(0, node_test_1.default)('sign-slot-form: a second slot on the same record type gets a link name of its own', () => {
    const c = businesses[0];
    const first = built(c);
    const firstChange = (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: first.entity, consentText: words }, 1);
    const second = built(c, [firstChange]);
    const change = (0, index_js_2.draftSignatureSlot)(second.definition, second.targets.signatureTargets ?? [], second.targets.customerLinkTargets ?? [], {
        kind: 'addSignatureSlot',
        entityId: first.entity,
        label: 'Owner signature',
        consentText: words,
    }, 1);
    strict_1.default.equal(change.patches[1].label, 'Send for signature (Owner signature)', 'the default link name collided with an existing link');
    const applied = apply(second.authored, change);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
});
(0, node_test_1.default)('sign-slot-consent-form: Change consent wording drafts the next revision from the form it was opened at (5.2)', () => {
    const c = businesses[1];
    const first = built(c);
    const add = (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: first.entity, consentText: words }, 1);
    const live = built(c, [add]);
    const slots = live.targets.signatureSlots ?? [];
    const html = (0, customize_screen_js_1.consentChangeForms)(live.targets);
    strict_1.default.match(html, /Change consent wording · Signature/u);
    strict_1.default.match(html, /name="fromRevision" value="1"/u);
    const value = (0, customize_screen_js_1.consentChangeSubmission)({
        kind: 'amendSignatureConsent',
        action: 'draft',
        fieldId: slots[0].fieldId,
        fromRevision: '1',
        consentTitle: '',
        consentText: words + ' Including the fuel charge.',
        locale: 'en-US',
    });
    const amended = (0, index_js_2.draftConsentChange)(slots, value, { next: 4, steps: [4] });
    const applied = apply(live.authored, amended);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    strict_1.default.deepEqual({
        ...amended,
        text: undefined,
    }, {
        kind: 'amendSignatureConsent',
        schemaVersion: 'northstar.signature-consent-amend/v1',
        fieldId: slots[0].fieldId,
        fromRevision: 1,
        revision: 4,
        locale: 'en-US',
        title: `${c.label} consent`,
        text: undefined,
    });
    // A form opened at revision 1 after revision 4 was published: C6.
    const stale = apply(applied.authored, (0, index_js_2.draftConsentChange)(slots, value, { next: 5, steps: [5] }));
    strict_1.default.equal(stale.status, 'refused');
});
(0, node_test_1.default)('sign-slot-retire-form: Retire drafts the slot retire with its sign links (5.3)', () => {
    const c = businesses[2];
    const first = built(c);
    const add = (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: first.entity, consentText: words }, 1);
    const live = built(c, [add]);
    const slot = live.targets.signatureSlots[0];
    strict_1.default.match((0, customize_screen_js_1.consentChangeForms)(live.targets), /Retire · Signature/u);
    const retire = (0, index_js_2.draftSlotRetire)(live.definition, live.targets.signatureSlots ?? [], slot.fieldId);
    strict_1.default.deepEqual(retire, {
        kind: 'retireSignatureSlot',
        schemaVersion: 'northstar.signature-slot-retire/v1',
        fieldId: slot.fieldId,
        retireCustomerLinks: [add.patches[1].definitionId],
    });
    const applied = apply(live.authored, retire);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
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
(0, node_test_1.default)('sign-slot-two-contacts: each contact link is named by its own label; the chosen one is bound and an empty choice is refused (F1)', () => {
    const { authored, definition, targets, entity } = twoContactLinks();
    const guarantor = id('relation.custom_hire_docket_guarantor');
    const customer = id('relation.custom_hire_docket_customer');
    const target = targets.signatureTargets?.find((t) => t.entityId === entity);
    strict_1.default.ok(target);
    strict_1.default.deepEqual(target.signers.map((s) => [s.relationId, s.label]), [
        [guarantor, 'Guarantor'],
        [customer, 'Customer'],
    ], 'two contact links were labelled by the record type they point at');
    const html = (0, customize_screen_js_1.signatureSlotForms)(targets);
    const who = /<select name="contactRelationId" required>(.*?)<\/select>/u.exec(html)?.[1];
    strict_1.default.ok(who, 'Who signs is not a required choice with two links');
    const options = [
        ...who.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)</gu),
    ].map((m) => [m[1] ?? '', m[2] === ' selected', m[3] ?? '']);
    strict_1.default.deepEqual(options.map((o) => o[0]), ['', guarantor, customer], 'a contact link was preselected and would be posted unchosen');
    strict_1.default.deepEqual(options.filter((o) => o[1]).map((o) => o[0]), [''], 'a contact link was preselected and would be posted unchosen');
    strict_1.default.ok(options[1][2].includes('Guarantor') &&
        options[2][2].includes('Customer'), `the two links read alike: ${JSON.stringify(options)}`);
    // The owner chooses Customer: Customer is bound on the slot and the link.
    const form = (relation) => (0, customize_screen_js_1.signatureSlotSubmission)({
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
    const change = (0, index_js_2.draftSignatureSlot)(definition, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], form(customer), 1);
    const [slot, link] = change.patches;
    const signer = slot.signers[0];
    strict_1.default.deepEqual(signer.party, { kind: 'contact', relationId: customer }, 'the slot bound a contact link the owner did not choose');
    strict_1.default.equal(signer.label, 'Customer');
    strict_1.default.equal(link.contactRelationId, customer, 'the sign link names another contact link than the slot');
    const applied = apply(authored, change);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    // The approver reads which link names the signer.
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: definition,
        storage: [],
        to: (0, index_js_1.normalizeApplicationPackage)(applied.authored),
    }).text;
    strict_1.default.ok(text.includes('The contact in the link “Customer” signs, shown as “Customer”, and signs as “Authorized representative”.'), text);
    // The empty first choice is refused, never guessed.
    strict_1.default.throws(() => (0, index_js_2.draftSignatureSlot)(definition, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], form(''), 1), /Hire docket has more than one contact link; choose one\./u, 'an empty Who signs was drafted with a guessed contact');
});
(0, node_test_1.default)('sign-slot-slot-by-type: the assistant finds a consent change’s slot within its record type, never the first of that name (P1)', async () => {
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
    const slotOn = (entityId) => (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId, consentText: words }, 1);
    const orderEntity = id('entity.' + order.type);
    // Both record types get a slot named "Signature".
    const both = (0, index_js_2.applyCustomizationPatches)(first.authored, [
        index_js_2.CustomizationPatchSchema.parse(slotOn(first.entity)),
        index_js_2.CustomizationPatchSchema.parse(slotOn(orderEntity)),
    ]);
    strict_1.default.equal(both.status, 'applied', JSON.stringify(both));
    const definition = (0, index_js_1.normalizeApplicationPackage)(both.authored);
    const targets = (0, index_js_2.customizationTargets)(definition);
    strict_1.default.equal(targets.signatureSlots?.length, 2);
    // The legends name the record type (P2).
    const html = (0, customize_screen_js_1.consentChangeForms)(targets);
    strict_1.default.match(html, /Retire · Signature on Hire docket/u);
    strict_1.default.match(html, /Retire · Signature on Change order/u);
    strict_1.default.match(html, /Change consent wording · Signature on Change order/u);
    const ask = (extra) => drafted(targets, definition, 'amendSignatureConsent', {
        kind: 'amendSignatureConsent',
        slot: 'Signature',
        consentText: words + ' Including the fuel charge.',
        ...extra,
    }, () => Promise.resolve(1));
    const named = await ask({ entity: orderEntity });
    strict_1.default.equal(named.status, 'parsed', JSON.stringify(named));
    strict_1.default.equal(named.patch.fieldId, id('field.custom_' + order.type + '_signature'), 'the consent change landed on another record type’s slot of that name');
    const unnamed = await ask({});
    strict_1.default.notEqual(unnamed.status, 'parsed', 'a slot name two record types share was resolved to the first');
    strict_1.default.match(JSON.stringify(unnamed), /More than one record type has a signature slot named “Signature”/u);
});
(0, node_test_1.default)('sign-slot-consent-prefill: Change consent wording starts from the current words (P8)', () => {
    const c = businesses[1];
    const first = built(c);
    const add = (0, index_js_2.draftSignatureSlot)(first.definition, first.targets.signatureTargets ?? [], first.targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: first.entity, consentText: words }, 1);
    const live = built(c, [add]);
    const html = (0, customize_screen_js_1.consentChangeForms)(live.targets);
    strict_1.default.ok(html.includes(`<textarea name="consentText" rows="5" required>${words}</textarea>`), 'the consent textarea did not start from the current words');
});
(0, node_test_1.default)('sign-slot-change-set-links: two slots in one change set get link names of their own (P7)', async () => {
    const c = businesses[0];
    const { targets, definition, entity, authored } = built(c);
    const member = (label) => ({
        kind: 'addDocumentField',
        type: 'signature',
        entity,
        label,
        consentText: words,
    });
    const proposal = await drafted(targets, definition, 'addDocumentField', {
        kind: 'changeSet',
        patches: [member('Guarantor signature'), member('Witness signature')],
    }, () => Promise.resolve(0));
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const patches = proposal.patch.patches;
    const links = patches.filter((p) => p.kind === 'declareCustomerLink');
    strict_1.default.deepEqual(links.map((l) => l.label), ['Send for signature', 'Send for signature (Witness signature)'], 'two sign links in one change set share a name');
    const applied = apply(authored, proposal.patch);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
});
(0, node_test_1.default)('sign-slot-counted-as-stored: the consent is counted in code points, as the server counts it (P9)', async () => {
    const c = businesses[0];
    const { targets, definition, entity } = built(c);
    const add = (text) => ({
        kind: 'addSignatureSlot',
        entityId: entity,
        consentText: text,
    });
    // 15 astral characters are 30 UTF-16 units but 15 characters: refused.
    strict_1.default.throws(() => (0, index_js_2.draftSignatureSlot)(definition, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], add('😀'.repeat(15)), 1), /The consent text must be 20 to 4000 characters; it has 15\./u);
    // 2,500 astral characters are 5,000 UTF-16 units: the assistant may draft them.
    const long = '😀'.repeat(2500);
    const proposal = await drafted(targets, definition, 'addDocumentField', {
        kind: 'addDocumentField',
        type: 'signature',
        entity,
        consentText: long,
    }, () => Promise.resolve(0));
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal).slice(0, 400));
});
(0, node_test_1.default)('sign-slot-ceiling: a next revision past the schema’s maximum is C10, not a schema error (P10)', () => {
    strict_1.default.equal((0, signature_consent_js_1.consentRevisionPlan)(0, 1_000_000), null);
    strict_1.default.equal((0, signature_consent_js_1.consentRevisionPlan)(1_000_000, 0), null);
    strict_1.default.deepEqual((0, signature_consent_js_1.consentRevisionPlan)(0, 999_999), {
        next: 1_000_000,
        steps: [1_000_000],
    });
});
