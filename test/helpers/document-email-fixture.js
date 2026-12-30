"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.quoteEmail = exports.creditEmail = exports.noteEmail = exports.emailTypes = exports.noteEmailTypes = exports.CREDIT_PDF = exports.NOTE_PDF = exports.ACCOUNT_EMAIL = void 0;
/**
 * SEND-MAIL-1: the open-item fixture's fee note and credit note with an email
 * field on their account, a PDF each and "Send by email", beside the quote of
 * document-email-changes.ts.
 */
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const document_email_changes_js_1 = require("./document-email-changes.js");
Object.defineProperty(exports, "quoteEmail", { enumerable: true, get: function () { return document_email_changes_js_1.quoteEmail; } });
exports.ACCOUNT_EMAIL = `${open_item_fixture_js_1.NS}:field.custom_account_email`;
exports.NOTE_PDF = `${open_item_fixture_js_1.NS}:template.custom_fee_note_pdf`;
exports.CREDIT_PDF = `${open_item_fixture_js_1.NS}:template.custom_credit_note_pdf`;
/** The fee note's own part of it, for another application with that type. */
const noteEmailTypes = () => (0, exports.emailTypes)().slice(0, 2);
exports.noteEmailTypes = noteEmailTypes;
const emailTypes = () => [
    {
        kind: 'addField',
        entity: `${open_item_fixture_js_1.NS}:entity.custom_account`,
        field: { label: 'Email', type: 'text' },
    },
    (0, document_email_changes_js_1.pdfLayout)('custom_fee_note', 'custom_fee_note_pdf', 'Fee note PDF', 'invoice', [
        { fieldId: (0, open_item_fixture_js_1.note)('name'), label: 'For' },
        { fieldId: (0, open_item_fixture_js_1.note)('total'), label: 'Total' },
    ], 'custom_fee_note_number'),
    (0, document_email_changes_js_1.pdfLayout)('custom_credit_note', 'custom_credit_note_pdf', 'Credit note PDF', 'invoice', [{ fieldId: (0, open_item_fixture_js_1.credit)('name'), label: 'For' }], 'custom_credit_note_number'),
    ...(0, document_email_changes_js_1.quoteTypes)(),
];
exports.emailTypes = emailTypes;
const noteEmail = (over = {}) => ({
    kind: 'declareDocumentEmail',
    entity: open_item_fixture_js_1.NOTE,
    template: exports.NOTE_PDF,
    customer: open_item_fixture_js_1.NOTE_ACCOUNT,
    address: exports.ACCOUNT_EMAIL,
    subject: 'Fee note {number}',
    words: 'Hello {customer},\n\nFee note {number} is attached. The total is {total}.',
    ...over,
});
exports.noteEmail = noteEmail;
const creditEmail = () => ({
    kind: 'declareDocumentEmail',
    entity: open_item_fixture_js_1.CREDIT,
    template: exports.CREDIT_PDF,
    customer: open_item_fixture_js_1.CREDIT_ACCOUNT,
    address: exports.ACCOUNT_EMAIL,
    subject: 'Credit note {number}',
    words: 'Hello {customer},\n\nCredit note {number} is attached.',
});
exports.creditEmail = creditEmail;
