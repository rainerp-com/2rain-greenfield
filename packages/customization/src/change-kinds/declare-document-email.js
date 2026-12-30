import { z } from 'zod';
import { EMAIL_NAMES, EMAIL_SUBJECT_MAXIMUM, EMAIL_WORDS_MAXIMUM, } from '../../../canonical-model/src/document-email.js';
import { oneLine, plainWords, } from '../../../canonical-model/src/document-send.js';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { copyEngineButtons } from '../apply/engine-buttons.js';
import { applyDocumentEmail } from '../apply/declare-document-email.js';
import { documentEmailOffers, } from '../document-email-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/**
 * The persisted member. A record type is sent one way:
 * declaring it again changes it, `remove` takes it off.
 */
export const DocumentEmailPatch = z.strictObject({
    kind: z.literal('declareDocumentEmail'),
    entity: draftId,
    remove: z.literal('yes').optional(),
    /** The PDF layout that is attached. */
    template: draftId.optional(),
    /** The document's link to the customer. */
    customer: draftId.optional(),
    /** The customer's text field with its email address. */
    address: draftId.optional(),
    /** Only without an Issue: the action that makes it final. */
    finalAction: draftId.optional(),
    /** Only without an Issue: the stages it may be sent in. */
    stages: z.array(draftId).max(32).optional(),
    subject: oneLine(EMAIL_SUBJECT_MAXIMUM).optional(),
    words: plainWords(EMAIL_WORDS_MAXIMUM).optional(),
    /** Days after the due date, written as text: "7, 14, 30". */
    remindDays: z
        .string()
        .regex(/^\d{1,3}(\s*,\s*\d{1,3}){0,5}$/u)
        .optional(),
    remindSubject: oneLine(EMAIL_SUBJECT_MAXIMUM).optional(),
    remindWords: plainWords(EMAIL_WORDS_MAXIMUM).optional(),
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
/** The drafter input: all of it but what is written for it. */
const DocumentEmailDraft = DocumentEmailPatch.omit({ buttons: true });
const names = Object.entries(EMAIL_NAMES)
    .map(([name, means]) => `{${name}} is ${means}`)
    .join(', ');
const pick = (key) => (offer) => offer[key];
/** SEND-MAIL-1 descriptor: one schema for the form and the drafter. */
export const documentEmailKind = defineChangeKind({
    kind: 'declareDocumentEmail',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_DOCUMENT_EMAIL_INVALID',
        repairable: false,
        rules: [
            'A document sent by email is a record type you built that belongs to a company, has stages, a link to its customer and a PDF layout in use, or a customer statement with a layout in use. A type with an Issue is sent by whoever may issue it; any other type names the action that makes it final and the stages it may be sent in, never a new or a cancelled one. The address is a text field of the customer, never of the document.',
        ],
    },
    replayEntity: (patch) => patch.entity,
    targets: { key: 'documentEmailOffers', offers: documentEmailOffers },
    // A statement of a customer is sent from the page of the account.
    brings: (patch) => patch.remove
        ? null
        : { entityId: patch.entity, acts: [{ action: 'emailPaper' }] },
    apply: (authored, patch) => {
        const refused = applyDocumentEmail(authored, patch);
        if (!refused)
            copyEngineButtons(authored, patch.buttons);
        return refused;
    },
    drafter: {
        input: DocumentEmailDraft,
        guidance: `Use declareDocumentEmail when people want to send a document (an invoice, a credit note, a quote) to its customer by email from the app. It adds "Send by email" to that record type: a person reads the address, subject, words and attached PDF, may change them, and says yes; nothing is ever sent without that yes and nothing is sent on its own. \`template\` is the PDF layout that is attached; add one with draftDocumentTemplate first when the type has none. \`customer\` is the document's link to the customer. \`address\` is the text field of that customer that holds its email address; add such a field to the customer first when there is none, or leave it out and the person types the address each time. \`subject\` and \`words\` are what each email starts with: ${names}. Leave \`finalAction\` and \`stages\` out for a type with an Issue; for any other type \`finalAction\` is the action that makes it final and \`stages\` are the stages it may be sent in. For customer statements \`entity\` is the customer type, \`template\` the statement layout, and \`customer\`, \`finalAction\` and \`stages\` are left out. For reminders of unpaid invoices give \`remindDays\` (days after the due date, written as text such as "7, 14, 30") with \`remindSubject\` and \`remindWords\`: the documents that are due for one are listed, and a person reads and approves each; none goes by itself. Declaring it again changes it; \`remove: "yes"\` takes it off. Publishing adds no permissions.`,
        examples: [
            {
                kind: 'declareDocumentEmail',
                entity: 'northstar.app:entity.custom_example_invoice',
                template: 'northstar.app:template.custom_example_invoice',
                customer: 'northstar.app:relation.custom_example_invoice_customer',
                address: 'northstar.app:field.custom_example_customer_email',
                subject: 'Invoice {number}',
                words: 'Hello {customer},\n\nYour invoice {number} is attached. The total is {total}.',
            },
        ],
    },
    builder: {
        listed: true,
        reviewLabel: () => 'Send by email',
        fields: [
            {
                name: 'template',
                label: 'Attach this PDF',
                control: 'select',
                options: pick('templates'),
            },
            {
                name: 'customer',
                label: 'Send it to',
                control: 'select',
                options: pick('customers'),
            },
            {
                name: 'address',
                label: 'Its email address is in (leave empty to type it each time)',
                control: 'select',
                options: pick('addresses'),
            },
            {
                name: 'finalAction',
                label: 'It is final after (only for a document without an Issue)',
                control: 'select',
                options: pick('actions'),
            },
            {
                name: 'stages',
                label: 'It may be sent while it is',
                control: 'checkboxes',
                options: pick('stages'),
            },
            {
                name: 'subject',
                label: 'The subject starts as',
                control: 'text',
                maxLength: EMAIL_SUBJECT_MAXIMUM,
            },
            {
                name: 'words',
                label: `The words start as (${names})`,
                control: 'textarea',
                maxLength: EMAIL_WORDS_MAXIMUM,
            },
            {
                name: 'remindDays',
                label: 'List unpaid ones for a reminder this many days after they were due (for example 7, 14, 30)',
                control: 'text',
                maxLength: 40,
            },
            {
                name: 'remindSubject',
                label: 'The subject of a reminder starts as',
                control: 'text',
                maxLength: EMAIL_SUBJECT_MAXIMUM,
            },
            {
                name: 'remindWords',
                label: 'The words of a reminder start as',
                control: 'textarea',
                maxLength: EMAIL_WORDS_MAXIMUM,
            },
            {
                name: 'remove',
                label: 'Take “Send by email” off instead',
                control: 'select',
                options: (offer) => offer.declared
                    ? [{ value: 'yes', label: 'Yes, take it off' }]
                    : [],
            },
        ],
        offerInput: (offer) => ({
            entity: offer.entityId,
        }),
        offerLabel: (offer) => {
            const { label, declared } = offer;
            return declared ? `${label} (now sent by email)` : label;
        },
    },
});
