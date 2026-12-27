/**
 * SEND-MAIL-1 behind the catalogue (TICK-ACT-1): which record types of a design
 * send a reminder of an unpaid document by email, and by which operation. The
 * one resolution of an email (`bindDocumentEmails`) says so; a design it refuses
 * has none.
 */
import {
  bindDocumentEmails,
  declaresDocumentEmail,
  DOCUMENT_EMAIL_SUFFIX,
  DocumentEmailRefusal,
  type DocumentEmailBinding,
} from './document-email.js';

export interface ReminderType {
  readonly entityId: string;
  /** "Send by email" of the type: whoever may issue it. */
  readonly operationId: string;
  readonly email: DocumentEmailBinding;
}
export function reminderTypes(def: unknown): readonly ReminderType[] {
  if (!declaresDocumentEmail(def)) return [];
  try {
    return bindDocumentEmails(def).flatMap((email) =>
      email.reminders
        ? [
            {
              entityId: email.entityId,
              operationId: email.operationId + DOCUMENT_EMAIL_SUFFIX,
              email,
            },
          ]
        : [],
    );
  } catch (error) {
    if (error instanceof DocumentEmailRefusal) return [];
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
] as const;
