import { z } from 'zod';
import type { SingleCustomizationPatch } from './patch.js';
import { slug } from './apply/shared.js';

export interface CustomerLinkTarget {
  readonly entityId: string;
  readonly label: string;
  readonly templateId: string;
  readonly revisionId: string;
  readonly publication: string;
  readonly fields: readonly { id: string; label: string }[];
  readonly recipients: readonly { relationId: string; label: string }[];
  /** X14 Decide: ordinary moves of this record type a customer may make. */
  readonly moves?: readonly {
    operationId: string;
    label: string;
    from: string;
    to: string;
  }[];
  /** X14 Sign: signature slots of this record type that sign this template. */
  readonly signatureSlots?: readonly { fieldId: string; label: string }[];
}

export const CustomerLinkChoice = z.strictObject({
  kind: z.literal('declareCustomerLink'),
  label: z.string().trim().min(1).max(80),
  revisionId: z.string().min(1).max(180),
  contactRelationId: z.string().min(1).max(180),
  maximumLifetimeHours: z.number().int().min(1).max(24),
  // X14 Decide: both listed moves, one per outcome, or neither for a View.
  approveOperationId: z.string().min(1).max(180).optional(),
  declineOperationId: z.string().min(1).max(180).optional(),
  // X14 Sign: a listed signature slot; the recipient signs at position 1.
  signatureFieldId: z.string().min(1).max(180).optional(),
});

export function draftCustomerLink(
  targets: readonly CustomerLinkTarget[],
  value: unknown,
): Extract<SingleCustomizationPatch, { kind: 'declareCustomerLink' }> {
  const choice = CustomerLinkChoice.parse(value);
  const target = targets.find(
    (t) =>
      t.revisionId === choice.revisionId &&
      t.recipients.some((r) => r.relationId === choice.contactRelationId),
  );
  if (!target)
    throw new Error(
      'Choose a current publication and a recipient relation on its record.',
    );
  const decide =
    choice.approveOperationId !== undefined ||
    choice.declineOperationId !== undefined;
  const listed = (operationId: string | undefined) =>
    target.moves?.some((m) => m.operationId === operationId) === true;
  if (
    decide &&
    (!listed(choice.approveOperationId) ||
      !listed(choice.declineOperationId) ||
      choice.approveOperationId === choice.declineOperationId)
  )
    throw new Error(
      'Choose two different listed moves of this record: one to approve and one to decline.',
    );
  const sign = choice.signatureFieldId !== undefined;
  if (sign && decide)
    throw new Error(
      'A customer link either asks for a signature or for a decision, not both.',
    );
  if (
    sign &&
    !target.signatureSlots?.some((s) => s.fieldId === choice.signatureFieldId)
  )
    throw new Error('Choose a signature slot listed for this publication.');
  const publication = {
    templateId: target.templateId,
    revisionId: target.revisionId,
    disclosedFieldIds: target.fields.map((f) => f.id),
    includeCompanyName: true as const,
  };
  const [namespace, local] = target.entityId.split(':entity.');
  return {
    kind: choice.kind,
    schemaVersion: 'northstar.customer-link/v1',
    label: choice.label,
    definitionId: `${namespace}:link.custom_${local}_${slug(choice.label)}`,
    entityId: target.entityId,
    contactRelationId: choice.contactRelationId,
    maximumLifetimeHours: choice.maximumLifetimeHours,
    purpose: sign
      ? {
          kind: 'sign',
          ...publication,
          fieldId: choice.signatureFieldId!,
          position: 1,
        }
      : decide
        ? {
            kind: 'decide',
            ...publication,
            approveOperationId: choice.approveOperationId!,
            declineOperationId: choice.declineOperationId!,
          }
        : { kind: 'view', ...publication },
  };
}
