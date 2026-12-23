import { documentEmailProblem } from '../../../canonical-model/src/document-email.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * SEND-MAIL-1: one `documentEmails` entry, changed or taken off by its record
 * type. No permission, action or stored value is written. What is missing is
 * said here in the form's words; what does not hold together is said by the
 * canonical binder, which the compiler calls too.
 */
export function applyDocumentEmail(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDocumentEmail' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_DOCUMENT_EMAIL_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity && row.lifecycle !== 'retired',
  );
  if (!entity || !isTenantId(patch.entity))
    return fail('Choose a record type you built.');
  const emails = (authored.documentEmails ?? []) as Json[];
  const known = emails.findIndex((email) => email.entityId === patch.entity);
  if (patch.remove) {
    if (known < 0) return fail(`${String(entity.label)} is not sent by email.`);
    emails.splice(known, 1);
    if (emails.length === 0) delete authored.documentEmails;
    return null;
  }
  if (patch.template === undefined)
    return fail('Choose the PDF that is attached.');
  if (patch.customer === undefined)
    return fail('Choose the link to the customer it is sent to.');
  if (patch.subject === undefined || patch.words === undefined)
    return fail('Write the subject and the words each email starts with.');
  if ((patch.finalAction === undefined) !== !patch.stages?.length)
    return fail(
      'Choose both the action that makes it final and the stages it may be sent in, or neither.',
    );
  const email = {
    entityId: patch.entity,
    templateId: patch.template,
    customerRelationId: patch.customer,
    ...(patch.address === undefined ? {} : { addressFieldId: patch.address }),
    ...(patch.finalAction === undefined
      ? {}
      : {
          final: {
            operationId: patch.finalAction,
            stateIds: [...patch.stages!],
          },
        }),
    subject: patch.subject,
    words: patch.words,
  };
  if (known < 0) emails.push(email);
  else emails[known] = email;
  authored.documentEmails = emails;
  const problem = documentEmailProblem(authored);
  return problem && fail(problem.message);
}
