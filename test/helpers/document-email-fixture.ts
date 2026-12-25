/**
 * SEND-MAIL-1: the open-item fixture's fee note and credit note with an email
 * field on their account, a PDF each and "Send by email", beside the quote of
 * document-email-changes.ts.
 */
import {
  credit,
  CREDIT,
  CREDIT_ACCOUNT,
  note,
  NOTE,
  NOTE_ACCOUNT,
  NS,
} from './open-item-fixture.js';
import { pdfLayout, quoteEmail, quoteTypes } from './document-email-changes.js';

export const ACCOUNT_EMAIL = `${NS}:field.custom_account_email`;
export const NOTE_PDF = `${NS}:template.custom_fee_note_pdf`;
export const CREDIT_PDF = `${NS}:template.custom_credit_note_pdf`;

/** The fee note's own part of it, for another application with that type. */
export const noteEmailTypes = () => emailTypes().slice(0, 2);
export const emailTypes = () => [
  {
    kind: 'addField',
    entity: `${NS}:entity.custom_account`,
    field: { label: 'Email', type: 'text' },
  },
  pdfLayout(
    'custom_fee_note',
    'custom_fee_note_pdf',
    'Fee note PDF',
    'invoice',
    [
      { fieldId: note('name'), label: 'For' },
      { fieldId: note('total'), label: 'Total' },
    ],
    'custom_fee_note_number',
  ),
  pdfLayout(
    'custom_credit_note',
    'custom_credit_note_pdf',
    'Credit note PDF',
    'invoice',
    [{ fieldId: credit('name'), label: 'For' }],
    'custom_credit_note_number',
  ),
  ...quoteTypes(),
];

export const noteEmail = (over: Readonly<Record<string, unknown>> = {}) => ({
  kind: 'declareDocumentEmail',
  entity: NOTE,
  template: NOTE_PDF,
  customer: NOTE_ACCOUNT,
  address: ACCOUNT_EMAIL,
  subject: 'Fee note {number}',
  words:
    'Hello {customer},\n\nFee note {number} is attached. The total is {total}.',
  ...over,
});
export const creditEmail = () => ({
  kind: 'declareDocumentEmail',
  entity: CREDIT,
  template: CREDIT_PDF,
  customer: CREDIT_ACCOUNT,
  address: ACCOUNT_EMAIL,
  subject: 'Credit note {number}',
  words: 'Hello {customer},\n\nCredit note {number} is attached.',
});
export { quoteEmail };
