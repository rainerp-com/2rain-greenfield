import { z } from 'zod';

import { oneLine, plainWords } from './document-send.js';

/**
 * SEND-MAIL-1: `documentEmails`, an optional block of an application
 * definition. One entry says that documents of one record type can be sent by
 * email, as which PDF, to the customer behind which link, and with which
 * starting words. It gives nobody a right: whoever may issue the document may
 * send it, and nothing goes without that person's yes.
 */
export const EMAIL_SUBJECT_MAXIMUM = 200;
export const EMAIL_WORDS_MAXIMUM = 5000;

export function documentEmailSchemas(id: z.ZodType<string>) {
  const email = z.strictObject({
    /** The document's record type; for a statement layout, the customer's. */
    entityId: id,
    /** The PDF layout that is attached, made of the document as it stands. */
    templateId: id,
    /**
     * The document's own link to the customer. Absent for a statement: its
     * customer is the one whose account it states.
     */
    customerRelationId: id.optional(),
    /** A text field of that customer that holds its email address. */
    addressFieldId: id.optional(),
    /**
     * A type without an Issue (a quote): the action that makes it final.
     * Whoever may do that may send it, and only while it is in these stages.
     */
    final: z
      .strictObject({
        operationId: id,
        stateIds: z.array(id).min(1).max(32),
      })
      .optional(),
    subject: oneLine(EMAIL_SUBJECT_MAXIMUM),
    words: plainWords(EMAIL_WORDS_MAXIMUM),
    /**
     * Unpaid documents are listed for a reminder this many days after the day
     * they were due. Each is read and approved like any other email.
     */
    reminders: z
      .strictObject({
        days: z
          .array(z.int().min(1).max(365))
          .min(1)
          .max(6)
          .refine(
            (days) => days.every((day, at) => at === 0 || day > days[at - 1]!),
            'Write the days once each, the earliest first.',
          ),
        subject: oneLine(EMAIL_SUBJECT_MAXIMUM),
        words: plainWords(EMAIL_WORDS_MAXIMUM),
      })
      .optional(),
  });
  return { documentEmails: z.array(email).min(1).max(64).optional() };
}
export type DocumentEmail = NonNullable<
  z.infer<ReturnType<typeof documentEmailSchemas>['documentEmails']>
>[number];
