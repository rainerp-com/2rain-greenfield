/**
 * SEND-MAIL-1 behind the catalogue (TICK-ACT-1): which record types of a design
 * send a reminder of an unpaid document by email, and by which operation. The
 * one resolution of an email (`bindDocumentEmails`) says so; a design it refuses
 * has none.
 */
import { bindDocumentEmails, declaresDocumentEmail, DOCUMENT_EMAIL_SUFFIX, DocumentEmailRefusal, } from './document-email.js';
export function reminderTypes(def) {
    if (!declaresDocumentEmail(def))
        return [];
    try {
        return bindDocumentEmails(def).flatMap((email) => email.reminders
            ? [
                {
                    entityId: email.entityId,
                    operationId: email.operationId + DOCUMENT_EMAIL_SUFFIX,
                    email,
                },
            ]
            : []);
    }
    catch (error) {
        if (error instanceof DocumentEmailRefusal)
            return [];
        throw error;
    }
}
/** The parts of a design the resolution reads. */
export const REMINDER_PARTS = [
    'documentEmails',
    'entities',
    'fields',
    'documentTemplatePointers',
    'documentTemplateRevisions',
    'relations',
    'stateMachines',
    'openItems',
    'openItemApplications',
    'operations',
    'surfaces',
];
